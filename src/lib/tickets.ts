import { splitNotePhoto } from './ticketAttachment';
import type { ComplaintItem, TicketItem, TicketStatus, Worker } from '../data/mock';
import { dayKeyOf, orgDateTime, orgTime, zonedParts } from './orgTime';
import {
  addComplaint,
  addTicket,
  getComplaint,
  getTicket,
  hr,
  hrBranchCode,
  hrBranchName,
  hrComplaints,
  hrTickets,
  hrWorkers,
  respondToComplaint,
  updateTicketStatus,
  worker,
  workerComplaints,
  workerTickets,
} from '../data/mock';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { listComplaintRecipientIds, notifyUsers } from './push';
import { friendlyAttachmentError } from './complaintMedia';
import { loadScopeCtx, personInScope } from './scope';
import { supabase, supabaseConfigured } from './supabase';
import { friendlyLoadError, guardLoad, LoadFailure } from './loadError';
import { swrPeek, swrUpdate } from '../utils/swrCache';
import { TAB_KEYS } from './tabKeys';
import { orgBranchNameMap } from './orgLookups';

export type WriteResult = {
  ok: boolean;
  id?: string;
  usedLive: boolean;
  error?: string;
};

type DbTicket = {
  id: string;
  org_id: string;
  worker_id: string;
  issued_by: string | null;
  category: string | null;
  title: string;
  summary: string | null;
  severity: 'low' | 'medium' | 'high';
  status: TicketStatus;
  branch_id: string | null;
  location: string | null;
  created_at: string;
  updated_at: string;
  late_date?: string | null;
  late_minutes?: number | null;
  excused_at?: string | null;
  worker?: {
    full_name: string | null;
    initials: string | null;
    branch_id: string | null;
    dept_id?: string | null;
  } | null;
  issuer?: { full_name: string | null } | null;
  /** Embedded timeline (one round trip). Absent when the embed fell back to a separate query. */
  events?: DbTicketEvent[] | null;
};

type DbTicketEvent = {
  id: string;
  ticket_id: string;
  actor_id: string | null;
  kind: string;
  note: string | null;
  created_at: string;
  actor?: { full_name: string | null } | null;
};

type DbComplaint = {
  id: string;
  org_id: string;
  from_id: string;
  directed_to: ComplaintItem['directedTo'];
  title: string;
  body: string | null;
  status: 'open' | 'responded';
  response: string | null;
  branch_id: string | null;
  created_at: string;
  from_profile?: { full_name: string | null; branch_id: string | null; dept_id?: string | null } | null;
};

const TICKET_SELECT_BASE =
  'id, org_id, worker_id, issued_by, category, title, summary, severity, status, branch_id, location, created_at, updated_at, worker:profiles!worker_id(full_name, initials, branch_id, dept_id), issuer:profiles!issued_by(full_name)';
// SQL 050 adds the late-ticket columns. Fall back to the base list on databases that have not run 050 yet.
const TICKET_SELECT_LATE = `${TICKET_SELECT_BASE}, late_date, late_minutes, excused_at`;
let ticketSelectNeedsFallback = false;

function isMissingColumn(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === '42703' || /column .* does not exist|could not find the .* column/i.test(err.message ?? ''));
}

// The timeline rides along inside the same request (PostgREST embed over ticket_events.ticket_id -> tickets.id):
// one round trip instead of tickets -> events. If the embed is ever rejected we remember that and use the old path.
const EVENTS_EMBED =
  ', events:ticket_events(id, ticket_id, actor_id, kind, note, created_at, actor:profiles!actor_id(full_name))';
let ticketEmbedOff = false;

async function selectTickets<T>(
  run: (select: string) => PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>,
): Promise<{ data: T | null; error: { code?: string; message?: string } | null }> {
  const attempt = async (embed: boolean) => {
    const tail = embed ? EVENTS_EMBED : '';
    if (!ticketSelectNeedsFallback) {
      const res = await run(TICKET_SELECT_LATE + tail);
      if (!isMissingColumn(res.error)) return res;
      ticketSelectNeedsFallback = true;
    }
    return run(TICKET_SELECT_BASE + tail);
  };
  if (!ticketEmbedOff) {
    const res = await attempt(true);
    if (!res.error) return res;
    // Only a rejected embed (relationship not found / ambiguous) switches it off; a network blip must not.
    if (!/PGRST20[01]|relationship|embed/i.test(`${res.error.code ?? ''} ${res.error.message ?? ''}`)) return res;
    ticketEmbedOff = true;
  }
  return attempt(false);
}

