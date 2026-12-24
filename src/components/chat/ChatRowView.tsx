import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '../Avatar';
import { KindTile, UnreadBadge } from './ui';
import { useGroupAvatars } from '../../lib/groupAvatar';
import type { ChatThread } from '../../data/mock';
import { restrictedNote, rowTitle } from '../../lib/chatListModel';
import { accentOf, initialsOf } from '../../lib/chatAccent';
import { formatAt } from '../../lib/chat';
import { useBlockedIds } from '../../lib/blocks';
import { colors, font } from '../../theme/tokens';

export type RowAction = 'pin' | 'mute' | 'archive';

type Props = {
  thread: ChatThread;
  nested?: boolean;
  /** Accent colour index of the branch card / department this row belongs to. */
  accent?: number;
  /** False for single-location companies: a department row never shows a branch name. */
  hasBranches?: boolean;
  unread: number;
  mentions: number;
  onOpen: (t: ChatThread) => void;
  onWarm: (t: ChatThread) => void;
  onAction: (t: ChatThread, a: RowAction) => void;
};

/** One chat in the list: tile/avatar, title, last message, time, unread badge, mute + pin marks. Swipe left for Pin / Mute / Archive. */
export const ChatRowView = React.memo(function ChatRowView({ thread: t, nested, accent, hasBranches = true, unread, mentions, onOpen, onWarm, onAction }: Props) {
  const ref = useRef<SwipeableMethods>(null);
  const groupPictures = useGroupAvatars();
  const blocked = useBlockedIds();
  const previewText = t.lastSenderId && blocked.has(t.lastSenderId) ? 'Message from a blocked user' : t.preview;
  const muted = !!t.muted;
  const hasUnread = unread > 0;
  const canArchive = t.kind === 'dm' || t.kind === 'group';
  const time = t.lastAt ? formatAt(t.lastAt) : t.at;
  const size = nested ? 40 : 46;
  const ac = accentOf(accent);
  const title = rowTitle(t, nested, hasBranches);

  const act = (a: RowAction) => {
    ref.current?.close();
    onAction(t, a);
  };

  const actions = () => (
    <View style={st.actions}>
      <Pressable style={[st.act, { backgroundColor: colors.gold }]} onPress={() => act('pin')} accessibilityLabel={t.pinned ? 'Unpin chat' : 'Pin chat'}>
        <Ionicons name={t.pinned ? 'pin' : 'pin-outline'} size={20} color="#fff" />
        <Text style={st.actText}>{t.pinned ? 'Unpin' : 'Pin'}</Text>
      </Pressable>
      <Pressable style={[st.act, { backgroundColor: colors.purple }]} onPress={() => act('mute')} accessibilityLabel={muted ? 'Unmute chat' : 'Mute chat'}>
        <Ionicons name={muted ? 'notifications-outline' : 'notifications-off-outline'} size={20} color="#fff" />
        <Text style={st.actText}>{muted ? 'Unmute' : 'Mute'}</Text>
      </Pressable>
      {canArchive ? (
        <Pressable style={[st.act, { backgroundColor: colors.teal }]} onPress={() => act('archive')} accessibilityLabel={t.hidden ? 'Unarchive chat' : 'Archive chat'}>
          <Ionicons name="archive-outline" size={20} color="#fff" />
          <Text style={st.actText}>{t.hidden ? 'Restore' : 'Archive'}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <ReanimatedSwipeable ref={ref} friction={2} rightThreshold={36} overshootRight={false} renderRightActions={actions}>
      <Pressable
        style={({ pressed }) => [st.row, nested && st.nested, pressed && { backgroundColor: colors.tealTint }]}
        onPressIn={() => onWarm(t)}
        onPress={() => onOpen(t)}
        accessibilityRole="button"
        accessibilityLabel={`${title}${hasUnread ? `, ${unread} unread` : ''}`}
      >
        {t.kind === 'dm' ? (
          <Avatar initials={t.title.slice(0, 2).toUpperCase()} userId={t.peerId} size={size} />
        ) : groupPictures[t.id] ? (
          <KindTile kind={t.kind} size={size} channelId={t.id} />
        ) : t.kind === 'department' ? (
          <View style={[st.tile, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: ac.bg }]}>
            <Text style={[st.tileText, { color: ac.fg, fontSize: size * 0.34 }]}>{initialsOf(t.deptName || t.title)}</Text>
          </View>
        ) : t.kind === 'branch' ? (
          <View style={[st.tile, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: ac.fg }]}>
            <Ionicons name="people" size={size * 0.46} color="#fff" />
          </View>
        ) : (
          <KindTile kind={t.kind} size={size} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={st.top}>
            <Text style={[st.title, hasUnread && !muted && st.titleOn]} numberOfLines={1}>
              {title}
            </Text>
            {t.pinned ? <Ionicons name="pin" size={12} color={colors.gold} /> : null}
            {muted ? <Ionicons name="notifications-off" size={12} color={colors.muted} /> : null}
            {t.kind !== 'dm' && t.memberCount ? (
              <View style={st.people}>
                <Ionicons name="person" size={9} color={colors.muted} />
                <Text style={st.peopleText}>{t.memberCount}</Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <Text style={[st.time, hasUnread && !muted && { color: colors.teal, fontFamily: font.semibold }]}>{time}</Text>
          </View>
          {restrictedNote(t) ? (
            <Text style={st.note} numberOfLines={1}>
              {restrictedNote(t)}
            </Text>
          ) : null}
          <View style={st.bottom}>
            <Text style={[st.preview, hasUnread && !muted && st.previewOn]} numberOfLines={1}>
              {previewText}
            </Text>
            <UnreadBadge count={unread} muted={muted} mention={mentions > 0 && !muted} />
          </View>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
});

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: colors.surface },
  nested: { paddingLeft: 22 },
  tile: { alignItems: 'center', justifyContent: 'center' },
  tileText: { fontFamily: font.bold, letterSpacing: 0.3 },
  people: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 2 },
  peopleText: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  title: { fontFamily: font.semibold, fontSize: 15.5, color: colors.ink, flexShrink: 1 },
  titleOn: { fontFamily: font.bold },
  time: { fontFamily: font.regular, fontSize: 11.5, color: colors.muted },
  note: { fontFamily: font.medium, fontSize: 11.5, color: colors.teal, marginTop: 1 },
  preview: { flex: 1, fontFamily: font.regular, fontSize: 13.5, color: colors.muted },
  previewOn: { color: colors.ink, fontFamily: font.medium },
  actions: { flexDirection: 'row' },
  act: { width: 74, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actText: { fontFamily: font.semibold, fontSize: 11, color: '#fff' },
});
