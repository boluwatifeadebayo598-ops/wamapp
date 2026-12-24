import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { defaultHasRemotes, defaultOrgMode, OrgMode } from '../data/mock';
import { listOrgBranches } from '../lib/people';
import { getAuthUserId, hasLiveSession } from '../lib/session';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { knownBranchCountSync, onBranchesChanged, rememberBranchCount } from '../lib/orgInfo';
import { resetOrgTimeZone } from '../lib/orgTime';
import { hydrateOrgTimeZone, refreshOrgTimeZone } from '../lib/orgTimeSync';
import { hydrateOrgTerms, refreshOrgTerms } from '../lib/orgTermsSync';
import { resetOrgTerms } from '../lib/orgTermsStore';
import { TAB_KEYS } from '../lib/tabKeys';
import { getSwrScope, setSwrScope, swrReadPersisted } from '../utils/swrCache';
import { getOrgPrefs, setOrgPrefs } from '../utils/storage';

type Ctx = {
  orgMode: OrgMode;
  hasRemotes: boolean;
  setOrgMode: (m: OrgMode) => void;
  setHasRemotes: (v: boolean) => void;
  ready: boolean;
  /**
   * Number of branches in the signed-in user's organisation, from the cached org info (known synchronously after the
   * first sign-in on this device, refreshed live). null = not known yet: render nothing that depends on it.
   */
  branchCount: number | null;
  /** true only when the org is KNOWN to have 2+ branches. Never true while unknown. */
  isMultiBranch: boolean;
};

const OrgContext = createContext<Ctx | null>(null);

export function OrgProvider({ children }: { children: ReactNode }) {
  const [orgMode, setOrgModeState] = useState<OrgMode>(defaultOrgMode);
  const [hasRemotes, setHasRemotesState] = useState(defaultHasRemotes);
  const [ready, setReady] = useState(false);
  const [branchCount, setBranchCount] = useState<number | null>(() => knownBranchCountSync());

  const applyCount = useCallback((n: number, persist: boolean) => {
    setBranchCount(n);
    setOrgModeState(n > 1 ? 'multi' : 'single');
    if (persist) rememberBranchCount(n);
  }, []);

  // Live branch count -> cache (+ orgMode). Runs at start-up, after every sign-in, and when a branch is created.
  const syncing = useRef<Promise<void> | null>(null);
  const syncBranches = useCallback(() => {
    if (syncing.current) return syncing.current;
    const p = (async () => {
    try {
      if (!supabaseConfigured || !(await hasLiveSession())) return;
      const uid = await getAuthUserId();
      if (uid && getSwrScope() !== uid) setSwrScope(uid);
      // Company time zone (SQL 063): painted from the device copy at once, then refreshed. Never awaited by the UI.
      void hydrateOrgTimeZone().then(() => refreshOrgTimeZone());
      // Organisation titles (SQL 084): painted from the device copy at once, then refreshed.
      void hydrateOrgTerms().then(() => refreshOrgTerms());
      if (knownBranchCountSync() == null) {
        const stored = await swrReadPersisted<{ branchCount?: number }>(TAB_KEYS.orgInfo);
        if (typeof stored?.branchCount === 'number') applyCount(stored.branchCount, false);
      }
      const { branches, live, error } = await listOrgBranches();
      if (live && !error) {
        applyCount(branches.length, true);
        void setOrgPrefs({ orgMode: branches.length > 1 ? 'multi' : 'single' });
      }
    } catch (err) {
      console.warn('OrgContext live sync', err);
    }
    })().finally(() => {
      syncing.current = null;
    });
    syncing.current = p;
    return p;
  }, [applyCount]);

  useEffect(() => {
    const off = onBranchesChanged(() => void syncBranches());
    if (!supabaseConfigured) return off;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setBranchCount(null);
        resetOrgTimeZone();
        resetOrgTerms();
        return;
      }
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') void syncBranches();
    });
    return () => {
      off();
      data.subscription.unsubscribe();
    };
  }, [syncBranches]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const p = await getOrgPrefs();
      if (cancelled) return;
      if (p) {
        if (p.orgMode) setOrgModeState(p.orgMode);
        if (typeof p.hasRemotes === 'boolean') setHasRemotesState(p.hasRemotes);
      }

      await syncBranches();

      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [syncBranches]);

  const setOrgMode = useCallback(
    (m: OrgMode) => {
      setOrgModeState(m);
      void setOrgPrefs({ orgMode: m, hasRemotes });
    },
    [hasRemotes],
  );

  const setHasRemotes = useCallback(
    (v: boolean) => {
      setHasRemotesState(v);
      void setOrgPrefs({ orgMode, hasRemotes: v });
    },
    [orgMode],
  );

  const value = useMemo(
    () => ({
      orgMode,
      hasRemotes,
      setOrgMode,
      setHasRemotes,
      ready,
      branchCount,
      isMultiBranch: branchCount != null && branchCount >= 2,
    }),
    [orgMode, hasRemotes, setOrgMode, setHasRemotes, ready, branchCount],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg() {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error('useOrg requires OrgProvider');
  return ctx;
}
