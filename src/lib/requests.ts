import type { RequestItem, RequestStatus } from '../data/mock';
import { friendlyAttachmentError, type ComplaintAttachment } from './complaintMedia';
import { orgDateTime } from './orgTime';
import {
  addRequest,
  cancelRequest,
  getRequest,
  hrRequests,
  updateRequestStatus,
  worker,
  workerRequests,
} from '../data/mock';
import { supabase, supabaseConfigured } from './supabase';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { listRequestNotifyIds, notifyUsers } from './push';
import { loadScopeCtx, personInScope } from './scope';
import { guardLoad, LoadFailure } from './loadError';
import { swrUpdate } from '../utils/swrCache';
import { TAB_KEYS } from './tabKeys';
import { orgBranchNameMap } from './orgLookups';

type ReqListCache = { rows: RequestItem[] };

/** Optimistic: reflect a decision in the cached lists right away (lists and detail show it before the server answers). */
export function applyRequestDecisionToCaches(id: string, status: RequestStatus, responseNote?: string): void {
  const patch = (cur: ReqListCache): ReqListCache => ({
    ...cur,
    rows: cur.rows.map((r) =>
      r.id === id ? { ...r, status, responseNote: responseNote?.trim() || r.responseNote } : r,
    ),
  });
  swrUpdate<ReqListCache>(TAB_KEYS.requestsOrg, patch);
  swrUpdate<ReqListCache>(TAB_KEYS.requestsWorker, patch);
  // Remote / Home location queues (HR and CEO) are built from the same requests.
  const patchRemote = (cur: { rows: { id: string; status: RequestStatus }[] }) => ({
    ...cur,
    rows: cur.rows.map((r) => (r.id === id ? { ...r, status } : r)),
  });
  swrUpdate('remotes.hr', patchRemote);
  swrUpdate('remotes.ceo', patchRemote);
}

/** Optimistic: a request the worker just created / cancelled shows in the cached list straight away. */
export function addRequestToCaches(item: RequestItem): void {
  swrUpdate<ReqListCache>(TAB_KEYS.requestsWorker, (cur) => ({ ...cur, rows: [item, ...cur.rows.filter((r) => r.id !== item.id)] }));
}

export function removeRequestFromCaches(id: string): void {
  const patch = (cur: ReqListCache): ReqListCache => ({ ...cur, rows: cur.rows.filter((r) => r.id !== id) });
  swrUpdate<ReqListCache>(TAB_KEYS.requestsWorker, patch);
  swrUpdate<ReqListCache>(TAB_KEYS.requestsOrg, patch);
}

type DbRequest = {
  id: string;
  org_id: string;
  worker_id: string;
  type: string;
  status: RequestStatus;
  detail: string | null;
  dates: string | null;
  response_note: string | null;
  created_at: string;
  worker?: {
    full_name: string | null;
    initials: string | null;
    branch_id: string | null;
    dept_id?: string | null;
  } | null;
};

function formatSubmitted(iso: string): string {
  return orgDateTime(iso) ?? iso; // company time (SQL 063)
}

function mapRow(
  row: DbRequest,
  fallbackName?: string,
  branchNames?: Record<string, string>,
): RequestItem {
  const name =
    row.worker?.full_name?.trim() ||
    fallbackName ||
    'Worker';
  const branchId = row.worker?.branch_id ? String(row.worker.branch_id) : undefined;
  const branchLabel =
    branchId && branchNames && branchNames[branchId]
      ? branchNames[branchId]
      : undefined;
  return {
    id: row.id,
    type: row.type,
    workerName: name,
    workerId: row.worker_id,
    status: row.status,
    submittedAt: formatSubmitted(row.created_at),
    detail: row.detail ?? '',
    dates: row.dates ?? undefined,
    responseNote: row.response_note ?? undefined,
    // Live: prefer branches.name; never show raw UUID / invent Ikeja.
    branch: branchLabel,
    period: 'this_month',
  };
}

const orgBranchNames = orgBranchNameMap;

const SELECT_WITH_WORKER =
  'id, org_id, worker_id, type, status, detail, dates, response_note, created_at, worker:profiles!worker_id(full_name, initials, branch_id, dept_id)';

