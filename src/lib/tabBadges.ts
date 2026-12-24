import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getAuthUserId, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';
import { markSwrDirty } from '../utils/swrCache';

/**
 * Tab badges = my UNREAD notifications, grouped by kind (the database writes them: SQL 052).
 *   Requests tab  <- 'request' + 'location'
 *   Tickets tab   <- 'ticket'
 *   Team / People <- 'invite'
 *   Notices / bell (worker) <- 'notice' + 'system' + 'shift'
 * Opening a tab marks its kinds as seen, so the badge clears. Kept live by one realtime subscription on notifications.
 * Without SQL 052 the counts still work (they are read from the notifications table directly).
 */
export type BadgeCounts = Record<string, number>;
type State = { counts: BadgeCounts; ready: boolean };

let state: State = { counts: {}, ready: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let rpcMissing = false;

function emit() {
  for (const l of listeners) l();
}
function setCounts(counts: BadgeCounts) {
  state = { counts, ready: true };
  emit();
}

export async function refreshTabBadges(): Promise<void> {
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  if (!rpcMissing) {
    const { data, error } = await supabase.rpc('notification_counts');
    if (!error && data && typeof data === 'object') {
      setCounts(data as BadgeCounts);
      return;
    }
    if (error && /could not find the function|schema cache|does not exist/i.test(error.message)) rpcMissing = true;
    else if (error) return;
  }
  const uid = await getAuthUserId();
  if (!uid) return;
  const { data, error } = await supabase
    .from('notifications')
    .select('kind')
    .eq('user_id', uid)
    .is('read_at', null)
    .limit(500);
  if (error || !data) return;
  const counts: BadgeCounts = {};
  for (const r of data as { kind: string }[]) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
  setCounts(counts);
}

function scheduleRefresh(ms = 600) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void refreshTabBadges();
  }, ms);
}

/** The person has looked at these kinds: zero them here at once and on the server. */
export async function markKindsSeen(kinds: string[]): Promise<void> {
  const has = kinds.some((k) => (state.counts[k] ?? 0) > 0);
  if (!has) return;
  const next = { ...state.counts };
  for (const k of kinds) delete next[k];
  setCounts(next);
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  const { error } = await supabase.rpc('mark_notifications_read_kinds', { p_kinds: kinds });
  if (error) {
    const uid = await getAuthUserId();
    if (uid) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', uid).is('read_at', null).in('kind', kinds);
  }
}

let started = 0;
let teardown: (() => void) | null = null;

export function startTabBadges(): () => void {
  started += 1;
  if (started === 1) {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const uid = await getAuthUserId();
      if (cancelled || !uid) return;
      await refreshTabBadges();
      if (cancelled) return;
      channel = supabase
        .channel(`tab-badges:${uid}:${Date.now()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
          () => {
            markSwrDirty(); // a new request / ticket / invite exists: the cached lists are stale
            scheduleRefresh();
          },
        )
        .subscribe();
    })();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshTabBadges();
    });
    teardown = () => {
      cancelled = true;
      sub.remove();
      if (channel) void supabase.removeChannel(channel);
      if (timer) clearTimeout(timer);
      timer = null;
      state = { counts: {}, ready: false };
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

export type TabBadges = { requests: number; tickets: number; team: number; notices: number };

export function useTabBadges(): TabBadges {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const c = s.counts;
  return {
    requests: (c.request ?? 0) + (c.location ?? 0),
    tickets: c.ticket ?? 0,
    team: c.invite ?? 0,
    notices: (c.notice ?? 0) + (c.system ?? 0) + (c.shift ?? 0),
  };
}

/** Call from a tab's root screen: its badge clears shortly after the person has been looking at it (not while the tab is in the background). */
export function useSeenOnFocus(kinds: string[]): void {
  const key = kinds.join(',');
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const pending = kinds.reduce((n, k) => n + (s.counts[k] ?? 0), 0);
  useEffect(() => {
    if (!focused || pending <= 0) return;
    const t = setTimeout(() => void markKindsSeen(key.split(',')), 1500);
    return () => clearTimeout(t);
  }, [focused, pending, key]);
}
