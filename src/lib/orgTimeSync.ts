/**
 * Keeps the cached company time zone (orgTime.ts) in step with the database (SQL 063: organizations.timezone).
 * Nothing here blocks the UI: screens read the zone synchronously; this module only fills / refreshes it in the background.
 * On a database without 063 the column does not exist: the zone simply stays Africa/Lagos.
 */
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import { TAB_KEYS } from './tabKeys';
import { markSwrDirty, swrReadPersisted, swrSet } from '../utils/swrCache';
import { deviceTimeZone, normalizeTimeZone, setOrgTimeZone } from './orgTime';

type Stored = { tz: string };

/** Paint the last known zone from the device copy (fast, offline). */
export async function hydrateOrgTimeZone(): Promise<void> {
  const stored = await swrReadPersisted<Stored>(TAB_KEYS.orgTz);
  if (stored?.tz) setOrgTimeZone(stored.tz);
}

let inflight: Promise<string | null> | null = null;

/** Read the company zone from the organisation row. Returns it, or null when it could not be read (cache is left alone). */
export function refreshOrgTimeZone(): Promise<string | null> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (!supabaseConfigured || !(await hasLiveSession())) return null;
      const orgId = (await getMyProfile())?.org_id;
      if (!orgId) return null;
      const { data, error } = await supabase.from('organizations').select('timezone').eq('id', orgId).maybeSingle();
      if (error || !data) return null; // 063 not run yet (no column) or offline
      const tz = normalizeTimeZone((data as { timezone?: unknown }).timezone);
      if (!tz) return null;
      setOrgTimeZone(tz);
      swrSet<Stored>(TAB_KEYS.orgTz, { tz });
      return tz;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export type SaveZoneResult = { ok: boolean; timezone?: string; error?: string; needsSql?: boolean };

/** CEO: change the company zone (database function set_org_timezone, SQL 063). */
export async function saveOrgTimeZone(tz: string): Promise<SaveZoneResult> {
  const n = normalizeTimeZone(tz);
  if (!n) return { ok: false, error: 'Pick a time zone from the list.' };
  if (!supabaseConfigured || !(await hasLiveSession())) return { ok: false, error: 'Sign in to change the company time zone.' };
  const { data, error } = await supabase.rpc('set_org_timezone', { p_tz: n });
  if (error) {
    if (/set_org_timezone|schema cache|could not find the function/i.test(error.message)) {
      return { ok: false, needsSql: true, error: 'The time zone setting needs supabase/migrations/063_company_timezone.sql. Ask an admin to run it in the Supabase SQL Editor.' };
    }
    if (/Only the CEO/i.test(error.message)) return { ok: false, error: 'Only the CEO can change the company time zone.' };
    return { ok: false, error: error.message };
  }
  const saved = normalizeTimeZone((data as { timezone?: unknown } | null)?.timezone) ?? n;
  setOrgTimeZone(saved);
  swrSet<Stored>(TAB_KEYS.orgTz, { tz: saved });
  markSwrDirty(); // attendance lists were cut with the old zone: refresh them on next open
  return { ok: true, timezone: saved };
}

/**
 * A brand-new company starts in the phone's zone (the founder is setting it up where the company is). Called once after
 * onboarding created the organisation. Errors are ignored: the CEO can always pick the zone in Working hours.
 */
export async function applyDeviceZoneToNewOrg(): Promise<void> {
  const tz = deviceTimeZone();
  await saveOrgTimeZone(tz);
}
