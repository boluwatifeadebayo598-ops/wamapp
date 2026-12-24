import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from './ScreenHeader';
import { isFromHome } from '../utils/navOrigin';
import { Chip } from './Chip';
import { Icon } from './Icon';
import { Screen } from './Screen';
import { SegmentedControl } from './SegmentedControl';
import { useOrg } from '../context/OrgContext';
import type { ComplaintItem, TicketItem } from '../data/mock';
import { listOrgBranches } from '../lib/people';
import { loadHrTicketList } from '../lib/tickets';
import { colors, font, radius, shadow } from '../theme/tokens';
import { LoadErrorState } from './LoadErrorState';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { TAB_KEYS } from '../lib/tabData';
import { ListSkeleton } from '../components/ListSkeleton';
import { useLoadError } from '../hooks/useLoadError';

const ALL_CATS = 'All categories';
const COMP_FILTER = ['All', 'To me', 'To HR', 'Org-wide'] as const;

function severityTone(s: string) {
  if (s === 'high') return 'danger' as const;
  if (s === 'medium') return 'warning' as const;
  return 'neutral' as const;
}

function ticketStatusLabel(s: string) {
  if (s === 'acknowledged') return 'Awaiting worker';
  if (s === 'contested') return 'Contested';
  if (s === 'resolved') return 'Resolved';
  return 'Awaiting worker';
}

type Props = {
  /** Route group prefix, e.g. "(ceo)" */
  roleGroup: string;
  /** Optional scope hint under the title */
  scopeHint?: string;
  /** Show multi-branch filter when org is multi */
  showBranchFilter?: boolean;
};

