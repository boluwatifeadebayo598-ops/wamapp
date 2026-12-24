import {
  getRemotePending,
  hrRemotePending,
  remotePending,
  type RequestStatus,
} from '../data/mock';
import { decideRequestLive, fetchRequestLive, listOrgRequestsLive, type WriteResult } from './requests';
import { hasLiveSession } from './session';
import { guardLoad } from './loadError';

/** Remotes UI is backed by these request types (no separate remotes table). */
export const REMOTE_REQUEST_TYPES = ['Remote day', 'Lateness', 'Home location'] as const;

export type RemotePendingItem = {
  id: string;
  workerName: string;
  workerId: string;
  label: string;
  address: string;
  coords: { lat: number; lng: number } | null;
  submittedAt: string;
  note: string;
  status: RequestStatus;
  type: string;
};

function isRemoteType(type: string): boolean {
  const t = type.trim().toLowerCase();
  return (REMOTE_REQUEST_TYPES as readonly string[]).some((x) => x.toLowerCase() === t);
}

/** Best-effort parse of "lat, lng" from free-text detail. */
function parseCoords(detail: string): { lat: number; lng: number } | null {
  const m = detail.match(/(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function remoteFromRequest(r: {
  id: string;
  type: string;
  workerName: string;
  workerId: string;
  status: RequestStatus;
  submittedAt: string;
  detail: string;
  dates?: string;
  responseNote?: string;
}): RemotePendingItem {
  const address = r.detail?.trim() || r.dates?.trim() || 'No location detail';
  return {
    id: r.id,
    workerName: r.workerName,
    workerId: r.workerId,
    label: r.type,
    address,
    coords: parseCoords(r.detail ?? ''),
    submittedAt: r.submittedAt,
    note: r.responseNote?.trim() || r.dates?.trim() || '',
    status: r.status,
    type: r.type,
  };
}

function mockToItem(
  r: (typeof remotePending)[number],
  status: RequestStatus = 'pending',
): RemotePendingItem {
  return {
    id: r.id,
    workerName: r.workerName,
    workerId: r.workerId,
    label: r.label,
    address: r.address,
    coords: r.coords,
    submittedAt: r.submittedAt,
    note: r.note,
    status,
    type: 'Remote day',
  };
}

export async function loadRemoteList(opts?: {
  /** HR branch-scoped mock filter when offline. */
  hrScoped?: boolean;
}): Promise<{ rows: RemotePendingItem[]; live: boolean; error?: string }> {
  return guardLoad(
    async () => {
      const liveRows = await listOrgRequestsLive();
      if (liveRows !== null) {
        const rows = liveRows.filter((r) => isRemoteType(r.type)).map((r) => remoteFromRequest(r));
        return { rows, live: true };
      }
      const raw = opts?.hrScoped ? hrRemotePending() : remotePending;
      return { rows: raw.map((r) => mockToItem(r)), live: false };
    },
    (error) => ({ rows: [], live: true, error }),
  );
}

export async function resolveRemote(id: string): Promise<{
  item: RemotePendingItem | null;
  live: boolean;
}> {
  const live = await hasLiveSession();
  if (live) {
    // One row by id (not the whole org list). Live miss = empty, never Acme mock remote.
    const row = await fetchRequestLive(id);
    return { item: row && isRemoteType(row.type) ? remoteFromRequest(row) : null, live: true };
  }
  const mock = getRemotePending(id);
  return { item: mock ? mockToItem(mock) : null, live: false };
}

export async function decideRemoteLive(
  id: string,
  status: 'approved' | 'rejected',
  responseNote?: string,
  known?: { workerId: string; type: string },
): Promise<WriteResult> {
  return decideRequestLive(id, status, responseNote, known);
}

/** Count pending remote/lateness requests for live dashboard badges. */
export async function countPendingRemotesLive(): Promise<number> {
  const { rows, live } = await loadRemoteList();
  if (!live) return rows.filter((r) => r.status === 'pending').length;
  return rows.filter((r) => r.status === 'pending').length;
}
