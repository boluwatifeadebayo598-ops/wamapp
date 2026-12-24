import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LoadErrorState } from './LoadErrorState';
import { ListSkeleton } from './ListSkeleton';
import { Screen } from './Screen';
import { ChatRowView, type RowAction } from './chat/ChatRowView';
import { ChatSearchPanel } from './chat/ChatSearchPanel';
import { MuteSheet } from './chat/MuteSheet';
import { PersonSheet } from './chat/PersonSheet';
import { EmptyNote, Sheet, SheetRow, UNREAD_GREEN } from './chat/ui';
import type { ChatThread } from '../data/mock';
import { loadChatList, getChatHomeMeta, type ChatHomeMeta } from '../lib/chat';
import { buildChatRows, type ChatRow } from '../lib/chatListModel';
import { accentOf, initialsOf } from '../lib/chatAccent';
import { setChatHidden, setChatPinned, setMute } from '../lib/chatV2';
import { getMyProfile } from '../lib/session';
import { getHqBranchId } from '../lib/orgCatalog';
import { useLoadError } from '../hooks/useLoadError';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { prefetchChat, prefetchChats } from '../lib/chatThread';
import { TAB_KEYS } from '../lib/tabData';
import { onChatActivity, useChatUnread } from '../lib/chatUnread';
import { getAuthUserId } from '../lib/session';
import { swrSet } from '../utils/swrCache';
import { refreshGroupAvatars } from '../lib/groupAvatar';
import { colors, font, radius } from '../theme/tokens';

export type ChatListScreenProps = {
  /** e.g. "/(ceo)/chats" — navigation base for threads / directory / create-group */
  chatsBase: string;
};

function setupHrefForChatsBase(chatsBase: string): string | null {
  if (chatsBase.startsWith('/(ceo)')) return '/(ceo)/structure';
  if (chatsBase.startsWith('/(hr)')) return '/(hr)/setup';
  return null;
}

function inviteHrefForChatsBase(chatsBase: string): string | null {
  if (chatsBase.startsWith('/(ceo)')) return '/(ceo)/people/activation';
  if (chatsBase.startsWith('/(hr)')) return '/(hr)/people/activation';
  return null;
}

type ChatListResult = Awaited<ReturnType<typeof loadChatList>>;
type Override = { pinned?: boolean; muted?: boolean; mutedUntil?: string | null; hidden?: boolean };

// Which sections the person collapsed; remembered on the device, and kept in memory so reopening the tab is instant.
const collapsedMem: Record<string, Record<string, boolean>> = {};
let homeBranchMem: string | null = null;
const collapsedKey = (uid: string) => `wam.chat.collapsed.${uid}`;

