import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { bootstrapSessionAfterAuth } from '../../src/lib/authBootstrap';
import { maybeOfferBiometricsAfterAuth } from '../../src/lib/biometrics';
import { supabase } from '../../src/lib/supabase';
import { colors } from '../../src/theme/tokens';

/** Merge ?query and #fragment params (PKCE uses ?code=, implicit/token links use #access_token=…, templates may use ?token_hash=). */
function paramsFromUrl(url: string): URLSearchParams {
  const out = new URLSearchParams();
  const [beforeHash, hash = ''] = url.split('#');
  const q = beforeHash.includes('?') ? beforeHash.slice(beforeHash.indexOf('?') + 1) : '';
  new URLSearchParams(q).forEach((v, k) => out.set(k, v));
  new URLSearchParams(hash).forEach((v, k) => out.set(k, v));
  return out;
}

type Applied = 'recovery' | 'session' | 'none' | { error: string };

async function applyAuthUrl(url: string): Promise<Applied> {
  const params = paramsFromUrl(url);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  const code = params.get('code');
  const type = params.get('type');
  const token_hash = params.get('token_hash');
  const urlError = params.get('error_description') || params.get('error_code') || params.get('error');

  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) return { error: error.message };
    return type === 'recovery' ? 'recovery' : 'session';
  }

  if (code) {
    // PKCE. supabase-js also emits PASSWORD_RECOVERY here when the code came from a reset email.
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return { error: error.message };
    void data;
    return type === 'recovery' ? 'recovery' : 'session';
  }

  // Templates that link with token_hash + type (recovery / signup / magiclink / email / invite)
  if (token_hash && type) {
    const otpType =
      type === 'recovery'
        ? 'recovery'
        : type === 'signup'
          ? 'signup'
          : type === 'invite'
            ? 'invite'
            : 'email';
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type: otpType as 'recovery' | 'email' | 'signup' | 'invite',
    });
    if (error) return { error: error.message };
    return type === 'recovery' ? 'recovery' : 'session';
  }

  if (urlError) return { error: urlError.replace(/\+/g, ' ') };
  if (type === 'recovery') return 'recovery';
  return 'none';
}

function friendlyLinkError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('expired') || m.includes('invalid') || m.includes('otp')) {
    return 'This link has expired or was already used. Request a new one from Forgot password (or use the 6-digit code from the email).';
  }
  if (m.includes('code verifier') || m.includes('pkce')) {
    return 'Open the email link on the same phone where you asked for the reset, or use the 6-digit code from the email.';
  }
  return message;
}

/** Deep-link landing for OAuth, optional backup auth links, and password recovery. */
export default function AuthCallback() {
  const router = useRouter();
  const handled = useRef(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    const finish = async (mode: 'recovery' | 'session' | 'none') => {
      if (!alive || handled.current) return;
      handled.current = true;
      if (mode === 'recovery') {
        router.replace('/auth/reset-password');
        return;
      }
      try {
        const boot = await bootstrapSessionAfterAuth();
        if (boot.ok && boot.needsOnboarding) {
          router.replace(boot.home as never);
          return;
        }
        if (boot.ok && boot.needsPasswordSetup) {
          router.replace('/auth/set-password');
          return;
        }
        if (boot.ok) {
          await maybeOfferBiometricsAfterAuth();
          router.replace(boot.home);
          return;
        }
      } catch {
        // fall through
      }
      router.replace('/');
    };

    const run = async (url: string | null) => {
      if (!url || !alive) return;
      try {
        const mode = await applyAuthUrl(url);
        if (typeof mode === 'object') {
          const { data } = await supabase.auth.getSession();
          if (!data.session && alive && !handled.current) {
            handled.current = true;
            setLinkError(friendlyLinkError(mode.error));
            return;
          }
          await finish('session');
          return;
        }
        await finish(mode === 'none' ? 'session' : mode);
      } catch {
        await finish('session');
      }
    };

    void (async () => {
      // getLinkingURL() is the most recent deep link (also when the app was already open); fall back to the launch URL.
      const initial = Linking.getLinkingURL() ?? (await Linking.getInitialURL());
      await run(initial);
      if (alive && !handled.current) {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          await finish('session');
        } else {
          setTimeout(() => {
            if (alive && !handled.current) void finish('session');
          }, 1200);
        }
      }
    })();

    const sub = Linking.addEventListener('url', ({ url }) => {
      void run(url);
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        void finish('recovery');
      }
    });

    return () => {
      alive = false;
      sub.remove();
      authSub.subscription.unsubscribe();
    };
  }, [router]);

  if (linkError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: 24, gap: 16 }}>
        <Text style={{ color: colors.ink, fontSize: 16, textAlign: 'center' }}>{linkError}</Text>
        <Pressable onPress={() => router.replace('/forgot-password')} accessibilityRole="button">
          <Text style={{ color: colors.teal, fontSize: 16, fontWeight: '600' }}>Back to Forgot password</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.teal} />
    </View>
  );
}
