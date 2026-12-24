import type { StandingBadge } from '../data/mock';
import {
  getWorker,
  hrBranchCode,
  standingMetricsFull,
  worker,
  workerStandingMetrics,
} from '../data/mock';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';
import { friendlyLoadError } from './loadError';

export type WriteResult = {
  ok: boolean;
  id?: string;
  usedLive: boolean;
  error?: string;
};

export type StandingPeriod = '1W' | '1M' | '2M' | '3M' | '6M' | '12M';

/** Shown instead of a rating until there is a week of real data. */
export type StandingBuilding = { day: number; daysNeeded: number; workingDays: number; workingDaysNeeded: number; text: string };
export type StandingTicketRow = { id: string; title: string; status: string; outcome: string; createdAt: string };
export type StandingScoreAdjustment = { key: string; label: string; count: number; points: number };
export type StandingStatus = 'draft' | 'published';

export type ManagerNote = {
  initials: string;
  name: string;
  at: string;
  text: string;
};


export type StandingTrendPoint = {
  label: string;
  start: string;
  present: number;
  onTime: number;
  late: number;
  absent: number;
  /** 0-100, null when nobody was expected that week/month. */
  onTimeRate: number | null;
  attendanceRate: number | null;
};

/** Everything the Standing screens and the PDF show, computed on the server from real app activity. */
export type StandingAnalytics = {
  period: StandingPeriod;
  from: string;
  to: string;
  unit: 'week' | 'month';
  score: number;
  grade: string;
  badge: StandingBadge;
  joined: string;
  why: string[];
  // attendance
  workingDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  onTimeDays: number;
  earlyOutDays: number;
  completeDays: number;
  attendanceRate: number | null;
  onTimeRate: number | null;
  avgCheckIn: string;
  avgCheckOut: string;
  // time
  totalHours: string;
  totalMinutes: number;
  avgHoursPerDay: string;
  avgMinutesPerDay: number | null;
  overtimeHours: string;
  overtimeMinutes: number;
  remoteDays: number;
  leaveDays: number;
  // streaks and trend
  onTimeStreakCurrent: number;
  onTimeStreakBest: number;
  trend: StandingTrendPoint[];
  // work
  dutiesDone: number;
  dutiesAssigned: number;
  commendations: number;
  tickets: {
    received: number;
    raised: number;
    complaintsFiled: number;
    resolvedReceived: number;
    resolvedRaised: number;
    openNow: number;
    contested: number;
    responseHoursAvg: number | null;
    responseSamples: number;
  };
  requests: { made: number; approved: number; rejected: number; pending: number };
  scoreParts: {
    attendancePoints: number;
    onTimePoints: number;
    ticketPenalty: number;
    commendationBonus: number;
    base?: number;
    adjustments?: StandingScoreAdjustment[];
  };
  ticketList?: StandingTicketRow[];
};

/** Manager / HR / leadership standing view (matches standingMetricsFull + meta). */
export type ManagerStandingReport = typeof standingMetricsFull & {
  id?: string;
  workerId: string;
  branchId?: string | null;
  period: StandingPeriod;
  status: StandingStatus;
  badge: StandingBadge;
  live: boolean;
  /** Set when the live query failed — show an error + Retry instead of an empty report. */
  loadError?: string;
  /** Computed analytics (needs supabase/migrations/046). Undefined on the demo build or before 046 is run. */
  analytics?: StandingAnalytics;
  /** Set (with badge 'building') until there is a week of data: no rating is shown. */
  building?: StandingBuilding | null;
  /** Tickets received in the period that are not withdrawn / dismissed, each with its status. */
  ticketsReceived?: number;
  ticketList?: StandingTicketRow[];
  /** Display-only note comparing with the previous period. */
  trendNote?: string | null;
};

