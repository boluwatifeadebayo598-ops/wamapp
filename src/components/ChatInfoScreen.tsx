import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { ChatMediaViewer, type ViewerItem } from './ChatMediaViewer';
import { MuteSheet } from './chat/MuteSheet';
import { PersonSheet } from './chat/PersonSheet';
import { EmptyNote, KindTile, Sheet, SheetRow } from './chat/ui';
import type { ChatMessage, ChatThread } from '../data/mock';
import { getChatHomeMeta } from '../lib/chat';
import { chatMediaObjectPath, formatBytes, signMedia } from '../lib/chatMedia';
import { fetchChat, headerThread, peekChat } from '../lib/chatThread';
import {
  directoryPage,
  friendlyChatError,
  groupAddMembers,
  groupRemoveMember,
  loadFiles,
  loadPinned,
  membersPage,
  muteLabel,
  pinMessage,
  setChatHidden,
  setChatPinned,
  setNotify,
  setRestrictedMember,
  updateChatSettings,
  type ChatFileItem,
  type ChatFileKind,
  type DirectoryRow,
  type MemberRow,
} from '../lib/chatV2';
import { getAuthUserId } from '../lib/session';
import { changeGroupAvatar, refreshGroupAvatars, removeGroupAvatar, useGroupAvatars } from '../lib/groupAvatar';
import { TAB_KEYS } from '../lib/tabData';
import { swrPeek } from '../utils/swrCache';
import { colors, font, radius } from '../theme/tokens';

type Tab = 'members' | 'media' | 'docs' | 'audio' | 'links' | 'pinned';
const TABS: { key: Tab; label: string }[] = [
  { key: 'members', label: 'Members' },
  { key: 'media', label: 'Media' },
  { key: 'docs', label: 'Docs' },
  { key: 'audio', label: 'Audio' },
  { key: 'links', label: 'Links' },
  { key: 'pinned', label: 'Pinned' },
];
const NOTIFY_LABEL = { all: 'All messages', mentions: 'Mentions only', none: 'Nothing' } as const;
const when = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' });
const failMsg = (e: unknown) => friendlyChatError(e instanceof Error ? e.message : String(e));

/**
 * Chat info: who is in the chat, shared media / documents / voice notes / links (browsed page by page), pinned messages,
 * and the personal settings for this chat (mute, notifications, pin, archive). Group owners and moderators can rename the
 * group and add or remove people; the database decides who is allowed.
 */
