/**
 * Company attendance policy (SQL 050): ONE working-hours start + grace for every branch,
 * public holidays (never Late/Absent) and named shift patterns assignable to people.
 * CEO and HR/Admin edit all of this (SQL 052); a Branch Manager / HOD only reads it.
 */
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import { friendlyLoadError } from './loadError';

export type Result = { ok: boolean; error?: string };

export type OrgPolicy = {
  workStart: string; // 'HH:MM'
  workEnd: string;
  graceMinutes: number;
  /** 1 = Mon … 7 = Sun */
  workDays: number[];
  /** 'fixed' = everyone on the same hours, 'shifts' = named shifts (SQL 052; older databases are always 'fixed'). */
  scheduleType: 'fixed' | 'shifts';
  /** How early staff may check in before the start time, in minutes. null = Anytime. undefined = unknown / leave as is (SQL 075). */
  earlyCheckinMinutes?: number | null;
};

export type PublicHoliday = { id: string; day: string; name: string };
export type Shift = { id: string; name: string; start: string; end: string; graceMinutes: number | null };

export const DEFAULT_POLICY: OrgPolicy = { workStart: '09:00', workEnd: '17:00', graceMinutes: 10, workDays: [1, 2, 3, 4, 5], scheduleType: 'fixed' };

const MISSING_050 =
  'Working hours, holidays and shifts need supabase/migrations/050_attendance_policy_holidays_shifts.sql. Ask the CEO to run it in the Supabase SQL Editor.';

function humanize(msg: string): string {
  if (/(org_settings|public_holidays|shifts|shift_id)/i.test(msg) && /(schema cache|does not exist|Could not find)/i.test(msg)) {
    return MISSING_050;
  }
  if (/row-level security|permission denied/i.test(msg)) return 'Only the CEO or HR/Admin can change company working hours, holidays and shifts. (If you are HR/Admin, ask the CEO to run supabase/migrations/052_chat_speed_media_shifts_manage.sql.)';
  if (/Only the CEO or HR/i.test(msg)) return 'Only the CEO or HR/Admin can change company working hours, holidays and shifts.';
  if (/duplicate key|unique/i.test(msg)) return 'That already exists.';
  return friendlyLoadError(msg);
}

export function isValidTime(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim());
}

export function isValidDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

const hhmm = (t: unknown) => String(t ?? '').slice(0, 5);

async function orgId(): Promise<string | null> {
  if (!supabaseConfigured || !(await hasLiveSession())) return null;
  return (await getMyProfile())?.org_id ?? null;
}

export async function loadPolicy(): Promise<{ policy: OrgPolicy; live: boolean; error?: string }> {
  const org = await orgId();
  if (!org) return { policy: DEFAULT_POLICY, live: false };
  let res = await supabase
    .from('org_settings')
    .select('work_start, work_end, grace_minutes, work_days, schedule_type')
    .eq('org_id', org)
    .maybeSingle();
  if (res.error && /schedule_type/i.test(res.error.message)) {
    // SQL 052 not run yet: older database has no schedule_type column.
    res = (await supabase
      .from('org_settings')
      .select('work_start, work_end, grace_minutes, work_days')
      .eq('org_id', org)
      .maybeSingle()) as typeof res;
  }
  const { data, error } = res;
  if (error) return { policy: DEFAULT_POLICY, live: true, error: humanize(error.message) };
  if (!data) return { policy: DEFAULT_POLICY, live: true };
  const row = data as Record<string, unknown>;
  // Early check-in window (SQL 075) read separately so an older database without the column still loads.
  let earlyCheckinMinutes: number | null | undefined;
  const early = await supabase.from('org_settings').select('early_checkin_minutes').eq('org_id', org).maybeSingle();
  if (!early.error) {
    const v = (early.data as { early_checkin_minutes?: number | null } | null)?.early_checkin_minutes;
    earlyCheckinMinutes = v == null ? null : Number(v);
  }
  return {
    live: true,
    policy: {
      workStart: hhmm(row.work_start) || DEFAULT_POLICY.workStart,
      workEnd: hhmm(row.work_end) || DEFAULT_POLICY.workEnd,
      graceMinutes: Number(row.grace_minutes ?? DEFAULT_POLICY.graceMinutes),
      workDays: ((row.work_days as number[] | null) ?? DEFAULT_POLICY.workDays).slice().sort(),
      scheduleType: row.schedule_type === 'shifts' ? 'shifts' : 'fixed',
      earlyCheckinMinutes,
    },
  };
}

