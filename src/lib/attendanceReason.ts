/**
 * Pure helpers for the "why is this day Absent?" labels (no React Native / Supabase imports so Node can test them:
 * scripts/test-attendance-reason.mjs). The database (SQL 055) decides the status and the reason; the app only words it.
 *
 *   no_clock_out  the person clocked in but never clocked out (the day was closed at shift end + 6 h)  -> Absent
 *   no_clock_in   the person clocked out without having clocked in that day                              -> Absent
 *   null          plain Absent (no clock-in at all), or not Absent
 */
export type AbsentReason = 'no_clock_out' | 'no_clock_in';

export const ABSENT_REASON_LABEL: Record<AbsentReason, string> = {
  no_clock_out: 'No clock-out',
  no_clock_in: 'Clock-out without clock-in',
};

export const ABSENT_REASON_HELP: Record<AbsentReason, string> = {
  no_clock_out: 'Clocked in but never clocked out, so the day counts as Absent.',
  no_clock_in: 'Clocked out without clocking in first, so the day counts as Absent.',
};

/** Accepts whatever the server (or an older cached copy without the field) sent. */
export function normalizeAbsentReason(v: unknown): AbsentReason | null {
  return v === 'no_clock_out' || v === 'no_clock_in' ? v : null;
}

/** The reason label, only for Absent rows that have one. */
export function absentReasonLabel(status: string, reason: AbsentReason | null | undefined): string | null {
  if (status !== 'absent') return null;
  const r = normalizeAbsentReason(reason);
  return r ? ABSENT_REASON_LABEL[r] : null;
}

export function absentReasonHelp(status: string, reason: AbsentReason | null | undefined): string | null {
  if (status !== 'absent') return null;
  const r = normalizeAbsentReason(reason);
  return r ? ABSENT_REASON_HELP[r] : null;
}

/** "Out 17:05" / "Out —" (Absent for a missed clock-out) / "Out not yet" (still in, day open). */
export function outText(
  rec: { status: string; absentReason?: AbsentReason | null; firstIn: string | null; lastOut: string | null },
  fmt: (iso: string | null | undefined) => string,
): string {
  if (rec.lastOut) return fmt(rec.lastOut);
  if (rec.status === 'absent' && normalizeAbsentReason(rec.absentReason) === 'no_clock_out') return 'none';
  return rec.firstIn ? 'not yet' : '—';
}

export type DayCounts = { present: number; late: number; absent: number; noClockOut: number; noClockIn: number };

/** Summary line numbers for a list of records (present = on time + excused + holiday-with-punch is NOT counted here). */
export function countDays(records: { status: string; absentReason?: AbsentReason | null }[]): DayCounts {
  const c: DayCounts = { present: 0, late: 0, absent: 0, noClockOut: 0, noClockIn: 0 };
  for (const r of records) {
    if (r.status === 'on_time' || r.status === 'excused') c.present += 1;
    else if (r.status === 'late') c.late += 1;
    else if (r.status === 'absent') {
      c.absent += 1;
      const reason = normalizeAbsentReason(r.absentReason);
      if (reason === 'no_clock_out') c.noClockOut += 1;
      else if (reason === 'no_clock_in') c.noClockIn += 1;
    }
  }
  return c;
}

/**
 * The most recent Absent-with-a-reason day among the signed-in person's own records within the last `withinDays` days
 * (days are YYYY-MM-DD in company time). Used for the Home banner. null = nothing to tell.
 */
export function latestOwnAbsence<T extends { isSelf: boolean; day: string; status: string; absentReason?: AbsentReason | null }>(
  records: T[],
  today: string,
  withinDays = 3,
): T | null {
  const t = Date.parse(`${today}T12:00:00Z`);
  let best: T | null = null;
  for (const r of records) {
    if (!r.isSelf || r.status !== 'absent' || !normalizeAbsentReason(r.absentReason)) continue;
    const age = Math.round((t - Date.parse(`${r.day}T12:00:00Z`)) / 86_400_000);
    if (age < 0 || age >= withinDays) continue;
    if (!best || r.day > best.day) best = r;
  }
  return best;
}
