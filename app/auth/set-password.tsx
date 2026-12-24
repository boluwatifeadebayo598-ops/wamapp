import React, { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AuthBanner, AuthButton, AuthField, AuthLayout } from '../../src/components';
import { bootstrapSessionAfterAuth } from '../../src/lib/authBootstrap';
import { signUpInvitee } from '../../src/lib/invites';
import { supabase, supabaseConfigured } from '../../src/lib/supabase';
import { maybeOfferBiometricsAfterAuth } from '../../src/lib/biometrics';
import { cleanNewPassword, describeAuthError } from '../../src/lib/authErrors';

/**
 * First-join / legacy password setup.
 * Preferred path: login email → pending invite → set password (signUp) on login screen.
 * This screen still supports: (1) email query param claim, (2) session updateUser after
 * a legacy auth link. Security: claim only when email matches a pending invite.
 */
export default function SetPassword() {
  const router = useRouter();
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState((emailParam || '').trim().toLowerCase());
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [sessionReady, setSessionReady] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!supabaseConfigured) {
        if (alive) setSessionReady(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (alive) {
        setSessionReady(Boolean(user));
        if (user?.email && !email) {
          setEmail(user.email.trim().toLowerCase());
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [email]);

  const goHome = async (opts?: { skipPasswordSetup?: boolean }) => {
    const boot = await bootstrapSessionAfterAuth({
      skipPasswordSetup: opts?.skipPasswordSetup ?? true,
    });
    if (boot.ok) {
      await maybeOfferBiometricsAfterAuth();
    }
    router.replace(boot.ok ? boot.home : '/');
  };

  const onSave = async () => {
    setError(undefined);
    const pw = cleanNewPassword(password);
    if (pw.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (pw !== cleanNewPassword(confirm)) {
      setError('Passwords do not match.');
      return;
    }
    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }

    setLoading(true);
    try {
      if (sessionReady) {
        const { error: updErr } = await supabase.auth.updateUser({ password: pw, data: { password_set: true } });
        if (updErr) {
          setError(describeAuthError(updErr, 'signup'));
          return;
        }
        await goHome({ skipPasswordSetup: true });
        return;
      }

      const normalized = email.trim().toLowerCase();
      if (!normalized.includes('@')) {
        setError('Open Log in with email from the login screen first.');
        return;
      }
      const signed = await signUpInvitee({ email: normalized, password: pw });
      if (!signed.ok) {
        if (/already registered|already been registered|User already/i.test(signed.error || '')) {
          setError('This email already has an account. Go back and sign in with your password.');
          return;
        }
        setError(signed.error || 'Could not create account.');
        return;
      }
      if (signed.needsEmailConfirm) {
        setError(
          'Server requires email confirmation. Ask an admin to disable Confirm email, then sign in with this password.',
        );
        return;
      }
      await goHome({ skipPasswordSetup: true });
    } finally {
      setLoading(false);
    }
  };

  const onSkip = async () => {
    if (!sessionReady) {
      router.replace('/login');
      return;
    }
    setLoading(true);
    try {
      await goHome({ skipPasswordSetup: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      onBack={() => router.replace('/login')}
      title="Choose your password"
      subtitle="Your organisation invited you by email. Set a password so you can sign in on this phone or a new one."
    >
      {!sessionReady && !email ? (
        <>
          <AuthBanner
            tone="warning"
            message="Start from the sign-in screen: open Wamapp, choose “Log in with an invited email”, enter your invited work email and set your password."
          />
          <AuthButton label="Back to sign in" variant="secondary" onPress={() => router.replace('/login')} />
        </>
      ) : (
        <>
          {email ? (
            <AuthField
              label="Work email"
              icon="mail-outline"
              value={email}
              editable={!sessionReady}
              onChangeText={(t) => {
                setEmail(t);
                setError(undefined);
              }}
              placeholder="you@company.com"
              keyboardType="email-address"
            />
          ) : null}
          <AuthField
            label="Password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setError(undefined);
            }}
            placeholder="At least 8 characters"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <AuthField
            label="Confirm password"
            icon="shield-checkmark-outline"
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Type it again"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={onSave}
          />
          {error ? <AuthBanner tone="error" message={error} /> : null}
          <AuthButton label="Save password & continue" trailingIcon="arrow-forward" onPress={onSave} loading={loading} />
          {sessionReady ? <AuthButton label="Skip for now" variant="ghost" disabled={loading} onPress={onSkip} /> : null}
        </>
      )}
    </AuthLayout>
  );
}