/** Worker personal standing view (matches workerStandingMetrics + meta). */
export type WorkerStandingReport = typeof workerStandingMetrics & {
  /** Live only: '7 / 9' (done / assigned) or '—' when no duty was assigned in the period. */
  dutiesDone?: string;
  /** Live only: '4h 20m' of clocked time outside 09:00-17:00 (+ weekend work), '—' with no completed day. */
  overtimeHours?: string;
  id?: string;
  /** Set when the live query failed — show an error + Retry instead of an empty report. */
  loadError?: string;
  workerId: string;
  period: StandingPeriod;
  status: StandingStatus;
  badge: StandingBadge;
  live: boolean;
  analytics?: StandingAnalytics;
  building?: StandingBuilding | null;
  ticketsReceived?: number;
  ticketList?: StandingTicketRow[];
  trendNote?: string | null;
};

type DbStanding = {
  id: string;
  org_id: string;
  worker_id: string;
  branch_id: string | null;
  period: StandingPeriod;
  status: StandingStatus;
  badge: StandingBadge;
  score: number | null;
  grade: string | null;
  metrics: Record<string, unknown> | null;
  why: unknown;
  manager_note: ManagerNote | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT =
  'id, org_id, worker_id, branch_id, period, status, badge, score, grade, metrics, why, manager_note, created_by, created_at, updated_at';

function asBadge(raw: unknown, fallback: StandingBadge = 'none'): StandingBadge {
  const v = String(raw ?? '');
  if (v === 'building') return 'building';
  if (v === 'needs_attention') return 'needs_attention';
  if (v === 'at_risk') return 'at_risk';
  if (v === 'excellent' || v === 'good' || v === 'critical' || v === 'none') return v;
  return fallback;
}

function asWhy(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x));
  return [];
}


function emptyManager(workerId: string, period: StandingPeriod): ManagerStandingReport {
  return {
    attendanceRate: '—',
    unexcusedAbsences: 0,
    onTimeRate: '—',
    latenessEvents: 0,
    dutiesDone: '—',
    ticketsOpen: 0,
    requests: 0,
    commendations: 0,
    presentDays: 0,
    lateDays: 0,
    absentDays: 0,
    avgHours: '—',
    remoteDays: 0,
    leaveDays: 0,
    overtimeHours: '—',
    standingScore: 0,
    badge: 'none',
    joined: '—',
    why: ['No Standing Report published for this period yet.'],
    workerId,
    branchId: null,
    period,
    status: 'draft',
    live: true,
  };
}

function emptyWorkerView(period: StandingPeriod, workerId: string): WorkerStandingReport {
  return {
    grade: '—',
    attendanceRate: '—',
    punctuality: '—',
    leaveDays: 0,
    lateEvents: 0,
    presentDays: '—',
    avgCheckIn: '—',
    openTickets: 0,
    ackClosed: '—',
    contests: '—',
    joined: '—',
    managerNote: {
      initials: '—',
      name: 'Manager',
      at: '—',
      text: 'No Standing Report published for this period yet.',
    },
    workerId,
    period,
    status: 'draft',
    badge: 'none',
    live: true,
  };
}

function mockManager(workerId: string, period: StandingPeriod): ManagerStandingReport {
  const w = getWorker(workerId);
  return {
    ...standingMetricsFull,
    badge: asBadge(standingMetricsFull.badge, w?.standing ?? 'needs_attention'),
    workerId,
    branchId: w?.branchId ?? hrBranchCode,
    period,
    status: 'published',
    live: false,
  };
}

function mockWorkerView(period: StandingPeriod): WorkerStandingReport {
  return {
    ...workerStandingMetrics,
    workerId: worker.workerId,
    period,
    status: 'published',
    badge: asBadge(worker.standing, 'good'),
    live: false,
  };
}

