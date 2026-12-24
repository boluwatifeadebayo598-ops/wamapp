import { supabase } from './supabase';
import { getAuthCallbackUrl } from './authRedirect';

/** One normalisation for every auth call (sign-up, sign-in, reset, resend). */
export function normalizeEmail(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

/**
 * Passwords are stored exactly as typed EXCEPT leading/trailing whitespace (keyboard
 * auto-space / suggestion bars add it by accident). Sign-up, reset and set-password all use this.
 */
export function cleanNewPassword(raw: string): string {
  return (raw || '').trim();
}

/**
 * Passwords to try at sign-in, in order. The first is exactly what was typed. The others cover
 * accounts created before sign-up/sign-in used the same rule (older builds saved the password with a
 * trailing space that sign-in then trimmed away → "wrong password" forever).
 */
export function passwordCandidates(typed: string): string[] {
  const out = [typed];
  const t = typed.trim();
  if (t && !out.includes(t)) out.push(t);
  if (t && !out.includes(`${t} `)) out.push(`${t} `);
  return out;
}

export type AuthFailureKind =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'rate_limited'
  | 'network'
  | 'email_send_failed'
  | 'server_error'
  | 'user_banned'
  | 'already_registered'
  | 'weak_password'
  | 'signup_disabled'
  | 'email_invalid'
  | 'other';

type ErrLike = { message?: string; status?: number; code?: string; name?: string } | null | undefined;

export function classifyAuthError(err: ErrLike): AuthFailureKind {
  if (!err) return 'other';
  const code = String(err.code ?? '').toLowerCase();
  const msg = String(err.message ?? '').toLowerCase();
  const status = err.status;

  if (code === 'email_not_confirmed' || /email not confirmed|not confirmed/.test(msg)) return 'email_not_confirmed';
  if (code === 'invalid_credentials' || /invalid login credentials|invalid credentials/.test(msg)) return 'invalid_credentials';
  if (
    status === 429 ||
    /over_email_send_rate_limit|over_request_rate_limit|rate limit|too many requests|security purposes/.test(code + ' ' + msg)
  )
    return 'rate_limited';
  // Server-side failures must be checked BEFORE the network bucket: supabase-js wraps HTTP 500/502/503/504
  // responses in AuthRetryableFetchError, which is not a connectivity problem (the server answered).
  if (
    code === 'unexpected_failure' ||
    /error sending|sending (recovery|confirmation|magic link|email)|smtp|mailer|resend\.com/.test(msg)
  )
    return 'email_send_failed';
  if (typeof status === 'number' && status >= 500) return 'server_error';
  if (code === 'user_banned' || /banned/.test(msg)) return 'user_banned';
  if (code === 'user_already_exists' || code === 'email_exists' || /already (been )?registered|already exists/.test(msg))
    return 'already_registered';
  if (code === 'weak_password' || /password (should|must) be|weak password/.test(msg)) return 'weak_password';
  if (code === 'signup_disabled' || /signups? (not allowed|disabled)/.test(msg)) return 'signup_disabled';
  if (code === 'email_address_invalid' || /email address .* is invalid|invalid email/.test(msg)) return 'email_invalid';
  if (
    (err.name === 'AuthRetryableFetchError' && !(typeof status === 'number' && status > 0)) ||
    status === 0 ||
    /fetch failed|network request failed/.test(msg) ||
    /network request failed|failed to fetch|network error|timed out|timeout|load failed/.test(msg)
  )
    return 'network';
  return 'other';
}

/** Log the real status/code/message (never secrets) so server-side failures aren't mistaken for network ones. */
export function logAuthError(where: string, err: ErrLike): void {
  if (!err) return;
  console.warn(`[auth] ${where} failed`, {
    kind: classifyAuthError(err),
    status: err.status,
    code: err.code,
    name: err.name,
    message: err.message,
  });
}

/** Plain-language message that tells the true reason (never "wrong password" for a non-password problem). */
export function describeAuthError(err: ErrLike, ctx: 'signin' | 'signup' | 'reset' = 'signin'): string {
  switch (classifyAuthError(err)) {
    case 'invalid_credentials':
      return 'That email and password do not match. Check for typos (tap the eye to see the password), or tap “Forgot password?” to set a new one.';
    case 'email_not_confirmed':
      return 'Your email is not confirmed yet. Open the confirmation email we sent, then sign in. Tap “Resend confirmation email” if you cannot find it.';
    case 'rate_limited':
      return ctx === 'reset'
        ? 'Please wait a minute before asking again.'
        : 'Too many attempts. Wait a few minutes, then try again.';
    case 'network':
      return 'Cannot reach the server. Check your internet connection and try again.';
    case 'email_send_failed':
      return "We couldn't send the email right now. Email sending isn't set up for this address yet. Try again later, use the 6-digit code option if you already have one, or contact your admin.";
    case 'server_error':
      return 'The server had a problem handling that request. Try again in a few minutes, or contact your admin if it keeps happening.';
    case 'user_banned':
      return 'This account is suspended. Contact your administrator.';
    case 'already_registered':
      return 'This email already has an account. Sign in instead, or use “Forgot password?”.';
    case 'weak_password':
      return 'That password is too weak. Use at least 8 characters with a mix of letters and numbers.';
    case 'signup_disabled':
      return 'New sign-ups are switched off on this server. Contact support.';
    case 'email_invalid':
      return 'That email address was rejected. Use a real inbox address.';
    default: {
      const m = (err?.message || '').trim();
      if (m) return m;
      return ctx === 'signup'
        ? 'Could not create the account. Try again.'
        : ctx === 'reset'
          ? 'Could not send the reset email. Try again.'
          : 'Could not sign in. Try again.';
    }
  }
}

/** Re-send the sign-up confirmation email. */
export async function resendConfirmationEmail(email: string): Promise<{ ok: boolean; error?: string }> {
  const e = normalizeEmail(email);
  if (!e.includes('@')) return { ok: false, error: 'Enter your email first.' };
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: e,
    options: { emailRedirectTo: getAuthCallbackUrl() },
  });
  if (error) return { ok: false, error: describeAuthError(error, 'signup') };
  return { ok: true };
}
