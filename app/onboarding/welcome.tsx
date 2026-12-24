import React, { useCallback, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { hasLiveSession } from '../../src/lib/session';
import { signOut } from '../../src/utils/storage';
import { AuthButton, AuthLayout, Enter } from '../../src/components';
import { colors, font } from '../../src/theme/tokens';

const POINTS: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string }[] = [
  { icon: 'location-outline', title: 'Check in from anywhere', body: 'Simple attendance for every branch and remote team member.' },
  { icon: 'people-outline', title: 'See your whole team', body: 'Departments, roles and standing at a glance.' },
  { icon: 'checkmark-done-outline', title: 'Approve in a tap', body: 'Requests, tickets and notices without the noise.' },
];

export default function Welcome() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  // A half-made account (signed up, set-up not finished) is still signed in. Sign in with another account must
  // drop it first, otherwise Sign in sees the live session and sends them straight back into set-up.
  // Their saved answers stay on the phone.
  const goSignIn = useCallback(async () => {
    setLeaving(true);
    try {
      if (await hasLiveSession()) await signOut();
    } catch {
      // go to sign in anyway
    }
    router.replace('/login');
  }, [router]);

  // Hardware Back on Welcome: signed-out people return to the Sign in options;
  // someone already signed in (e.g. mid-setup) leaves the app instead of being bounced to auth screens.
  const goBack = useCallback(() => {
    void hasLiveSession().then((live) => {
      if (live) BackHandler.exitApp();
      else router.replace('/login');
    });
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => sub.remove();
    }, [goBack]),
  );

  return (
    <AuthLayout
      mode="hero"
      onBack={goBack}
      tagline={'Set up your\norganisation in minutes.'}
      tagline2="Create your company account, add your team and start running it from one calm app."
      title="Start your organisation"
      subtitle="Set up your organisation as its leader, or as the admin setting it up for them. It takes a few short steps."
      legal={false}
    >
      <View style={{ gap: 12 }}>
        {POINTS.map((p, i) => (
          <Enter key={p.title} delay={120 + i * 90} distance={10}>
            <View style={styles.point}>
              <View style={styles.pointIcon}>
                <Ionicons name={p.icon} size={20} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pointTitle}>{p.title}</Text>
                <Text style={styles.pointBody}>{p.body}</Text>
              </View>
            </View>
          </Enter>
        ))}
      </View>
      <AuthButton label="Get started" trailingIcon="arrow-forward" onPress={() => router.push('/onboarding/country')} />
      <AuthButton label="Already have an account? Sign in" variant="ghost" loading={leaving} onPress={goSignIn} />
      <Text style={styles.foot}>Built for Nigerian teams · WAT · ₦</Text>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  point: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 14,
  },
  pointIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  pointTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  pointBody: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
  foot: { textAlign: 'center', color: colors.muted, fontFamily: font.regular, fontSize: 12, marginBottom: 4 },
});