function eventsOf(row: DbTicket): DbTicketEvent[] | null {
  if (!Array.isArray(row.events)) return null;
  return [...row.events].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

const EVENT_SELECT =
  'id, ticket_id, actor_id, kind, note, created_at, actor:profiles!actor_id(full_name)';

const COMPLAINT_SELECT =
  'id, org_id, from_id, directed_to, title, body, status, response, branch_id, created_at, from_profile:profiles!from_id(full_name, branch_id, dept_id)';

// Dates and times shown on tickets / complaints are in company time (SQL 063).
function formatOpened(iso: string): string {
  return dayKeyOf(iso) ?? iso;
}

function formatSubmitted(iso: string): string {
  return orgDateTime(iso) ?? iso;
}

function shortCode(id: string): string {
  return `#${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

function ageLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (mins < 60) return mins <= 1 ? 'Just now' : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function eventAt(iso: string): string {
  return zonedParts(iso) ? orgTime(iso) : iso;
}

function eventLabel(kind: string, actorName?: string | null): string {
  const who = actorName?.trim() || 'Someone';
  switch (kind) {
    case 'issued':
      return who === 'Someone' ? 'Issued by Wamapp (automatic)' : `Issued by ${who} · HR/Admin`;
    case 'ack':
      return 'Worker acknowledged';
    case 'contest':
      return 'Worker contested';
    case 'resolve':
      return 'HR resolved';
    case 'uphold':
      return 'HR upheld concern';
    case 'dismiss':
      return 'HR dismissed contest';
    case 'excuse':
      return 'HR/Admin excused lateness';
    case 'note':
      return `Note · ${who}`;
    default:
      return kind;
  }
}

function workerStatusFor(status: TicketStatus, excused = false): string {
  if (excused) return 'Excused';
  if (status === 'acknowledged') return 'Acknowledged';
  if (status === 'contested') return 'Contested';
  if (status === 'resolved') return 'Resolved';
  return 'Not yet responded';
}

function mapTicket(
  row: DbTicket,
  events: DbTicketEvent[] = [],
  branchNames: Record<string, string> = {},
): TicketItem {
  const name = row.worker?.full_name?.trim() || 'Worker';
  const issuerName = row.issuer?.full_name?.trim() || (row.late_date ? 'Wamapp (automatic)' : 'HR/Admin');
  const rawBranchId = row.branch_id || row.worker?.branch_id || undefined;
  const branch =
    (rawBranchId && branchNames[rawBranchId]) ||
    undefined;
  const timeline =
    events.length > 0
      ? events.map((e) => ({
          label: eventLabel(e.kind, e.actor?.full_name),
          at: eventAt(e.created_at),
          note: e.note ?? '',
          tone:
            e.kind === 'contest' || e.kind === 'dismiss'
              ? ('gold' as const)
              : e.kind === 'issued' ||
                  e.kind === 'resolve' ||
                  e.kind === 'excuse' ||
                  e.kind === 'uphold' ||
                  e.kind === 'ack'
                ? ('teal' as const)
                : ('muted' as const),
        }))
      : [
          {
            label: row.late_date ? 'Issued by Wamapp (automatic)' : `Issued by ${issuerName} · HR/Admin`,
            at: ageLabel(row.created_at) || 'Now',
            note: 'Awaiting worker',
            tone: 'teal' as const,
          },
        ];

  return {
    id: row.id,
    title: row.title,
    workerName: name,
    workerId: row.worker_id,
    status: row.status,
    severity: row.severity,
    category: row.category ?? 'General',
    openedAt: formatOpened(row.created_at),
    closedAt:
      row.status === 'acknowledged' || row.status === 'resolved'
        ? formatOpened(row.updated_at)
        : undefined,
    summary: row.summary ?? '',
    timeline,
    period: 'this_month',
    raisedBy: row.late_date ? issuerName : `${issuerName} · HR/Admin`,
    issuedBy: row.late_date ? issuerName : `${issuerName} · HR/Admin`,
    autoLate: !!row.late_date,
    lateMinutes: row.late_minutes ?? undefined,
    excused: !!row.excused_at,
    concerned: name,
    location: row.location ?? (branch ? branch : undefined),
    workerStatus: workerStatusFor(row.status, !!row.excused_at),
    branchCode: branch ?? undefined,
    age: ageLabel(row.created_at),
    code: shortCode(row.id),
  };
}

function mapComplaint(
  row: DbComplaint,
  branchNames: Record<string, string> = {},
): ComplaintItem {
  const fromName = row.from_profile?.full_name?.trim() || 'Worker';
  const branchId = row.branch_id ?? row.from_profile?.branch_id;
  const branchName = branchId && branchNames[branchId] ? branchNames[branchId] : undefined;
  return {
    id: row.id,
    title: row.title,
    fromName,
    fromId: row.from_id,
    status: row.status,
    submittedAt: formatSubmitted(row.created_at),
    body: row.body ?? '',
    response: row.response ?? undefined,
    directedTo: row.directed_to,
    code: shortCode(row.id).replace('#', '#C'),
    age: ageLabel(row.created_at),
    category: 'General',
    branchLabel: branchName,
    statusLabel: row.status === 'open' ? 'New' : 'Responded',
  };
}

async function branchNameMapForIds(
  ids: (string | null | undefined)[],
): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return {};
  const { data, error } = await supabase.from('branches').select('id, name').in('id', unique);
  if (error) {
    console.warn('branchNameMapForIds', error.message);
    return {};
  }
  const map: Record<string, string> = {};
  for (const b of data ?? []) {
    map[b.id as string] = b.name as string;
  }
  return map;
}

async function fetchEventsForTickets(
  ticketIds: string[],
): Promise<Map<string, DbTicketEvent[]>> {
  const map = new Map<string, DbTicketEvent[]>();
  if (ticketIds.length === 0) return map;
  const { data, error } = await supabase
    .from('ticket_events')
    .select(EVENT_SELECT)
    .in('ticket_id', ticketIds)
    .order('created_at', { ascending: true });
  if (error) {
    console.warn('ticket_events bulk', error.message);
    return map;
  }
  for (const e of (data ?? []) as unknown as DbTicketEvent[]) {
    const list = map.get(e.ticket_id) ?? [];
    list.push(e);
    map.set(e.ticket_id, list);
  }
  return map;
}

async function fetchEventsForTicket(ticketId: string): Promise<DbTicketEvent[]> {
  const map = await fetchEventsForTickets([ticketId]);
  return map.get(ticketId) ?? [];
}

/** Timelines: from the embedded events when present, else one extra query for the rows that lack them. */
async function timelinesFor(rows: DbTicket[]): Promise<Map<string, DbTicketEvent[]>> {
  const out = new Map<string, DbTicketEvent[]>();
  const missing: string[] = [];
  for (const r of rows) {
    const embedded = eventsOf(r);
    if (embedded) out.set(r.id, embedded);
    else missing.push(r.id);
  }
  if (missing.length) {
    const fetched = await fetchEventsForTickets(missing);
    for (const [k, v] of fetched) out.set(k, v);
  }
  return out;
}

/** Live org tickets for HR, or null → mock. */
export async function listOrgTicketsLive(): Promise<TicketItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];

  const orgId = profile.org_id;
  // Tickets (+ timeline), the caller's scope and the org's branch names are independent: all three at once.
  const [{ data, error }, ctx, names] = await Promise.all([
    selectTickets((sel) =>
      supabase
        .from('tickets')
        .select(sel)
        .eq('org_id', orgId)
        .order('created_at', { ascending: false }),
    ),
    loadScopeCtx(profile),
    orgBranchNameMap(orgId),
  ]);

  if (error) {
    console.warn('listOrgTicketsLive', error.message);
    throw new LoadFailure(error.message ?? 'Could not load tickets');
  }
  // RLS (035) scopes tickets to the caller's branch / dept / geo; mirror it here for pre-035 databases.
  const rows = ((data ?? []) as unknown as DbTicket[]).filter((r) =>
    personInScope(ctx, {
      id: r.worker_id,
      branchId: r.worker?.branch_id ?? r.branch_id ?? null,
      deptId: r.worker?.dept_id ?? null,
    }),
  );
  const events = await timelinesFor(rows);
  return rows.map((r) => mapTicket(r, events.get(r.id) ?? [], names));
}

/** Live tickets on signed-in worker, or null → mock. */
export async function listMyTicketsLive(): Promise<TicketItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const uid = await getAuthUserId();
  if (!uid) return null;

  const workerId = uid;
  const myProfile = await getMyProfile();
  const [{ data, error }, names] = await Promise.all([
    selectTickets((sel) =>
      supabase
        .from('tickets')
        .select(sel)
        .eq('worker_id', workerId)
        .order('created_at', { ascending: false }),
    ),
    myProfile?.org_id ? orgBranchNameMap(myProfile.org_id) : Promise.resolve({} as Record<string, string>),
  ]);

  if (error) {
    console.warn('listMyTicketsLive', error.message);
    throw new LoadFailure(error.message ?? 'Could not load tickets');
  }
  const rows = (data ?? []) as unknown as DbTicket[];
  const events = await timelinesFor(rows);
  return rows.map((r) => mapTicket(r, events.get(r.id) ?? [], names));
}

export async function fetchTicketLive(id: string): Promise<TicketItem | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  const [{ data, error }, names] = await Promise.all([
    selectTickets((sel) => supabase.from('tickets').select(sel).eq('id', id).maybeSingle()),
    profile?.org_id ? orgBranchNameMap(profile.org_id) : Promise.resolve({} as Record<string, string>),
  ]);
  if (error || !data) return null;
  const row = data as unknown as DbTicket;
  const events = (await timelinesFor([row])).get(row.id) ?? [];
  return mapTicket(row, events, names);
}

export async function resolveTicketItem(id: string): Promise<{
  ticket: TicketItem | null;
  live: boolean;
}> {
  const live = await hasLiveSession();
  if (live) {
    const row = await fetchTicketLive(id);
    // Live miss = empty, never Acme mock ticket.
    return { ticket: row, live: true };
  }
  return { ticket: getTicket(id) ?? null, live: false };
}

/** Which manager role a complaint's `directed_to` reaches (mirrors can_manage_complaint in 035). */
function complaintAddressedToRole(role: string, directedTo: string | null | undefined): boolean {
  const to = directedTo ?? 'hr';
  switch (role) {
    case 'ceo':
      return to === 'ceo' || to === 'both';
    case 'hr':
      return to === 'hr' || to === 'both';
    case 'hod':
      return to === 'hod';
    case 'branch':
      return to === 'bm';
    case 'state':
    case 'regional':
    case 'national':
      return to === 'hr' || to === 'bm' || to === 'both' || to === 'hod';
    default:
      return false;
  }
}

export async function listOrgComplaintsLive(): Promise<ComplaintItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];

  const [{ data, error }, ctx, names] = await Promise.all([
    supabase
      .from('complaints')
      .select(COMPLAINT_SELECT)
      .eq('org_id', profile.org_id)
      .order('created_at', { ascending: false }),
    loadScopeCtx(profile),
    orgBranchNameMap(profile.org_id),
  ]);

  if (error) {
    console.warn('listOrgComplaintsLive', error.message);
    throw new LoadFailure(error.message);
  }
  const rows = ((data ?? []) as unknown as DbComplaint[]).filter((r) => {
    if (r.from_id === profile.id) return true;
    if (!personInScope(ctx, {
      id: r.from_id,
      branchId: r.from_profile?.branch_id ?? r.branch_id ?? null,
      deptId: r.from_profile?.dept_id ?? null,
    })) {
      return false;
    }
    return complaintAddressedToRole(profile.role, r.directed_to);
  });
  return rows.map((r) => mapComplaint(r, names));
}

export async function loadHrTicketList(): Promise<{
  tickets: TicketItem[];
  complaints: ComplaintItem[];
  live: boolean;
  error?: string;
}> {
  return guardLoad(
    async () => {
      // Tickets and complaints are independent: fetch them together.
      const [liveTickets, liveComplaints] = await Promise.all([listOrgTicketsLive(), listOrgComplaintsLive()]);
      if (liveTickets !== null) {
        return {
          tickets: liveTickets,
          complaints: liveComplaints ?? [],
          live: true,
        };
      }
      return { tickets: hrTickets(), complaints: hrComplaints(), live: false };
    },
    (error) => ({ tickets: [], complaints: [], live: true, error }),
  );
}

export async function loadWorkerTicketList(): Promise<{
  rows: TicketItem[];
  live: boolean;
  error?: string;
}> {
  return guardLoad(
    async () => {
      const liveRows = await listMyTicketsLive();
      if (liveRows !== null) return { rows: liveRows, live: true };
      return { rows: workerTickets(), live: false };
    },
    (error) => ({ rows: [], live: true, error }),
  );
}

export type OrgWorkerOption = Pick<
  Worker,
  'id' | 'name' | 'initials' | 'role' | 'branch' | 'branchId'
>;

/** Org profiles for HR issue picker; null → use mock hrWorkers. */
export async function listOrgWorkersLive(): Promise<OrgWorkerOption[] | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];

  // Only ACTIVE people, only inside the issuer's branch (HR with no branch → people with no branch).
  let q = supabase
    .from('profiles')
    .select('id, full_name, initials, role, branch_id, active')
    .eq('org_id', profile.org_id)
    .eq('active', true)
    .neq('id', profile.id)
    .order('full_name', { ascending: true });
  if (profile.role === 'hr' || profile.role === 'branch') {
    q = profile.branch_id ? q.eq('branch_id', profile.branch_id) : q.is('branch_id', null);
  }
  const { data, error } = await q;

  if (error) {
    console.warn('listOrgWorkersLive', error.message);
    throw new LoadFailure(friendlyLoadError(error));
  }

  const { data: branchRows } = await supabase
    .from('branches')
    .select('id, name')
    .eq('org_id', profile.org_id);
  const branchMap: Record<string, string> = {};
  for (const b of branchRows ?? []) {
    branchMap[b.id as string] = b.name as string;
  }

  return (data ?? []).map((p) => {
    const name = (p.full_name as string | null)?.trim() || 'Worker';
    const initials =
      (p.initials as string | null)?.trim() ||
      name
        .split(/\s+/)
        .map((s) => s[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
    const branchId = (p.branch_id as string | null) ?? null;
    const roleRaw = String(p.role ?? 'worker');
    return {
      id: p.id as string,
      name,
      initials,
      role: roleRaw === 'worker' ? 'Worker' : roleRaw.toUpperCase(),
      branch: (branchId && branchMap[branchId]) || branchId || '—',
      branchId: branchId ?? '',
    };
  });
}

export async function loadIssueWorkers(): Promise<{
  people: OrgWorkerOption[];
  live: boolean;
  error?: string;
}> {
  let live: OrgWorkerOption[] | null;
  try {
    live = await listOrgWorkersLive();
  } catch (e) {
    return { people: [], live: true, error: friendlyLoadError(e) };
  }
  if (live !== null) return { people: live, live: true };
  return {
    people: hrWorkers().map((w) => ({
      id: w.id,
      name: w.name,
      initials: w.initials,
      role: w.role,
      branch: w.branch,
      branchId: w.branchId,
    })),
    live: false,
  };
}

export type CreateTicketInput = {
  workerId: string;
  workerName: string;
  workerRole?: string;
  title: string;
  summary: string;
  category: string;
  severity: 'low' | 'medium' | 'high';
};

export async function createTicket(input: CreateTicketInput): Promise<WriteResult> {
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
    if (profile.role !== 'hr') {
      return { ok: false, usedLive: true, error: 'Only HR can issue tickets.' };
    }

    // The branch is the TARGET worker's branch (database trigger in 035 enforces it);
    // we look it up here so pre-035 databases get the same value.
    const { data: target } = await supabase
      .from('profiles')
      .select('branch_id, active')
      .eq('id', input.workerId)
      .maybeSingle();
    if (target && target.active === false) {
      return { ok: false, usedLive: true, error: 'That person is no longer active.' };
    }
    const { data, error } = await supabase
      .from('tickets')
      .insert({
        org_id: profile.org_id,
        worker_id: input.workerId,
        issued_by: uid,
        category: input.category,
        title: input.title,
        summary: input.summary,
        severity: input.severity,
        status: 'open',
        branch_id: (target?.branch_id as string | null | undefined) ?? null,
        location: null,
      })
      .select('id')
      .single();

    if (error) return { ok: false, usedLive: true, error: error.message };

    const ticketId = data.id as string;
    const { error: evErr } = await supabase.from('ticket_events').insert({
      ticket_id: ticketId,
      actor_id: uid,
      kind: 'issued',
      note: `Assigned ${input.workerName} as concerned`,
    });
    if (evErr) console.warn('ticket issued event', evErr.message);

    void (async () => {
      try {
        await notifyUsers({
          userIds: [input.workerId],
          kind: 'ticket',
          title: 'Ticket assigned',
          body: input.title?.trim() || 'You have a new ticket.',
          data: { ticketId, type: 'ticket' },
        });
      } catch (err) {
        console.warn('ticket push', err);
      }
    })();

    return { ok: true, usedLive: true, id: ticketId };
  }

  const id = `t${Date.now()}`;
  const code = `#${180 + Math.floor(Math.random() * 20)}`;
  addTicket({
    id,
    title: input.title,
    workerName: input.workerName,
    workerId: input.workerId,
    status: 'open',
    severity: input.severity,
    category: input.category,
    openedAt: formatOpened(new Date().toISOString()),
    summary: input.summary,
    period: 'this_month',
    raisedBy: `${hr.name} · HR`,
    issuedBy: `${hr.name} · HR`,
    concerned: `${input.workerName}${input.workerRole ? ` · ${input.workerRole}` : ''}`,
    location: hrBranchName,
    workerStatus: 'Not yet responded',
    branchCode: hrBranchCode,
    age: 'Just now',
    code,
    timeline: [
      {
        label: `Issued by ${hr.name} · HR`,
        at: 'Just now',
        note: `Assigned ${input.workerName} as concerned`,
        tone: 'teal',
      },
    ],
  });
  return { ok: true, usedLive: false, id };
}

/**
 * HR/Admin only: mark a "came late" ticket as excused. The database closes the ticket and records who excused it
 * (SQL 050). A Manager, Branch Manager or the worker is refused by the database.
 */
export async function excuseLateTicket(id: string, note?: string): Promise<WriteResult> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const uid = await getAuthUserId();
    const { error } = await supabase
      .from('tickets')
      .update({ excused_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return { ok: false, usedLive: true, error: friendlyLoadError(error.message) };
    const { error: evErr } = await supabase.from('ticket_events').insert({
      ticket_id: id,
      actor_id: uid,
      kind: 'excuse',
      note: note?.trim() || 'Lateness excused',
    });
    if (evErr) console.warn('ticket_events insert', evErr.message);
    void notifyTicketParty(id, uid, 'resolve', note?.trim() || 'Lateness excused');
    return { ok: true, usedLive: true, id };
  }
  updateTicketStatus(id, 'resolved', { label: 'HR/Admin excused lateness', note: note?.trim() || 'Lateness excused' });
  return { ok: true, usedLive: false, id };
}

export type TicketActionKind = 'ack' | 'contest' | 'resolve' | 'uphold' | 'dismiss';

const ACTION_TO_STATUS: Record<TicketActionKind, TicketStatus> = {
  ack: 'acknowledged',
  contest: 'contested',
  resolve: 'resolved',
  uphold: 'resolved',
  dismiss: 'resolved',
};

const ACTION_LABEL: Record<TicketActionKind, string> = {
  ack: 'Worker acknowledged',
  contest: 'Worker contested',
  resolve: 'HR resolved',
  uphold: 'HR upheld concern',
  dismiss: 'HR dismissed contest',
};

type TixCache = { tickets?: TicketItem[]; rows?: TicketItem[] };

/**
 * Optimistic: show the new status + timeline entry in the cached lists (and so in the detail screen) before the server
 * answers. Returns an undo that restores the previous lists if the write fails.
 */
function applyTicketActionToCaches(id: string, status: TicketStatus, label: string, note: string): () => void {
  const keys = [TAB_KEYS.ticketsOrg, TAB_KEYS.ticketsWorker];
  const before = keys.map((k) => swrPeek<TixCache>(k, Number.MAX_SAFE_INTEGER)?.value);
  const patchList = (list?: TicketItem[]) =>
    list?.map((t) =>
      t.id === id
        ? {
            ...t,
            status,
            workerStatus: workerStatusFor(status, t.excused),
            closedAt: status === 'resolved' || status === 'acknowledged' ? formatOpened(new Date().toISOString()) : t.closedAt,
            timeline: [...t.timeline, { label, at: eventAt(new Date().toISOString()), note, tone: 'teal' as const }],
          }
        : t,
    );
  keys.forEach((k) =>
    swrUpdate<TixCache>(k, (cur) => ({
      ...cur,
      ...(cur.tickets ? { tickets: patchList(cur.tickets) } : {}),
      ...(cur.rows ? { rows: patchList(cur.rows) } : {}),
    })),
  );
  return () => keys.forEach((k, i) => {
    const prev = before[i];
    if (prev) swrUpdate<TixCache>(k, () => prev);
  });
}

/** Worker ack/contest → the HR who issued it; HR resolve/uphold/dismiss → the worker. */
async function notifyTicketParty(
  ticketId: string,
  actorId: string | null,
  kind: TicketActionKind,
  note: string,
): Promise<void> {
  try {
    const { text: noteText, path: photo } = splitNotePhoto(note);
    const { data } = await supabase
      .from('tickets')
      .select('worker_id, issued_by, title')
      .eq('id', ticketId)
      .maybeSingle();
    if (!data) return;
    const workerSide = kind === 'ack' || kind === 'contest';
    const target = workerSide ? (data.issued_by as string | null) : (data.worker_id as string | null);
    if (!target || target === actorId) return;
    const title = String(data.title ?? 'Ticket');
    await notifyUsers({
      userIds: [target],
      kind: 'ticket',
      title: ACTION_LABEL[kind],
      body: `${title}${noteText && noteText !== ACTION_LABEL[kind] ? ` — ${noteText}` : ''}${photo ? ' · photo attached' : ''}`,
      data: { ticketId, type: 'ticket', action: kind },
    });
  } catch (err) {
    console.warn('ticket action push', err);
  }
}

export async function applyTicketAction(
  id: string,
  kind: TicketActionKind,
  note?: string,
): Promise<WriteResult> {
  const status = ACTION_TO_STATUS[kind];
  const label = ACTION_LABEL[kind];
  const noteText = note?.trim() || label;

  if (supabaseConfigured && (await hasLiveSession())) {
    const uid = await getAuthUserId();
    const undo = applyTicketActionToCaches(id, status, label, noteText);
    const { data: changed, error } = await supabase.from('tickets').update({ status }).eq('id', id).select('id');
    if (error || !changed || changed.length === 0) {
      undo();
      return {
        ok: false,
        usedLive: true,
        error: error?.message ?? 'You are not allowed to change this ticket (or it was already updated).',
      };
    }

    const { error: evErr } = await supabase.from('ticket_events').insert({
      ticket_id: id,
      actor_id: uid,
      kind,
      note: noteText,
    });
    if (evErr) console.warn('ticket_events insert', evErr.message);

    void notifyTicketParty(id, uid, kind, noteText);

    return { ok: true, usedLive: true, id };
  }

  updateTicketStatus(id, status, { label, note: noteText });
  return { ok: true, usedLive: false, id };
}

export async function listMyComplaintsLive(): Promise<ComplaintItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const uid = await getAuthUserId();
  if (!uid) return null;

  const { data, error } = await supabase
    .from('complaints')
    .select(COMPLAINT_SELECT)
    .eq('from_id', uid)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('listMyComplaintsLive', error.message);
    throw new LoadFailure(error.message);
  }
  const rows = (data ?? []) as unknown as DbComplaint[];
  const names = await branchNameMapForIds(
    rows.flatMap((r) => [r.branch_id, r.from_profile?.branch_id]),
  );
  return rows.map((r) => mapComplaint(r, names));
}

