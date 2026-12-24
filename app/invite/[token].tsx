import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthBanner, AuthButton, AuthField, AuthLayout, SegmentedControl } from '../../src/components';
import { acceptInvite, signUpInvitee } from '../../src/lib/invites';
import { classifyAuthError, cleanNewPassword, describeAuthError, passwordCandidates } from '../../src/lib/authErrors';
import { supabase, supabaseConfigured } from '../../src/lib/supabase';
import { getMyProfile, hasLiveSession } from '../../src/lib/session';
import {
  homeForRole,
  setDemoRole,
  setHasCompletedOnboarding,
  setSessionLoggedIn,
  type DemoRole,
} from '../../src/utils/storage';

/**
 * Deep link: wamapp://invite/<token> (APK) or exp://…/--/invite/<token> (Expo Go).
 * Activation email (Edge Function send-invite-email) includes this link.
 * Invitees can sign up or sign in here — do not send them through founder onboarding.
 */
export default function AcceptInviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let alive = true;
    void hasLiveSession().then((live) => {
      if (alive) setSignedIn(live);
    });
    return () => {
      alive = false;
    };
  }, []);

  const finishAccept = async () => {
    if (!token) return;
    const res = await acceptInvite(String(token));
    if (!res.ok) {
      Alert.alert('Could not accept', res.error ?? 'Invalid or expired invite');
      return;
    }
    const profile = await getMyProfile();
    const role = (profile?.role as DemoRole) || 'worker';
    await setDemoRole(role);
    await setHasCompletedOnboarding(true);
    await setSessionLoggedIn(true);
    Alert.alert('Welcome', 'Invite accepted. Your profile is ready.');
    router.replace(homeForRole(role));
  };

  const onAccept = async () => {
    if (!token || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      if (!(await hasLiveSession())) {
        setSignedIn(false);
        setError('Sign in or create an account with the invited email first.');
        return;
      }
      await finishAccept();
    } finally {
      setBusy(false);
    }
  };

  const onAuthThenAccept = async () => {
    if (!token || busy) return;
    const normalized = email.trim().toLowerCase();
    setError(undefined);
    if (!normalized.includes('@')) {
      setError('Enter the email that received this invite.');
      return;
    }
    if (cleanNewPassword(password).length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const res = await signUpInvitee({
          email: normalized,
          password,
          fullName: fullName.trim() || undefined,
        });
        if (!res.ok) {
          setError(res.error ?? 'Sign up failed');
          return;
        }
        if (res.needsEmailConfirm) {
          Alert.alert(
            'Confirm your email',
            'Check your inbox to confirm, then return here and sign in with the same email to accept the invite.',
          );
          setMode('signin');
          return;
        }
      } else {
        // same rule as the login screen: exactly what was typed first, then the legacy trimmed variants
        let authError: { message?: string; status?: number; code?: string } | null = null;
        for (const candidate of passwordCandidates(password)) {
          const res = await supabase.auth.signInWithPassword({ email: normalized, password: candidate });
          authError = res.error;
          if (!res.error) break;
          if (classifyAuthError(res.error) !== 'invalid_credentials') break;
        }
        if (authError) {
          setError(describeAuthError(authError, 'signin'));
          return;
        }
      }
      await setSessionLoggedIn(true);
      setSignedIn(true);
      await finishAccept();
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      onBack={() => router.replace('/login')}
      title="Join your organisation"
      subtitle={
        signedIn
          ? 'You’re signed in. Accept the invite to join your team.'
          : 'You opened an invite link. Use the same email the invite was sent to, then accept.'
      }
      contentKey={signedIn === null ? 'loading' : signedIn ? 'accept' : mode}
    >
      {signedIn === null ? (
        <AuthBanner tone="info" message="Checking your session…" />
      ) : signedIn ? (
        <>
          <AuthBanner tone="success" message="You are signed in. If accepting fails, sign out and use the invited email." />
          <AuthButton
            label="Accept invite"
            trailingIcon="checkmark"
            loading={busy}
            disabled={!token}
            onPress={onAccept}
          />
        </>
      ) : (
        <>
          <SegmentedControl
            options={[
              { value: 'signup', label: 'New here' },
              { value: 'signin', label: 'I have an account' },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(undefined);
            }}
          />
          {mode === 'signup' ? (
            <AuthField
              label="Full name"
              icon="person-outline"
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your name"
              autoCapitalize="words"
              autoComplete="name"
            />
          ) : null}
          <AuthField
            label="Invited email"
            icon="mail-outline"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setError(undefined);
            }}
            placeholder="you@company.com"
            keyboardType="email-address"
            autoComplete="email"
            invalid={Boolean(error)}
          />
          <AuthField
            label="Password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setError(undefined);
            }}
            placeholder={mode === 'signup' ? 'Choose a password' : 'Your password'}
            secureTextEntry
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            returnKeyType="go"
            onSubmitEditing={onAuthThenAccept}
          />
          {error ? <AuthBanner tone="error" message={error} /> : null}
          <AuthButton
            label={mode === 'signup' ? 'Create account & accept' : 'Sign in & accept'}
            trailingIcon="arrow-forward"
            loading={busy}
            disabled={!token}
            onPress={onAuthThenAccept}
          />
        </>
      )}
    </AuthLayout>
  );
}
