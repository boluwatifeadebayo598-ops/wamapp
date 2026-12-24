import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../../src/components';
import { ListSkeleton } from '../../../../src/components/ListSkeleton';
import { LoadErrorState } from '../../../../src/components/LoadErrorState';
import { useLoadError } from '../../../../src/hooks/useLoadError';
import { useSwrFocus } from '../../../../src/hooks/useSwrFocus';
import { LEADERSHIP_DEPT_ID, LEADERSHIP_DEPT_NAME, type OrgPerson } from '../../../../src/lib/people';
import { TAB_KEYS, loadHrPeopleBundle } from '../../../../src/lib/tabData';
import { colors, font, radius, shadow } from '../../../../src/theme/tokens';
import { firstParam } from '../../../../src/utils/params';

const FILTERS = ['All', 'Workers', 'HODs', 'Remote', 'Hybrid'] as const;

/** HR/Admin: one department of the branch — its people, with search and filter chips. Back returns to the department cards. */
export default function HrDeptPeople() {
  const router = useRouter();
  const p = useLocalSearchParams<{ deptId: string; from?: string }>();
  const deptId = String(firstParam(p.deptId) ?? '');
  const from = firstParam(p.from);
  const lead = deptId === LEADERSHIP_DEPT_ID;
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [deptName, setDeptName] = useState(lead ? LEADERSHIP_DEPT_NAME : 'Department');
  const [ready, setReady] = useState(false);
  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // Same cached bundle as the People tab (prefetched): the list is there on the first frame.
  const { loading } = useSwrFocus({
    key: TAB_KEYS.peopleHr,
    load: loadHrPeopleBundle,
    tick,
    onData: ({ people: all, error }) => {
      setLoadError(error ?? null);
      const mine = all.filter((x) => (lead ? !x.deptId : x.deptId === deptId));
      setPeople(mine);
      if (!lead && mine[0]?.deptName) setDeptName(mine[0].deptName);
      setReady(true);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const head = people.find((x) => x.role === 'hod') ?? (lead ? people.find((x) => x.role === 'ceo') ?? people[0] : undefined);
  const list = useMemo(() => {
    let rows = people;
    if (filter === 'HODs') rows = rows.filter((x) => x.role === 'hod');
    if (filter === 'Workers') rows = rows.filter((x) => x.role !== 'hod');
    if (filter === 'Remote') rows = rows.filter((x) => x.workMode === 'remote');
    if (filter === 'Hybrid') rows = rows.filter((x) => x.workMode === 'hybrid');
    const s = q.trim().toLowerCase();
    if (s) rows = rows.filter((x) => x.name.toLowerCase().includes(s) || x.jobTitle.toLowerCase().includes(s));
    return rows;
  }, [people, filter, q]);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={deptName} href={from === 'profile' ? '/(hr)/people?from=profile' : '/(hr)/people'} />
      <Text style={styles.h}>{deptName}</Text>
      <Text style={styles.sub}>
        {ready ? `${people.length} ${people.length === 1 ? 'person' : 'people'}` : 'Loading…'}
        {head ? ` · ${lead ? head.jobTitle || 'Lead' : 'HOD'}: ${head.name}` : ''}
      </Text>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder="Search name or role"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>
      <View style={styles.chips}>
        {FILTERS.map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f ? styles.chipOn : styles.chipSoft]}>
            <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{f}</Text>
          </Pressable>
        ))}
      </View>

      <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
      {loading && !ready ? (
        <ListSkeleton rows={4} />
      ) : (
        <View style={styles.listCard}>
          {list.map((w, i) => (
            <Pressable
              key={w.id}
              style={[styles.row, i < list.length - 1 && styles.border]}
              onPress={() =>
                router.push({ pathname: '/(hr)/people/[workerId]', params: { workerId: w.id, ...(from ? { from } : {}) } } as never)
              }
            >
              <Avatar initials={w.initials} userId={w.id} size={40} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name}>{w.name}</Text>
                  {w.role === 'hod' ? <Chip label="HOD" tone="teal" /> : null}
                  <Chip label={w.workMode === 'remote' ? 'Remote' : w.workMode === 'hybrid' ? 'Hybrid' : 'On-site'} tone={w.workMode === 'onsite' ? 'onsite' : 'remote'} />
                </View>
                <Text style={styles.meta} numberOfLines={1}>
                  {w.jobTitle || w.role} · {w.branchName.replace(' HQ', '')}
                </Text>
              </View>
              <Icon name="chevron" size={18} color={colors.muted} />
            </Pressable>
          ))}
          {!loadError && ready && list.length === 0 ? (
            <Text style={styles.empty}>No people match this filter.</Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5 },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 12 },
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
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, padding: 16 },
});
