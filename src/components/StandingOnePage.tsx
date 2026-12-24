import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader, SegmentedControl } from './index';
import { ScoreRing } from './ScoreRing';
import { LoadErrorState } from './LoadErrorState';
import { standingLabel } from '../data/mock';
import { useCachedDetail } from '../hooks/useCachedDetail';
import { useLoadError } from '../hooks/useLoadError';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { peekPerson } from '../lib/cachedLookup';
import { loadDisplayMe, type DisplayMe } from '../lib/me';
import { getOrgPerson } from '../lib/people';
import { loadStandingSummary, type StandingPeriod, type StandingSummary } from '../lib/standing';
import { exportStandingPdf } from '../lib/standingExport';
import { STANDING_PERIODS, STANDING_PERIOD_TITLE, hasStandingData, scoreOf, scoreTone, standingTiles, type StandingTile } from '../lib/standingView';
import { TAB_KEYS } from '../lib/tabKeys';
import { worker as demoWorker } from '../data/mock';
import { colors, font, layout, radius, shadow } from '../theme/tokens';

type Props = {
  /** Whose standing. null = the signed-in user's own (worker "My standing"). Someone else's needs manager / HR / CEO rights (enforced by the server). */
  workerId: string | null;
  backHref: string;
  homeHref?: string;
  /** Route of the "Why this standing?" screen, if the role has one. */
  whyHref?: string;
  title?: string;
  /** Always go to backHref (instead of the previous screen). Used when the screen is opened from a profile row. */
  replaceBack?: boolean;
};

const TONE: Record<StandingTile['tone'], string> = {
  ok: colors.teal,
  warn: colors.warning,
  bad: colors.danger,
  neutral: colors.ink,
};

const demoMe = {
  name: demoWorker.name,
  initials: demoWorker.initials,
  title: demoWorker.title,
  org: demoWorker.org,
  email: demoWorker.email,
  phone: demoWorker.phone,
};

type Who = { name: string; initials: string; meta: string };

/**
 * Standing on ONE screen for every role: period selector, overall score ring, six key tiles and a prominent
 * "Download full report (PDF)" button. The full detail (trend charts, streaks, hours, tickets, requests, manager note)
 * lives in the PDF only. Cached (stale-while-revalidate): reopening shows the last result immediately.
 */
