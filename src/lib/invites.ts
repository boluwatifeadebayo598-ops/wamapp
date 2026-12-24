import { roleTitle } from './orgTermsStore';
import * as Linking from 'expo-linking';
import { invalidateCatalog } from './orgCatalogStore';
import Constants from 'expo-constants';
import { ensureGeneral } from './chat';
import { getAuthUserId, getMyProfile, hasLiveSession, invalidateMyProfile } from './session';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { getAuthRedirectUri } from './googleAuth';
import { getAuthCallbackUrl } from './authRedirect';
import { supabase, supabaseConfigured } from './supabase';
import { classifyAuthError, cleanNewPassword, describeAuthError, normalizeEmail } from './authErrors';
import { friendlyLoadError } from './loadError';
import { canInvite, mapUiRoleToEnum } from './inviteRoles';

export type InviteWriteResult = {
  ok: boolean;
  usedLive: boolean;
  id?: string;
  token?: string;
  error?: string;
};

export type CreateInviteInput = {
  email: string;
  fullName: string;
  /** App role enum */
  role: string;
  jobTitle?: string;
  branchId?: string | null;
  deptId?: string | null;
  deptName?: string;
  duties?: string;
  workMode?: 'onsite' | 'remote' | 'hybrid';
  /** Shift they start on (optional; none = the company hours). */
  shiftId?: string | null;
};

export type SendInviteEmailResult = {
  ok: boolean;
  usedLive: boolean;
  deepLink: string;
  httpsLink?: string | null;
  error?: string;
  /** True when RESEND_API_KEY (or function) is missing — share link instead */
  needsSecret?: boolean;
};

/** Standalone / APK scheme deep link (also kept as share backup). */
export function inviteDeepLink(token: string): string {
  const t = token.trim();
  return `wamapp://invite/${t}`;
}

/**
 * Optional HTTPS / Expo URL for email body.
 * Prefer EXPO_PUBLIC_INVITE_HTTPS_BASE; else Linking.createURL for Expo Go testing.
 */
export function inviteHttpsLink(token: string): string | null {
  const t = token.trim();
  if (!t) return null;
  const base = (process.env.EXPO_PUBLIC_INVITE_HTTPS_BASE || '').replace(/\/$/, '');
  if (base) return `${base}/invite/${t}`;
  try {
    return Linking.createURL(`invite/${t}`);
  } catch {
    return null;
  }
}

/**
 * Best open link for the current runtime.
 * Expo Go cannot open wamapp:// — prefer exp:// / HTTPS so email CTAs work in pilot.
 */
export function inviteOpenLink(token: string): string {
  const t = token.trim();
  const https = inviteHttpsLink(t);
  const inExpoGo = Constants.appOwnership === 'expo';
  if (inExpoGo && https) return https;
  return inviteDeepLink(t);
}

/** Create an onboard invite row (CEO / Manager / Branch Manager / HR-Admin; the chain is enforced by SQL 049). Mock path returns local id when offline. */
export async function createInvite(input: CreateInviteInput): Promise<InviteWriteResult> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  if (!email || !fullName) {
    return { ok: false, usedLive: false, error: 'Name and email required' };
  }

  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!uid || !profile?.org_id) {
      return {
        ok: false,
        usedLive: true,
        error: 'Profile missing org. Ask an admin to set your org_id.',
      };
    }
    if (!canInvite(profile.role)) {
      return {
        ok: false,
        usedLive: true,
        error: 'Only the CEO, a Manager, a Branch Manager or HR/Admin can send invites.',
      };
    }
    if (!input.jobTitle?.trim()) {
      return { ok: false, usedLive: true, error: 'Job title is required.' };
    }

    const role = mapUiRoleToEnum(input.role);
    const { data, error } = await supabase
      .from('invites')
      .insert({
        org_id: profile.org_id,
        email,
        full_name: fullName,
        role,
        job_title: input.jobTitle?.trim() || input.role,
        // Prefer explicit UI selection (incl. null for no-branch org); else inviter home branch.
        branch_id:
          input.branchId !== undefined ? input.branchId : (profile.branch_id ?? null),
        dept_id: input.deptId ?? null,
        dept_name: input.deptName ?? null,
        duties: input.duties?.trim() || null,
        work_mode: input.workMode ?? 'onsite',
        shift_id: input.shiftId ?? null,
        created_by: uid,
        status: 'pending',
      })
      .select('id, token')
      .single();

    if (error) {
      const msg = error.message || 'Invite failed';
      if (/Could not find the table|schema cache|invites/i.test(msg)) {
        return {
          ok: false,
          usedLive: true,
          error:
            'Invites are not set up on the server yet. Ask an admin to paste supabase/migrations/022_invites.sql in the Supabase SQL Editor, then retry.',
        };
      }
      return { ok: false, usedLive: true, error: msg };
    }
    return {
      ok: true,
      usedLive: true,
      id: data.id as string,
      token: data.token as string,
    };
  }

  return {
    ok: true,
    usedLive: false,
    id: `inv-local-${Date.now()}`,
    token: `demo-${Date.now().toString(36)}`,
  };
}