export function ManagerTicketsScreen({
  roleGroup,
  scopeHint,
  showBranchFilter = true,
}: Props) {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromHome = isFromHome(from);
  const { orgMode } = useOrg();
  const [seg, setSeg] = useState<'tickets' | 'complaints'>('tickets');
  const [view, setView] = useState<'open' | 'progress' | 'closed'>('open');
  const [compView, setCompView] = useState<'inbox' | 'responded'>('inbox');
  const [branchOptions, setBranchOptions] = useState<string[]>(['All branches']);
  const [branch, setBranch] = useState('All branches');
  const [cat, setCat] = useState<string>(ALL_CATS);
  const [compFilter, setCompFilter] = useState<(typeof COMP_FILTER)[number]>('All');
  const [picker, setPicker] = useState<'branch' | 'category' | null>(null);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listOrgBranches().then(({ branches }) => {
      if (cancelled) return;
      setBranchOptions(['All branches', ...branches.map((b) => b.name)]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.ticketsOrg,
    load: () => loadHrTicketList(),
    tick,
    onData: ({ tickets: t, complaints: c, live: isLive, error }) => {
        setLoadError(error ?? null);
        setTickets(t);
        setComplaints(c);
        setLive(isLive);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const openCount = tickets.filter((t) => t.status === 'open' || t.status === 'contested').length;
  const newComplaints = complaints.filter((c) => c.status === 'open').length;

  // Categories are free text: the filter lists whatever categories exist on the tickets (custom ones included).
  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tickets) {
      const c = (t.category ?? '').trim();
      if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
    }
    return [ALL_CATS, ...[...seen.values()].sort((x, y) => x.localeCompare(y))];
  }, [tickets]);

  const ticketList = useMemo(() => {
    const openish = (s: string) => s === 'open' || s === 'contested';
    const progress = (s: string) => s === 'acknowledged';
    let rows = [...tickets];
    if (view === 'open') rows = rows.filter((t) => openish(t.status));
    else if (view === 'progress') rows = rows.filter((t) => progress(t.status));
    else rows = rows.filter((t) => t.status === 'resolved' || t.status === 'acknowledged');
    if (cat !== ALL_CATS) rows = rows.filter((t) => (t.category ?? '').toLowerCase() === cat.toLowerCase());
    if (showBranchFilter && orgMode === 'multi' && branch !== 'All branches') {
      rows = rows.filter(
        (t) =>
          (t.branchCode ?? '') === branch ||
          (t.location ?? '').includes(branch) ||
          (t as { branchLabel?: string }).branchLabel === branch,
      );
    }
    return rows;
  }, [view, cat, branch, orgMode, tickets, showBranchFilter]);

  const complaintList = useMemo(() => {
    let rows = complaints.filter((c) =>
      compView === 'inbox' ? c.status === 'open' : c.status === 'responded',
    );
    if (compFilter === 'To me') {
      rows = rows.filter((c) => c.directedTo === 'ceo' || c.directedTo === 'both' || c.directedTo === 'hod');
    }
    if (compFilter === 'To HR') rows = rows.filter((c) => c.directedTo === 'hr');
    if (compFilter === 'Org-wide') rows = rows.filter((c) => c.directedTo === 'both');
    return rows;
  }, [compView, compFilter, complaints]);

  if (loading) {
    return (
      <Screen>
        <ListSkeleton />
      </Screen>
    );
  }

  const base = `/${roleGroup}/tickets`;

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="" homeHref={`/${roleGroup}/home`} href={`/${roleGroup}/home`} replace />
      ) : null}
      {seg === 'tickets' ? (
        <View style={styles.titleRow}>
          <Text style={styles.h}>Tickets</Text>
          <View style={styles.badgeDanger}>
            <Text style={styles.badgeDangerText}>{openCount} open</Text>
          </View>
        </View>
      ) : (
        <View style={styles.titleRow}>
          <Text style={styles.h}>Complaints</Text>
          <View style={styles.badgeGold}>
            <Text style={styles.badgeGoldText}>{newComplaints} new</Text>
          </View>
        </View>
      )}
      {orgMode === 'multi' ? (
        <View style={styles.pillPurple}>
          <Text style={styles.pillPurpleText}>MULTI-BRANCH ORG</Text>
        </View>
      ) : null}
      <Text style={styles.hint}>
        {seg === 'tickets'
          ? 'View only · HR issues and resolves'
          : 'Worker → HR / CEO · respond where allowed'}
        {live ? ' · Live' : ' · Demo'}
        {scopeHint ? ` · ${scopeHint}` : ''}
      </Text>

      <SegmentedControl
        style={{ marginBottom: 12 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'tickets', label: 'Tickets' },
          { value: 'complaints', label: 'Complaints' },
        ]}
      />

      {seg === 'tickets' ? (
        <View style={{ gap: 10 }}>
          <SegmentedControl
            value={view}
            onChange={setView}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'progress', label: 'In progress' },
              { value: 'closed', label: 'Closed' },
            ]}
          />

          {showBranchFilter && orgMode === 'multi' ? (
            <Pressable
              style={styles.dropdown}
              onPress={() => setPicker('branch')}
              accessibilityRole="button"
              accessibilityLabel="Filter by branch"
            >
              <View style={styles.dropdownLeft}>
                <Icon name="building" size={16} color={colors.teal} />
                <Text style={styles.dropdownLabel}>{branch}</Text>
              </View>
              <Icon
                name="chevron"
                size={16}
                color={colors.muted}
                style={{ transform: [{ rotate: '90deg' }] }}
              />
            </Pressable>
          ) : null}

          <Pressable
            style={styles.dropdown}
            onPress={() => setPicker('category')}
            accessibilityRole="button"
            accessibilityLabel="Filter by category"
          >
            <View style={styles.dropdownLeft}>
              <Icon name="filter" size={16} color={colors.teal} />
              <Text style={styles.dropdownLabel}>{cat}</Text>
            </View>
            <Icon
              name="chevron"
              size={16}
              color={colors.muted}
              style={{ transform: [{ rotate: '90deg' }] }}
            />
          </Pressable>

          <LoadErrorState error={loadError} onRetry={retry} title="Tickets couldn’t load" />
          {!loadError && ticketList.length === 0 ? (
            <Text style={styles.empty}>No tickets in this view.</Text>
          ) : null}

          {ticketList.map((t) => (
            <Pressable
              key={t.id}
              style={styles.card}
              onPress={() => router.push(`${base}/${t.id}` as never)}
            >
              <View style={styles.cardTop}>
                <Chip
                  label={t.severity[0].toUpperCase() + t.severity.slice(1)}
                  tone={severityTone(t.severity)}
                />
                <Text style={styles.age}>
                  {t.code ?? `#${t.id.replace('t', '')}`} · {t.age ?? t.openedAt}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{t.title}</Text>
              <Text style={styles.cardMeta}>
                {orgMode === 'multi'
                  ? `${t.branchCode ?? t.location ?? '—'} · `
                  : ''}
                {t.category} · {t.workerName}
              </Text>
              <View style={styles.cardTags}>
                <Chip label={t.category} tone="teal" />
                <Chip
                  label={ticketStatusLabel(t.status)}
                  tone={t.status === 'contested' ? 'warning' : 'success'}
                />
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <SegmentedControl
            value={compView}
            onChange={setCompView}
            options={[
              { value: 'inbox', label: 'Inbox' },
              { value: 'responded', label: 'Responded' },
            ]}
          />
          <View style={styles.chipRowWrap}>
            {COMP_FILTER.map((f) => (
              <Pressable
                key={f}
                onPress={() => setCompFilter(f)}
                style={[styles.chip, compFilter === f ? styles.chipOn : styles.chipSoft]}
              >
                <Text style={[styles.chipText, compFilter === f && styles.chipTextOn]}>{f}</Text>
              </Pressable>
            ))}
          </View>
          {!loadError && complaintList.length === 0 ? (
            <Text style={styles.empty}>No complaints in this view.</Text>
          ) : null}
          {complaintList.map((c) => (
            <Pressable
              key={c.id}
              style={styles.card}
              onPress={() => router.push(`${base}/complaint/${c.id}` as never)}
            >
              <Text style={styles.cardTitle}>{c.title}</Text>
              <Text style={styles.cardMeta}>
                {c.fromName}
                {orgMode === 'multi' ? ` · ${c.branchLabel ?? '—'}` : ''} · {c.submittedAt}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <Modal visible={picker != null} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setPicker(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>
              {picker === 'branch' ? 'Branch' : 'Category'}
            </Text>
            {(picker === 'branch' ? branchOptions : categoryOptions).map((opt) => {
              const on = picker === 'branch' ? branch === opt : cat === opt;
              return (
                <Pressable
                  key={opt}
                  style={[styles.sheetRow, on && styles.sheetRowOn]}
                  onPress={() => {
                    if (picker === 'branch') setBranch(opt);
                    else setCat(opt);
                    setPicker(null);
                  }}
                >
                  <Text style={[styles.sheetRowText, on && styles.sheetRowTextOn]}>{opt}</Text>
                  {on ? <Icon name="check" size={16} color={colors.teal} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  badgeDanger: {
    backgroundColor: colors.softDanger,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  badgeDangerText: { fontFamily: font.semibold, fontSize: 12, color: colors.danger },
  badgeGold: {
    backgroundColor: colors.softGold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  badgeGoldText: { fontFamily: font.semibold, fontSize: 12, color: colors.warning },
  pillPurple: {
    alignSelf: 'flex-start',
    backgroundColor: colors.softPurple,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginTop: 8,
  },
  pillPurpleText: {
    fontFamily: font.semibold,
    fontSize: 10,
    color: colors.purple,
    letterSpacing: 0.6,
  },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 8, marginBottom: 4 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 8 },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...shadow.card,
  },
  dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  dropdownLabel: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, flexShrink: 1 },
  chipRowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  chipSoft: { backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  age: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  cardTitle: { fontFamily: font.bold, fontSize: 15, color: colors.ink, marginTop: 10 },
  cardMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  cardTags: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,28,30,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  sheetRowOn: { backgroundColor: colors.soft },
  sheetRowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  sheetRowTextOn: { fontFamily: font.semibold, color: colors.teal },
});
