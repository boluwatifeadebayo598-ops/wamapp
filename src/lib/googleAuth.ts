import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { getAuthCallbackUrl } from './authRedirect';
import { supabase, supabaseConfigured } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/**
 * Apple App Store guideline 4.8: an app that offers a third-party login (Google) must also offer
 * "Sign in with Apple" (or an equivalent privacy-preserving login). Wamapp has no Sign in with Apple yet, so the
 * Google button is hidden on iOS to avoid rejection. Android keeps it. Remove this gate once Apple sign-in exists.
 */
export const SHOW_GOOGLE = Platform.OS !== 'ios';

export type GoogleAuthResult = {
  ok: boolean;
  error?: string;
  needsConsoleSetup?: boolean;
};

/**
 * Expo Go cannot open custom schemes like wamapp:// from Safari.
 * Use exp://…/--/auth/callback while running in Expo Go;
 * use wamapp:// only in a standalone / dev-client build.
 */
export function getOAuthRedirectUri(): string {
  return getAuthCallbackUrl();
}

/** Shared Auth redirect (OAuth, recovery, email magic link / OTP). */
export function getAuthRedirectUri(): string {
  return getOAuthRedirectUri();
}

/**
 * Password recovery deep link. Lands on auth/callback which routes to
 * /auth/reset-password when type=recovery. Must be listed under Supabase
 * Authentication → URL Configuration → Redirect URLs.
 */
export function getPasswordResetRedirectUri(): string {
  return getAuthRedirectUri();
}

async function finishSessionFromUrl(url: string): Promise<GoogleAuthResult> {
  const parsed = Linking.parse(url);
  const query = (parsed.queryParams ?? {}) as Record<string, string | undefined>;
  const hash = url.includes('#') ? url.split('#')[1] : '';
  const params = new URLSearchParams(hash || url.split('?')[1] || '');
  const access_token = params.get('access_token') || query.access_token;
  const refresh_token = params.get('refresh_token') || query.refresh_token;
  const code = params.get('code') || query.code;

  if (access_token && refresh_token) {
    const { error: sessErr } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    });
    if (sessErr) return { ok: false, error: sessErr.message };
    return { ok: true };
  }

  if (code) {
    const { error: exchErr } = await supabase.auth.exchangeCodeForSession(String(code));
    if (exchErr) return { ok: false, error: exchErr.message };
    return { ok: true };
  }

  const { data: sess } = await supabase.auth.getSession();
  if (sess.session) return { ok: true };

  return {
    ok: false,
    needsConsoleSetup: true,
    error:
      'OAuth returned without tokens. In Expo Go, Supabase Site URL and redirect must use exp://…/--/auth/callback (not wamapp:// or localhost).',
  };
}

export async function signInWithGoogle(): Promise<GoogleAuthResult> {
  if (!supabaseConfigured) {
    return {
      ok: false,
      needsConsoleSetup: true,
      error: 'Supabase not configured (EXPO_PUBLIC_SUPABASE_URL / ANON_KEY).',
    };
  }

  try {
    const redirectTo = getOAuthRedirectUri();

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      return { ok: false, needsConsoleSetup: true, error: error.message };
    }
    if (!data.url) {
      return {
        ok: false,
        needsConsoleSetup: true,
        error: 'No OAuth URL returned. Enable Google provider in Supabase Auth.',
      };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success' || !('url' in result) || !result.url) {
      return {
        ok: false,
        error: result.type === 'cancel' ? 'Cancelled' : 'OAuth did not complete',
      };
    }

    return finishSessionFromUrl(result.url);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google sign-in failed';
    return { ok: false, error: message, needsConsoleSetup: true };
  }
}

export const GOOGLE_OAUTH_SETUP_STEPS = `
Expo Go: Supabase Site URL must be exp://YOUR_LAN_IP:8081/--/auth/callback
Standalone build: Site URL can be wamapp://auth/callback
`.trim();
