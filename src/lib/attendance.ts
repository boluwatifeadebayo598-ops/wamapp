import { friendlyAttendanceError } from './loadError';
export { friendlyAttendanceError } from './loadError';
import { supabase, supabaseConfigured } from './supabase';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { friendlyLoadError } from './loadError';
import { dayStateAt, LOOKBACK_MS } from './attendanceState';
import { dayKeyOf, getOrgTimeZone, startOfOrgDay, orgToday, addDays } from './orgTime';

export type AttendanceEventRow = {
  id: string;
  org_id: string;
  user_id: string;
  branch_id: string | null;
  kind: 'check_in' | 'check_out';
  at: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  /** Minutes late for this check-in, stamped by the server from the worker's shift (SQL 050). */
  late_minutes?: number | null;
};

export type AttendanceDayState = {
  status: 'out' | 'in' | 'done';
  checkInAt: Date | null;
  checkOutAt: Date | null;
  lateMinutes?: number | null;
};

const EVENT_COLS = 'id, org_id, user_id, branch_id, kind, at, lat, lng, accuracy';
let lateColumnMissing = false;

function isMissingColumn(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === '42703' || /column .* does not exist|could not find the .* column/i.test(err.message ?? ''));
}

/** The status could not be loaded (no signal, server error). Callers keep what they already show. */
export class AttendanceFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttendanceFetchError';
  }
}

/**
 * null = not live (use mock). Otherwise the signed-in user's recent events (last ~36 h, NOT "since midnight"), so a worker on
 * an overnight shift still sees "clocked in" after midnight. dayStateFromEvents() turns them into the current state.
 */
export async function fetchTodayAttendanceEvents(): Promise<AttendanceEventRow[] | null> {
  if (!(await hasLiveSession())) return null;
  const uid = await getAuthUserId();
  if (!uid) return null;

  const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
  const run = (cols: string) =>
    supabase.from('attendance_events').select(cols).eq('user_id', uid).gte('at', since).order('at', { ascending: true });
  let res = await run(lateColumnMissing ? EVENT_COLS : `${EVENT_COLS}, late_minutes`);
  if (res.error && !lateColumnMissing && isMissingColumn(res.error)) {
    lateColumnMissing = true;
    res = await run(EVENT_COLS);
  }
  if (res.error) {
    // Do NOT return [] here: that would read as "not checked in" and reset a checked-in person's screen when the network drops.
    console.warn('attendance fetch failed', res.error.message);
    throw new AttendanceFetchError(res.error.message);
  }
  return (res.data ?? []) as unknown as AttendanceEventRow[];
}

export function dayStateFromEvents(events: AttendanceEventRow[], now: Date = new Date()): AttendanceDayState {
  // "the same day" is a day in COMPANY time (SQL 063), not the phone's
  const tz = getOrgTimeZone();
  return dayStateAt(events, now, (d) => dayKeyOf(d, tz) ?? '');
}

export type AttendanceCoords = {
  lat?: number;
  lng?: number;
  accuracy?: number | null;
};

export type AttendanceWriteResult = {
  ok: boolean;
  usedLive: boolean;
  error?: string;
  at?: Date;
  /** Server-computed minutes late for this check-in (shift start + grace). null / undefined = on time or unknown. */
  lateMinutes?: number | null;
  /** Clock-out only (SQL 055): the person had NOT clocked in, so the day is marked Absent instead of present. */
  noClockIn?: boolean;
  /** Clear sentence for the worker when noClockIn is true (from the server). */
  message?: string | null;
};

async function insertEvent(
  kind: 'check_in' | 'check_out',
  coords?: AttendanceCoords,
): Promise<AttendanceWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, at: new Date() };
  }

  const profile = await getMyProfile();
  const uid = await getAuthUserId();
  if (!uid || !profile?.org_id) {
    return {
      ok: false,
      usedLive: true,
      error: 'Profile missing org. Ask an admin to set your org_id.',
    };
  }

  const at = new Date();
  const row = {
    org_id: profile.org_id,
    user_id: uid,
    branch_id: profile.branch_id,
    kind,
    at: at.toISOString(),
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    accuracy: coords?.accuracy ?? null,
  };
  // The database trigger replaces `at` with server time and stamps late_minutes from the worker's shift; read both back.
  const insert = (cols: string) => supabase.from('attendance_events').insert(row).select(cols).single();
  let res = await insert(lateColumnMissing ? 'at' : 'at, late_minutes');
  if (res.error && !lateColumnMissing && isMissingColumn(res.error)) {
    lateColumnMissing = true;
    res = await insert('at');
  }
  if (res.error) {
    return { ok: false, usedLive: true, error: friendlyAttendanceError(res.error.message, kind === 'check_in' ? 'check in' : 'check out') };
  }
  const saved = res.data as unknown as { at?: string; late_minutes?: number | null } | null;
  const savedAt = saved?.at ? new Date(saved.at) : at;
  return {
    ok: true,
    usedLive: true,
    at: Number.isNaN(savedAt.getTime()) ? at : savedAt,
    lateMinutes: kind === 'check_in' && saved?.late_minutes && saved.late_minutes > 0 ? saved.late_minutes : null,
  };
}