function managerFromRow(row: DbStanding): ManagerStandingReport {
  const m = (row.metrics ?? {}) as Record<string, unknown>;
  // Live rows: never fill missing fields from Acme mock bases.
  return {
    attendanceRate: m.attendanceRate != null ? String(m.attendanceRate) : '—',
    unexcusedAbsences: Number(m.unexcusedAbsences ?? 0),
    onTimeRate: m.onTimeRate != null ? String(m.onTimeRate) : '—',
    latenessEvents: Number(m.latenessEvents ?? 0),
    dutiesDone: m.dutiesDone != null ? String(m.dutiesDone) : '—',
    ticketsOpen: Number(m.ticketsOpen ?? 0),
    requests: Number(m.requests ?? 0),
    commendations: Number(m.commendations ?? 0),
    presentDays: Number(m.presentDays ?? 0),
    lateDays: Number(m.lateDays ?? 0),
    absentDays: Number(m.absentDays ?? 0),
    avgHours: m.avgHours != null ? String(m.avgHours) : '—',
    remoteDays: Number(m.remoteDays ?? 0),
    leaveDays: Number(m.leaveDays ?? 0),
    overtimeHours: m.overtimeHours != null ? String(m.overtimeHours) : '—',
    standingScore: Number(row.score ?? m.standingScore ?? 0),
    badge: asBadge(row.badge, 'none'),
    joined: m.joined != null ? String(m.joined) : '—',
    why: asWhy(row.why).length
      ? asWhy(row.why)
      : row.status === 'published'
        ? []
        : ['No Standing Report published for this period yet.'],
    id: row.id,
    workerId: row.worker_id,
    branchId: row.branch_id,
    period: row.period,
    status: row.status,
    live: true,
  };
}

function workerFromRow(row: DbStanding): WorkerStandingReport {
  const m = (row.metrics ?? {}) as Record<string, unknown>;
  const emptyNote: ManagerNote = {
    initials: '—',
    name: 'Manager',
    at: '—',
    text: 'No manager note for this period.',
  };
  const note = (row.manager_note ?? emptyNote) as ManagerNote;
  // Live rows: never fill missing fields from Acme mock bases.
  return {
    grade: String(row.grade ?? m.grade ?? '—'),
    attendanceRate: m.attendanceRate != null ? String(m.attendanceRate) : '—',
    punctuality: m.punctuality != null ? String(m.punctuality) : '—',
    leaveDays: Number(m.leaveDays ?? 0),
    lateEvents: Number(m.lateEvents ?? 0),
    presentDays: m.presentDays != null ? String(m.presentDays) : '—',
    avgCheckIn: m.avgCheckIn != null ? String(m.avgCheckIn) : '—',
    openTickets: Number(m.openTickets ?? 0),
    ackClosed: m.ackClosed != null ? String(m.ackClosed) : '—',
    contests: m.contests != null ? String(m.contests) : '—',
    joined: m.joined != null ? String(m.joined) : '—',
    dutiesDone: m.dutiesDone != null ? String(m.dutiesDone) : '—',
    overtimeHours: m.overtimeHours != null ? String(m.overtimeHours) : '—',
    managerNote: {
      initials: note.initials || '—',
      name: note.name || 'Manager',
      at: note.at || '—',
      text: note.text || 'No manager note for this period.',
    },
    id: row.id,
    workerId: row.worker_id,
    period: row.period,
    status: row.status,
    badge: asBadge(row.badge, 'none'),
    live: true,
  };
}

type Computed = Record<string, unknown> & { nodata?: boolean; why?: unknown };


function buildingOf(c: Computed): StandingBuilding | null {
  const b = c.progress as Record<string, unknown> | undefined;
  if (!c.building || !b) return null;
  return {
    day: Number(b.day ?? 1),
    daysNeeded: Number(b.daysNeeded ?? 7),
    workingDays: Number(b.workingDays ?? 0),
    workingDaysNeeded: Number(b.workingDaysNeeded ?? 5),
    text: String(b.text ?? 'Day 1 of 7'),
  };
}

