import type { ComplaintItem, RequestItem, TicketItem } from '../data/mock';
import { swrPeek } from '../utils/swrCache';
import { TAB_KEYS, TEAM_ROLES, teamDirKey } from './tabKeys';
import type { OrgPerson } from './people';

/**
 * Instant lookups into the lists that are already cached (memory first, filled from device storage at start-up).
 * Detail screens use these to paint the row the user just tapped on the very first frame; the real fetch then
 * refines it in the background. All of them return null when nothing is cached (then the screen loads normally).
 */

type ReqList = { rows?: RequestItem[] };
type TixList = { tickets?: TicketItem[]; rows?: TicketItem[] };
type TeamDir = { people?: OrgPerson[] };
type HrPeople = { people?: OrgPerson[] };

export function peekRequest(id: string): RequestItem | null {
  for (const key of [TAB_KEYS.requestsOrg, TAB_KEYS.requestsWorker]) {
    const hit = swrPeek<ReqList>(key, Number.MAX_SAFE_INTEGER);
    const row = hit?.value?.rows?.find((r) => r.id === id);
    if (row) return row;
  }
  return null;
}

export function peekTicket(id: string): TicketItem | null {
  for (const key of [TAB_KEYS.ticketsOrg, TAB_KEYS.ticketsWorker]) {
    const hit = swrPeek<TixList>(key, Number.MAX_SAFE_INTEGER);
    const list = hit?.value?.tickets ?? hit?.value?.rows;
    const row = list?.find((t) => t.id === id);
    if (row) return row;
  }
  return null;
}

export function peekPerson(id: string): OrgPerson | null {
  const keys = [TAB_KEYS.peopleHr, ...TEAM_ROLES.map((r) => teamDirKey(r))];
  for (const key of keys) {
    const hit = swrPeek<TeamDir | HrPeople>(key, Number.MAX_SAFE_INTEGER);
    const row = hit?.value?.people?.find((p) => p.id === id);
    if (row) return row;
  }
  return null;
}

/** A complaint from the cached ticket tab (managers) or the worker's own complaint list. */
export function peekComplaint(id: string): ComplaintItem | null {
  const org = swrPeek<{ complaints?: ComplaintItem[] }>(TAB_KEYS.ticketsOrg, Number.MAX_SAFE_INTEGER);
  const a = org?.value?.complaints?.find((c) => c.id === id);
  if (a) return a;
  const mine = swrPeek<{ rows?: ComplaintItem[] }>('complaints.worker', Number.MAX_SAFE_INTEGER);
  return mine?.value?.rows?.find((c) => c.id === id) ?? null;
}
