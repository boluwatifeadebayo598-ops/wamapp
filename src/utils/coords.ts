/** Parse / validate the latitude, longitude and radius text fields used by the "Set location" screens. */

export type CoordCheck =
  | { ok: true; lat: number; lng: number; radius: number }
  | { ok: false; error: string };

export const MIN_RADIUS_M = 20;
export const MAX_RADIUS_M = 5000;
export const DEFAULT_RADIUS_M = 200;

const PLAIN_NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

/**
 * One coordinate as people really type or paste it:
 *  "6.5244"  "6,5244" (decimal comma)  " -33.8688 "  "−33.8688" (typographic minus)  "6.5244°"  "6.5244° N"  "33.8688 S"
 * N / E keep the sign, S / W flip it. Anything that is not a plain number afterwards (letters, "1e3", "0x10", "6.5.2") is null.
 */
export function parseCoordinate(raw: string): number | null {
  let s = String(raw ?? '')
    .replace(/[\u2212\u2012\u2013\u2014]/g, '-')
    .replace(/[°º˚′″'"]/g, ' ')
    .trim();
  if (!s) return null;
  let sign = 1;
  const hemi = s.match(/^(.*?)\s*([NSEWnsew])$/);
  if (hemi) {
    s = hemi[1].trim();
    if (/[SsWw]/.test(hemi[2])) sign = -1;
  }
  s = s.replace(/\s+/g, '');
  // decimal comma: a single comma and no dot
  if (/^[+-]?\d*,\d+$/.test(s)) s = s.replace(',', '.');
  if (!PLAIN_NUMBER.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return sign === -1 ? -n : n;
}

/**
 * Google Maps / WhatsApp give "6.5244, 3.3792" (or "6.5244 3.3792") as ONE string. When that is pasted in the latitude field,
 * return both parts so the form can fill both boxes. null when the text is not a pair.
 */
export function splitCoordinatePair(raw: string): { lat: string; lng: string } | null {
  const s = String(raw ?? '').trim();
  const parts = s.includes(';')
    ? s.split(';')
    : /,\s/.test(s) || (s.match(/,/g) ?? []).length === 1 && /\.\d/.test(s)
      ? s.split(/,\s*/)
      : s.split(/\s+/);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map((p) => p.trim());
  if (parseCoordinate(a) == null || parseCoordinate(b) == null) return null;
  return { lat: a, lng: b };
}

export function checkCoordinateInputs(latRaw: string, lngRaw: string, radiusRaw: string): CoordCheck {
  const lat = parseCoordinate(latRaw);
  const lng = parseCoordinate(lngRaw);
  if (lat == null || lng == null) {
    return {
      ok: false,
      error: latRaw.trim() || lngRaw.trim()
        ? 'Latitude and longitude must be plain numbers like 6.5244 and 3.3792 (use - for south / west).'
        : 'Enter a latitude and a longitude (or tap "Use my current location").',
    };
  }
  if (lat < -90 || lat > 90) return { ok: false, error: 'Latitude must be between -90 and 90.' };
  if (lng < -180 || lng > 180) return { ok: false, error: 'Longitude must be between -180 and 180.' };
  if (lat === 0 && lng === 0) return { ok: false, error: '0, 0 is in the ocean. Enter the real position of the branch.' };
  const rRaw = radiusRaw.trim();
  const radius = rRaw ? parseCoordinate(rRaw) : DEFAULT_RADIUS_M;
  if (radius == null || radius < MIN_RADIUS_M || radius > MAX_RADIUS_M) {
    return { ok: false, error: `Radius must be between ${MIN_RADIUS_M} and ${MAX_RADIUS_M} metres.` };
  }
  return { ok: true, lat, lng, radius: Math.round(radius) };
}

export function coordText(n: number): string {
  return n.toFixed(6);
}