export function ChatListScreen({ chatsBase }: ChatListScreenProps) {
  const router = useRouter();
  const inviteHref = inviteHrefForChatsBase(chatsBase);
  const setupHref = setupHrefForChatsBase(chatsBase);
  const [q, setQ] = useState('');
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [home, setHome] = useState<ChatHomeMeta>(getChatHomeMeta());
  const [live, setLive] = useState(false);
  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const unread = useChatUnread();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showArchived, setShowArchived] = useState(false);
  const [local, setLocal] = useState<Record<string, Override>>({});
  const [muteFor, setMuteFor] = useState<ChatThread | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const uidRef = useRef<string | null>(null);
  // own location: the person's branch, or headquarters for the CEO (who has no home branch)
  const [homeBranchId, setHomeBranchId] = useState<string | null>(homeBranchMem);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const me = await getMyProfile();
      const id = me?.branch_id ?? (await getHqBranchId());
      if (alive && id) {
        homeBranchMem = id;
        setHomeBranchId(id);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // ---- remembered collapse state
  useEffect(() => {
    let alive = true;
    void (async () => {
      const uid = await getAuthUserId();
      if (!uid || !alive) return;
      uidRef.current = uid;
      if (collapsedMem[uid]) {
        setCollapsed(collapsedMem[uid]);
        return;
      }
      try {
        const raw = await AsyncStorage.getItem(collapsedKey(uid));
        const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
        collapsedMem[uid] = parsed;
        if (alive) setCollapsed(parsed);
      } catch {
        collapsedMem[uid] = {};
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const toggleSection = useCallback((key: string, currentlyCollapsed: boolean) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !currentlyCollapsed };
      const uid = uidRef.current;
      if (uid) {
        collapsedMem[uid] = next;
        void AsyncStorage.setItem(collapsedKey(uid), JSON.stringify(next)).catch(() => {});
      }
      return next;
    });
  }, []);

  const applyList = useCallback(
    ({ threads: next, live: isLive, error, home: h }: ChatListResult, cached?: boolean) => {
      if (!cached && isLive && !error) void refreshGroupAvatars();
      setThreads(next);
      setLive(isLive);
      setLoadError(error ?? null);
      if (h) setHome(h);
      setLocal({}); // server state is now the truth
      // Warm the chats people open most (General, unread, recent) so tapping one is instant.
      if (!cached && isLive && !error) prefetchChats(next);
    },
    [setLoadError],
  );

  // Stale-while-revalidate: cached list paints at once (memory, then device), the refresh happens behind it.
  const { loading } = useSwrFocus({
    key: TAB_KEYS.chats,
    load: loadChatList,
    tick,
    cacheable: (r: ChatListResult) => !r.error && r.threads.length > 0,
    onData: applyList,
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  // A message from someone else arrived: refresh previews/order behind the scenes (badges update instantly via the store).
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onChatActivity(() => {
      if (timer) return; // one refresh for a burst of messages
      timer = setTimeout(() => {
        timer = null;
        void loadChatList().then((r) => {
          if (!alive || r.error || r.threads.length === 0) return;
          swrSet(TAB_KEYS.chats, r);
          applyList(r);
        });
      }, 400);
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      off();
    };
  }, [applyList]);

  // ---- rows
  const shown = useMemo(
    () => threads.map((t) => (local[t.id] ? { ...t, ...local[t.id] } : t)),
    [threads, local],
  );
  const countFor = useCallback((c: ChatThread) => (unread.ready ? (unread.byChannel[c.id] ?? 0) : c.unread), [unread]);
  const rows = useMemo(
    () =>
      buildChatRows(shown, {
        hasBranches: !!home.hasBranches,
        homeBranchId,
        collapsed,
        showArchived,
        unreadOf: countFor,
        canManageOrg: home.role === 'ceo' || home.role === 'hr',
        workspace: typeof home.deptCount === 'number' ? { deptCount: home.deptCount, branchCount: home.branchCount ?? 0 } : null,
      }),
    [shown, home.hasBranches, homeBranchId, home.role, home.deptCount, home.branchCount, collapsed, showArchived, countFor],
  );
  const archivedCount = useMemo(() => shown.filter((t) => t.hidden && !t.archived).length, [shown]);

  const openChat = useCallback((id: string) => router.push(`${chatsBase}/${id}` as never), [router, chatsBase]);
  const onOpen = useCallback((t: ChatThread) => openChat(t.id), [openChat]);
  const onWarm = useCallback((t: ChatThread) => prefetchChat(t.id), []);

  const patch = (id: string, o: Override) => setLocal((p) => ({ ...p, [id]: { ...p[id], ...o } }));
  const refreshSoon = () => {
    void loadChatList().then((r) => {
      if (r.error || r.threads.length === 0) return;
      swrSet(TAB_KEYS.chats, r);
      applyList(r);
    });
  };

  const onAction = useCallback((t: ChatThread, a: RowAction) => {
    if (a === 'pin') {
      patch(t.id, { pinned: !t.pinned });
      void setChatPinned(t.id, !t.pinned).then(refreshSoon, () => patch(t.id, { pinned: !!t.pinned }));
    } else if (a === 'archive') {
      patch(t.id, { hidden: !t.hidden });
      void setChatHidden(t.id, !t.hidden).then(refreshSoon, () => patch(t.id, { hidden: !!t.hidden }));
    } else if (t.muted) {
      patch(t.id, { muted: false, mutedUntil: null });
      void setMute(t.id, 'off').then(refreshSoon, () => patch(t.id, { muted: true }));
    } else {
      setMuteFor(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canCreateGroup = home.v2 ? home.canCreateGroup : chatsBase.startsWith('/(hr)') || chatsBase.startsWith('/(ceo)');
  const totalUnread = unread.ready ? unread.total : threads.reduce((n, t) => n + (t.muted ? 0 : t.unread), 0);
  const mentionTotal = Object.values(unread.mentions).reduce((n, v) => n + (v || 0), 0);
  const searching = q.trim().length > 0;
  const trulyEmpty = !loading && !loadError && threads.length === 0;
  const orgName = home.orgName || 'Your company';
  const people = home.memberTotal ?? null;

  const openFirstMention = useCallback(() => {
    const id = Object.keys(unread.mentions).find((k) => (unread.mentions[k] ?? 0) > 0);
    if (id) openChat(id);
  }, [unread.mentions, openChat]);

  const renderItem = useCallback(
    ({ item }: { item: ChatRow }) => {
      if (item.t === 'hdr') {
        const open = item.collapseKey ? !item.collapsed : true;
        if (item.kind === 'branch') {
          const ac = accentOf(item.accent);
          const drill = !!item.drill;
          return (
            <Pressable
              onPress={() => {
                if (drill && item.branchId) router.push({ pathname: `${chatsBase}/branch`, params: { branchId: item.branchId } } as never);
                else if (item.collapseKey) toggleSection(item.collapseKey, !!item.collapsed);
              }}
              style={[st.card, st.branchTop, drill && st.branchDrill, { borderLeftColor: ac.fg }, !drill && !open && st.cardClosed]}
              accessibilityRole="button"
              accessibilityState={drill ? undefined : { expanded: open }}
              accessibilityLabel={`${item.title} branch, ${item.count} chats`}
            >
              <View style={[st.branchMark, { backgroundColor: ac.bg }]}>
                <Text style={[st.branchMarkText, { color: ac.fg }]}>{initialsOf(item.title)}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.branchName} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={st.branchSub} numberOfLines={1}>
                  {item.people ? `${item.people} people · ` : ''}
                  {item.count} {item.count === 1 ? 'chat' : 'chats'}
                </Text>
              </View>
              {(drill || item.collapsed) && item.unread ? (
                <View style={[st.dot, { backgroundColor: UNREAD_GREEN }]}>
                  <Text style={st.dotText}>{item.unread > 999 ? '999+' : item.unread}</Text>
                </View>
              ) : null}
              <Ionicons name={drill ? 'chevron-forward' : open ? 'chevron-up' : 'chevron-down'} size={18} color={ac.fg} />
            </Pressable>
          );
        }
        const iconName =
          item.kind === 'branches' ? 'git-branch-outline' : item.kind === 'pinned' ? 'pin-outline' : item.kind === 'dm' ? 'chatbubble-outline' : item.kind === 'group' ? 'chatbubbles-outline' : item.kind === 'company' ? 'business-outline' : 'layers-outline';
        return (
          <Pressable
            disabled={!item.collapseKey}
            onPress={() => item.collapseKey && toggleSection(item.collapseKey, !!item.collapsed)}
            style={st.hdr}
            accessibilityRole={item.collapseKey ? 'button' : 'header'}
            accessibilityState={item.collapseKey ? { expanded: open } : undefined}
            accessibilityLabel={`${item.title}, ${item.count} chats`}
          >
            <Ionicons name={iconName} size={14} color={colors.teal} />
            <Text style={st.hdrText} numberOfLines={1}>
              {item.title.toUpperCase()}
            </Text>
            <Text style={st.hdrCount}>{item.count}</Text>
            <View style={{ flex: 1 }} />
            {item.collapsed && item.unread ? (
              <View style={st.dot}>
                <Text style={st.dotText}>{item.unread > 999 ? '999+' : item.unread}</Text>
              </View>
            ) : null}
            {item.collapseKey ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={colors.muted} /> : null}
          </Pressable>
        );
      }
      if (item.t === 'more') {
        return (
          <Pressable onPress={() => toggleSection(item.collapseKey, false)} style={[st.card, st.more]}>
            <Text style={st.moreText}>{item.label}</Text>
          </Pressable>
        );
      }
      if (item.t === 'hint') {
        return (
          <View style={st.hint}>
            <View style={st.hintIcon}>
              <Ionicons name={item.icon} size={20} color={colors.teal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.hintTitle}>{item.title}</Text>
              <Text style={st.hintBody}>{item.body}</Text>
              {item.cta === 'team' && setupHref ? (
                <Pressable onPress={() => router.push(setupHref as never)} style={st.hintBtn} accessibilityRole="button">
                  <Text style={st.hintBtnText}>Set up departments</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      }
      const t = item.thread;
      const ac = item.accent !== undefined ? accentOf(item.accent) : null;
      return (
        <View
          style={[
            st.card,
            st.cardRow,
            ac && { borderLeftColor: ac.fg, borderLeftWidth: 5 },
            (item.pos === 'last' || item.pos === 'only') && st.cardBottom,
            item.pos === 'first' || item.pos === 'only' ? st.cardFirst : null,
          ]}
        >
          <ChatRowView
            thread={t}
            nested={item.nested}
            accent={item.accent}
            hasBranches={!!home.hasBranches}
            unread={countFor(t)}
            mentions={unread.mentions[t.id] ?? t.mentionUnread ?? 0}
            onOpen={onOpen}
            onWarm={onWarm}
            onAction={onAction}
          />
        </View>
      );
    },
    [countFor, unread.mentions, onOpen, onWarm, onAction, toggleSection, home.hasBranches, setupHref, router, chatsBase],
  );

  const header = (
    <View>
      <View style={st.tiles}>
        <Tile icon="people-outline" label="People" onPress={() => router.push(`${chatsBase}/directory` as never)} />
        {home.v2 ? <Tile icon="bookmark-outline" label="Saved" count={home.savedCount} onPress={() => router.push(`${chatsBase}/saved` as never)} /> : null}
        {home.v2 ? <Tile icon="time-outline" label="Scheduled" count={home.scheduledCount} onPress={() => router.push(`${chatsBase}/scheduled` as never)} /> : null}
        <Tile icon="at" label="Mentions" count={mentionTotal} hot onPress={mentionTotal > 0 ? openFirstMention : undefined} />
      </View>
      {loading && threads.length === 0 ? <ListSkeleton rows={6} /> : null}
      {!loading ? <LoadErrorState error={loadError} onRetry={retry} hasData={threads.length > 0} title="Chats couldn’t load" /> : null}
    </View>
  );

  return (
    <Screen tabFriendly contentStyle={{ paddingHorizontal: 0 }}>
      {!searching ? (
        <View style={st.ws}>
          <View style={st.wsMark}>
            <Text style={st.wsMarkText}>{initialsOf(orgName).slice(0, 1)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.wsName} numberOfLines={1}>
              {orgName}
            </Text>
            <Text style={st.wsSub} numberOfLines={1}>
              {people ? `${people} ${people === 1 ? 'person' : 'people'}` : 'Company chat'}
              {home.hasBranches && home.branchCount ? ` · ${home.branchCount} branches` : ''}
              {live ? '' : ' · connecting…'}
            </Text>
          </View>
          {totalUnread > 0 ? (
            <View style={st.wsUnread}>
              <Text style={st.wsUnreadText}>{totalUnread > 999 ? '999+' : totalUnread} new</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={st.searchWrap}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          style={st.search}
          placeholder="Search chats, people, messages, files"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
          returnKeyType="search"
          autoCorrect={false}
        />
        {searching ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {searching ? (
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          <ChatSearchPanel q={q} threads={shown} onOpenChat={openChat} onOpenPerson={setPersonId} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListFooterComponent={
            archivedCount > 0 ? (
              <Pressable onPress={() => setShowArchived((v) => !v)} style={st.archived}>
                <Ionicons name="archive-outline" size={16} color={colors.teal} />
                <Text style={st.archivedText}>{showArchived ? 'Hide archived chats' : `Archived chats (${archivedCount})`}</Text>
              </Pressable>
            ) : (
              <View style={{ height: 96 }} />
            )
          }
          ListEmptyComponent={
            trulyEmpty ? (
              <View style={{ paddingHorizontal: 20 }}>
                <EmptyNote
                  title="No chats yet"
                  body={
                    live
                      ? 'Your company chats appear here as soon as you are added. Open the directory to start a direct message.'
                      : 'Open the directory to find a colleague and start a direct message.'
                  }
                />
                {inviteHref ? (
                  <Pressable style={st.cta} onPress={() => router.push(inviteHref as never)}>
                    <Text style={st.ctaText}>Invite a colleague</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null
          }
          initialNumToRender={14}
          maxToRenderPerBatch={12}
          windowSize={9}
          removeClippedSubviews
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      )}

      {!searching ? (
        <Pressable style={st.fab} onPress={() => setPlusOpen(true)} accessibilityRole="button" accessibilityLabel="New chat">
          <Ionicons name="add" size={30} color="#fff" />
        </Pressable>
      ) : null}

      <Sheet visible={plusOpen} onClose={() => setPlusOpen(false)} title="Start something">
        <SheetRow
          icon="chatbubble-ellipses-outline"
          label="New message"
          sub="Message any colleague directly"
          onPress={() => {
            setPlusOpen(false);
            router.push(`${chatsBase}/directory` as never);
          }}
        />
        {canCreateGroup ? (
          <SheetRow
            icon="people-outline"
            label="New group"
            sub="Pick the people yourself"
            onPress={() => {
              setPlusOpen(false);
              router.push(`${chatsBase}/create-group` as never);
            }}
          />
        ) : null}
        {inviteHref ? (
          <SheetRow
            icon="person-add-outline"
            label="Invite a colleague"
            onPress={() => {
              setPlusOpen(false);
              router.push(inviteHref as never);
            }}
          />
        ) : null}
      </Sheet>

      {muteFor ? (
        <MuteSheet
          visible
          channelId={muteFor.id}
          title={muteFor.title}
          mutedUntil={muteFor.mutedUntil}
          onClose={() => setMuteFor(null)}
          onChanged={(until) => {
            patch(muteFor.id, { muted: !!until, mutedUntil: until });
            setMuteFor(null);
            refreshSoon();
          }}
        />
      ) : null}
      <PersonSheet userId={personId} chatsBase={chatsBase} onClose={() => setPersonId(null)} />
    </Screen>
  );
}

function Tile({ icon, label, count, hot, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; count?: number; hot?: boolean; onPress?: () => void }) {
  const on = !!count && count > 0;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [st.tile, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`${label}${on ? `, ${count}` : ''}`}>
      <View style={[st.tileIcon, on && hot && { backgroundColor: colors.gold }]}>
        <Ionicons name={icon} size={19} color={on && hot ? '#fff' : colors.teal} />
        {on ? (
          <View style={st.tileCount}>
            <Text style={st.tileCountText}>{count! > 99 ? '99+' : count}</Text>
          </View>
        ) : null}
      </View>
      <Text style={st.tileLabel}>{label}</Text>
    </Pressable>
  );
}

const CARD_MARGIN = 14;
const st = StyleSheet.create({
  ws: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 22,
    backgroundColor: colors.teal,
  },
  wsMark: { width: 46, height: 46, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  wsMarkText: { fontFamily: font.bold, fontSize: 22, color: '#fff' },
  wsName: { fontFamily: font.bold, fontSize: 19, color: '#fff', letterSpacing: -0.2 },
  wsSub: { fontFamily: font.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  wsUnread: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, backgroundColor: colors.gold },
  wsUnreadText: { fontFamily: font.bold, fontSize: 11.5, color: '#fff' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 6,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  search: { flex: 1, fontFamily: font.regular, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 2 },
  tile: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 10, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  tileIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontFamily: font.semibold, fontSize: 11.5, color: colors.ink },
  tileCount: { position: 'absolute', top: -5, right: -7, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.teal, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tileCountText: { fontFamily: font.bold, fontSize: 9.5, color: '#fff' },
  hdr: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 },
  hdrText: { fontFamily: font.bold, fontSize: 11.5, letterSpacing: 1, color: colors.teal, flexShrink: 1 },
  hdrCount: { fontFamily: font.medium, fontSize: 11.5, color: colors.muted },
  dot: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: UNREAD_GREEN, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontFamily: font.bold, fontSize: 11, color: '#fff' },
  // rounded cards: the header (branch) or the first row opens the card, the last row closes it
  card: { marginHorizontal: CARD_MARGIN, backgroundColor: colors.surface, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.line },
  cardRow: { borderTopWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardFirst: { borderTopWidth: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  cardBottom: { borderBottomWidth: 1, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  branchDrill: { borderBottomLeftRadius: 18, borderBottomRightRadius: 18, borderBottomWidth: 1 },
  branchTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, paddingHorizontal: 14, paddingVertical: 13, borderTopWidth: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderLeftWidth: 5 },
  cardClosed: { borderBottomWidth: 1, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  branchMark: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  branchMarkText: { fontFamily: font.bold, fontSize: 15 },
  branchName: { fontFamily: font.bold, fontSize: 16.5, color: colors.ink },
  branchSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  more: { paddingVertical: 12, alignItems: 'center', borderBottomWidth: 1, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, borderTopWidth: StyleSheet.hairlineWidth },
  moreText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  hint: { flexDirection: 'row', gap: 12, marginHorizontal: CARD_MARGIN, padding: 14, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.tealLight, backgroundColor: colors.tealTint },
  hintIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  hintTitle: { fontFamily: font.bold, fontSize: 14.5, color: colors.ink },
  hintBody: { fontFamily: font.regular, fontSize: 12.5, color: colors.muted, marginTop: 3, lineHeight: 18 },
  hintBtn: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.teal },
  hintBtnText: { fontFamily: font.semibold, fontSize: 12.5, color: '#fff' },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  archived: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 18, paddingBottom: 96 },
  archivedText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  cta: { alignSelf: 'center', marginTop: 14, backgroundColor: colors.teal, borderRadius: radius.full, paddingHorizontal: 18, paddingVertical: 11 },
  ctaText: { fontFamily: font.semibold, color: '#fff', fontSize: 14 },
});
