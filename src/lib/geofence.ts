import * as Location from 'expo-location';
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import {
  type BranchGeofence,
  type GeoCoords,
  distanceMeters,
  isDecisiveFix,
  fixVerdict,
  MAX_USABLE_ACCURACY_M,
} from '../utils/geo';

/** Demo-only fallback. Never use for live sessions without real branch coords. */
export const DEFAULT_GEOFENCE: BranchGeofence = {
  branchId: 'ikeja',
  name: 'Ikeja HQ',
  lat: 6.5244,
  lng: 3.3792,
  radius_m: 200,
};

type BranchRow = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
};

export async function fetchMyBranchGeofence(): Promise<BranchGeofence | null> {
  if (!supabaseConfigured || !(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return null;

  const branchId = profile.branch_id;
  let row: BranchRow | null = null;

  if (branchId) {
    const { data, error } = await supabase
      .from('branches')
      .select('id, name, lat, lng, radius_m')
      .eq('org_id', profile.org_id)
      .eq('id', branchId)
      .maybeSingle();
    if (error) {
      console.warn('branch geofence fetch failed', error.message);
      return null;
    }
    row = data as BranchRow | null;
  } else {
    // No branch on the profile: only a SINGLE-branch org has an unambiguous answer (that one branch).
    // In a multi-branch org we must not guess "the first branch" — HR/CEO must assign the worker a branch.
    const { data, error } = await supabase
      .from('branches')
      .select('id, name, lat, lng, radius_m')
      .eq('org_id', profile.org_id)
      .order('created_at', { ascending: true })
      .limit(2);
    if (error) {
      console.warn('branch geofence fetch failed', error.message);
      return null;
    }
    const list = (data ?? []) as BranchRow[];
    row = list.length === 1 ? list[0] : null;
  }

  if (!row) return null;

  const lat = row.lat;
  const lng = row.lng;
  if (lat == null || lng == null || Number.isNaN(lat) || Number.isNaN(lng)) {
    // Live org with unset branch coords — never invent Ikeja/Accra demo geography.
    return null;
  }

  return {
    branchId: row.id,
    name: row.name || 'Branch',
    lat,
    lng,
    radius_m: row.radius_m ?? 200,
  };
}

/**
 * Remote and hybrid staff are not fenced to a branch (the database trigger in 035 skips the
 * geofence for them too); their coordinates are still recorded when available.
 */
export async function isFenceExempt(): Promise<boolean> {
  if (!supabaseConfigured || !(await hasLiveSession())) return false;
  const profile = await getMyProfile();
  const mode = String(profile?.work_mode ?? 'onsite').trim().toLowerCase();
  return mode === 'remote' || mode === 'hybrid';
}

export type LocationResult =
  | { ok: true; coords: GeoCoords }
  | { ok: false; error: string; reason?: 'denied' | 'services_off' | 'weak' | 'mocked' | 'failed' };

/** Worse than this and the position is not trustworthy (the database refuses it too, see supabase/migrations/054). */
/** Rougher than this tells us nothing about where the phone is. Between 200 m and this the person can still check in (marked weak GPS). */
export const MAX_ACCEPTED_ACCURACY_M = MAX_USABLE_ACCURACY_M;

type CoordsOptions = {
  /** Clock-in / clock-out: a recent (<= 20 s) good reading is reused so the tap never waits for a fresh GPS fix. */
  allowRecent?: boolean;
  /** Background refresh of the "inside the circle" hint: battery-friendly, never asks for permission. */
  quiet?: boolean;
  /** The branch circle: lets a fix that already settles inside / outside end the wait early (no 15 s indoors). */
  fence?: Pick<BranchGeofence, 'lat' | 'lng' | 'radius_m'>;
};

/** Request permission and read current position. Clear, specific messages for every way it can fail. */
export async function getCurrentCoords(opts: CoordsOptions = {}): Promise<LocationResult> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      if (opts.quiet) return { ok: false, reason: 'denied', error: 'Location permission is off.' };
      if (perm.canAskAgain === false) {
        return {
          ok: false,
          reason: 'denied',
          error: 'Location is turned off for Wamapp. Open Settings > Wamapp > Location, choose "While Using the App", then try again.',
        };
      }
      perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        return {
          ok: false,
          reason: 'denied',
          error: 'Location permission is required to check in. Allow it in Settings > Wamapp > Location, then try again.',
        };
      }
    }
    if (!(await Location.hasServicesEnabledAsync())) {
      return {
        ok: false,
        reason: 'services_off',
        error: 'Location services (GPS) are switched off on this phone. Turn them on in Settings, then try again.',
      };
    }

    let pos: Location.LocationObject | null = null;
    if (opts.allowRecent || opts.quiet) {
      try {
        // A fix from the last 2 minutes is good enough for a geofence check and is instant (the 3-tap bug was waiting
        // up to 15 s for a fresh High-accuracy fix on every tap).
        pos = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 100 });
      } catch {
        pos = null;
      }
    }
    if (!pos) {
      // Fresh fix. Watch the position stream and keep the best reading: the first reading good enough for the
      // fence ends it at once; otherwise the best reading seen within the limit is used (indoors a one-shot
      // getCurrentPositionAsync can wait for an accuracy it never reaches and return nothing).
      pos = await new Promise<Location.LocationObject | null>((resolve) => {
        let best: Location.LocationObject | null = null;
        let done = false;
        let sub: Location.LocationSubscription | null = null;
        const finish = (p: Location.LocationObject | null) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try { sub?.remove(); } catch { /* ignore */ }
          resolve(p);
        };
        const timer = setTimeout(() => finish(best), opts.quiet ? 10_000 : 15_000);
        Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 0 },
          (p) => {
            const acc = p.coords.accuracy ?? 9999;
            if (!best || acc < (best.coords.accuracy ?? 9999)) best = p;
            if (acc <= 65) finish(p);
            else if (opts.fence && isDecisiveFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null }, opts.fence)) finish(p);
          },
        )
          .then((s) => {
            sub = s;
            if (done) { try { s.remove(); } catch { /* ignore */ } }
          })
          .catch(() => {
            // watch unavailable: fall back to a one-shot fix
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
              .then((p) => finish(p ?? best))
              .catch(() => finish(best));
          });
      });
      if (!pos && !opts.quiet) {
        // Still nothing: use the phone's most recent reading (up to 10 min old); the accuracy check below still applies.
        try {
          pos = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
        } catch {
          pos = null;
        }
      }
    }
    if (!pos) {
      return {
        ok: false,
        reason: 'failed',
        error: 'Could not get a GPS position in time. Go near a window or outside, wait a few seconds, and try again.',
      };
    }
    if ((pos as { mocked?: boolean }).mocked === true) {
      return {
        ok: false,
        reason: 'mocked',
        error: 'This phone is using a fake (mock) location. Turn it off to check in.',
      };
    }
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { ok: false, reason: 'failed', error: 'The phone returned an invalid position. Try again in a moment.' };
    }
    const accuracy = pos.coords.accuracy ?? null;
    if (accuracy != null && accuracy > MAX_ACCEPTED_ACCURACY_M) {
      return {
        ok: false,
        reason: 'weak',
        error: `Your phone cannot tell where you are right now (accurate to about ${Math.round(accuracy)} m). Check that Location Services and Precise Location are on for this app, turn Wi-Fi on, wait a few seconds, and try again.`,
      };
    }
    return { ok: true, coords: { lat, lng, accuracy } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return {
      ok: false,
      reason: 'failed',
      error: /unavailable|disabled|services/i.test(msg)
        ? 'Location services (GPS) are switched off on this phone. Turn them on in Settings, then try again.'
        : 'Could not read your location. Check that location is on for Wamapp and try again.',
    };
  }
}

