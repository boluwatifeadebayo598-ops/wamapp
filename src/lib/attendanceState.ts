/**
 * Pure clock-in state logic (no React Native / Supabase imports so Node can test it: scripts/test-attendance-state.mjs).
 *
 * The server (SQL 050) decides what is "on time" / "late" from the worker's SHIFT: attendance_apply_policy stamps
 * attendance_events.late_minutes on the first check-in of the shift day (start + grace). The app only has to know
 * "am I clocked in right now?", and that must survive midnight for overnight shifts, so it looks at the last ~36 hours
 * instead of "since local midnight".
 */
export type EventKind = 'check_in' | 'check_out';
export type StateEvent = { kind: EventKind; at: string; late_minutes?: number | null };

export type DayState = {
  status: 'out' | 'in' | 'done';
  checkInAt: Date | null;
  checkOutAt: Date | null;
  /** Minutes late for the CURRENT / last session's check-in (server-computed from the shift). null = unknown / on time. */
  lateMinutes: number | null;
};

/** A check-in with no check-out older than this is treated as a forgotten clock-out (not "still in"). */
export const MAX_OPEN_SESSION_MS = 20 * 3600 * 1000;
/** How far back the app looks for the current session (covers a 12 h overnight shift plus slack). */
export const LOOKBACK_MS = 36 * 3600 * 1000;
/** A cross-midnight session counts as "done" for this long after its check-out (then the next shift can start). */
export const DONE_WINDOW_AFTER_OVERNIGHT_MS = 12 * 3600 * 1000;

/** Calendar-day key of an instant. The app passes the COMPANY's zone (orgTime.dayKeyOf); the default is the phone's own day. */
export type DayKeyFn = (d: Date) => string;
const phoneDayKey: DayKeyFn = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function dayStateAt(events: StateEvent[], now: Date = new Date(), dayKey: DayKeyFn = phoneDayKey): DayState {
  const sameLocalDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);
  const sorted = [...events].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());
  let checkInAt: Date | null = null;
  let checkOutAt: Date | null = null;
  let late: number | null = null;
  for (const e of sorted) {
    if (e.kind === 'check_in') {
      checkInAt = new Date(e.at);
      checkOutAt = null;
      late = e.late_minutes != null && e.late_minutes > 0 ? e.late_minutes : null;
    } else if (e.kind === 'check_out' && checkInAt) {
      checkOutAt = new Date(e.at);
    }
  }
  if (checkInAt && !checkOutAt) {
    if (now.getTime() - checkInAt.getTime() <= MAX_OPEN_SESSION_MS) {
      return { status: 'in', checkInAt, checkOutAt: null, lateMinutes: late };
    }
    return { status: 'out', checkInAt: null, checkOutAt: null, lateMinutes: null };
  }
  if (checkInAt && checkOutAt) {
    const overnight = !sameLocalDay(checkInAt, checkOutAt);
    const stillDone = overnight
      ? sameLocalDay(checkOutAt, now) && now.getTime() - checkOutAt.getTime() < DONE_WINDOW_AFTER_OVERNIGHT_MS
      : sameLocalDay(checkInAt, now);
    if (stillDone) return { status: 'done', checkInAt, checkOutAt, lateMinutes: late };
  }
  return { status: 'out', checkInAt: null, checkOutAt: null, lateMinutes: null };
}

export function lateLabel(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min late`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m late` : `${h}h late`;
}
