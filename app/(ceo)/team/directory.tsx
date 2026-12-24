import React, { useMemo, useState, useCallback } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Avatar, Chip, Screen, ScreenHeader } from '../../../src/components';
import { useOrg } from '../../../src/context/OrgContext';
import { branches, standingLabel, standingTone, workers } from '../../../src/data/mock';
import { loadTeamDirectory, type OrgBranch, type OrgPerson } from '../../../src/lib/people';
import { teamDirKey } from '../../../src/lib/tabKeys';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { colors, font, radius } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useLoadError } from '../../../src/hooks/useLoadError';

type Row = {
  id: string;
  name: string;
  initials: string;
  role: string;
  branch: string;
  branchId: string;
  standing?: string;
};

function personToRow(p: OrgPerson): Row {
  return {
    id: p.id,
    name: p.name,
    initials: p.initials,
    role: p.jobTitle,
    branch: p.branchName,
    branchId: p.branchId ?? '',
  };
}

export default function PeopleDirectory() {
  const router = useRouter();
  const { orgMode } = useOrg();
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState<string>('all');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveRows, setLiveRows] = useState<Row[] | null>(null);
  const [liveBranches, setLiveBranches] = useState<OrgBranch[] | null>(null);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // Same cached directory as the Team tab (prefetched): the list paints on the first frame, refreshes on focus.
  useSwrFocus({
    key: teamDirKey('ceo'),
    load: () => loadTeamDirectory('ceo'),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) return;
      setLiveRows(dir.people.map(personToRow));
      setLiveBranches(dir.branchChips);
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  const branchChips = live
    ? (liveBranches ?? [])
    : ready
      ? branches.map((b) => ({ id: b.id, name: b.countryCode }))
      : [];

  const filtered = useMemo(() => {
    const source: Row[] = live
      ? (liveRows ?? [])
      : ready
        ? workers.map((w) => ({
            id: w.id,
            name: w.name,
            initials: w.initials,
            role: w.role,
            branch: w.branch,
            branchId: w.branchId,
            standing: w.standing,
          }))
        : [];
    return source.filter((w) => {
      if (orgMode === 'multi' && branch !== 'all' && w.branchId !== branch) return false;
      if (!q.trim()) return true;
      const s = q.toLowerCase();
      return (
        w.name.toLowerCase().includes(s) ||
        w.role.toLowerCase().includes(s) ||
        w.branch.toLowerCase().includes(s)
      );
    });
  }, [q, branch, orgMode, live, liveRows, ready]);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="People directory" />
      <Text style={styles.h}>People directory</Text>
      <TextInput
        style={styles.search}
        placeholder={orgMode === 'single' ? 'Search by name' : 'Search people'}
        placeholderTextColor={colors.muted}
        value={q}
        onChangeText={setQ}
      />
      {orgMode === 'multi' ? (
        <View style={styles.chips}>
          <Pressable
            onPress={() => setBranch('all')}
            style={[styles.chip, branch === 'all' && styles.chipOn]}
          >
            <Text style={[styles.chipText, branch === 'all' && styles.chipTextOn]}>All</Text>
          </Pressable>
          {branchChips.map((b) => (
            <Pressable
              key={b.id}
              onPress={() => setBranch(b.id)}
              style={[styles.chip, branch === b.id && styles.chipOn]}
            >
              <Text style={[styles.chipText, branch === b.id && styles.chipTextOn]}>
                {b.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ gap: 10, marginTop: 8 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!loadError && filtered.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No people match this filter.' : ready ? 'No matches.' : 'Loading…'}
          </Text>
        ) : null}
        {filtered.map((w) => (
          <Pressable
            key={w.id}
            style={styles.card}
            onPress={() => router.push(`/(ceo)/team/worker/${w.id}`)}
          >
            <Avatar initials={w.initials} userId={w.id} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{w.name}</Text>
              <Text style={styles.meta}>
                {w.role} · {w.branch}
              </Text>
            </View>
            {!live && ready && w.standing ? (
              <Chip
                label={standingLabel(w.standing as never)}
                tone={standingTone(w.standing as never)}
              />
            ) : null}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4, marginBottom: 12 },
  search: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 10,
  },
  chips: { flexDirection: 'row', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  chipTextOn: { color: '#fff' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
  },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 12 },
});
