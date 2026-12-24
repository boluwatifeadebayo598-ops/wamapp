import { nextOnboardingRoute } from '../../src/lib/authRouting';
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { colors } from '../../src/theme/tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthBanner, AuthButton, AuthField, AuthLayout } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { setPasswordForSession, signUpFounder } from '../../src/lib/onboarding';
import { cleanNewPassword } from '../../src/lib/authErrors';
import { supabase } from '../../src/lib/supabase';
import { setSessionLoggedIn } from '../../src/utils/storage';
import { firstParam } from '../../src/utils/params';

const MIN = 8;

/**
 * Mandatory "Create password" step for the new-organisation flow.
 *  - Normal: runs BEFORE the account exists, so the account is created with the password the founder typed.
 *  - mode=session: the founder is already signed in (Google / leftover link) but never chose a password:
 *    set one on that account. Either way nobody reaches the rest of setup without a password they chose.
 */
export default function CreatePassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const sessionMode = firstParam(params.mode) === 'session';
  const { data, update, totalSteps } = useOnboarding();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  // Without name + email there is nothing to create (e.g. app restarted on this step).
  useEffect(() => {
    if (sessionMode) return;
    if (!data.email.includes('@') || data.fullName.trim().length < 2) {
      router.replace('/onboarding/create-account');
    }
  }, [sessionMode, data.email, data.fullName, router]);

  const pw = cleanNewPassword(password);
  const matches = pw === cleanNewPassword(confirm);
  const can = pw.length >= MIN && matches;

  const submit = async () => {
    setError(undefined);
    if (pw.length < MIN) {
      setError(`Use at least ${MIN} characters.`);
      return;
    }
    if (!matches) {
      setError('Passwords do not match.');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (sessionMode) {
        const r = await setPasswordForSession(pw);
        if (!r.ok) {
          setError(r.error ?? 'Could not save the password.');
          return;
        }
        const { data: sess } = await supabase.auth.getSession();
        if (sess.session?.user?.email) update({ email: sess.session.user.email });
        await setSessionLoggedIn(true);
        router.replace(nextOnboardingRoute(data) as never);
        return;
      }

      const res = await signUpFounder({ email: data.email, password: pw, fullName: data.fullName });
      if (!res.ok) {
        if (res.alreadyRegistered) {
          Alert.alert(
            'Account already exists',
            'That email already has an account. Sign in with its password, or tap “Forgot password?” on the sign-in screen to set a new one.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign in', onPress: () => router.replace('/login?mode=signin') },
            ],
          );
          return;
        }
        setError(res.error ?? 'Could not create the account. Try again.');
        return;
      }
      if (res.needsEmailConfirm) {
        Alert.alert(
          'Confirm your email',
          'We sent a confirmation link to your email. Confirm it, then sign in with the password you just chose — your answers so far are saved on this phone.',
        );
      } else if (res.usedLive) {
        await setSessionLoggedIn(true);
      }
      // The password is only needed for sign-up; do not keep it around in memory.
      update({ password: '' });
      router.replace(nextOnboardingRoute(data) as never);
    } finally {
      setBusy(false);
    }
  };

  const mismatch = confirm.length > 0 && !matches;
  const strength = pw.length === 0 ? 0 : pw.length < MIN ? 1 : pw.length < 12 ? 2 : 3;

  return (
    <AuthLayout
      onBack={() => (sessionMode ? router.replace('/onboarding/welcome') : router.replace('/onboarding/create-account'))}
      progress={{ step: 6, total: totalSteps, label: 'Password' }}
      title="Create your password"
      subtitle={
        sessionMode
          ? 'Your account doesn’t have a password yet. Choose one now. You’ll need it to sign in on a new phone or after you sign out.'
          : `Choose a password for ${data.email.trim().toLowerCase()}. You’ll need it to sign in on a new phone or after you sign out. Tap the eye to check what you typed.`
      }
    >
      <AuthField
        label="Password"
        icon="lock-closed-outline"
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          setError(undefined);
        }}
        placeholder={`At least ${MIN} characters`}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint={password.length > 0 && pw.length < MIN ? `${pw.length}/${MIN} characters` : undefined}
      />
      {strength > 0 ? (
        <View style={styles.meter} accessibilityLabel={`Password strength ${['', 'too short', 'good', 'strong'][strength]}`}>
          {[1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.meterBar,
                i <= strength && { backgroundColor: strength === 1 ? colors.warning : colors.teal },
              ]}
            />
          ))}
        </View>
      ) : null}
      <AuthField
        label="Confirm password"
        icon="shield-checkmark-outline"
        value={confirm}
        onChangeText={(t) => {
          setConfirm(t);
          setError(undefined);
        }}
        placeholder="Type it again"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={mismatch ? 'Passwords do not match.' : undefined}
      />
      {error ? <AuthBanner tone="error" message={error} /> : null}
      <AuthButton
        label={sessionMode ? 'Save password & continue' : 'Create account'}
        trailingIcon="arrow-forward"
        disabled={!can}
        loading={busy}
        onPress={submit}
      />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  meter: { flexDirection: 'row', gap: 6, marginTop: -8 },
  meterBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
});
