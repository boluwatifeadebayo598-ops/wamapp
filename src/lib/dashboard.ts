import type { AttendanceStats, StandingBadge } from '../data/mock';
import {
  attendanceForBranches,
  bmComplaints,
  bmRequests,
  bmTickets,
  bmWorkers,
  hodComplaints,
  hodRequests,
  hodTickets,
  hodWorkers,
  hrActivations,
  hrRemotePending,
  hrRequests,
  hrTickets,
  nationalMgrBranchIds,
  nationalMgrComplaints,
  nationalMgrRequests,
  nationalMgrTickets,
  nationalMgrWorkers,
  orgAttendance,
  personalAttendance,
  regionalMgrBranchIds,
  regionalMgrComplaints,
  regionalMgrRequests,
  regionalMgrTickets,
  regionalMgrWorkers,
  standingLabel,
  stateMgrBranchIds,
  stateMgrComplaints,
  stateMgrRequests,
  stateMgrTickets,
  stateMgrWorkers,
  worker,
  workerRequests,
  workerTickets,
  workerUnreadNotices,
} from '../data/mock';
import { resolveHodDeptId } from './orgCatalog';
import { resolveScopeBranchIds, type TeamManagerRole } from './people';
import { getAuthUserId, getMyProfile, hasLiveSession, type Profile } from './session';
import { supabase } from './supabase';
import { addDays, dayKeyOf, firstOfMonth, isoWeekday, orgToday, startOfOrgDay, zonedParts } from './orgTime';

export type DashboardRole =
  | 'worker'
  | 'hr'
  | 'ceo'
  | 'hod'
  | 'branch'
  | 'state'
  | 'regional'
  | 'national';

export type HomeAttendance = AttendanceStats & {
  label?: string;
  hint?: string;
};

export type HomeDashboard = {
  live: boolean;
  attendance: HomeAttendance;
  pendingRequests: number;
  openTickets: number;
  openComplaints: number;
  unreadNotices: number;
  presentRoster: number;
  awayLate: number;
  standingText: string;
  activationsPending: number;
  remotesPending: number;
  branchIds: string[];
};

const LATE_HOUR = 9;

function emptyLiveDashboard(role: DashboardRole): HomeDashboard {
  const mock = mockDashboard(role);
  return {
    ...mock,
    live: true,
    attendance: emptyAtt(mock.attendance.label, 'No team data yet — invite people or finish setup'),
    pendingRequests: 0,
    openTickets: 0,
    openComplaints: 0,
    unreadNotices: 0,
    presentRoster: 0,
    awayLate: 0,
    standingText: '',
    activationsPending: 0,
    remotesPending: 0,
    branchIds: [],
  };
}

function emptyAtt(label?: string, hint?: string): HomeAttendance {
  return { pct: 0, present: 0, late: 0, absent: 0, expected: 0, label, hint };
}

function pctOf(present: number, late: number, expected: number): number {
  if (expected <= 0) return 0;
  return Math.round(((present + late) / expected) * 100);
}

// Client-side fallback only (the database function home_dashboard_stats is the truth): day / month boundaries are in the
// COMPANY time zone (SQL 063), not the phone's.
function startOfLocalDay(): Date {
  return startOfOrgDay(orgToday());
}

function startOfLocalMonth(): Date {
  return startOfOrgDay(firstOfMonth(orgToday()));
}

function weekdaysSoFarThisMonth(): number {
  const today = orgToday();
  let n = 0;
  for (let cur = firstOfMonth(today); cur <= today; cur = addDays(cur, 1)) {
    if (isoWeekday(cur) <= 5) n += 1;
  }
  return n;
}

/**
 * Late or not. When the database stamped the check-in (attendance_events.late_minutes, SQL 050: worker's own shift start
 * + grace, holidays, non-working days) THAT is the truth. Only on a database without 050 (column absent) do we fall back
 * to the old fixed 09:00 rule; this client fallback is used only when the home_dashboard_stats RPC is unavailable.
 */
function isLateAt(iso: string, lateMinutes?: number | null): boolean {
  if (lateMinutes !== undefined && lateMinutes !== null) return lateMinutes > 0;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const z = zonedParts(d);
  if (!z) return false;
  return z.hour > LATE_HOUR || (z.hour === LATE_HOUR && z.minute > 0);
}

function isMissingColumn(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === '42703' || /column .* does not exist|could not find the .* column/i.test(err.message ?? ''));
}