export async function savePolicy(p: OrgPolicy): Promise<Result> {
  if (!isValidTime(p.workStart) || !isValidTime(p.workEnd)) return { ok: false, error: 'Use times like 09:00.' };
  if (p.workStart === p.workEnd) return { ok: false, error: 'Start and end time must differ.' };
  if (!Number.isInteger(p.graceMinutes) || p.graceMinutes < 0 || p.graceMinutes > 240) {
    return { ok: false, error: 'Grace must be 0 to 240 minutes.' };
  }
  if (!p.workDays.length) return { ok: false, error: 'Pick at least one working day.' };
  const org = await orgId();
  if (!org) return { ok: false, error: 'Sign in to change company hours.' };
  const rpc = await supabase.rpc('save_company_schedule', {
    p_schedule_type: p.scheduleType,
    p_work_start: p.workStart,
    p_work_end: p.workEnd,
    p_grace_minutes: p.graceMinutes,
    p_work_days: p.workDays,
    p_shifts: null,
  });
  if (!rpc.error) return saveEarly(org, p);
  if (!/(save_company_schedule|schema cache|could not find the function)/i.test(rpc.error.message)) {
    return { ok: false, error: humanize(rpc.error.message) };
  }
  // SQL 052 not run: write the table directly (CEO only under 050).
  const { error } = await supabase.from('org_settings').upsert(
    {
      org_id: org,
      work_start: p.workStart,
      work_end: p.workEnd,
      grace_minutes: p.graceMinutes,
      work_days: p.workDays,
    },
    { onConflict: 'org_id' },
  );
  return error ? { ok: false, error: humanize(error.message) } : saveEarly(org, p);
}

async function saveEarly(org: string, p: OrgPolicy): Promise<Result> {
  if (p.earlyCheckinMinutes === undefined) return { ok: true };
  const { error } = await supabase.from('org_settings').update({ early_checkin_minutes: p.earlyCheckinMinutes }).eq('org_id', org);
  if (!error) return { ok: true };
  if (/early_checkin_minutes/i.test(error.message)) {
    return { ok: false, error: 'Hours saved. The early check-in option needs supabase/migrations/075_attendance_one_per_day_early_window.sql run in the Supabase SQL Editor.' };
  }
  return { ok: false, error: humanize(error.message) };
}

export async function listHolidays(): Promise<{ rows: PublicHoliday[]; error?: string }> {
  const org = await orgId();
  if (!org) return { rows: [] };
  const { data, error } = await supabase
    .from('public_holidays')
    .select('id, day, name')
    .eq('org_id', org)
    .order('day', { ascending: true });
  if (error) return { rows: [], error: humanize(error.message) };
  return { rows: (data ?? []).map((r) => ({ id: r.id as string, day: String(r.day).slice(0, 10), name: r.name as string })) };
}

export async function addHoliday(day: string, name: string): Promise<Result> {
  if (!isValidDate(day.trim())) return { ok: false, error: 'Use a date like 2026-12-25.' };
  if (!name.trim()) return { ok: false, error: 'Enter the holiday name.' };
  const org = await orgId();
  if (!org) return { ok: false, error: 'Sign in to add holidays.' };
  const { error } = await supabase.from('public_holidays').insert({ org_id: org, day: day.trim(), name: name.trim() });
  return error ? { ok: false, error: /duplicate|unique/i.test(error.message) ? 'That date is already a holiday.' : humanize(error.message) } : { ok: true };
}

export async function deleteHoliday(id: string): Promise<Result> {
  const { error } = await supabase.from('public_holidays').delete().eq('id', id);
  return error ? { ok: false, error: humanize(error.message) } : { ok: true };
}

