import { supabase } from './supabase';
import { getAuthUserId, hasLiveSession } from './session';
import { readCache, writeCache } from '../utils/swrCache';
import { friendlyLoadError } from './loadError';
import { normalizeAbsentReason, type AbsentReason } from './attendanceReason';
import { addDays, orgToday } from './orgTime';
import { refreshOrgTimeZone } from './orgTimeSync';

/**
 * Daily attendance log from the database function attendance_records (037):
 * who the signed-in person may see is decided on the server (same rule as RLS in 035).
 * Times and the On time / Late / Excused / Holiday / Absent rule follow the company working-hours policy
 * (supabase/migrations/050: one start time + grace, public holidays, shift patterns) in the company time zone (SQL 063),
 * identical to the Home dashboard counts. Excused = HR/Admin excused a late arrival. Holiday = never late/absent.
 * Absent also covers a clock-in that was never clocked out and a clock-out without a clock-in (SQL 055): see absentReason.
 */
export type AttendanceStatus = 'on_time' | 'late' | 'excused' | 'holiday' | 'absent' | 'pending';

export type AttendanceRecord = {
  userId: string;
  name: string;
  initials: string;
  role: string;
  jobTitle: string | null;
  branchId: string | null;
  branchName: string | null;
  deptId: string | null;
  /** YYYY-MM-DD (calendar day in the company time zone) */
  day: string;
  dayName: string;
  firstIn: string | null;
  lastOut: string | null;
  status: AttendanceStatus;
  earlyOut: boolean;
  isSelf: boolean;
  /** Minutes after start + grace (late / excused days). */
  lateMinutes: number | null;
  /** Public holiday name when status is 'holiday'. */
  holidayName: string | null;
  /** Why an Absent day is Absent when it is not a plain no-show (SQL 055). Older cached copies have no field (treat as null). */
  absentReason?: AbsentReason | null;
  /** The check-in that day was accepted with a weak GPS signal (SQL 090 / 093). HR can see it. */
  weakGps?: boolean;
};

export type AttendanceQuery = {
  from: string;
  to: string;
  personId?: string | null;
  search?: string;
};

// Company-time helpers live in orgTime.ts (SQL 063: the zone is a company setting). Re-exported here for the attendance screens.
export { addDays, formatDay, isValidDay, orgTime, orgToday } from './orgTime';

type Row = Record<string, unknown>;

