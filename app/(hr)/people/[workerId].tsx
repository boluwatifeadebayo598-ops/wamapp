import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import {
  addChat,
  departments,
  getChat,
  getWorker,
  hrBranchName,
  isHrBranchWorker,
  standingLabel,
  standingTone,
} from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekPerson } from '../../../src/lib/cachedLookup';
import { getOrgPerson, type OrgPerson } from '../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { firstParam } from '../../../src/utils/params';
import { HR_SHELL_USER, useOpenDm } from '../../../src/lib/openDm';

export default function HrWorkerProfile() {
  const params = useLocalSearchParams<{ workerId: string; from?: string }>();
  const workerId = firstParam(params.workerId);
  const from = firstParam(params.from);
  const router = useRouter();
  const openDm = useOpenDm('/(hr)/chats');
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
  const mockOk = !!mock && isHrBranchWorker(mock);
  const usingLive = sessionLive === true && livePerson !== null;
  const booting = sessionLive === null;

  const w = usingLive
    ? {
        id: livePerson!.id,
        name: livePerson!.name,
        initials: livePerson!.initials,
        role: livePerson!.jobTitle,
        deptId: livePerson!.deptId ?? '',
        branch: livePerson!.branchName,
        branchId: livePerson!.branchId ?? '',
        mode: livePerson!.workMode,
        status: 'checked_in',
        phone: '',
        email: livePerson!.email ?? '',
        standing: 'none' as const,
        isHod: livePerson!.role === 'hod',
      }
    : mockOk
      ? { ...mock!, isHod: !!mock!.isHod }
      : undefined;

  const dept = w
    ? usingLive
      ? { name: livePerson!.deptName }
      : departments.find((d) => d.id === w.deptId)
    : undefined;

  const goPeople = () => {
    router.dismissTo(
      (from === 'profile' ? '/(hr)/people?from=profile' : '/(hr)/people') as never,
    );
  };

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Profile" onBack={goPeople} />
        <Text>Loading…</Text>
      </Screen>
    );
  }

  if (!w) {
    return (
      <Screen>
        <ScreenHeader title="Profile" onBack={goPeople} />
        <Text>Worker not in your directory.</Text>
      </Screen>
    );
  }

  const modeLabel = w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site';

  const openMessage = () => {
    if (usingLive) {
      openDm(w.id, { name: w.name });
      return;
    }
    const id = `dm-${w.id}`;
    if (!getChat(id)) {
      addChat({
        id,
        kind: 'dm',
        title: w.name,
        subtitle: `DM · ${w.role}`,
        unread: 0,
        preview: 'New conversation',
        at: 'Now',
        memberIds: [w.id],
        messages: [],
      });
    }
    router.push(`/(hr)/chats/${id}` as never);
  };

  const fromParams = from ? { from } : {};

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title="Profile"
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
            return;
          }
          goPeople();
        }}
      />

      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Avatar initials={w.initials} userId={w.id} size={72} />
        <Text style={styles.name}>{w.name}</Text>
        <Text style={styles.role}>
          {w.role}
          {w.isHod ? ' · HOD' : ''} · {dept?.name ?? 'Team'}
        </Text>
        <Text style={styles.loc}>
          {usingLive ? w.branch : `${hrBranchName} · Nigeria · Joined Mar 2024`}
        </Text>
        <View style={styles.tags}>
          {usingLive ? (
            <Chip label={w.isHod ? 'HOD' : livePerson!.role} tone="teal" />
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
        onPress={() =>
          router.push({ pathname: '/(hr)/people/standing', params: { workerId: w.id } })
        }
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Standing Report</Text>
          <Text style={styles.linkSub}>Last 3 months</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

            <Pressable
        style={styles.linkCard}
        onPress={() =>
          router.push({
            pathname: '/(hr)/people/attendance',
            params: { workerId: w.id },
          } as never)
        }
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Attendance History</Text>
          <Text style={styles.linkSub}>Calendar · punches for this person</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

<Pressable
        style={styles.linkCard}
        onPress={() =>
          router.push({
            pathname: '/(hr)/people/issue-ticket',
            params: { workerId: w.id, ...fromParams },
          } as never)
        }
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Issue ticket</Text>
          <Text style={styles.linkSub}>Conduct · performance · other</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Text style={styles.section}>People management</Text>
      <View style={{ gap: 8, marginBottom: 12 }}>
        {[
          {
            title: 'Promote',
            sub: 'Change role title',
            route: '/(hr)/people/promote',
          },
          {
            title: 'Transfer',
            sub: 'Move branch / department',
            route: '/(hr)/people/transfer',
          },
          {
            title: 'Remove',
            sub: 'Ends access · keeps history',
            route: '/(hr)/people/remove',
            danger: true,
          },
        ].map((a) => (
          <Pressable
            key={a.title}
            style={styles.linkCard}
            onPress={() =>
              router.push({
                pathname: a.route as never,
                params: { workerId: w.id, ...fromParams },
              } as never)
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.linkTitle, a.danger ? { color: colors.danger } : null]}>
                {a.title}
              </Text>
              <Text style={styles.linkSub}>{a.sub}</Text>
            </View>
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.msgCard} onPress={openMessage}>
        <View style={styles.raiseIcon}>
          <Icon name="chat" size={18} color={colors.teal} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Message {w.name.split(' ')[0]}</Text>
          <Text style={styles.linkSub}>Open a direct chat</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>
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
  section: {
    fontFamily: font.semibold,
    fontSize: 15,
    color: colors.ink,
    marginTop: 6,
    marginBottom: 10,
  },
  raiseIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
});
