/**
 * In-memory store for the org's pick-lists: job roles, departments and branches.
 *
 * Why it exists: the Invite / Promote / Transfer / Notice pickers used to load these lists ONCE when their screen mounted.
 * Screens inside a stack stay mounted, so a picker opened before "Create department / Create role" showed the old (empty)
 * list for ever. Now every picker reads from this one store:
 *   - the cached list paints on the first frame (no spinner when something is cached)
 *   - any create / rename / delete (see orgCatalog.ts, structure.ts and the table watcher in supabase.ts) patches the list
 *     at once (optimistic) AND invalidates it, which makes every mounted picker refetch in the background
 *   - focus, app-foreground and realtime events also refetch (see useOrgCatalog)
 *
 * Pure TypeScript on purpose (no React Native imports): unit tested in scripts/test-org-catalog.mjs.
 */
export type CatalogKind = 'roles' | 'depts' | 'branches';
export const CATALOG_KINDS: CatalogKind[] = ['roles', 'depts', 'branches'];
export type CatalogItem = {
  id: string;
  name: string;
  /** Departments only (SQL 067): the one branch it belongs to. null/undefined = shared with every branch. */
  branchId?: string | null;
};

/** Departments a picker should offer for a branch: that branch's own plus shared ones. No branch chosen = all. */
export function deptsForBranch<T extends { branchId?: string | null }>(depts: T[], branchId: string | null | undefined): T[] {
  if (!branchId) return depts;
  return depts.filter((d) => !d.branchId || d.branchId === branchId);
}
export type CatalogFetch = { items: CatalogItem[]; live: boolean; error?: string };

export type CatalogEntry = {
  items: CatalogItem[];
  live: boolean;
  /** Last live load failed (the items shown are the previous ones, or [] when there were none). */
  error?: string;
  /** Version of the kind when the data was read: older than the current version = something was written since. */
  fetchedVersion: number;
  at: number;
};
export type CatalogPeek = CatalogEntry & { stale: boolean };
export type CatalogEvent = { type: 'invalidate' | 'change' | 'reset'; kinds: CatalogKind[] };

/** Table name -> list it feeds (used by the write watcher in supabase.ts). */
export const CATALOG_TABLES: Record<string, CatalogKind> = {
  org_roles: 'roles',
  departments: 'depts',
  branches: 'branches',
};

let entries: Partial<Record<CatalogKind, CatalogEntry>> = {};
const versions: Record<CatalogKind, number> = { roles: 0, depts: 0, branches: 0 };
let snapshot = 0;
let orgId: string | null = null;
const listeners = new Set<(e: CatalogEvent) => void>();
const inflight = new Map<CatalogKind, Promise<void>>();

function emit(type: CatalogEvent['type'], kinds: CatalogKind[]): void {
  snapshot += 1;
  for (const l of Array.from(listeners)) {
    try {
      l({ type, kinds });
    } catch {
      /* a listener must never break a write */
    }
  }
}

/** Changes on every update: for useSyncExternalStore. */
export function catalogSnapshot(): number {
  return snapshot;
}

/** Sum of the invalidation counters: lets other memos (orgLookups) know a pick-list was written. */
export function catalogWriteCount(): number {
  return versions.roles + versions.depts + versions.branches;
}

