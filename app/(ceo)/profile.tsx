import React, { useCallback, useState } from 'react';
import {Alert, Pressable, StyleSheet, Text, View} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, EditableAvatar, Screen, ScreenHeader } from '../../src/components';
import { useOrg } from '../../src/context/OrgContext';
import { ceo } from '../../src/data/mock';
import { allowDemoLogin } from '../../src/lib/appEnv';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../../src/lib/me';
import { colors, font, radius } from '../../src/theme/tokens';
import { resetOnboarding, setDemoRole, signOut } from '../../src/utils/storage';
import { ProfileHelpRows } from '../../src/components/ProfileHelpRows';
import { DeleteAccountButton } from '../../src/components/DeleteAccountButton';
import { LegalLinks } from '../../src/components/LegalLinks';

const LINKS = [
  { title: 'People management', sub: 'Promote · Transfer · Remove · Activation', route: '/(ceo)/people' },
  { title: 'Working hours & shifts', sub: 'Fixed hours or shifts · grace · days · holidays', route: '/(ceo)/work-hours' },
  { title: 'Structure', sub: 'Departments · Branches · Bulk upload', route: '/(ceo)/structure' },
  { title: 'Location settings', sub: 'Coords · Remote pending', route: '/(ceo)/locations' },
];

export default function Profile() {
  const router = useRouter();
  const { orgMode, setOrgMode, hasRemotes, setHasRemotes } = useOrg();
  const [me, setMe] = useState<DisplayMe>(blankDisplayMe());
  const [meReady, setMeReady] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadDisplayMe({
        name: ceo.name,
        initials: ceo.initials,
        title: ceo.title,
        org: ceo.org,
        email: ceo.email,
        phone: ceo.phone,
      }).then((next) => {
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


  const reset = () => {
    Alert.alert('Reset onboarding?', 'You will see the founder setup again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await resetOnboarding();
          router.replace('/onboarding/welcome');
        } },
    ]);
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" href="/(ceo)/home" replace />
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <EditableAvatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} size={88} disabled={!me.live} />
        <Text style={styles.name}>{me.name}</Text>
        <Text style={styles.role}>{me.live ? [me.title, me.roleLabel].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ') : me.title}</Text>
        <Text style={styles.org}>{me.org}</Text>
        {me.live && !me.orgId ? (
          <Text style={styles.setupHint}>Org sync incomplete — re-run setup or paste SQL 019.</Text>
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
      </View>

      <Text style={styles.section}>Workspace</Text>
      <View style={{ gap: 8, marginBottom: 18 }}>
        {LINKS.map((l) => (
          <Pressable key={l.route} style={styles.link} onPress={() => router.push(l.route as never)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>{l.title}</Text>
              <Text style={styles.linkSub}>{l.sub}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
      </View>

      {meReady && allowDemoLogin() && !me.live ? (
      <>
      <Text style={styles.section}>Demo toggles</Text>
      <View style={styles.toggles}>
        <Pressable
          style={styles.toggle}
          onPress={() => setOrgMode(orgMode === 'multi' ? 'single' : 'multi')}
        >
          <Text style={styles.toggleTitle}>Org mode</Text>
          <Text style={styles.toggleVal}>{orgMode === 'multi' ? 'Multi-branch' : 'Single location'}</Text>
        </Pressable>
        <Pressable style={styles.toggle} onPress={() => setHasRemotes(!hasRemotes)}>
          <Text style={styles.toggleTitle}>Has remotes</Text>
          <Text style={styles.toggleVal}>{hasRemotes ? 'Yes' : 'No'}</Text>
        </Pressable>
        <Pressable
          style={styles.toggle}
          onPress={async () => {
            await setDemoRole('hr');
            router.replace('/(hr)/home');
          }}
        >
          <Text style={styles.toggleTitle}>Open as HR (demo)</Text>
          <Text style={styles.toggleVal}>Funke Adeyemi →</Text>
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
      {meReady && allowDemoLogin() && !me.live ? (
        <Button label="Replay onboarding (dev)" variant="secondary" onPress={reset} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12 },
  role: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  org: { fontFamily: font.semibold, fontSize: 14, color: colors.teal, marginTop: 4 },
  setupHint: { fontFamily: font.regular, fontSize: 12, color: '#B45309', marginTop: 8, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 16 },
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
    padding: 14 },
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
    alignItems: 'center' },
  toggleTitle: { fontFamily: font.medium, fontSize: 14, color: colors.ink },
  toggleVal: { fontFamily: font.semibold, fontSize: 13, color: colors.teal } });
