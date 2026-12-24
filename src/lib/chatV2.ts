import type { ChatMessage } from '../data/mock';
import { getAuthUserId, hasLiveSession } from './session';
import { supabase } from './supabase';
import { mapMessage, initialsFrom, sendMessage, type DbMessage } from './chat';
import { CHAT_BUCKET, sanitizeFileName } from './chatMedia';
import { mapRpcMessages, type RpcMessage } from './chatThread';
import { pushForMessages } from './chatPush';
import { seedAvatars } from './avatarStore';

/**
 * Chat v2 API: thin, typed wrappers around the database functions in supabase/migrations/056-060.
 * Every call is one round trip; the database does all permission checks (these wrappers only translate errors to plain words).
 */

export const REACTIONS = ['👍', '❤️', '😂', '👏', '🎉', '😮', '✅', '❗'] as const;

export class ChatV2Error extends Error {
  missing: boolean;
  constructor(message: string, missing = false) {
    super(message);
    this.missing = missing;
  }
}

/** Plain-words version of a database error. */
export function friendlyChatError(message: string): string {
  const m = message || '';
  if (/could not find the function|schema cache/i.test(m)) return 'This needs the latest chat update on the server (ask your admin to run SQL 056-060).';
  if (/^blocked:|blocked: you cannot message/i.test(m)) return 'You cannot message this person. One of you has blocked the other.';
  if (/row-level security/i.test(m)) return 'You are not allowed to do that in this chat.';
  if (/Chat not found|Message not found|Poll not found/i.test(m)) return 'That chat or message is not available to you any more.';
  if (/cannot pin/i.test(m)) return 'Only moderators of this chat can pin messages.';
  if (/cannot react/i.test(m)) return 'You cannot react in this chat.';
  if (/JWT|not signed in|Not authenticated/i.test(m)) return 'Please sign in again.';
  return m.replace(/^error:\s*/i, '');
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!(await hasLiveSession())) throw new ChatV2Error('Sign in to use chat.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const missing = error.code === 'PGRST202' || /could not find the function|schema cache/i.test(error.message);
    throw new ChatV2Error(friendlyChatError(error.message), missing);
  }
  return data as T;
}

export async function isOk<T>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await p };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// ------------------------------------------------------------------------------------------------ messages

/** One message as the server sees it right now (reactions, votes, edits). Used after a realtime event. */
export async function fetchMessage(id: string): Promise<ChatMessage | null> {
  try {
    const raw = await call<RpcMessage>('chat_message', { p_message: id });
    const myId = await getAuthUserId();
    seedAvatars([{ id: raw.sender_id, avatar_url: raw.sender_avatar }]);
    return mapRpcMessages([raw], raw.channel_id, myId)[0] ?? null;
  } catch {
    return null;
  }
}

export async function toggleReaction(messageId: string, emoji: string): Promise<boolean> {
  return call<boolean>('chat_toggle_reaction', { p_message: messageId, p_emoji: emoji });
}

export type ReactionGroup = { emoji: string; users: { id: string; name: string; initials: string | null }[] };
export async function reactionUsers(messageId: string): Promise<ReactionGroup[]> {
  return (await call<ReactionGroup[]>('chat_reaction_users', { p_message: messageId })) ?? [];
}

export const pinMessage = (id: string, pin: boolean) => call<boolean>('chat_pin_message', { p_message: id, p_pin: pin });
export const saveMessage = (id: string, save: boolean) => call<boolean>('chat_save_message', { p_message: id, p_save: save });
export const editMessage = (id: string, body: string) => call<unknown>('chat_edit_message', { p_message: id, p_body: body });

/** Soft delete. The server returns the storage path of an attached file so the sender's phone can remove it too. */
export async function deleteMessage(id: string): Promise<void> {
  await call<unknown>('chat_delete_message', { p_message: id });
}

