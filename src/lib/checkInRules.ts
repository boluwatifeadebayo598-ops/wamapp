import { supabase, supabaseConfigured } from './supabase';
import { getAuthUserId, hasLiveSession } from './session';
import { addDays, isoWeekday, orgToday, zonedTimeToInstant } from './orgTime';

/** Early check-in choices (minutes before the work start). null = Anytime. Default 60 (SQL 073 column org_settings.early_checkin_minutes). */
export const EARLY_CHECKIN_OPTIONS: { value: number | null; label: string }[] = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
  { value: null, label: 'Anytime' },
];
export const DEFAULT_EARLY_CHECKIN_MIN = 60;

export type CheckInRules = {
  workDays: number[];
  workStart: string;
  earlyMinutes: number | null;
  /** true = company fixed hours apply to this person (no own shift, not CEO): the early window is checked in the app. */
  fixed: boolean;
};

/** Next working day AFTER `today` ('YYYY-MM-DD'), using the company's ISO weekdays (1 = Mon … 7 = Sun). */
export function nextWorkDay(today: string, workDays: number[]): string {
  const days = workDays.length ? workDays : [1, 2, 3, 4, 5];
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    if (days.includes(isoWeekday(d))) return d;
  }
  return addDays(today, 1);
}

const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 'Mon, 12 Oct' for a 'YYYY-MM-DD' day. */
export function prettyDay(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${WD[isoWeekday(day)]}, ${d} ${MO[(m || 1) - 1]}`;
}

/**
 * When today's check-in opens (work start minus the early window), or null when there is no limit
 * (Anytime, own shift — the server checks shift windows — or a non-working day, where existing rules apply).
 */
export function earlyOpensAt(
  g: { start: string; earlyMin: number | null; fixed: boolean },
  tz: string,
  workDays: number[],
): Date | null {
  if (!g.fixed || g.earlyMin == null) return null;
  const today = orgToday(tz);
  if (!workDays.includes(isoWeekday(today))) return null;
  const start = zonedTimeToInstant(today, g.start, tz);
  return new Date(start.getTime() - g.earlyMin * 60_000);
}

export async function loadCheckInRules(): Promise<CheckInRules | null> {
  if (!supabaseConfigured || !(await hasLiveSession())) return null;
  const uid = await getAuthUserId();
  if (!uid) return null;
  const prof = await supabase.from('profiles').select('org_id, role, shift_id').eq('id', uid).maybeSingle();
  const p = prof.data as { org_id?: string | null; role?: string | null; shift_id?: string | null } | null;
  if (!p?.org_id) return null;
  let res = await supabase
    .from('org_settings')
    .select('work_start, work_days, schedule_type, early_checkin_minutes')
    .eq('org_id', p.org_id)
    .maybeSingle();
  let earlyKnown = true;
  if (res.error) {
    // SQL 073 not run yet: no early window column — fall back to the old columns and do not gate in the app.
    earlyKnown = false;
    res = await supabase.from('org_settings').select('work_start, work_days').eq('org_id', p.org_id).maybeSingle();
  }
  const row = (res.data ?? {}) as {
    work_start?: string | null;
    work_days?: number[] | null;
    schedule_type?: string | null;
    early_checkin_minutes?: number | null;
  };
  const workDays = (row.work_days ?? [1, 2, 3, 4, 5]).slice().sort();
  return {
    workDays,
    workStart: (row.work_start ?? '09:00').slice(0, 5),
    earlyMinutes: earlyKnown ? (row.early_checkin_minutes ?? null) : null,
    fixed: earlyKnown && row.schedule_type !== 'shifts' && !p.shift_id && p.role !== 'ceo',
  };
}
