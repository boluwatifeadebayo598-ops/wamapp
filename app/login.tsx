import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SHOW_GOOGLE } from '../src/lib/googleAuth';
import { AuthBanner, AuthButton, AuthField, AuthLayout, PathCard, Screen } from '../src/components';
import { colors, font } from '../src/theme/tokens';
import { supabase, supabaseConfigured } from '../src/lib/supabase';
import { signInWithGoogle, GOOGLE_OAUTH_SETUP_STEPS } from '../src/lib/googleAuth';
import { bootstrapSessionAfterAuth } from '../src/lib/authBootstrap';
import {
  lookupEmailJoinStatus,
  setPasswordForPendingInvite,
  signUpInvitee,
} from '../src/lib/invites';
import { maybeOfferBiometricsAfterAuth } from '../src/lib/biometrics';
import { hasLiveSession } from '../src/lib/session';
import { signOut } from '../src/utils/storage';
import { firstParam } from '../src/utils/params';
import {
  classifyAuthError,
  cleanNewPassword,
  describeAuthError,
  normalizeEmail,
  passwordCandidates,
  resendConfirmationEmail,
} from '../src/lib/authErrors';

/**
 * choose     = the three options
 * invite     = (b) invited email → continue (first-time join)
 * setPassword= first invite claim
 * signin     = (c) existing account: email + password (new phone / after sign-out / unfinished onboarding)
 */
type Step = 'choose' | 'invite' | 'setPassword' | 'signin';