export function subscribeCatalog(fn: (e: CatalogEvent) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function catalogOrgId(): string | null {
  return orgId;
}

/** Tell the store which organisation the lists belong to; another organisation (or a new sign-in) never sees old lists. */
export function setCatalogOrg(next: string | null): void {
  if (next === orgId) return;
  const hadOther = orgId !== null && next !== null;
  orgId = next;
  if (hadOther || next === null) resetCatalog(false);
}

export function resetCatalog(clearOrg = true): void {
  entries = {};
  inflight.clear();
  if (clearOrg) orgId = null;
  for (const k of CATALOG_KINDS) versions[k] += 1;
  emit('reset', [...CATALOG_KINDS]);
}

export function peekCatalog(kind: CatalogKind): CatalogPeek | null {
  const e = entries[kind];
  if (!e) return null;
  return { ...e, stale: e.fetchedVersion !== versions[kind] || !!e.error };
}

/** Store a loaded list. `fetchedVersion` = versionOf(kind) when the request started (a write during the request keeps it stale). */
export function storeCatalog(kind: CatalogKind, res: CatalogFetch, fetchedVersion: number, now = Date.now()): void {
  const prev = entries[kind];
  if (res.error) {
    // never replace a good list with a failed load
    entries[kind] = prev
      ? { ...prev, error: res.error, at: now }
      : { items: [], live: res.live, error: res.error, fetchedVersion: -1, at: now };
  } else {
    entries[kind] = { items: sortByName(res.items), live: res.live, fetchedVersion, at: now };
  }
  emit('change', [kind]);
}

/** Fill from device storage after an app restart (only when nothing is in memory yet). Counts as stale. */
export function hydrateCatalog(kind: CatalogKind, res: { items: CatalogItem[]; live: boolean }): boolean {
  if (entries[kind]) return false;
  entries[kind] = { items: res.items, live: res.live, fetchedVersion: -1, at: 0 };
  emit('change', [kind]);
  return true;
}

export function catalogVersion(kind: CatalogKind): number {
  return versions[kind];
}

/** Something was written to this list: mark it stale and tell every mounted picker to refetch. */
export function invalidateCatalog(kinds: CatalogKind[] = CATALOG_KINDS): void {
  for (const k of kinds) versions[k] += 1;
  emit('invalidate', kinds);
}

/**
 * Optimistic local change (a create / rename / delete the app just did). Painted at once; the list stays stale, so the
 * background refetch that follows confirms it. No-op when the list is not cached yet (the refetch then loads it).
 */
export function patchCatalog(kind: CatalogKind, fn: (items: CatalogItem[]) => CatalogItem[]): boolean {
  const e = entries[kind];
  if (!e) return false;
  entries[kind] = { ...e, items: sortByName(fn(e.items)), fetchedVersion: -1 };
  emit('change', [kind]);
  return true;
}

export function sortByName(items: CatalogItem[]): CatalogItem[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function catalogAdded(kind: CatalogKind, item: CatalogItem): void {
  patchCatalog(kind, (items) => (items.some((i) => i.id === item.id) ? items : [...items, item]));
  invalidateCatalog([kind]);
}
export function catalogRenamed(kind: CatalogKind, id: string, name: string): void {
  patchCatalog(kind, (items) => items.map((i) => (i.id === id ? { ...i, name } : i)));
  invalidateCatalog([kind]);
}
export function catalogRemoved(kind: CatalogKind, id: string): void {
  patchCatalog(kind, (items) => items.filter((i) => i.id !== id));
  invalidateCatalog([kind]);
}

/**
 * Load one list. Concurrent callers share one request. If something was written while the request was running the
 * result is stored as stale and the list is loaded once more, so the final state always reflects the last write.
 */
export function refreshCatalogKind(kind: CatalogKind, fetcher: () => Promise<CatalogFetch>): Promise<void> {
  const running = inflight.get(kind);
  if (running) return running;
  const p = (async () => {
    try {
      for (let round = 0; round < 3; round += 1) {
        const v = versions[kind];
        let res: CatalogFetch;
        try {
          res = await fetcher();
        } catch (err) {
          res = { items: [], live: true, error: err instanceof Error ? err.message : 'Could not load' };
        }
        storeCatalog(kind, res, v);
        if (res.error || versions[kind] === v) break;
      }
    } finally {
      inflight.delete(kind);
    }
  })();
  inflight.set(kind, p);
  return p;
}

/**
 * Write watcher: wraps the query a write returns so that, when it settles, the matching list is invalidated.
 * (Invalidating when the write is *sent* is too early: a refetch could run before the row exists.)
 */
export function watchCatalogWrite(table: string, query: unknown): void {
  const kind = CATALOG_TABLES[table];
  if (!kind || !query || typeof (query as { then?: unknown }).then !== 'function') return;
  const q = query as { then: (a?: (v: unknown) => unknown, b?: (e: unknown) => unknown) => unknown };
  const orig = q.then.bind(q);
  q.then = (onFulfilled, onRejected) =>
    orig(
      (v: unknown) => {
        invalidateCatalog([kind]);
        return onFulfilled ? onFulfilled(v) : v;
      },
      (e: unknown) => {
        invalidateCatalog([kind]);
        if (onRejected) return onRejected(e);
        throw e;
      },
    );
}
