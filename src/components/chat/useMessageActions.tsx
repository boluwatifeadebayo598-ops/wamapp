import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Share } from 'react-native';
import type { ChatMessage, ChatPoll, ChatThread } from '../../data/mock';
import { copyText } from '../../lib/clipboard';
import {
  closePoll,
  deleteMessage,
  fetchMessage,
  forwardMessage,
  friendlyChatError,
  pinMessage,
  pollVoters,
  reactionUsers,
  saveMessage,
  seenBy,
  toggleReaction,
  votePoll,
} from '../../lib/chatV2';
import { swrPeek } from '../../utils/swrCache';
import { TAB_KEYS } from '../../lib/tabData';
import { ForwardSheet } from './ForwardSheet';
import { MessageActionSheet, type MessageAction } from './MessageActionSheet';
import { WhoSheet, type WhoGroup } from './WhoSheet';
import { ReportSheet, confirmBlock, type ReportTarget } from './ReportSheet';

type Opts = {
  channelId: string;
  /** Replace the message list through the screen's single commit path. */
  patch: (fn: (prev: ChatMessage[]) => ChatMessage[]) => void;
  canPost: boolean;
  canManage: boolean;
  inThread?: boolean;
  /** Start editing my own message in the composer. */
  onEdit: (m: ChatMessage) => void;
  /** "Reply in thread". */
  onOpenThread: (m: ChatMessage) => void;
  /** Reply to this one message (quote), the WhatsApp way. */
  onQuote?: (m: ChatMessage) => void;
  /** Pins changed: the screen reloads its pinned banner. */
  onPinsChanged?: () => void;
};

const fail = (title: string, e: unknown) => Alert.alert(title, friendlyChatError(e instanceof Error ? e.message : String(e)));

/**
 * Everything a message can do (react, copy, forward, save, pin, edit, delete, seen-by, polls) plus the sheets that go with it.
 * Shared by the main chat screen and the thread screen. Changes show instantly (optimistic) and are reconciled with the
 * server copy of the message afterwards; the database checks every action again.
 */
