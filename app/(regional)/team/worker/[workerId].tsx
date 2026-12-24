import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../../src/components';
import {
  departments,
  getWorker,
  regionalMgr,
  standingLabel,
  standingTone,
} from '../../../../src/data/mock';
import { useCachedDetail } from '../../../../src/hooks/useCachedDetail';
import { peekPerson } from '../../../../src/lib/cachedLookup';
import { getOrgPerson, type OrgPerson } from '../../../../src/lib/people';
import { colors, font, radius, shadow } from '../../../../src/theme/tokens';
import { HR_SHELL_USER, useOpenDm } from '../../../../src/lib/openDm';

export default function RegionalWorkerDetail() {
  const { workerId, from, deptId: deptParam } = useLocalSearchParams<{
    workerId: string;
    from?: string;
    deptId?: string;
  }>();
  const router = useRouter();
  const openDm = useOpenDm('/(regional)/chats');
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
      }
    : mock;

  const dept = w
    ? usingLive
      ? { name: live!.deptName }
      : departments.find((d) => d.id === w.deptId)
    : undefined;

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Profile" href="/(regional)/team" />
        <Text>Loading…</Text>
      </Screen>
    );
  }

  if (!w) {
    return (
      <Screen>
        <ScreenHeader title="Profile" href="/(regional)/team" />
        <Text>Worker not found</Text>
      </Screen>
    );
  }

  const dId = deptParam || w.deptId;
  const backHref =
    from === 'profile'
      ? `/(regional)/team/${dId}?from=profile`
      : `/(regional)/team/${dId}`;

  const modeLabel = w.mode === 'remote' ? 'Remote' : w.mode === 'hybrid' ? 'Hybrid' : 'On-site';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={w.name} href={backHref} replace />

      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Avatar initials={w.initials} userId={w.id} size={72} />
        <Text style={styles.name}>{w.name}</Text>
        <Text style={styles.role}>{w.role}</Text>
        <Text style={styles.loc}>
          {usingLive
            ? [dept?.name, w.branch].filter(Boolean).join(' · ') || '—'
            : `${dept?.name ?? 'Operations'} · ${w.branch} · Nigeria`}
        </Text>
        <View style={styles.tags}>
          <Chip label={usingLive ? (live!.role === 'hod' ? 'HOD' : live!.role) : 'Worker'} tone="teal" />
          {!usingLive ? (
            <>
              <Chip label={modeLabel} tone={w.mode === 'onsite' ? 'onsite' : 'remote'} />
              <Chip label={standingLabel(w.standing)} tone={standingTone(w.standing)} />
            </>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        {[
          ['Email', w.email],
          ['Phone', usingLive ? '—' : w.phone],
          ...(usingLive
            ? []
            : ([
                ['Joined', '2 Feb 2025'],
                ['Standing', `${standingLabel(w.standing)} · 0 open tickets`],
                ['Leave balance', '14 days annual'],
              ] as [string, string][])),
        ].map(([k, v], i, arr) => (
          <View key={k} style={[styles.row, i < arr.length - 1 && styles.border]}>
            <Text style={styles.k}>{k}</Text>
            <Text style={styles.v}>{v}</Text>
          </View>
        ))}
      </View>

      <Pressable
        style={styles.linkCard}
        onPress={() => router.push(`/(regional)/team/standing/${w.id}`)}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Standing Report</Text>
          <Text style={styles.linkSub}>Regional Manager · last 3 months</Text>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Text style={styles.section}>Raise</Text>
      <View style={styles.raiseRow}>
        {[
          { label: 'Commendation', icon: 'award' as const, route: '/(regional)/raise/commendation' },
          { label: 'Note', icon: 'edit' as const, route: '/(regional)/raise/note' },
          { label: 'Certificate', icon: 'file' as const, route: '/(regional)/raise/certificate' },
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

      <View style={styles.actionsCard}>
        <Pressable
          style={[styles.actionRow, styles.border]}
          onPress={() => {
            if (usingLive) {
              openDm(w.id, { name: w.name });
              return;
            }
            router.push('/(regional)/chats/directory' as never);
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
        <Pressable
          style={styles.actionRow}
          onPress={() => {
            if (usingLive) {
              openDm(HR_SHELL_USER, { name: 'HR', params: { adviseTicket: `raise-${w.id}` } });
              return;
            }
            router.navigate({
              pathname: '/(regional)/chats/[id]',
              params: {
                id: 'dm-funke',
                adviseTicket: `raise-${w.id}`,
              },
            });
          }}
        >
          <View style={styles.raiseIcon}>
            <Icon name="megaphone" size={18} color={colors.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.linkTitle}>Raise to HR</Text>
            <Text style={styles.linkSub}>Optional · escalate standing or conduct</Text>
          </View>
          <Icon name="chevron" size={18} color={colors.muted} />
        </Pressable>
      </View>

      <Text style={styles.hint}>
        Promote, transfer and remove are HR/Admin or CEO only, and tickets are issued by HR/Admin only — not available to Branch
        Manager.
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
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 12,
    overflow: 'hidden',
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, textAlign: 'right', flex: 1 },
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
  actionsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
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
