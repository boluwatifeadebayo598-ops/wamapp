import React, { useMemo, useState, useCallback } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import {
  departments,
  getWorker,
  standingLabel,
  standingTone,
  workersByDept,
  type Worker,
} from '../../../src/data/mock';
import { type OrgPerson } from '../../../src/lib/people';
import { ListSkeleton } from '../../../src/components/ListSkeleton';
import { useTeamDept } from '../../../src/hooks/useTeamDept';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useLoadError } from '../../../src/hooks/useLoadError';

type Filter = 'all' | 'onsite' | 'remote' | 'hybrid' | 'late' | 'attention';

type Row = {
  id: string;
  name: string;
  initials: string;
  role: string;
  branch: string;
  branchId: string;
  mode: Worker['mode'];
  status: string;
  standing: Worker['standing'];
  isHod: boolean;
};

function personToRow(p: OrgPerson): Row {
  return {
    id: p.id,
    name: p.name,
    initials: p.initials,
    role: p.jobTitle,
    branch: p.branchName,
    branchId: p.branchId ?? '',
    mode: p.workMode,
    status: 'checked_in',
    standing: 'none',
    isHod: p.role === 'hod',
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
    mode: w.mode,
    status: w.status,
    standing: w.standing,
    isHod: !!w.isHod,
  };
}

function standingChipLabel(s: string) {
  if (s === 'needs_attention') return 'Attention';
  if (s === 'at_risk') return 'At risk';
  return standingLabel(s as never);
}

function statusLine(w: { role: string; status: string; mode: string; branch: string; isHod?: boolean }) {
  if (w.isHod) return `HOD · ${w.branch}`;
  if (w.status === 'late') return `${w.role} · late`;
  if (w.status === 'away') return `${w.role} · away`;
  if (w.mode === 'remote') return `${w.role} · remote · checked in`;
  return `${w.role} · ${w.branch}`;
}

