import { supabase, supabaseConfigured } from './supabase';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { LoadFailure, friendlyLoadError } from './loadError';
import { addDays, orgToday } from './orgTime';
import { normalizeHm, rangeError, durationMinutes } from './workLogTime';
import { swrFetch, swrUpdate } from '../utils/swrCache';
import type { BrowseCatalog, BrowsePerson } from './workLogBrowse';

export { minutesLabel } from './workLogTime';

/**
 * Work log (SQL 081 + 083): people write what they did, with the time it started and ended; managers read it.
 * Who may write / read is decided by the database (see supabase/migrations/081_work_log.sql); this file only asks.
 *
 * Speed: every list is cached (memory + device) under a key, painted on the first frame and refreshed behind it; the Home
 * card warms the cache; adding / editing / deleting an entry updates the screen and the cache before the server answers.
 */

export type WorkLogEntry = {
  id: string;
  userId: string;
  workDate: string; // YYYY-MM-DD in the company's time zone
  description: string;
  minutes: number | null;
  /** "HH:MM" company time. null on entries written before the time range was required. */
  startTime: string | null;
  endTime: string | null;
  createdAt: string;
  updatedAt: string;
  /** Filled for team reads. */
  authorName: string | null;
  authorRole: string | null;
  authorInitials: string | null;
  /** true while the server has not confirmed it yet (optimistic row). */
  pending?: boolean;
};

type Row = {
  id: string;
  user_id: string;
  work_date: string;
  description: string;
  minutes: number | null;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  updated_at: string;
  author?: { full_name: string | null; role: string | null; initials: string | null } | null;
};

const COLUMNS = 'id, user_id, work_date, description, minutes, start_time, end_time, created_at, updated_at';
export const MAX_DESCRIPTION = 2000;
/** Entries stay editable / deletable this long after they were written (matches the database policy). */
export const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export type WorkLogRange = 'today' | '7' | '30';
export type WorkLogScope = 'me' | 'team';
export const RANGE_DAYS: Record<WorkLogRange, number> = { today: 0, '7': 6, '30': 29 };

export const workLogKey = (scope: WorkLogScope, range: WorkLogRange) => `worklog.${scope}.${range}`;

/** Everyone except the CEO keeps a work log. */
export function canWriteWorkLog(role: string | null | undefined): boolean {
  return !!role && role !== 'ceo';
}

/** Roles that read other people's entries (the database narrows which people). */
export function canReadTeamWorkLog(role: string | null | undefined): boolean {
  return !!role && role !== 'worker';
}

export function isEditable(entry: Pick<WorkLogEntry, 'createdAt' | 'pending'>, now = Date.now()): boolean {
  if (entry.pending) return false;
  const at = Date.parse(entry.createdAt);
  return Number.isFinite(at) && now - at < EDIT_WINDOW_MS;
}

function toEntry(r: Row): WorkLogEntry {
  return {
    id: r.id,
    userId: r.user_id,
    workDate: String(r.work_date).slice(0, 10),
    description: r.description,
    minutes: r.minutes,
    startTime: normalizeHm(r.start_time),
    endTime: normalizeHm(r.end_time),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    authorName: r.author?.full_name ?? null,
    authorRole: r.author?.role ?? null,
    authorInitials: r.author?.initials ?? null,
  };
}

export type WorkLogResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function friendlyWorkLogError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : (raw as { message?: string } | null)?.message ?? '';
  if (/CEO does not keep/i.test(msg)) return 'The CEO reads the work log but does not write one.';
  if (/Choose when the work started/i.test(msg)) return 'Choose when you started and when you finished.';
  if (/end time must be after/i.test(msg)) return 'The finish time must be after the start time.';
  if (/end time cannot be in the future/i.test(msg)) return 'The finish time cannot be later than now.';
  if (/work_logs_description_len|check constraint/i.test(msg)) return 'Write a short description (1 to 2000 characters).';
  if (/row-level security|permission denied/i.test(msg)) return 'You can no longer change this entry. Entries lock 24 hours after they are written.';
  return friendlyLoadError(msg);
}