function mockDashboard(role: DashboardRole): HomeDashboard {
  switch (role) {
    case 'worker': {
      const att = personalAttendance(worker.workerId);
      const pending = workerRequests().filter((r) => r.status === 'pending').length;
      const openTickets = workerTickets().filter(
        (t) => t.status === 'open' || t.status === 'contested',
      ).length;
      return {
        live: false,
        attendance: att,
        pendingRequests: pending,
        openTickets,
        openComplaints: 0,
        unreadNotices: workerUnreadNotices(),
        presentRoster: 0,
        awayLate: 0,
        standingText: standingLabel(worker.standing),
        activationsPending: 0,
        remotesPending: 0,
        branchIds: [worker.branchId],
      };
    }
    case 'hr': {
      const att = attendanceForBranches(['ikeja']);
      return {
        live: false,
        attendance: { ...att, label: 'Branch attendance · Today', hint: 'expected today' },
        pendingRequests: hrRequests().filter((r) => r.status === 'pending').length,
        openTickets: hrTickets().filter((t) => t.status === 'open' || t.status === 'contested')
          .length,
        openComplaints: 0,
        unreadNotices: 0,
        presentRoster: att.present + att.late,
        awayLate: att.late + att.absent,
        standingText: '',
        activationsPending: hrActivations().filter((x) => x.status === 'pending').length,
        remotesPending: hrRemotePending().length,
        branchIds: ['ikeja'],
      };
    }
    case 'ceo': {
      const att = orgAttendance;
      return {
        live: false,
        attendance: { ...att, label: 'Org attendance · Today', hint: 'expected today' },
        pendingRequests: 7,
        openTickets: 4,
        openComplaints: 0,
        unreadNotices: 0,
        presentRoster: att.present + att.late,
        awayLate: att.late,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ['ikeja', 'lekki', 'ibadan'],
      };
    }
    case 'hod': {
      const att = attendanceForBranches(['ikeja']);
      const ops = hodWorkers();
      const present = ops.filter((w) => w.status === 'checked_in').length;
      const awayLate = ops.filter((w) => w.status === 'away' || w.status === 'late').length;
      const pending = hodRequests().filter((r) => r.status === 'pending').length;
      const openTickets =
        hodTickets().filter((t) => t.status === 'open' || t.status === 'contested').length +
        hodComplaints().filter((c) => c.status === 'open' && c.directedTo === 'hod').length;
      return {
        live: false,
        attendance: { ...att, label: 'Dept attendance · Today', hint: 'expected today' },
        pendingRequests: pending,
        openTickets,
        openComplaints: hodComplaints().filter((c) => c.status === 'open').length,
        unreadNotices: 0,
        presentRoster: Math.max(present, 1),
        awayLate,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ['ikeja'],
      };
    }
    case 'branch': {
      const att = attendanceForBranches(['ikeja']);
      const ops = bmWorkers();
      const present = ops.filter((w) => w.status === 'checked_in').length;
      const awayLate = ops.filter((w) => w.status === 'away' || w.status === 'late').length;
      const pending = bmRequests().filter((r) => r.status === 'pending').length;
      const openTickets =
        bmTickets().filter((t) => t.status === 'open' || t.status === 'contested').length +
        bmComplaints().filter((c) => c.status === 'open' && c.directedTo === 'bm').length;
      return {
        live: false,
        attendance: { ...att, label: 'Branch attendance · Today', hint: 'expected today' },
        pendingRequests: pending,
        openTickets,
        openComplaints: bmComplaints().filter((c) => c.status === 'open').length,
        unreadNotices: 0,
        presentRoster: Math.max(present, 1),
        awayLate,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ['ikeja'],
      };
    }
    case 'state': {
      const ids = [...stateMgrBranchIds];
      const att = attendanceForBranches(ids);
      const ops = stateMgrWorkers();
      const present = ops.filter((w) => w.status === 'checked_in').length;
      const awayLate = ops.filter((w) => w.status === 'away' || w.status === 'late').length;
      const pending = stateMgrRequests().filter((r) => r.status === 'pending').length;
      const openTickets =
        stateMgrTickets().filter((t) => t.status === 'open' || t.status === 'contested').length +
        stateMgrComplaints().filter((c) => c.status === 'open').length;
      return {
        live: false,
        attendance: { ...att, label: 'State attendance · Today', hint: 'expected today' },
        pendingRequests: pending,
        openTickets,
        openComplaints: stateMgrComplaints().filter((c) => c.status === 'open').length,
        unreadNotices: 0,
        presentRoster: Math.max(present, 1),
        awayLate,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ids,
      };
    }
    case 'regional': {
      const ids = [...regionalMgrBranchIds];
      const att = attendanceForBranches(ids);
      const ops = regionalMgrWorkers();
      const present = ops.filter((w) => w.status === 'checked_in').length;
      const awayLate = ops.filter((w) => w.status === 'away' || w.status === 'late').length;
      const pending = regionalMgrRequests().filter((r) => r.status === 'pending').length;
      const openTickets =
        regionalMgrTickets().filter((t) => t.status === 'open' || t.status === 'contested')
          .length + regionalMgrComplaints().filter((c) => c.status === 'open').length;
      return {
        live: false,
        attendance: { ...att, label: 'Regional attendance · Today', hint: 'expected today' },
        pendingRequests: pending,
        openTickets,
        openComplaints: regionalMgrComplaints().filter((c) => c.status === 'open').length,
        unreadNotices: 0,
        presentRoster: Math.max(present, 1),
        awayLate,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ids,
      };
    }
    case 'national': {
      const ids = [...nationalMgrBranchIds];
      const att = attendanceForBranches(ids);
      const ops = nationalMgrWorkers();
      const present = ops.filter((w) => w.status === 'checked_in').length;
      const awayLate = ops.filter((w) => w.status === 'away' || w.status === 'late').length;
      const pending = nationalMgrRequests().filter((r) => r.status === 'pending').length;
      const openTickets =
        nationalMgrTickets().filter((t) => t.status === 'open' || t.status === 'contested')
          .length + nationalMgrComplaints().filter((c) => c.status === 'open').length;
      return {
        live: false,
        attendance: { ...att, label: 'National attendance · Today', hint: 'expected today' },
        pendingRequests: pending,
        openTickets,
        openComplaints: nationalMgrComplaints().filter((c) => c.status === 'open').length,
        unreadNotices: 0,
        presentRoster: Math.max(present, 1),
        awayLate,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: ids,
      };
    }
    default:
      return {
        live: false,
        attendance: emptyAtt(),
        pendingRequests: 0,
        openTickets: 0,
        openComplaints: 0,
        unreadNotices: 0,
        presentRoster: 0,
        awayLate: 0,
        standingText: '',
        activationsPending: 0,
        remotesPending: 0,
        branchIds: [],
      };
  }
}

