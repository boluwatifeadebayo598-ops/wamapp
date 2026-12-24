import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { ComposerBar } from './ComposerBar';
import { Avatar } from './Avatar';
import { KindTile } from './chat/ui';
import { peekChannelUnread } from '../lib/chatUnread';
import { Icon } from './Icon';
import { ChatFileBubble, ChatImageBubble, ChatVideoBubble } from './ChatAttachmentBubbles';
import { ChatMediaViewer, type ViewerItem } from './ChatMediaViewer';
import { DeletedBubble, MentionText, MessageMarks, PollBubble, QuoteBox, ReactionsRow, ReplyLink } from './chat/MessageParts';
import { useMessageActions } from './chat/useMessageActions';
import { MentionSuggest } from './chat/MentionSuggest';
import { InChatSearch } from './chat/InChatSearch';
import { useBlockedIds } from '../lib/blocks';
import { PersonSheet } from './chat/PersonSheet';
import { PollCreateSheet } from './chat/PollCreateSheet';
import { ScheduleSheet } from './chat/ScheduleSheet';
import { activeMention, collectMentions, insertMention, type MentionTarget } from '../lib/chatMentions';
import { createPoll, editMessage, friendlyChatError, loadPinned, mentionSearch, runDueScheduled, scheduleMessage, type MentionGroup, type MentionPerson } from '../lib/chatV2';
import { useChatLiveExtras, useChatPresence } from '../hooks/useChatLiveExtras';
import { MediaPreviewModal, type PreviewSend } from './MediaPreviewModal';
import type { ChatMessage, ChatThread } from '../data/mock';
import { getTicket } from '../data/mock';
import { resolveTicketItem } from '../lib/tickets';
import { formatAt, markChannelMessagesRead, resolveChat, sendMessage, sendVoiceMessage } from '../lib/chat';
import { applySigned, signMedia } from '../lib/chatMedia';
import { fetchChat, headerThread, mergeLatest, peekChat, readChatFromDevice, storeChat, PAGE_SIZE, type OpenedMeta } from '../lib/chatThread';
import { ChatVoiceBubble } from './ChatVoiceBubble';
import { refreshGroupAvatars } from '../lib/groupAvatar';
import { setActiveChat } from '../lib/activeChat';
import { CallHistoryRow, parseCallHistory } from './chat/CallHistoryRow';
import type { VoiceResult } from '../hooks/useVoiceRecorder';
import { useChatMessagesRealtime } from '../hooks/useChatMessagesRealtime';
import { getMyProfile, hasLiveSession } from '../lib/session';
import { TAB_KEYS } from '../lib/tabData';
import { alertPickError, pickMedia, type PickedMedia } from '../utils/mediaPicker';
import { swrPeek } from '../utils/swrCache';
import {
  acceptCall,
  getOpenCallForChannel,
  startCall,
  subscribeChannelCalls,
  type CallKind,
  type ChatCall,
} from '../lib/calls';
import { alertPermissionNeeded, ensureCallPermissions } from '../lib/webrtcMedia';
import { colors, font, radius } from '../theme/tokens';
import { dmShellUserId, HR_SHELL_USER, isDmShellId, rememberDm, resolveDmChannel, resolveHrUserId } from '../lib/openDm';

export type ChatThreadScreenProps = {
  /** e.g. "/(ceo)/chats" — used for back, call, members routes */
  chatsBase: string;
};

const isLocalUri = (u?: string) => !!u && /^(file|content|ph|assets-library):/i.test(u);
const isPendingId = (id: string) => id.startsWith('temp-') || id.startsWith('local-');

export type RowProps = {
  item: ChatMessage;
  live: boolean;
  labels: string[];
  canManage: boolean;
  onOpenProfile: (userId?: string) => void;
  onOpenMedia: (m: ChatMessage) => void;
  onRetry: (m: ChatMessage) => void;
  onDiscard: (m: ChatMessage) => void;
  onLongPress: (m: ChatMessage) => void;
  onReact: (m: ChatMessage, emoji: string) => void;
  onWho: (m: ChatMessage) => void;
  onVote: (m: ChatMessage, poll: NonNullable<ChatMessage['poll']>, optionId: string) => void;
  onEndPoll: (m: ChatMessage, poll: NonNullable<ChatMessage['poll']>) => void;
  onVoters: (m: ChatMessage, poll: NonNullable<ChatMessage['poll']>) => void;
  onOpenThread: (m: ChatMessage) => void;
  /** Tap on a call-history row: call back with the same kind. */
  onCallBack?: (kind: CallKind) => void;
  /** Swipe the message sideways (or choose Reply): answer THIS message. */
  onReply?: (m: ChatMessage) => void;
  /** Tap the quote box: scroll to the message it answers. */
  onJumpToQuote?: (id: string) => void;
  /** The text of a quoted message that is already loaded (a live message arrives without the quote text). */
  resolveQuote?: (id: string) => ChatMessage['quote'] | undefined;
};