export function recordCheckIn(coords?: AttendanceCoords): Promise<AttendanceWriteResult> {
  return insertEvent('check_in', coords);
}

let clockOutRpcMissing = false;

function isMissingFunction(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function|schema cache/i.test(err.message ?? ''));
}

/**
 * Clock-out goes through the clock_out() database function (SQL 055): same server time + geofence rules as a direct insert,
 * and a clock-out WITHOUT a clock-in comes back as { noClockIn: true, message } instead of silently looking like a normal day.
 * On a database without 055 the old direct insert is used.
 */
export async function recordCheckOut(coords?: AttendanceCoords): Promise<AttendanceWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession()) || clockOutRpcMissing) return insertEvent('check_out', coords);
  const { data, error } = await supabase.rpc('clock_out', {
    p_lat: coords?.lat ?? null,
    p_lng: coords?.lng ?? null,
    p_accuracy: coords?.accuracy ?? null,
  });
  if (error) {
    if (isMissingFunction(error)) {
      clockOutRpcMissing = true;
      return insertEvent('check_out', coords);
    }
    return { ok: false, usedLive: true, error: friendlyAttendanceError(error.message, 'check out') };
  }
  const r = (data ?? {}) as { at?: string; no_clock_in?: boolean; message?: string | null };
  const at = r.at ? new Date(r.at) : new Date();
  return {
    ok: true,
    usedLive: true,
    at: Number.isNaN(at.getTime()) ? new Date() : at,
    noClockIn: r.no_clock_in === true,
    message: r.message ?? null,
  };
}

let lastSweepAt = 0;
let sweepMissing = false;
/**
 * Fire-and-forget: asks the database to close days that ended without a clock-out (SQL 055: late-ticket clean-up + a notification).
 * The server rate-limits it per company; here it is also limited to once per 10 minutes, and errors are ignored on purpose.
 */
export function sweepMissedClockouts(): void {
  if (sweepMissing || !supabaseConfigured || Date.now() - lastSweepAt < 10 * 60_000) return;
  lastSweepAt = Date.now();
  void (async () => {
    try {
      const { error } = await supabase.rpc('sweep_missed_clockouts');
      if (isMissingFunction(error)) sweepMissing = true;
    } catch {
      /* best effort */
    }
  })();
}


/** Live attendance rows for a profile UUID (CEO/manager worker history). Empty OK. */
export async function fetchAttendanceHistoryForUser(
  userId: string,
  opts?: { days?: number },
): Promise<{ events: AttendanceEventRow[]; live: boolean; error?: string }> {
  const id = String(userId || '').trim();
  if (!id) return { events: [], live: false };
  if (!(await hasLiveSession())) return { events: [], live: false };

  const days = Math.max(1, Math.min(opts?.days ?? 90, 366));
  const since = startOfOrgDay(addDays(orgToday(), -(days - 1))); // company-time midnight, `days` days back

  const { data, error } = await supabase
    .from('attendance_events')
    .select('id, org_id, user_id, branch_id, kind, at, lat, lng, accuracy')
    .eq('user_id', id)
    .gte('at', since.toISOString())
    .order('at', { ascending: true });

  if (error) {
    console.warn('attendance history fetch failed', error.message);
    return { events: [], live: true, error: friendlyLoadError(error.message) };
  }
  return { events: (data ?? []) as AttendanceEventRow[], live: true };
}

export type AttendanceDaySummary = {
  dateKey: string;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  status: 'none' | 'in' | 'done' | 'incomplete';
};

function localDateKey(d: Date): string {
  return dayKeyOf(d) ?? '';
}

export function summarizeAttendanceByDay(events: AttendanceEventRow[]): AttendanceDaySummary[] {
  const map = new Map<string, AttendanceEventRow[]>();
  for (const e of events) {
    const key = localDateKey(new Date(e.at));
    const list = map.get(key) ?? [];
    list.push(e);
    map.set(key, list);
  }
  return [...map.keys()].sort().map((dateKey) => {
    const dayEvents = map.get(dateKey) ?? [];
    let checkInAt: Date | null = null;
    let checkOutAt: Date | null = null;
    for (const e of dayEvents) {
      if (e.kind === 'check_in') {
        checkInAt = new Date(e.at);
        checkOutAt = null;
      } else if (e.kind === 'check_out') {
        checkOutAt = new Date(e.at);
      }
    }
    let status: AttendanceDaySummary['status'] = 'none';
    if (checkInAt && checkOutAt) status = 'done';
    else if (checkInAt && !checkOutAt) status = 'in';
    else if (!checkInAt && checkOutAt) status = 'incomplete';
    return { dateKey, checkInAt, checkOutAt, status };
  });
}
