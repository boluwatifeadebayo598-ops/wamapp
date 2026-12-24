import React, { useState, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import {
  departments,
  standingLabel,
  standingTone,
  workersByDept,
  type StandingBadge,
  type WorkMode,
} from '../../../src/data/mock';
import { listOrgDepartments, listOrgPeople, type OrgPerson } from '../../../src/lib/people';
import { colors, font, radius } from '../../../src/theme/tokens';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';

export default function DeptPulse() {
  const { deptId } = useLocalSearchParams<{ deptId: string }>();
  const router = useRouter();
  const demoDept = departments.find((d) => d.id === String(deptId));
  const demoPeople = workersByDept(String(deptId));

  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [deptName, setDeptName] = useState('Department');
  const [hodLabel, setHodLabel] = useState('—');
  const [people, setPeople] = useState<
    Array<{
      id: string;
      name: string;
      initials: string;
      meta: string;
      standing?: StandingBadge;
      mode?: WorkMode;
    }>
  >([]);

  useSwrFocus({
    key: `ceo.deptpulse.${String(deptId)}`,
    load: async () => {
      const [d, p] = await Promise.all([listOrgDepartments(), listOrgPeople({ deptId: String(deptId) })]);
      return { d, p };
    },
    onData: ({ d, p }) => {
      const { departments: deps, live: depLive } = d;
      const { people: roster, live: peopleLive } = p;
      const isLive = depLive || peopleLive;
      setLive(isLive);
      setReady(true);
      if (isLive) {
        const d = deps.find((x) => x.id === String(deptId));
        setDeptName(d?.name ?? 'Department');
        setHodLabel('—');
        setPeople(
          roster.map((p: OrgPerson) => ({
            id: p.id,
            name: p.name,
            initials: p.initials,
            meta: p.jobTitle || p.role,
            // Prefer empty over invented standing scores.
            standing: undefined,
            mode: undefined,
          })),
        );
      } else {
        setDeptName(demoDept?.name ?? 'Department');
        setHodLabel(demoDept?.hodName ?? '—');
        setPeople(
          demoPeople.map((w) => ({
            id: w.id,
            name: w.name,
            initials: w.initials,
            meta: `${w.role} · ${w.status.replace('_', ' ')}`,
            standing: w.standing,
            mode: w.mode,
          })),
        );
      }
    },
  });

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={`${ready ? deptName : '…'} pulse`} />
      <Text style={styles.p}>
        {!ready
          ? 'Loading…'
          : live
            ? `${people.length} on roster`
            : `HOD · ${hodLabel} · ${people.length} on roster`}
      </Text>
      <View style={{ gap: 10, marginTop: 4 }}>
        {ready && people.length === 0 ? (
          <Text style={styles.p}>
            {live ? 'No people in this department yet.' : 'No people.'}
          </Text>
        ) : null}
        {people.map((w) => (
          <Pressable
            key={w.id}
            style={styles.card}
            onPress={() => router.push(`/(ceo)/team/worker/${w.id}`)}
          >
            <Avatar initials={w.initials} userId={w.id} size={40} />
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{w.name}</Text>
                {!live && w.mode ? (
                  <Chip
                    label={w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site'}
                    tone={w.mode === 'onsite' ? 'onsite' : 'remote'}
                  />
                ) : null}
              </View>
              <Text style={styles.meta}>{w.meta}</Text>
            </View>
            {!live && w.standing != null ? (
              <Chip label={standingLabel(w.standing)} tone={standingTone(w.standing)} />
            ) : (
              <Icon name="chevron" size={18} color={colors.muted} />
            )}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 8 },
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
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
});