type RpcPayload = {
  ok?: boolean;
  attendance?: {
    present?: number;
    late?: number;
    absent?: number;
    expected?: number;
    pct?: number;
    label?: string;
    hint?: string;
  };
  pending_requests?: number;
  open_tickets?: number;
  open_complaints?: number;
  unread_notices?: number;
  present_roster?: number;
  away_late?: number;
  standing_badge?: string | null;
  branch_ids?: string[];
};

function standingTextFromBadge(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  const badge = raw as StandingBadge;
  try {
    return standingLabel(badge);
  } catch {
    return fallback;
  }
}

function fromRpc(data: RpcPayload, role: DashboardRole, mock: HomeDashboard): HomeDashboard {
  const a = data.attendance ?? {};
  return {
    live: true,
    attendance: {
      present: Number(a.present ?? 0),
      late: Number(a.late ?? 0),
      absent: Number(a.absent ?? 0),
      expected: Number(a.expected ?? 0),
      pct: Number(a.pct ?? 0),
      label: a.label ?? mock.attendance.label,
      hint: a.hint ?? mock.attendance.hint,
    },
    pendingRequests: Number(data.pending_requests ?? 0),
    openTickets: Number(data.open_tickets ?? 0),
    openComplaints: Number(data.open_complaints ?? 0),
    unreadNotices: Number(data.unread_notices ?? 0),
    presentRoster: Number(data.present_roster ?? 0),
    awayLate: Number(data.away_late ?? 0),
    // live: never fall back to the demo 'Good'; no badge from the server means no rating yet
    standingText: standingTextFromBadge(data.standing_badge, ''),
    activationsPending: mock.activationsPending,
    remotesPending: 0,
    branchIds: Array.isArray(data.branch_ids) ? data.branch_ids.map(String) : [],
  };
}

