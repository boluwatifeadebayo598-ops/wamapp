/** Haversine distance in meters between two WGS84 points. */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type LatLng = { lat: number; lng: number };

export type GeoCoords = LatLng & { accuracy: number | null };

export type BranchGeofence = {
  branchId: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
};

/** Same 10 m slack the database adds to the radius (attendance_before_insert), so app and server always agree. */
export const GEOFENCE_TOLERANCE_M = 10;

export function isInsideGeofence(
  coords: LatLng,
  fence: Pick<BranchGeofence, 'lat' | 'lng' | 'radius_m'>,
): boolean {
  const d = distanceMeters(coords.lat, coords.lng, fence.lat, fence.lng);
  return d <= fence.radius_m + GEOFENCE_TOLERANCE_M;
}

/** A reading worse than this never settles the question (the app and the database both refuse it, see geofence.ts). */
export const DECISIVE_MAX_ACCURACY_M = 200;

/**
 * Does this reading already answer "inside or outside?", even though it is not very precise?
 *  - surely INSIDE : distance + accuracy still fits in the radius (so the real position is inside whatever the error);
 *  - surely OUTSIDE: distance - accuracy is already beyond radius + tolerance.
 * Used to stop waiting for a sharper GPS fix (indoors that wait was the full 15 seconds on every tap).
 */
export function isDecisiveFix(
  c: { lat: number; lng: number; accuracy: number | null },
  fence: Pick<BranchGeofence, 'lat' | 'lng' | 'radius_m'>,
): boolean {
  const acc = c.accuracy;
  if (acc == null || !Number.isFinite(acc) || acc <= 0 || acc > DECISIVE_MAX_ACCURACY_M) return false;
  const d = distanceMeters(c.lat, c.lng, fence.lat, fence.lng);
  return d + acc <= fence.radius_m || d - acc > fence.radius_m + GEOFENCE_TOLERANCE_M;
}


/** A reading rougher than this is "weak GPS": the person may still check in if the branch could be where they are (see fixVerdict). */
export const WEAK_FIX_ABOVE_M = 200;
/** A reading rougher than this says nothing useful about where the phone is (a whole district), so it never counts. */
export const MAX_USABLE_ACCURACY_M = 1000;

/**
 * Inside or outside, for any reading. The database applies exactly the same rule.
 *  - good reading (200 m or better): inside when the distance is within the radius (+ the 10 m tolerance);
 *  - weak reading (200 - 1000 m): the phone could be anywhere in a circle of that size, so it counts as inside when that
 *    circle touches the allowed circle; the check-in is then marked "weak GPS" for HR to see;
 *  - useless reading (worse than 1000 m): cannot tell, never inside.
 */
export function fixVerdict(
  c: { lat: number; lng: number; accuracy: number | null },
  fence: Pick<BranchGeofence, 'lat' | 'lng' | 'radius_m'>,
): { inside: boolean; weak: boolean; usable: boolean; distanceM: number } {
  const distanceM = distanceMeters(c.lat, c.lng, fence.lat, fence.lng);
  const acc = c.accuracy;
  const limit = fence.radius_m + GEOFENCE_TOLERANCE_M;
  if (acc == null || !Number.isFinite(acc) || acc <= WEAK_FIX_ABOVE_M) {
    return { inside: distanceM <= limit, weak: false, usable: true, distanceM };
  }
  if (acc <= MAX_USABLE_ACCURACY_M) {
    return { inside: distanceM - acc <= limit, weak: true, usable: true, distanceM };
  }
  return { inside: false, weak: true, usable: false, distanceM };
}
