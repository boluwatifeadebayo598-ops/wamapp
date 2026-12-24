import { supabase, supabaseConfigured } from './supabase';
import { hasLiveSession } from './session';
import { friendlyLoadError } from './loadError';

/** One row per branch (SQL 050 `branch_comparison`). Scope is decided by the server: the CEO sees all branches. */
export type BranchCompareRow = {
  branchId: string;
  branchName: string;
  headcount: number;
  attendancePct: number;
  lateRatePct: number;
  openTickets: number;
};

export async function loadBranchComparison(
  days = 30,
): Promise<{ rows: BranchCompareRow[]; live: boolean; error?: string }> {
  if (!supabaseConfigured || !(await hasLiveSession())) return { rows: [], live: false };
  const { data, error } = await supabase.rpc('branch_comparison', { p_days: days });
  if (error) {
    const missing = /branch_comparison/i.test(error.message) && /(schema cache|does not exist|Could not find)/i.test(error.message);
    return {
      rows: [],
      live: true,
      error: missing
        ? 'Branch comparison needs supabase/migrations/050_attendance_policy_holidays_shifts.sql.'
        : friendlyLoadError(error.message),
    };
  }
  const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    branchId: String(r.branch_id),
    branchName: String(r.branch_name ?? 'Branch'),
    headcount: Number(r.headcount ?? 0),
    attendancePct: Number(r.attendance_pct ?? 0),
    lateRatePct: Number(r.late_rate_pct ?? 0),
    openTickets: Number(r.open_tickets ?? 0),
  }));
  return { rows, live: true };
}
