import React, { useMemo, useState, useCallback } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Avatar, Screen, ScreenHeader } from '../../../src/components';
import { getMyProfile } from '../../../src/lib/session';
import { listOrgPeople, type OrgPerson } from '../../../src/lib/people';
import { colors, font, radius } from '../../../src/theme/tokens';

import { TAB_KEYS, loadHrPeopleBundle } from '../../../src/lib/tabData';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';

export default function PeopleSelect() {
  const { action } = useLocalSearchParams<{ action: string }>();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);

  useSwrFocus({
    key: TAB_KEYS.peopleHr,
    load: loadHrPeopleBundle,
    onData: (b) => {
      setLive(b.live);
      setPeople(b.people);
      setLoading(false);
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return people;
    return people.filter(
      (w) =>
        w.name.toLowerCase().includes(s) ||
        w.jobTitle.toLowerCase().includes(s) ||
        w.branchName.toLowerCase().includes(s)
    );
  }, [people, q]);

  const title =
    action === 'promote'
      ? 'Select to promote'
      : action === 'transfer'
        ? 'Select to transfer'
        : 'Select to remove';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Select people" />
      <Text style={styles.h}>{title}</Text>
      <TextInput
        style={styles.search}
        placeholder="Find a person to manage"
        placeholderTextColor={colors.muted}
        value={q}
        onChangeText={setQ}
      />
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      ) : (
        <View style={{ gap: 8 }}>
          {filtered.length === 0 ? (
            <Text style={styles.empty}>
              {loading
                ? 'Loading…'
                : live
                  ? 'No teammates yet — invite people first.'
                  : 'No people found.'}
            </Text>
          ) : null}
          {filtered.map((w) => (
            <Pressable
              key={w.id}
              style={styles.row}
              onPress={() => {
                const path =
                  action === 'promote'
                    ? '/(hr)/people/promote'
                    : action === 'transfer'
                      ? '/(hr)/people/transfer'
                      : '/(hr)/people/remove';
                router.push({ pathname: path as never, params: { workerId: w.id } });
              }}
            >
              <Avatar initials={w.initials} userId={w.id} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{w.name}</Text>
                <Text style={styles.meta}>
                  {w.jobTitle} · {w.branchName}
                </Text>
              </View>
              <Text style={styles.chev}>›</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: {
    fontFamily: font.bold,
    fontSize: 22,
    color: colors.ink,
    letterSpacing: -0.4,
    marginBottom: 12,
  },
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
    marginBottom: 12,
  },
  row: {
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
  chev: { fontSize: 20, color: colors.muted },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 8 },
});
