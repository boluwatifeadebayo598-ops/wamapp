import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader } from '../../../src/components';

import { useOrg } from '../../../src/context/OrgContext';
import {
  nationalMgr,
  nationalMgrBranchName,
  nationalMgrDepartments,
  nationalMgrWorkers,
} from '../../../src/data/mock';
import { loadTeamDirectory, type TeamDeptRow } from '../../../src/lib/people';
import { deptHeadText, LEADERSHIP_DEPT_ID } from '../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { isFromHome } from '../../../src/utils/navOrigin';
import { setTeamFromProfile, useTeamFromProfile } from '../../../src/utils/nationalNav';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

export default function NationalTeam() {
  useSeenOnFocus(['invite']);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const flagged = useTeamFromProfile();
  const fromProfile = from === 'profile' || flagged;
  const fromHome = isFromHome(from);
  useEffect(() => {
    if (from === 'profile') setTeamFromProfile(true);
  }, [from]);
  const { orgMode } = useOrg();
  const [q, setQ] = useState('');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveDepts, setLiveDepts] = useState<TeamDeptRow[] | null>(null);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [scopeLabel, setScopeLabel] = useState('');

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useSwrFocus({
    key: TAB_KEYS.team('national'),
    load: () => loadTeamDirectory('national'),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) {
        setScopeLabel(nationalMgrBranchName);
        return;
      }
      setLiveDepts(dir.departments);
      setPeopleCount(dir.people.length);
      setScopeLabel(dir.branchName || dir.scopeLabel || '');
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  const demoPeople = nationalMgrWorkers();
  const totalPeople = live ? (peopleCount ?? 0) : ready ? demoPeople.length : 0;
  const depts = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const rows = live ? (liveDepts ?? []) : ready ? nationalMgrDepartments() : [];
    return rows.filter(
      (d) => !qq || d.name.toLowerCase().includes(qq) || d.hodName.toLowerCase().includes(qq),
    );
  }, [q, live, liveDepts, ready]);

  const present = demoPeople.filter((w) => w.status === 'checked_in').length;
  const pct =
    !live && ready ? Math.round((present / Math.max(demoPeople.length, 1)) * 100) : 0;

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="Team directory" href="/(national)/home" homeHref="/(national)/home" replace />
      ) : fromProfile ? (
        <ScreenHeader title="Team directory" href="/(national)/profile" replace />
      ) : null}
      <View style={styles.titleRow}>
        <Text style={styles.h}>Team</Text>
        <View style={styles.pillTeal}>
          <Text style={styles.pillTealText}>{totalPeople} people</Text>
        </View>
      </View>
      <Pressable
        style={styles.inviteBtn}
        onPress={() => router.push('/(national)/people/activation' as never)}
        accessibilityRole="button"
        accessibilityLabel="Invite teammate"
      >
        <Icon name="user" size={16} color="#fff" />
        <Text style={styles.inviteBtnText}>Invite teammate</Text>
      </Pressable>
      <View style={styles.deptPill}>
        <Icon name="map" size={12} color={colors.teal} />
        <Text style={styles.deptPillText}>
          {orgMode === 'multi' && !live && ready
            ? `${nationalMgr.badge} · Your location`
            : `${scopeLabel} · Your location`}
        </Text>
      </View>
      <Text style={styles.crumb}>Departments at {scopeLabel} · all depts</Text>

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
          <Text style={styles.infoTealTitle}>Manager overview</Text>
          <Text style={styles.infoTealBody}>
            People across your org locations. You oversee, message and invite people — tickets,
            approvals and Promote / Transfer / Remove are HR/Admin only (recommend them to HR by message).
          </Text>
        </View>
      </View>

      <Text style={styles.section}>Departments</Text>
      <View style={{ gap: 10, marginBottom: 12 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!loadError && depts.length === 0 ? (
          <Text style={styles.empty}>
            {live
              ? 'No departments with people at this branch yet.'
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
                pathname: `/(national)/team/${d.id}`,
                params: fromHome ? { from: 'home' } : fromProfile ? { from: 'profile' } : {},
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
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.teal,
    borderRadius: radius.md,
    paddingVertical: 11,
    marginBottom: 10,
  },
  inviteBtnText: { color: '#fff', fontFamily: font.semibold, fontSize: 14 },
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
  crumb: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 14 },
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