export function ChatInfoScreen({ chatsBase }: { chatsBase: string }) {
  const { id: rawId, tab: rawTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const id = String(rawId);
  const router = useRouter();
  const [thread, setThread] = useState<ChatThread | null>(() => peekChat(id)?.thread ?? headerThread(id, [swrPeek<{ threads: ChatThread[] }>(TAB_KEYS.chats)?.value?.threads]) ?? null);
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.key === rawTab) ? (rawTab as Tab) : 'members');
  const [myId, setMyId] = useState<string | null>(null);
  const [muteOpen, setMuteOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const groupPictures = useGroupAvatars();
  const pickPictureAction = () => {
    const change = async () => {
      const r = await changeGroupAvatar(id);
      if (!r.ok && !r.cancelled) Alert.alert('Group picture', r.error ?? 'Could not change the picture.');
    };
    if (!groupPictures[id]) return void change();
    Alert.alert('Group picture', undefined, [
      { text: 'Choose a new picture', onPress: () => void change() },
      {
        text: 'Remove picture',
        style: 'destructive',
        onPress: () => void removeGroupAvatar(id).then((r) => !r.ok && Alert.alert('Group picture', r.error ?? 'Could not remove the picture.')),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  useEffect(() => {
    void refreshGroupAvatars();
  }, []);
  const [viewer, setViewer] = useState<ViewerItem | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    void getAuthUserId().then((u) => alive.current && setMyId(u));
    void fetchChat(id, { limit: 1 }).then((r) => {
      if (alive.current && r.ok) setThread((prev) => ({ ...(prev ?? r.chat.thread), ...r.chat.thread, messages: [] }));
    });
    return () => {
      alive.current = false;
    };
  }, [id]);

  const home = getChatHomeMeta();
  const isCeo = home.role === 'ceo';
  const canManage = !!thread?.canManage;
  const kind = thread?.kind ?? 'group';
  const canEditMembers = (kind === 'group' && canManage) || (kind === 'restricted' && isCeo);

  const patchThread = (o: Partial<ChatThread>) => setThread((t) => (t ? { ...t, ...o } : t));
  const mutedText = muteLabel(thread?.mutedUntil);

  const cycleNotify = () => {
    const order = ['all', 'mentions', 'none'] as const;
    const cur = thread?.notify ?? 'all';
    const next = order[(order.indexOf(cur) + 1) % 3];
    patchThread({ notify: next });
    setNotify(id, next).catch((e) => {
      patchThread({ notify: cur });
      Alert.alert('Notifications', failMsg(e));
    });
  };

  // ------------------------------------------------------------------ lists
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [memberTotal, setMemberTotal] = useState(0);
  const [mq, setMq] = useState('');
  const [files, setFiles] = useState<ChatFileItem[]>([]);
  const [counts, setCounts] = useState<Record<ChatFileKind, number> | null>(null);
  const [filesMore, setFilesMore] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [pins, setPins] = useState<{ pinnedAt: string; message: ChatMessage }[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const busy = useRef(false);
  const seq = useRef(0);

  const signFiles = useCallback((items: ChatFileItem[]) => {
    const pseudo: ChatMessage[] = items
      .filter((f) => f.media_url)
      .map((f) => ({ id: f.id, fromMe: false, text: '', at: '', attachmentPath: chatMediaObjectPath(f.media_url) ?? f.media_url! }));
    if (!pseudo.length) return;
    void signMedia(pseudo).then((signed) => {
      if (!alive.current || !signed.size) return;
      setThumbs((prev) => {
        const next = { ...prev };
        signed.forEach((v, k) => (next[k] = v.uri));
        return next;
      });
    });
  }, []);

  const loadTab = useCallback(
    async (t: Tab, append: boolean) => {
      if (busy.current) return;
      busy.current = true;
      const mine = ++seq.current;
      setListLoading(!append);
      try {
        if (t === 'members') {
          const r = await membersPage(id, mq, append ? members.length : 0);
          if (seq.current !== mine) return;
          setMembers((p) => (append ? [...p, ...r.items] : r.items));
          setMemberTotal(r.total);
        } else if (t === 'pinned') {
          const r = await loadPinned(id);
          if (seq.current !== mine) return;
          setPins(r);
        } else {
          const before = append ? files[files.length - 1]?.created_at : null;
          const r = await loadFiles(id, t, before);
          if (seq.current !== mine) return;
          setFiles((p) => (append ? [...p, ...r.items] : r.items));
          setFilesMore(r.hasMore);
          if (r.counts) setCounts(r.counts);
          signFiles(r.items);
        }
        setListError(null);
      } catch (e) {
        if (seq.current === mine) setListError(failMsg(e));
      } finally {
        busy.current = false;
        if (seq.current === mine) setListLoading(false);
      }
    },
    [id, mq, members.length, files, signFiles],
  );

  // reload when the tab or the member search changes
  useEffect(() => {
    busy.current = false;
    setFiles([]);
    setFilesMore(false);
    const t = setTimeout(() => void loadTab(tab, false), tab === 'members' && mq ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, mq, id]);

  const removeMember = (m: MemberRow) =>
    Alert.alert(`Remove ${m.name}?`, kind === 'restricted' ? 'They lose access to this private chat.' : 'They will no longer see this group.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          const p = kind === 'restricted' ? setRestrictedMember(id, m.id, false) : groupRemoveMember(id, m.id);
          p.then(
            () => {
              setMembers((x) => x.filter((y) => y.id !== m.id));
              setMemberTotal((n) => Math.max(0, n - 1));
            },
            (e) => Alert.alert('Could not remove', failMsg(e)),
          );
        },
      },
    ]);

  const unpin = (m: ChatMessage) => {
    setPins((p) => p.filter((x) => x.message.id !== m.id));
    pinMessage(m.id, false).catch((e) => {
      void loadTab('pinned', false);
      Alert.alert('Could not unpin', failMsg(e));
    });
  };

  const openFile = async (f: ChatFileItem) => {
    const uri = thumbs[f.id];
    if (f.media_kind === 'image' && uri) return setViewer({ kind: 'image', uri });
    if (f.media_kind === 'video' && uri) return setViewer({ kind: 'video', uri });
    const url = f.link || uri;
    if (url) void Linking.openURL(url).catch(() => Alert.alert('Could not open', 'No app can open this file.'));
  };

  // ------------------------------------------------------------------ header block
  const header = (
    <View>
      <View style={st.card}>
        <KindTile kind={thread?.kind ?? 'group'} size={64} channelId={id} />
        <Text style={st.title}>{thread?.title ?? 'Chat'}</Text>
        <Text style={st.sub}>{thread?.subtitle}</Text>
        {thread?.memberCount ? <Text style={st.sub}>{thread.memberCount} {thread.memberCount === 1 ? 'member' : 'members'}</Text> : null}
        {thread?.archived ? <Text style={st.archived}>Archived · read only</Text> : null}
      </View>

      <View style={st.group}>
        <SheetRow icon={mutedText ? 'notifications-off' : 'notifications-outline'} label={mutedText ? 'Muted' : 'Mute notifications'} sub={mutedText ?? '1 hour, 8 hours, 24 hours or until I turn it on'} onPress={() => setMuteOpen(true)} />
        <SheetRow icon="at" label="Notify me about" sub={NOTIFY_LABEL[thread?.notify ?? 'all']} onPress={cycleNotify} />
        <SheetRow
          icon={thread?.pinned ? 'pin' : 'pin-outline'}
          label={thread?.pinned ? 'Unpin chat' : 'Pin chat to top'}
          onPress={() => {
            const next = !thread?.pinned;
            patchThread({ pinned: next });
            setChatPinned(id, next).catch((e) => {
              patchThread({ pinned: !next });
              Alert.alert('Pin', failMsg(e));
            });
          }}
        />
        {kind === 'dm' || kind === 'group' ? (
          <SheetRow
            icon="archive-outline"
            label={thread?.hidden ? 'Move back to chats' : 'Archive chat'}
            sub="Hides it from your list; new messages bring it back"
            onPress={() => {
              const next = !thread?.hidden;
              patchThread({ hidden: next });
              setChatHidden(id, next).then(() => next && router.dismissTo(chatsBase as never), (e) => {
                patchThread({ hidden: !next });
                Alert.alert('Archive', failMsg(e));
              });
            }}
          />
        ) : null}
        <SheetRow icon="time-outline" label="Scheduled messages" onPress={() => router.push(`${chatsBase}/scheduled` as never)} />
        {kind === 'group' && canManage ? <SheetRow icon="create-outline" label="Rename group" onPress={() => setRenameOpen(true)} /> : null}
        {kind !== 'dm' ? (
          <SheetRow
            icon="image-outline"
            label="Group picture"
            sub={groupPictures[id] ? 'Change or remove it' : 'Add a picture for this chat'}
            onPress={pickPictureAction}
          />
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => setTab(t.key)} style={[st.tab, tab === t.key && st.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }}>
            <Text style={[st.tabText, tab === t.key && { color: '#fff' }]}>
              {t.label}
              {t.key !== 'members' && t.key !== 'pinned' && counts?.[t.key as ChatFileKind] ? ` · ${counts[t.key as ChatFileKind]}` : ''}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {tab === 'members' ? (
        <View style={st.searchRow}>
          <Ionicons name="search" size={16} color={colors.muted} />
          <TextInput style={st.search} placeholder={`Search ${memberTotal || ''} members`} placeholderTextColor={colors.muted} value={mq} onChangeText={setMq} autoCorrect={false} />
          {canEditMembers ? (
            <Pressable onPress={() => setAddOpen(true)} hitSlop={8} accessibilityLabel="Add people">
              <Ionicons name="person-add-outline" size={20} color={colors.teal} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {listLoading ? <ActivityIndicator color={colors.teal} style={{ marginVertical: 16 }} /> : null}
      {listError ? <Text style={st.err}>{listError}</Text> : null}
    </View>
  );

  const cols = tab === 'media' ? 3 : 1;
  const data: unknown[] = tab === 'members' ? members : tab === 'pinned' ? pins : files;

  const renderItem = ({ item }: { item: unknown }) => {
    if (tab === 'members') {
      const m = item as MemberRow;
      const removable = canEditMembers && m.id !== myId && (kind !== 'restricted' || m.source === 'manual');
      return (
        <Pressable style={st.row} onPress={() => setPersonId(m.id)} accessibilityRole="button">
          <Avatar initials={m.initials || m.name.slice(0, 2).toUpperCase()} userId={m.id} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={st.name}>
              {m.name}
              {m.id === myId ? ' (you)' : ''}
            </Text>
            <Text style={st.meta} numberOfLines={1}>
              {[m.job_title || m.role, m.department, home.hasBranches ? m.branch : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {removable ? (
            <Pressable onPress={() => removeMember(m)} hitSlop={10} accessibilityLabel={`Remove ${m.name}`}>
              <Ionicons name="remove-circle-outline" size={22} color={colors.danger} />
            </Pressable>
          ) : null}
        </Pressable>
      );
    }
    if (tab === 'pinned') {
      const p = item as { pinnedAt: string; message: ChatMessage };
      return (
        <View style={st.row}>
          <Ionicons name="pin" size={18} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <Text style={st.meta}>{p.message.fromName ?? (p.message.fromMe ? 'You' : 'Someone')} · {when(p.message.createdAt ?? p.pinnedAt)}</Text>
            <Text style={st.body} numberOfLines={4}>{p.message.text || p.message.attachment}</Text>
          </View>
          {canManage ? (
            <Pressable onPress={() => unpin(p.message)} hitSlop={10} accessibilityLabel="Unpin">
              <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      );
    }
    const f = item as ChatFileItem;
    if (tab === 'media') {
      const uri = thumbs[f.id];
      return (
        <Pressable style={st.cell} onPress={() => void openFile(f)} accessibilityRole="imagebutton" accessibilityLabel={f.media_name ?? 'Media'}>
          {uri && f.media_kind === 'image' ? (
            <Image source={{ uri }} style={st.thumb} contentFit="cover" recyclingKey={f.id} />
          ) : (
            <View style={[st.thumb, st.thumbEmpty]}>
              <Ionicons name={f.media_kind === 'video' ? 'play-circle' : 'image-outline'} size={28} color={colors.teal} />
            </View>
          )}
          {f.media_kind === 'video' && uri ? <Ionicons name="play-circle" size={26} color="#fff" style={st.play} /> : null}
        </Pressable>
      );
    }
    if (tab === 'links') {
      return (
        <Pressable style={st.row} onPress={() => f.link && void Linking.openURL(f.link)} accessibilityRole="link">
          <View style={st.fileIcon}><Ionicons name="link-outline" size={18} color={colors.teal} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[st.name, { color: colors.teal }]} numberOfLines={1}>{f.link}</Text>
            <Text style={st.meta}>{f.sender_name ?? 'Someone'} · {when(f.created_at)}</Text>
          </View>
        </Pressable>
      );
    }
    return (
      <Pressable style={st.row} onPress={() => void openFile(f)} accessibilityRole="button">
        <View style={st.fileIcon}><Ionicons name={tab === 'audio' ? 'mic-outline' : 'document-text-outline'} size={18} color={colors.teal} /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>{f.media_name ?? (tab === 'audio' ? 'Voice message' : 'File')}</Text>
          <Text style={st.meta}>{f.sender_name ?? 'Someone'} · {when(f.created_at)}{f.media_size ? ` · ${formatBytes(f.media_size)}` : ''}</Text>
        </View>
      </Pressable>
    );
  };

  const onEnd = () => {
    if (tab === 'members' && members.length < memberTotal) void loadTab('members', true);
    else if ((tab === 'media' || tab === 'docs' || tab === 'audio' || tab === 'links') && filesMore) void loadTab(tab, true);
  };

  const emptyText = useMemo(
    () => ({ members: 'No members found', media: 'No photos or videos yet', docs: 'No documents yet', audio: 'No voice messages yet', links: 'No links shared yet', pinned: 'Nothing pinned' })[tab],
    [tab],
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <View style={st.bar}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace(chatsBase as never))} hitSlop={10} style={st.back} accessibilityLabel="Back">
          <Icon name="back" size={20} color={colors.ink} />
        </Pressable>
        <Text style={st.barTitle}>Chat info</Text>
      </View>
      <FlatList
        key={tab}
        data={data as never[]}
        numColumns={cols}
        keyExtractor={(it, i) => (tab === 'members' ? (it as MemberRow).id : tab === 'pinned' ? (it as { message: ChatMessage }).message.id : (it as ChatFileItem).id) + i}
        renderItem={renderItem as never}
        ListHeaderComponent={header}
        ListEmptyComponent={!listLoading && !listError ? <EmptyNote icon="folder-open-outline" title={emptyText} /> : null}
        onEndReached={onEnd}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={14}
        windowSize={7}
      />

      <MuteSheet
        visible={muteOpen}
        channelId={id}
        title={thread?.title}
        mutedUntil={thread?.mutedUntil}
        onClose={() => setMuteOpen(false)}
        onChanged={(until) => {
          patchThread({ muted: !!until, mutedUntil: until });
          setMuteOpen(false);
        }}
      />
      <PersonSheet userId={personId} chatsBase={chatsBase} onClose={() => setPersonId(null)} />
      <ChatMediaViewer item={viewer} onClose={() => setViewer(null)} />
      <AddPeopleSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        existing={new Set(members.map((m) => m.id))}
        onAdd={async (p) => {
          try {
            if (kind === 'restricted') await setRestrictedMember(id, p.id, true);
            else await groupAddMembers(id, [p.id]);
            setMemberTotal((n) => n + 1);
            if (tab === 'members') void loadTab('members', false);
            return null;
          } catch (e) {
            return failMsg(e);
          }
        }}
      />
      <RenameSheet
        visible={renameOpen}
        current={thread?.title ?? ''}
        onClose={() => setRenameOpen(false)}
        onSave={async (name) => {
          try {
            await updateChatSettings(id, name, null);
            patchThread({ title: name });
            return null;
          } catch (e) {
            return failMsg(e);
          }
        }}
      />
    </SafeAreaView>
  );
}

function AddPeopleSheet({ visible, onClose, onAdd, existing }: { visible: boolean; onClose: () => void; onAdd: (p: DirectoryRow) => Promise<string | null>; existing: Set<string> }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    let on = true;
    const t = setTimeout(() => {
      directoryPage(q, 0).then((r) => on && setRows(r.items), () => undefined);
    }, 200);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [q, visible]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Add people" keyboard maxHeight={0.85}>
      <TextInput style={st.sheetInput} placeholder="Search colleagues" placeholderTextColor={colors.muted} value={q} onChangeText={setQ} autoCorrect={false} />
      {err ? <Text style={st.err}>{err}</Text> : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        style={{ maxHeight: 360 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const done = added.has(item.id) || existing.has(item.id);
          return (
            <Pressable
              style={st.row}
              disabled={done}
              onPress={async () => {
                setErr(null);
                const e = await onAdd(item);
                if (e) setErr(e);
                else setAdded((s) => new Set(s).add(item.id));
              }}
            >
              <Avatar initials={item.initials || item.name.slice(0, 2).toUpperCase()} userId={item.id} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={st.name}>{item.name}</Text>
                <Text style={st.meta} numberOfLines={1}>{[item.job_title || item.role, item.department].filter(Boolean).join(' · ')}</Text>
              </View>
              <Ionicons name={done ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={done ? colors.success : colors.teal} />
            </Pressable>
          );
        }}
      />
    </Sheet>
  );
}

function RenameSheet({ visible, current, onClose, onSave }: { visible: boolean; current: string; onClose: () => void; onSave: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState(current);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (visible) setName(current);
  }, [visible, current]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Rename group" keyboard>
      <TextInput style={st.sheetInput} value={name} onChangeText={setName} maxLength={60} autoFocus />
      {err ? <Text style={st.err}>{err}</Text> : null}
      <Pressable
        style={[st.saveBtn, !name.trim() && { opacity: 0.45 }]}
        disabled={!name.trim()}
        onPress={async () => {
          const e = await onSave(name.trim());
          if (e) setErr(e);
          else onClose();
        }}
      >
        <Text style={st.saveText}>Save</Text>
      </Pressable>
    </Sheet>
  );
}

const CELL = '33.333%';
const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  barTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  card: { alignItems: 'center', paddingVertical: 22, paddingHorizontal: 20, gap: 4 },
  title: { fontFamily: font.bold, fontSize: 21, color: colors.ink, marginTop: 8, textAlign: 'center' },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center' },
  archived: { fontFamily: font.semibold, fontSize: 12, color: colors.goldDeep, marginTop: 6 },
  group: { marginHorizontal: 16, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 6, paddingVertical: 4 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.soft },
  tabOn: { backgroundColor: colors.teal },
  tabText: { fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 6, paddingHorizontal: 14, height: 42, borderRadius: 21, backgroundColor: colors.soft },
  search: { flex: 1, fontFamily: font.regular, fontSize: 14.5, color: colors.ink, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.ink, marginTop: 2, lineHeight: 20 },
  fileIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tealMist, alignItems: 'center', justifyContent: 'center' },
  cell: { width: CELL, aspectRatio: 1, padding: 1.5 },
  thumb: { flex: 1, borderRadius: 4, backgroundColor: colors.soft },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  play: { position: 'absolute', top: '40%', left: '40%' },
  err: { fontFamily: font.regular, fontSize: 12.5, color: colors.danger, marginHorizontal: 18, marginVertical: 6 },
  sheetInput: { backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 11, fontFamily: font.regular, fontSize: 15, color: colors.ink, marginBottom: 10 },
  saveBtn: { backgroundColor: colors.teal, borderRadius: radius.full, alignItems: 'center', paddingVertical: 13 },
  saveText: { fontFamily: font.bold, fontSize: 15, color: '#fff' },
});
