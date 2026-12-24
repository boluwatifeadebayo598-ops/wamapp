import { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase';
import { getSwrScope, readCache, writeCache } from '../utils/swrCache';

/**
 * Profile pictures (supabase/migrations/048). profiles.avatar_url holds a storage PATH in the public "avatars" bucket
 * ("<user_id>/<timestamp>.jpg"); every upload gets a new file name, so a changed picture is a new URL and the
 * on-device image cache never shows an old one.
 *
 * This module keeps a small in-memory map userId -> path so any <Avatar userId=...> can show a picture without each
 * screen having to fetch it, plus a one-time check that the column exists (before SQL 048 the app must keep working).
 */

export const AVATAR_BUCKET = 'avatars';

type ColumnState = 'unknown' | 'yes' | 'no';
let columnState: ColumnState = 'unknown';
let noSince = 0;
let probe: Promise<ColumnState> | null = null;
const RECHECK_NO_MS = 60_000;

export function setAvatarColumnState(ok: boolean): void {
  columnState = ok ? 'yes' : 'no';
  noSince = ok ? 0 : Date.now();
}

export function isMissingAvatarColumn(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42703' || /avatar_url/i.test(err.message ?? '');
}

/** Does profiles.avatar_url exist on this server (SQL 048 run)? Cached; re-checked after a minute while "no". */
export async function avatarColumnReady(): Promise<boolean> {
  if (!supabaseConfigured) return false;
  if (columnState === 'yes') return true;
  if (columnState === 'no' && Date.now() - noSince < RECHECK_NO_MS) return false;
  if (!probe) {
    probe = (async (): Promise<ColumnState> => {
      const { error } = await supabase.from('profiles').select('avatar_url').limit(1);
      if (!error) setAvatarColumnState(true);
      else if (isMissingAvatarColumn(error)) setAvatarColumnState(false);
      return columnState;
    })().finally(() => {
      probe = null;
    });
  }
  return (await probe) === 'yes';
}

/** ", avatar_url" when the column exists, "" before SQL 048 — append to a profiles column list. */
export async function avatarCol(): Promise<string> {
  return (await avatarColumnReady()) ? ', avatar_url' : '';
}

/**
 * Append avatar_url to a profiles column list (only when SQL 048 has been run). Returns a plain `string`, so the
 * query result is loosely typed — read the rows through a cast.
 */
export async function withAvatar(columns: string): Promise<string> {
  return (await avatarColumnReady()) ? `${columns}, avatar_url` : columns;
}

/** Storage path -> public URL (pure string building, no network). Full URLs pass through. */
export function avatarSrc(path: string | null | undefined): string | undefined {
  const p = (path ?? '').trim();
  if (!p) return undefined;
  if (/^https?:\/\//i.test(p)) return p;
  try {
    return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(p).data.publicUrl || undefined;
  } catch {
    return undefined;
  }
}

// --- userId -> path (null = known to have no picture) -------------------------------------------------------------
const paths = new Map<string, string | null>();
const stamp = new Map<string, number>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
const FRESH_MS = 10 * 60_000;

function emit() {
  listeners.forEach((l) => l());
}

export function resetAvatarStore(): void {
  paths.clear();
  stamp.clear();
  pending.clear();
  hydratedFor = '';
  emit();
}

// --- on-device persistence (so cached lists paint pictures on the very first frame after a restart) -----------------
const CACHE_KEY = 'wam.avatars.v1';
const MAX_PERSIST = 600;
let hydratedFor = '';
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function persistKey(scope: string) {
  return `${scope}.${CACHE_KEY}`;
}

function hydrate() {
  const scope = getSwrScope();
  if (!scope || hydratedFor === scope) return;
  hydratedFor = scope;
  void readCache<Record<string, string | null>>(persistKey(scope)).then((saved) => {
    if (!saved || getSwrScope() !== scope) return;
    let changed = false;
    for (const [id, p] of Object.entries(saved)) {
      if (!paths.has(id)) {
        paths.set(id, p);
        stamp.set(id, 0); // shown immediately, refreshed from the server on next use
        changed = true;
      }
    }
    if (changed) emit();
  });
}

function schedulePersist() {
  const scope = getSwrScope();
  if (!scope || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const entries = Array.from(paths.entries()).slice(-MAX_PERSIST);
    void writeCache(persistKey(getSwrScope() || scope), Object.fromEntries(entries));
  }, 1500);
}

export function seedAvatar(userId: string | null | undefined, path: string | null | undefined): void {
  if (!userId || path === undefined) return;
  const next = path && path.trim() ? path.trim() : null;
  if (paths.get(userId) === next && paths.has(userId)) {
    stamp.set(userId, Date.now());
    return;
  }
  paths.set(userId, next);
  stamp.set(userId, Date.now());
  schedulePersist();
  emit();
}

/** Seed from any list of rows that carry an id and (optionally) avatar_url. */
export function seedAvatars(rows: ReadonlyArray<{ id?: string | null; avatar_url?: string | null }>): void {
  for (const r of rows) {
    if (r && r.id && r.avatar_url !== undefined) seedAvatar(r.id, r.avatar_url);
  }
}

async function flush() {
  timer = null;
  const ids = Array.from(pending);
  pending.clear();
  if (ids.length === 0) return;
  if (!(await avatarColumnReady())) return;
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const { data, error } = await supabase.from('profiles').select('id, avatar_url').in('id', batch);
    if (error) {
      if (isMissingAvatarColumn(error)) setAvatarColumnState(false);
      continue;
    }
    const got = new Map<string, string | null>();
    for (const r of data ?? []) got.set(String(r.id), (r.avatar_url as string | null) ?? null);
    for (const id of batch) seedAvatar(id, got.get(id) ?? null);
  }
}

function request(userId: string) {
  const at = stamp.get(userId);
  if (at !== undefined && Date.now() - at < FRESH_MS) return;
  if (pending.has(userId)) return;
  pending.add(userId);
  if (!timer) timer = setTimeout(() => void flush(), 40);
}

/**
 * Current picture path for a person. `explicit` is what the list that rendered the row already knows (may be stale
 * when it came from the on-device list cache); the store wins once it has a value for that person.
 */
export function useAvatarPath(userId?: string | null, explicit?: string | null): string | null {
  const [, force] = useState(0);
  useEffect(() => {
    hydrate();
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    if (userId && explicit === undefined) request(userId);
  }, [userId, explicit]);
  if (userId && paths.has(userId)) return paths.get(userId) ?? null;
  return explicit ?? null;
}