export type SeenBy = { total: number; users: { id: string; name: string; initials: string | null }[] };
export const seenBy = (id: string) => call<SeenBy>('chat_seen_by', { p_message: id, p_limit: 50 });

// ------------------------------------------------------------------------------------------------ threads

export type ThreadView = {
  parent: ChatMessage;
  replies: ChatMessage[];
  hasMore: boolean;
  canPost: boolean;
  channelName: string;
  channelId: string;
  archived: boolean;
};

type RpcThread = {
  parent: RpcMessage;
  replies: RpcMessage[];
  has_more: boolean;
  channel: { id: string; kind: string; name: string | null; can_post: boolean; archived: boolean };
};

export async function loadThread(parentId: string, before?: string | null): Promise<ThreadView> {
  const d = await call<RpcThread>('chat_thread', { p_parent: parentId, p_limit: 50, p_before: before ?? null });
  const myId = await getAuthUserId();
  seedAvatars([
    { id: d.parent.sender_id, avatar_url: d.parent.sender_avatar },
    ...d.replies.map((r) => ({ id: r.sender_id, avatar_url: r.sender_avatar })),
  ]);
  return {
    parent: mapRpcMessages([d.parent], d.channel.id, myId)[0],
    replies: mapRpcMessages(d.replies, d.channel.id, myId),
    hasMore: !!d.has_more,
    canPost: d.channel.can_post !== false && !d.channel.archived,
    channelName: d.channel.name ?? 'Chat',
    channelId: d.channel.id,
    archived: !!d.channel.archived,
  };
}

// ------------------------------------------------------------------------------------------------ mentions

export type MentionPerson = { id: string; name: string; initials: string | null; role: string | null };
export type MentionGroup = { token: string; label: string; hint: string };
export async function mentionSearch(channelId: string, q: string): Promise<{ people: MentionPerson[]; groups: MentionGroup[] }> {
  const d = await call<{ people: MentionPerson[]; groups: MentionGroup[] }>('chat_mention_search', { p_channel: channelId, p_q: q, p_limit: 8 });
  const groups = d?.groups ?? [];
  // "@all" is the everyday word for the server's "@everyone" group (chat managers only; the database decides)
  const alias = await mentionAllAlias(channelId, q, groups);
  return { people: d?.people ?? [], groups: alias ? [alias, ...groups] : groups };
}

/** @all -> the everyone group, offered while the typed letters are a prefix of "all". */
async function mentionAllAlias(channelId: string, q: string, groups: MentionGroup[]): Promise<MentionGroup | null> {
  const t = q.trim().toLowerCase();
  if (!'all'.startsWith(t)) return null;
  let every = groups.find((g) => g.token === 'everyone');
  if (!every && t) {
    const d = await call<{ groups: MentionGroup[] }>('chat_mention_search', { p_channel: channelId, p_q: '', p_limit: 1 });
    every = d?.groups?.find((g) => g.token === 'everyone');
  }
  return every ? { token: 'everyone', label: 'all', hint: every.hint || 'Everyone in this chat' } : null;
}

// ------------------------------------------------------------------------------------------------ polls

export async function createPoll(channelId: string, question: string, options: string[], multi: boolean): Promise<ChatMessage | null> {
  const raw = await call<RpcMessage>('chat_create_poll', { p_channel: channelId, p_question: question, p_options: options, p_multi: multi });
  const myId = await getAuthUserId();
  return raw ? mapRpcMessages([raw], channelId, myId)[0] ?? null : null;
}
export const votePoll = (pollId: string, optionIds: string[]) => call<unknown>('chat_vote', { p_poll: pollId, p_option_ids: optionIds });
export const closePoll = (pollId: string) => call<unknown>('chat_close_poll', { p_poll: pollId });
export type PollVoters = { option_id: string; label: string; voters: { id: string; name: string }[] }[];
export const pollVoters = (pollId: string) => call<PollVoters>('chat_poll_voters', { p_poll: pollId });

// ------------------------------------------------------------------------------------------------ mute / prefs

