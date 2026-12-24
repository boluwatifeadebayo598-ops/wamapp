import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useBlockedIds } from '../lib/blocks';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ComposerBar } from './ComposerBar';
import { Icon } from './Icon';
import { MessageRow } from './ChatThreadScreen';
import { ChatMediaViewer, type ViewerItem } from './ChatMediaViewer';
import { PersonSheet } from './chat/PersonSheet';
import { useMessageActions } from './chat/useMessageActions';
import type { ChatMessage } from '../data/mock';
import { sendMessage } from '../lib/chat';
import { applySigned, signMedia } from '../lib/chatMedia';
import { peekChat } from '../lib/chatThread';
import { editMessage, friendlyChatError, loadThread, type ThreadView } from '../lib/chatV2';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { colors, font } from '../theme/tokens';

type State = { parent: ChatMessage | null; replies: ChatMessage[] };

/**
 * One message and the replies under it (a "thread"). Replies live only here, never in the main timeline.
 * Newest replies load first; "Earlier replies" pages backwards. New replies arrive through Realtime.
 */
export function ChatReplyThreadScreen({ chatsBase }: { chatsBase: string }) {
  const { id: rawId, channelId: rawChannel } = useLocalSearchParams<{ id: string; channelId?: string }>();
  const parentId = String(rawId);
  const router = useRouter();
  const [st, setSt] = useState<State>({ parent: null, replies: [] });
  const [info, setInfo] = useState<Pick<ThreadView, 'canPost' | 'channelName' | 'channelId' | 'archived'> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerItem | null>(null);
  const mounted = useRef(true);
  const stRef = useRef(st);
  stRef.current = st;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const patch = useCallback(
    (fn: (prev: ChatMessage[]) => ChatMessage[]) => {
      setSt((prev) => {
        const all = [...(prev.parent ? [prev.parent] : []), ...prev.replies];
        const next = fn(all);
        return { parent: next.find((m) => m.id === parentId) ?? prev.parent, replies: next.filter((m) => m.id !== parentId) };
      });
    },
    [parentId],
  );

  const sign = useCallback(
    (list: ChatMessage[]) => {
      const need = list.filter((m) => m.attachmentPath && !m.attachmentUri);
      if (!need.length) return;
      void signMedia(need).then((signed) => {
        if (mounted.current && signed.size) patch((prev) => applySigned(prev, signed));
      });
    },
    [patch],
  );

  const load = useCallback(async () => {
    try {
      const v = await loadThread(parentId);
      if (!mounted.current) return;
      setInfo({ canPost: v.canPost, channelName: v.channelName, channelId: v.channelId, archived: v.archived });
      setHasMore(v.hasMore);
      setError(null);
      setSt((prev) => {
        const have = new Set(v.replies.map((r) => r.id));
        const older = prev.replies.filter((r) => !have.has(r.id) && !r.id.startsWith('temp-') && (r.createdAt ?? '') < (v.replies[0]?.createdAt ?? '9'));
        return { parent: v.parent, replies: [...older, ...v.replies] };
      });
      sign([v.parent, ...v.replies]);
    } catch (e) {
      if (mounted.current) setError(friendlyChatError(e instanceof Error ? e.message : String(e)));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [parentId, sign]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // New replies / edits: one refresh for a burst of events.
  useFocusEffect(
    useCallback(() => {
      if (!supabaseConfigured) return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const kick = () => {
        if (!timer)
          timer = setTimeout(() => {
            timer = null;
            void load();
          }, 300);
      };
      const ch = supabase
        .channel(`chat-thread:${parentId}:${Date.now()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages', filter: `parent_id=eq.${parentId}` }, kick)
        .subscribe();
      return () => {
        if (timer) clearTimeout(timer);
        void supabase.removeChannel(ch);
      };
    }, [parentId, load]),
  );

  const loadEarlier = async () => {
    const first = stRef.current.replies.find((r) => r.createdAt && !r.id.startsWith('temp-'));
    if (!first?.createdAt) return;
    try {
      const v = await loadThread(parentId, first.createdAt);
      setHasMore(v.hasMore);
      setSt((prev) => {
        const have = new Set(prev.replies.map((r) => r.id));
        return { ...prev, replies: [...v.replies.filter((r) => !have.has(r.id)), ...prev.replies] };
      });
      sign(v.replies);
    } catch (e) {
      Alert.alert('Replies', friendlyChatError(e instanceof Error ? e.message : String(e)));
    }
  };

  const channelId = info?.channelId ?? (rawChannel ? String(rawChannel) : '');
  const canManage = !!peekChat(channelId)?.thread?.canManage;
  const canPost = info ? info.canPost : false;

  const actions = useMessageActions({
    channelId,
    patch,
    canPost,
    canManage,
    inThread: true,
    onEdit: (m) => {
      setEditing(m);
      setText(m.text);
    },
    onOpenThread: () => undefined,
  });

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      setText('');
      patch((p) => p.map((m) => (m.id === target.id ? { ...m, text: body, edited: true } : m)));
      editMessage(target.id, body).catch((e) => {
        patch((p) => p.map((m) => (m.id === target.id ? { ...m, text: target.text, edited: target.edited } : m)));
        Alert.alert('Edit not saved', friendlyChatError(e instanceof Error ? e.message : String(e)));
      });
      return;
    }
    setSending(true);
    setText('');
    try {
      const res = await sendMessage(channelId, body, undefined, { parentId });
      if (!res.ok) {
        setText(body);
        Alert.alert('Reply not sent', res.error ?? 'Try again.');
        return;
      }
      if (res.message) setSt((prev) => (prev.replies.some((r) => r.id === res.message!.id) ? prev : { ...prev, replies: [...prev.replies, res.message!] }));
    } finally {
      setSending(false);
    }
  };

  const labels = useMemo(() => {
    const set = new Set<string>(['everyone', 'all', 'managers', 'hr', 'here']);
    for (const m of [st.parent, ...st.replies]) if (m?.fromName) set.add(m.fromName);
    return [...set];
  }, [st]);

  const blocked = useBlockedIds();
  const data = useMemo(() => (st.parent ? [st.parent, ...st.replies] : st.replies).filter((m) => !(m.senderId && blocked.has(m.senderId))), [st, blocked]);
  const noop = useCallback(() => undefined, []);
  const openMedia = useCallback((m: ChatMessage) => {
    if (m.attachmentUri && (m.attachmentKind === 'image' || m.attachmentKind === 'video')) setViewer({ kind: m.attachmentKind, uri: m.attachmentUri });
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={8}>
        <View style={styles.header}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace(chatsBase as never))} hitSlop={10} style={styles.back} accessibilityLabel="Back">
            <Icon name="back" size={20} color={colors.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Thread</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {info?.channelName ?? ' '}
            </Text>
          </View>
        </View>

        {loading && data.length === 0 ? <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <Pressable style={styles.err} onPress={() => void load()}>
            <Text style={styles.errText}>{error} · tap to retry</Text>
          </Pressable>
        ) : null}

        <FlatList
          data={data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingVertical: 12 }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            hasMore ? (
              <Pressable onPress={() => void loadEarlier()} style={styles.earlier}>
                <Text style={styles.earlierText}>Earlier replies</Text>
              </Pressable>
            ) : null
          }
          renderItem={({ item, index }) => (
            <>
              <MessageRow
                item={item}
                live
                labels={labels}
                canManage={canManage}
                onOpenProfile={(u) => setPersonId(u ?? null)}
                onOpenMedia={openMedia}
                onRetry={noop}
                onDiscard={noop}
                onLongPress={actions.onLongPress}
                onReact={actions.react}
                onWho={actions.showWho}
                onVote={actions.vote}
                onEndPoll={actions.endPoll}
                onVoters={actions.showVoters}
                onOpenThread={noop}
              />
              {index === 0 && item.id === parentId ? (
                <View style={styles.divider}>
                  <Ionicons name="return-down-forward-outline" size={14} color={colors.muted} />
                  <Text style={styles.dividerText}>
                    {st.replies.length ? `${item.replyCount ?? st.replies.length} ${(item.replyCount ?? st.replies.length) === 1 ? 'reply' : 'replies'}` : 'No replies yet'}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        />

        {info && !canPost ? (
          <View style={styles.readOnly}>
            <Text style={styles.readOnlyText}>{info.archived ? 'This chat is archived.' : 'You can read this thread but not reply.'}</Text>
          </View>
        ) : info ? (
          <>
            {editing ? (
              <View style={styles.editBar}>
                <Text style={styles.editText}>Editing reply</Text>
                <Pressable onPress={() => { setEditing(null); setText(''); }} hitSlop={10}>
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}
            <ComposerBar value={text} onChangeText={setText} onSend={() => void send()} sending={sending} placeholder="Reply in thread…" sendLabel={editing ? 'Save' : 'Reply'} />
          </>
        ) : null}
      </KeyboardAvoidingView>
      {actions.sheets}
      <ChatMediaViewer item={viewer} onClose={() => setViewer(null)} />
      <PersonSheet userId={personId} chatsBase={chatsBase} onClose={() => setPersonId(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.surface },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  err: { backgroundColor: colors.softGold, paddingHorizontal: 14, paddingVertical: 8 },
  errText: { fontFamily: font.regular, fontSize: 12, color: colors.ink },
  earlier: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14 },
  earlierText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 10 },
  dividerText: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  readOnly: { paddingVertical: 16, alignItems: 'center', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  readOnlyText: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  editBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.tealMist },
  editText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.teal },
});