function mapRow(r: Row): AttendanceRecord {
  return {
    userId: String(r.user_id),
    name: String(r.full_name ?? 'Colleague'),
    initials: String(r.initials ?? '').trim() ||
      String(r.full_name ?? '?')
        .split(/\s+/)
        .map((s) => s[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
    role: String(r.role ?? 'worker'),
    jobTitle: (r.job_title as string | null) ?? null,
    branchId: (r.branch_id as string | null) ?? null,
    branchName: (r.branch_name as string | null) ?? null,
    deptId: (r.dept_id as string | null) ?? null,
    day: String(r.day).slice(0, 10),
    dayName: String(r.day_name ?? ''),
    firstIn: (r.first_in as string | null) ?? null,
    lastOut: (r.last_out as string | null) ?? null,
    status: (r.status as AttendanceStatus) ?? 'absent',
    earlyOut: Boolean(r.early_out),
    isSelf: Boolean(r.is_self),
    lateMinutes: r.late_minutes == null ? null : Number(r.late_minutes),
    holidayName: (r.holiday_name as string | null) ?? null,
    absentReason: normalizeAbsentReason(r.absent_reason),
  };
}

const PAGE = 1000;

/** Days (user + day) whose check-in used a weak GPS signal. A server without SQL 093 simply has none. */
async function fetchWeakDays(from: string, to: string): Promise<Set<string>> {
  try {
    const { data, error } = await supabase.rpc('attendance_weak_days', { p_from: from, p_to: to });
    if (error) return new Set();
    return new Set(((data ?? []) as { user_id: string; day: string }[]).map((r) => `${r.user_id}|${String(r.day).slice(0, 10)}`));
  } catch {
    return new Set();
  }
}
function markWeak(rows: AttendanceRecord[], weak: Set<string>): AttendanceRecord[] {
  if (weak.size === 0) return rows;
  return rows.map((r) => (weak.has(`${r.userId}|${r.day}`) ? { ...r, weakGps: true } : r));
}

export type AttendanceResult = { records: AttendanceRecord[]; error?: string; truncated?: boolean };

export async function fetchAttendanceRecords(q: AttendanceQuery): Promise<AttendanceResult> {
  if (!(await hasLiveSession())) {
    return { records: [], error: 'Sign in with your work account to see attendance.' };
  }
  const fetchPage = (page: number) =>
    supabase
      .rpc('attendance_records', {
        p_from: q.from,
        p_to: q.to,
        p_person: q.personId ?? null,
        p_search: q.search?.trim() ? q.search.trim() : null,
      })
      .range(page * PAGE, page * PAGE + PAGE - 1);
  const humanize = (message: string) =>
    /Could not find the function|schema cache/i.test(message)
      ? 'Attendance needs the latest database update (supabase/migrations/037_attendance_records.sql, then 050_attendance_policy_holidays_shifts.sql, then 055_missed_clockout_absent.sql). Ask an admin to run it.'
      : friendlyLoadError(message);

  // Page 0 answers almost every company. Only when it is full are the other pages requested - all at once, not one after another.
  const [first, weak] = await Promise.all([fetchPage(0), fetchWeakDays(q.from, q.to)]);
  if (first.error) return { records: [], error: humanize(first.error.message) };
  const firstRows = (first.data ?? []) as Row[];
  const all: AttendanceRecord[] = markWeak(firstRows.map(mapRow), weak);
  if (firstRows.length < PAGE) return { records: all };
  const rest = await Promise.all([1, 2, 3, 4, 5].map(fetchPage));
  let lastFull = true;
  for (const res of rest) {
    if (res.error) return { records: all, error: humanize(res.error.message) };
    const rows = (res.data ?? []) as Row[];
    all.push(...markWeak(rows.map(mapRow), weak));
    lastFull = rows.length === PAGE;
    if (!lastFull) return { records: all };
  }
  return { records: all, truncated: true };
}

const cacheKey = (uid: string, q: AttendanceQuery) =>
  `attendance.${uid}.${q.from}.${q.to}.${q.personId ?? ''}.${(q.search ?? '').trim().toLowerCase()}`;

export async function readCachedAttendance(q: AttendanceQuery): Promise<AttendanceRecord[] | null> {
  const uid = await getAuthUserId();
  if (!uid) return null;
  return readCache<AttendanceRecord[]>(cacheKey(uid, q), 24 * 3600 * 1000);
}

export async function cacheAttendance(q: AttendanceQuery, records: AttendanceRecord[]): Promise<void> {
  const uid = await getAuthUserId();
  if (!uid) return;
  await writeCache(cacheKey(uid, q), records.slice(0, 600));
}

/** Days covered by the one prefetched fetch (today included). Today / 7 days / 30 days are all cut from it on the phone. */
export const ATTENDANCE_WINDOW_DAYS = 30;

export type AttendanceWindow = { records: AttendanceRecord[]; truncated: boolean; from: string; to: string; error?: string };

/** One request for the whole 30-day window (all people in scope). Used by the screen and the post-login prefetch. */
export async function loadAttendanceWindow(): Promise<AttendanceWindow> {
  void refreshOrgTimeZone(); // keeps the cached company zone current (one tiny request, never awaited)
  const to = orgToday();
  const from = addDays(to, -(ATTENDANCE_WINDOW_DAYS - 1));
  const res = await fetchAttendanceRecords({ from, to });
  return { records: res.records, truncated: Boolean(res.truncated), from, to, error: res.error };
}

export { filterAttendance } from './attendanceFilter';
export { absentReasonLabel, absentReasonHelp, countDays, latestOwnAbsence, outText } from './attendanceReason';
export type { AbsentReason } from './attendanceReason';
