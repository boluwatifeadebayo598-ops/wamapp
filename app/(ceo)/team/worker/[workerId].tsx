import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../../src/components';
import {
  departments,
  getWorker,
  standingLabel,
  standingTone,
} from '../../../../src/data/mock';
import { useCachedDetail } from '../../../../src/hooks/useCachedDetail';
import { peekPerson } from '../../../../src/lib/cachedLookup';
import { getOrgPerson, type OrgPerson } from '../../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../../src/theme/tokens';
import { HR_SHELL_USER, useOpenDm } from '../../../../src/lib/openDm';

export default function WorkerDetail() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const openDm = useOpenDm('/(ceo)/chats');
  // The person is usually already in a cached list (Team / People): paint them now, refine behind it.
  const [sessionLive, setSessionLive] = useState<boolean | null>(() => (peekPerson(String(workerId)) ? true : null));
  const { item: livePerson } = useCachedDetail<OrgPerson>({
    id: String(workerId),
    label: 'person',
    seed: () => peekPerson(String(workerId)),
    load: async () => {
      const { person, live } = await getOrgPerson(String(workerId));
      setSessionLive(live);
      return live ? person : null;
    },
  });

  const mock = sessionLive === false ? getWorker(String(workerId)) : undefined;
  const usingLive = sessionLive === true && livePerson !== null;
  const live = usingLive ? livePerson : null;
  const booting = sessionLive === null;

  const w = usingLive
    ? {
        id: live!.id,
        name: live!.name,
        initials: live!.initials,
        role: live!.jobTitle,
        deptId: live!.deptId ?? '',
        branch: live!.branchName,
        branchId: live!.branchId ?? '',
        mode: live!.workMode,
        status: 'checked_in',
        phone: '',
        email: live!.email ?? '',
        standing: 'none' as const,
        isHod: live!.role === 'hod',
      }
    : mock
      ? { ...mock, isHod: !!mock.isHod }
      : undefined;

  const dept = w
    ? usingLive
      ? { name: live!.deptName }
      : departments.find((d) => d.id === w.deptId)
    : undefined;

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Profile" />
        <Text>Loading…</Text>
      </Screen>
    );
  }

  if (!w) {
    return (
      <Screen>
        <ScreenHeader title="Profile" />
        <Text>Worker not found</Text>
      </Screen>
    );
  }

  const modeLabel = w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" />

      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Avatar initials={w.initials} userId={w.id} size={72} />
        <Text style={styles.name}>{w.name}</Text>
        <Text style={styles.role}>
          {w.role}
          {w.isHod ? ' · HOD' : ''} · {dept?.name ?? 'Team'}
        </Text>
        <Text style={styles.loc}>
          {w.branch}
          {usingLive ? '' : ' · Nigeria · Joined Mar 2024'}
        </Text>
        <View style={styles.tags}>
          {usingLive ? (
            <>
              <Chip label={live!.role === 'hod' ? 'HOD' : live!.role} tone="teal" />
              <Chip label={modeLabel} tone={w.mode === 'onsite' ? 'onsite' : 'remote'} />
            </>
          ) : (
            <>
              <Chip label={standingLabel(w.standing)} tone={standingTone(w.standing)} />
              <Chip label={modeLabel} tone={w.mode === 'onsite' ? 'onsite' : 'remote'} />
              <Chip
                label={w.status === 'away' ? 'Away' : 'Active'}
                tone={w.status === 'away' ? 'warning' : 'success'}
              />
            </>
          )}
        </View>
      </View>

      {!usingLive ? (
        <View style={styles.metrics}>
          <View style={styles.metric}>
            <Text style={styles.mv}>78%</Text>
            <Text style={styles.mk}>Attendance</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.mv}>2</Text>
            <Text style={styles.mk}>Tickets</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.mv}>3</Text>
            <Text style={styles.mk}>Requests</Text>
          </View>
        </View>
      ) : null}

      <Pressable
        style={styles.linkCard}
        onPress={() => router.push(`/(ceo)/team/standing/${w.id}`)}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Standing Report</Text>
          <Text style={styles.linkSub}>CEO-only · last 3 months</Text>
        </View>
        <Chip label="CEO" tone="warning" />
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Pressable
        style={styles.linkCard}
        onPress={() =>
          router.push({
            pathname: '/(ceo)/team/worker/attendance',
            params: { workerId: w.id },
          } as never)
        }
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Attendance History</Text>
          <Text style={styles.linkSub}>Calendar · lateness</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Text style={styles.section}>Raise</Text>
      <View style={styles.raiseRow}>
        {[
          { label: 'Commendation', icon: 'award' as const, route: '/(ceo)/raise/commendation' },
          { label: 'Note', icon: 'edit' as const, route: '/(ceo)/raise/note' },
          { label: 'Certificate', icon: 'file' as const, route: '/(ceo)/raise/certificate' },
        ].map((a) => (
          <Pressable
            key={a.label}
            style={styles.raiseCard}
            onPress={() =>
              router.push({ pathname: a.route as never, params: { workerId: w.id } })
            }
          >
            <View style={styles.raiseIcon}>
              <Icon name={a.icon} size={18} color={colors.teal} />
            </View>
            <Text style={styles.raiseLabel}>{a.label}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable
        style={styles.msgCard}
        onPress={() => {
          if (usingLive) {
            openDm(w.id, { name: w.name });
            return;
          }
          router.push('/(ceo)/chats/directory' as never);
        }}
      >
        <View style={styles.raiseIcon}>
          <Icon name="chat" size={18} color={colors.teal} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Message {w.name.split(' ')[0]}</Text>
          <Text style={styles.linkSub}>Open a direct chat</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Text style={styles.hint}>
        Promote, transfer, and remove live in Profile → People management.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12 },
  role: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  loc: { fontFamily: font.semibold, fontSize: 13, color: colors.teal, marginTop: 4 },
  tags: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  metrics: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  metric: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
    alignItems: 'center',
  },
  mv: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  mk: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 10,
    ...shadow.card,
  },
  linkTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  linkSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  section: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginTop: 6, marginBottom: 10 },
  raiseRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  raiseCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 8,
  },
  raiseIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  raiseLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.ink },
  msgCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
  },
  hint: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 8,
  },
});