export async function listShifts(): Promise<{ rows: Shift[]; error?: string }> {
  const org = await orgId();
  if (!org) return { rows: [] };
  const { data, error } = await supabase
    .from('shifts')
    .select('id, name, start_time, end_time, grace_minutes')
    .eq('org_id', org)
    .order('name', { ascending: true });
  if (error) return { rows: [], error: humanize(error.message) };
  return {
    rows: (data ?? []).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      start: hhmm(r.start_time),
      end: hhmm(r.end_time),
      graceMinutes: r.grace_minutes == null ? null : Number(r.grace_minutes),
    })),
  };
}

export async function saveShift(s: { id?: string; name: string; start: string; end: string; graceMinutes: number | null }): Promise<Result> {
  if (!s.name.trim()) return { ok: false, error: 'Name the shift.' };
  if (!isValidTime(s.start) || !isValidTime(s.end)) return { ok: false, error: 'Use times like 09:00.' };
  if (s.start === s.end) return { ok: false, error: 'Start and end time must differ.' };
  if (s.graceMinutes != null && (!Number.isInteger(s.graceMinutes) || s.graceMinutes < 0 || s.graceMinutes > 240)) {
    return { ok: false, error: 'Grace must be 0 to 240 minutes.' };
  }
  const org = await orgId();
  if (!org) return { ok: false, error: 'Sign in to manage shifts.' };
  const row = { name: s.name.trim(), start_time: s.start, end_time: s.end, grace_minutes: s.graceMinutes };
  const { error } = s.id
    ? await supabase.from('shifts').update(row).eq('id', s.id)
    : await supabase.from('shifts').insert({ ...row, org_id: org });
  return error ? { ok: false, error: /duplicate|unique/i.test(error.message) ? 'A shift with that name already exists.' : humanize(error.message) } : { ok: true };
}

export async function deleteShift(id: string): Promise<Result> {
  const { error } = await supabase.from('shifts').delete().eq('id', id);
  return error ? { ok: false, error: humanize(error.message) } : { ok: true };
}

/** CEO anywhere, HR/Admin inside their scope (enforced by the database). null clears back to company hours. */
export async function assignShift(personId: string, shiftId: string | null): Promise<Result> {
  // SQL 068 `assign_person_shift`: every role that may assign (CEO, HR, Branch Manager, managers, HOD), notifies the worker
  const rpc = await supabase.rpc('assign_person_shift', { p_user: personId, p_shift: shiftId });
  if (!rpc.error) return { ok: true };
  if (!/assign_person_shift/i.test(rpc.error.message) || !/(schema cache|does not exist|Could not find)/i.test(rpc.error.message)) {
    return { ok: false, error: humanize(rpc.error.message) };
  }
  // 068 not applied yet: the old direct update (CEO / HR only)
  const { error } = await supabase.from('profiles').update({ shift_id: shiftId }).eq('id', personId);
  return error ? { ok: false, error: humanize(error.message) } : { ok: true };
}

export async function getPersonShiftId(personId: string): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('shift_id').eq('id', personId).maybeSingle();
  if (error) return null;
  return (data?.shift_id as string | null) ?? null;
}

/** People per shift (CEO / HR-Admin; SQL 052). Keyed by shift id. Empty when 052 is not run. */
export async function shiftPeopleCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('shift_assignment_counts');
  if (error || !Array.isArray(data)) return {};
  const out: Record<string, number> = {};
  for (const r of data as { shift_id: string; people: number }[]) out[r.shift_id] = Number(r.people) || 0;
  return out;
}

export type ShiftPerson = { id: string; name: string; initials: string; role: string; shiftId: string | null };

/** Active people the caller can see (HR/Admin: their branch; CEO: everyone) with the shift they are on. */
export async function listPeopleForShifts(): Promise<{ rows: ShiftPerson[]; error?: string }> {
  const org = await orgId();
  if (!org) return { rows: [] };
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, initials, role, shift_id, active')
    .eq('org_id', org)
    .order('full_name', { ascending: true })
    .limit(500);
  if (error) return { rows: [], error: humanize(error.message) };
  return {
    rows: (data ?? [])
      .filter((r) => (r as { active?: boolean | null }).active !== false)
      .map((r) => ({
        id: r.id as string,
        name: ((r.full_name as string | null) ?? '').trim() || 'Unnamed',
        initials: ((r.initials as string | null) ?? '').trim() || '?',
        role: String(r.role ?? ''),
        shiftId: (r.shift_id as string | null) ?? null,
      })),
  };
}
