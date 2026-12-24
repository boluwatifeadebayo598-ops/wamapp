import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { firstParam } from '../src/utils/params';
import { AuthBanner, AuthButton, AuthField, AuthLayout } from '../src/components';
import { getPasswordResetRedirectUri } from '../src/lib/googleAuth';
import { supabase, supabaseConfigured } from '../src/lib/supabase';
import { describeAuthError, logAuthError, normalizeEmail } from '../src/lib/authErrors';

/**
 * Password reset request.
 * Email delivery depends on Supabase Auth templates / SMTP (see docs/PASSWORD_RESET.md).
 */
export default function ForgotPassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(firstParam(params.email) ?? '');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [verifying, setVerifying] = useState(false);

  const onSubmit = async () => {
    const normalized = normalizeEmail(email);
    setError(undefined);
    if (!normalized || !normalized.includes('@')) {
      setError('Enter a valid work email.');
      return;
    }
    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }
    setLoading(true);
    try {
      const redirectTo = getPasswordResetRedirectUri();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(normalized, {
        redirectTo,
      });
      if (resetErr) {
        logAuthError('resetPasswordForEmail', resetErr);
        setError(describeAuthError(resetErr, 'reset'));
        return;
      }
      setSent(true);
    } catch (e) {
      logAuthError('resetPasswordForEmail', e as Error);
      setError(describeAuthError(e as Error, 'reset'));
    } finally {
      setLoading(false);
    }
  };

  const onVerifyCode = async () => {
    const token = code.replace(/\s+/g, '');
    setCodeError(undefined);
    if (!/^\d{6,10}$/.test(token)) {
      setCodeError('Enter the 6-digit code from the email (numbers only).');
      return;
    }
    setVerifying(true);
    try {
      const { error: otpErr } = await supabase.auth.verifyOtp({
        email: normalizeEmail(email),
        token,
        type: 'recovery',
      });
      if (otpErr) {
        logAuthError('verifyOtp(recovery)', otpErr);
        const m = otpErr.message.toLowerCase();
        setCodeError(
          m.includes('expired') || m.includes('invalid')
            ? 'That code is wrong or has expired. Check the latest email, or send a new one.'
            : describeAuthError(otpErr, 'reset'),
        );
        return;
      }
      router.replace('/auth/reset-password');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <AuthLayout
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/login'))}
      title={sent ? 'Check your email' : 'Reset your password'}
      subtitle={
        sent
          ? `If an account exists for ${email.trim().toLowerCase()}, we’ve emailed a reset link. Open the email on THIS phone (the one with the app or Expo Go), or type the code from the email below.`
          : 'Enter your email and we’ll send a reset link if an account exists. Open the email on the same phone that has this app (or Expo Go), not on a computer.'
      }
      contentKey={sent ? 'sent' : 'form'}
    >
      {sent ? (
        <>
          <AuthBanner
            tone="success"
            message="Reset email sent. Open the link on the SAME phone that has this app. If the link doesn’t open the app, use the code instead. No email within a few minutes? Check spam or junk."
          />
          <AuthField
            label="Enter code from email"
            icon="keypad-outline"
            value={code}
            onChangeText={(t) => {
              setCode(t.replace(/[^\d\s]/g, ''));
              setCodeError(undefined);
            }}
            placeholder="6-digit code"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={12}
            returnKeyType="go"
            onSubmitEditing={onVerifyCode}
            error={codeError}
            hint="Works without opening any link."
          />
          <AuthButton label="Verify code" trailingIcon="checkmark" onPress={onVerifyCode} loading={verifying} />
          <AuthButton label="Send a new email" variant="ghost" onPress={() => { setSent(false); setCode(''); setCodeError(undefined); }} />
          <AuthButton label="Back to sign in" trailingIcon="arrow-forward" onPress={() => router.replace('/login?mode=signin')} />
        </>
      ) : (
        <>
          <AuthField
            label="Work email"
            icon="mail-outline"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setError(undefined);
            }}
            placeholder="you@company.ng"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="go"
            onSubmitEditing={onSubmit}
            invalid={Boolean(error)}
          />
          {error ? <AuthBanner tone="error" message={error} /> : null}
          <AuthButton label="Send reset link" trailingIcon="send-outline" onPress={onSubmit} loading={loading} />
          <AuthButton label="Cancel" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
        </>
      )}
    </AuthLayout>
  );
}
