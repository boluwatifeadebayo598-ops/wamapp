import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuthUserId } from './session';
import { supabase } from './supabase';

/**
 * Block + report (Apple App Store guideline 1.2). Server side: supabase/migrations/070_block_and_report.sql.
 * The blocked ids live in memory (instant filtering while chatting) and in AsyncStorage (instant after a restart),
 * and are refreshed from the server whenever a chat screen opens.
 */

export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
export const REPORT_REASONS: { key: ReportReason; label: string; sub: string }[] = [
  { key: 'spam', label: 'Spam', sub: 'Unwanted or repeated promotional messages' },
  { key: 'harassment', label: 'Harassment', sub: 'Bullying, threats or abuse' },
  { key: 'inappropriate', label: 'Inappropriate', sub: 'Offensive, explicit or unsafe content' },
  { key: 'other', label: 'Other', sub: 'Something else that breaks the rules' },
];

const KEY = 'wamapp.blocked.v1';
let owner: string | null = null;
let ids: ReadonlySet<string> = new Set();
let loadedAt = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const set = (next: Iterable<string>) => {
  ids = new Set(next);
  emit();
};

function persist(): void {
  if (!owner) return;
  void AsyncStorage.setItem(KEY, JSON.stringify({ uid: owner, ids: [...ids] })).catch(() => undefined);
}

export const isBlocked = (userId?: string | null): boolean => !!userId && ids.has(userId);
export const blockedIds = (): ReadonlySet<string> => ids;

/** Reload my blocks from the server (and the saved copy first, so the first paint is already filtered). */
export async function refreshBlocks(force = false): Promise<void> {
  const uid = await getAuthUserId();
  if (!uid) {
    owner = null;
    if (ids.size) set([]);
    return;
  }
  if (owner !== uid) {
    owner = uid;
    set([]);
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const saved = raw ? (JSON.parse(raw) as { uid?: string; ids?: string[] }) : null;
      if (saved?.uid === uid && Array.isArray(saved.ids)) set(saved.ids);
    } catch {
      // saved copy unreadable: the server answer below is enough
    }
    loadedAt = 0;
  }
  if (!force && Date.now() - loadedAt < 20_000) return;
  const { data, error } = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', uid).limit(1000);
  if (error) return; // table missing (SQL 070 not run yet) or offline: keep what we have
  loadedAt = Date.now();
  set((data ?? []).map((r: { blocked_id: string }) => r.blocked_id));
  persist();
}

/** Re-render when the blocked set changes. Also refreshes it from the server once per mount. */
export function useBlockedIds(): ReadonlySet<string> {
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => ids,
    () => ids,
  );
  useEffect(() => {
    void refreshBlocks();
  }, []);
  return snap;
}

export async function blockUser(userId: string): Promise<{ ok: boolean; error?: string }> {
  const uid = await getAuthUserId();
  if (!uid) return { ok: false, error: 'Please sign in again.' };
  if (uid === userId) return { ok: false, error: 'You cannot block yourself.' };
  if (owner !== uid) await refreshBlocks();
  const before = ids;
  set([...ids, userId]); // instant
  persist();
  const { error } = await supabase.from('user_blocks').upsert({ blocker_id: uid, blocked_id: userId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true });
  if (error) {
    set(before);
    persist();
    return { ok: false, error: friendly(error.message) };
  }
  return { ok: true };
}

export async function unblockUser(userId: string): Promise<{ ok: boolean; error?: string }> {
  const uid = await getAuthUserId();
  if (!uid) return { ok: false, error: 'Please sign in again.' };
  const before = ids;
  set([...ids].filter((x) => x !== userId));
  persist();
  const { error } = await supabase.from('user_blocks').delete().eq('blocker_id', uid).eq('blocked_id', userId);
  if (error) {
    set(before);
    persist();
    return { ok: false, error: friendly(error.message) };
  }
  return { ok: true };
}

export type BlockedPerson = { id: string; name: string; initials: string };

export async function listBlockedPeople(): Promise<{ people: BlockedPerson[]; error?: string }> {
  await refreshBlocks(true);
  const list = [...ids];
  if (list.length === 0) return { people: [] };
  const { data, error } = await supabase.from('profiles').select('id, full_name, initials').in('id', list);
  if (error) return { people: list.map((id) => ({ id, name: 'Blocked user', initials: '?' })), error: friendly(error.message) };
  const byId = new Map((data ?? []).map((p: { id: string; full_name: string | null; initials: string | null }) => [p.id, p]));
  return {
    people: list.map((id) => {
      const p = byId.get(id);
      return { id, name: p?.full_name?.trim() || 'Blocked user', initials: p?.initials || '?' };
    }),
  };
}

export async function reportContent(input: {
  userId?: string | null;
  messageId?: string | null;
  channelId?: string | null;
  reason: ReportReason;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const isUuid = (v?: string | null) => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const { error } = await supabase.rpc('report_content', {
    p_reported_user: isUuid(input.userId) ? input.userId : null,
    p_message: isUuid(input.messageId) ? input.messageId : null,
    p_channel: isUuid(input.channelId) ? input.channelId : null,
    p_reason: input.reason,
    p_note: input.note?.trim() || null,
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}

function friendly(message: string): string {
  if (/could not find the function|schema cache|does not exist|relation .* does not exist/i.test(message)) {
    return 'This is not switched on for this server yet. Please contact support@wamapp.org.';
  }
  if (/JWT|not signed in/i.test(message)) return 'Please sign in again.';
  return message.replace(/^error:\s*/i, '');
}