export type WorkLogInput = { description: string; startTime: string; endTime: string };

function checkInput(i: WorkLogInput, nowHm?: string | null): string | null {
  const text = i.description.trim();
  if (!text) return 'Write what you did first.';
  if (text.length > MAX_DESCRIPTION) return `Keep it under ${MAX_DESCRIPTION} characters.`;
  return rangeError(i.startTime, i.endTime, nowHm);
}

/** Add an entry for today. The screen shows it at once (see patchWorkLogCaches); this confirms it with the server. */
export async function addWorkLog(i: WorkLogInput, nowHm?: string | null): Promise<WorkLogResult<WorkLogEntry>> {
  const bad = checkInput(i, nowHm);
  if (bad) return { ok: false, error: bad };
  if (!supabaseConfigured || !(await hasLiveSession())) return { ok: false, error: 'Sign in to keep a work log.' };
  const me = await getMyProfile();
  if (!canWriteWorkLog(me?.role)) return { ok: false, error: 'The CEO reads the work log but does not write one.' };
  const { data, error } = await supabase
    .from('work_logs')
    .insert({ description: i.description.trim(), start_time: i.startTime, end_time: i.endTime })
    .select(COLUMNS)
    .single();
  if (error || !data) return { ok: false, error: friendlyWorkLogError(error) };
  return { ok: true, value: toEntry(data as Row) };
}

export async function updateWorkLog(id: string, i: WorkLogInput, nowHm?: string | null): Promise<WorkLogResult<WorkLogEntry>> {
  const bad = checkInput(i, nowHm);
  if (bad) return { ok: false, error: bad };
  const { data, error } = await supabase
    .from('work_logs')
    .update({ description: i.description.trim(), start_time: i.startTime, end_time: i.endTime })
    .eq('id', id)
    .select(COLUMNS);
  if (error) return { ok: false, error: friendlyWorkLogError(error) };
  if (!data || data.length === 0) return { ok: false, error: 'This entry is locked (24 hours after writing) or no longer exists.' };
  return { ok: true, value: toEntry(data[0] as Row) };
}

export async function deleteWorkLog(id: string): Promise<WorkLogResult<true>> {
  const { data, error } = await supabase.from('work_logs').delete().eq('id', id).select('id');
  if (error) return { ok: false, error: friendlyWorkLogError(error) };
  if (!data || data.length === 0) return { ok: false, error: 'This entry is locked (24 hours after writing) or no longer exists.' };
  return { ok: true, value: true };
}

/** What the screen needs to paint a pending row before the server answers. */
export function optimisticEntry(userId: string, i: WorkLogInput, tz?: string): WorkLogEntry {
  const now = new Date().toISOString();
  return {
    id: `tmp-${Date.now()}`,
    userId,
    workDate: orgToday(tz),
    description: i.description.trim(),
    minutes: durationMinutes(i.startTime, i.endTime),
    startTime: i.startTime,
    endTime: i.endTime,
    createdAt: now,
    updatedAt: now,
    authorName: null,
    authorRole: null,
    authorInitials: null,
    pending: true,
  };
}

export type WorkLogLoad = { rows: WorkLogEntry[]; error: string | null; truncated: boolean };
const PAGE = 400;

/**
 * Read entries between two company-local days (inclusive).
 * scope 'me'   = only my own entries.
 * scope 'team' = everyone the database lets me read, except me (the people under me).
 */