export function StandingOnePage({ workerId, backHref, homeHref, whyHref, title = 'Standing', replaceBack = false }: Props) {
  const router = useRouter();
  const self = workerId == null;
  const [period, setPeriod] = useState<StandingPeriod>('3M');
  const [summary, setSummary] = useState<StandingSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const { tick, retry } = useLoadError();

  // Report: cached copy paints at once, refreshed behind it. Switching period shows the cached period if there is one.
  const key = TAB_KEYS.standing(workerId ?? 'me', period);
  useSwrFocus<StandingSummary>({
    key,
    load: () => loadStandingSummary(workerId, period),
    tick,
    staleMs: 60_000,
    cacheable: (r) => !r.report.loadError,
    onData: setSummary,
    onSoftError: setSummary,
  });

  // Who: self → my profile (cached with Home); someone else → the cached list row, then the server.
  const [me, setMe] = useState<DisplayMe | null>(null);
  useSwrFocus<DisplayMe>({
    key: TAB_KEYS.homeMe,
    load: () => loadDisplayMe(demoMe),
    staleMs: 60_000,
    onData: (v) => {
      if (self) setMe(v);
    },
  });
  const { item: person } = useCachedDetail({
    id: workerId ?? 'me',
    label: 'standing.person',
    seed: () => (workerId ? peekPerson(workerId) : null),
    load: async () => (workerId ? (await getOrgPerson(workerId)).person : null),
  });

  const who: Who | null = self
    ? me
      ? { name: me.name || 'You', initials: me.initials, meta: [me.deptName, me.branchName].filter(Boolean).join(' · ') || me.title }
      : null
    : person
      ? { name: person.name, initials: person.initials, meta: [person.deptName, person.branchName].filter((x) => x && x !== '—').join(' · ') }
      : null;

  // Only ever show the selected period's numbers (a cached copy of another period is not shown under this label).
  const current = summary && summary.report.period === period ? summary : null;
  const m = current?.report ?? null;
  const loadingFirst = !m;

  const download = async () => {
    if (!m || busy) return;
    setBusy(true);
    setPdfError(null);
    try {
      const res = await exportStandingPdf({
        person: {
          name: who?.name ?? 'Team member',
          initials: who?.initials,
          dept: self ? (me?.deptName ?? undefined) : (person?.deptName && person.deptName !== '—' ? person.deptName : undefined),
          branch: self ? (me?.branchName ?? undefined) : (person?.branchName && person.branchName !== '—' ? person.branchName : undefined),
        },
        report: m,
        note: current?.note ?? null,
        watermark: 'Watermarked · Standing export',
      });
      if (!res.ok) setPdfError(res.error ?? 'Could not create the PDF.');
    } finally {
      setBusy(false);
    }
  };

  const header = <ScreenHeader title={title} href={backHref} homeHref={homeHref} replace={replaceBack} />;

  if (m?.loadError) {
    return (
      <Screen scroll tabFriendly>
        {header}
        <LoadErrorState error={m.loadError} onRetry={retry} title="Standing couldn’t load" />
      </Screen>
    );
  }

  const score = m ? scoreOf(m) : null;
  const tone = scoreTone(score);
  const ringColor = tone === 'ok' ? colors.teal : tone === 'warn' ? colors.warning : tone === 'bad' ? colors.danger : colors.line;
  const hasData = m ? hasStandingData(m) : false;
  const tiles = m ? standingTiles(m) : null;
  const building = m?.building ?? null;
  const badge = m && hasData ? standingLabel(m.badge as never) : building ? 'Building your standing' : null;
  const grade = m?.analytics?.grade && m.analytics.grade !== '—' ? m.analytics.grade : null;

  return (
    <Screen scroll tabFriendly>
      {header}

      <View style={styles.personRow}>
        {who ? <Avatar initials={who.initials} userId={workerId ?? me?.profile?.id} size={44} /> : <View style={styles.avatarPh} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            {who?.name ?? (self ? 'You' : ' ')}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {who?.meta || ' '}
          </Text>
        </View>
      </View>

      <SegmentedControl
        style={styles.periods}
        value={period}
        onChange={setPeriod}
        options={STANDING_PERIODS.map((p) => ({ value: p.value as StandingPeriod, label: p.label }))}
      />

      <View style={styles.scoreCard}>
        <ScoreRing score={score} color={ringColor} size={124} />
        <View style={styles.scoreSide}>
          <Text style={styles.scoreTitle}>{badge ?? (loadingFirst ? 'Loading…' : 'Building')}</Text>
          <Text style={styles.scorePeriod}>{STANDING_PERIOD_TITLE[period]}</Text>
          {grade ? <Chip label={`Grade ${grade}`} tone="teal" style={styles.gradeChip} /> : null}
          {building ? (
            <>
              <Text style={styles.scoreHint}>{building.text}. No rating until 5 working days of attendance (or 7 days with at least 3 working days).</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.min(100, Math.round((Math.max(building.day / building.daysNeeded, building.workingDays / building.workingDaysNeeded)) * 100))}%` }]} />
              </View>
            </>
          ) : m && !hasData ? (
            <Text style={styles.scoreHint}>Your rating appears after a week of attendance.</Text>
          ) : null}
          {m?.trendNote ? <Text style={styles.scoreHint}>{m.trendNote}</Text> : null}
        </View>
      </View>

      <View style={styles.tiles}>
        {(tiles ?? Array.from({ length: 6 }, (_, i) => null)).map((t, i) => (
          <View key={t?.id ?? i} style={styles.tile}>
            <Text style={[styles.tileValue, t ? { color: TONE[t.tone] } : { color: colors.muted }]} numberOfLines={1}>
              {t?.value ?? '–'}
            </Text>
            <Text style={styles.tileLabel} numberOfLines={1}>
              {t?.label ?? ' '}
            </Text>
            <Text style={styles.tileSub} numberOfLines={1}>
              {t?.sub ?? ' '}
            </Text>
          </View>
        ))}
      </View>

      {m && (m.ticketList?.length ?? 0) > 0 ? (
        <View style={styles.ticketCard}>
          <Text style={styles.ticketTitle}>Tickets received · {m.ticketsReceived ?? m.ticketList?.length}</Text>
          {(m.ticketList ?? []).slice(0, 8).map((t) => (
            <View key={t.id} style={styles.ticketRow}>
              <Text style={styles.ticketName} numberOfLines={1}>{t.title}</Text>
              <Text style={styles.ticketStatus}>{t.outcome || t.status}</Text>
            </View>
          ))}
          <Text style={styles.tileSub}>Withdrawn and dismissed tickets are not counted.</Text>
        </View>
      ) : null}

      <Pressable
        onPress={download}
        disabled={!m || busy}
        accessibilityRole="button"
        accessibilityLabel="Download full report as PDF"
        style={({ pressed }) => [styles.pdfBtn, (!m || busy) && { opacity: 0.6 }, pressed && { transform: [{ scale: 0.99 }] }]}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Icon name="download" size={20} color="#fff" />}
        <View>
          <Text style={styles.pdfTitle}>{busy ? 'Preparing PDF…' : 'Download full report (PDF)'}</Text>
          <Text style={styles.pdfSub}>Trends, hours, tickets, requests{current?.note ? ', manager note' : ''}</Text>
        </View>
      </Pressable>
      {pdfError ? <Text style={styles.err}>{pdfError}</Text> : null}

      <View style={styles.footer}>
        {whyHref ? (
          <Pressable
            hitSlop={8}
            onPress={() => router.push({ pathname: whyHref as never, params: { workerId: workerId ?? '' } })}
          >
            <Text style={styles.link}>Why this standing?</Text>
          </Pressable>
        ) : null}
        <Text style={styles.footNote}>
          {STANDING_PERIOD_TITLE[period]} · calculated automatically from attendance, tickets, requests and duties.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: layout.cardGap },
  avatarPh: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.soft },
  name: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  periods: { marginBottom: layout.cardGap },
  scoreCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: layout.cardGap,
    ...shadow.card,
  },
  scoreSide: { flex: 1 },
  scoreTitle: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  scorePeriod: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
  gradeChip: { alignSelf: 'flex-start', marginTop: 10 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.teal },
  ticketCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 14, marginBottom: layout.cardGap, gap: 8 },
  ticketTitle: { fontFamily: font.bold, fontSize: 14, color: colors.ink },
  ticketRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  ticketName: { flex: 1, fontFamily: font.regular, fontSize: 13, color: colors.ink },
  ticketStatus: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  scoreHint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 10, lineHeight: 17 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: layout.cardGap },
  tile: {
    width: '31%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 10,
    ...shadow.card,
  },
  tileValue: { fontFamily: font.bold, fontSize: 22, letterSpacing: -0.4 },
  tileLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.ink, marginTop: 4 },
  tileSub: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.teal,
    borderRadius: radius.lg,
    paddingVertical: 16,
    paddingHorizontal: 18,
    ...shadow.card,
  },
  pdfTitle: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  pdfSub: { fontFamily: font.regular, fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  err: { fontFamily: font.regular, fontSize: 12, color: colors.danger, marginTop: 8, textAlign: 'center' },
  footer: { alignItems: 'center', gap: 10, marginTop: layout.sectionGap - 6, marginBottom: 12 },
  link: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  footNote: { fontFamily: font.regular, fontSize: 11, color: colors.muted, textAlign: 'center', lineHeight: 16 },
});
