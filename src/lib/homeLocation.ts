/**
 * Remote / hybrid "home location" (SQL 051).
 *  - After the first sign-in the person sets where they work from (device GPS or typed lat/lng + radius).
 *  - It goes to HR/Admin (the existing location-request flow) as a request of type 'Home location'.
 *  - Until it is approved the person sees "waiting for approval" and cannot clock in from home.
 *  - On-site-only people never see any of this.
 * The database enforces the same rules on clock-in (attendance_before_insert); the checks here only give a clear message.
 */
import { supabase, supabaseConfigured } from './supabase';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { normalizeWorkMode } from './workMode';
import { fetchMyBranchGeofence, evaluateGeofence } from './geofence';
import { distanceMeters, GEOFENCE_TOLERANCE_M, type GeoCoords } from '../utils/geo';
import { HOME_RADIUS_DEFAULT, HOME_RADIUS_MAX, HOME_RADIUS_MIN, validateHomeInput } from './homeLocationRules';

export type HomeLocationStatus = 'pending' | 'approved' | 'rejected';

export type HomeLocation = {
  lat: number;
  lng: number;
  radiusM: number;
  address: string | null;
  status: HomeLocationStatus;
  decisionNote: string | null;
  setAt: string;
};

export { HOME_RADIUS_MIN, HOME_RADIUS_MAX, HOME_RADIUS_DEFAULT, validateHomeInput };

const MISSING_051 =
  'Home locations need supabase/migrations/051_home_location_remote_hybrid.sql. Ask the CEO to run it in the Supabase SQL Editor.';

function humanize(msg: string): string {
  if (/set_my_home_location|home_locations/i.test(msg) && /(schema cache|does not exist|Could not find)/i.test(msg)) {
    return MISSING_051;
  }
  return msg;
}

/** Does this person need a home location at all? (remote / hybrid, live session; never the CEO) */
export async function needsHomeLocationFlow(): Promise<boolean> {
  if (!supabaseConfigured || !(await hasLiveSession())) return false;
  const profile = await getMyProfile();
  if (!profile?.org_id || profile.role === 'ceo') return false;
  return normalizeWorkMode(profile.work_mode) !== 'onsite';
}

export async function getMyHomeLocation(): Promise<{ home: HomeLocation | null; error?: string }> {
  const uid = await getAuthUserId();
  if (!uid) return { home: null };
  const { data, error } = await supabase
    .from('home_locations')
    .select('lat, lng, radius_m, address, status, decision_note, set_at')
    .eq('user_id', uid)
    .maybeSingle();
  if (error) {
    // table missing (051 not run): behave as "no gate" so nobody is locked out of the app
    return { home: null, error: humanize(error.message) };
  }
  if (!data) return { home: null };
  return {
    home: {
      lat: Number(data.lat),
      lng: Number(data.lng),
      radiusM: Number(data.radius_m),
      address: (data.address as string | null) ?? null,
      status: data.status as HomeLocationStatus,
      decisionNote: (data.decision_note as string | null) ?? null,
      setAt: data.set_at as string,
    },
  };
}

/**
 * True when the app must show the "Set your home location" step: remote/hybrid and nothing submitted yet,
 * or the last one was rejected. A pending one lets them into the app (clock-in from home waits for approval).
 */
export async function mustSetHomeLocation(): Promise<boolean> {
  if (!(await needsHomeLocationFlow())) return false;
  const { home, error } = await getMyHomeLocation();
  if (error) return false;
  return !home || home.status === 'rejected';
}

/** Submit (or re-submit) the home location. It becomes a pending request for HR/Admin. */
export async function submitHomeLocation(input: {
  lat: number;
  lng: number;
  radiusM: number;
  address?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const bad = validateHomeInput(input.lat, input.lng, input.radiusM);
  if (bad) return { ok: false, error: bad };
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, error: 'Sign in to set your home location.' };
  }
  const { error } = await supabase.rpc('set_my_home_location', {
    p_lat: input.lat,
    p_lng: input.lng,
    p_radius_m: Math.round(input.radiusM),
    p_address: input.address?.trim() || null,
  });
  if (error) return { ok: false, error: humanize(error.message) };
  return { ok: true };
}

export type HomeClockVerdict =
  | { ok: true; where: 'home' | 'branch' }
  | { ok: false; title: string; message: string; settable?: boolean };

/**
 * Remote: inside the APPROVED home radius. Hybrid: inside the approved home radius OR the branch geofence.
 * Mirrors the database rule so the person gets a clear reason instead of a raw error.
 */
export async function checkHomeClockIn(coords: GeoCoords): Promise<HomeClockVerdict> {
  const profile = await getMyProfile();
  const mode = normalizeWorkMode(profile?.work_mode);
  const { home } = await getMyHomeLocation();

  const waiting: HomeClockVerdict = {
    ok: false,
    title: 'Waiting for approval',
    message: 'HR/Admin has not approved your home location yet. You can clock in from home once they do.',
  };

  let homeOk = false;
  let homeDistance: number | null = null;
  if (home?.status === 'approved') {
    homeDistance = distanceMeters(coords.lat, coords.lng, home.lat, home.lng);
    homeOk = homeDistance <= home.radiusM + GEOFENCE_TOLERANCE_M;
    if (homeOk) return { ok: true, where: 'home' };
  }

  if (mode === 'hybrid') {
    const fence = await fetchMyBranchGeofence();
    if (fence) {
      const { inside } = evaluateGeofence(coords, fence);
      if (inside) return { ok: true, where: 'branch' };
    }
  }

  if (!home) {
    return {
      ok: false,
      title: 'Set your home location',
      message: 'Set your home location first. HR/Admin must approve it before you can clock in from home.',
      settable: true,
    };
  }
  if (home.status === 'pending') {
    return mode === 'hybrid'
      ? { ...waiting, message: `${waiting.message} Until then, clock in at your branch.` }
      : waiting;
  }
  if (home.status === 'rejected') {
    return {
      ok: false,
      title: 'Home location rejected',
      message: `HR/Admin did not approve your home location${home.decisionNote ? ` (${home.decisionNote})` : ''}. Set a new one.`,
      settable: true,
    };
  }
  return {
    ok: false,
    title: 'Outside your work area',
    message: `You are about ${Math.round(homeDistance ?? 0)} m from your approved home location (allowed ${home.radiusM} m)${
      mode === 'hybrid' ? ' and outside the branch' : ''
    }. Move closer to clock in.`,
  };
}