function ticketsOf(c: Computed): { ticketsReceived: number; ticketList: StandingTicketRow[] } {
  const list = Array.isArray(c.ticketList) ? (c.ticketList as Record<string, unknown>[]) : [];
  return {
    ticketsReceived: Number(c.ticketsReceived ?? list.length),
    ticketList: list.map((t) => ({
      id: String(t.id ?? ''),
      title: String(t.title ?? ''),
      status: String(t.status ?? ''),
      outcome: String(t.outcome ?? t.status ?? ''),
      createdAt: String(t.createdAt ?? ''),
    })),
  };
}

function trendNoteOf(c: Computed): string | null {
  const t = c.trend as Record<string, unknown> | undefined;
  if (!t || !t.hasPrevious) return null;
  const d = (v: unknown) => { const n = Number(v ?? 0); return `${n > 0 ? '+' : ''}${n}%`; };
  return `Attendance ${d(t.attendanceDelta)}, on-time ${d(t.onTimeDelta)} vs the previous period (information only, not scored).`;
}

function numOrNull(v: unknown): number | null {
  return v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
}

function parseAnalytics(c: Computed, period: StandingPeriod): StandingAnalytics | undefined {
  const a = c.analytics as Record<string, unknown> | undefined;
  if (!a || typeof a !== 'object') return undefined;
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const t = (v: unknown) => (v != null && v !== '' ? String(v) : '—');
  const tk = (a.tickets ?? {}) as Record<string, unknown>;
  const rq = (a.requests ?? {}) as Record<string, unknown>;
  const sp = (a.scoreParts ?? {}) as Record<string, unknown>;
  const trend = (Array.isArray(a.trend) ? a.trend : []) as Record<string, unknown>[];
  return {
    period,
    from: String(a.from ?? ''),
    to: String(a.to ?? ''),
    unit: a.unit === 'month' ? 'month' : 'week',
    score: n(c.standingScore),
    grade: t(c.grade),
    badge: asBadge(c.badge, 'none'),
    joined: t(c.joined),
    why: asWhy(c.why),
    workingDays: n(a.workingDays),
    presentDays: n(a.presentDays),
    absentDays: n(a.absentDays),
    lateDays: n(a.lateDays),
    onTimeDays: n(a.onTimeDays),
    earlyOutDays: n(a.earlyOutDays),
    completeDays: n(a.completeDays),
    attendanceRate: numOrNull(a.attendanceRate),
    onTimeRate: numOrNull(a.onTimeRate),
    avgCheckIn: t(a.avgCheckIn),
    avgCheckOut: t(a.avgCheckOut),
    totalHours: t(a.totalHours),
    totalMinutes: n(a.totalMinutes),
    avgHoursPerDay: t(a.avgHoursPerDay),
    avgMinutesPerDay: numOrNull(a.avgMinutesPerDay),
    overtimeHours: t(c.overtimeHours),
    overtimeMinutes: n(c.overtimeMinutes),
    remoteDays: n(c.remoteDays),
    leaveDays: n(c.leaveDays),
    onTimeStreakCurrent: n(a.onTimeStreakCurrent),
    onTimeStreakBest: n(a.onTimeStreakBest),
    trend: trend.map((p) => ({
      label: String(p.label ?? ''),
      start: String(p.start ?? ''),
      present: n(p.present),
      onTime: n(p.onTime),
      late: n(p.late),
      absent: n(p.absent),
      onTimeRate: numOrNull(p.onTimeRate),
      attendanceRate: numOrNull(p.attendanceRate),
    })),
    dutiesDone: n(c.dutiesCompleted),
    dutiesAssigned: n(c.dutiesAssigned),
    commendations: n(c.commendations),
    tickets: {
      received: n(tk.received),
      raised: n(tk.raised),
      complaintsFiled: n(tk.complaintsFiled),
      resolvedReceived: n(tk.resolvedReceived),
      resolvedRaised: n(tk.resolvedRaised),
      openNow: n(tk.openNow),
      contested: n(tk.contested),
      responseHoursAvg: numOrNull(tk.responseHoursAvg),
      responseSamples: n(tk.responseSamples),
    },
    requests: { made: n(rq.made), approved: n(rq.approved), rejected: n(rq.rejected), pending: n(rq.pending) },
    scoreParts: {
      attendancePoints: n(sp.attendancePoints),
      onTimePoints: n(sp.onTimePoints),
      ticketPenalty: n(sp.ticketPenalty),
      commendationBonus: n(sp.commendationBonus),
      base: sp.base != null ? n(sp.base) : undefined,
      adjustments: Array.isArray(sp.adjustments)
        ? (sp.adjustments as Record<string, unknown>[]).map((x) => ({ key: String(x.key ?? ''), label: String(x.label ?? ''), count: n(x.count), points: n(x.points) }))
        : undefined,
    },
    ticketList: ticketsOf(c).ticketList,
  };
}