export type MuteMode = 'off' | '1h' | '8h' | '24h' | 'forever';
export const MUTE_CHOICES: { mode: MuteMode; label: string }[] = [
  { mode: '1h', label: 'For 1 hour' },
  { mode: '8h', label: 'For 8 hours' },
  { mode: '24h', label: 'For 24 hours' },
  { mode: 'forever', label: 'Until I turn it back on' },
];
export const setMute = (channelId: string, mode: MuteMode) => call<string | null>('chat_set_mute', { p_channel: channelId, p_mode: mode });
export const setNotify = (channelId: string, level: 'all' | 'mentions' | 'none') =>
  call<unknown>('chat_set_notify', { p_channel: channelId, p_level: level });
export const setChatPinned = (channelId: string, pinned: boolean) => call<unknown>('chat_set_pinned_chat', { p_channel: channelId, p_pinned: pinned });
export const setChatHidden = (channelId: string, hidden: boolean) => call<unknown>('chat_set_hidden', { p_channel: channelId, p_hidden: hidden });

/** "Muted until 18:30" / "Muted until you turn it back on" for a muted_until value. */
export function muteLabel(until?: string | null): string | null {
  if (!until) return null;
  const t = Date.parse(until);
  if (!Number.isFinite(t) || t <= Date.now()) return null;
  if (new Date(t).getFullYear() >= 9000) return 'Muted until you turn it back on';
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `Muted until ${hh}:${mm}` : `Muted until ${d.getDate()}/${d.getMonth() + 1} ${hh}:${mm}`;
}

// ------------------------------------------------------------------------------------------------ scheduled

export type ScheduledItem = {
  id: string;
  channel_id: string;
  body: string;
  parent_id: string | null;
  send_at: string;
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  error: string | null;
  channel_name: string | null;
  channel_kind: string;
};
export async function scheduleMessage(
  channelId: string,
  body: string,
  sendAt: Date,
  opts?: { parentId?: string; mentionUsers?: string[]; mentionGroups?: string[] },
): Promise<void> {
  await call<unknown>('chat_schedule_message', {
    p_channel: channelId,
    p_body: body,
    p_send_at: sendAt.toISOString(),
    p_parent_id: opts?.parentId ?? null,
    p_mention_users: opts?.mentionUsers ?? [],
    p_mention_groups: opts?.mentionGroups ?? [],
  });
}
export const cancelScheduled = (id: string) => call<boolean>('chat_cancel_scheduled', { p_id: id });
export async function listScheduled(channelId?: string | null): Promise<ScheduledItem[]> {
  return (await call<ScheduledItem[]>('chat_scheduled_list', { p_channel: channelId ?? null })) ?? [];
}

let lastRunDue = 0;
/** Foreground timer: deliver MY due scheduled messages (no pg_cron needed), then send their phone pushes. */
export async function runDueScheduled(): Promise<number> {
  if (Date.now() - lastRunDue < 15_000) return 0;
  lastRunDue = Date.now();
  try {
    const ids = await call<string[]>('chat_run_due');
    if (ids?.length) void pushForMessages(ids);
    return ids?.length ?? 0;
  } catch {
    return 0;
  }
}

// ------------------------------------------------------------------------------------------------ files, saved, pinned

export type ChatFileKind = 'media' | 'docs' | 'audio' | 'links';
export type ChatFileItem = {
  id: string;
  sender_id: string | null;
  sender_name: string | null;
  created_at: string;
  media_kind: 'image' | 'video' | 'audio' | 'file' | null;
  media_url: string | null;
  media_name: string | null;
  media_mime: string | null;
  media_size: number | null;
  media_w: number | null;
  media_h: number | null;
  link?: string | null;
  body: string | null;
};
export type ChatFilesPage = {
  items: ChatFileItem[];
  hasMore: boolean;
  counts: Record<ChatFileKind, number> | null;
};
export async function loadFiles(channelId: string, kind: ChatFileKind, before?: string | null): Promise<ChatFilesPage> {
  const d = await call<{ items: ChatFileItem[]; has_more: boolean; counts: Record<ChatFileKind, number> | null }>('chat_files', {
    p_channel: channelId,
    p_kind: kind,
    p_limit: 30,
    p_before: before ?? null,
  });
  return { items: d?.items ?? [], hasMore: !!d?.has_more, counts: d?.counts ?? null };
}