/** Live worker list, or null to use mock. */
export async function listMyRequestsLive(): Promise<RequestItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const uid = await getAuthUserId();
  if (!uid) return null;

  const profile = await getMyProfile();
  const [{ data, error }, names] = await Promise.all([
    supabase
      .from('requests')
      .select(SELECT_WITH_WORKER)
      .eq('worker_id', uid)
      .order('created_at', { ascending: false }),
    profile?.org_id ? orgBranchNames(profile.org_id) : Promise.resolve({} as Record<string, string>),
  ]);

  if (error) {
    console.warn('listMyRequestsLive', error.message);
    throw new LoadFailure(error.message);
  }
  const rows = (data ?? []) as unknown as DbRequest[];
  return rows.map((r) => mapRow(r, undefined, names));
}

/** Live org requests for HR, or null to use mock. */
export async function listOrgRequestsLive(): Promise<RequestItem[] | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];

  // Query and scope context are independent: run them together instead of one after the other.
  const [{ data, error }, ctx, names] = await Promise.all([
    supabase
      .from('requests')
      .select(SELECT_WITH_WORKER)
      .eq('org_id', profile.org_id)
      .order('created_at', { ascending: false }),
    loadScopeCtx(profile),
    orgBranchNames(profile.org_id),
  ]);

  if (error) {
    console.warn('listOrgRequestsLive', error.message);
    throw new LoadFailure(error.message);
  }
  // RLS (035) already limits rows to the caller's branch / dept / geo scope; filter again here
  // so lists stay correct on databases where 035 has not been applied yet.
  const rows = ((data ?? []) as unknown as DbRequest[]).filter((r) =>
    personInScope(ctx, {
      id: r.worker_id,
      branchId: r.worker?.branch_id ?? null,
      deptId: r.worker?.dept_id ?? null,
    }),
  );
  return rows.map((r) => mapRow(r, undefined, names));
}

export async function fetchRequestLive(id: string): Promise<RequestItem | null> {
  if (!(await hasLiveSession())) return null;
  const profile = await getMyProfile();
  // The row and the branch names are independent: one round trip instead of two.
  const [{ data, error }, names] = await Promise.all([
    supabase.from('requests').select(SELECT_WITH_WORKER).eq('id', id).maybeSingle(),
    profile?.org_id ? orgBranchNames(profile.org_id) : Promise.resolve({} as Record<string, string>),
  ]);
  if (error || !data) return null;
  return mapRow(data as unknown as DbRequest, undefined, names);
}

/** Prefer live row, else mock. */
export async function resolveRequest(id: string): Promise<{
  request: RequestItem | null;
  live: boolean;
}> {
  const live = await hasLiveSession();
  if (live) {
    const row = await fetchRequestLive(id);
    // Live miss = empty, never Acme mock request.
    return { request: row, live: true };
  }
  return { request: getRequest(id) ?? null, live: false };
}

export async function loadWorkerRequestList(): Promise<{
  rows: RequestItem[];
  live: boolean;
  /** Set when the live query failed (rows is then empty): show an error + Retry, not an empty list. */
  error?: string;
}> {
  return guardLoad(
    async () => {
      const liveRows = await listMyRequestsLive();
      if (liveRows !== null) return { rows: liveRows, live: true };
      return { rows: workerRequests(), live: false };
    },
    (error) => ({ rows: [], live: true, error }),
  );
}

export async function loadHrRequestList(): Promise<{
  rows: RequestItem[];
  live: boolean;
  error?: string;
}> {
  return guardLoad(
    async () => {
      const liveRows = await listOrgRequestsLive();
      if (liveRows !== null) return { rows: liveRows, live: true };
      return { rows: hrRequests(), live: false };
    },
    (error) => ({ rows: [], live: true, error }),
  );
}

export type CreateRequestInput = {
  type: RequestItem['type'];
  detail: string;
  dates?: string;
  /** Uploaded photos/videos (complaintMedia.ts, owner 'request'). Only sent when non-empty (SQL 078). */
  attachments?: ComplaintAttachment[];
};

export type WriteResult = {
  ok: boolean;
  id?: string;
  usedLive: boolean;
  error?: string;
};