/**
 * Live report computed on the server from real check-ins, tickets, requests, duties and commendations.
 * Prefers standing_report (046: base + analytics in one call) and falls back to standing_computed (042)
 * until 046 has been run. undefined = no session.
 */
async function fetchStandingComputed(
  workerId: string,
  period: StandingPeriod,
): Promise<Computed | null | undefined> {
  if (!(await hasLiveSession())) return undefined;
  const args = { p_worker: workerId, p_period: period };
  const full = await supabase.rpc('standing_report', args);
  if (!full.error && full.data && typeof full.data === 'object') return full.data as Computed;
  const missing = full.error && /could not find the function|schema cache|does not exist/i.test(full.error.message);
  if (full.error && !missing) {
    console.warn('standing_report', full.error.message);
    throw full.error;
  }
  const { data, error } = await supabase.rpc('standing_computed', args);
  if (error) {
    console.warn('standing_computed', error.message);
    throw error;
  }
  if (!data || typeof data !== 'object') return null;
  return data as Computed;
}

function managerFromComputed(c: Computed, workerId: string, period: StandingPeriod): ManagerStandingReport {
  const base = emptyManager(workerId, period);
  if (c.nodata) {
    return {
      ...base,
      badge: c.building ? 'building' : 'none',
      building: buildingOf(c),
      ...ticketsOf(c),
      joined: c.joined != null ? String(c.joined) : '—',
      why: asWhy(c.why),
      analytics: parseAnalytics(c, period),
    };
  }
  const n = (k: string) => Number(c[k] ?? 0);
  const t = (k: string) => (c[k] != null ? String(c[k]) : '—');
  return {
    attendanceRate: t('attendanceRate'),
    unexcusedAbsences: n('unexcusedAbsences'),
    onTimeRate: t('onTimeRate'),
    latenessEvents: n('latenessEvents'),
    dutiesDone: t('dutiesDone'),
    ticketsOpen: n('ticketsOpen'),
    requests: n('requests'),
    commendations: n('commendations'),
    presentDays: n('presentDays'),
    lateDays: n('lateDays'),
    absentDays: n('absentDays'),
    avgHours: t('avgHours'),
    remoteDays: n('remoteDays'),
    leaveDays: n('leaveDays'),
    overtimeHours: t('overtimeHours'),
    standingScore: n('standingScore'),
    badge: asBadge(c.badge, 'none'),
    joined: t('joined'),
    why: asWhy(c.why),
    workerId,
    branchId: null,
    period,
    status: 'published',
    live: true,
    analytics: parseAnalytics(c, period),
    building: null,
    ...ticketsOf(c),
    trendNote: trendNoteOf(c),
  };
}