/** Client-side live aggregate when RPC is missing / not yet pasted. */
async function clientAggregate(role: DashboardRole, profile: Profile): Promise<HomeDashboard> {
  const mock = mockDashboard(role);
  const scopeRole: TeamManagerRole | 'hr' | 'worker' =
    role === 'hr' || role === 'worker' ? role : (role as TeamManagerRole);
  const scope = await resolveScopeBranchIds(scopeRole, profile);
  // Live scope comes ONLY from the real branch rows (state / region columns) — never demo ids.
  const branchIds = scope.branchIds;
  const orgId = profile.org_id;
  if (!orgId) return emptyLiveDashboard(role);
  if (branchIds.length === 0 && role !== 'hod' && role !== 'worker') {
    return emptyLiveDashboard(role);
  }

  const dayStart = startOfLocalDay().toISOString();
  const monthStart = startOfLocalMonth().toISOString();

  // Active people only; a HOD's scope is their department (it can span branches).
  let profileQuery = supabase
    .from('profiles')
    .select('id, branch_id, dept_id, role')
    .eq('org_id', orgId)
    .eq('active', true);
  if (role !== 'hod') profileQuery = profileQuery.in('branch_id', branchIds);

  if (role === 'hod') {
    // Scope to the department this HOD heads (departments.hod_user_id, 033); falls back to profile.dept_id.
    const hodDept = await resolveHodDeptId(profile);
    if (hodDept) profileQuery = profileQuery.eq('dept_id', hodDept);
  }

  const { data: people, error: peopleErr } = await profileQuery;
  if (peopleErr) {
    console.warn('dashboard profiles', peopleErr.message);
    return emptyLiveDashboard(role);
  }
  const peopleRows = people ?? [];
  const peopleIds = peopleRows.map((p) => p.id as string);

  if (role === 'worker') {
    const uid = profile.id;
    const runMine = (cols: string) =>
      supabase
        .from('attendance_events')
        .select(cols)
        .eq('user_id', uid)
        .eq('kind', 'check_in')
        .gte('at', monthStart)
        .order('at', { ascending: true });
    let mine = await runMine('kind, at, late_minutes');
    if (mine.error && isMissingColumn(mine.error)) mine = await runMine('kind, at');
    const events = (mine.data ?? []) as unknown as { at: string; late_minutes?: number | null }[];

    const byDay = new Map<string, { at: string; lateMinutes?: number | null }>();
    for (const e of events) {
      const day = dayKeyOf(e.at) ?? String(e.at);
      if (!byDay.has(day)) byDay.set(day, { at: e.at, lateMinutes: e.late_minutes });
    }
    let present = 0;
    let late = 0;
    for (const v of byDay.values()) {
      if (isLateAt(v.at, v.lateMinutes)) late += 1;
      else present += 1;
    }
    const expected = weekdaysSoFarThisMonth();
    const absent = Math.max(expected - present - late, 0);

    const { count: pending } = await supabase
      .from('requests')
      .select('id', { count: 'exact', head: true })
      .eq('worker_id', uid)
      .eq('status', 'pending');

    const { count: openTickets } = await supabase
      .from('tickets')
      .select('id', { count: 'exact', head: true })
      .eq('worker_id', uid)
      .in('status', ['open', 'contested']);

    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const { data: noticeRows } = await supabase
      .from('notices')
      .select('id, audience')
      .gte('created_at', cutoff);
    const unread = (noticeRows ?? []).filter(
      (n) => n.audience === 'Everyone' || n.audience === 'Dept' || n.audience === 'Individual',
    ).length;

    let standingText = '';
    const { data: standing } = await supabase.rpc('standing_computed', { p_worker: uid, p_period: '1M' });
    const liveBadge = (standing as { badge?: string } | null)?.badge;
    if (liveBadge) standingText = standingTextFromBadge(String(liveBadge), standingText);

    return {
      live: true,
      attendance: {
        present,
        late,
        absent,
        expected,
        pct: pctOf(present, late, expected),
        label: 'My attendance · This month',
        hint: 'working days',
      },
      pendingRequests: pending ?? 0,
      openTickets: openTickets ?? 0,
      openComplaints: 0,
      unreadNotices: unread,
      presentRoster: 0,
      awayLate: 0,
      standingText,
      activationsPending: 0,
      remotesPending: 0,
      branchIds,
    };
  }

  // Manager path
  const runTeam = (cols: string) =>
    supabase
      .from('attendance_events')
      .select(cols)
      .eq('org_id', orgId)
      .eq('kind', 'check_in')
      .gte('at', dayStart)
      .in('user_id', peopleIds.length ? peopleIds : ['00000000-0000-0000-0000-000000000000'])
      .order('at', { ascending: true });
  let team = await runTeam('user_id, at, late_minutes');
  if (team.error && isMissingColumn(team.error)) team = await runTeam('user_id, at');
  const events = (team.data ?? []) as unknown as { user_id: string; at: string; late_minutes?: number | null }[];

  const firstIn = new Map<string, { at: string; lateMinutes?: number | null }>();
  for (const e of events) {
    if (!firstIn.has(e.user_id)) firstIn.set(e.user_id, { at: e.at, lateMinutes: e.late_minutes });
  }
  let present = 0;
  let late = 0;
  for (const v of firstIn.values()) {
    if (isLateAt(v.at, v.lateMinutes)) late += 1;
    else present += 1;
  }
  const expected = peopleIds.length;
  const absent = Math.max(expected - present - late, 0);

  const workerIds = new Set(peopleIds);
  const { data: reqRows } = await supabase
    .from('requests')
    .select('id, worker_id, status, type')
    .eq('org_id', orgId)
    .eq('status', 'pending');
  const scopedReqs = (reqRows ?? []).filter((r) => workerIds.has(r.worker_id as string));
  const pending = scopedReqs.length;
  const remotesPending = scopedReqs.filter((r) => {
    const t = String(r.type ?? '').trim().toLowerCase();
    return t === 'remote day' || t === 'lateness';
  }).length;

  const { data: ticketRows } = await supabase
    .from('tickets')
    .select('id, worker_id, branch_id, status')
    .eq('org_id', orgId)
    .in('status', ['open', 'contested']);
  const openTickets = (ticketRows ?? []).filter(
    (t) =>
      (t.branch_id && branchIds.includes(String(t.branch_id))) ||
      workerIds.has(t.worker_id as string),
  ).length;

  const { data: complaintRows } = await supabase
    .from('complaints')
    .select('id, from_id, branch_id, status')
    .eq('org_id', orgId)
    .eq('status', 'open');
  const openComplaints = (complaintRows ?? []).filter(
    (c) =>
      (c.branch_id && branchIds.includes(String(c.branch_id))) ||
      workerIds.has(c.from_id as string),
  ).length;

  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const { count: unread } = await supabase
    .from('notices')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .gte('created_at', cutoff);

  const label =
    role === 'hod'
      ? 'Dept attendance · Today'
      : role === 'hr' || role === 'branch'
        ? 'Branch attendance · Today'
        : role === 'state'
          ? 'State attendance · Today'
          : role === 'regional'
            ? 'Regional attendance · Today'
            : role === 'national'
              ? 'National attendance · Today'
              : 'Org attendance · Today';

  return {
    live: true,
    attendance: {
      present,
      late,
      absent,
      expected,
      pct: pctOf(present, late, expected),
      label,
      hint: 'expected today',
    },
    pendingRequests: pending,
    openTickets,
    openComplaints,
    unreadNotices: unread ?? 0,
    presentRoster: present + late,
    awayLate: late + absent,
    standingText: '',
    activationsPending: mock.activationsPending,
    remotesPending,
    branchIds,
  };
}

