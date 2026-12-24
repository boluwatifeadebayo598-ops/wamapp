import { listDirectoryPeople, loadChatList } from './chat';
import { prefetchChats } from './chatThread';
import { listPendingOrgInvites } from './invites';
import { listOrgPeople, loadTeamDirectory, type TeamManagerRole } from './people';
import { loadHrRequestList, loadWorkerRequestList } from './requests';
import { getMyProfile, hasLiveSession } from './session';
import { loadHrTicketList, loadWorkerTicketList } from './tickets';
import { swrFetch, swrHydrate, swrPeek } from '../utils/swrCache';
import { perfLog, perfNow } from '../utils/perf';
import { loadHomeDashboard, type DashboardRole } from './dashboard';
import { loadDisplayMe } from './me';
import { loadAttendanceWindow } from './attendanceRecords';
import { loadNotificationsBundle } from './notifications';
import { TAB_KEYS, teamDirKey } from './tabKeys';
import { listBranchesForLocations } from './structure';
import { hydrateCatalogFromDevice, syncCatalog } from './orgCatalogSync';

/**
 * One place that names every tab list: the SWR cache key and the loader. Screens use these with useSwrFocus,
 * and prefetchTabData() runs the same loaders after login so the tabs are already filled when first opened.
 */
export { TAB_KEYS } from './tabKeys';

/** HR People tab: directory of the HR person's branch + pending invites, fetched in parallel. */
export async function loadHrPeopleBundle() {
  const profile = await getMyProfile();
  const branchScope = profile?.branch_id ?? undefined;
  const [people, pending] = await Promise.all([
    listOrgPeople({ branchId: branchScope }),
    listPendingOrgInvites({ branchId: branchScope ?? null }),
  ]);
  return { people: people.people, live: people.live, error: people.error ?? pending.error, pending };
}

const MANAGER_TEAM_ROLES: TeamManagerRole[] = ['hod', 'branch', 'state', 'regional', 'national', 'ceo'];

/** Keys a role's tabs read: hydrated from device storage in one go so the first tab open paints synchronously. */
export function tabKeysForRole(role: string): string[] {
  const keys: string[] = [TAB_KEYS.attendanceWindow, TAB_KEYS.notifications, TAB_KEYS.chats, TAB_KEYS.homeDash(role), TAB_KEYS.homeMe, TAB_KEYS.schedule, TAB_KEYS.generalMembers];
  if (role === 'worker') {
    keys.push(TAB_KEYS.requestsWorker, TAB_KEYS.ticketsWorker);
  } else {
    keys.push(TAB_KEYS.requestsOrg, TAB_KEYS.ticketsOrg);
    if (role === 'hr') keys.push(TAB_KEYS.peopleHr);
    if (role === 'ceo') keys.push(TAB_KEYS.locations);
    if ((MANAGER_TEAM_ROLES as string[]).includes(role)) keys.push(teamDirKey(role));
  }
  return keys;
}

const lastPrefetch = new Map<string, number>();

/**
 * After sign-in / first home paint / every Home focus: fill the caches for the tabs this role has.
 *  - device storage is read into memory first (cold start), so tabs open with data on the first frame
 *  - everything then runs in parallel; keys whose memory copy is still fresh are skipped
 *  - failures are ignored (the screen will simply load normally when opened)
 * `minGapMs` throttles repeated calls (Home focus) so tab switching never causes request storms.
 */
export async function prefetchTabData(role: string, opts?: { minGapMs?: number }): Promise<void> {
  const gap = opts?.minGapMs ?? 0;
  const now = Date.now();
  if (gap && now - (lastPrefetch.get(role) ?? 0) < gap) return;
  lastPrefetch.set(role, now);
  if (!(await hasLiveSession())) return;
  const t0 = perfNow();
  await swrHydrate(tabKeysForRole(role));
  perfLog(`prefetch.${role}`, 'hydrate(device→memory)', t0);

  const jobs: Promise<unknown>[] = [];
  const add = (key: string, load: () => Promise<unknown>, staleMs?: number) => {
    if (swrPeek(key, staleMs)?.fresh) return;
    jobs.push(swrFetch(key, load).catch(() => undefined));
  };

  add(TAB_KEYS.homeDash(role), () => loadHomeDashboard(role as DashboardRole), 20_000);
  add(TAB_KEYS.chats, async () => {
    const r = await loadChatList();
    if (r.live && !r.error) prefetchChats(r.threads);
    return r;
  });
  add(TAB_KEYS.attendanceWindow, loadAttendanceWindow, 60_000);
  add(TAB_KEYS.notifications, loadNotificationsBundle, 10_000);
  add('chat.dir.d', () => listDirectoryPeople({ forGroup: false }), 60_000);
  add(TAB_KEYS.generalMembers, () => listOrgPeople({ scopeAll: true }), 120_000);

  if (role === 'worker') {
    add(TAB_KEYS.requestsWorker, loadWorkerRequestList);
    add(TAB_KEYS.ticketsWorker, loadWorkerTicketList);
  } else {
    // roles / departments / branches for the Invite, Transfer and Promote pickers: the pickers then open filled
    jobs.push(hydrateCatalogFromDevice().then(() => syncCatalog()).catch(() => undefined));
    add(TAB_KEYS.requestsOrg, loadHrRequestList);
    add(TAB_KEYS.ticketsOrg, loadHrTicketList);
    if (role === 'hr') add(TAB_KEYS.peopleHr, loadHrPeopleBundle);
    if (role === 'ceo') add(TAB_KEYS.locations, listBranchesForLocations, 120_000);
    if ((MANAGER_TEAM_ROLES as string[]).includes(role)) {
      add(teamDirKey(role), () => loadTeamDirectory(role as TeamManagerRole));
    }
  }
  await Promise.all(jobs);
  perfLog(`prefetch.${role}`, 'all tabs filled', t0);
}
