import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthButton, AuthField, AuthLayout } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { nextOnboardingRoute } from '../../src/lib/authRouting';
import { sessionHasChosenPassword } from '../../src/lib/onboarding';
import { normalizeEmail } from '../../src/lib/authErrors';
import { signInWithGoogle, GOOGLE_OAUTH_SETUP_STEPS, SHOW_GOOGLE } from '../../src/lib/googleAuth';
import { setSessionLoggedIn } from '../../src/utils/storage';

export default function CreateAccount() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const [busy, setBusy] = useState(false);
  const dataRef = React.useRef(data);
  dataRef.current = data;

  // Already signed in (Back from a later step, or reset): never sign up twice. If that account never
  // got a password the owner chose, make them create one now; otherwise continue setup.
  useEffect(() => {
    let alive = true;
    void sessionHasChosenPassword().then((chosen) => {
      if (!alive || chosen === null) return;
      router.replace(chosen ? (nextOnboardingRoute(dataRef.current) as never) : '/onboarding/create-password?mode=session');
    });
    return () => {
      alive = false;
    };
  }, [router]);

  const can = data.fullName.trim().length > 1 && normalizeEmail(data.email).includes('@');

  const next = () => {
    if (!can || busy) return;
    update({ email: normalizeEmail(data.email), fullName: data.fullName.trim() });
    router.push('/onboarding/create-password');
  };

  return (
    <AuthLayout
      onBack={() => router.replace('/onboarding/founder-role')}
      progress={{ step: 6, total: totalSteps, label: 'Account' }}
      title="Create your account"
      subtitle="Next you’ll choose a password, which you’ll need to sign in on a new phone."
    >
      <AuthField
        label="Full name"
        icon="person-outline"
        value={data.fullName}
        onChangeText={(t) => update({ fullName: t })}
        placeholder="Your full name"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
      />
      <AuthField
        label="Work email"
        icon="mail-outline"
        value={data.email}
        onChangeText={(t) => update({ email: t })}
        placeholder="you@company.ng"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="go"
        onSubmitEditing={next}
      />
      <AuthButton label="Continue" trailingIcon="arrow-forward" disabled={!can} loading={busy} onPress={next} />

      {SHOW_GOOGLE ? (
        <AuthButton
          label="Continue with Google"
          variant="outline"
          icon="logo-google"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              const res = await signInWithGoogle();
              if (!res.ok) {
                Alert.alert(
                  'Google sign-in',
                  (res.error ?? 'Failed') +
                    (res.needsConsoleSetup ? '\n\n' + GOOGLE_OAUTH_SETUP_STEPS : ''),
                );
                return;
              }
              const { supabase } = await import('../../src/lib/supabase');
              const { data: sess } = await supabase.auth.getSession();
              const user = sess.session?.user;
              update({
                fullName:
                  data.fullName ||
                  (user?.user_metadata?.full_name as string) ||
                  (user?.user_metadata?.name as string) ||
                  'Founder',
                email: data.email || user?.email || '',
              });
              await setSessionLoggedIn(true);
              // A Google account has no password yet: the next step makes them choose one.
              router.replace('/onboarding/create-password?mode=session');
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </AuthLayout>
  );
}