export async function fetchComplaintLive(id: string): Promise<ComplaintItem | null> {
  if (!(await hasLiveSession())) return null;
  const { data, error } = await supabase
    .from('complaints')
    .select(COMPLAINT_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as DbComplaint;
  const names = await branchNameMapForIds([row.branch_id, row.from_profile?.branch_id]);
  return mapComplaint(row, names);
}

export async function resolveComplaintItem(id: string): Promise<{
  complaint: ComplaintItem | null;
  live: boolean;
}> {
  const live = await hasLiveSession();
  if (live) {
    const row = await fetchComplaintLive(id);
    // Live miss = empty, never Acme mock complaint.
    return { complaint: row, live: true };
  }
  return { complaint: getComplaint(id) ?? null, live: false };
}

export async function loadWorkerComplaintList(): Promise<{
  rows: ComplaintItem[];
  live: boolean;
  error?: string;
}> {
  return guardLoad(
    async () => {
      const liveRows = await listMyComplaintsLive();
      if (liveRows !== null) return { rows: liveRows, live: true };
      return { rows: workerComplaints(), live: false };
    },
    (error) => ({ rows: [], live: true, error }),
  );
}

export type CreateComplaintInput = {
  title: string;
  body: string;
  directedTo: ComplaintItem['directedTo'];
  /** Uploaded photos/videos (complaintMedia.ts). Only sent when non-empty. */
  attachments?: import('./complaintMedia').ComplaintAttachment[];
};

export async function createComplaint(input: CreateComplaintInput): Promise<WriteResult> {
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
    const { data, error } = await supabase
      .from('complaints')
      .insert({
        org_id: profile.org_id,
        from_id: uid,
        directed_to: input.directedTo,
        title: input.title,
        body: input.body,
        status: 'open',
        branch_id: profile.branch_id,
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      })
      .select('id')
      .single();
    if (error) return { ok: false, usedLive: true, error: friendlyAttachmentError(error.message) };

    void (async () => {
      try {
        const to = await listComplaintRecipientIds(uid, input.directedTo);
        if (!to.length) return;
        await notifyUsers({
          userIds: to,
          kind: 'ticket',
          title: 'New complaint',
          body: input.title?.trim() || 'A colleague sent a complaint.',
          data: { complaintId: data.id, type: 'complaint' },
        });
      } catch (err) {
        console.warn('complaint push', err);
      }
    })();

    return { ok: true, usedLive: true, id: data.id as string };
  }

  const id = `c-w-${Date.now()}`;
  addComplaint({
    id,
    title: input.title,
    fromName: worker.name,
    fromId: worker.workerId,
    status: 'open',
    submittedAt: formatSubmitted(new Date().toISOString()),
    body: input.body,
    directedTo: input.directedTo,
    code: `#C${Math.floor(20 + Math.random() * 70)}`,
    age: 'Just now',
    category: 'General',
    branchLabel: `Operations · ${hrBranchCode}`,
    statusLabel: 'New · Sent',
  });
  return { ok: true, usedLive: false, id };
}

export async function respondComplaintLive(
  id: string,
  response: string,
): Promise<WriteResult> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const { data: updated, error } = await supabase
      .from('complaints')
      .update({
        status: 'responded',
        response: response.trim(),
      })
      .eq('id', id)
      .select('id, from_id, title');
    if (error) return { ok: false, usedLive: true, error: error.message };
    if (!updated || updated.length === 0) {
      return { ok: false, usedLive: true, error: 'You cannot respond to this complaint.' };
    }
    const fromId = updated[0].from_id as string | null;
    if (fromId) {
      void notifyUsers({
        userIds: [fromId],
        kind: 'ticket',
        title: 'Complaint response',
        body: `Your complaint "${String(updated[0].title ?? '')}" received a response.`,
        data: { complaintId: id, type: 'complaint' },
      }).catch((err) => console.warn('complaint response push', err));
    }
    return { ok: true, usedLive: true, id };
  }
  respondToComplaint(id, response.trim());
  return { ok: true, usedLive: false, id };
}
