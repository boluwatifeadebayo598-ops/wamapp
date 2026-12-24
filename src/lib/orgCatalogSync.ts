/**
 * Loads the org's pick-lists (job roles, departments, branches) into orgCatalogStore and keeps them fresh:
 * background refetch on demand, device-storage copy for the next app start, and a realtime subscription.
 * Screens do not call this directly: use the useOrgCatalog() hook.
 */
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import { listOrgRoles } from './orgCatalog';
import { listOrgBranches, listOrgDepartments, listOrgJobTitles } from './people';
import {
  CATALOG_KINDS,
  hydrateCatalog,
  invalidateCatalog,
  peekCatalog,
  refreshCatalogKind,
  setCatalogOrg,
  type CatalogFetch,
  type CatalogKind,
} from './orgCatalogStore';
import { swrReadPersisted, swrSet } from '../utils/swrCache';

const KEY = (k: CatalogKind) => `org.catalog.${k}`;

async function fetchKind(kind: CatalogKind): Promise<CatalogFetch> {
  if (kind === 'roles') {
    if (!(supabaseConfigured && (await hasLiveSession()))) {
      const { titles } = await listOrgJobTitles(); // demo sample titles
      return { items: titles.map((t) => ({ id: t, name: t })), live: false };
    }
    const r = await listOrgRoles();
    return { items: r.roles, live: true, error: r.error };
  }
  if (kind === 'depts') {
    const r = await listOrgDepartments();
    return { items: r.departments, live: r.live, error: r.error };
  }
  const r = await listOrgBranches();
  return { items: r.branches, live: r.live, error: r.error };
}

/** Make sure we know the organisation (a profile cached before onboarding finished has no org yet). */
async function syncOrg(): Promise<void> {
  if (!(supabaseConfigured && (await hasLiveSession()))) return;
  let p = await getMyProfile();
  if (p && !p.org_id) p = await getMyProfile({ fresh: true });
  if (p?.org_id) setCatalogOrg(p.org_id);
}

/** Refetch the lists in the background (shared in-flight requests). Never throws. */
export async function syncCatalog(kinds: CatalogKind[] = CATALOG_KINDS): Promise<void> {
  try {
    await syncOrg();
    await Promise.all(
      kinds.map(async (k) => {
        await refreshCatalogKind(k, () => fetchKind(k));
        // keep the device copy current so the next app start also paints at once
        const e = peekCatalog(k);
        if (e && !e.error && e.live) swrSet(KEY(k), { items: e.items, live: e.live });
      }),
    );
  } catch (err) {
    console.warn('syncCatalog', err instanceof Error ? err.message : err);
  }
}

/** Cold start: fill memory from the device copy (marked stale; the live load follows). */
export async function hydrateCatalogFromDevice(kinds: CatalogKind[] = CATALOG_KINDS): Promise<void> {
  await Promise.all(
    kinds.map(async (k) => {
      const stored = await swrReadPersisted<{ items: { id: string; name: string }[]; live: boolean }>(KEY(k));
      if (stored && Array.isArray(stored.items)) hydrateCatalog(k, { items: stored.items, live: !!stored.live });
    }),
  );
}

// ---------------------------------------------------------------------------
// Realtime: another phone (HR) created a department / role / branch -> invalidate -> every open picker refetches.
// One shared channel for the whole app, reference counted.
// ---------------------------------------------------------------------------
let rtUsers = 0;
let rtChannel: ReturnType<typeof supabase.channel> | null = null;
let rtStopped = false;

export function startCatalogRealtime(): () => void {
  rtUsers += 1;
  if (rtUsers === 1) {
    rtStopped = false;
    void (async () => {
      try {
        if (!(supabaseConfigured && (await hasLiveSession()))) return;
        const p = await getMyProfile();
        if (rtStopped || !p?.org_id) return;
        const filter = `org_id=eq.${p.org_id}`;
        let ch = supabase.channel(`org-catalog:${p.org_id}:${Date.now()}`);
        for (const [table, kind] of [
          ['departments', 'depts'],
          ['org_roles', 'roles'],
          ['branches', 'branches'],
        ] as const) {
          ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter }, () => invalidateCatalog([kind]));
        }
        rtChannel = ch.subscribe();
      } catch (err) {
        console.warn('catalog realtime', err instanceof Error ? err.message : err);
      }
    })();
  }
  return () => {
    rtUsers = Math.max(0, rtUsers - 1);
    if (rtUsers === 0) {
      rtStopped = true;
      if (rtChannel) void supabase.removeChannel(rtChannel);
      rtChannel = null;
    }
  };
}
