import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Chip, EditableAvatar, Icon, Screen, ScreenHeader } from '../../src/components';
import { useAttendance } from '../../src/context/AttendanceContext';
import { standingLabel, worker, workerTickets } from '../../src/data/mock';
import { allowDemoLogin } from '../../src/lib/appEnv';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../../src/lib/me';
import { colors, font, radius, shadow } from '../../src/theme/tokens';
import { homeForRole, setDemoRole, signOut } from '../../src/utils/storage';
import { ProfileHelpRows } from '../../src/components/ProfileHelpRows';
import { DeleteAccountButton } from '../../src/components/DeleteAccountButton';
import { LegalLinks } from '../../src/components/LegalLinks';

const demoFallback = {
  name: worker.name,
  initials: worker.initials,
  title: worker.title,
  org: worker.org,
  email: worker.email,
  phone: worker.phone,
};

export default function WorkerProfile() {
  const router = useRouter();
  const a = useAttendance();
  const [me, setMe] = useState<DisplayMe>(blankDisplayMe());
  const [meReady, setMeReady] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadDisplayMe(demoFallback).then((next) => {
        if (active) {
          setMe(next);
          setMeReady(true);
        }
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const showDemo = meReady && allowDemoLogin() && !me.live;
  const openTickets = me.live
    ? 0
    : workerTickets().filter((t) => t.status === 'open' || t.status === 'contested').length;

  const links = [
    {
      title: 'Standing report',
      sub: !meReady || me.live
        ? 'Your standing'
        : `${standingLabel(worker.standing)} · ${worker.standingPct}% · full depth`,
      icon: 'award' as const,
      route: '/(worker)/standing',
    },
    {
      title: 'Tickets on me',
      sub: !meReady || me.live ? 'Ack / Contest' : `${openTickets} open · Ack / Contest`,
      icon: 'ticket' as const,
      route: '/(worker)/tickets',
    },
    {
      title: 'Complaints',
      sub: 'Compose · sent to HR/CEO',
      icon: 'megaphone' as const,
      route: '/(worker)/complaints',
    },
  ];

  const detailRows: [string, string][] = !meReady || me.live
    ? [
        ['Email', me.email || '—'],
        ...(me.phone ? ([['Phone', me.phone]] as [string, string][]) : []),
        ...(me.title ? ([['Job title', me.title]] as [string, string][]) : []),
        ...(me.deptName || me.branchName
          ? ([['Department', [me.deptName, me.branchName].filter(Boolean).join(' · ')]] as [
              string,
              string,
            ][])
          : []),
        ['App role', me.roleLabel],
      ]
    : [
        ['Email', worker.email],
        ['Phone', worker.phone],
        ['Department', `${worker.deptName} · ${worker.branchName}`],
        ['Manager', `${worker.managerName} · ${worker.managerTitle}`],
        ['Joined', worker.joined],
      ];

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" href="/(worker)/home" replace />

      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        <EditableAvatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} size={88} disabled={!me.live} />
        <Text style={styles.name}>{me.name}</Text>
        <Text style={styles.role}>
          {!meReady || me.live
            ? [me.title, me.roleLabel].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ')
            : `${me.title} · Worker`}
        </Text>
        <Text style={styles.org}>
          {!meReady || me.live
            ? [me.org, me.deptName, me.branchName].filter(Boolean).join(' · ')
            : `${worker.org} · ${worker.deptName} · ${worker.branchName}`}
        </Text>
        <View style={styles.badges}>
          <Chip label={!meReady || me.live ? (me.roleLabel || 'Member') : 'Worker'} tone="teal" />
          {meReady && !me.live ? <Chip label="On-site" tone="onsite" /> : null}
          <Chip
            label={a.status === 'in' ? 'Checked in' : a.status === 'done' ? 'Checked out' : 'Not in'}
            tone={a.status === 'in' ? 'success' : 'neutral'}
          />
        </View>
      </View>

      <View style={styles.card}>
        {detailRows.map(([k, v], i, arr) => (
          <View key={k} style={[styles.row, i < arr.length - 1 && styles.border]}>
            <Text style={styles.k}>{k}</Text>
            <Text style={styles.v}>{v}</Text>
          </View>
        ))}
      </View>

      <View style={{ gap: 8, marginBottom: 18 }}>
        {links.map((l) => (
          <Pressable
            key={l.route}
            style={styles.link}
            onPress={() =>
              router.push({ pathname: l.route as never, params: { from: 'profile' } } as never)
            }
          >
            <View style={styles.linkIcon}>
              <Icon name={l.icon} size={18} color={colors.teal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>{l.title}</Text>
              <Text style={styles.linkSub}>{l.sub}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
      </View>

      {showDemo ? (
        <>
          <Text style={styles.section}>Demo</Text>
          <View style={styles.toggles}>
            <Pressable
              style={styles.toggle}
              onPress={async () => {
                await setDemoRole('hod');
                router.replace(homeForRole('hod'));
              }}
            >
              <Text style={styles.toggleTitle}>Open as HOD</Text>
              <Text style={styles.toggleVal}>Chinedu →</Text>
            </Pressable>
            <Pressable
              style={styles.toggle}
              onPress={async () => {
                await setDemoRole('hr');
                router.replace(homeForRole('hr'));
              }}
            >
              <Text style={styles.toggleTitle}>Open as HR</Text>
              <Text style={styles.toggleVal}>Funke →</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      <ProfileHelpRows />

      <Button
        label="Sign out"
        variant="danger"
        onPress={() => {
          Alert.alert('Sign out?', 'You will need email and password next time on this device.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Sign out',
              style: 'destructive',
              onPress: async () => {
                await signOut();
                router.replace('/login');
              },
            },
          ]);
        }}
        style={{ marginBottom: 12 }}
      />
      <DeleteAccountButton />
      <LegalLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  settings: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12 },
  role: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  org: {
    fontFamily: font.semibold,
    fontSize: 13,
    color: colors.teal,
    marginTop: 4,
    textAlign: 'center',
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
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
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  linkSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  chev: { fontSize: 20, color: colors.muted },
  toggles: { gap: 8, marginBottom: 16 },
  toggle: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleTitle: { fontFamily: font.medium, fontSize: 14, color: colors.ink },
  toggleVal: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
});
