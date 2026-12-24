import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { LoadErrorState } from './LoadErrorState';
import { ListSkeleton } from './ListSkeleton';
import { ChatRowView, type RowAction } from './chat/ChatRowView';
import { EmptyNote } from './chat/ui';
import type { ChatThread } from '../data/mock';
import { loadChatList } from '../lib/chat';
import { branchThreads } from '../lib/chatListModel';
import { accentOf } from '../lib/chatAccent';
import { setChatPinned } from '../lib/chatV2';
import { prefetchChat } from '../lib/chatThread';
import { TAB_KEYS } from '../lib/tabData';
import { useChatUnread } from '../lib/chatUnread';
import { useLoadError } from '../hooks/useLoadError';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { colors, font } from '../theme/tokens';

/**
 * One branch's chats: the branch General chat first, then that branch's department chats.
 * Reached from the Branches list on the Chats tab (every role, within its own scope). Back returns to the Chats tab.
 */
export function ChatBranchScreen({ chatsBase }: { chatsBase: string }) {
  const router = useRouter();
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  const unread = useChatUnread();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.chats,
    load: loadChatList,
    tick,
    cacheable: (r) => !r.error && r.threads.length > 0,
    onData: (r) => {
      setThreads(r.threads);
      setLoadError(r.error ?? null);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const { branchName, general, depts } = useMemo(() => branchThreads(threads, String(branchId)), [threads, branchId]);
  const accent = accentOf(Math.abs([...String(branchId)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)) % 6);
  const countFor = useCallback((c: ChatThread) => (unread.ready ? (unread.byChannel[c.id] ?? 0) : c.unread), [unread]);
  const open = useCallback((t: ChatThread) => router.push(`${chatsBase}/${t.id}` as never), [router, chatsBase]);
  const warm = useCallback((t: ChatThread) => prefetchChat(t.id), []);
  const act = useCallback((t: ChatThread, a: RowAction) => {
    if (a === 'pin') void setChatPinned(t.id, !t.pinned).then(retry, () => {});
  }, [retry]);

  const list = [...(general ? [general] : []), ...depts];
  return (
    <Screen tabFriendly contentStyle={{ paddingHorizontal: 0 }}>
      <ScreenHeader title={branchName} href={chatsBase as never} replace style={{ paddingHorizontal: 16 }} />
      <Text style={st.sub}>
        {general ? 'Everyone at this branch, then its departments.' : 'Department chats at this branch.'}
      </Text>
      {loading && threads.length === 0 ? <ListSkeleton rows={4} /> : null}
      {!loading ? <LoadErrorState error={loadError} onRetry={retry} hasData={threads.length > 0} title="Chats couldn’t load" /> : null}
      <FlatList
        data={list}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item, index }) => (
          <View style={[st.card, { borderLeftColor: accent.fg }, index === 0 && st.first, index === list.length - 1 && st.last]}>
            <ChatRowView
              thread={item}
              nested={item.kind === 'department'}
              accent={undefined}
              hasBranches
              unread={countFor(item)}
              mentions={unread.mentions[item.id] ?? item.mentionUnread ?? 0}
              onOpen={open}
              onWarm={warm}
              onAction={act}
            />
          </View>
        )}
        ListEmptyComponent={
          !loading && !loadError ? <EmptyNote icon="chatbubbles-outline" title="No chats here yet" body="Chats appear as soon as people are assigned to this branch." /> : null
        }
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingHorizontal: 20, marginBottom: 10 },
  card: { marginHorizontal: 14, backgroundColor: colors.surface, borderLeftWidth: 5, borderRightWidth: 1, borderColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopWidth: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
});