function workerFromComputed(c: Computed, workerId: string, period: StandingPeriod): WorkerStandingReport {
  const base = emptyWorkerView(period, workerId);
  if (c.nodata) {
    return {
      ...base,
      badge: c.building ? 'building' : 'none',
      building: buildingOf(c),
      ...ticketsOf(c),
      joined: c.joined != null ? String(c.joined) : '—',
      managerNote: { ...base.managerNote, text: asWhy(c.why)[0] ?? base.managerNote.text },
      analytics: parseAnalytics(c, period),
    };
  }
  const t = (k: string) => (c[k] != null ? String(c[k]) : '—');
  return {
    grade: t('grade'),
    attendanceRate: t('attendanceRate'),
    punctuality: t('punctuality'),
    leaveDays: Number(c.leaveDays ?? 0),
    lateEvents: Number(c.lateDays ?? 0),
    presentDays: t('presentOf'),
    avgCheckIn: t('avgCheckIn'),
    openTickets: Number(c.ticketsOpen ?? 0),
    ackClosed: t('ackClosed'),
    contests: t('contests'),
    joined: t('joined'),
    dutiesDone: t('dutiesDone'),
    overtimeHours: t('overtimeHours'),
    // No manager note exists unless a manager publishes one; the screen shows an honest empty state.
    managerNote: { ...base.managerNote, text: 'No manager note for this period.' },
    workerId,
    period,
    status: 'published',
    badge: asBadge(c.badge, 'none'),
    live: true,
    analytics: parseAnalytics(c, period),
    building: null,
    ...ticketsOf(c),
    trendNote: trendNoteOf(c),
  };
}

async function fetchStandingLive(
  workerId: string,
  period: StandingPeriod,
): Promise<DbStanding | null | undefined> {
  // undefined = no session; null = session but no row
  if (!(await hasLiveSession())) return undefined;

  const { data, error } = await supabase
    .from('standing_reports')
    .select(SELECT)
    .eq('worker_id', workerId)
    .eq('period', period)
    .maybeSingle();

  if (error) {
    console.warn('fetchStandingLive', error.message);
    throw error;
  }
  return (data as DbStanding | null) ?? null;
}

/**
 * The report is built from live activity every time (no manual fill). A manually written row, if one exists, only
 * contributes the manager's note, and is the fallback only if the server calculation cannot be reached.
 */
export async function loadManagerStanding(
  workerId: string,
  period: StandingPeriod = '3M',
): Promise<ManagerStandingReport> {
  try {
    const [computed, row] = await Promise.all([
      fetchStandingComputed(workerId, period),
      fetchStandingLive(workerId, period).catch(() => null),
    ]);
    if (computed === undefined) return mockManager(workerId, period);
    if (computed) return managerFromComputed(computed, workerId, period);
    if (row && row.status === 'published') return managerFromRow(row);
    return emptyManager(workerId, period);
  } catch (e) {
    return { ...emptyManager(workerId, period), loadError: friendlyLoadError(e) };
  }
}

export async function loadWorkerStanding(
  period: StandingPeriod = '1M',
): Promise<WorkerStandingReport> {
  const uid = (await getAuthUserId()) ?? worker.workerId;
  try {
    const [computed, row] = await Promise.all([
      fetchStandingComputed(uid, period),
      fetchStandingLive(uid, period).catch(() => null),
    ]);
    if (computed === undefined) return mockWorkerView(period);
    if (computed) {
      const view = workerFromComputed(computed, uid, period);
      const note = row?.manager_note;
      if (note?.text) {
        view.managerNote = {
          initials: note.initials || '—',
          name: note.name || 'Manager',
          at: note.at || '—',
          text: note.text,
        };
      }
      return view;
    }
    if (row && row.status === 'published') return workerFromRow(row);
    return emptyWorkerView(period, uid);
  } catch (e) {
    return { ...emptyWorkerView(period, uid), loadError: friendlyLoadError(e) };
  }
}

export type StandingSummary = {
  report: ManagerStandingReport;
  /** Published manager note for the period, if one exists. */
  note: ManagerNote | null;
};

