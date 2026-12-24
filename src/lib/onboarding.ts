import type { OnboardingState } from '../context/OnboardingContext';
import { invalidateCatalog } from './orgCatalogStore';
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession, invalidateMyProfile } from './session';
import { ensureGeneral } from './chat';
import { applyDeviceZoneToNewOrg } from './orgTimeSync';
import { applyOrgTypeToNewOrg } from './orgTermsSync';
import { creatorRoleOf, industryFor } from './orgTerms';
import { getAuthCallbackUrl } from './authRedirect';
import { DEFAULT_GRACE, dayNumbers, isTime, padTime, parseGrace, shiftProblem } from './schedule';
import { parseCoordinate } from '../utils/coords';
import { classifyAuthError, cleanNewPassword, describeAuthError, normalizeEmail } from './authErrors';

function humanizeOnboardingError(message: string): string {
  const m = (message || '').toLowerCase();
  if (m.includes('org_type') || (m.includes('column') && m.includes('does not exist'))) {
    return 'Organisation setup is incomplete on the server. Ask your admin to run SQL 019 in Supabase.';
  }
  if (m.includes('bucket not found') || m.includes('chat-media')) {
    return 'Chat media storage is not ready. Ask your admin to run SQL 019 in Supabase.';
  }
  if (m.includes('latitude') || m.includes('longitude') || (m.includes('lat') && m.includes('required'))) {
    return 'A map pin with latitude and longitude is required to finish setup.';
  }
  if (m.includes('not authenticated') || m.includes('jwt')) {
    return 'Your session expired. Sign in again, then finish setup.';
  }
  if (m.includes('company name')) {
    return 'Please enter your company name.';
  }
  if (message.length > 160) {
    return 'Something went wrong finishing setup. Try again, or contact support with the time of this error.';
  }
  return message || 'Something went wrong. Try again.';
}



const parseCoord = parseCoordinate;

export type OnboardingPersistResult = {
  ok: boolean;
  usedLive: boolean;
  orgId?: string;
  branchId?: string;
  error?: string;
  already?: boolean;
  /** Organisation created, but working hours / shifts could not be saved (fix in Profile › Working hours & shifts). */
  scheduleError?: string;
};

/**
 * Save the schedule chosen in onboarding: fixed hours OR shifts, grace, working days.
 * Uses save_company_schedule (SQL 052); on a database that has not run 052 it falls back to plain table writes
 * (050). Returns an error text instead of swallowing it: the founder is told and pointed to Profile › Working hours.
 */
async function persistOnboardingSchedule(data: OnboardingState): Promise<string | null> {
  const profile = await getMyProfile();
  const orgId = profile?.org_id;
  if (!orgId) return 'Your organisation was not found.';
  const days = dayNumbers(data.workingDays ?? []);
  const grace = parseGrace(data.graceMinutes ?? '') ?? DEFAULT_GRACE;
  const shifts = (data.hasShifts ? data.shifts ?? [] : [])
    .filter((sh) => !shiftProblem(sh, data.shifts))
    .map((sh) => ({ name: sh.name.trim(), start: padTime(sh.start), end: padTime(sh.end) }));
  const fixedOk = isTime(data.workStart) && isTime(data.workEnd) && padTime(data.workStart) !== padTime(data.workEnd);
  const scheduleType = data.hasShifts ? 'shifts' : 'fixed';
  if (data.hasShifts && shifts.length === 0) return 'No valid shift was saved.';

  const { error } = await supabase.rpc('save_company_schedule', {
    p_schedule_type: scheduleType,
    p_work_start: fixedOk ? padTime(data.workStart) : null,
    p_work_end: fixedOk ? padTime(data.workEnd) : null,
    p_grace_minutes: grace,
    p_work_days: days.length ? days : null,
    p_shifts: data.hasShifts ? shifts : null,
  });
  if (!error) {
    // Early check-in window (SQL 075). Best effort: ignored if the column does not exist yet.
    await supabase.from('org_settings').update({ early_checkin_minutes: data.earlyCheckinMinutes ?? null }).eq('org_id', orgId);
    return null;
  }
  if (!/(save_company_schedule|schema cache|could not find the function)/i.test(error.message)) return error.message;

  // Fallback (SQL 052 not run yet): the 050 tables directly.
  const patch: Record<string, unknown> = { org_id: orgId, grace_minutes: grace };
  if (days.length) patch.work_days = days;
  if (fixedOk) {
    patch.work_start = padTime(data.workStart);
    patch.work_end = padTime(data.workEnd);
  }
  const up = await supabase.from('org_settings').upsert(patch, { onConflict: 'org_id' });
  if (up.error) return up.error.message;
  for (const sh of shifts) {
    const ins = await supabase
      .from('shifts')
      .insert({ org_id: orgId, name: sh.name, start_time: sh.start, end_time: sh.end });
    if (ins.error && !/duplicate|unique/i.test(ins.error.message)) return ins.error.message;
  }
  return null;
}