/** Map Edge Function / mail-transport errors to a clear share-fallback message. */
export function formatInviteEmailError(raw?: string | null): string {
  const msg = (raw || '').trim();
  if (!msg) return "Couldn't auto-email — share the link";
  if (/Edge Function returned a non-2xx status code/i.test(msg)) {
    return "Couldn't auto-email — share the link";
  }
  if (
    /domain|verify|only send (testing emails )?to your own|only email the account owner|onboarding@resend\.dev/i.test(
      msg,
    )
  ) {
    return "Couldn't auto-email — share the link (mail provider limits this address until Gmail SMTP or a verified domain is set).";
  }
  if (/missing_mail_secrets|GMAIL_|RESEND_API_KEY|not set|No mail transport/i.test(msg)) {
    return "Couldn't auto-email — share the link";
  }
  // Keep short transport messages readable; always nudge share fallback.
  if (msg.length > 160) {
    return "Couldn't auto-email — share the link";
  }
  if (/share the link/i.test(msg)) return msg;
  return `${msg} — share the link`;
}

async function readFunctionsHttpBody(error: unknown): Promise<{
  error?: string;
  code?: string;
  deepLink?: string;
  httpsLink?: string | null;
} | null> {
  if (!(error instanceof FunctionsHttpError)) return null;
  try {
    const ctx = (error as FunctionsHttpError).context as Response | undefined;
    if (!ctx || typeof ctx.json !== 'function') return null;
    const parsed = await ctx.json();
    if (parsed && typeof parsed === 'object') {
      return parsed as {
        error?: string;
        code?: string;
        deepLink?: string;
        httpsLink?: string | null;
      };
    }
  } catch {
    // body already consumed or not JSON
  }
  return null;
}

/**
 * Send invite email via Edge Function `send-invite-email`
 * (Gmail SMTP preferred, Resend fallback). See docs/INVITE_EMAIL_GUIDE.md.
 */
export async function sendInviteEmail(input: {
  email: string;
  fullName: string;
  token: string;
  inviteId?: string;
}): Promise<SendInviteEmailResult> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const token = input.token.trim();
  // Primary CTA: Expo Go → exp://…; APK → wamapp://. Backup always includes both when available.
  const deepLink = inviteOpenLink(token);
  const httpsLink = inviteHttpsLink(token);

  if (!email || !token) {
    return { ok: false, usedLive: false, deepLink, httpsLink, error: 'Missing email or token' };
  }

  if (!supabaseConfigured || !(await hasLiveSession())) {
    return {
      ok: false,
      usedLive: false,
      deepLink,
      httpsLink,
      error: 'No live session — share the deep link instead.',
    };
  }

  try {
    const authRedirectTo = getAuthRedirectUri();
    let loginDeepLink: string | undefined;
    try {
      loginDeepLink = Linking.createURL('login');
    } catch {
      loginDeepLink = undefined;
    }
    const { data, error } = await supabase.functions.invoke('send-invite-email', {
      body: {
        email,
        fullName,
        token,
        deepLink,
        httpsLink: httpsLink ?? undefined,
        inviteId: input.inviteId,
        authRedirectTo,
        loginDeepLink,
      },
    });

    let body = (data ?? {}) as {
      ok?: boolean;
      error?: string;
      code?: string;
      deepLink?: string;
      httpsLink?: string | null;
    };

    if (error) {
      // Non-2xx (legacy 502 / auth errors): try Response body for Resend `.error`
      const fromHttp = await readFunctionsHttpBody(error);
      if (fromHttp) {
        body = { ...body, ...fromHttp };
      }
      const raw = body.error || error.message || 'Invite email function failed';
      const msg = formatInviteEmailError(raw);
      const needsSecret =
        /RESEND_API_KEY|GMAIL_|missing_mail|not set|Failed to send|404|not found|FunctionsRelayError|FunctionsHttpError/i.test(
          raw,
        ) ||
        body.code === 'missing_resend_key' ||
        body.code === 'missing_mail_secrets';
      return {
        ok: false,
        usedLive: true,
        deepLink: body.deepLink || deepLink,
        httpsLink: body.httpsLink ?? httpsLink,
        error: msg,
        needsSecret,
      };
    }

    if (body.ok) {
      return {
        ok: true,
        usedLive: true,
        deepLink: body.deepLink || deepLink,
        httpsLink: body.httpsLink ?? httpsLink,
      };
    }

    return {
      ok: false,
      usedLive: true,
      deepLink: body.deepLink || deepLink,
      httpsLink: body.httpsLink ?? httpsLink,
      error: formatInviteEmailError(body.error || 'Email send failed'),
      needsSecret:
        body.code === 'missing_resend_key' || body.code === 'missing_mail_secrets',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Email send failed';
    return {
      ok: false,
      usedLive: true,
      deepLink,
      httpsLink,
      error: formatInviteEmailError(message),
      needsSecret: /RESEND_API_KEY|GMAIL_|missing_mail|not set/i.test(message),
    };
  }
}