export async function createWorkerRequest(input: CreateRequestInput): Promise<WriteResult> {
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
      .from('requests')
      .insert({
        org_id: profile.org_id,
        worker_id: uid,
        type: input.type,
        status: 'pending',
        detail: input.detail,
        dates: input.dates ?? null,
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      })
      .select('id')
      .single();
    if (error) return { ok: false, usedLive: true, error: friendlyAttachmentError(error.message, 'request') };

    addRequestToCaches({
      id: data.id as string,
      type: input.type,
      workerName: profile.full_name?.trim() || 'Me',
      workerId: uid,
      status: 'pending',
      submittedAt: formatSubmitted(new Date().toISOString()),
      detail: input.detail,
      dates: input.dates,
      period: 'this_month',
    });

    void (async () => {
      try {
        const hrs = await listRequestNotifyIds(uid);
        if (!hrs.length) return;
        const who = profile.full_name?.trim() || 'A worker';
        await notifyUsers({
          userIds: hrs,
          kind: 'request',
          title: 'New request',
          body: `${who} submitted a ${input.type} request.`,
          data: { requestId: data.id, type: 'request' },
        });
      } catch (err) {
        console.warn('request push', err);
      }
    })();

    return { ok: true, usedLive: true, id: data.id as string };
  }

  const id = `r-w-${Date.now()}`;
  addRequest({
    id,
    type: input.type,
    workerName: worker.name,
    workerId: worker.workerId,
    status: 'pending',
    submittedAt: formatSubmitted(new Date().toISOString()),
    detail: input.detail,
    dates: input.dates,
    branch: worker.branchName,
    period: 'this_month',
  });
  return { ok: true, usedLive: false, id };
}

export async function decideRequestLive(
  id: string,
  status: 'approved' | 'rejected',
  responseNote?: string,
  /** What the screen already knows about the request: lets us skip the extra read (one round trip instead of two). */
  known?: { workerId: string; type: string },
): Promise<WriteResult> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    if (profile?.role !== 'hr' && profile?.role !== 'ceo') {
      return {
        ok: false,
        usedLive: true,
        error: 'Only HR (or the CEO) can approve or reject requests.',
      };
    }
    // The screen usually already knows who the requester is (list row); only read it when it does not.
    let target = known;
    if (!target) {
      const { data: existing, error: fetchErr } = await supabase
        .from('requests')
        .select('id, worker_id, type, status')
        .eq('id', id)
        .maybeSingle();
      if (fetchErr) return { ok: false, usedLive: true, error: fetchErr.message };
      if (!existing) return { ok: false, usedLive: true, error: 'Request not found.' };
      target = { workerId: existing.worker_id as string, type: String(existing.type || 'request') };
    }
    if (target.workerId === profile.id) {
      return {
        ok: false,
        usedLive: true,
        error: 'You cannot decide your own request. Ask another approver.',
      };
    }

    const { data: updated, error } = await supabase
      .from('requests')
      .update({
        status,
        response_note: responseNote?.trim() || null,
      })
      .eq('id', id)
      .eq('status', 'pending')
      .select('id, worker_id, type');
    if (error) return { ok: false, usedLive: true, error: error.message };
    if (!updated || updated.length === 0) {
      return {
        ok: false,
        usedLive: true,
        error: 'This request was already decided, or it is outside your branch.',
      };
    }
    const existing = { worker_id: (updated[0].worker_id as string) ?? target.workerId, type: (updated[0].type as string) ?? target.type };

    const workerId = existing.worker_id as string | null;
    if (workerId) {
      void (async () => {
        try {
          const verb = status === 'approved' ? 'approved' : 'rejected';
          const typeLabel = String(existing.type || 'request');
          const note = responseNote?.trim();
          await notifyUsers({
            userIds: [workerId],
            kind: 'request',
            title: status === 'approved' ? 'Request approved' : 'Request rejected',
            body: note
              ? `Your ${typeLabel} request was ${verb}: ${note}`
              : `Your ${typeLabel} request was ${verb}.`,
            data: { requestId: id, type: 'request', status },
          });
        } catch (err) {
          console.warn('request decision push', err);
        }
      })();
    }

    return { ok: true, usedLive: true, id };
  }

  updateRequestStatus(id, status, responseNote);
  return { ok: true, usedLive: false, id };
}

export async function cancelRequestLive(id: string): Promise<WriteResult> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const uid = await getAuthUserId();
    const { error } = await supabase
      .from('requests')
      .delete()
      .eq('id', id)
      .eq('worker_id', uid ?? '')
      .eq('status', 'pending');
    if (error) return { ok: false, usedLive: true, error: error.message };
    return { ok: true, usedLive: true, id };
  }

  cancelRequest(id);
  return { ok: true, usedLive: false, id };
}
