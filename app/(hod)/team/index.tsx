import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import { useOrg } from '../../../src/context/OrgContext';
import {
  hod,
  hodWorkers,
  standingLabel,
  standingTone,
  type Worker,
} from '../../../src/data/mock';
import { loadTeamDirectory, type OrgPerson } from '../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { isFromHome } from '../../../src/utils/navOrigin';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

type Filter = 'all' | 'onsite' | 'late' | 'attention';

type Row = {
  id: string;
  name: string;
  initials: string;
  role: string;
  branch: string;
  branchId: string;
  deptName: string;
  standing: Worker['standing'];
  mode: Worker['mode'];
  status: string;
};

function personToRow(p: OrgPerson): Row {
  return {
    id: p.id,
    name: p.name,
    initials: p.initials,
    role: p.jobTitle,
    branch: p.branchName,
    branchId: p.branchId ?? '',
    deptName: p.deptName,
    standing: 'none',
    mode: p.workMode,
    status: 'checked_in',
  };
}

function workerToRow(w: Worker): Row {
  return {
    id: w.id,
    name: w.name,
    initials: w.initials,
    role: w.role,
    branch: w.branch,
    branchId: w.branchId,
    deptName: 'Operations',
    standing: w.standing,
    mode: w.mode,
    status: w.status,
  };
}

function statusChip(w: Row): { label: string; tone: 'onsite' | 'remote' | 'warning' | 'success' } {
  if (w.status === 'late') return { label: 'Late', tone: 'warning' };
  if (w.status === 'away') return { label: 'Away', tone: 'warning' };
  if (w.mode === 'remote') return { label: 'Remote', tone: 'remote' };
  if (w.mode === 'hybrid') return { label: 'Hybrid', tone: 'remote' };
  return { label: 'On-site', tone: 'onsite' };
}

export default function HodTeam() {
  useSeenOnFocus(['invite']);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromProfile = from === 'profile';
  const fromHome = isFromHome(from);
  const { orgMode } = useOrg();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveRows, setLiveRows] = useState<Row[] | null>(null);
  const [scopeLabel, setScopeLabel] = useState('');

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useSwrFocus({
    key: TAB_KEYS.team('hod'),
    load: () => loadTeamDirectory('hod'),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) {
        setScopeLabel(hod.deptName);
        return;
      }
      setLiveRows(dir.people.map(personToRow));
      if (dir.deptName || dir.scopeLabel) setScopeLabel(dir.deptName || dir.scopeLabel);
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  const allRows = live
    ? (liveRows ?? [])
    : ready
      ? hodWorkers().map(workerToRow)
      : [];

  const people = useMemo(() => {
    let rows = [...allRows].sort((a, b) => a.name.localeCompare(b.name));
    const qq = q.trim().toLowerCase();
    if (qq) {
      rows = rows.filter(
        (w) => w.name.toLowerCase().includes(qq) || w.role.toLowerCase().includes(qq),
      );
    }
    if (filter === 'onsite') rows = rows.filter((w) => w.mode === 'onsite' && w.status === 'checked_in');
    if (filter === 'late') rows = rows.filter((w) => w.status === 'late');
    if (filter === 'attention')
      rows = rows.filter((w) =>
        ['needs_attention', 'at_risk', 'critical'].includes(w.standing),
      );
    return rows;
  }, [q, filter, allRows]);

  const totalOps = allRows.length;
  const badgeLabel = live
    ? scopeLabel
    : !ready
      ? '…'
      : orgMode === 'multi'
        ? hod.badge
        : hod.deptName;

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="Team directory" href="/(hod)/home" homeHref="/(hod)/home" replace />
      ) : fromProfile ? (
        <ScreenHeader title="Team directory" href="/(hod)/profile" replace />
      ) : null}
      <View style={styles.titleRow}>
        <Text style={styles.h}>Team</Text>
        <View style={styles.pillTeal}>
          <Text style={styles.pillTealText}>{totalOps} people</Text>
        </View>
      </View>
      <View style={styles.deptPill}>
        <Icon name="users" size={12} color={colors.teal} />
        <Text style={styles.deptPillText}>{badgeLabel} · Your department</Text>
      </View>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder="Search by name or role"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>

      <View style={styles.chipRow}>
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'onsite', label: 'On site' },
            { id: 'late', label: 'Late' },
            { id: 'attention', label: 'Attention+' },
          ] as const
        ).map((c) => (
          <Pressable
            key={c.id}
            onPress={() => setFilter(c.id)}
            style={[styles.chip, filter === c.id ? styles.chipOn : styles.chipSoft]}
          >
            <Text style={[styles.chipText, filter === c.id && styles.chipTextOn]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 8, marginTop: 6 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!loadError && people.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No people in your department yet.' : ready ? 'No matches.' : 'Loading…'}
          </Text>
        ) : null}
        {people.map((w) => {
          const st = statusChip(w);
          return (
            <Pressable
              key={w.id}
              style={styles.card}
              onPress={() => router.push(`/(hod)/team/worker/${w.id}`)}
            >
              <Avatar initials={w.initials} userId={w.id} size={44} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name}>{w.name}</Text>
                  {!live && ready ? <Chip label={st.label} tone={st.tone} /> : null}
                </View>
                <Text style={styles.meta}>
                  {w.role}
                  {w.deptName ? ` · ${w.deptName}` : ''}
                  {w.branch
                    ? ` · ${w.branch.replace(' HQ', '').replace(' Hub', '').replace(' Depot', '')}`
                    : ''}
                </Text>
              </View>
              {!live && ready ? (
                <Chip label={standingLabel(w.standing)} tone={standingTone(w.standing)} />
              ) : null}
            </Pressable>
          );
        })}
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
    marginBottom: 14,
    backgroundColor: colors.soft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deptPillText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  chipSoft: { backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    ...shadow.card,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 3 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 8 },
});