export async function loadWorkLogs(opts: { range: WorkLogRange; scope: WorkLogScope }): Promise<WorkLogLoad> {
  try {
    if (!supabaseConfigured || !(await hasLiveSession())) return { rows: [], error: null, truncated: false };
    const uid = await getAuthUserId();
    if (!uid) return { rows: [], error: 'Sign in again to see the work log.', truncated: false };
    const today = orgToday();
    let q = supabase
      .from('work_logs')
      .select(`${COLUMNS}, author:profiles!work_logs_user_id_fkey(full_name, role, initials)`)
      .gte('work_date', addDays(today, -RANGE_DAYS[opts.range]))
      .lte('work_date', today)
      .order('work_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(PAGE + 1);
    q = opts.scope === 'me' ? q.eq('user_id', uid) : q.neq('user_id', uid);
    const { data, error } = await q;
    if (error) throw new LoadFailure(error.message);
    const all = (data ?? []) as unknown as Row[];
    return { rows: all.slice(0, PAGE).map(toEntry), error: null, truncated: all.length > PAGE };
  } catch (e) {
    return { rows: [], error: friendlyLoadError(e), truncated: false };
  }
}

export type WorkLogPeople = { people: BrowsePerson[]; catalog: BrowseCatalog; error: string | null };
export const WORKLOG_PEOPLE_KEY = 'worklog.people';

/**
 * The people whose work log I may read, with their branch and department (SQL 092). Used to browse
 * branch -> department -> person -> entries. A server without SQL 092 gives an empty list and the screen falls back to the entries.
 */
export async function loadWorkLogPeople(): Promise<WorkLogPeople> {
  const empty: WorkLogPeople = { people: [], catalog: { branches: {}, depts: {} }, error: null };
  try {
    if (!supabaseConfigured || !(await hasLiveSession())) return empty;
    const { data, error } = await supabase.rpc('work_log_people');
    if (error) {
      if (/could not find the function|schema cache/i.test(error.message)) return empty;
      throw new LoadFailure(error.message);
    }
    const rows = (Array.isArray(data) ? data : []) as {
      id: string; full_name: string | null; initials: string | null; role: string | null;
      branch_id: string | null; branch_name: string | null; dept_id: string | null; dept_name: string | null;
    }[];
    const catalog: BrowseCatalog = { branches: {}, depts: {} };
    const people: BrowsePerson[] = rows.map((r) => {
      if (r.branch_id && r.branch_name) catalog.branches[r.branch_id] = r.branch_name;
      if (r.dept_id && r.dept_name) catalog.depts[r.dept_id] = r.dept_name;
      const name = r.full_name?.trim() || 'Team member';
      return { id: r.id, name, initials: r.initials?.trim() || name.slice(0, 2).toUpperCase(), role: r.role, branchId: r.branch_id, deptId: r.dept_id };
    });
    return { people, catalog, error: null };
  } catch (e) {
    return { ...empty, error: friendlyLoadError(e) };
  }
}

/** Apply a local change to every cached "my entries" list so the next open (any range) already shows it. */
export function patchWorkLogCaches(fn: (rows: WorkLogEntry[]) => WorkLogEntry[]): void {
  for (const range of ['today', '7', '30'] as WorkLogRange[]) {
    swrUpdate<WorkLogLoad>(workLogKey('me', range), (cur) => ({ ...cur, rows: fn(cur.rows) }));
  }
}

/**
 * Warm the cache from Home so the work log opens with its entries on the first frame.
 * Safe to call often: swrFetch shares one request and skips nothing the screen still needs.
 */
export function prefetchWorkLogs(role: string | null | undefined): void {
  try {
    if (canReadTeamWorkLog(role)) void swrFetch(WORKLOG_PEOPLE_KEY, loadWorkLogPeople);
    if (canWriteWorkLog(role)) void swrFetch(workLogKey('me', 'today'), () => loadWorkLogs({ range: 'today', scope: 'me' }));
    if (canReadTeamWorkLog(role)) void swrFetch(workLogKey('team', 'today'), () => loadWorkLogs({ range: 'today', scope: 'team' }));
  } catch {
    /* warming is best effort */
  }
}
