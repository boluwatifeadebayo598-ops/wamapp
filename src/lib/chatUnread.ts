import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getAuthUserId, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';

/**
 * Per-chat unread counts for the whole app (DM, group and General).
 *   - source of truth: the server (chat_unread_counts(), supabase/migrations/045): messages from OTHER people newer than my
 *     chat_members.last_read_at, capped at 1000 (shown as 999+)
 *   - kept live by one realtime subscription on chat_messages inserts (RLS only delivers chats I belong to)
 *   - opening a chat clears it locally at once and on the server through mark_channel_messages_read()
 */
type State = {
  byChannel: Record<string, number>;
  /** Chat v2: unread that @mention me (shown as a teal @ on the row). */
  mentions: Record<string, number>;
  /** Chat v2: muted chats still show their count (grey) but never add to the tab badge. */
  muted: Record<string, boolean>;
  total: number;
  ready: boolean;
};

let state: State = { byChannel: {}, mentions: {}, muted: {}, total: 0, ready: false };
const listeners = new Set<() => void>();
const activityListeners = new Set<() => void>();
let activeChannel: string | null = null;
let myId: string | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let rpcMissing = false;

function emit() {
  for (const l of listeners) l();
}

function setCounts(
  byChannel: Record<string, number>,
  ready = true,
  extra?: { mentions?: Record<string, number>; muted?: Record<string, boolean> },
) {
  const muted = extra?.muted ?? state.muted;
  const mentions = extra?.mentions ?? state.mentions;
  let total = 0;
  for (const k of Object.keys(byChannel)) if (!muted[k]) total += byChannel[k] || 0;
  state = { byChannel, mentions, muted, total, ready };
  emit();
}

export function formatUnread(n: number): string {
  return n > 999 ? '999+' : String(n);
}

/** Pull the exact counts from the server (one round trip). */
export async function refreshChatUnread(): Promise<void> {
  if (!supabaseConfigured || rpcMissing || !(await hasLiveSession())) return;
  const { data, error } = await supabase.rpc('chat_unread_counts');
  if (error) {
    if (/could not find the function|schema cache|does not exist/i.test(error.message)) rpcMissing = true;
    return;
  }
  const next: Record<string, number> = {};
  const mentions: Record<string, number> = {};
  const muted: Record<string, boolean> = {};
  for (const r of (Array.isArray(data) ? data : []) as { channel_id: string; unread: number; mentions?: number; muted?: boolean }[]) {
    if (r.channel_id === activeChannel) continue;
    next[r.channel_id] = Math.min(1000, Number(r.unread) || 0);
    if (r.mentions) mentions[r.channel_id] = Number(r.mentions) || 0;
    if (r.muted) muted[r.channel_id] = true;
  }
  setCounts(next, true, { mentions, muted });
}

function scheduleRefresh(ms = 1200) {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refreshChatUnread();
  }, ms);
}

/** Take the counts that came with the chat list (same numbers, saves a round trip). */
export function syncUnreadFromThreads(
  threads: { id: string; unread: number; mentionUnread?: number; muted?: boolean }[],
): void {
  const next: Record<string, number> = {};
  const mentions: Record<string, number> = {};
  const muted: Record<string, boolean> = {};
  for (const t of threads) {
    if (t.muted) muted[t.id] = true;
    if (t.unread > 0 && t.id !== activeChannel) next[t.id] = Math.min(1000, t.unread);
    if (t.mentionUnread && t.id !== activeChannel) mentions[t.id] = t.mentionUnread;
  }
  setCounts(next, true, { mentions, muted });
}

/** Unread count of one chat right now (read synchronously when a chat opens, to place the NEW MESSAGES divider). */
export const peekChannelUnread = (channelId: string): number => state.byChannel[channelId] ?? 0;

/** Chat opened (or a message arrived while it is open): zero it locally; the server is told by markChannelMessagesRead. */
export function clearChannelUnread(channelId: string): void {
  if (!state.byChannel[channelId] && !state.mentions[channelId]) return;
  const next = { ...state.byChannel };
  delete next[channelId];
  const mentions = { ...state.mentions };
  delete mentions[channelId];
  setCounts(next, state.ready, { mentions });
}

export function setActiveChatChannel(channelId: string | null): void {
  activeChannel = channelId;
  if (channelId) clearChannelUnread(channelId);
}

/** Fires on every chat message that arrives from someone else (chat list uses it to refresh its previews). */
export function onChatActivity(cb: () => void): () => void {
  activityListeners.add(cb);
  return () => {
    activityListeners.delete(cb);
  };
}

let started = 0;
let teardown: (() => void) | null = null;

/** App-wide: realtime + foreground refresh. Reference counted, safe to call from several places. */
export function startChatUnread(): () => void {
  started += 1;
  if (started === 1) {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      myId = await getAuthUserId();
      if (cancelled || !myId) return;
      await refreshChatUnread();
      if (cancelled) return;
      channel = supabase
        .channel(`chat-unread:${myId}:${Date.now()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, (payload) => {
          const row = payload.new as { channel_id?: string; sender_id?: string; parent_id?: string | null } | null;
          if (!row?.channel_id || row.sender_id === myId) return;
          if (row.parent_id) return; // thread replies do not add to the chat's unread count
          if (row.channel_id !== activeChannel) {
            const next = { ...state.byChannel, [row.channel_id]: Math.min(1000, (state.byChannel[row.channel_id] ?? 0) + 1) };
            setCounts(next);
            scheduleRefresh();
          }
          for (const l of activityListeners) l();
        })
        .subscribe();
    })();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshChatUnread();
    });
    teardown = () => {
      cancelled = true;
      sub.remove();
      if (channel) void supabase.removeChannel(channel);
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = null;
      state = { byChannel: {}, mentions: {}, muted: {}, total: 0, ready: false };
      emit();
    };
  }
  return () => {
    started = Math.max(0, started - 1);
    if (started === 0 && teardown) {
      teardown();
      teardown = null;
    }
  };
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const snapshot = () => state;

export function useChatUnread(): State {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Subscribes the whole screen tree to chat unread updates while mounted (use once in the role layout). */
export function useChatUnreadRuntime(enabled = true): State {
  useEffect(() => {
    if (!enabled) return;
    return startChatUnread();
  }, [enabled]);
  return useChatUnread();
}