export async function persistOnboardingToSupabase(
  data: OnboardingState,
): Promise<OnboardingPersistResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false };
  }

  const orgType =
    data.orgType === 'Other' ? data.orgTypeOther || data.orgType : data.orgType;

  const lat = parseCoord(data.locationLat);
  const lng = parseCoord(data.locationLng);
  if (lat == null || lng == null) {
    return {
      ok: false,
      usedLive: true,
      error: 'Latitude and longitude are required for geofenced check-in.',
    };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return {
      ok: false,
      usedLive: true,
      error: 'Latitude must be -90…90 and longitude -180…180.',
    };
  }

  const radiusParsed = parseCoord(data.locationRadius ?? '');
  const radiusM = radiusParsed != null && radiusParsed >= 20 && radiusParsed <= 5000 ? Math.round(radiusParsed) : 200;

  const { data: raw, error } = await supabase.rpc('complete_onboarding', {
    p_company_name: data.companyName.trim(),
    p_founder_role: data.founderRole || 'CEO',
    p_org_type: orgType || null,
    p_team_size: data.teamSize || null,
    p_industry: industryFor(orgType, data.industry) || null,
    p_work_model: data.workModel || null,
    p_location_name: data.locationName.trim() || 'Headquarters',
    p_location_city: data.locationCity.trim() || null,
    p_location_country: data.locationCountry.trim() || data.country.trim() || 'Nigeria',
    p_lat: lat,
    p_lng: lng,
    p_radius_m: radiusM,
    p_branch_id: null,
    // Only sent for an Admin: a database without SQL 085 still works for everyone who is the leader.
    ...(creatorRoleOf(data.founderRole) === 'hr' ? { p_creator_role: 'hr' } : {}),
  });
  invalidateMyProfile();
  invalidateCatalog(); // a new / different organisation: pick-lists must be re-read

  if (error) {
    return { ok: false, usedLive: true, error: humanizeOnboardingError(error.message) };
  }

  const row = raw as {
    ok?: boolean;
    org_id?: string;
    branch_id?: string;
    already?: boolean;
  } | null;

  const branchId = row?.branch_id;
  const address = data.locationAddress?.trim();
  if (branchId && address) {
    const { error: addrErr } = await supabase
      .from('branches')
      .update({ address })
      .eq('id', branchId);
    if (addrErr) console.warn('branch address', addrErr.message);
  }

  try {
    await ensureGeneral();
  } catch {
    // Non-fatal: General channel is also ensured on first Chats open
  }

  // Company working hours / working days / shift patterns chosen during onboarding (SQL 050; best effort — a database
  // that has not run 050 yet just keeps the 09:00 default).
  let scheduleError: string | undefined;
  if (row?.org_id) {
    scheduleError = (await persistOnboardingSchedule(data).catch((e: unknown) => (e instanceof Error ? e.message : 'Could not save hours.'))) ?? undefined;
  }

  // A brand-new company starts in the phone's time zone (SQL 063; best effort - the CEO can change it in Working hours).
  if (row?.org_id && !row.already) {
    await applyDeviceZoneToNewOrg().catch(() => undefined);
    // The organisation type decides the default titles (church: Senior Pastor ...; school: Proprietor ...). Best effort.
    await applyOrgTypeToNewOrg(orgType || '', data.founderRole).catch(() => undefined);
  }

  return {
    ok: Boolean(row?.ok ?? true),
    usedLive: true,
    orgId: row?.org_id,
    branchId,
    already: row?.already,
    scheduleError,
  };
}

export type SignUpResult = {
  ok: boolean;
  usedLive: boolean;
  error?: string;
  /** The email already has an Auth account: send them to Sign in, not onboarding. */
  alreadyRegistered?: boolean;
  needsEmailConfirm?: boolean;
};

/** Create Auth user during onboarding create-account. Mock-ok if no Supabase. */
export async function signUpFounder(opts: {
  email: string;
  password: string;
  fullName: string;
}): Promise<SignUpResult> {
  if (!supabaseConfigured) {
    return { ok: true, usedLive: false };
  }

  const email = normalizeEmail(opts.email);
  // Same rule as sign-in/reset: whitespace around the password is never part of it.
  const password = cleanNewPassword(opts.password);
  if (password.length < 6) {
    return {
      ok: false,
      usedLive: true,
      error: 'Password must be at least 6 characters.',
    };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      // password_set marks accounts whose owner chose a password in the app (see ensurePasswordChosen).
      data: { full_name: opts.fullName.trim(), password_set: true },
    },
  });

  if (error) {
    if (classifyAuthError(error) === 'already_registered') {
      return { ok: false, usedLive: true, alreadyRegistered: true, error: 'This email already has an account.' };
    }
    return { ok: false, usedLive: true, error: describeAuthError(error, 'signup') };
  }

  // Supabase hides duplicates (no error) when email confirmation is on: identities comes back empty.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, usedLive: true, alreadyRegistered: true, error: 'This email already has an account.' };
  }

  // Email confirmation may be required depending on project settings
  if (!data.session) {
    return {
      ok: true,
      usedLive: true,
      needsEmailConfirm: true,
    };
  }

  // Ensure profile name is set
  if (data.user) {
    await supabase
      .from('profiles')
      .update({
        full_name: opts.fullName.trim(),
        email,
        initials: opts.fullName
          .trim()
          .split(/\s+/)
          .map((p) => p[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
      })
      .eq('id', data.user.id);
  }

  return { ok: true, usedLive: true };
}

/** True when the signed-in account's owner chose a password inside Wamapp (flag set at sign-up / reset / sign-in). */
export async function sessionHasChosenPassword(): Promise<boolean | null> {
  if (!supabaseConfigured) return true;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null; // no session
  return user.user_metadata?.password_set === true;
}

/** Signed in but never chose a password (Google, leftover link/OTP session): set one now. */
export async function setPasswordForSession(rawPassword: string): Promise<{ ok: boolean; error?: string }> {
  const password = cleanNewPassword(rawPassword);
  if (password.length < 8) return { ok: false, error: 'Use at least 8 characters.' };
  const { error } = await supabase.auth.updateUser({ password, data: { password_set: true } });
  if (error) return { ok: false, error: describeAuthError(error, 'signup') };
  return { ok: true };
}