/**
 * Load home dashboard aggregates.
 * Live session → RPC (preferred) or client aggregate; else mock fixtures.
 */
export async function loadHomeDashboard(role: DashboardRole): Promise<HomeDashboard> {
  const mock = mockDashboard(role);
  if (!(await hasLiveSession())) return mock;

  const profile = await getMyProfile();
  if (!profile?.org_id) return emptyLiveDashboard(role);

  const { data, error } = await supabase.rpc('home_dashboard_stats');
  if (!error && data && typeof data === 'object' && (data as RpcPayload).ok !== false) {
    const mapped = fromRpc(data as RpcPayload, role, mock);
    // Manager pulses that historically folded open complaints into the tickets card
    if (role === 'hod' || role === 'branch' || role === 'state' || role === 'regional' || role === 'national') {
      return {
        ...mapped,
        openTickets: mapped.openTickets + mapped.openComplaints,
      };
    }
    return mapped;
  }

  if (error) {
    console.warn('home_dashboard_stats RPC', error.message);
  }

  const client = await clientAggregate(role, profile);
  if (role === 'hod' || role === 'branch' || role === 'state' || role === 'regional' || role === 'national') {
    return { ...client, openTickets: client.openTickets + client.openComplaints };
  }
  return client;
}

/** Convenience: signed-in auth id for standing lookups. */
export async function myAuthIdOrNull(): Promise<string | null> {
  return getAuthUserId();
}
