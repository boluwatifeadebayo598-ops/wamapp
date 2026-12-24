import { swrPeek, swrSet } from '../utils/swrCache';
import { TAB_KEYS } from './tabKeys';

/**
 * Tiny cached facts about the signed-in user's organisation, readable synchronously (from the SWR memory copy that is
 * hydrated at start-up) so a screen can decide what to render on the very first frame.
 */
export type OrgInfo = { branchCount: number };

/** Is this organisation multi-branch? true / false once known, null when never fetched on this device. */
export function isMultiBranchSync(): boolean | null {
  const n = knownBranchCountSync();
  return n == null ? null : n >= 2;
}

export function knownBranchCountSync(): number | null {
  const hit = swrPeek<OrgInfo>(TAB_KEYS.orgInfo, Number.MAX_SAFE_INTEGER);
  const n = hit?.value?.branchCount;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

export function rememberBranchCount(branchCount: number): void {
  swrSet<OrgInfo>(TAB_KEYS.orgInfo, { branchCount });
  for (const fn of listeners) fn(branchCount);
}

const listeners = new Set<(n: number | null) => void>();
const changeListeners = new Set<() => void>();

export function subscribeBranchCount(fn: (n: number | null) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Branches were added / removed: the org context re-reads the count. */
export function noteBranchesChanged(): void {
  for (const fn of changeListeners) fn();
}

export function onBranchesChanged(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => {
    changeListeners.delete(fn);
  };
}
