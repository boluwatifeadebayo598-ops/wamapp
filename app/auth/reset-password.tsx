import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { AuthBanner, AuthButton, AuthField, AuthLayout } from '../../src/components';
import { supabase, supabaseConfigured } from '../../src/lib/supabase';
import { cleanNewPassword, describeAuthError } from '../../src/lib/authErrors';

/** Set a new password after recovery deep link. */
export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [done, setDone] = useState(false);
  const [sessionReady, setSessionReady] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!supabaseConfigured) {
        if (alive) setSessionReady(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (alive) setSessionReady(Boolean(data.session?.user));
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setSessionReady(Boolean(session?.user));
      }
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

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
      setError('Supabase is not configured.');
      return;
    }
    if (!sessionReady) {
      setError('Open this screen from the reset email link so your recovery session is active.');
      return;
    }
    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({
        password: pw,
        data: { password_set: true },
      });
      if (updErr) {
        setError(describeAuthError(updErr, 'reset'));
        return;
      }
      setDone(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      onBack={() => router.replace('/login')}
      title={done ? 'Password updated' : 'Choose a new password'}
      subtitle={
        done
          ? 'You’re all set. Continue to Wamapp with your new password.'
          : 'Pick something you’ll remember, at least 8 characters. Tap the eye to check what you typed.'
      }
      contentKey={done ? 'done' : 'form'}
    >
      {sessionReady === false && !done ? (
        <AuthBanner
          tone="warning"
          message="No recovery session. Request a new email from Forgot password, then open the link on this same phone, or type the code from the email."
          actionLabel="Forgot password"
          onAction={() => router.replace('/forgot-password')}
        />
      ) : null}

      {done ? (
        <AuthButton label="Continue" trailingIcon="arrow-forward" onPress={() => router.replace('/')} />
      ) : (
        <>
          <AuthField
            label="New password"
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
          <AuthButton label="Save password" trailingIcon="checkmark" onPress={onSave} loading={loading} disabled={sessionReady === false} />
        </>
      )}
    </AuthLayout>
  );
}
