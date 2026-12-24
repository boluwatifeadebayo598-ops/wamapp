import { useCallback, useEffect, useRef, useState } from 'react';
import { InteractionManager } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { getAuthUserId } from '../lib/session';

type Handlers = {
  /** A message changed in a way that needs the full row again (reaction, pin, poll vote, edit...). */
  onMessagesChanged: (messageIds: string[]) => void;
  /** Poll votes carry the poll id, not the message id. */
  onPollChanged: (pollIds: string[]) => void;
  /** Pins changed: reload the pinned list. */
  onPinsChanged: () => void;
};

/**
 * Chat v2 live updates for one open chat: reactions, pins and poll votes (Supabase Realtime, only rows this person can read).
 * Bursts are batched (250 ms) into one refresh call. Message inserts/edits/deletes come from useChatMessagesRealtime.
 */
export function useChatLiveExtras(channelId: string | undefined, live: boolean, h: Handlers) {
  const ref = useRef(h);
  ref.current = h;

  useFocusEffect(
    useCallback(() => {
      if (!channelId || !live || !supabaseConfigured) return;
      let cancelled = false;
      let msgIds = new Set<string>();
      let pollIds = new Set<string>();
      let pins = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        timer = null;
        const m = [...msgIds];
        const p = [...pollIds];
        const pinned = pins;
        msgIds = new Set();
        pollIds = new Set();
        pins = false;
        if (m.length) ref.current.onMessagesChanged(m);
        if (p.length) ref.current.onPollChanged(p);
        if (pinned) ref.current.onPinsChanged();
      };
      const kick = () => {
        if (!timer) timer = setTimeout(flush, 250);
      };

      let channel: ReturnType<typeof supabase.channel> | null = null;
      const task = InteractionManager.runAfterInteractions(() => {
        if (cancelled) return;
        const filter = `channel_id=eq.${channelId}`;
        channel = supabase
          .channel(`chat-extras:${channelId}:${Date.now()}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reactions', filter }, (p) => {
            const row = (p.new && 'message_id' in p.new ? p.new : p.old) as { message_id?: string } | null;
            if (row?.message_id) {
              msgIds.add(row.message_id);
              kick();
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_pins', filter }, (p) => {
            const row = (p.new && 'message_id' in p.new ? p.new : p.old) as { message_id?: string } | null;
            if (row?.message_id) msgIds.add(row.message_id);
            pins = true;
            kick();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_poll_votes', filter }, (p) => {
            const row = (p.new && 'poll_id' in p.new ? p.new : p.old) as { poll_id?: string } | null;
            if (row?.poll_id) {
              pollIds.add(row.poll_id);
              kick();
            }
          })
          .subscribe();
      });
      return () => {
        cancelled = true;
        task.cancel();
        if (timer) clearTimeout(timer);
        if (channel) void supabase.removeChannel(channel);
      };
    }, [channelId, live]),
  );
}

const TYPING_TTL = 4500;

/**
 * "Ana is typing…" and "n online" for small chats. Uses a Supabase Realtime broadcast + presence channel.
 * Not database-enforced (anyone who knows the chat id could join the channel), so it carries no message content: only a
 * name and a heartbeat. Switched off for big chats (> maxMembers) where it would be noise and load.
 */
export function useChatPresence(channelId: string | undefined, live: boolean, myName: string | undefined, memberCount: number | undefined, maxMembers = 60) {
  const [typing, setTyping] = useState<string[]>([]);
  const [online, setOnline] = useState(0);
  const chRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSent = useRef(0);
  const uidRef = useRef<string | null>(null);
  const enabled = !!channelId && live && supabaseConfigured && (memberCount ?? 0) <= maxMembers;

  useFocusEffect(
    useCallback(() => {
      if (!enabled || !channelId) return;
      let cancelled = false;
      const seen = new Map<string, { name: string; until: number }>();
      let sweep: ReturnType<typeof setInterval> | null = null;
      const refresh = () => {
        const now = Date.now();
        for (const [k, v] of seen) if (v.until < now) seen.delete(k);
        setTyping([...seen.values()].map((v) => v.name));
      };
      const task = InteractionManager.runAfterInteractions(() => {
        void (async () => {
          const uid = await getAuthUserId();
          if (cancelled || !uid) return;
          uidRef.current = uid;
          const ch = supabase.channel(`chat-presence:${channelId}`, { config: { presence: { key: uid }, broadcast: { self: false } } });
          ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
            const p = payload as { uid?: string; name?: string } | undefined;
            if (!p?.uid || p.uid === uid) return;
            seen.set(p.uid, { name: p.name || 'Someone', until: Date.now() + TYPING_TTL });
            refresh();
          })
            .on('presence', { event: 'sync' }, () => {
              const st = ch.presenceState();
              setOnline(Math.max(0, Object.keys(st).filter((k) => k !== uid).length));
            })
            .subscribe((status) => {
              if (status === 'SUBSCRIBED') void ch.track({ at: Date.now() });
            });
          chRef.current = ch;
          sweep = setInterval(refresh, 1500);
        })();
      });
      return () => {
        cancelled = true;
        task.cancel();
        if (sweep) clearInterval(sweep);
        const ch = chRef.current;
        chRef.current = null;
        if (ch) void supabase.removeChannel(ch);
        setTyping([]);
        setOnline(0);
      };
    }, [enabled, channelId]),
  );

  useEffect(() => {
    if (!enabled) {
      setTyping([]);
      setOnline(0);
    }
  }, [enabled]);

  /** Call on every keystroke; it only sends at most once every 2.5 s. */
  const notifyTyping = useCallback(() => {
    const ch = chRef.current;
    if (!ch || !uidRef.current) return;
    const now = Date.now();
    if (now - lastSent.current < 2500) return;
    lastSent.current = now;
    void ch.send({ type: 'broadcast', event: 'typing', payload: { uid: uidRef.current, name: myName ?? 'Someone' } });
  }, [myName]);

  return { typing, online, notifyTyping, enabled };
}
