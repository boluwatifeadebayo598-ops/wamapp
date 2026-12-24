import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, EditableAvatar, Screen, ScreenHeader } from '../../src/components';
import { nationalMgr } from '../../src/data/mock';
import { allowDemoLogin } from '../../src/lib/appEnv';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../../src/lib/me';
import { colors, font, radius } from '../../src/theme/tokens';
import { setTeamFromProfile } from '../../src/utils/nationalNav';
import { homeForRole, setDemoRole, signOut } from '../../src/utils/storage';
import { ProfileHelpRows } from '../../src/components/ProfileHelpRows';
import { DeleteAccountButton } from '../../src/components/DeleteAccountButton';
import { LegalLinks } from '../../src/components/LegalLinks';

const LINKS: { title: string; sub: string; route: string; fromProfile?: boolean }[] = [
  { title: 'Team directory', sub: 'National depts · standing · raise', route: '/(national)/team', fromProfile: true },
];

const demoFallback = {
  name: nationalMgr.name,
  initials: nationalMgr.initials,
  title: nationalMgr.title,
  org: nationalMgr.org,
  email: nationalMgr.email,
  phone: nationalMgr.phone,
};

export default function NationalProfile() {
  const router = useRouter();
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

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" href="/(national)/home" replace />
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <EditableAvatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} size={88} disabled={!me.live} />
        <Text style={styles.name}>{me.name}</Text>
        <Text style={styles.role}>{me.title}</Text>
        <Text style={styles.org}>{me.org}</Text>
        {meReady && !me.live ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{nationalMgr.badge}</Text>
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
      </View>

      <Text style={styles.section}>Workspace</Text>
      <View style={{ gap: 8, marginBottom: 18 }}>
        {LINKS.map((l) => (
          <Pressable
            key={l.route}
            style={styles.link}
            onPress={() => {
              if ('fromProfile' in l && l.fromProfile) {
                setTeamFromProfile(true);
                router.push('/(national)/team?from=profile' as never);
                return;
              }
              router.push(l.route as never);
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
            <Pressable
              style={styles.toggle}
              onPress={async () => {
                await setDemoRole('ceo');
                router.replace(homeForRole('ceo'));
              }}
            >
              <Text style={styles.toggleTitle}>Open as CEO</Text>
              <Text style={styles.toggleVal}>Adaobi →</Text>
            </Pressable>
            <Pressable
              style={styles.toggle}
              onPress={async () => {
                await setDemoRole('hr');
                router.replace(homeForRole('hr'));
              }}
            >
              <Text style={styles.toggleTitle}>Open as HR (demo)</Text>
              <Text style={styles.toggleVal}>Funke →</Text>
            </Pressable>
        <Pressable
          style={styles.toggle}
          onPress={async () => {
            await setDemoRole('hod');
            router.replace(homeForRole('hod'));
          }}
        >
          <Text style={styles.toggleTitle}>Open as HOD (Ops)</Text>
          <Text style={styles.toggleVal}>Chinedu →</Text>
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
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12 },
  role: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  org: { fontFamily: font.semibold, fontSize: 14, color: colors.teal, marginTop: 4 },
  badge: {
    marginTop: 10,
    backgroundColor: colors.soft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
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