export type SavedItem = { savedAt: string; channelId: string; channelName: string | null; channelKind: string; message: ChatMessage };
export async function loadSaved(before?: string | null): Promise<{ items: SavedItem[]; hasMore: boolean }> {
  const d = await call<{
    items: { saved_at: string; channel_id: string; channel_name: string | null; channel_kind: string; message: RpcMessage }[];
    has_more: boolean;
  }>('chat_saved_list', { p_limit: 30, p_before: before ?? null });
  const myId = await getAuthUserId();
  return {
    items: (d?.items ?? []).map((i) => ({
      savedAt: i.saved_at,
      channelId: i.channel_id,
      channelName: i.channel_name,
      channelKind: i.channel_kind,
      message: mapRpcMessages([i.message], i.channel_id, myId)[0],
    })),
    hasMore: !!d?.has_more,
  };
}

export async function loadPinned(channelId: string): Promise<{ pinnedAt: string; pinnedBy: string | null; message: ChatMessage }[]> {
  const d = await call<{ pinned_at: string; pinned_by: string | null; message: RpcMessage }[]>('chat_pinned', { p_channel: channelId });
  const myId = await getAuthUserId();
  return (d ?? []).map((i) => ({ pinnedAt: i.pinned_at, pinnedBy: i.pinned_by, message: mapRpcMessages([i.message], channelId, myId)[0] }));
}

// ------------------------------------------------------------------------------------------------ people

export type MemberRow = {
  id: string;
  name: string;
  initials: string | null;
  role: string;
  job_title: string | null;
  department: string | null;
  branch: string | null;
  avatar_url: string | null;
  source: 'system' | 'manual';
};
export async function membersPage(channelId: string, q: string, offset: number): Promise<{ total: number; items: MemberRow[] }> {
  const d = await call<{ total: number; items: MemberRow[] }>('chat_members_page', { p_channel: channelId, p_q: q, p_limit: 30, p_offset: offset });
  seedAvatars((d?.items ?? []).map((m) => ({ id: m.id, avatar_url: m.avatar_url })));
  return { total: d?.total ?? 0, items: d?.items ?? [] };
}

export type DirectoryRow = {
  id: string;
  name: string;
  initials: string | null;
  role: string;
  job_title: string | null;
  department: string | null;
  branch: string | null;
  avatar_url: string | null;
};
export async function directoryPage(q: string, offset: number): Promise<{ items: DirectoryRow[]; hasMore: boolean; hasBranches: boolean }> {
  const d = await call<{ items: DirectoryRow[]; has_more: boolean; has_branches: boolean }>('chat_directory', { p_q: q, p_limit: 30, p_offset: offset });
  seedAvatars((d?.items ?? []).map((m) => ({ id: m.id, avatar_url: m.avatar_url })));
  return { items: d?.items ?? [], hasMore: !!d?.has_more, hasBranches: !!d?.has_branches };
}

export const groupAddMembers = (channelId: string, userIds: string[]) => call<unknown>('chat_group_add_members', { p_channel: channelId, p_users: userIds });
export const groupRemoveMember = (channelId: string, userId: string) => call<unknown>('chat_group_remove_member', { p_channel: channelId, p_user: userId });
export const updateChatSettings = (channelId: string, name: string | null, purpose: string | null) =>
  call<unknown>('chat_update_settings', { p_channel: channelId, p_name: name, p_purpose: purpose });
export const setRestrictedMember = (channelId: string, userId: string, add: boolean) =>
  call<unknown>('chat_set_restricted_member', { p_channel: channelId, p_user: userId, p_add: add });