export function evaluateGeofence(
  coords: GeoCoords,
  fence: BranchGeofence,
): { inside: boolean; distanceM: number; weak: boolean } {
  const v = fixVerdict(coords, fence);
  return { inside: v.inside, distanceM: v.distanceM, weak: v.weak };
}

export type BranchLocationStatus =
  | { state: 'ok'; branchId: string; branchName: string }
  | { state: 'missing'; branchId: string; branchName: string }
  | { state: 'unknown' };

let statusCache: { at: number; value: BranchLocationStatus } | null = null;

const locationListeners = new Set<() => void>();

/** The attendance screen listens, so a saved branch location / radius is used at once (no app restart needed). */
export function onBranchLocationChanged(listener: () => void): () => void {
  locationListeners.add(listener);
  return () => {
    locationListeners.delete(listener);
  };
}

/** Forget the cached answer (call after saving a branch location). Also tells the check-in screen to reload its circle. */
export function invalidateBranchLocationStatus(): void {
  statusCache = null;
  locationListeners.forEach((l) => {
    try {
      l();
    } catch {
      /* a listener must never break saving */
    }
  });
}

/**
 * Does MY branch have a map position? Used for the CEO / HR warning card on Home.
 * 'unknown' = demo mode, no session, no branch to look at or a failed query (never warn on a guess).
 */
export async function getMyBranchLocationStatus(force = false): Promise<BranchLocationStatus> {
  if (!force && statusCache && Date.now() - statusCache.at < 15_000) return statusCache.value;
  const set = (value: BranchLocationStatus) => {
    statusCache = { at: Date.now(), value };
    return value;
  };
  if (!supabaseConfigured || !(await hasLiveSession())) return { state: 'unknown' };
  const profile = await getMyProfile();
  if (!profile?.org_id) return { state: 'unknown' };

  let q = supabase
    .from('branches')
    .select('id, name, lat, lng')
    .eq('org_id', profile.org_id)
    .order('created_at', { ascending: true });
  q = profile.branch_id ? q.eq('id', profile.branch_id) : q.limit(2);
  const { data, error } = await q;
  if (error) {
    console.warn('getMyBranchLocationStatus', error.message);
    return { state: 'unknown' }; // not cached: retry next time
  }
  const rows = (data ?? []) as { id: string; name: string | null; lat: number | null; lng: number | null }[];
  const row = profile.branch_id ? rows[0] : rows.length === 1 ? rows[0] : undefined;
  if (!row) return set({ state: 'unknown' });
  const has =
    row.lat != null && row.lng != null && Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lng));
  return set({
    state: has ? 'ok' : 'missing',
    branchId: row.id,
    branchName: row.name || 'your branch',
  });
}
