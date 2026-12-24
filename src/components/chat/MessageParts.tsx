import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ChatMessage, ChatPoll } from '../../data/mock';
import { splitMentions } from '../../lib/chatMentions';
import { colors, font, radius } from '../../theme/tokens';

/** Text with @mentions coloured. `labels` = names that can be mentioned in this chat (people, everyone, managers, ...). */
export function MentionText({ text, labels, mine, style }: { text: string; labels: string[]; mine: boolean; style?: object }) {
  const parts = splitMentions(text, labels);
  return (
    <Text style={style}>
      {parts.map((p, i) =>
        p.mention ? (
          <Text key={i} style={{ fontFamily: font.semibold, color: mine ? '#CFF5EA' : colors.teal, backgroundColor: mine ? 'rgba(255,255,255,0.12)' : colors.tealMist }}>
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}

/** Small chips under a message: 👍 3  ❤️ 1. Tap = react/unreact, long-press = who reacted. */
export function ReactionsRow({
  msg,
  onToggle,
  onWho,
}: {
  msg: ChatMessage;
  onToggle: (m: ChatMessage, emoji: string) => void;
  onWho: (m: ChatMessage) => void;
}) {
  const list = msg.reactions;
  if (!list?.length) return null;
  return (
    <View style={[st.reactions, msg.fromMe && { alignSelf: 'flex-end' }]}>
      {list.map((r) => (
        <Pressable
          key={r.emoji}
          onPress={() => onToggle(msg, r.emoji)}
          onLongPress={() => onWho(msg)}
          style={[st.chip, r.mine && st.chipMine]}
          accessibilityRole="button"
          accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? ', you reacted' : ''}`}
        >
          <Text style={st.chipEmoji}>{r.emoji}</Text>
          <Text style={[st.chipCount, r.mine && { color: colors.teal }]}>{r.count}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ReplyLink({ msg, onOpen }: { msg: ChatMessage; onOpen: (m: ChatMessage) => void }) {
  if (!msg.replyCount) return null;
  return (
    <Pressable onPress={() => onOpen(msg)} style={[st.reply, msg.fromMe && { alignSelf: 'flex-end' }]} accessibilityRole="button" accessibilityLabel={`${msg.replyCount} replies`}>
      <Ionicons name="return-down-forward-outline" size={14} color={colors.teal} />
      <Text style={st.replyText}>
        {msg.replyCount} {msg.replyCount === 1 ? 'reply' : 'replies'}
      </Text>
    </Pressable>
  );
}

/** "↪ Forwarded", "edited", pinned/saved marks that sit above/below the text. */
export function MessageMarks({ msg, mine }: { msg: ChatMessage; mine: boolean }) {
  if (!msg.forwarded && !msg.pinned && !msg.saved && !msg.mentionedMe) return null;
  const c = mine ? 'rgba(255,255,255,0.75)' : colors.muted;
  return (
    <View style={[st.marks, { alignSelf: mine ? 'flex-end' : 'flex-start' }]}>
      {msg.forwarded ? (
        <View style={st.mark}>
          <Ionicons name="arrow-redo-outline" size={11} color={c} />
          <Text style={[st.markText, { color: c }]}>Forwarded</Text>
        </View>
      ) : null}
      {msg.pinned ? (
        <View style={st.mark}>
          <Ionicons name="pin" size={11} color={mine ? '#FDE9A9' : colors.gold} />
          <Text style={[st.markText, { color: c }]}>Pinned</Text>
        </View>
      ) : null}
      {msg.saved ? <Ionicons name="bookmark" size={11} color={mine ? '#FDE9A9' : colors.gold} /> : null}
      {msg.mentionedMe && !mine ? (
        <View style={st.mark}>
          <Text style={[st.markText, { color: colors.gold }]}>@ You were mentioned</Text>
        </View>
      ) : null}
    </View>
  );
}

export function DeletedBubble({ msg }: { msg: ChatMessage }) {
  return (
    <View style={[st.deleted, msg.fromMe ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
      <Ionicons name="ban-outline" size={13} color={colors.muted} />
      <Text style={st.deletedText}>This message was deleted</Text>
    </View>
  );
}

/** A poll inside the chat: tap an option to vote; bars show the live result. */
export function PollBubble({
  msg,
  canClose,
  onVote,
  onClose,
  onVoters,
}: {
  msg: ChatMessage;
  canClose: boolean;
  onVote: (m: ChatMessage, poll: ChatPoll, optionId: string) => void;
  onClose: (m: ChatMessage, poll: ChatPoll) => void;
  onVoters: (m: ChatMessage, poll: ChatPoll) => void;
}) {
  const poll = msg.poll;
  if (!poll) return null;
  const total = Math.max(poll.totalVoters, 0);
  return (
    <View style={[st.poll, msg.fromMe ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
      {!msg.fromMe && msg.fromName ? <Text style={st.pollFrom}>{msg.fromName}</Text> : null}
      <View style={st.pollHead}>
        <Ionicons name="stats-chart" size={14} color={colors.teal} />
        <Text style={st.pollTag}>{poll.closed ? 'POLL · CLOSED' : poll.multi ? 'POLL · PICK MANY' : 'POLL'}</Text>
      </View>
      <Text style={st.pollQ}>{poll.question}</Text>
      {poll.options.map((o) => {
        const pct = total > 0 ? Math.round((o.votes / total) * 100) : 0;
        return (
          <Pressable
            key={o.id}
            disabled={poll.closed}
            onPress={() => onVote(msg, poll, o.id)}
            style={[st.opt, o.mine && st.optMine]}
            accessibilityRole="button"
            accessibilityState={{ selected: o.mine, disabled: poll.closed }}
            accessibilityLabel={`${o.label}, ${o.votes} votes${o.mine ? ', your vote' : ''}`}
          >
            <View style={[st.bar, { width: `${pct}%` }, o.mine && { backgroundColor: 'rgba(15,107,92,0.22)' }]} />
            <Ionicons name={o.mine ? (poll.multi ? 'checkbox' : 'radio-button-on') : poll.multi ? 'square-outline' : 'radio-button-off'} size={18} color={o.mine ? colors.teal : colors.muted} />
            <Text style={st.optLabel} numberOfLines={3}>
              {o.label}
            </Text>
            <Text style={st.optVotes}>{o.votes}</Text>
          </Pressable>
        );
      })}
      <View style={st.pollFoot}>
        <Pressable onPress={() => onVoters(msg, poll)} hitSlop={6}>
          <Text style={st.pollFootText}>
            {total} {total === 1 ? 'person' : 'people'} voted · See who
          </Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {canClose && !poll.closed ? (
          <Pressable onPress={() => onClose(msg, poll)} hitSlop={6}>
            <Text style={[st.pollFootText, { color: colors.danger }]}>Close poll</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={st.pollAt}>{msg.at}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  quote: { flexDirection: 'row', gap: 8, borderRadius: 8, paddingVertical: 6, paddingRight: 8, marginBottom: 6, overflow: 'hidden' },
  quoteMine: { backgroundColor: 'rgba(255,255,255,0.18)' },
  quoteThem: { backgroundColor: colors.soft },
  quoteBar: { width: 4, borderRadius: 2, alignSelf: 'stretch' },
  quoteName: { fontFamily: font.semibold, fontSize: 12 },
  quoteText: { fontFamily: font.regular, fontSize: 12.5, lineHeight: 17 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4, alignSelf: 'flex-start' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipMine: { backgroundColor: colors.tealMist, borderColor: colors.teal },
  chipEmoji: { fontSize: 13 },
  chipCount: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5, alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 4 },
  replyText: { fontFamily: font.semibold, fontSize: 12.5, color: colors.teal },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 3 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  markText: { fontFamily: font.medium, fontSize: 10.5 },
  deleted: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  deletedText: { fontFamily: font.regular, fontSize: 13, color: colors.muted, fontStyle: 'italic' },
  poll: { width: '88%', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 6 },
  pollFrom: { fontFamily: font.semibold, fontSize: 11, color: colors.teal },
  pollHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pollTag: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.7, color: colors.teal },
  pollQ: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, lineHeight: 21, marginBottom: 2 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.bg },
  optMine: { borderColor: colors.teal },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(15,107,92,0.10)' },
  optLabel: { flex: 1, fontFamily: font.medium, fontSize: 14, color: colors.ink },
  optVotes: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  pollFoot: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  pollFootText: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  pollAt: { fontFamily: font.regular, fontSize: 10, color: colors.muted, alignSelf: 'flex-end' },
});


const MEDIA_LABEL: Record<string, string> = { image: 'Photo', video: 'Video', audio: 'Voice message', file: 'File' };

/** The small box above a reply that shows the message being answered. Tap it to jump to that message. */
export function QuoteBox({
  quote,
  mine,
  onPress,
}: {
  quote: NonNullable<ChatMessage['quote']>;
  mine: boolean;
  onPress?: () => void;
}) {
  const text = quote.deleted ? 'This message was deleted' : quote.text?.trim() || (quote.mediaKind ? MEDIA_LABEL[quote.mediaKind] ?? 'Attachment' : 'Message');
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[st.quote, mine ? st.quoteMine : st.quoteThem]}
      accessibilityRole="button"
      accessibilityLabel={`Reply to ${quote.name ?? 'a message'}: ${text}`}
    >
      <View style={[st.quoteBar, { backgroundColor: mine ? '#fff' : colors.teal }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {quote.name ? (
          <Text style={[st.quoteName, { color: mine ? '#fff' : colors.teal }]} numberOfLines={1}>
            {quote.name}
          </Text>
        ) : null}
        <Text style={[st.quoteText, { color: mine ? 'rgba(255,255,255,0.9)' : colors.muted }, quote.deleted && { fontStyle: 'italic' }]} numberOfLines={2}>
          {text}
        </Text>
      </View>
    </Pressable>
  );
}