/** Accept invite by token while signed in (email must match). */
export async function acceptInvite(token: string): Promise<InviteWriteResult> {
  const t = token.trim();
  if (!t) return { ok: false, usedLive: false, error: 'Missing token' };

  if (supabaseConfigured && (await hasLiveSession())) {
    const { data, error } = await supabase.rpc('accept_invite', { p_token: t });
    invalidateMyProfile();
  invalidateCatalog(); // a new / different organisation: pick-lists must be re-read
    if (error) {
      const msg = error.message || 'Accept failed';
      if (/Could not find the function|schema cache|accept_invite/i.test(msg)) {
        return {
          ok: false,
          usedLive: true,
          error:
            'Invite accept is not set up on the server yet. Ask an admin to paste supabase/migrations/022_invites.sql in the Supabase SQL Editor.',
        };
      }
      return { ok: false, usedLive: true, error: msg };
    }
    try {
      await ensureGeneral();
    } catch {
      // Non-fatal — General is also ensured on first Chats open
    }
    return { ok: true, usedLive: true, id: data as string };
  }

  return { ok: false, usedLive: false, error: 'Sign in with live Supabase to accept invites' };
}

/**
 * Email-join: after session exists, attach newest pending invite for this
 * user's email when profile has no org_id. Used after password signUp/signIn
 * (and legacy auth links). Security: claim only when auth email matches pending invite.
 */
export async function acceptPendingInviteForSession(): Promise<InviteWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: 'No live session' };
  }

  const profile = await getMyProfile();
  if (profile?.org_id) {
    return { ok: true, usedLive: true };
  }

  const { data, error } = await supabase.rpc('accept_pending_invite_for_me');
  invalidateMyProfile();
  invalidateCatalog(); // a new / different organisation: pick-lists must be re-read
  if (error) {
    const msg = error.message || 'Accept failed';
    if (/Could not find the function|schema cache|accept_pending_invite/i.test(msg)) {
      return {
        ok: false,
        usedLive: true,
        error:
          'Email-join accept is not set up yet. Ask an admin to paste supabase/migrations/024_accept_pending_invite.sql in the Supabase SQL Editor.',
      };
    }
    // No matching invite is not an error for returning users
    if (/no pending|not found|null/i.test(msg)) {
      return { ok: true, usedLive: true };
    }
    return { ok: false, usedLive: true, error: msg };
  }

  if (!data) {
    return { ok: true, usedLive: true };
  }

  try {
    await ensureGeneral();
  } catch {
    // Non-fatal
  }
  return { ok: true, usedLive: true, id: data as string };
}




export type EmailJoinStatus = 'pending_invite' | 'has_account' | 'none';

/**
 * Pre-auth lookup for email-first login.
 * Requires supabase/migrations/026_lookup_email_join_status.sql (or 025+fix) on the project.
 * Pending invite ALWAYS wins over leftover Auth users → set password.
 * has_account only when Auth exists AND no pending invite.
 * none → ask HR / founder create account.
 */