/**
 * ONE loader for the one-screen Standing view and its PDF, for anyone (a manager opening a person, or a worker
 * opening their own: workerId = null means "me"). The server decides who may see whom (standing_report / RLS:
 * self, or can_see_profile); a worker can only ever get their own data back.
 * Computed report and the optional manager note are fetched in parallel.
 */
export async function loadStandingSummary(
  workerId: string | null,
  period: StandingPeriod = '3M',
): Promise<StandingSummary> {
  const id = workerId ?? (await getAuthUserId()) ?? worker.workerId;
  try {
    const [computed, row] = await Promise.all([
      fetchStandingComputed(id, period),
      fetchStandingLive(id, period).catch(() => null),
    ]);
    const note = row?.manager_note?.text ? (row.manager_note as ManagerNote) : null;
    if (computed === undefined) {
      return { report: workerId ? mockManager(id, period) : { ...mockManager(id, period), joined: workerStandingMetrics.joined }, note: workerId ? null : workerStandingMetrics.managerNote };
    }
    if (computed) return { report: managerFromComputed(computed, id, period), note };
    if (row && row.status === 'published') return { report: managerFromRow(row), note };
    return { report: emptyManager(id, period), note };
  } catch (e) {
    return { report: { ...emptyManager(id, period), loadError: friendlyLoadError(e) }, note: null };
  }
}

export async function listStandingReportsLive(opts?: {
  branchId?: string;
  period?: StandingPeriod;
}): Promise<ManagerStandingReport[] | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];

  let q = supabase
    .from('standing_reports')
    .select(SELECT)
    .eq('org_id', profile.org_id)
    .order('updated_at', { ascending: false });

  const branchFilter =
    opts?.branchId ??
    (profile.role === 'hr' || profile.role === 'branch' ? profile.branch_id ?? undefined : undefined);
  if (branchFilter) q = q.eq('branch_id', branchFilter);
  else if (!opts?.branchId && (profile.role === 'hr' || profile.role === 'branch')) {
    // HR / branch manager with no branch yet: only no-branch people, never the whole org.
    q = q.is('branch_id', null);
  }
  if (opts?.period) q = q.eq('period', opts.period);

  const { data, error } = await q;
  if (error) {
    console.warn('listStandingReportsLive', error.message);
    return [];
  }
  return ((data as DbStanding[]) ?? []).map(managerFromRow);
}

export type UpsertStandingInput = {
  workerId: string;
  period: StandingPeriod;
  status?: StandingStatus;
  badge: StandingBadge;
  score?: number;
  grade?: string;
  branchId?: string;
  metrics?: Record<string, unknown>;
  why?: string[];
  managerNote?: ManagerNote | null;
};

export async function upsertStandingReport(input: UpsertStandingInput): Promise<WriteResult> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!uid || !profile?.org_id) {
      return {
        ok: false,
        usedLive: true,
        error: 'Profile missing org. Ask an admin to set your org_id.',
      };
    }

    // The report belongs to the WORKER's branch, not the author's (DB trigger 035 enforces the same).
    const { data: target } = await supabase
      .from('profiles')
      .select('branch_id')
      .eq('id', input.workerId)
      .maybeSingle();
    const payload = {
      org_id: profile.org_id,
      worker_id: input.workerId,
      branch_id: (target?.branch_id as string | null | undefined) ?? null,
      period: input.period,
      status: input.status ?? 'published',
      badge: asBadge(input.badge),
      score: input.score ?? null,
      grade: input.grade ?? null,
      metrics: input.metrics ?? {},
      why: input.why ?? [],
      manager_note: input.managerNote ?? null,
      created_by: uid,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('standing_reports')
      .upsert(payload, { onConflict: 'org_id,worker_id,period' })
      .select('id')
      .single();

    if (error) return { ok: false, usedLive: true, error: error.message };
    return { ok: true, usedLive: true, id: data.id as string };
  }

  return { ok: true, usedLive: false, id: `sr-${input.workerId}-${input.period}` };
}
