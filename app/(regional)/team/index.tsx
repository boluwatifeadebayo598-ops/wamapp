import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import {
  regionalMgr,
  regionalMgrDepartments,
  regionalMgrWorkers,
} from '../../../src/data/mock';
import {
  loadTeamDirectory,
  type OrgBranch,
  type TeamDeptRow,
} from '../../../src/lib/people';
import { deptHeadText, LEADERSHIP_DEPT_ID } from '../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { isFromHome } from '../../../src/utils/navOrigin';
import { setTeamFromProfile, useTeamFromProfile } from '../../../src/utils/regionalNav';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

export default function RegionalTeam() {
  useSeenOnFocus(['invite']);
  const router = useRouter();
  const { from, branch: branchParam } = useLocalSearchParams<{ from?: string; branch?: string }>();
  const flagged = useTeamFromProfile();
  const fromProfile = from === 'profile' || flagged;
  const fromHome = isFromHome(from);
  useEffect(() => {
    if (from === 'profile') setTeamFromProfile(true);
  }, [from]);
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState<string>(branchParam || 'all');
  const [liveDepts, setLiveDepts] = useState<TeamDeptRow[] | null>(null);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [scopeLabel, setScopeLabel] = useState('');
  const [branchChips, setBranchChips] = useState<OrgBranch[]>([]);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useSwrFocus({
    key: `${TAB_KEYS.team('regional')}.${branch}`,
    load: () => loadTeamDirectory('regional', {
      branchFilter: branch === 'all' ? undefined : branch,
    }),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) {
        setScopeLabel(regionalMgr.badge);
        return;
      }
      setLiveDepts(dir.departments);
      setPeopleCount(dir.people.length);
      setScopeLabel(dir.scopeLabel || '');
      setBranchChips(dir.branchChips);
      if (branch !== 'all' && !dir.branchChips.some((b) => b.id === branch)) {
        setBranch('all');
      }
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  const chips: { id: string; label: string }[] = live
    ? [{ id: 'all', label: 'All' }, ...branchChips.map((b) => ({ id: b.id, label: b.name }))]
    : ready
      ? [
          { id: 'all', label: 'All' },
          { id: 'ikeja', label: 'Ikeja' },
          { id: 'lekki', label: 'Lekki' },
          { id: 'ibadan', label: 'Ibadan' },
        ]
      : [{ id: 'all', label: 'All' }];

  const demoPeople = regionalMgrWorkers(branch);
  const totalPeople = live ? (peopleCount ?? 0) : ready ? demoPeople.length : 0;
  const depts = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const rows = live ? (liveDepts ?? []) : ready ? regionalMgrDepartments(branch) : [];
    return rows.filter(
      (d) => !qq || d.name.toLowerCase().includes(qq) || d.hodName.toLowerCase().includes(qq),
    );
  }, [q, live, liveDepts, ready, branch]);

  const present = demoPeople.filter((w) => w.status === 'checked_in').length;
  const pct =
    !live && ready ? Math.round((present / Math.max(demoPeople.length, 1)) * 100) : 0;
  const displayScope =
    branch === 'all'
      ? scopeLabel
      : chips.find((c) => c.id === branch)?.label ?? scopeLabel;

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="Team directory" href="/(regional)/home" homeHref="/(regional)/home" replace />
      ) : fromProfile ? (
        <ScreenHeader title="Team directory" href="/(regional)/profile" replace />
      ) : null}
      <View style={styles.titleRow}>
        <Text style={styles.h}>Team</Text>
        <View style={styles.pillTeal}>
          <Text style={styles.pillTealText}>{totalPeople} people</Text>
        </View>
      </View>
      <View style={styles.deptPill}>
        <Icon name="map" size={12} color={colors.teal} />
        <Text style={styles.deptPillText}>{live ? scopeLabel : ready ? regionalMgr.badge : '…'}</Text>
      </View>
      <Text style={styles.crumb}>Branch → departments → people · {scopeLabel}</Text>

      <View style={styles.chips}>
        {chips.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => setBranch(c.id)}
            style={[styles.chip, branch === c.id && styles.chipOn]}
          >
            <Text style={[styles.chipText, branch === c.id && styles.chipTextOn]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder="Search departments or HOD"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>

      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{totalPeople}</Text>
          <Text style={styles.statLbl}>People</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{depts.length}</Text>
          <Text style={styles.statLbl}>Departments</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statVal, { color: colors.teal }]}>
            {live || !ready ? '—' : `${pct || 0}%`}
          </Text>
          <Text style={styles.statLbl}>In today</Text>
        </View>
      </View>

      <View style={styles.infoTeal}>
        <Icon name="info" size={16} color={colors.teal} />
        <View style={{ flex: 1 }}>
          <Text style={styles.infoTealTitle}>{displayScope}</Text>
          <Text style={styles.infoTealBody}>
            Branch chips filter your regional scope. Raise · Message · Raise to HR — no Promote /
            Transfer / Remove / Issue.
          </Text>
        </View>
      </View>

      <Text style={styles.section}>Departments · {displayScope}</Text>
      <View style={{ gap: 10, marginBottom: 12 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!loadError && depts.length === 0 ? (
          <Text style={styles.empty}>
            {live
              ? 'No departments with people in this scope yet.'
              : ready
                ? 'No matches.'
                : 'Loading…'}
          </Text>
        ) : null}
        {depts.map((d) => (
          <Pressable
            key={d.id}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: `/(regional)/team/${d.id}`,
                params: {
                  ...(fromHome ? { from: 'home' } : fromProfile ? { from: 'profile' } : {}),
                  branch,
                },
              } as never)
            }
          >
            <View style={[styles.icon, d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID ? { backgroundColor: colors.teal } : null]}>
              <Icon
                name={d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID ? 'shield' : 'users'}
                size={16}
                color={d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID ? '#fff' : colors.teal}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{d.name}</Text>
              <Text style={styles.meta}>
                {deptHeadText(d)} · {d.count || d.headcount} people
              </Text>
            </View>
            {live ? (
              <Chip label={`${d.count}`} tone="teal" />
            ) : ready ? (
              <Chip
                label={`${Math.min(100, 88 + ((d.count || 0) % 10))}%`}
                tone={(d.count || 0) > 5 ? 'teal' : 'success'}
              />
            ) : null}
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  pillTeal: {
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  pillTealText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  deptPill: {
    alignSelf: 'flex-start',
    marginTop: 10,
    marginBottom: 6,
    backgroundColor: colors.soft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deptPillText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  crumb: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 12 },
  chips: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 13, color: colors.ink },
  chipTextOn: { color: '#fff' },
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
  search: {
    flex: 1,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
  },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    ...shadow.card,
  },
  statVal: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  statLbl: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  infoTeal: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.teal,
    padding: 12,
    marginBottom: 16,
  },
  infoTealTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  infoTealBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
    lineHeight: 17,
  },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
});