export async function lookupEmailJoinStatus(email: string): Promise<{
  status: EmailJoinStatus;
  error?: string;
}> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes('@')) {
    return { status: 'none', error: 'Enter a valid work email.' };
  }
  if (!supabaseConfigured) {
    return { status: 'none', error: 'Supabase is not configured on this build.' };
  }

  const { data, error } = await supabase.rpc('lookup_email_join_status', {
    p_email: normalized,
  });

  if (error) {
    const msg = error.message || 'Lookup failed';
    if (/Could not find the function|schema cache|lookup_email_join_status/i.test(msg)) {
      return {
        status: 'none',
        error:
          'Login lookup is not set up yet. Ask an admin to paste supabase/migrations/026_lookup_email_join_status.sql in the Supabase SQL Editor.',
      };
    }
    return { status: 'none', error: msg };
  }

  const raw = String(data ?? 'none').trim().toLowerCase();
  if (raw === 'pending_invite' || raw === 'has_account' || raw === 'none') {
    return { status: raw };
  }
  return { status: 'none' };
}

/** Lightweight invitee signup (not founder onboarding). */
export async function signUpInvitee(opts: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<{ ok: boolean; error?: string; needsEmailConfirm?: boolean }> {
  if (!supabaseConfigured) {
    return { ok: false, error: 'Supabase is not configured on this build.' };
  }
  const email = normalizeEmail(opts.email);
  const password = cleanNewPassword(opts.password);
  if (!email.includes('@')) return { ok: false, error: 'Enter a valid email.' };
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      data: opts.fullName?.trim() ? { full_name: opts.fullName.trim() } : undefined,
    },
  });
  if (error) {
    // Keep the raw text for "already registered" (callers pattern-match it); explain everything else.
    return {
      ok: false,
      error: classifyAuthError(error) === 'already_registered' ? 'User already registered' : describeAuthError(error, 'signup'),
    };
  }
  // Supabase can hide a duplicate (no error, empty identities) when confirmation is on.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, error: 'User already registered' };
  }
  if (!data.session) {
    return {
      ok: true,
      needsEmailConfirm: true,
    };
  }
  if (data.user && opts.fullName?.trim()) {
    await supabase
      .from('profiles')
      .update({
        full_name: opts.fullName.trim(),
        email,
      })
      .eq('id', data.user.id);
  }
  return { ok: true };
}

/**
 * First-join when an Auth user already exists (leftover OTP/magic-link).
 * Edge Function verifies pending invite, sets password via service role.
 * Client then signInWithPassword + bootstrap / accept_pending_invite_for_me.
 */
export async function setPasswordForPendingInvite(opts: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  if (!supabaseConfigured) {
    return { ok: false, error: 'Supabase is not configured on this build.' };
  }
  const email = normalizeEmail(opts.email);
  const password = cleanNewPassword(opts.password);
  if (!email.includes('@')) return { ok: false, error: 'Enter a valid email.' };
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };

  try {
    const { data, error } = await supabase.functions.invoke('set-invite-password', {
      body: { email, password },
    });

    let body = (data ?? {}) as { ok?: boolean; error?: string; code?: string };

    if (error) {
      const fromHttp = await readFunctionsHttpBody(error);
      if (fromHttp) {
        body = { ...body, ...fromHttp };
      }
      const raw = body.error || error.message || 'Could not set password';
      return { ok: false, error: raw, code: body.code };
    }

    if (body.ok) return { ok: true };
    return {
      ok: false,
      error: body.error || 'Could not set password',
      code: body.code,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not set password';
    return { ok: false, error: message };
  }
}

export type OrgInviteRow = {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
  createdAt: string;
  role: string;
  jobTitle: string | null;
  branchId: string | null;
  workMode: 'onsite' | 'remote' | 'hybrid';
};

