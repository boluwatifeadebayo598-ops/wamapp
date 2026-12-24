import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useGlobalSearchParams, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import {
  departments,
  hrBranchName,
  hrWorkers,
  standingLabel,
  standingTone,
  type Worker,
} from '../../../src/data/mock';
import { deptHeadText, deptRowsFromPeople, LEADERSHIP_DEPT_ID, type OrgPerson } from '../../../src/lib/people';
import { listPendingOrgInvites, type OrgInviteRow } from '../../../src/lib/invites';
import { getMyProfile } from '../../../src/lib/session';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { setPeopleFromProfile, usePeopleFromProfile } from '../../../src/utils/hrNav';
import { firstParam } from '../../../src/utils/params';
import { isFromHome } from '../../../src/utils/navOrigin';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS, loadHrPeopleBundle } from '../../../src/lib/tabData';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

const FILTERS = ['All', 'Workers', 'HODs', 'Remote', 'Hybrid', 'Pending invite'] as const;

export default function HrPeopleDirectory() {
  useSeenOnFocus(['invite']);
  const router = useRouter();
  const local = useLocalSearchParams<{ from?: string }>();
  const global = useGlobalSearchParams<{ from?: string }>();
  const flagged = usePeopleFromProfile();
  const from = firstParam(local.from) ?? firstParam(global.from);
  const fromHome = isFromHome(from);
  const fromProfile = !fromHome && (from === 'profile' || flagged);
  useEffect(() => {
    if (from === 'profile') setPeopleFromProfile(true);
  }, [from]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveRows, setLiveRows] = useState<Worker[] | null>(null);
  const [livePeople, setLivePeople] = useState<OrgPerson[]>([]);
  const [liveDeptNames, setLiveDeptNames] = useState<Record<string, string>>({});
  const [scopeBranch, setScopeBranch] = useState('');
  const [pendingInvites, setPendingInvites] = useState<OrgInviteRow[]>([]);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useSwrFocus({
    key: TAB_KEYS.peopleHr,
    load: loadHrPeopleBundle,
    tick,
    onData: ({ people, live: isLive, error: pErr, pending }) => {
      setLoadError(pErr ?? null);
      setLive(isLive);
      setReady(true);
      if (pending.live) setPendingInvites(pending.invites);
      if (!isLive) return;
      const deptMap: Record<string, string> = {};
      for (const p of people) {
        if (p.deptId) deptMap[p.deptId] = p.deptName;
      }
      setLiveDeptNames(deptMap);
      setLivePeople(people);
      const branchHit = people.find((p) => p.branchName)?.branchName;
      if (branchHit) setScopeBranch(branchHit);
      setLiveRows(
        people.map((p) => ({
          id: p.id,
          name: p.name,
          initials: p.initials,
          role: p.jobTitle,
          deptId: p.deptId ?? '',
          branchId: p.branchId ?? '',
          branch: p.branchName,
          mode: p.workMode,
          status: 'checked_in',
          phone: '',
          email: p.email ?? '',
          standing: 'none' as const,
          isHod: p.role === 'hod',
        }))
      );
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const list = useMemo(() => {
    let rows = live ? (liveRows ?? []) : ready ? hrWorkers() : [];
    if (filter === 'HODs') rows = rows.filter((w) => !!w.isHod);
    if (filter === 'Workers') rows = rows.filter((w) => !w.isHod);
    if (filter === 'Remote') rows = rows.filter((w) => w.mode === 'remote');
    if (filter === 'Hybrid') rows = rows.filter((w) => w.mode === 'hybrid');
    if (filter === 'Pending invite') rows = [];
    if (q.trim()) {
      const s = q.toLowerCase();
      rows = rows.filter((w) => {
        const dept =
          (live && w.deptId && liveDeptNames[w.deptId]) ||
          departments.find((d) => d.id === w.deptId)?.name ||
          '';
        return (
          w.name.toLowerCase().includes(s) ||
          w.role.toLowerCase().includes(s) ||
          dept.toLowerCase().includes(s)
        );
      });
    }
    return rows;
  }, [q, filter, live, liveRows, ready, liveDeptNames, pendingInvites]);

  // Departments of this branch as cards (people without a department are grouped as "Leadership & Admin").
  const deptCards = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return deptRowsFromPeople(livePeople).filter(
      (d) => !qq || d.name.toLowerCase().includes(qq) || d.hodName.toLowerCase().includes(qq),
    );
  }, [livePeople, q]);
  // Cards when nothing narrows the list; a flat result list as soon as a person-level filter or a search is used.
  const showCards = live && filter === 'All' && !q.trim();
  const peopleCount = live ? livePeople.length : list.length;

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="People" href="/(hr)/home" homeHref="/(hr)/home" replace />
      ) : fromProfile ? (
        <ScreenHeader title="People management" href="/(hr)/profile" replace />
      ) : null}
      <View style={styles.titleRow}>
        <Text style={styles.h}>People</Text>
        <Pressable
          style={styles.inviteBtn}
          onPress={() => router.push('/(hr)/people/activation')}
          accessibilityLabel="Invite"
        >
          <Icon name="plus" size={16} color="#fff" />
          <Text style={styles.inviteText}>Invite</Text>
        </Pressable>
      </View>
      <View style={styles.branchPill}>
        <Text style={styles.branchPillText}>
          {live
            ? `${(scopeBranch || 'Your branch').toUpperCase()} · BRANCH`
            : ready
              ? 'ORG · —'
              : 'LOADING…'}
        </Text>
      </View>
      <Text style={styles.crumb}>
        {live ? `Departments · ${peopleCount} ${peopleCount === 1 ? 'person' : 'people'} at your branch` : 'Directory · your branch only'}
      </Text>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder={showCards ? 'Search people or departments' : 'Search name, dept, role'}
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>

      <View style={styles.chips}>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[styles.chip, filter === f ? styles.chipOn : styles.chipSoft]}
          >
            <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{f}</Text>
          </Pressable>
        ))}
      </View>

      {filter === 'Pending invite' ? (
        <View style={styles.listCard}>
          {pendingInvites.map((inv, i) => (
            <Pressable
              key={inv.id}
              style={[styles.row, i < pendingInvites.length - 1 && styles.border]}
              onPress={() => router.push('/(hr)/people/activation')}
            >
              <Avatar
                initials={(inv.fullName || inv.email || '?')
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((s) => s[0]?.toUpperCase() ?? '')
                  .join('') || '?'}
                size={40}
              />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name}>{inv.fullName || inv.email}</Text>
                  <Chip label="Pending" tone="pending" />
                </View>
                <Text style={styles.meta} numberOfLines={1}>
                  {inv.email}
                  {inv.jobTitle ? ` · ${inv.jobTitle}` : ''}
                  {` · ${inv.workMode === 'remote' ? 'Remote' : inv.workMode === 'hybrid' ? 'Hybrid' : 'On-site'}`}
                </Text>
              </View>
            </Pressable>
          ))}
          <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
          {!loadError && pendingInvites.length === 0 ? (
            <Text style={styles.emptyInline}>
              {live
                ? 'No pending invites for this branch.'
                : ready
                  ? 'Sign in live to see pending invites.'
                  : 'Loading…'}
            </Text>
          ) : null}
          <Pressable
            style={[styles.row, pendingInvites.length > 0 && styles.border]}
            onPress={() => router.push('/(hr)/people/activation')}
          >
            <Text style={[styles.meta, { color: colors.teal }]}>Invite someone else →</Text>
          </Pressable>
        </View>
      ) : showCards ? (
        <View style={{ gap: 10, marginBottom: 18 }}>
          <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
          {!loadError && deptCards.length === 0 ? (
            <Text style={styles.emptyInline}>No people at this branch yet. Invite someone to get started.</Text>
          ) : null}
          {deptCards.map((d) => {
            const lead = d.id === LEADERSHIP_DEPT_ID;
            return (
              <Pressable
                key={d.id}
                style={styles.deptCard}
                accessibilityRole="button"
                accessibilityLabel={`${d.name}, ${d.count} people`}
                onPress={() =>
                  router.push({
                    pathname: '/(hr)/people/dept/[deptId]',
                    params: { deptId: d.id, ...(fromProfile ? { from: 'profile' } : {}) },
                  } as never)
                }
              >
                <View style={[styles.deptIcon, lead && { backgroundColor: colors.teal }]}>
                  <Icon name={lead ? 'shield' : 'users'} size={18} color={lead ? '#fff' : colors.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.deptTitle}>{d.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {deptHeadText(d)} · {d.count} {d.count === 1 ? 'person' : 'people'}
                  </Text>
                </View>
                <Chip label={`${d.count}`} tone="teal" />
                <Icon name="chevron" size={18} color={colors.muted} />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.listCard}>
          {list.map((w, i) => {
            const dept = live
              ? (w.deptId && liveDeptNames[w.deptId]) || 'Team'
              : departments.find((d) => d.id === w.deptId)?.name ?? 'Team';
            const modeLabel =
              w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site';
            return (
              <Pressable
                key={w.id}
                style={[styles.row, i < list.length - 1 && styles.border]}
                onPress={() =>
                  router.push({
                    pathname: '/(hr)/people/[workerId]',
                    params: { workerId: w.id, ...(fromProfile ? { from: 'profile' } : {}) },
                  } as never)
                }
              >
                <Avatar initials={w.initials} userId={w.id} size={40} />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{w.name}</Text>
                    {w.isHod ? <Chip label="HOD" tone="teal" /> : null}
                    {ready ? (
                      <Chip
                        label={modeLabel}
                        tone={w.mode === 'onsite' ? 'onsite' : 'remote'}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {w.role} · {dept} · {w.branch.replace(' HQ', '')}
                    {w.isHod && live ? '' : w.isHod ? ' · HOD' : ''}
                  </Text>
                </View>
                {!live && ready ? (
                  <Chip label={standingLabel(w.standing)} tone={standingTone(w.standing)} />
                ) : null}
              </Pressable>
            );
          })}
          {!loadError && list.length === 0 ? (
            <Text style={styles.emptyInline}>
              {live
                ? 'No people match this filter.'
                : ready
                  ? 'No people match this filter.'
                  : 'Loading…'}
            </Text>
          ) : null}
        </View>
      )}

      <Pressable
        style={styles.bulkCard}
        onPress={() => router.push('/(hr)/people/bulk-upload')}
        accessibilityLabel="Bulk invite upload"
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.bulkTitle}>Bulk invite upload</Text>
          <Text style={styles.bulkSub}>
            CSV of workers — name, email, job title, department, branch, duties, app role
          </Text>
        </View>
        <Icon name="file" size={20} color={colors.teal} />
      </Pressable>

      <Text style={styles.mgmt}>People management</Text>
      <View style={{ gap: 8, marginBottom: 12 }}>
        {[
          { title: 'Promote', sub: 'Change role title', route: '/(hr)/people/select?action=promote' },
          { title: 'Transfer', sub: 'Move branch / department', route: '/(hr)/people/select?action=transfer' },
          { title: 'Remove', sub: 'Ends access · keeps history', route: '/(hr)/people/select?action=remove', danger: true },
        ].map((a) => (
          <Pressable
            key={a.title}
            style={styles.mgmtRow}
            onPress={() => router.push(a.route as never)}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.mgmtTitle, a.danger && { color: colors.danger }]}>{a.title}</Text>
              <Text style={styles.mgmtSub}>{a.sub}</Text>
            </View>
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.teal,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  inviteText: { fontFamily: font.semibold, fontSize: 13, color: '#fff' },
  branchPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginTop: 8,
  },
  branchPillText: {
    fontFamily: font.semibold,
    fontSize: 10,
    color: colors.teal,
    letterSpacing: 0.6,
  },
  crumb: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 8, marginBottom: 12 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  search: { flex: 1, paddingVertical: 12, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  chipSoft: { backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 18,
    ...shadow.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 18,
  },
  emptyTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, lineHeight: 18 },
  emptyInline: { fontFamily: font.regular, fontSize: 13, color: colors.muted, padding: 16 },
  mgmt: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  mgmtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  mgmtTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  mgmtSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  deptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  deptIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  bulkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.soft,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.teal,
    padding: 14,
    marginBottom: 16,
  },
  bulkTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.teal },
  bulkSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
});
