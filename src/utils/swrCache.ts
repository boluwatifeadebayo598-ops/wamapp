import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Stale-while-revalidate for tab lists.
 *
 *  1. In-memory layer (instant, synchronous): lists you already opened this session paint on the very first frame.
 *  2. AsyncStorage layer: after an app restart the last list still paints immediately, before the network answers.
 *  3. The live request always runs unless the memory entry is still fresh (younger than `staleMs`) AND nothing was
 *     written since (markSwrDirty() is called by every insert / update / delete the app makes).
 *
 * Keys are scoped per signed-in user (setSwrScope) so one person never sees another person's cached rows.
 * Cached data is only ever a display hint — it is replaced by the live result.
 */
import { resetCatalog } from '../lib/orgCatalogStore';
import { resetOrgTerms } from '../lib/orgTermsStore';

const PREFIX = 'wam.swr.v1.';
const DEFAULT_STALE_MS = 30_000;

type Entry = { at: number; epoch: number; v: unknown };
const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let epoch = 0;
let scope = '';

/** Called from session.ts whenever the signed-in user changes. */
export function setSwrScope(uid: string | null): void {
  const next = uid ?? '';
  if (next === scope) return;
  scope = next;
  mem.clear();
  inflight.clear();
  resetOrgTerms(); // another organisation's titles must never show
  resetCatalog(); // another person signed in: never show the previous person's roles / departments / branches
}

export function getSwrScope(): string {
  return scope;
}

/** Anything the app wrote: all cached lists are considered stale (still painted, but refreshed on next focus). */
export function markSwrDirty(): void {
  epoch += 1;
}

/** Changes whenever the app wrote something (see markSwrDirty): lets small memos know they may be stale. */
export function swrEpoch(): number {
  return epoch;
}

const full = (key: string) => `${scope}.${key}`;

export type SwrPeek<T> = { value: T; fresh: boolean };

export function swrPeek<T>(key: string, staleMs = DEFAULT_STALE_MS): SwrPeek<T> | null {
  if (!scope) return null;
  const e = mem.get(full(key));
  if (!e) return null;
  return { value: e.v as T, fresh: e.epoch === epoch && Date.now() - e.at < staleMs };
}

export function swrSet<T>(key: string, value: T, startedEpoch = epoch): void {
  if (!scope) return;
  mem.set(full(key), { at: Date.now(), epoch: startedEpoch, v: value });
  void writeCache(full(key), value);
}

/**
 * Replace a cached value after a local change (optimistic update). The entry is painted at once on the next open and
 * is still refreshed from the server (markSwrDirty keeps it "stale"). No-op when nothing is cached under the key.
 */
export function swrUpdate<T>(key: string, fn: (current: T) => T): boolean {
  if (!scope) return false;
  const k = full(key);
  const e = mem.get(k);
  if (!e) return false;
  const next = fn(e.v as T);
  mem.set(k, { at: e.at, epoch: -1, v: next });
  void writeCache(k, next);
  return true;
}

/** Last value stored on this device for this user (after an app restart). null when none / too old. */
export async function swrReadPersisted<T>(key: string): Promise<T | null> {
  if (!scope) return null;
  const v = await readCache<T>(full(key));
  if (v != null) {
    const k = full(key);
    if (!mem.has(k)) mem.set(k, { at: 0, epoch: -1, v });
  }
  return v;
}

/** Fill memory from device storage for several keys at once (cold start): the first tab open then paints synchronously. */
export async function swrHydrate(keys: string[]): Promise<void> {
  if (!scope) return;
  await Promise.all(
    keys.map(async (key) => {
      if (mem.has(full(key))) return;
      await swrReadPersisted(key);
    }),
  );
}

/**
 * Run `load` once even if several screens ask at the same time, store the result (unless `cacheable` says no)
 * and return it. Used by the screens (via useSwrFocus) and by the post-login prefetch.
 */
export async function swrFetch<T>(
  key: string,
  load: () => Promise<T>,
  cacheable: (v: T) => boolean = defaultCacheable,
): Promise<T> {
  const k = full(key);
  const running = inflight.get(k) as Promise<T> | undefined;
  if (running) return running;
  const startedEpoch = epoch;
  const p = (async () => {
    try {
      const v = await load();
      if (cacheable(v)) swrSet(key, v, startedEpoch);
      return v;
    } finally {
      inflight.delete(k);
    }
  })();
  inflight.set(k, p);
  return p;
}

export function defaultCacheable(v: unknown): boolean {
  if (v && typeof v === 'object' && 'error' in (v as Record<string, unknown>)) {
    return !(v as { error?: unknown }).error;
  }
  return true;
}

export async function readCache<T>(key: string, maxAgeMs = 7 * 24 * 3600 * 1000): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; v: T };
    if (!parsed || typeof parsed.at !== 'number') return null;
    if (Date.now() - parsed.at > maxAgeMs) return null;
    return parsed.v;
  } catch {
    return null;
  }
}

export async function writeCache<T>(key: string, value: T): Promise<void> {
  try {
    const raw = JSON.stringify({ at: Date.now(), v: value });
    // Huge lists (e.g. 30 days of attendance for a big company) stay memory-only: a single AsyncStorage item must stay small.
    if (raw.length > 1_500_000) return;
    await AsyncStorage.setItem(PREFIX + key, raw);
  } catch {
    /* cache is best-effort */
  }
}

export async function clearCachePrefix(userScopedPrefix: string): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => k.startsWith(PREFIX + userScopedPrefix));
    if (mine.length) await AsyncStorage.multiRemove(mine);
  } catch {
    /* ignore */
  }
}

/** Sign-out: forget everything cached on this device (memory + storage). */
export async function clearAllSwr(): Promise<void> {
  mem.clear();
  inflight.clear();
  resetCatalog();
  await clearCachePrefix('');
}