/** One message. Memoised so a new message or an upload tick re-renders only the rows that changed. */
export const MessageRow = React.memo(function MessageRow({
  item, live, labels, canManage, onOpenProfile, onOpenMedia, onRetry, onDiscard, onLongPress, onReact, onWho, onVote, onEndPoll, onVoters, onOpenThread, onCallBack, onReply, onJumpToQuote, resolveQuote,
}: RowProps) {
  const swipeRef = useRef<SwipeableMethods>(null);
  const canOpen = !item.fromMe && !!item.senderId && live;
  const open = canOpen ? () => onOpenProfile(item.senderId) : undefined;
  const kind = item.attachmentKind;
  const longPress = () => onLongPress(item);
  let content: React.ReactNode;
  if (item.kind === 'system') {
    const call = parseCallHistory(item.text);
    if (call) return <CallHistoryRow history={call} fromMe={item.fromMe} at={item.at} onCallBack={onCallBack} />;
    return (
      <View style={styles.rowPad}>
        <Text style={styles.system}>{item.text}</Text>
      </View>
    );
  }
  if (item.deleted) {
    content = <DeletedBubble msg={item} />;
  } else if (item.kind === 'poll' && item.poll) {
    content = (
      <PollBubble msg={item} canClose={item.fromMe || canManage} onVote={onVote} onClose={onEndPoll} onVoters={onVoters} />
    );
  } else if (kind === 'audio' && item.attachmentUri) {
    content = (
      <ChatVoiceBubble
        id={item.id}
        uri={item.attachmentUri}
        fromMe={item.fromMe}
        fromName={item.fromName}
        onPressSender={open}
        at={item.at}
        readAt={item.readAt}
        durationMs={item.audioDurationMs}
      />
    );
  } else if (kind === 'image') {
    content = <ChatImageBubble msg={item} onPressSender={open} onOpen={onOpenMedia} onRetry={onRetry} onDiscard={onDiscard} onLongPress={onLongPress} />;
  } else if (kind === 'video') {
    content = <ChatVideoBubble msg={item} onPressSender={open} onOpen={onOpenMedia} onRetry={onRetry} onDiscard={onDiscard} onLongPress={onLongPress} />;
  } else if (kind === 'file' || (kind === 'audio' && !item.attachmentUri)) {
    content = <ChatFileBubble msg={item} onPressSender={open} onOpen={onOpenMedia} onRetry={onRetry} onDiscard={onDiscard} onLongPress={onLongPress} />;
  } else {
    content = (
      <View style={[styles.bubble, item.fromMe ? styles.me : styles.them, canOpen && styles.bubbleInRow, item.mentionedMe && !item.fromMe && styles.mentioned]}>
        {!item.fromMe && item.fromName ? (
          open ? (
            <Pressable onPress={open} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Open ${item.fromName}'s profile`}>
              <Text style={styles.from}>{item.fromName}</Text>
            </Pressable>
          ) : (
            <Text style={styles.from}>{item.fromName}</Text>
          )
        ) : null}
        {item.quoteId ? (
          <QuoteBox
            quote={item.quote ?? resolveQuote?.(item.quoteId) ?? { id: item.quoteId, text: 'Earlier message' }}
            mine={item.fromMe}
            onPress={onJumpToQuote ? () => onJumpToQuote(item.quoteId as string) : undefined}
          />
        ) : null}
        <MentionText text={item.text} labels={labels} mine={item.fromMe} style={[styles.msg, item.fromMe && { color: '#fff' }]} />
        <View style={styles.atRow}>
          <Text style={[styles.at, item.fromMe && { color: 'rgba(255,255,255,0.7)' }]}>
            {item.edited ? 'edited · ' : ''}
            {item.at}
          </Text>
          {item.fromMe ? (
            <Text
              style={[styles.ticks, item.readAt ? styles.ticksRead : styles.ticksSent]}
              accessibilityLabel={item.readAt ? 'Read' : 'Sent'}
            >
              {item.readAt ? '✓✓' : '✓'}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }
  const body = (
    <View>
      {item.deleted ? null : <MessageMarks msg={item} mine={item.fromMe} />}
      <Pressable onLongPress={longPress} delayLongPress={320} accessibilityHint="Long press for message actions">
        {content}
      </Pressable>
      {item.deleted ? null : <ReactionsRow msg={item} onToggle={onReact} onWho={onWho} />}
      {item.deleted ? null : <ReplyLink msg={item} onOpen={onOpenThread} />}
    </View>
  );
  const rowEl = !canOpen ? (
    <View style={styles.rowPad}>{body}</View>
  ) : (
    <View style={[styles.rowPad, styles.themRow]}>
      <Avatar
        initials={item.senderInitials || (item.fromName ?? '?').slice(0, 2).toUpperCase()}
        userId={item.senderId}
        size={30}
        onPress={open}
      />
      <View style={styles.themCol}>{body}</View>
    </View>
  );
  // Drag a message to the right to answer it (like WhatsApp). Not for deleted / still-sending messages.
  if (!onReply || item.deleted || isPendingId(item.id)) return rowEl;
  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      leftThreshold={56}
      overshootLeft={false}
      renderLeftActions={() => (
        <View style={styles.swipeIcon}>
          <Ionicons name="arrow-undo" size={20} color={colors.teal} />
        </View>
      )}
      onSwipeableOpen={() => {
        swipeRef.current?.close();
        onReply(item);
      }}
    >
      {rowEl}
    </ReanimatedSwipeable>
  );
});

/**
 * Route entry for `<chats>/[id]`. A normal id opens the chat. A "shell" id (`u~<userId>`, from Message buttons) opens the
 * chat screen at once with the person's name, finds / creates the DM in the background and swaps in the real chat.
 */
export function ChatThreadScreen({ chatsBase }: ChatThreadScreenProps) {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = String(rawId);
  if (isDmShellId(id)) return <DmShell chatsBase={chatsBase} shellId={id} />;
  return <ChatThreadInner chatsBase={chatsBase} id={id} />;
}

/** The back button for a chat: to the screen it was opened from when there is one, else the stack, else the chat list. */
function useChatBack(chatsBase: string) {
  const router = useRouter();
  const navigation = useNavigation();
  const { fromTab } = useLocalSearchParams<{ fromTab?: string }>();
  const origin = fromTab ? String(fromTab) : null;
  const leaving = useRef(false);

  const leave = useCallback(() => {
    leaving.current = true; // lets the pop below through the beforeRemove guard (no loop)
    if (origin) {
      // Opened from another tab (Team → profile → Message): jump back to that tab. Its own stack was never touched, so
      // the profile is still on top; the tab layout drops this chat from the Chats stack when the tab loses focus.
      const tabs = navigation.getParent();
      if (tabs) {
        tabs.navigate(origin as never);
        return;
      }
    }
    if (router.canGoBack()) router.back();
    else router.replace(chatsBase as never);
  }, [origin, navigation, router, chatsBase]);

  // Swipe-back / hardware back must land where the arrow does. NEVER preventDefault here: on iOS the native swipe has
  // already removed the screen, so cancelling the JS removal makes react-native-screens throw the red "The screen '[id]'
  // was removed natively but didn't get removed from JS state" error. Let the pop through, then jump to the origin tab.
  useEffect(() => {
    if (!origin) return;
    return navigation.addListener('beforeRemove', (e) => {
      const type = e.data.action.type;
      if (leaving.current || (type !== 'POP' && type !== 'GO_BACK')) return;
      leaving.current = true;
      const tabs = navigation.getParent();
      setTimeout(() => {
        try {
          tabs?.navigate(origin as never);
        } catch {
          /* origin tab unavailable: the pop already returned to the chat list */
        }
      }, 0);
    });
  }, [navigation, origin]);

  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
    }, []),
  );

  return leave;
}

function DmShell({ chatsBase, shellId }: { chatsBase: string; shellId: string }) {
  const { name } = useLocalSearchParams<{ name?: string }>();
  const leave = useChatBack(chatsBase);
  const who = shellId.slice(2);
  const [state, setState] = useState<{ id: string | null; error: string | null; userId: string | null }>({ id: null, error: null, userId: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const userId = dmShellUserId(shellId) === HR_SHELL_USER ? await resolveHrUserId() : who;
      if (!alive) return;
      if (!userId) {
        setState({ id: null, userId: null, error: 'No HR contact was found yet. Pick someone from People.' });
        return;
      }
      const r = await resolveDmChannel(userId);
      if (!alive) return;
      if (r.ok && r.id) {
        rememberDm(userId, r.id);
        setState({ id: r.id, error: null, userId });
      } else setState({ id: null, userId, error: r.error ?? 'Could not open this chat.' });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shellId, attempt]);

  if (state.id) {
    const seed: ChatThread = {
      id: state.id,
      kind: 'dm',
      title: name ? String(name) : 'Chat',
      subtitle: 'Direct message',
      unread: 0,
      preview: '',
      at: '',
      messages: [],
      memberIds: state.userId ? [state.userId] : [],
      peerId: state.userId ?? undefined,
    };
    return <ChatThreadInner chatsBase={chatsBase} id={state.id} seed={seed} />;
  }

  const title = name ? String(name) : 'Chat';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable onPress={leave} hitSlop={10} style={styles.backBtn} accessibilityLabel="Back">
          <Icon name="back" size={20} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Text style={styles.sub} numberOfLines={1}>{state.error ? 'Could not open' : 'Opening chat…'}</Text>
        </View>
      </View>
      {state.error ? (
        <View style={{ padding: 20, gap: 10 }}>
          <Text style={{ color: colors.ink, fontFamily: font.semibold }}>Could not open this chat</Text>
          <Text style={{ color: colors.muted, fontFamily: font.regular }}>{state.error}</Text>
          <Pressable
            onPress={() => {
              setState({ id: null, error: null, userId: null });
              setAttempt((n) => n + 1);
            }}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
      )}
    </SafeAreaView>
  );
}

