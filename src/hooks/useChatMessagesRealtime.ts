import { useCallback, useRef } from 'react';
import { InteractionManager } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { ChatMessage } from '../data/mock';
import { markChannelMessagesRead, subscribeChannelMessages } from '../lib/chat';
import { getAuthUserId } from '../lib/session';
import { setActiveChatChannel } from '../lib/chatUnread';

/**
 * Subscribe to chat_messages inserts/updates while the thread screen is focused.
 * The subscription is opened AFTER the screen has painted (InteractionManager) so it never delays showing the chat,
 * and marking messages read does not block it. Marks peer messages as read on open (WhatsApp-style ticks).
 */
export function useChatMessagesRealtime(
  channelId: string | undefined,
  live: boolean,
  onInsert: (message: ChatMessage) => void,
  onUpdate?: (message: ChatMessage) => void,
  lookupSender?: (senderId: string) => { name?: string; initials?: string } | undefined,
) {
  const onInsertRef = useRef(onInsert);
  onInsertRef.current = onInsert;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const lookupRef = useRef(lookupSender);
  lookupRef.current = lookupSender;

  useFocusEffect(
    useCallback(() => {
      if (!channelId || !live) return;

      let cancelled = false;
      let unsub: () => void = () => undefined;
      setActiveChatChannel(channelId);

      const task = InteractionManager.runAfterInteractions(() => {
        if (cancelled) return;
        void (async () => {
          const uid = await getAuthUserId();
          if (cancelled) return;
          const sub = subscribeChannelMessages(
            channelId,
            (msg) => onInsertRef.current(msg),
            uid,
            (msg) => onUpdateRef.current?.(msg),
            (sid) => lookupRef.current?.(sid),
          );
          if (cancelled) {
            sub.unsubscribe();
            return;
          }
          unsub = sub.unsubscribe;
          void markChannelMessagesRead(channelId);
        })();
      });

      return () => {
        cancelled = true;
        task.cancel();
        setActiveChatChannel(null);
        unsub();
      };
    }, [channelId, live]),
  );
}