export default function DeptPeople() {
  const { deptId, branchId } = useLocalSearchParams<{ deptId: string; branchId?: string }>();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveRows, setLiveRows] = useState<Row[] | null>(null);
  const [deptName, setDeptName] = useState(
    departments.find((d) => d.id === deptId)?.name ?? 'Department',
  );

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useTeamDept({
    role: 'ceo',
    deptId: String(deptId),
    branchFilter: branchId ? String(branchId) : undefined,
    tick,
    onResult: (res) => {
      setLoadError(res.error ?? null);
      setLive(res.live);
      setReady(true);
      if (!res.live) return;
      setLiveRows(res.people.map(personToRow));
      setDeptName(res.deptName || deptName);
    },
  });

  const demoPeople = workersByDept(String(deptId), branchId ? String(branchId) : undefined);
  const people = live
    ? (liveRows ?? [])
    : ready
      ? demoPeople.map(workerToRow)
      : [];
  const hod =
    people.find((w) => w.isHod) ??
    (live
      ? undefined
      : (() => {
          const d = departments.find((x) => x.id === deptId);
          const w = d ? getWorker(d.hodId) : undefined;
          return w ? workerToRow(w) : undefined;
        })());

  const filtered = useMemo(() => {
    return people.filter((w) => {
      if (q.trim()) {
        const s = q.toLowerCase();
        if (!w.name.toLowerCase().includes(s) && !w.role.toLowerCase().includes(s)) return false;
      }
      if (filter === 'onsite') return w.mode === 'onsite';
      if (filter === 'remote') return w.mode === 'remote';
      if (filter === 'hybrid') return w.mode === 'hybrid';
      if (filter === 'late') return w.status === 'late';
      if (filter === 'attention')
        return ['needs_attention', 'at_risk', 'critical'].includes(w.standing);
      return true;
    });
  }, [people, q, filter]);

  const present = live ? 0 : people.filter((w) => w.status === 'checked_in').length;
  const late = live ? 0 : people.filter((w) => w.status === 'late').length;
  const out = live ? people.length : Math.max(people.length - present - late, 0);
  const inToday = live ? 0 : Math.round((present / Math.max(people.length, 1)) * 100);
  const needReview = live
    ? 0
    : people.filter((w) => ['needs_attention', 'at_risk', 'critical'].includes(w.standing)).length;

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: `All ${people.length}` },
    { id: 'onsite', label: 'On-site' },
    { id: 'remote', label: 'Remote' },
    { id: 'hybrid', label: 'Hybrid' },
    { id: 'late', label: 'Late' },
    { id: 'attention', label: 'Attention+' },
  ];

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={deptName} />

      {hod ? (
        <View style={styles.hodCard}>
          <View style={styles.hodTop}>
            <Avatar initials={hod.initials} userId={hod.id} size={48} />
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.hodName}>{hod.name}</Text>
                {!live && ready ? (
                  <Chip
                    label={hod.mode === 'remote' ? 'Remote' : hod.mode === 'hybrid' ? 'Hybrid' : 'On-site'}
                    tone={hod.mode === 'onsite' ? 'onsite' : 'remote'}
                  />
                ) : (
                  <Chip label="HOD" tone="teal" />
                )}
              </View>
              <Text style={styles.hodMeta}>Head of Department · {hod.branch}</Text>
            </View>
            {!live && ready ? (
              <Chip label={standingLabel(hod.standing)} tone={standingTone(hod.standing)} />
            ) : null}
          </View>
          <View style={styles.hodStats}>
            <View style={styles.hodStat}>
              <Text style={styles.hodStatVal}>{people.length}</Text>
              <Text style={styles.hodStatLbl}>People</Text>
            </View>
            <View style={styles.hodStat}>
              <Text style={styles.hodStatVal}>{live || !ready ? '—' : `${inToday}%`}</Text>
              <Text style={styles.hodStatLbl}>In today</Text>
            </View>
            <View style={styles.hodStat}>
              <Text style={[styles.hodStatVal, { color: colors.warning }]}>
                {live || !ready ? '—' : needReview}
              </Text>
              <Text style={styles.hodStatLbl}>Need review</Text>
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.attCard}>
        <View style={styles.attTop}>
          <Text style={styles.attPct}>{live ? people.length : ready ? `${inToday}%` : '—'}</Text>
          <Text style={styles.attMeta}>
            {live
              ? `${people.length} people in scope`
              : `${present} / ${people.length} on site`}
          </Text>
        </View>
        {!live && ready ? (
          <>
            <View style={styles.bar}>
              <View style={[styles.seg, { flex: Math.max(present, 1), backgroundColor: colors.teal }]} />
              <View style={[styles.seg, { flex: Math.max(late, 1), backgroundColor: colors.gold }]} />
              <View style={[styles.seg, { flex: Math.max(out, 1), backgroundColor: colors.line }]} />
            </View>
            <View style={styles.legend}>
              <Text style={styles.leg}>● {present}</Text>
              <Text style={[styles.leg, { color: colors.gold }]}>● {late} late</Text>
              <Text style={[styles.leg, { color: colors.muted }]}>● {out} out</Text>
            </View>
          </>
        ) : null}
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

      <View style={styles.filters}>
        {filters.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => setFilter(f.id)}
            style={[styles.filterChip, filter === f.id && styles.filterOn]}
          >
            <Text style={[styles.filterText, filter === f.id && styles.filterTextOn]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.section}>People</Text>
        <Text style={styles.seeAll}>See all {people.length}</Text>
      </View>

      <View style={styles.listCard}>
        {filtered.map((w, i) => (
          <Pressable
            key={w.id}
            style={[styles.row, i < filtered.length - 1 && styles.border]}
            onPress={() => router.push(`/(ceo)/team/worker/${w.id}`)}
          >
            <Avatar initials={w.initials} userId={w.id} size={42} />
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{w.name}</Text>
                {!live && ready ? (
                  <Chip
                    label={
                      w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site'
                    }
                    tone={w.mode === 'onsite' ? 'onsite' : 'remote'}
                  />
                ) : live && w.isHod ? (
                  <Chip label="HOD" tone="teal" />
                ) : null}
              </View>
              <Text style={styles.meta}>
                {live ? `${w.role} · ${w.branch}` : statusLine(w)}
              </Text>
            </View>
            {!live && ready ? (
              <Chip label={standingChipLabel(w.standing)} tone={standingTone(w.standing)} />
            ) : null}
          </Pressable>
        ))}
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!ready && !loadError ? <ListSkeleton rows={5} /> : null}
        {ready && !loadError && filtered.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No people in this department for your scope.' : 'No people match this filter.'}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hodCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
    ...shadow.card,
  },
  hodTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  hodName: { fontFamily: font.bold, fontSize: 16, color: colors.ink },
  hodMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  hodStats: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  hodStat: { flex: 1, alignItems: 'center' },
  hodStatVal: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  hodStatLbl: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  attCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 14,
  },
  attTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  attPct: { fontFamily: font.bold, fontSize: 24, color: colors.ink },
  attMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 10 },
  seg: { height: 8 },
  legend: { flexDirection: 'row', gap: 14, marginTop: 8 },
  leg: { fontFamily: font.medium, fontSize: 11, color: colors.teal },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  search: { flex: 1, paddingVertical: 11, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.soft,
  },
  filterOn: { backgroundColor: colors.teal },
  filterText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  filterTextOn: { color: '#fff' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 8 },
  seeAll: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  name: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { padding: 20, textAlign: 'center', fontFamily: font.regular, fontSize: 13, color: colors.muted },
});