function ChatThreadInner({ chatsBase, id, seed }: { chatsBase: string; id: string; seed?: ChatThread }) {
  const { adviseTicket } = useLocalSearchParams<{ adviseTicket?: string }>();
  const router = useRouter();
  const leave = useChatBack(chatsBase);

  // Paint from what we already know, synchronously: this session's copy, else the header from the chat list.
  const [boot] = useState(() => {
    const hit = peekChat(id);
    const list = swrPeek<{ threads: ChatThread[] }>(TAB_KEYS.chats)?.value?.threads;
    const header = hit?.thread ?? headerThread(id, [list]) ?? seed ?? null;
    // How many messages were unread when this chat was opened (the NEW MESSAGES divider is placed from it, once).
    const unreadAtOpen = Math.max(peekChannelUnread(id), header?.unread ?? 0);
    return { chat: hit, header, unreadAtOpen };
  });
  const [dividerId, setDividerId] = useState<string | null>(null);
  const dividerDone = useRef(boot.unreadAtOpen <= 0);
  const [fresh, setFresh] = useState(false); // first answer from the server for this visit
  const [thread, setThread] = useState<ChatThread | null>(boot.header);
  const [messages, setMessages] = useState<ChatMessage[]>(boot.chat?.messages ?? []);
  const [live, setLive] = useState(!!boot.chat);
  const [loading, setLoading] = useState(!boot.chat);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [openCall, setOpenCall] = useState<ChatCall | null>(null);
  const [picked, setPicked] = useState<PickedMedia[] | null>(null);
  const [viewer, setViewer] = useState<ViewerItem | null>(null);
  // chat v2
  const [pinned, setPinned] = useState<ChatMessage[]>(boot.chat?.meta?.pinned ?? []);
  const [pinnedCount, setPinnedCount] = useState(boot.chat?.meta?.pinnedCount ?? 0);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  // "Reply" to one message (WhatsApp style): shown above the box until sent or cancelled
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  useEffect(() => {
    void refreshGroupAvatars();
  }, []);
  // while this chat is open on screen, its messages do not pop up as notifications
  useFocusEffect(
    useCallback(() => {
      setActiveChat(id);
      return () => setActiveChat(null);
    }, [id]),
  );
  const [pollOpen, setPollOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [mention, setMention] = useState<{ people: MentionPerson[]; groups: MentionGroup[] }>({ people: [], groups: [] });
  const [myName, setMyName] = useState<string | undefined>(undefined);
  const metaRef = useRef<OpenedMeta | undefined>(boot.chat?.meta);
  const pickedMentions = useRef<MentionTarget[]>([]);

  const messagesRef = useRef<ChatMessage[]>(boot.chat?.messages ?? []);
  const threadRef = useRef<ChatThread | null>(boot.header);
  const hasMoreRef = useRef(boot.chat?.hasMore ?? false);
  const mounted = useRef(true);
  const lastFetch = useRef(0);
  const olderBusy = useRef(false);
  const jobs = useRef(new Map<string, { media: PickedMedia; caption: string }>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const senderNames = useRef(new Map<string, { name?: string; initials?: string }>());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Single place that changes the message list: keeps the ref (no stale closures) and the saved copy in step. */
  const commit = useCallback(
    (next: ChatMessage[]) => {
      messagesRef.current = next;
      setMessages(next);
      for (const m of next) {
        if (m.senderId && m.fromName) senderNames.current.set(m.senderId, { name: m.fromName, initials: m.senderInitials });
      }
      if (mounted.current && threadRef.current) {
        storeChat(id, { thread: threadRef.current, messages: next, hasMore: hasMoreRef.current, fetchedAt: Date.now(), meta: metaRef.current });
      }
    },
    [id],
  );
  const patch = useCallback((fn: (prev: ChatMessage[]) => ChatMessage[]) => commit(fn(messagesRef.current)), [commit]);

  /** Sign pictures/files that have no URL yet in ONE request, after the first paint. */
  const signInBackground = useCallback(
    (list: ChatMessage[]) => {
      const need = list.filter((m) => m.attachmentPath && !m.attachmentUri && !m.sendState);
      if (need.length === 0) return;
      void signMedia(need).then((signed) => {
        if (!mounted.current || signed.size === 0) return;
        patch((prev) => applySigned(prev, signed));
      });
    },
    [patch],
  );

  const applyThread = useCallback((t: ChatThread) => {
    threadRef.current = t;
    setThread(t);
  }, []);

  const revalidate = useCallback(
    async (force = false) => {
      if (!force && Date.now() - lastFetch.current < 3000) return;
      lastFetch.current = Date.now();
      if (!(await hasLiveSession())) {
        // Local demo mode (no backend session): the mock thread.
        const res = await resolveChat(id);
        if (!mounted.current) return;
        if (res.thread) {
          applyThread({ ...res.thread, messages: [] });
          setLive(res.live);
          if (messagesRef.current.length === 0) commit(res.thread.messages ?? []);
        } else setNotFound(true);
        setLoading(false);
        return;
      }
      const r = await fetchChat(id);
      if (!mounted.current) return;
      if (!r.ok) {
        if (r.notFound && !threadRef.current) setNotFound(true);
        else setError(r.error);
        setLoading(false);
        return;
      }
      setError(null);
      setNotFound(false);
      setLive(true);
      if (r.chat.meta) {
        metaRef.current = r.chat.meta;
        setPinned(r.chat.meta.pinned);
        setPinnedCount(r.chat.meta.pinnedCount);
      }
      applyThread({ ...r.chat.thread, messages: [] });
      const prev = messagesRef.current;
      const merged = mergeLatest(prev, r.chat.messages, r.chat.hasMore, hasMoreRef.current);
      // Keep the local picture/clip of messages I just sent (instant, no reload flash) until the app restarts.
      const local = new Map<string, string>();
      for (const m of prev) if (isLocalUri(m.attachmentUri) && !isPendingId(m.id)) local.set(m.id, m.attachmentUri!);
      const next = local.size
        ? merged.messages.map((m) => (local.has(m.id) ? { ...m, attachmentUri: local.get(m.id) } : m))
        : merged.messages;
      hasMoreRef.current = merged.hasMore;
      commit(next);
      setFresh(true);
      setLoading(false);
      signInBackground(next);
    },
    [id, applyThread, commit, signInBackground],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (!peekChat(id) && messagesRef.current.length === 0) {
          const dev = await readChatFromDevice(id);
          if (active && dev && messagesRef.current.length === 0) {
            hasMoreRef.current = dev.hasMore;
            applyThread(dev.thread);
            messagesRef.current = dev.messages;
            setMessages(dev.messages);
            setLive(true);
            setLoading(false);
            signInBackground(dev.messages);
          }
        } else if (messagesRef.current.length) {
          signInBackground(messagesRef.current);
        }
        if (active) void revalidate();
      })();
      return () => {
        active = false;
      };
    }, [id, revalidate, applyThread, signInBackground]),
  );

  const loadOlder = useCallback(async () => {
    if (olderBusy.current || !hasMoreRef.current || !live) return;
    const oldest = messagesRef.current.find((m) => m.createdAt && !isPendingId(m.id));
    if (!oldest?.createdAt) return;
    olderBusy.current = true;
    setLoadingOlder(true);
    try {
      const r = await fetchChat(id, { before: oldest.createdAt, limit: PAGE_SIZE });
      if (!mounted.current || !r.ok) return;
      const have = new Set(messagesRef.current.map((m) => m.id));
      const older = r.chat.messages.filter((m) => !have.has(m.id));
      hasMoreRef.current = r.chat.hasMore;
      const next = [...older, ...messagesRef.current];
      commit(next);
      signInBackground(older);
    } finally {
      olderBusy.current = false;
      if (mounted.current) setLoadingOlder(false);
    }
  }, [id, live, commit, signInBackground]);

  const onRealtimeInsert = useCallback(
    (msg: ChatMessage) => {
      // A thread reply is not part of the main timeline; the parent's reply counter arrives as an update.
      if (msg.parentId) return;
      patch((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        let incoming = msg;
        // My own message coming back: replace its optimistic twin (and keep the local picture so it does not reload).
        const twin = prev.find(
          (m) =>
            m.fromMe &&
            msg.fromMe &&
            ((m.id.startsWith('temp-') && !msg.attachmentKind && m.text === msg.text) ||
              (m.sendState === 'sending' && !!msg.attachmentKind && m.attachment === msg.attachment)),
        );
        if (twin) {
          if (msg.attachmentKind && msg.attachmentKind !== 'file' && twin.attachmentUri) incoming = { ...msg, attachmentUri: twin.attachmentUri };
          jobs.current.delete(twin.id);
          return [...prev.filter((m) => m.id !== twin.id), incoming];
        }
        return [...prev, incoming];
      });
      if (msg.attachmentPath && !msg.attachmentUri) signInBackground([msg]);
      // The peer's message arrived while I am looking at the chat: it is read.
      if (!msg.fromMe && live) void markChannelMessagesRead(id);
    },
    [id, live, patch, signInBackground],
  );

  const onRealtimeUpdate = useCallback(
    (msg: ChatMessage) => {
      patch((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                readAt: msg.readAt ?? m.readAt,
                edited: msg.edited ?? m.edited,
                deleted: msg.deleted ?? m.deleted,
                text: msg.deleted ? '' : msg.text || m.text,
                replyCount: msg.replyCount ?? m.replyCount,
                lastReplyAt: msg.lastReplyAt ?? m.lastReplyAt,
              }
            : m,
        ),
      );
    },
    [patch],
  );

  const lookupSender = useCallback((sid: string) => senderNames.current.get(sid), []);

  useChatMessagesRealtime(id, live, onRealtimeInsert, onRealtimeUpdate, lookupSender);

  // ---------------------------------------------------------------------------------------- chat v2
  const blocked = useBlockedIds();
  const dmBlocked = thread?.kind === 'dm' && !!thread.peerId && blocked.has(thread.peerId);
  const canPost = thread ? thread.canPost !== false && !thread.archived && !dmBlocked : true;
  const canManage = !!thread?.canManage;

  const refreshPins = useCallback(() => {
    void loadPinned(id)
      .then((items) => {
        if (!mounted.current) return;
        setPinned(items.slice(0, 5).map((i) => i.message));
        setPinnedCount(items.length);
      })
      .catch(() => undefined);
  }, [id]);

  const openThread = useCallback(
    (m: ChatMessage) => {
      router.push({ pathname: `${chatsBase}/thread` as never, params: { id: m.id, channelId: id } });
    },
    [router, chatsBase, id],
  );

  const startEdit = useCallback((m: ChatMessage) => {
    setReplyTo(null);
    setEditing(m);
    setText(m.text);
  }, []);

  const startReply = useCallback((m: ChatMessage) => {
    if (m.deleted || m.kind === 'system') return;
    setEditing(null);
    setReplyTo(m);
  }, []);

  const actions = useMessageActions({
    channelId: id,
    patch,
    canPost,
    canManage,
    onEdit: startEdit,
    onOpenThread: openThread,
    onQuote: startReply,
    onPinsChanged: refreshPins,
  });

  useChatLiveExtras(id, live, {
    onMessagesChanged: (ids) => {
      const have = new Set(messagesRef.current.map((m) => m.id));
      for (const mid of ids.slice(0, 20)) if (have.has(mid)) void actions.replaceFromServer(mid);
    },
    onPollChanged: (pollIds) => {
      for (const m of messagesRef.current) if (m.poll && pollIds.includes(m.poll.id)) void actions.replaceFromServer(m.id);
    },
    onPinsChanged: refreshPins,
  });

  const presence = useChatPresence(id, live, myName, thread?.memberCount);

  useEffect(() => {
    let alive = true;
    void getMyProfile().then((p) => {
      if (alive && p?.full_name) setMyName(p.full_name);
    });
    return () => {
      alive = false;
    };
  }, []);

  // My own scheduled messages that came due are delivered by the server's timer (pg_cron) or, without it, right here.
  useFocusEffect(
    useCallback(() => {
      if (!live) return;
      void runDueScheduled();
      const t = setInterval(() => void runDueScheduled(), 60_000);
      return () => clearInterval(t);
    }, [live]),
  );

  // @mention suggestions for what is being typed (people and groups that are valid for THIS chat).
  const mentionQuery = thread && thread.kind !== 'dm' && !editing ? activeMention(text) : null;
  const mentionQ = mentionQuery ? mentionQuery.query : null;
  useEffect(() => {
    if (mentionQ === null || !live) {
      setMention((m) => (m.people.length || m.groups.length ? { people: [], groups: [] } : m));
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      mentionSearch(id, mentionQ)
        .then((r) => {
          if (alive) setMention(r);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [mentionQ, live, id]);

  const pickMentionPerson = (p: MentionPerson) => {
    if (!mentionQuery) return;
    pickedMentions.current.push({ label: p.name, userId: p.id });
    setText(insertMention(text, mentionQuery.start, p.name));
    setMention({ people: [], groups: [] });
  };
  const pickMentionGroup = (g: MentionGroup) => {
    if (!mentionQuery) return;
    pickedMentions.current.push({ label: g.label, group: g.token });
    setText(insertMention(text, mentionQuery.start, g.label));
    setMention({ people: [], groups: [] });
  };

  const onChangeText = (t: string) => {
    setText(t);
    if (t) presence.notifyTyping();
  };

  const labelKey = useMemo(() => {
    const set = new Set<string>(['everyone', 'all', 'managers', 'hr', 'here']);
    for (const m of messages) if (m.fromName) set.add(m.fromName);
    if (myName) set.add(myName);
    if (thread?.deptName) set.add(thread.deptName);
    if (thread?.branchName) set.add(thread.branchName);
    for (const t of pickedMentions.current) set.add(t.label);
    return [...set].sort().join('\u0001');
  }, [messages, myName, thread?.deptName, thread?.branchName]);
  const labels = useMemo(() => labelKey.split('\u0001'), [labelKey]);

  useEffect(() => {
    if (!adviseTicket) return;
    let cancelled = false;
    void resolveTicketItem(String(adviseTicket)).then(({ ticket, live: isLive }) => {
      if (cancelled) return;
      if (ticket) {
        setText(`Recommendation on ticket “${ticket.title}” (${ticket.workerName}): `);
        return;
      }
      if (!isLive) {
        const t = getTicket(String(adviseTicket));
        if (t) setText(`Recommendation on ticket “${t.title}” (${t.workerName}): `);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adviseTicket]);

  // "Call in progress · Join" banner. Ringing is handled app-wide by IncomingCallListener.
  useEffect(() => {
    let active = true;
    let unsub: () => void = () => {};
    // Not on the critical path: let the chat paint first.
    const t = setTimeout(() => {
      void (async () => {
        const open = await getOpenCallForChannel(id);
        if (!active) return;
        setOpenCall(open);
        const sub = subscribeChannelCalls(id, (c) => {
          if (c.status === 'ringing' || c.status === 'active') setOpenCall(c);
          else setOpenCall((prev) => (prev?.id === c.id ? null : prev));
        });
        if (!active) sub.unsubscribe();
        else unsub = sub.unsubscribe;
      })();
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
      unsub();
    };
  }, [id]);

  const openCallScreen = (callId: string, kind: CallKind, role: 'caller' | 'callee') => {
    if (!thread) return;
    router.push({
      pathname: `${chatsBase}/call` as never,
      params: {
        callId,
        channelId: thread.id,
        title: encodeURIComponent(thread.title),
        kind,
        role,
        live: '1',
      },
    });
  };

  const joinOpenCall = (call: ChatCall) => {
    void (async () => {
      const perms = await ensureCallPermissions(call.kind);
      if (!perms.micGranted) {
        alertPermissionNeeded(call.kind, perms.blocked);
        return;
      }
      const res = await acceptCall(call.id);
      if (!res.ok) {
        Alert.alert('Call', res.error ?? 'Could not join the call.');
        if (res.code === 'call_ended') setOpenCall(null);
        return;
      }
      openCallScreen(call.id, call.kind, 'callee');
    })();
  };

  const beginCall = (kind: CallKind) => {
    if (!thread) return;
    void (async () => {
      const perms = await ensureCallPermissions(kind);
      if (!perms.micGranted) {
        alertPermissionNeeded(kind, perms.blocked);
        return;
      }
      const res = await startCall(thread.id, kind);
      if (!res.ok || !res.call) {
        if (res.error === 'call_in_progress' && res.inProgressCallId) {
          const existing = await getOpenCallForChannel(thread.id);
          if (existing) {
            Alert.alert('Call in progress', 'Someone is already on a call in this chat. Join it?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Join', onPress: () => joinOpenCall(existing) },
            ]);
            return;
          }
        }
        Alert.alert(
          'Calls',
          res.error ? res.error : 'Could not start the call. Check your connection and try again.',
        );
        return;
      }
      if (res.call.status !== 'ringing' && res.call.status !== 'active') {
        const busyNote = res.busyUserIds?.length ? 'They are busy on another call.' : 'Nobody could be rung.';
        Alert.alert('Calls', busyNote);
        return;
      }
      openCallScreen(res.call.id, kind, 'caller');
    })();
  };

  const openProfile = useCallback(
    (userId?: string) => {
      if (!userId || !live) return;
      setPersonId(userId);
    },
    [live],
  );

  // ----------------------------------------------------------------------------------------------- sending

  /** Upload one picked file. The bubble is already on screen (sending…); it turns into the real message or "Tap to retry". */
  const runUpload = useCallback(
    async (localId: string) => {
      const job = jobs.current.get(localId);
      if (!job) return;
      const { media, caption } = job;
      patch((list) => list.map((m) => (m.id === localId ? { ...m, sendState: 'sending', progress: 0, sendError: undefined } : m)));
      let last = 0;
      const res = await sendMessage(
        id,
        caption,
        {
          kind: media.kind,
          uri: media.uri,
          label: media.label,
          mimeType: media.mimeType,
          size: media.size,
          width: media.width,
          height: media.height,
        },
        {
          onProgress: (f) => {
            if (f - last >= 0.04 || f >= 1) {
              last = f;
              patch((list) => list.map((m) => (m.id === localId ? { ...m, progress: f } : m)));
            }
          },
        },
      );
      if (!res.ok) {
        patch((list) =>
          list.map((m) => (m.id === localId ? { ...m, sendState: 'failed', sendError: res.error ?? 'Could not send. Tap to retry.' } : m)),
        );
        return;
      }
      jobs.current.delete(localId);
      const keepLocal = media.kind === 'image' || media.kind === 'video' || media.kind === 'audio';
      const real: ChatMessage = {
        ...(res.message ??
          ({
            id: res.id ?? `local-${Date.now()}`,
            fromMe: true,
            text: caption,
            at: formatAt(new Date().toISOString()),
            attachment: media.label,
            attachmentKind: media.kind,
            attachmentW: media.width,
            attachmentH: media.height,
          } as ChatMessage)),
      };
      if (keepLocal) real.attachmentUri = media.uri;
      patch((list) => {
        const idx = list.findIndex((m) => m.id === localId);
        const rest = list.filter((m) => m.id !== localId);
        if (rest.some((m) => m.id === real.id)) return rest; // realtime already delivered it
        if (idx < 0) return [...rest, real];
        return [...rest.slice(0, idx), real, ...rest.slice(idx)];
      });
      if (!keepLocal) signInBackground([real]);
    },
    [id, patch, signInBackground],
  );

  const enqueue = useCallback(
    (localId: string) => {
      queue.current = queue.current.then(() => runUpload(localId)).catch(() => undefined);
    },
    [runUpload],
  );

  const sendPicked = useCallback(
    (list: PreviewSend[]) => {
      setPicked(null);
      const now = new Date().toISOString();
      const ids: string[] = [];
      const fresh: ChatMessage[] = list.map((p, i) => {
        const localId = `local-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
        ids.push(localId);
        jobs.current.set(localId, { media: p.media, caption: p.caption });
        return {
          id: localId,
          fromMe: true,
          text: p.caption,
          at: formatAt(now),
          createdAt: now,
          attachment: p.media.label,
          attachmentUri: p.media.uri,
          attachmentKind: p.media.kind === 'audio' ? 'file' : p.media.kind,
          attachmentMime: p.media.mimeType,
          attachmentSize: p.media.size,
          attachmentW: p.media.width,
          attachmentH: p.media.height,
          sendState: 'sending' as const,
          progress: 0,
        };
      });
      patch((prev) => [...prev, ...fresh]);
      ids.forEach(enqueue);
    },
    [patch, enqueue],
  );

  const addMorePhotos = useCallback(() => {
    void pickMedia('image', 'library').then((res) => {
      if (res.error) return alertPickError('Photos', res.error);
      if (res.items.length) setPicked((cur) => [...(cur ?? []), ...res.items].slice(0, 10));
    });
  }, []);

  const retry = useCallback(
    (m: ChatMessage) => {
      if (m.sendState !== 'failed') return;
      enqueue(m.id);
    },
    [enqueue],
  );

  const discard = useCallback(
    (m: ChatMessage) => {
      jobs.current.delete(m.id);
      patch((list) => list.filter((x) => x.id !== m.id));
    },
    [patch],
  );

  const openMedia = useCallback((m: ChatMessage) => {
    if (!m.attachmentUri || (m.attachmentKind !== 'image' && m.attachmentKind !== 'video')) return;
    setViewer({ kind: m.attachmentKind, uri: m.attachmentUri, caption: m.text && m.text !== m.attachment ? m.text : undefined });
  }, []);

  const sendVoice = (voice: VoiceResult) => {
    if (sending || !thread) return;
    void (async () => {
      setSending(true);
      try {
        const res = await sendVoiceMessage(thread.id, voice);
        if (!res.ok) {
          Alert.alert('Voice message not sent', res.error ?? 'Try again.');
          return;
        }
        const msg: ChatMessage = {
          ...(res.message ??
            ({
              id: res.id ?? `local-${Date.now()}`,
              fromMe: true,
              text: 'Voice message',
              at: 'Now',
              attachmentKind: 'audio',
              audioDurationMs: voice.durationMs,
            } as ChatMessage)),
          // The message row only holds the storage path; the file I just recorded plays instantly from the device.
          attachmentUri: voice.uri,
        };
        patch((m) => (m.some((x) => x.id === msg.id) ? m.map((x) => (x.id === msg.id ? { ...x, attachmentUri: voice.uri } : x)) : [...m, msg]));
      } finally {
        setSending(false);
      }
    })();
  };

  const cancelEdit = () => {
    setEditing(null);
    setText('');
  };

  const saveEdit = () => {
    const body = text.trim();
    const target = editing;
    if (!target || !body) return;
    if (body === target.text.trim()) return cancelEdit();
    const before = target;
    patch((m) => m.map((x) => (x.id === target.id ? { ...x, text: body, edited: true } : x)));
    cancelEdit();
    editMessage(target.id, body).catch((e) => {
      patch((m) => m.map((x) => (x.id === before.id ? { ...x, text: before.text, edited: before.edited } : x)));
      Alert.alert('Edit not saved', friendlyChatError(e instanceof Error ? e.message : String(e)));
    });
  };

  const scheduleAt = (when: Date) => {
    setSchedOpen(false);
    const body = text.trim();
    if (!body) return;
    const { users, groups } = collectMentions(body, pickedMentions.current);
    scheduleMessage(id, body, when, { mentionUsers: users, mentionGroups: groups }).then(
      () => {
        setText('');
        pickedMentions.current = [];
        Alert.alert('Scheduled', `Your message will be sent ${when.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`);
      },
      (e) => Alert.alert('Could not schedule', friendlyChatError(e instanceof Error ? e.message : String(e))),
    );
  };

  const askSchedule = () => {
    if (!text.trim()) {
      Alert.alert('Send later', 'Type your message first, then hold the Send button to choose a time.');
      return;
    }
    setSchedOpen(true);
  };

  const makePoll = async (question: string, options: string[], multi: boolean): Promise<string | null> => {
    try {
      const msg = await createPoll(id, question, options, multi);
      if (msg) patch((m) => (m.some((x) => x.id === msg.id) ? m : [...m, msg]));
      return null;
    } catch (e) {
      return friendlyChatError(e instanceof Error ? e.message : String(e));
    }
  };

  const send = () => {
    if (editing) return saveEdit();
    const body = text.trim();
    if (!body || sending || !thread) return;
    const mentions = collectMentions(body, pickedMentions.current);
    pickedMentions.current = [];
    const optimisticId = `temp-${Date.now()}`;
    const now = new Date().toISOString();
    const quoted = replyTo;
    const quoteView = quoted
      ? { id: quoted.id, name: quoted.fromMe ? 'You' : quoted.fromName, text: quoted.text, mediaKind: quoted.attachmentKind, deleted: false }
      : undefined;
    patch((m) => [...m, { id: optimisticId, fromMe: true, text: body, at: 'Sending…', createdAt: now, sendState: undefined, quoteId: quoted?.id, quote: quoteView } as ChatMessage]);
    setText('');
    setReplyTo(null);
    void (async () => {
      setSending(true);
      try {
        const res = await sendMessage(thread.id, body, undefined, { mentionUsers: mentions.users, mentionGroups: mentions.groups, quoteId: quoted?.id });
        if (!res.ok) {
          patch((m) => m.filter((x) => x.id !== optimisticId));
          setText(body);
          if (quoted) setReplyTo(quoted);
          Alert.alert('Message not sent', res.error ?? 'Try again.');
          return;
        }
        const sent =
          res.message ??
          ({ id: res.id ?? `local-${Date.now()}`, fromMe: true, text: body, at: 'Now', createdAt: now } as ChatMessage);
        // keep the quote text we already know (the database copy of a brand-new message has only the id)
        const msg: ChatMessage = quoted && !sent.quote ? { ...sent, quoteId: quoted.id, quote: quoteView } : sent;
        patch((m) => {
          const without = m.filter((x) => x.id !== optimisticId);
          if (without.some((x) => x.id === msg.id)) return without;
          return [...without, msg];
        });
      } finally {
        setSending(false);
      }
    })();
  };

  // Inverted list: newest at the bottom and the chat OPENS at the newest message without scrolling; older pages load at the top.
  const data = useMemo(() => messages.filter((m) => !m.parentId && !(m.senderId && blocked.has(m.senderId))).reverse(), [messages, blocked]);
  const dataRef = useRef<ChatMessage[]>([]);
  dataRef.current = data;
  const jumpToQuote = useCallback((qid: string) => {
    const idx = dataRef.current.findIndex((m) => m.id === qid);
    if (idx < 0) {
      Alert.alert('Older message', 'This message is further back. Scroll up in the chat to reach it.');
      return;
    }
    try {
      listRef.current?.scrollToIndex({ index: idx, viewPosition: 0.5, animated: true });
    } catch {
      /* row not measured yet */
    }
  }, []);
  const resolveQuote = useCallback((qid: string): ChatMessage['quote'] | undefined => {
    const m = messagesRef.current.find((x) => x.id === qid);
    return m ? { id: m.id, name: m.fromMe ? 'You' : m.fromName, text: m.text, mediaKind: m.attachmentKind, deleted: !!m.deleted } : undefined;
  }, []);
  // NEW MESSAGES divider: placed once, above the oldest of the messages that were unread when the chat opened.
  useEffect(() => {
    if (dividerDone.current || !live || !fresh) return;
    const others = messages.filter((m) => !m.parentId && !m.fromMe && !isPendingId(m.id) && !(m.senderId && blocked.has(m.senderId)));
    if (others.length === 0) return;
    dividerDone.current = true;
    const first = others[Math.max(0, others.length - boot.unreadAtOpen)];
    if (first) setDividerId(first.id);
  }, [messages, live, fresh, boot.unreadAtOpen, blocked]);
  const beginCallRef = useRef(beginCall);
  beginCallRef.current = beginCall;
  const canCallBack = !!thread && thread.kind !== 'restricted';
  const callBack = useCallback((k: CallKind) => beginCallRef.current(k), []);
  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <>
      {item.id === dividerId ? (
        <View style={styles.newDiv} accessibilityRole="header" accessibilityLabel="New messages">
          <View style={styles.newLine} />
          <Text style={styles.newText}>NEW MESSAGES</Text>
          <View style={styles.newLine} />
        </View>
      ) : null}
      <MessageRow
        item={item}
        live={live}
        labels={labels}
        canManage={canManage}
        onOpenProfile={openProfile}
        onOpenMedia={openMedia}
        onRetry={retry}
        onDiscard={discard}
        onLongPress={actions.onLongPress}
        onReact={actions.react}
        onWho={actions.showWho}
        onVote={actions.vote}
        onEndPoll={actions.endPoll}
        onVoters={actions.showVoters}
        onOpenThread={openThread}
        onCallBack={canCallBack ? callBack : undefined}
        onReply={canPost ? startReply : undefined}
        onJumpToQuote={jumpToQuote}
        resolveQuote={resolveQuote}
      />
      </>
    ),
    [dividerId, live, labels, canManage, openProfile, openMedia, retry, discard, actions.onLongPress, actions.react, actions.showWho, actions.vote, actions.endPoll, actions.showVoters, openThread, canCallBack, callBack, canPost, startReply, jumpToQuote, resolveQuote],
  );

  if (!thread) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        {notFound ? (
          <Text style={{ padding: 20 }}>Chat not found</Text>
        ) : error ? (
          <View style={{ padding: 20, gap: 10 }}>
            <Text style={{ color: colors.ink, fontFamily: font.semibold }}>Could not open this chat</Text>
            <Text style={{ color: colors.muted, fontFamily: font.regular }}>{error}</Text>
            <Pressable onPress={() => void revalidate(true)} style={styles.retryBtn}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={8}
      >
        <View style={styles.header}>
          <Pressable
            onPress={leave}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityLabel="Back"
          >
            <Icon name="back" size={20} color={colors.ink} />
          </Pressable>
          <Pressable
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}
            disabled={!live}
            onPress={() =>
              thread.kind === 'dm' && thread.memberIds?.[0] ? openProfile(thread.memberIds[0]) : router.push({ pathname: `${chatsBase}/info` as never, params: { id } })
            }
            accessibilityLabel={thread.kind === 'dm' ? `Open ${thread.title}'s profile` : `Open ${thread.title} details`}
          >
            {thread.kind === 'dm' ? (
              <Avatar initials={thread.title.slice(0, 2).toUpperCase()} userId={thread.memberIds?.[0]} size={38} />
            ) : (
              <KindTile kind={thread.kind} size={38} channelId={thread.id} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>{thread.title}</Text>
            <Text style={[styles.sub, presence.typing.length > 0 && { color: colors.teal }]} numberOfLines={1}>
              {presence.typing.length > 0
                ? `${presence.typing.slice(0, 2).join(', ')} ${presence.typing.length === 1 ? 'is' : 'are'} typing…`
                : live
                  ? `${thread.subtitle}${presence.online > 0 ? ` · ${presence.online} online` : ''}`
                  : thread.subtitle}
            </Text>
            </View>
          </Pressable>
          <View style={styles.headerActions}>
            {/* Voice/video call buttons — signaling via chat_calls; media needs EAS/dev-client WebRTC */}
            {/* every chat type can start a call (branch and department chats too) */}
            {thread.kind !== 'restricted' ? (
              <>
                <Pressable
                  style={styles.callBtn}
                  onPress={() => beginCall('voice')}
                  accessibilityLabel="Voice call"
                  hitSlop={8}
                >
                  <Icon name="phone" size={18} color={colors.teal} />
                </Pressable>
                <Pressable
                  style={styles.callBtn}
                  onPress={() => beginCall('video')}
                  accessibilityLabel="Video call"
                  hitSlop={8}
                >
                  <Icon name="videocam" size={18} color={colors.teal} />
                </Pressable>
              </>
            ) : null}
            {thread.kind === 'general' && thread.memberCount === undefined ? (
              <Pressable onPress={() => router.push(`${chatsBase}/general-members` as never)}>
                <Text style={styles.members}>Members</Text>
              </Pressable>
            ) : null}
            {live ? (
              <Pressable style={styles.callBtn} onPress={() => setSearchOpen(true)} accessibilityLabel="Search in this chat" hitSlop={8}>
                <Icon name="search" size={18} color={colors.teal} />
              </Pressable>
            ) : null}
            {live ? (
              <Pressable
                style={styles.callBtn}
                onPress={() => router.push({ pathname: `${chatsBase}/info` as never, params: { id } })}
                accessibilityLabel="Chat info"
                hitSlop={8}
              >
                <Icon name="info" size={18} color={colors.teal} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {adviseTicket ? (
          <View style={styles.adviseBanner}>
            <Text style={styles.adviseText}>
              Advising HR on a ticket — this is a DM, not a ticket action.
            </Text>
          </View>
        ) : null}

        {openCall ? (
          <View style={styles.incomingBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.incomingTitle}>
                {openCall.kind === 'video' ? 'Video' : 'Voice'} call in progress
              </Text>
              <Text style={styles.incomingSub}>Tap Join to take part</Text>
            </View>
            <Pressable
              style={styles.incomingAccept}
              onPress={() => joinOpenCall(openCall)}
              accessibilityLabel="Join call"
            >
              <Text style={styles.incomingBtnText}>Join</Text>
            </Pressable>
          </View>
        ) : null}

        {error && messages.length > 0 ? (
          <Pressable style={styles.offlineBar} onPress={() => void revalidate(true)}>
            <Text style={styles.offlineText}>Couldn’t refresh · showing saved messages · tap to retry</Text>
          </Pressable>
        ) : null}

        {pinnedCount > 0 && pinned[0] ? (
          <Pressable
            style={styles.pinBar}
            onPress={() => router.push({ pathname: `${chatsBase}/info` as never, params: { id, tab: 'pinned' } })}
            accessibilityRole="button"
            accessibilityLabel={`${pinnedCount} pinned messages`}
          >
            <Ionicons name="pin" size={14} color={colors.gold} />
            <Text style={styles.pinText} numberOfLines={1}>
              {pinned[0].text || pinned[0].attachment || 'Pinned message'}
            </Text>
            {pinnedCount > 1 ? <Text style={styles.pinCount}>+{pinnedCount - 1}</Text> : null}
          </Pressable>
        ) : null}

        <FlatList
          ref={listRef}
          onScrollToIndexFailed={() => undefined}
          inverted
          data={data}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingVertical: 12 }}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === 'android'}
          onEndReachedThreshold={0.4}
          onEndReached={() => void loadOlder()}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            loadingOlder ? (
              <ActivityIndicator color={colors.teal} style={{ marginVertical: 12 }} />
            ) : !hasMoreRef.current && !loading && thread ? (
              <ChatIntro thread={thread} />
            ) : null
          }
          ListEmptyComponent={
            loading ? (
              <View style={{ transform: [{ scaleY: -1 }], padding: 30 }}>
                <ActivityIndicator color={colors.teal} />
              </View>
            ) : (
              <Text style={[styles.empty, { transform: [{ scaleY: -1 }] }]}>No messages yet. Say hello 👋</Text>
            )
          }
        />

        {canPost ? (
          <>
            {editing ? (
              <View style={styles.editBar}>
                <Ionicons name="create-outline" size={16} color={colors.teal} />
                <Text style={styles.editText} numberOfLines={1}>Editing message</Text>
                <Pressable onPress={cancelEdit} hitSlop={10} accessibilityLabel="Cancel edit">
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}
            {replyTo && !editing ? (
              <View style={styles.replyBar}>
                <View style={styles.replyBarLine} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.replyBarName} numberOfLines={1}>Replying to {replyTo.fromMe ? 'yourself' : replyTo.fromName ?? 'this message'}</Text>
                  <Text style={styles.replyBarText} numberOfLines={1}>
                    {replyTo.text || (replyTo.attachmentKind ? 'Attachment' : 'Message')}
                  </Text>
                </View>
                <Pressable onPress={() => setReplyTo(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel reply">
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ) : null}
            <MentionSuggest people={mention.people} groups={mention.groups} onPickPerson={pickMentionPerson} onPickGroup={pickMentionGroup} />
            <ComposerBar
              value={text}
              onChangeText={onChangeText}
              onSend={send}
              sending={sending}
              onPicked={(items) => setPicked(items)}
              onSendVoice={editing ? undefined : sendVoice}
              sendLabel={editing ? 'Save' : 'Send'}
              onLongPressSend={editing || !live ? undefined : askSchedule}
              extraOptions={
                live && !editing
                  ? [
                      // Polls: chat managers (and either person in a DM) create them; everyone who can post votes.
                      ...(canManage ? [{ key: 'poll', label: 'Poll', icon: 'check' as const, bg: '#E8F3F0', onPress: () => setPollOpen(true) }] : []),
                      { key: 'later', label: 'Send later', icon: 'calendar' as const, bg: '#F5EDD8', onPress: askSchedule },
                    ]
                  : undefined
              }
            />
          </>
        ) : (
          <View style={styles.readOnly}>
            <Ionicons name="lock-closed-outline" size={15} color={colors.muted} />
            <Text style={styles.readOnlyText}>
              {dmBlocked ? 'You blocked this person. Unblock them from their profile or Profile → Blocked users to message again.' : thread.archived ? 'This chat is archived. You can read it but not post.' : 'You can read this chat but not post in it.'}
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>

      <MediaPreviewModal
        items={picked}
        recipient={thread.title}
        onCancel={() => setPicked(null)}
        onSend={sendPicked}
        onAddMore={addMorePhotos}
      />
      <ChatMediaViewer item={viewer} onClose={() => setViewer(null)} />
      {searchOpen ? (
        <View style={styles.searchLayer}>
          <InChatSearch
            channelId={id}
            onClose={() => setSearchOpen(false)}
            onPick={(hit) => {
              setSearchOpen(false);
              const target = hit.parent_id ?? hit.id;
              const idx = data.findIndex((m) => m.id === target);
              if (idx < 0) {
                if (hit.parent_id) openThread({ id: target } as ChatMessage);
                else Alert.alert('Older message', 'This message is further back. Scroll up in the chat to reach it.');
                return;
              }
              setTimeout(() => {
                try {
                  listRef.current?.scrollToIndex({ index: idx, viewPosition: 0.5, animated: true });
                } catch {
                  /* row not measured yet */
                }
              }, 60);
              if (hit.parent_id) openThread({ id: target } as ChatMessage);
            }}
          />
        </View>
      ) : null}
      {actions.sheets}
      <PollCreateSheet visible={pollOpen} onClose={() => setPollOpen(false)} onCreate={makePoll} />
      <ScheduleSheet visible={schedOpen} onClose={() => setSchedOpen(false)} onPick={scheduleAt} />
      <PersonSheet userId={personId} chatsBase={chatsBase} onClose={() => setPersonId(null)} />
    </SafeAreaView>
  );
}

function ChatIntro({ thread }: { thread: ChatThread }) {
  const dm = thread.kind === 'dm';
  const what =
    dm ? `your conversation with ${thread.title}`
    : thread.kind === 'general' ? 'the company chat'
    : thread.kind === 'branch' ? `the ${thread.branchName ?? thread.title} branch chat`
    : thread.kind === 'department' ? `the ${thread.deptName ?? thread.title} chat`
    : thread.kind === 'restricted' ? `the ${thread.title} private chat`
    : `${thread.title}`;
  return (
    <View style={styles.intro}>
      {dm ? <Avatar initials={thread.title.slice(0, 2).toUpperCase()} userId={thread.memberIds?.[0]} size={72} /> : <KindTile kind={thread.kind} size={72} channelId={thread.id} />}
      <Text style={styles.introTitle} numberOfLines={2}>{thread.title}</Text>
      <Text style={styles.introBody}>This is the beginning of {what}.</Text>
      {!dm && thread.memberCount ? <Text style={styles.introMeta}>{thread.memberCount} {thread.memberCount === 1 ? 'person' : 'people'}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: 'center', paddingTop: 28, paddingBottom: 18, paddingHorizontal: 32, gap: 6 },
  introTitle: { fontFamily: font.bold, fontSize: 21, color: colors.ink, textAlign: 'center', marginTop: 8 },
  introBody: { fontFamily: font.regular, fontSize: 13.5, color: colors.muted, textAlign: 'center' },
  introMeta: { fontFamily: font.medium, fontSize: 12, color: colors.teal, marginTop: 2 },
  newDiv: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  newLine: { flex: 1, height: 1, backgroundColor: '#D9534F' },
  newText: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 1, color: '#D9534F' },
  rowPad: { paddingHorizontal: 16, paddingVertical: 5 },
  empty: { textAlign: 'center', color: colors.muted, fontFamily: font.regular, padding: 30 },
  retryBtn: { alignSelf: 'flex-start', backgroundColor: colors.teal, borderRadius: radius.full, paddingHorizontal: 16, paddingVertical: 10 },
  retryText: { color: '#fff', fontFamily: font.semibold },
  offlineBar: { backgroundColor: colors.softGold, paddingHorizontal: 14, paddingVertical: 8 },
  offlineText: { fontFamily: font.regular, fontSize: 12, color: colors.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.surface,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  callBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  members: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  searchLayer: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 62, zIndex: 20 },
  pinBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.softGold, borderBottomWidth: 1, borderBottomColor: colors.line },
  pinText: { flex: 1, fontFamily: font.medium, fontSize: 13, color: colors.ink },
  pinCount: { fontFamily: font.bold, fontSize: 12, color: colors.goldDeep },
  editBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.tealMist, borderTopWidth: 1, borderTopColor: colors.line },
  editText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  readOnly: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16, paddingHorizontal: 16, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  readOnlyText: { fontFamily: font.regular, fontSize: 13, color: colors.muted, flexShrink: 1, textAlign: 'center' },
  adviseBanner: {
    backgroundColor: colors.softGold,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  adviseText: { fontFamily: font.regular, fontSize: 12, color: colors.ink },
  incomingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.tealDark,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  incomingTitle: { fontFamily: font.semibold, fontSize: 14, color: '#fff' },
  incomingSub: { fontFamily: font.regular, fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  incomingDecline: {
    backgroundColor: colors.danger,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  incomingAccept: {
    backgroundColor: colors.success,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  incomingBtnText: { color: '#fff', fontFamily: font.semibold, fontSize: 12 },
  bubble: {
    maxWidth: '82%',
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  swipeIcon: { width: 56, alignItems: 'center', justifyContent: 'center' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.tealMist, borderTopWidth: 1, borderTopColor: colors.line },
  replyBarLine: { width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.teal },
  replyBarName: { fontFamily: font.semibold, fontSize: 12.5, color: colors.teal },
  replyBarText: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 1 },
  themRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'flex-start', maxWidth: '94%' },
  themCol: { flexShrink: 1 },
  bubbleInRow: { maxWidth: '100%' },
  me: { alignSelf: 'flex-end', backgroundColor: colors.teal },
  mentioned: { borderColor: colors.gold, borderWidth: 1.5 },
  system: { textAlign: 'center', fontFamily: font.regular, fontSize: 12, color: colors.muted, paddingVertical: 4 },
  them: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  from: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, marginBottom: 2 },
  msg: { fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 20 },
  atRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, alignSelf: 'flex-end' },
  ticks: { fontFamily: font.semibold, fontSize: 11, letterSpacing: -0.5 },
  ticksSent: { color: 'rgba(255,255,255,0.65)' },
  ticksRead: { color: '#7DD3FC' },
  at: { fontFamily: font.regular, fontSize: 10, color: colors.muted },
  videoStub: {
    marginTop: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.soft,
  },
  videoStubMe: { backgroundColor: 'rgba(255,255,255,0.18)' },
  attachChip: {
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.soft,
    alignSelf: 'flex-start',
  },
  attachMe: { backgroundColor: 'rgba(255,255,255,0.2)' },
  attach: { fontFamily: font.medium, fontSize: 12, color: colors.teal },
});