export function useMessageActions(o: Opts) {
  const { channelId, patch } = o;
  const [active, setActive] = useState<ChatMessage | null>(null);
  const [forward, setForward] = useState<ChatMessage | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [who, setWho] = useState<{ title: string; groups: WhoGroup[]; loading: boolean; footer?: string } | null>(null);

  const replaceFromServer = useCallback(
    async (id: string) => {
      const fresh = await fetchMessage(id).catch(() => null);
      if (!fresh) return;
      patch((prev) =>
        prev.map((m) =>
          m.id === id
            ? {
                ...m,
                reactions: fresh.reactions,
                pinned: fresh.pinned,
                saved: fresh.saved,
                poll: fresh.poll ?? m.poll,
                edited: fresh.edited,
                deleted: fresh.deleted,
                text: fresh.deleted ? '' : fresh.text,
                replyCount: fresh.replyCount,
                lastReplyAt: fresh.lastReplyAt,
              }
            : m,
        ),
      );
    },
    [patch],
  );

  const react = useCallback(
    (m: ChatMessage, emoji: string) => {
      setActive(null);
      patch((prev) =>
        prev.map((x) => {
          if (x.id !== m.id) return x;
          const list = [...(x.reactions ?? [])];
          const i = list.findIndex((r) => r.emoji === emoji);
          if (i >= 0) {
            const r = list[i];
            const count = r.count + (r.mine ? -1 : 1);
            if (count <= 0) list.splice(i, 1);
            else list[i] = { ...r, count, mine: !r.mine };
          } else list.push({ emoji, count: 1, mine: true });
          return { ...x, reactions: list };
        }),
      );
      toggleReaction(m.id, emoji).then(
        () => void replaceFromServer(m.id),
        (e) => {
          void replaceFromServer(m.id);
          fail('Reaction not saved', e);
        },
      );
    },
    [patch, replaceFromServer],
  );

  const showWho = useCallback(async (m: ChatMessage) => {
    setActive(null);
    setWho({ title: 'Reactions', groups: [], loading: true });
    try {
      const groups = await reactionUsers(m.id);
      setWho({ title: 'Reactions', groups: groups.map((g) => ({ title: `${g.emoji}  ${g.users.length}`, users: g.users })), loading: false });
    } catch (e) {
      setWho(null);
      fail('Reactions', e);
    }
  }, []);

  const showSeen = useCallback(async (m: ChatMessage) => {
    setWho({ title: 'Seen by', groups: [], loading: true });
    try {
      const s = await seenBy(m.id);
      setWho({ title: 'Seen by', groups: [{ title: `${s.total} ${s.total === 1 ? 'PERSON' : 'PEOPLE'}`, users: s.users }], loading: false, footer: s.total > s.users.length ? `Showing the first ${s.users.length}.` : undefined });
    } catch (e) {
      setWho(null);
      fail('Seen by', e);
    }
  }, []);

  const doAction = useCallback(
    (m: ChatMessage, a: MessageAction) => {
      setActive(null);
      switch (a) {
        case 'quote':
          o.onQuote?.(m);
          break;
        case 'reply':
          o.onOpenThread(m);
          break;
        case 'copy':
          void copyText(m.text);
          break;
        case 'share':
          void Share.share({ message: m.text }).catch(() => undefined);
          break;
        case 'forward':
          setForward(m);
          break;
        case 'save': {
          const next = !m.saved;
          patch((prev) => prev.map((x) => (x.id === m.id ? { ...x, saved: next } : x)));
          saveMessage(m.id, next).catch((e) => {
            patch((prev) => prev.map((x) => (x.id === m.id ? { ...x, saved: !next } : x)));
            fail('Could not save', e);
          });
          break;
        }
        case 'pin': {
          const next = !m.pinned;
          patch((prev) => prev.map((x) => (x.id === m.id ? { ...x, pinned: next } : x)));
          pinMessage(m.id, next).then(
            () => o.onPinsChanged?.(),
            (e) => {
              patch((prev) => prev.map((x) => (x.id === m.id ? { ...x, pinned: !next } : x)));
              fail('Could not pin', e);
            },
          );
          break;
        }
        case 'edit':
          o.onEdit(m);
          break;
        case 'delete':
          Alert.alert('Delete message?', m.fromMe ? 'It will disappear for everyone in this chat.' : 'You are removing this message for everyone as a moderator.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => {
                patch((prev) => prev.map((x) => (x.id === m.id ? { ...x, deleted: true, text: '', reactions: [], poll: undefined } : x)));
                deleteMessage(m.id).then(
                  () => o.onPinsChanged?.(),
                  (e) => {
                    void replaceFromServer(m.id);
                    fail('Could not delete', e);
                  },
                );
              },
            },
          ]);
          break;
        case 'seen':
          void showSeen(m);
          break;
        case 'who':
          void showWho(m);
          break;
        case 'report':
          setReport({ userId: m.senderId, messageId: m.id, channelId, name: m.fromName });
          break;
        case 'block':
          if (m.senderId) confirmBlock(m.senderId, m.fromName);
          break;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, replaceFromServer, showSeen, showWho, channelId, o.onEdit, o.onOpenThread, o.onQuote, o.onPinsChanged],
  );

  // ---- polls
  const vote = useCallback(
    (m: ChatMessage, poll: ChatPoll, optionId: string) => {
      if (poll.closed) return;
      const cur = poll.options.filter((x) => x.mine).map((x) => x.id);
      const next = poll.multi ? (cur.includes(optionId) ? cur.filter((x) => x !== optionId) : [...cur, optionId]) : cur.length === 1 && cur[0] === optionId ? [] : [optionId];
      patch((prev) =>
        prev.map((x) => {
          if (x.id !== m.id || !x.poll) return x;
          const options = x.poll.options.map((op) => {
            const was = op.mine;
            const will = next.includes(op.id);
            return was === will ? op : { ...op, mine: will, votes: op.votes + (will ? 1 : -1) };
          });
          const voted = options.some((op) => op.mine);
          const hadVoted = cur.length > 0;
          return { ...x, poll: { ...x.poll, options, totalVoters: x.poll.totalVoters + (voted && !hadVoted ? 1 : !voted && hadVoted ? -1 : 0) } };
        }),
      );
      votePoll(poll.id, next).then(
        () => void replaceFromServer(m.id),
        (e) => {
          void replaceFromServer(m.id);
          fail('Vote not saved', e);
        },
      );
    },
    [patch, replaceFromServer],
  );

  const endPoll = useCallback(
    (m: ChatMessage, poll: ChatPoll) => {
      Alert.alert('Close this poll?', 'Nobody will be able to vote after this.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Close poll',
          style: 'destructive',
          onPress: () => {
            closePoll(poll.id).then(
              () => void replaceFromServer(m.id),
              (e) => fail('Could not close poll', e),
            );
          },
        },
      ]);
    },
    [replaceFromServer],
  );

  const showVoters = useCallback(async (_m: ChatMessage, poll: ChatPoll) => {
    setWho({ title: 'Votes', groups: [], loading: true });
    try {
      const rows = await pollVoters(poll.id);
      setWho({ title: 'Votes', groups: rows.map((r) => ({ title: `${r.label}  ·  ${r.voters.length}`, users: r.voters })), loading: false });
    } catch (e) {
      setWho(null);
      fail('Votes', e);
    }
  }, []);

  const doForward = useCallback(
    (m: ChatMessage, dest: ChatThread) => {
      setForward(null);
      forwardMessage(m, dest.id).then((r) => {
        if (!r.ok) Alert.alert('Not forwarded', r.error ?? 'Try again.');
        else Alert.alert('Forwarded', `Sent to ${dest.title}.`);
      });
    },
    [],
  );

  const forwardTargets = useMemo(() => (forward ? swrPeek<{ threads: ChatThread[] }>(TAB_KEYS.chats)?.value?.threads ?? [] : []), [forward]);

  const sheets = (
    <>
      <MessageActionSheet msg={active} caps={{ canPost: o.canPost, canManage: o.canManage, inThread: o.inThread }} onClose={() => setActive(null)} onReact={react} onAction={doAction} />
      <ForwardSheet visible={!!forward} threads={forwardTargets} exclude={undefined} onClose={() => setForward(null)} onPick={(t) => forward && doForward(forward, t)} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <WhoSheet visible={!!who} title={who?.title ?? ''} groups={who?.groups ?? []} loading={who?.loading} footer={who?.footer} onClose={() => setWho(null)} emptyText="Nobody yet" />
    </>
  );

  return { onLongPress: setActive, react, showWho, vote, endPoll, showVoters, sheets, replaceFromServer };
}
