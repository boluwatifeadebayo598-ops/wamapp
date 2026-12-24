// Pure rules for the remote / hybrid home location (kept free of app imports so scripts can test them).
export const HOME_RADIUS_MIN = 30;
export const HOME_RADIUS_MAX = 1000;
export const HOME_RADIUS_DEFAULT = 150;

export function validateHomeInput(
  lat: number,
  lng: number,
  radiusM: number,
): string | null {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return 'Latitude must be between -90 and 90.';
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return 'Longitude must be between -180 and 180.';
  if (!Number.isFinite(radiusM) || radiusM < HOME_RADIUS_MIN || radiusM > HOME_RADIUS_MAX) {
    return `Radius must be between ${HOME_RADIUS_MIN} and ${HOME_RADIUS_MAX} metres.`;
  }
  return null;
}

