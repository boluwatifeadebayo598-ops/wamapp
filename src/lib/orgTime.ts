/**
 * The company's time zone (SQL 063: organizations.timezone) and every date / time the app shows or computes "in company time".
 *
 * Pure (no React Native / Supabase imports, so Node can test it: scripts/test-org-time.mjs). Uses Intl only, so DST,
 * half-hour zones (Asia/Kolkata) and 45-minute zones (Asia/Kathmandu) are handled by the platform's tz database.
 *
 * The current zone is a tiny synchronous cache: it is filled from the stored copy at start-up and refreshed from the
 * organisation row (see orgTimeSync.ts), so screens never wait for it. Until it is known it is Africa/Lagos, the zone every
 * company had before 063 and the database default.
 */

export const DEFAULT_ORG_TZ = 'Africa/Lagos';

/** Older spellings some phones still report -> the current IANA name (what the database and the picker use). */
export const LEGACY_ZONES: Readonly<Record<string, string>> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv',
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Godthab': 'America/Nuuk',
  'Pacific/Truk': 'Pacific/Chuuk',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
};

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    dtfCache.set(tz, f);
  }
  return f;
}

/** Is this a time zone name the platform understands? (IANA style: Region/City, UTC, Etc/GMT+1 ...) */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string') return false;
  const t = tz.trim();
  if (!t || t.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/.test(t)) return false;
  try {
    dtf(t).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Trim, map an old spelling to the current one; null when it is not a usable zone. */
export function normalizeTimeZone(tz: unknown): string | null {
  if (typeof tz !== 'string') return null;
  const t = tz.trim();
  const mapped = LEGACY_ZONES[t] ?? t;
  return isValidTimeZone(mapped) ? mapped : null;
}

/** The phone's own zone (never throws; Africa/Lagos if the platform cannot tell). */
export function deviceTimeZone(): string {
  try {
    return normalizeTimeZone(new Intl.DateTimeFormat().resolvedOptions().timeZone) ?? DEFAULT_ORG_TZ;
  } catch {
    return DEFAULT_ORG_TZ;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The current company zone (synchronous cache)
// ---------------------------------------------------------------------------------------------------------------------
let current: string = DEFAULT_ORG_TZ;
const listeners = new Set<() => void>();

export function getOrgTimeZone(): string {
  return current;
}

/** Returns true when the zone actually changed. Invalid names are ignored. */
export function setOrgTimeZone(tz: unknown): boolean {
  const n = normalizeTimeZone(tz);
  if (!n || n === current) return false;
  current = n;
  for (const fn of [...listeners]) fn();
  return true;
}

export function subscribeOrgTimeZone(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Back to the default (sign-out). */
export function resetOrgTimeZone(): void {
  if (current === DEFAULT_ORG_TZ) return;
  current = DEFAULT_ORG_TZ;
  for (const fn of [...listeners]) fn();
}

// ---------------------------------------------------------------------------------------------------------------------
// Wall-clock parts
// ---------------------------------------------------------------------------------------------------------------------
export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function toMs(ts: Date | number | string): number {
  return ts instanceof Date ? ts.getTime() : typeof ts === 'number' ? ts : Date.parse(ts);
}

/** Calendar date + clock time of an instant in a zone. null for an unreadable instant. */
export function zonedParts(ts: Date | number | string, tz: string = current): ZonedParts | null {
  const ms = toMs(ts);
  if (!Number.isFinite(ms)) return null;
  const out: Record<string, number> = {};
  for (const p of dtf(tz).formatToParts(new Date(ms))) {
    if (p.type !== 'literal' && p.type !== 'timeZoneName' && p.type !== 'dayPeriod') out[p.type] = Number(p.value);
  }
  if (out.hour === 24) out.hour = 0; // some engines print midnight as 24
  return { year: out.year, month: out.month, day: out.day, hour: out.hour, minute: out.minute, second: out.second };
}

const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** 'YYYY-MM-DD' of an instant in the zone, or null. */
export function dayKeyOf(ts: Date | number | string, tz: string = current): string | null {
  const z = zonedParts(ts, tz);
  return z ? `${String(z.year).padStart(4, '0')}-${p2(z.month)}-${p2(z.day)}` : null;
}

/** Today's date in company time ('YYYY-MM-DD'). */
export function orgToday(tz: string = current, now: Date | number = Date.now()): string {
  return dayKeyOf(now, tz) ?? '1970-01-01';
}

/** 'HH:MM' (24 h) of an instant in the zone; '—' when missing / unreadable. */
export function orgTime(ts: string | number | Date | null | undefined, tz: string = current): string {
  if (ts == null || ts === '') return '—';
  const z = zonedParts(ts, tz);
  return z ? `${p2(z.hour)}:${p2(z.minute)}` : '—';
}

/** '9:05 AM' of an instant in the zone. */
export function orgClock12(ts: Date | number | string, tz: string = current): string {
  const z = zonedParts(ts, tz);
  if (!z) return '—';
  const h = z.hour % 12 || 12;
  return `${h}:${p2(z.minute)} ${z.hour >= 12 ? 'PM' : 'AM'}`;
}

/** Hour of day (0-23) of an instant in the zone. */
export function orgHour(ts: Date | number | string = Date.now(), tz: string = current): number {
  return zonedParts(ts, tz)?.hour ?? 0;
}

/** '2026-03-04 · 08:55' */
export function orgDateTime(iso: string | number | Date, tz: string = current): string | null {
  const z = zonedParts(iso, tz);
  return z ? `${String(z.year).padStart(4, '0')}-${p2(z.month)}-${p2(z.day)} · ${p2(z.hour)}:${p2(z.minute)}` : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '4 Mar 2026' for a 'YYYY-MM-DD' day (a plain calendar date: no zone involved). */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[(m || 1) - 1]} ${y}`;
}

/** '4 Mar' of an instant in the zone. */
export function orgShortDate(ts: Date | number | string, tz: string = current): string {
  const z = zonedParts(ts, tz);
  return z ? `${z.day} ${MONTHS[z.month - 1]}` : '';
}

/** '4 Mar 2026, 08:55' of an instant in the zone (reports / exports). */
export function orgStamp(ts: Date | number | string = Date.now(), tz: string = current): string {
  const z = zonedParts(ts, tz);
  return z ? `${z.day} ${MONTHS[z.month - 1]} ${z.year}, ${p2(z.hour)}:${p2(z.minute)}` : '';
}

// ---------------------------------------------------------------------------------------------------------------------
// Calendar days ('YYYY-MM-DD' strings are plain dates)
// ---------------------------------------------------------------------------------------------------------------------
export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday (same as Postgres isodow and the company working-day numbers). */
export function isoWeekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const w = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function firstOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Local wall time <-> instants (DST-safe)
// ---------------------------------------------------------------------------------------------------------------------
/** Offset of the zone from UTC at an instant, in minutes (Lagos +60, Kolkata +330, New York -240 in summer). */
export function zoneOffsetMinutes(ts: Date | number | string, tz: string = current): number {
  const ms = toMs(ts);
  const z = zonedParts(ms, tz);
  if (!z) return 0;
  const asUtc = Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/**
 * The instant at which the wall clock in `tz` reads `day` + `hhmm`. In a spring-forward gap (that time does not exist) it
 * returns the first instant after the gap, like Postgres; in a fall-back overlap it returns the first of the two.
 */
export function zonedTimeToInstant(day: string, hhmm: string, tz: string = current): Date {
  const [y, mo, d] = day.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const wall = Date.UTC(y, (mo || 1) - 1, d || 1, h || 0, mi || 0, 0);
  // Candidates for the offsets in force around that moment; keep those that really read `wall` on the clock.
  const offs = new Set<number>([zoneOffsetMinutes(wall - 86_400_000, tz), zoneOffsetMinutes(wall, tz), zoneOffsetMinutes(wall + 86_400_000, tz)]);
  const hits: number[] = [];
  for (const off of offs) {
    const cand = wall - off * 60_000;
    const z = zonedParts(cand, tz);
    if (z && Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second) === wall) hits.push(cand);
  }
  if (hits.length) return new Date(Math.max(...hits));
  // gap: the offset from before the gap puts it just after the gap
  return new Date(wall - zoneOffsetMinutes(wall - 86_400_000, tz) * 60_000);
}

/** First instant of a calendar day in the zone. */
export function startOfOrgDay(day: string, tz: string = current): Date {
  return zonedTimeToInstant(day, '00:00', tz);
}

/** First instant of the month containing `day`. */
export function startOfOrgMonth(day: string, tz: string = current): Date {
  return startOfOrgDay(firstOfMonth(day), tz);
}

// ---------------------------------------------------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------------------------------------------------
/** 'UTC+1', 'UTC+5:30', 'UTC-4', 'UTC'. */
export function offsetLabel(tz: string = current, ts: Date | number = Date.now()): string {
  const off = zoneOffsetMinutes(ts, tz);
  if (off === 0) return 'UTC';
  const a = Math.abs(off);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `UTC${off < 0 ? '-' : '+'}${h}${m ? `:${p2(m)}` : ''}`;
}

/** 'Africa/Lagos' -> 'Lagos', 'America/Argentina/Buenos_Aires' -> 'Buenos Aires'. */
export function zoneCity(tz: string): string {
  const last = tz.split('/').pop() ?? tz;
  return last.replace(/_/g, ' ');
}

/** 'Africa/Lagos' -> 'Africa · Lagos' (region first, so the list reads well). */
export function zonePretty(tz: string): string {
  const parts = tz.split('/');
  return parts.length > 1 ? `${parts[0].replace(/_/g, ' ')} · ${parts.slice(1).join(' / ').replace(/_/g, ' ')}` : tz;
}

/** 'Africa/Lagos · UTC+1' */
export function zoneLabel(tz: string = current, ts: Date | number = Date.now()): string {
  return `${tz} · ${offsetLabel(tz, ts)}`;
}

/** Does a zone match what the user typed in the picker? (name, city, "new york", "utc+5", "ist" is not matched: names only) */
export function zoneMatches(tz: string, query: string, ts: Date | number = Date.now()): boolean {
  const q = query.trim().toLowerCase().replace(/[\s_]+/g, ' ');
  if (!q) return true;
  const hay = `${tz.replace(/_/g, ' ')} ${offsetLabel(tz, ts)}`.toLowerCase();
  return q.split(' ').every((w) => hay.includes(w));
}
