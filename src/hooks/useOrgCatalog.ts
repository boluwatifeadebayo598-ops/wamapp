import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  CATALOG_KINDS,
  catalogSnapshot,
  peekCatalog,
  subscribeCatalog,
  type CatalogItem,
  type CatalogKind,
} from '../lib/orgCatalogStore';
import { hydrateCatalogFromDevice, startCatalogRealtime, syncCatalog } from '../lib/orgCatalogSync';

export type OrgCatalog = {
  roles: CatalogItem[];
  depts: CatalogItem[];
  branches: CatalogItem[];
  /** Role names for the Job title picker. */
  titles: string[];
  /** Every requested list has been read at least once (cache or live). */
  ready: boolean;
  /** Live (Supabase) organisation, not the demo catalog. False until the first read. */
  live: boolean;
  /** The last live load failed (the lists shown are the previous ones). */
  error?: string;
  refresh: () => Promise<void>;
};

const EMPTY: CatalogItem[] = [];

/**
 * The org's job roles, departments and branches for pickers (Invite, Promote, Transfer, Notices, ...).
 *  - cached lists paint on the very first frame (no spinner when anything is cached; `ready` only turns false when nothing is)
 *  - refetched in the background on screen focus, when the app returns to the foreground, whenever the app creates / renames /
 *    deletes a role, department or branch (see orgCatalogStore), and on realtime changes made on another phone
 *  - a picker that was opened BEFORE the data existed (and stayed mounted in the stack) therefore never keeps a stale list
 */
export function useOrgCatalog(kinds: CatalogKind[] = CATALOG_KINDS): OrgCatalog {
  const kindsKey = kinds.join(',');
  const wanted = useMemo(() => kindsKey.split(',').filter(Boolean) as CatalogKind[], [kindsKey]);
  const version = useSyncExternalStore(subscribeCatalog, catalogSnapshot, catalogSnapshot);

  // 1) focus: always refetch behind the cached list
  useFocusEffect(
    useCallback(() => {
      void syncCatalog(wanted);
    }, [wanted]),
  );

  // 2) mounted: device copy after a restart, invalidation events, app foreground, realtime
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    void hydrateCatalogFromDevice(wanted);
    const off = subscribeCatalog((e) => {
      if (e.type === 'invalidate' && e.kinds.some((k) => wanted.includes(k))) void syncCatalog(wanted);
    });
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncCatalog(wanted);
    });
    const stopRt = startCatalogRealtime();
    return () => {
      mounted.current = false;
      off();
      app.remove();
      stopRt();
    };
  }, [wanted]);

  return useMemo(() => {
    const roles = peekCatalog('roles');
    const depts = peekCatalog('depts');
    const branches = peekCatalog('branches');
    const entries = wanted.map((k) => peekCatalog(k));
    const rolesItems = roles?.items ?? EMPTY;
    return {
      roles: rolesItems,
      depts: depts?.items ?? EMPTY,
      branches: branches?.items ?? EMPTY,
      titles: rolesItems.map((r) => r.name),
      ready: entries.every((e) => !!e),
      live: entries.some((e) => !!e?.live),
      error: entries.find((e) => e?.error)?.error,
      refresh: () => syncCatalog(wanted),
    };
    // `version` changes whenever the store changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, wanted]);
}
