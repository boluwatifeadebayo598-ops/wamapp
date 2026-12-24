import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, EditableAvatar, Screen, ScreenHeader } from '../../src/components';
import { useOrg } from '../../src/context/OrgContext';
import { hr, hrBranchName } from '../../src/data/mock';
import { allowDemoLogin } from '../../src/lib/appEnv';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../../src/lib/me';
import { colors, font, radius } from '../../src/theme/tokens';
import { resetOnboarding, setDemoRole, signOut } from '../../src/utils/storage';
import { setPeopleFromProfile } from '../../src/utils/hrNav';
import { ProfileHelpRows } from '../../src/components/ProfileHelpRows';
import { DeleteAccountButton } from '../../src/components/DeleteAccountButton';
import { LegalLinks } from '../../src/components/LegalLinks';

const LINKS = [
  { title: 'Working hours & shifts', sub: 'Fixed hours or shifts · grace · days · holidays', route: '/(hr)/work-hours', params: { from: 'profile' } },
  { title: 'People management', sub: 'Promote · Transfer · Remove · Activation', route: '/(hr)/people', params: { from: 'profile' } },
  { title: 'Remote locations', sub: 'Approve remotes', route: '/(hr)/remotes', params: { from: 'profile' } },
];

const demoFallback = {
  name: hr.name,
  initials: hr.initials,
  title: hr.title,
  org: hr.org,
  email: hr.email,
  phone: hr.phone,
};

export default function HrProfile() {
  const router = useRouter();
  const { hasRemotes, setHasRemotes } = useOrg();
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

  const reset = () => {
    Alert.alert('Reset onboarding?', 'You will see the founder setup again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await resetOnboarding();
          router.replace('/onboarding/welcome');
        },
      },
    ]);
  };

  const openCeo = async () => {
    await setDemoRole('ceo');
    router.replace('/(ceo)/home');
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" href="/(hr)/home" replace />
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <EditableAvatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} size={88} disabled={!me.live} />
        <Text style={styles.name}>{me.name}</Text>
        <Text style={styles.role}>{me.live ? [me.title, me.roleLabel].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ') : me.title}</Text>
        <Text style={styles.org}>{me.live ? [me.org, me.deptName, me.branchName].filter(Boolean).join(' · ') : me.org}</Text>
        {meReady && !me.live ? (
          <View style={styles.branchPill}>
            <Text style={styles.branchPillText}>{hrBranchName} · IKEJA NG</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.k}>Email</Text>
        <Text style={styles.v}>{me.email || '—'}</Text>
        {me.phone ? (
          <>
            <Text style={[styles.k, { marginTop: 12 }]}>Phone</Text>
            <Text style={styles.v}>{me.phone}</Text>
          </>
        ) : null}
        {meReady && !me.live ? (
          <>
            <Text style={[styles.k, { marginTop: 12 }]}>Scope</Text>
            <Text style={styles.v}>Single branch · Ikeja HQ only</Text>
          </>
        ) : null}
      </View>

      <Text style={styles.section}>Workspace</Text>
      <View style={{ gap: 8, marginBottom: 18 }}>
        {LINKS.map((l) => (
          <Pressable
            key={l.route}
            style={styles.link}
            onPress={() => {
              if (l.route === '/(hr)/people') {
                setPeopleFromProfile(true);
                router.replace('/(hr)/people?from=profile' as never);
                return;
              }
              router.push({ pathname: l.route as never, params: l.params });
            }}
          >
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
            <Pressable style={styles.toggle} onPress={() => setHasRemotes(!hasRemotes)}>
              <Text style={styles.toggleTitle}>Has remotes</Text>
              <Text style={styles.toggleVal}>{hasRemotes ? 'Yes' : 'No'}</Text>
            </Pressable>
            <Pressable style={styles.toggle} onPress={openCeo}>
              <Text style={styles.toggleTitle}>Open as CEO</Text>
              <Text style={styles.toggleVal}>Multi-branch overview →</Text>
            </Pressable>
          </View>
        </>
      ) : null}
      <ProfileHelpRows />

      <Button
        label="Sign out"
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
        style={{ marginBottom: 10 }}
      />
      <DeleteAccountButton />
      <LegalLinks />
      {showDemo ? (
        <Button label="Replay onboarding (dev)" variant="secondary" onPress={reset} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12 },
  role: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  org: { fontFamily: font.semibold, fontSize: 14, color: colors.teal, marginTop: 4 },
  branchPill: {
    marginTop: 10,
    backgroundColor: colors.soft,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  branchPillText: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, letterSpacing: 0.4 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 16,
  },
  k: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  v: { fontFamily: font.medium, fontSize: 15, color: colors.ink, marginTop: 2 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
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