// ------------------------------------------------------------------------------------------------ global search

export type SearchResults = {
  messages: { id: string; channel_id: string; created_at: string; body: string; parent_id: string | null; channel_kind: string; channel_name: string | null; sender_name: string | null }[];
  files: { id: string; channel_id: string; created_at: string; media_kind: string; media_name: string | null; media_size: number | null; channel_kind: string; channel_name: string | null; sender_name: string | null }[];
  people: { id: string; name: string; initials: string | null; role: string; job_title: string | null; department: string | null; branch: string | null; avatar_url: string | null }[];
  chats: { id: string; kind: string; name: string | null; branch_id: string | null; dept_id: string | null }[];
  departments: { id: string; name: string; chat_id: string | null }[];
  branches: { id: string; name: string; chat_id: string | null }[];
  hasBranches: boolean;
};
export async function searchAll(q: string): Promise<SearchResults> {
  const d = await call<Partial<SearchResults> & { has_branches?: boolean }>('chat_search', { p_q: q, p_limit: 12 });
  seedAvatars((d?.people ?? []).map((m) => ({ id: m.id, avatar_url: m.avatar_url })));
  return {
    messages: d?.messages ?? [],
    files: d?.files ?? [],
    people: d?.people ?? [],
    chats: d?.chats ?? [],
    departments: d?.departments ?? [],
    branches: d?.branches ?? [],
    hasBranches: !!d?.has_branches,
  };
}

// ------------------------------------------------------------------------------------------------ small helpers for UI

/** Map one realtime message row (table shape) to an app message. */
export function mapRealtimeRow(row: DbMessage, myId: string | null): ChatMessage {
  return mapMessage(row, myId);
}

export { initialsFrom };

// ------------------------------------------------------------------------------------------------ forward

/**
 * Forward a message to another chat as a copy marked "Forwarded". Files are COPIED inside storage to a path for the
 * destination chat (so the destination's members can open them; the storage policy only lets a chat's members read its folder).
 */
export async function forwardMessage(msg: ChatMessage, destChannelId: string): Promise<{ ok: boolean; error?: string }> {
  const text = msg.attachmentKind && msg.text === msg.attachment ? '' : msg.text;
  if (!msg.attachmentKind) {
    const r = await sendMessage(destChannelId, text, undefined, { forwarded: true });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  const uid = await getAuthUserId();
  if (!uid || !msg.attachmentPath) return { ok: false, error: 'This file cannot be forwarded yet. Open it and share it from there.' };
  const name = msg.attachment || 'file';
  const to = `${uid}/${destChannelId}/${Date.now()}-${sanitizeFileName(name)}`;
  const { error } = await supabase.storage.from(CHAT_BUCKET).copy(msg.attachmentPath, to);
  if (error) return { ok: false, error: 'Could not copy the file to that chat. Try again, or download it and send it again.' };
  const r = await sendMessage(
    destChannelId,
    text,
    { kind: msg.attachmentKind === 'audio' ? 'audio' : msg.attachmentKind, uri: '', label: name, mimeType: msg.attachmentMime, size: msg.attachmentSize, width: msg.attachmentW, height: msg.attachmentH, existingPath: to },
    { forwarded: true },
  );
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

// ------------------------------------------------------------------------------------------------ search inside one chat (SQL 061)

export type InChatHit = { id: string; created_at: string; body: string; parent_id: string | null; sender_id: string | null; sender_name: string | null; media_kind: string | null; media_name: string | null };
export async function searchInChat(channelId: string, q: string, before?: string | null): Promise<{ items: InChatHit[]; hasMore: boolean }> {
  const d = await call<{ items: InChatHit[]; has_more: boolean }>('chat_search_in_chat', { p_channel: channelId, p_q: q, p_limit: 20, p_before: before ?? null });
  return { items: d?.items ?? [], hasMore: !!d?.has_more };
}