export default function Login() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; email?: string }>();
  const [step, setStep] = useState<Step>(
    firstParam(params.mode) === 'signin' ? 'signin' : 'choose',
  );
  const [checking, setChecking] = useState(true);
  const busyRef = useRef(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | undefined>();
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [wrongCreds, setWrongCreds] = useState(false);

  /**
   * Signed-in people never belong on this screen (Back, deep link, stale stack): send them straight
   * to their role home, or to the onboarding step they left off at.
   */
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        try {
          if (busyRef.current || !(await hasLiveSession())) return;
          const boot = await bootstrapSessionAfterAuth({ skipPasswordSetup: true });
          if (alive && boot.ok && !busyRef.current) router.replace(boot.home as never);
        } catch {
          // stay on login
        } finally {
          if (alive) setChecking(false);
        }
      })();
      return () => {
        alive = false;
      };
    }, [router]),
  );

  // Hardware Back inside a sub-step goes back to the three options (never exits mid-form).
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step !== 'choose') {
          setStep('choose');
          setPassword('');
          setConfirm('');
          setError(undefined);
          setNotice(undefined);
          return true;
        }
        return false; // root screen: default = leave the app
      });
      return () => sub.remove();
    }, [step]),
  );

  const finishAuth = async (flow: 'invite' | 'signin' = 'signin') => {
    // Password already set (sign-in or invite claim) — skip set-password redirect.
    const boot = await bootstrapSessionAfterAuth({ skipPasswordSetup: true });
    if (!boot.ok) {
      setError(boot.error ?? 'Could not finish sign-in.');
      return;
    }
    if (flow === 'invite' && boot.needsOnboarding) {
      // The invite could not be attached (expired / withdrawn). Do not turn an invitee into a founder.
      await signOut();
      setStep('invite');
      setError('We could not attach this invite to your account. Ask HR to send a new invite.');
      return;
    }
    // Stay signed in; optionally enable Face ID / fingerprint for next open.
    await maybeOfferBiometricsAfterAuth();
    // replace (never push) so Back from Home can never land on Sign in.
    router.replace(boot.home as never);
  };

  const onContinueEmail = async () => {
    const normalized = email.trim().toLowerCase();
    setError(undefined);
    if (!normalized.includes('@')) {
      setError('Enter the work email your organization used.');
      return;
    }

    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }

    setLoading(true);
    try {
      const lookup = await lookupEmailJoinStatus(normalized);
      if (lookup.error && lookup.status === 'none') {
        // Server / network problem: say so (never claim "no invite" when we simply could not check).
        setError(`${lookup.error} If you already have an account, use “Sign in to an existing account”.`);
        return;
      }
      if (lookup.status === 'pending_invite') {
        // Security: first join — pending invite wins even if Auth user already exists.
        setEmail(normalized);
        setPassword('');
        setConfirm('');
        setStep('setPassword');
        return;
      }
      if (lookup.status === 'has_account') {
        // Existing account (returning staff, or a founder who created their own organisation).
        setEmail(normalized);
        setPassword('');
        setNotice('This email already has an account. Enter your password to sign in.');
        setStep('signin');
        return;
      }
      setError(
        'No invite found for this email. Ask HR to invite you. Already have an account? Use “Sign in to an existing account”. Starting a new company? Use “Create a new organisation account”.',
      );
    } finally {
      setLoading(false);
    }
  };

  const onSignInPassword = async () => {
    const normalized = normalizeEmail(email);
    // Exactly what was typed is tried first; see passwordCandidates() for the legacy fallbacks.
    const typed = password;
    setError(undefined);
    setNotice(undefined);
    setNeedsConfirm(false);
    setWrongCreds(false);
    if (!normalized.includes('@')) {
      setError('Enter the email you signed up with.');
      return;
    }
    if (!typed.trim()) {
      setError('Enter your password.');
      return;
    }
    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }
    setLoading(true);
    busyRef.current = true;
    try {
      let lastErr: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['error'] = null;
      for (const candidate of passwordCandidates(typed)) {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: normalized,
          password: candidate,
        });
        if (!authError && data.user) {
          // They just proved they know a password: remember that (onboarding only forces "Create password"
          // on accounts that never chose one). Best effort.
          if (data.user.user_metadata?.password_set !== true) {
            void supabase.auth.updateUser({ data: { password_set: true } }).catch(() => undefined);
          }
          // Works for returning users AND accounts whose onboarding was never finished:
          // bootstrap decides role home vs "resume setup" from the profile.
          await finishAuth('signin');
          return;
        }
        lastErr = authError;
        // Only a credentials mismatch is worth retrying with a whitespace variant.
        if (classifyAuthError(authError) !== 'invalid_credentials') break;
      }

      const kind = classifyAuthError(lastErr);
      if (kind === 'invalid_credentials') {
        // Invitee who has not claimed their seat yet? Point them to the right door instead of a dead end.
        const lookup = await lookupEmailJoinStatus(normalized);
        if (lookup.status === 'pending_invite') {
          setError(
            'This email has a pending invite. Go back and choose “Log in with an invited email” to set your password.',
          );
        } else {
          setWrongCreds(true);
          setError(describeAuthError(lastErr, 'signin'));
        }
      } else {
        if (kind === 'email_not_confirmed') setNeedsConfirm(true);
        setError(describeAuthError(lastErr, 'signin'));
      }
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  const onResendConfirmation = async () => {
    setLoading(true);
    try {
      const r = await resendConfirmationEmail(email);
      if (r.ok) {
        setError(undefined);
        setNotice(`Confirmation email sent to ${normalizeEmail(email)}. Open it, then come back and sign in.`);
      } else {
        setError(r.error ?? 'Could not resend the email.');
      }
    } finally {
      setLoading(false);
    }
  };

  const onSetPasswordClaim = async () => {
    const normalized = normalizeEmail(email);
    const pwd = cleanNewPassword(password);
    setError(undefined);
    if (pwd.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (pwd !== cleanNewPassword(confirm)) {
      setError('Passwords do not match.');
      return;
    }
    if (!supabaseConfigured) {
      setError('Supabase is not configured on this build.');
      return;
    }
    setLoading(true);
    busyRef.current = true;
    try {
      // Path A: no Auth user yet → signUp, then accept pending invite via bootstrap.
      const signed = await signUpInvitee({ email: normalized, password: pwd });
      if (signed.ok && !signed.needsEmailConfirm) {
        await finishAuth('invite');
        return;
      }
      if (signed.ok && signed.needsEmailConfirm) {
        setError(
          'Server requires email confirmation. Ask an admin to disable Confirm email for workforce join, then sign in with the password you just set.',
        );
        setStep('signin');
        setConfirm('');
        return;
      }

      const already =
        /already registered|already been registered|User already|email address is already/i.test(
          signed.error || '',
        );

      if (already) {
        // Path B: leftover Auth user (OTP/magic-link) + pending invite → admin set password.
        const setPwd = await setPasswordForPendingInvite({
          email: normalized,
          password: pwd,
        });
        if (!setPwd.ok) {
          if (setPwd.code === 'no_pending_invite') {
            setError(
              setPwd.error ||
                'No pending invite for this email. Sign in with your password, or ask HR to invite you again.',
            );
            setStep('signin');
            setConfirm('');
            return;
          }
          setError(setPwd.error || 'Could not set your password. Try again or ask HR for a new invite.');
          return;
        }

        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: normalized,
          password: pwd,
        });
        if (authError || !data.user) {
          setError(authError?.message || 'Password saved, but sign-in failed. Try Sign in with that password.');
          setStep('signin');
          setConfirm('');
          return;
        }
        await finishAuth('invite');
        return;
      }

      setError(signed.error || 'Could not create account.');
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  const backToChoose = () => {
    setStep('choose');
    setPassword('');
    setConfirm('');
    setError(undefined);
    setNotice(undefined);
  };

  if (checking && supabaseConfigured) {
    return (
      <Screen contentStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={colors.teal} />
      </Screen>
    );
  }

  const emailLower = email.trim().toLowerCase();

  const onGoogle = async () => {
    setLoading(true);
    busyRef.current = true;
    setError(undefined);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        if (res.needsConsoleSetup) {
          Alert.alert('Google sign-in setup', res.error ?? GOOGLE_OAUTH_SETUP_STEPS);
        } else {
          setError(res.error ?? 'Google sign-in failed');
        }
        return;
      }
      await finishAuth('signin');
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  const googleButton = SHOW_GOOGLE ? (
    <>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.dividerLine} />
      </View>
      <AuthButton label="Continue with Google" variant="outline" icon="logo-google" disabled={loading} onPress={onGoogle} />
    </>
  ) : null;

  const openForgot = () =>
    router.push({
      pathname: '/forgot-password',
      params: emailLower.includes('@') ? { email: emailLower } : {},
    });

  const copy: Record<Step, { title: string; subtitle: string }> = {
    choose: {
      title: 'Get started',
      subtitle: 'Pick the option that fits you. It only takes a minute.',
    },
    invite: {
      title: 'Join your team',
      subtitle: 'Enter the work email your organisation invited. You’ll choose a password the first time you join.',
    },
    signin: {
      title: 'Welcome back',
      subtitle:
        'Sign in with your email and password. If you haven’t finished setting up your organisation, you’ll pick up where you left off.',
    },
    setPassword: {
      title: 'Create your password',
      subtitle: `Set a password for ${emailLower}. You’ll stay signed in on this device. You only need it again on a new phone or after you sign out.`,
    },
  };

  const errorBanner = error ? (
    <AuthBanner
      tone="error"
      message={error}
      actionLabel={
        step === 'signin' && needsConfirm
          ? 'Resend confirmation email'
          : step === 'signin' && wrongCreds
            ? 'Reset my password'
            : undefined
      }
      onAction={step === 'signin' && needsConfirm ? onResendConfirmation : step === 'signin' && wrongCreds ? openForgot : undefined}
    />
  ) : null;

  return (
    <AuthLayout
      mode={step === 'choose' ? 'hero' : 'compact'}
      onBack={step === 'choose' ? undefined : backToChoose}
      title={copy[step].title}
      subtitle={copy[step].subtitle}
      contentKey={step}
    >
      {supabaseConfigured ? null : (
        <AuthBanner tone="warning" message="This build is not connected to a server. Sign-in will not work." />
      )}

      {step === 'choose' ? (
        <>
          <PathCard
            primary
            badge="For founders"
            icon="business-outline"
            title="Create a new organisation account"
            body="Set up your company and become its CEO."
            disabled={loading}
            // replace (not push): the app must never sit on top of the Sign in screen in the back stack.
            onPress={() => router.replace('/onboarding/welcome')}
          />
          <PathCard
            icon="mail-open-outline"
            title="Log in with an invited email"
            body="Your organisation invited you. Set your password and join."
            disabled={loading}
            onPress={() => {
              setError(undefined);
              setNotice(undefined);
              setStep('invite');
            }}
          />
          <PathCard
            icon="log-in-outline"
            title="Sign in to an existing account"
            body="Use your email and password, including unfinished setup."
            disabled={loading}
            onPress={() => {
              setError(undefined);
              setNotice(undefined);
              setStep('signin');
            }}
          />
          {errorBanner}
          {googleButton}
        </>
      ) : null}

      {step === 'invite' ? (
        <>
          <AuthField
            label="Invited work email"
            icon="mail-outline"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setError(undefined);
            }}
            placeholder="you@company.com"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="go"
            onSubmitEditing={onContinueEmail}
            invalid={Boolean(error)}
          />
          {errorBanner}
          <AuthButton label="Continue" trailingIcon="arrow-forward" onPress={onContinueEmail} loading={loading} />
          <AuthButton
            label="I already have an account — sign in"
            variant="ghost"
            onPress={() => {
              setError(undefined);
              setStep('signin');
            }}
          />
        </>
      ) : null}

      {step === 'signin' ? (
        <>
          {notice ? <AuthBanner tone="info" message={notice} /> : null}
          <AuthField
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setError(undefined);
              setNeedsConfirm(false);
            }}
            placeholder="you@company.com"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="username"
            inputMode="email"
            invalid={wrongCreds}
          />
          <View style={{ gap: 10 }}>
            <AuthField
              label="Password"
              icon="lock-closed-outline"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setError(undefined);
                setNeedsConfirm(false);
              }}
              placeholder="Your password"
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={onSignInPassword}
              invalid={wrongCreds}
            />
            <Pressable
              onPress={openForgot}
              hitSlop={8}
              style={styles.forgot}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          </View>
          {errorBanner}
          <AuthButton label="Sign in" trailingIcon="arrow-forward" onPress={onSignInPassword} loading={loading} />
          {googleButton}
        </>
      ) : null}

      {step === 'setPassword' ? (
        <>
          <AuthField label="Work email" icon="mail-outline" value={email} editable={false} keyboardType="email-address" />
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
            hint={password.length > 0 && cleanNewPassword(password).length < 8 ? `${cleanNewPassword(password).length}/8 characters` : undefined}
          />
          <AuthField
            label="Confirm password"
            icon="shield-checkmark-outline"
            value={confirm}
            onChangeText={(t) => {
              setConfirm(t);
              setError(undefined);
            }}
            placeholder="Repeat password"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={onSetPasswordClaim}
          />
          {errorBanner}
          <AuthButton label="Save password & continue" trailingIcon="arrow-forward" onPress={onSetPasswordClaim} loading={loading} />
          <AuthButton label="Use a different email" variant="ghost" onPress={backToChoose} />
        </>
      ) : null}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', paddingVertical: 2 },
  forgotText: { fontFamily: font.medium, fontSize: 13.5, color: colors.teal },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.line },
  dividerText: { fontFamily: font.medium, fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
});
