import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ChatMessage } from '../../data/mock';
import { REACTIONS } from '../../lib/chatV2';
import { Sheet, SheetRow } from './ui';
import { colors, radius } from '../../theme/tokens';

export type MessageAction = 'quote' | 'reply' | 'copy' | 'forward' | 'share' | 'save' | 'pin' | 'edit' | 'delete' | 'seen' | 'who' | 'report' | 'block';

export type ActionCaps = {
  canPost: boolean;
  canManage: boolean;
  /** Inside a thread view: no "reply in thread", no pin. */
  inThread?: boolean;
};

const isPending = (m: ChatMessage) => m.id.startsWith('temp-') || m.id.startsWith('local-') || !!m.sendState;

/** Which actions the person gets on a message. The database re-checks every one of them; this only decides what to show. */
export function actionsFor(m: ChatMessage, caps: ActionCaps): { react: boolean; list: MessageAction[] } {
  if (isPending(m)) return { react: false, list: [] };
  const deleted = !!m.deleted;
  const list: MessageAction[] = [];
  const hasText = !!m.text?.trim() && m.kind !== 'poll' && !m.attachmentKind;
  if (deleted) return { react: false, list: caps.canManage || m.fromMe ? [] : [] };
  if (caps.canPost && !caps.inThread && !m.parentId && m.kind !== 'system') list.push('quote', 'reply');
  if (hasText || (m.attachmentKind && m.text && m.text !== m.attachment)) list.push('copy');
  if (m.kind !== 'poll' && m.kind !== 'system') list.push('forward');
  if (hasText) list.push('share');
  list.push('save');
  if (caps.canManage && !caps.inThread && !m.parentId) list.push('pin');
  if (m.fromMe && m.kind !== 'poll' && !m.attachmentKind && m.text) list.push('edit');
  if (m.fromMe) list.push('seen');
  if (m.fromMe || caps.canManage) list.push('delete');
  // Apple 1.2: every message from someone else can be reported, and its sender blocked.
  if (!m.fromMe && m.senderId && m.kind !== 'system') list.push('report', 'block');
  return { react: caps.canPost, list };
}

/** Long-press menu: 8 quick reactions on top, then what the person may do with this message. */
export function MessageActionSheet({
  msg,
  caps,
  onClose,
  onReact,
  onAction,
}: {
  msg: ChatMessage | null;
  caps: ActionCaps;
  onClose: () => void;
  onReact: (m: ChatMessage, emoji: string) => void;
  onAction: (m: ChatMessage, a: MessageAction) => void;
}) {
  const shown = msg ? actionsFor(msg, caps) : { react: false, list: [] as MessageAction[] };
  const mine = new Set((msg?.reactions ?? []).filter((r) => r.mine).map((r) => r.emoji));
  const has = (a: MessageAction) => shown.list.includes(a);
  const go = (a: MessageAction) => msg && onAction(msg, a);

  return (
    <Sheet visible={!!msg && (shown.react || shown.list.length > 0)} onClose={onClose}>
      {msg ? (
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
          {shown.react ? (
            <View style={st.emojis}>
              {REACTIONS.map((e) => (
                <Pressable key={e} onPress={() => onReact(msg, e)} style={[st.emoji, mine.has(e) && st.emojiMine]} accessibilityRole="button" accessibilityLabel={`React ${e}`}>
                  <Text style={st.emojiText}>{e}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {has('quote') ? <SheetRow icon="arrow-undo-outline" label="Reply" onPress={() => go('quote')} /> : null}
          {has('reply') ? <SheetRow icon="chatbubbles-outline" label="Reply in thread" onPress={() => go('reply')} /> : null}
          {has('copy') ? <SheetRow icon="copy-outline" label="Copy" onPress={() => go('copy')} /> : null}
          {has('forward') ? <SheetRow icon="arrow-redo-outline" label="Forward" onPress={() => go('forward')} /> : null}
          {has('share') ? <SheetRow icon="share-outline" label="Share" onPress={() => go('share')} /> : null}
          {has('save') ? <SheetRow icon={msg.saved ? 'bookmark' : 'bookmark-outline'} label={msg.saved ? 'Remove from saved' : 'Save for later'} onPress={() => go('save')} /> : null}
          {has('pin') ? <SheetRow icon={msg.pinned ? 'pin' : 'pin-outline'} label={msg.pinned ? 'Unpin from chat' : 'Pin to chat'} onPress={() => go('pin')} /> : null}
          {msg.reactions?.length ? <SheetRow icon="happy-outline" label="Who reacted" onPress={() => go('who')} /> : null}
          {has('seen') ? <SheetRow icon="eye-outline" label="Seen by" onPress={() => go('seen')} /> : null}
          {has('edit') ? <SheetRow icon="create-outline" label="Edit" onPress={() => go('edit')} /> : null}
          {has('delete') ? <SheetRow icon="trash-outline" label="Delete" danger onPress={() => go('delete')} /> : null}
          {has('report') ? <SheetRow icon="flag-outline" label="Report message" danger onPress={() => go('report')} /> : null}
          {has('block') ? <SheetRow icon="ban-outline" label={msg.fromName ? `Block ${msg.fromName}` : 'Block user'} danger onPress={() => go('block')} /> : null}
        </ScrollView>
      ) : null}
    </Sheet>
  );
}

const st = StyleSheet.create({
  emojis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, paddingVertical: 10, marginBottom: 6, backgroundColor: colors.bg, borderRadius: radius.xl },
  emoji: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emojiMine: { backgroundColor: colors.tealMist, borderWidth: 1, borderColor: colors.teal },
  emojiText: { fontSize: 24 },
});