export async function listOrgInvites(opts?: {
  status?: string | string[];
  branchId?: string | null;
  limit?: number;
}): Promise<{ invites: OrgInviteRow[]; live: boolean; error?: string }> {
  if (!(await hasLiveSession())) return { invites: [], live: false };
  let q = supabase
    .from('invites')
    .select('id, email, full_name, status, created_at, role, job_title, branch_id, work_mode')
    .order('created_at', { ascending: false })
    .limit(opts?.limit ?? 50);
  if (opts?.status) {
    const statuses = Array.isArray(opts.status) ? opts.status : [opts.status];
    q = statuses.length === 1 ? q.eq('status', statuses[0]) : q.in('status', statuses);
  }
  if (opts?.branchId) q = q.eq('branch_id', opts.branchId);
  const { data, error } = await q;
  if (error) {
    console.warn('listOrgInvites', error.message);
    return { invites: [], live: true, error: friendlyLoadError(error) };
  }
  return {
    live: true,
    invites: (data ?? []).map((r) => {
      const mode = String(r.work_mode ?? 'onsite').toLowerCase();
      const workMode: OrgInviteRow['workMode'] =
        mode === 'remote' || mode === 'hybrid' ? mode : 'onsite';
      return {
        id: r.id as string,
        email: r.email as string,
        fullName: (r.full_name as string | null) ?? null,
        status: r.status as string,
        createdAt: r.created_at as string,
        role: String(r.role ?? 'worker'),
        jobTitle: (r.job_title as string | null) ?? null,
        branchId: (r.branch_id as string | null) ?? null,
        workMode,
      };
    }),
  };
}

export async function listPendingOrgInvites(opts?: {
  branchId?: string | null;
}): Promise<{ invites: OrgInviteRow[]; live: boolean; error?: string }> {
  return listOrgInvites({ status: 'pending', branchId: opts?.branchId, limit: 100 });
}

/** Re-send the email for a still-pending invite (same token, same link). */
export async function resendInvite(inviteId: string): Promise<SendInviteEmailResult> {
  const fail = (error: string): SendInviteEmailResult => ({
    ok: false,
    usedLive: false,
    deepLink: '',
    httpsLink: '',
    error,
  });
  if (!inviteId) return fail('Missing invite.');
  const { data, error } = await supabase
    .from('invites')
    .select('email, full_name, token, status')
    .eq('id', inviteId)
    .maybeSingle();
  if (error || !data) return fail(error?.message ?? 'Invite not found.');
  if (data.status !== 'pending') return fail('This invite was already used or revoked.');
  return sendInviteEmail({
    email: data.email as string,
    fullName: (data.full_name as string | null) ?? '',
    token: data.token as string,
    inviteId,
  });
}

/** Cancel a pending invite (the email link stops working). */
export async function cancelInvite(inviteId: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('invites').update({ status: 'revoked' }).eq('id', inviteId).eq('status', 'pending');
  return error ? { ok: false, error: error.message } : { ok: true };
}

export type BranchManagerCard = {
  /** Accepted Branch Manager (branches.manager_user_id -> profiles). */
  manager: { id: string; name: string; email: string | null } | null;
  /** Latest still-pending Branch Manager invite for this branch. */
  pending: { id: string; name: string; email: string } | null;
};

/** Who manages a branch: the accepted manager and/or an invite that has not been accepted yet. */
export async function getBranchManagerCard(branchId: string): Promise<BranchManagerCard> {
  const out: BranchManagerCard = { manager: null, pending: null };
  if (!branchId || !(await hasLiveSession())) return out;
  const b = await supabase.from('branches').select('manager_user_id').eq('id', branchId).maybeSingle();
  const mid = (b.data?.manager_user_id as string | null | undefined) ?? null;
  if (mid) {
    const p = await supabase.from('profiles').select('id, full_name, email').eq('id', mid).maybeSingle();
    if (p.data) {
      out.manager = {
        id: p.data.id as string,
        name: (p.data.full_name as string) || roleTitle('branch') || 'Branch Manager',
        email: (p.data.email as string | null) ?? null,
      };
    }
  }
  if (!out.manager) {
    const inv = await listOrgInvites({ status: 'pending', branchId, limit: 20 });
    const hit = inv.invites.find((i) => i.role === 'branch');
    if (hit) out.pending = { id: hit.id, name: hit.fullName ?? hit.email, email: hit.email };
  }
  return out;
}

/** True when this email already has a pending invite or a Wamapp account (so a second invite would clash). */
export async function emailAlreadyInvited(email: string): Promise<boolean> {
  const e = email.trim().toLowerCase();
  if (!e.includes('@')) return false;
  const pend = await listOrgInvites({ status: 'pending', limit: 200 });
  if (pend.invites.some((i) => i.email.trim().toLowerCase() === e)) return true;
  const prof = await supabase.from('profiles').select('id').ilike('email', e).limit(1);
  return !!prof.data?.length;
}
