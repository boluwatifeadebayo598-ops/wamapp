import type { ChatKind, ChatMessage, ChatPoll, ChatThread } from '../data/mock';
import {
  addChat,
  appendChatMessage,
  chats,
  getChat,
  workers,
} from '../data/mock';
import { type MediaKind } from '../utils/mediaPicker';
import { parseVoiceDurationMs, voiceFileName } from '../utils/voice';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { filterActiveUserIds, listChannelPeerIds, notifyUsers } from './push';
import { seedAvatar, seedAvatars, withAvatar } from './avatarStore';
import { supabase, supabaseConfigured } from './supabase';
import { readCache, writeCache } from '../utils/swrCache';
import { friendlyLoadError, guardLoad, LoadFailure } from './loadError';
import { clearChannelUnread, syncUnreadFromThreads } from './chatUnread';
import { pushAfterSend } from './chatPush';
import {
  applySigned,
  chatMediaObjectPath,
  hydrateMedia,
  MAX_UPLOAD_BYTES,
  formatBytes,
  normalizeMime,
  signMedia,
  uploadChatFile,
} from './chatMedia';

export type WriteResult = {
  ok: boolean;
  id?: string;
  usedLive: boolean;
  error?: string;
  message?: ChatMessage;
};

export type MessageAttachment = {
  kind: MediaKind;
  uri: string;
  label: string;
  mimeType?: string;
  /** Bytes, when the picker knows them (checked against the 50 MB limit before uploading). */
  size?: number;
  /** Pixels, so the bubble keeps the true shape of the picture. */
  width?: number;
  height?: number;
  /** Chat v2 forwarding: the file is already in storage at this path (already copied for the destination chat); no upload. */
  existingPath?: string;
};

export type SendOptions = {
  /** 0..1 while the file uploads. */
  onProgress?: (fraction: number) => void;
  /** Chat v2: send as a reply inside this message's thread. */
  parentId?: string;
  /** Reply to ONE message (WhatsApp style, not a thread): the message being answered. */
  quoteId?: string;
  /** Chat v2: people mentioned with @name (the database keeps only those who are in the chat). */
  mentionUsers?: string[];
  /** Chat v2: group mentions: 'everyone' | 'managers' | 'hr' | 'dept:<id>' | 'branch:<id>' (permission checked by the database). */
  mentionGroups?: string[];
  /** Chat v2: this is a forwarded copy. */
  forwarded?: boolean;
};

export type DirectoryPerson = {
  id: string;
  name: string;
  initials: string;
  role: string;
  branch?: string;
  /** Profile picture (storage path); undefined before SQL 048. */
  avatarUrl?: string | null;
};

type DbChannel = {
  id: string;
  org_id: string;
  kind: ChatKind;
  name: string | null;
  purpose: string | null;
  created_by: string | null;
  created_at: string;
};

export type DbMessage = {
  id: string;
  channel_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at?: string | null;
  media_kind?: 'image' | 'video' | 'audio' | 'file' | null;
  media_url?: string | null;
  media_name?: string | null;
  media_mime?: string | null;
  media_size?: number | string | null;
  media_w?: number | null;
  media_h?: number | null;
  sender?: { full_name: string | null; initials: string | null } | null;
  // chat v2 (absent on a server without SQL 056-060)
  kind?: 'text' | 'poll' | 'system' | null;
  parent_id?: string | null;
  quote_id?: string | null;
  quote?: { id: string; name?: string | null; text?: string | null; media_kind?: string | null; deleted?: boolean | null } | null;
  reply_count?: number | null;
  last_reply_at?: string | null;
  edited_at?: string | null;
  /** From the RPCs: boolean. From a raw table row (realtime): use deleted_at. */
  deleted?: boolean | null;
  deleted_at?: string | null;
  forwarded?: boolean | null;
  mention_users?: string[] | null;
  mention_groups?: string[] | null;
  mentioned_me?: boolean | null;
  reactions?: { emoji: string; count: number; mine: boolean }[] | null;
  saved?: boolean | null;
  pinned?: boolean | null;
  poll?: RpcPoll | null;
};

export type RpcPoll = {
  id: string;
  question: string;
  multi: boolean;
  closed: boolean;
  closes_at?: string | null;
  created_by?: string | null;
  total_voters: number;
  options: { id: string; label: string; votes: number; mine: boolean }[];
};

export function mapPoll(p: RpcPoll | null | undefined): ChatPoll | undefined {
  if (!p) return undefined;
  return {
    id: p.id,
    question: p.question,
    multi: !!p.multi,
    closed: !!p.closed,
    closesAt: p.closes_at ?? null,
    createdBy: p.created_by ?? null,
    totalVoters: Number(p.total_voters) || 0,
    options: (p.options ?? []).map((o) => ({ id: o.id, label: o.label, votes: Number(o.votes) || 0, mine: !!o.mine })),
  };
}

export type DbMember = {
  channel_id: string;
  user_id: string;
  profile?: { full_name: string | null; initials: string | null; role: string | null } | null;
};

const CHANNEL_SELECT = 'id, org_id, kind, name, purpose, created_by, created_at';
const MESSAGE_SELECT_V1 =
  'id, channel_id, sender_id, body, created_at, read_at, media_kind, media_url, media_name, media_mime, sender:profiles!sender_id(full_name, initials)';
const MESSAGE_SELECT_V2 =
  'id, channel_id, sender_id, body, created_at, read_at, media_kind, media_url, media_name, media_mime, kind, parent_id, quote_id, reply_count, edited_at, deleted_at, forwarded, mention_users, mention_groups, sender:profiles!sender_id(full_name, initials)';
/** null = not known yet; false once the server told us the chat v2 columns do not exist (SQL 056 not run). */
let v2Columns: boolean | null = null;
const messageSelect = () => (v2Columns === false ? MESSAGE_SELECT_V1 : MESSAGE_SELECT_V2);
const MESSAGE_SELECT = MESSAGE_SELECT_V1;
const MEMBER_SELECT =
  'channel_id, user_id, profile:profiles!user_id(full_name, initials, role)';

export function formatAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYest =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYest) return 'Yesterday';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

export function initialsFrom(name: string | null | undefined, fallback = '?'): string {
  const n = name?.trim();
  if (!n) return fallback;
  return n
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}


export function mapMessage(row: DbMessage, myId: string | null): ChatMessage {
  const fromMe = !!myId && row.sender_id === myId;
  const fromName = row.sender?.full_name?.trim() || undefined;
  const mediaKind = row.media_kind ?? undefined;
  const mediaUrl = row.media_url ?? undefined;
  const mediaName = row.media_name ?? undefined;
  const body = (row.body ?? '').trim();
  const fallbackText =
    mediaKind === 'video'
      ? 'Video attachment'
      : mediaKind === 'image'
        ? 'Image attachment'
        : mediaKind === 'audio'
          ? 'Voice message'
          : mediaKind === 'file'
          ? mediaName || 'File attachment'
          : '';
  return {
    id: row.id,
    fromMe,
    fromName: fromMe ? undefined : fromName,
    senderId: row.sender_id || undefined,
    senderInitials: row.sender?.initials?.trim() || undefined,
    text: body || fallbackText,
    at: formatAt(row.created_at),
    attachment: mediaName || undefined,
    attachmentUri: mediaUrl,
    attachmentKind: mediaKind,
    audioDurationMs: mediaKind === 'audio' ? parseVoiceDurationMs(mediaName) : undefined,
    readAt: row.read_at ?? null,
    createdAt: row.created_at,
    attachmentMime: row.media_mime ?? undefined,
    attachmentSize: row.media_size != null ? Number(row.media_size) : undefined,
    attachmentW: row.media_w ?? undefined,
    attachmentH: row.media_h ?? undefined,
    attachmentPath: chatMediaObjectPath(mediaUrl) ?? undefined,
    ...mapV2Fields(row),
  };
}

/** The chat v2 parts of a message (only the ones the server actually sent). */
function mapV2Fields(row: DbMessage): Partial<ChatMessage> {
  const out: Partial<ChatMessage> = {};
  if (row.kind && row.kind !== 'text') out.kind = row.kind;
  if (row.parent_id) out.parentId = row.parent_id;
  if (row.quote_id) out.quoteId = row.quote_id;
  if (row.quote && row.quote.id) {
    out.quote = {
      id: row.quote.id,
      name: row.quote.name?.trim() || undefined,
      text: row.quote.text ?? '',
      mediaKind: row.quote.media_kind ?? undefined,
      deleted: !!row.quote.deleted,
    };
  }
  if (row.reply_count) out.replyCount = Number(row.reply_count);
  if (row.last_reply_at) out.lastReplyAt = row.last_reply_at;
  if (row.edited_at) out.edited = true;
  if (row.deleted || row.deleted_at) out.deleted = true;
  if (row.forwarded) out.forwarded = true;
  if (row.mentioned_me) out.mentionedMe = true;
  if (row.mention_users?.length) out.mentionUsers = row.mention_users;
  if (row.mention_groups?.length) out.mentionGroups = row.mention_groups;
  if (row.reactions?.length) out.reactions = row.reactions.map((r) => ({ emoji: r.emoji, count: Number(r.count) || 0, mine: !!r.mine }));
  if (row.saved) out.saved = true;
  if (row.pinned) out.pinned = true;
  if (row.poll) out.poll = mapPoll(row.poll);
  return out;
}



/** Hydrate known URLs, then sign whatever is missing in ONE request. */
async function enrichMessages(msgs: ChatMessage[]): Promise<ChatMessage[]> {
  const hydrated = hydrateMedia(msgs);
  const signed = await signMedia(hydrated);
  return applySigned(hydrated, signed);
}

async function enrichMessageMedia(msg: ChatMessage): Promise<ChatMessage> {
  if (!msg.attachmentUri && !msg.attachmentPath) return msg;
  return (await enrichMessages([msg]))[0];
}

export function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
}

function defaultBodyFor(kind: MediaKind, label: string): string {
  if (kind === 'audio') return 'Voice message';
  if (kind === 'video') return 'Video attachment';
  if (kind === 'image') return 'Image attachment';
  return label || 'File attachment';
}

async function fetchMembersForChannels(
  channelIds: string[],
): Promise<Map<string, DbMember[]>> {
  const map = new Map<string, DbMember[]>();
  if (channelIds.length === 0) return map;
  const { data, error } = await supabase
    .from('chat_members')
    .select(MEMBER_SELECT)
    .in('channel_id', channelIds);
  if (error) {
    console.warn('chat_members bulk', error.message);
    return map;
  }
  for (const m of (data ?? []) as unknown as DbMember[]) {
    const list = map.get(m.channel_id) ?? [];
    list.push(m);
    map.set(m.channel_id, list);
  }
  return map;
}

async function fetchLastMessages(
  channelIds: string[],
): Promise<Map<string, DbMessage>> {
  const map = new Map<string, DbMessage>();
  if (channelIds.length === 0) return map;
  // Fetch recent messages per channel in one query, keep latest per channel
  const { data, error } = await supabase
    .from('chat_messages')
    .select(MESSAGE_SELECT)
    .in('channel_id', channelIds)
    .order('created_at', { ascending: false })
    .limit(Math.max(50, channelIds.length * 3));
  if (error) {
    console.warn('chat_messages preview', error.message);
    return map;
  }
  for (const row of (data ?? []) as unknown as DbMessage[]) {
    if (!map.has(row.channel_id)) map.set(row.channel_id, row);
  }
  return map;
}

function dmTitle(
  members: DbMember[],
  myId: string | null,
  fallback: string,
): { title: string; subtitle: string } {
  const other = members.find((m) => m.user_id !== myId);
  const name = other?.profile?.full_name?.trim() || fallback;
  const role = other?.profile?.role?.trim() || 'Colleague';
  return { title: name, subtitle: `DM · ${role}` };
}

export function mapChannelToThread(
  ch: DbChannel,
  members: DbMember[],
  last: DbMessage | undefined,
  myId: string | null,
  messages: ChatMessage[] = [],
): ChatThread {
  let title = ch.name?.trim() || 'Chat';
  let subtitle =
    ch.kind === 'general'
      ? 'Everyone · org'
      : ch.kind === 'group'
        ? `Group · ${members.length || '?'} members`
        : 'DM';

  if (ch.kind === 'dm') {
    const dm = dmTitle(members, myId, title);
    title = dm.title;
    subtitle = dm.subtitle;
  } else if (ch.kind === 'general') {
    title = ch.name?.trim() || 'General';
    subtitle = ch.purpose?.trim() || 'All-hands';
  }

  const lastBody = last
    ? (last.body?.trim() ||
        (last.media_kind === 'image'
          ? '🖼 Image'
          : last.media_kind === 'video'
            ? '🎬 Video'
            : last.media_kind === 'audio'
              ? '🎤 Voice message'
              : last.media_kind === 'file'
              ? `📎 ${last.media_name || 'File'}`
              : ''))
    : '';
  const preview = last
    ? last.sender_id === myId
      ? `You: ${lastBody}`
      : `${last.sender?.full_name?.trim()?.split(/\s+/)[0] ?? 'Someone'}: ${lastBody}`
    : ch.kind === 'general'
      ? 'All-hands channel'
      : 'No messages yet';

  return {
    id: ch.id,
    kind: ch.kind,
    title,
    subtitle,
    unread: 0,
    preview,
    at: last ? formatAt(last.created_at) : formatAt(ch.created_at),
    pinned: ch.kind === 'general',
    memberIds: members.map((m) => m.user_id),
    peerId: ch.kind === 'dm' ? members.find((m) => m.user_id !== myId)?.user_id : undefined,
    messages,
  };
}

/**
 * Ensure General exists + caller (and org peers when allowed) are members.
 * Prefers RPC; falls back to direct insert so solo live orgs still get a channel.
 */
export async function ensureGeneral(): Promise<string | null> {
  if (!(await hasLiveSession())) return null;

  const { data, error } = await supabase.rpc('ensure_org_general_channel');
  if (!error && data) return data as string;
  if (error) console.warn('ensureGeneral rpc', error.message);

  return ensureGeneralClientFallback();
}

/** Direct insert path when RPC fails or is unavailable. */
async function ensureGeneralClientFallback(): Promise<string | null> {
  const profile = await getMyProfile();
  const uid = await getAuthUserId();
  if (!profile?.org_id || !uid) return null;

  const { data: existing, error: findErr } = await supabase
    .from('chat_channels')
    .select('id')
    .eq('org_id', profile.org_id)
    .eq('kind', 'general')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (findErr) console.warn('ensureGeneral find', findErr.message);

  let cid = (existing?.id as string | undefined) ?? null;
  if (!cid) {
    const { data: created, error: insErr } = await supabase
      .from('chat_channels')
      .insert({
        org_id: profile.org_id,
        kind: 'general',
        name: 'General',
        purpose: 'All-hands',
        created_by: uid,
      })
      .select('id')
      .single();
    if (insErr) {
      console.warn('ensureGeneral insert', insErr.message);
      return null;
    }
    cid = created.id as string;
  }

  // Self first (RLS always allows joining yourself when channel is in org)
  const { error: selfErr } = await supabase.from('chat_members').insert({
    channel_id: cid,
    user_id: uid,
  });
  if (selfErr && !/duplicate|unique|already/i.test(selfErr.message)) {
    console.warn('ensureGeneral member self', selfErr.message);
  }

  // Best-effort: add other active org profiles (works when we created the channel)
  const { data: peers } = await supabase
    .from('profiles')
    .select('id')
    .eq('org_id', profile.org_id)
    .eq('active', true);
  const others = (peers ?? [])
    .map((p) => p.id as string)
    .filter((id) => id !== uid);
  // one bulk insert (was one request per colleague); duplicates are ignored. Likely RLS when we are not the creator: non-fatal.
  if (others.length) {
    const { error: peerErr } = await supabase
      .from('chat_members')
      .upsert(others.map((user_id) => ({ channel_id: cid, user_id })), { onConflict: 'channel_id,user_id', ignoreDuplicates: true });
    if (peerErr && !/duplicate|unique|already|row-level/i.test(peerErr.message)) {
      console.warn('ensureGeneral members', peerErr.message);
    }
  }

  return cid;
}

type OverviewRow = {
  id: string;
  kind: ChatKind;
  name: string | null;
  purpose: string | null;
  created_at: string;
  member_count: number;
  other_id: string | null;
  other_name: string | null;
  other_role: string | null;
  last_body: string | null;
  last_media_kind: 'image' | 'video' | 'audio' | 'file' | null;
  last_media_name: string | null;
  last_sender_id: string | null;
  last_sender_name: string | null;
  last_at: string | null;
  unread: number;
};

function mapOverviewRow(row: OverviewRow, myId: string): ChatThread {
  let title = row.name?.trim() || 'Chat';
  let subtitle = 'DM';
  if (row.kind === 'general') {
    title = row.name?.trim() || 'General';
    subtitle = row.purpose?.trim() || 'All-hands';
  } else if (row.kind === 'group') {
    subtitle = `Group · ${row.member_count || '?'} members`;
  } else {
    title = row.other_name?.trim() || title;
    subtitle = `DM · ${row.other_role?.trim() || 'Colleague'}`;
  }
  const hasLast = Boolean(row.last_at);
  const lastBody = hasLast
    ? (row.last_body?.trim() ||
        (row.last_media_kind === 'image'
          ? '🖼 Image'
          : row.last_media_kind === 'video'
            ? '🎬 Video'
            : row.last_media_kind === 'audio'
              ? '🎤 Voice message'
              : row.last_media_kind === 'file'
                ? `📎 ${row.last_media_name || 'File'}`
                : ''))
    : '';
  const preview = hasLast
    ? row.last_sender_id === myId
      ? `You: ${lastBody}`
      : `${row.last_sender_name?.split(/\s+/)[0] ?? 'Someone'}: ${lastBody}`
    : row.kind === 'general'
      ? 'All-hands channel'
      : 'No messages yet';
  return {
    id: row.id,
    kind: row.kind,
    title,
    subtitle,
    unread: row.unread ?? 0,
    preview,
    at: formatAt(row.last_at ?? row.created_at),
    pinned: row.kind === 'general',
    memberIds: row.other_id ? [row.other_id] : [],
    peerId: row.kind === 'dm' ? row.other_id ?? undefined : undefined,
    messages: [],
  };
}

type HomeRow = OverviewRow & {
  kind: ChatKind;
  branch_id: string | null;
  branch_name: string | null;
  dept_id: string | null;
  dept_name: string | null;
  restricted_type: 'management' | 'hr' | null;
  last_deleted: boolean | null;
  last_kind: string | null;
  muted_until: string | null;
  muted: boolean | null;
  notify: 'all' | 'mentions' | 'none' | null;
  pinned: boolean | null;
  hidden: boolean | null;
  mention_unread: number | null;
  other_avatar: string | null;
};

/** What the Chats screen needs besides the rows (chat_home, SQL 059). */
export type ChatHomeMeta = {
  /** The server has chat v2 (SQL 056-060). */
  v2: boolean;
  /** 2+ branches: only then may any branch UI appear. */
  hasBranches: boolean;
  canCreateGroup: boolean;
  role: string | null;
  savedCount: number;
  scheduledCount: number;
  /** From chat_workspace (SQL 062); null/undefined on older servers. */
  orgName?: string | null;
  memberTotal?: number | null;
  branchCount?: number | null;
  deptCount?: number | null;
};
let homeMeta: ChatHomeMeta = { v2: false, hasBranches: false, canCreateGroup: false, role: null, savedCount: 0, scheduledCount: 0 };
export const getChatHomeMeta = (): ChatHomeMeta => homeMeta;

function previewFor(row: HomeRow, myId: string): string {
  const hasLast = Boolean(row.last_at);
  if (!hasLast) return row.kind === 'general' ? 'Everyone in the company' : 'No messages yet';
  let lastBody: string;
  if (row.last_deleted) lastBody = 'Message deleted';
  else if (row.last_kind === 'poll') lastBody = `📊 ${row.last_body?.trim() || 'Poll'}`;
  else {
    lastBody =
      row.last_body?.trim() ||
      (row.last_media_kind === 'image'
        ? '🖼 Image'
        : row.last_media_kind === 'video'
          ? '🎬 Video'
          : row.last_media_kind === 'audio'
            ? '🎤 Voice message'
            : row.last_media_kind === 'file'
              ? `📎 ${row.last_media_name || 'File'}`
              : '');
    if (row.last_media_kind && ['Image attachment', 'Video attachment', 'Voice message'].includes(lastBody)) {
      lastBody = row.last_media_kind === 'image' ? '🖼 Image' : row.last_media_kind === 'video' ? '🎬 Video' : '🎤 Voice message';
    }
  }
  if (row.last_kind === 'system') return lastBody;
  return row.last_sender_id === myId ? `You: ${lastBody}` : `${row.last_sender_name?.split(/\s+/)[0] ?? 'Someone'}: ${lastBody}`;
}

function subtitleFor(row: HomeRow): string {
  const n = row.member_count || 0;
  switch (row.kind) {
    case 'general':
      return row.purpose?.trim() || 'Everyone in the company';
    case 'branch':
      return `${n} people`;
    case 'department':
      return row.branch_name ? `${row.branch_name} · ${n} people` : `${n} people`;
    case 'restricted':
      return row.restricted_type === 'hr' ? 'HR/Admin only' : 'Leadership only';
    case 'group':
      return `Group · ${n || '?'} members`;
    default:
      return `DM · ${row.other_role?.trim() || 'Colleague'}`;
  }
}

function mapHome(row: HomeRow, myId: string): ChatThread {
  const title = row.kind === 'dm' ? row.other_name?.trim() || row.name?.trim() || 'Chat' : row.name?.trim() || 'Chat';
  if (row.other_avatar !== undefined) seedAvatar(row.other_id ?? '', row.other_avatar);
  return {
    id: row.id,
    kind: row.kind,
    title,
    subtitle: subtitleFor(row),
    unread: row.unread ?? 0,
    mentionUnread: row.mention_unread ?? 0,
    preview: previewFor(row, myId),
    lastSenderId: row.last_sender_id ?? null,
    at: formatAt(row.last_at ?? row.created_at),
    lastAt: row.last_at ?? null,
    pinned: !!row.pinned,
    muted: !!row.muted,
    mutedUntil: row.muted_until ?? null,
    notify: row.notify ?? 'all',
    hidden: !!row.hidden,
    memberCount: row.member_count ?? 0,
    memberIds: row.other_id ? [row.other_id] : [],
    peerId: row.kind === 'dm' ? row.other_id ?? undefined : undefined,
    branchId: row.branch_id,
    branchName: row.branch_name,
    deptId: row.dept_id,
    deptName: row.dept_name,
    restrictedType: row.restricted_type,
    messages: [],
  };
}

/** One call (chat_home, SQL 059): every chat I am in with unread, last message, mute, pin + the branch/group flags. */
async function listChannelsHome(myId: string): Promise<ChatThread[] | null> {
  // The workspace header numbers ride along in parallel; it is optional (SQL 062) and never blocks the list.
  const wsP = Promise.resolve(supabase.rpc('chat_workspace')).then(
    (r) => (r.error ? null : ((r.data ?? null) as { org_name?: string; member_count?: number; branch_count?: number; dept_count?: number } | null)),
    () => null,
  );
  const { data, error } = await supabase.rpc('chat_home');
  if (error) {
    if (error.code === 'PGRST202' || /chat_home|schema cache|Could not find the function/i.test(error.message)) return null;
    console.warn('chat_home', error.message);
    return null;
  }
  const d = (data ?? {}) as {
    has_branches?: boolean;
    can_create_group?: boolean;
    role?: string | null;
    saved_count?: number;
    scheduled_count?: number;
    chats?: HomeRow[];
  };
  homeMeta = {
    v2: true,
    hasBranches: !!d.has_branches,
    canCreateGroup: !!d.can_create_group,
    role: d.role ?? null,
    savedCount: Number(d.saved_count) || 0,
    scheduledCount: Number(d.scheduled_count) || 0,
  };
  const ws = await wsP;
  if (ws && typeof ws === 'object') {
    homeMeta = {
      ...homeMeta,
      orgName: ws.org_name ?? null,
      memberTotal: typeof ws.member_count === 'number' ? ws.member_count : null,
      branchCount: typeof ws.branch_count === 'number' ? ws.branch_count : null,
      deptCount: typeof ws.dept_count === 'number' ? ws.dept_count : null,
    };
  }
  const threads = (d.chats ?? []).map((r) => mapHome(r, myId));
  syncUnreadFromThreads(threads);
  return threads;
}

/** One round trip (038). Returns null when the RPC is not installed yet (caller falls back). */
async function listChannelsFast(myId: string): Promise<ChatThread[] | null> {
  const home = await listChannelsHome(myId);
  if (home) return home;
  homeMeta = { ...homeMeta, v2: false };
  const { data, error } = await supabase.rpc('chat_list_overview');
  if (error) {
    if (error.code === 'PGRST202' || /chat_list_overview|schema cache|Could not find the function/i.test(error.message)) {
      return null;
    }
    console.warn('chat_list_overview', error.message);
    return null;
  }
  const rows = (Array.isArray(data) ? data : []) as OverviewRow[];
  const threads = rows.map((r) => mapOverviewRow(r, myId));
  syncUnreadFromThreads(threads);
  return threads;
}

const chatListCacheKey = (uid: string) => `chatlist.${uid}`;

/** Last list we showed this person on this device (instant paint; always revalidated). */
export async function readCachedChatList(): Promise<ChatThread[] | null> {
  const uid = await getAuthUserId();
  if (!uid) return null;
  return readCache<ChatThread[]>(chatListCacheKey(uid));
}

async function cacheChatList(threads: ChatThread[]): Promise<void> {
  const uid = await getAuthUserId();
  if (!uid) return;
  await writeCache(chatListCacheKey(uid), threads);
}

/** Live channels for current user, or null → use mock. */
export async function listChannels(): Promise<ChatThread[] | null> {
  if (!(await hasLiveSession())) return null;
  const myId = await getAuthUserId();
  if (!myId) return [];

  const fast = await listChannelsFast(myId);
  if (fast) {
    if (!fast.some((t) => t.kind === 'general')) {
      // First open for a new org / person: create + join General, then read once more.
      const gid = await ensureGeneral();
      if (gid) {
        const again = await listChannelsFast(myId);
        if (again) {
          void cacheChatList(again);
          return again;
        }
      }
    }
    void cacheChatList(fast);
    return fast;
  }
  return listChannelsLegacy();
}

/** Pre-038 path (several sequential queries). Only used when chat_list_overview is not installed. */
async function listChannelsLegacy(): Promise<ChatThread[] | null> {
  const profile = await getMyProfile();
  const myId = await getAuthUserId();
  if (!profile?.org_id || !myId) return [];

  await ensureGeneral();

  const { data: memberRows, error: memErr } = await supabase
    .from('chat_members')
    .select('channel_id')
    .eq('user_id', myId);
  if (memErr) {
    console.warn('listChannels members', memErr.message);
    throw new LoadFailure(memErr.message);
  }
  const memberIds = [...new Set((memberRows ?? []).map((r) => r.channel_id as string))];

  // Also include org general even if membership race
  const { data: generalRows } = await supabase
    .from('chat_channels')
    .select(CHANNEL_SELECT)
    .eq('org_id', profile.org_id)
    .eq('kind', 'general');

  const generalIds = (generalRows ?? []).map((r) => (r as DbChannel).id);
  const allIds = [...new Set([...memberIds, ...generalIds])];
  if (allIds.length === 0) return [];

  const { data: channels, error: chErr } = await supabase
    .from('chat_channels')
    .select(CHANNEL_SELECT)
    .in('id', allIds)
    .order('created_at', { ascending: true });
  if (chErr) {
    console.warn('listChannels', chErr.message);
    throw new LoadFailure(chErr.message);
  }

  const rows = (channels ?? []) as unknown as DbChannel[];
  const ids = rows.map((r) => r.id);
  const [membersMap, lastMap] = await Promise.all([
    fetchMembersForChannels(ids),
    fetchLastMessages(ids),
  ]);

  const threads = rows.map((ch) =>
    mapChannelToThread(ch, membersMap.get(ch.id) ?? [], lastMap.get(ch.id), myId),
  );

  // Sort: general first, then by last activity desc
  threads.sort((a, b) => {
    if (a.kind === 'general' && b.kind !== 'general') return -1;
    if (b.kind === 'general' && a.kind !== 'general') return 1;
    return 0;
  });
  return threads;
}


/** Mark peer messages in this channel as read (WhatsApp-style read receipts). */
export async function markChannelMessagesRead(channelId: string): Promise<void> {
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  const uid = await getAuthUserId();
  if (!uid || !channelId) return;
  clearChannelUnread(channelId);
  const { error } = await supabase.rpc('mark_channel_messages_read', {
    p_channel_id: channelId,
  });
  if (error) console.warn('markChannelMessagesRead', error.message);
}

export async function getMessages(channelId: string): Promise<ChatMessage[] | null> {
  if (!(await hasLiveSession())) return null;
  const myId = await getAuthUserId();
  const { data, error } = await supabase
    .from('chat_messages')
    .select(MESSAGE_SELECT)
    .eq('channel_id', channelId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) {
    console.warn('getMessages', error.message);
    return [];
  }
  const mapped = ((data ?? []) as unknown as DbMessage[]).map((r) => mapMessage(r, myId));
  return enrichMessages(mapped);
}

export async function fetchChannelLive(id: string): Promise<ChatThread | null> {
  if (!(await hasLiveSession())) return null;
  const myId = await getAuthUserId();
  const { data, error } = await supabase
    .from('chat_channels')
    .select(CHANNEL_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  const ch = data as unknown as DbChannel;
  const [membersMap, messages] = await Promise.all([
    fetchMembersForChannels([id]),
    getMessages(id),
  ]);
  const members = membersMap.get(id) ?? [];
  const msgs = messages ?? [];
  const lastDb =
    msgs.length > 0
      ? ({
          id: msgs[msgs.length - 1].id,
          channel_id: id,
          sender_id: msgs[msgs.length - 1].fromMe ? myId ?? '' : '',
          body: msgs[msgs.length - 1].text,
          created_at: new Date().toISOString(),
          sender: { full_name: msgs[msgs.length - 1].fromName ?? null, initials: null },
        } as DbMessage)
      : undefined;
  // Prefer real last message from DB for preview time
  const { data: lastRow } = await supabase
    .from('chat_messages')
    .select(MESSAGE_SELECT)
    .eq('channel_id', id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = (lastRow as unknown as DbMessage | null) ?? lastDb;
  const thread = mapChannelToThread(ch, members, last, myId, msgs);
  return thread;
}

const INSERT_COLUMNS_MISSING = /media_size|media_w|media_h|column .* does not exist|schema cache/i;

export async function sendMessage(
  channelId: string,
  body: string,
  attachment?: MessageAttachment,
  opts?: SendOptions,
): Promise<WriteResult> {
  const text = body.trim();
  if (!text && !attachment) {
    return { ok: false, usedLive: false, error: 'Empty message' };
  }

  // Live path only for real channel UUIDs — mock ids like "general" must stay local.
  const canLive =
    supabaseConfigured && isUuid(channelId) && (await hasLiveSession());

  if (canLive) {
    const uid = await getAuthUserId();
    if (!uid) return { ok: false, usedLive: true, error: 'Not signed in' };

    let mediaPath: string | undefined;
    let mediaKind: MediaKind | undefined;
    let mediaName: string | undefined;
    let mediaMime: string | undefined;

    if (attachment?.existingPath) {
      mediaMime = normalizeMime(attachment.kind, attachment.label, attachment.mimeType);
      mediaPath = attachment.existingPath;
      mediaKind = attachment.kind;
      mediaName = attachment.label;
    } else if (attachment?.uri) {
      if (attachment.size && attachment.size > MAX_UPLOAD_BYTES) {
        return {
          ok: false,
          usedLive: true,
          error: `That file is ${formatBytes(attachment.size)}. The limit is 50 MB. Try a shorter video or a smaller file.`,
        };
      }
      mediaMime = normalizeMime(attachment.kind, attachment.label, attachment.mimeType);
      const uploaded = await uploadChatFile({
        channelId,
        uid,
        kind: attachment.kind,
        uri: attachment.uri,
        name: attachment.label,
        mime: mediaMime,
        size: attachment.size,
        onProgress: opts?.onProgress,
      });
      if ('error' in uploaded) {
        return { ok: false, usedLive: true, error: uploaded.error };
      }
      mediaPath = uploaded.path; // permanent storage path; readers sign it (see chatMedia.ts)
      mediaKind = attachment.kind;
      mediaName = attachment.label;
    }

    const insertBody =
      text ||
      (mediaKind ? defaultBodyFor(mediaKind, mediaName || '') : '');

    const row: Record<string, unknown> = {
      channel_id: channelId,
      sender_id: uid,
      body: insertBody,
    };
    if (mediaPath) {
      row.media_kind = mediaKind;
      row.media_url = mediaPath;
      row.media_name = mediaName;
      row.media_mime = mediaMime;
      if (attachment?.size) row.media_size = attachment.size;
      if (attachment?.width && attachment?.height) {
        row.media_w = Math.round(attachment.width);
        row.media_h = Math.round(attachment.height);
      }
    }

    if (opts?.parentId) row.parent_id = opts.parentId;
    if (opts?.quoteId) row.quote_id = opts.quoteId;
    if (opts?.mentionUsers?.length) row.mention_users = opts.mentionUsers;
    if (opts?.mentionGroups?.length) row.mention_groups = opts.mentionGroups;
    if (opts?.forwarded) row.forwarded = true;

    const insert = (r: Record<string, unknown>) =>
      supabase.from('chat_messages').insert(r).select(messageSelect()).single();

    let { data, error } = await insert(row);
    if (error && v2Columns !== false && /column .*(kind|parent_id|quote_id|reply_count|edited_at|deleted_at|forwarded|mention_users|mention_groups).* does not exist|schema cache/i.test(error.message)) {
      // Chat v2 SQL (056) is not installed on this server yet: send the old way (replies / mentions need the SQL).
      v2Columns = false;
      const plain = { ...row };
      delete plain.parent_id;
      delete plain.quote_id;
      delete plain.mention_users;
      delete plain.mention_groups;
      delete plain.forwarded;
      ({ data, error } = await insert(plain));
    } else if (!error && v2Columns === null) {
      v2Columns = true;
    }
    if (error && mediaPath && INSERT_COLUMNS_MISSING.test(error.message)) {
      // SQL 052 (media_size / media_w / media_h) not run yet: send without the extra columns.
      const slim = { ...row };
      delete slim.media_size;
      delete slim.media_w;
      delete slim.media_h;
      ({ data, error } = await insert(slim));
    }
    if (error && /row-level security|not a member/i.test(error.message)) {
      // First message in General before membership exists: join (General only), then retry once.
      await ensureGeneral();
      ({ data, error } = await insert(row));
    }
    if (error) {
      if (mediaKind === 'audio' && /media_kind|check constraint/i.test(error.message)) {
        return {
          ok: false,
          usedLive: true,
          error:
            'Voice messages are not enabled on the server yet. Run supabase/migrations/034_chat_voice.sql in the Supabase SQL Editor, then retry.',
        };
      }
      if (/row-level security/i.test(error.message)) {
        return {
          ok: false,
          usedLive: true,
          error: 'You are not a member of this chat. Open General or start a DM first.',
        };
      }
      return { ok: false, usedLive: true, error: error.message };
    }

    // No signing here: the sender keeps showing the local file; everyone else signs the path when they load it.
    const mapped = mapMessage(data as unknown as DbMessage, uid);

    // Push: the database already wrote the bell rows (chat v2); this only delivers the phone notification. Older servers: old path.
    void pushAfterSend(channelId, mapped.id, {
      senderName: (await getMyProfile())?.full_name?.trim() || 'Teammate',
      preview: (mapped.text || '').trim().slice(0, 120)
        || (mapped.attachmentKind === 'image'
          ? 'Sent a photo'
          : mapped.attachmentKind === 'audio'
            ? 'Sent a voice message'
            : mapped.attachmentKind === 'video'
              ? 'Sent a video'
              : mapped.attachment
                ? 'Sent an attachment'
                : 'New message'),
      isReply: !!opts?.parentId,
    });

    return { ok: true, usedLive: true, id: mapped.id, message: mapped };
  }

  const kind = attachment?.kind;
  const msg: ChatMessage = {
    id: `local-${Date.now()}`,
    fromMe: true,
    text:
      text ||
      (kind === 'video'
        ? 'Video attachment'
        : kind === 'image'
          ? 'Image attachment'
          : kind === 'audio'
            ? 'Voice message'
            : attachment?.label || ''),
    at: 'Now',
    attachment: attachment?.label,
    attachmentUri: attachment?.uri,
    attachmentKind: kind,
    audioDurationMs: kind === 'audio' ? parseVoiceDurationMs(attachment?.label) : undefined,
  };
  appendChatMessage(channelId, msg);
  return { ok: true, usedLive: false, id: msg.id, message: msg };
}

/** Send a recorded voice note (uploads to chat-media, stores kind 'audio'; duration is in the file name). */
export async function sendVoiceMessage(
  channelId: string,
  voice: { uri: string; durationMs: number },
  opts?: SendOptions,
): Promise<WriteResult> {
  return sendMessage(
    channelId,
    '',
    {
      kind: 'audio',
      uri: voice.uri,
      label: voiceFileName(voice.durationMs),
      mimeType: 'audio/mp4',
    },
    opts,
  );
}

export async function createGroup(
  name: string,
  memberIds: string[],
): Promise<WriteResult> {
  const title = name.trim();
  if (!title || memberIds.length === 0) {
    return { ok: false, usedLive: false, error: 'Name and members required' };
  }

  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!uid || !profile?.org_id) {
      return {
        ok: false,
        usedLive: true,
        error: 'Profile missing org. Ask an admin to set your org_id.',
      };
    }
    if (profile.role !== 'hr' && profile.role !== 'ceo') {
      return { ok: false, usedLive: true, error: 'Only HR or CEO can create groups.' };
    }

    const { data, error } = await supabase
      .from('chat_channels')
      .insert({
        org_id: profile.org_id,
        kind: 'group',
        name: title,
        purpose: null,
        created_by: uid,
      })
      .select('id')
      .single();
    if (error) return { ok: false, usedLive: true, error: error.message };
    const channelId = data.id as string;

    // Only ACTIVE people can be added (removed / deactivated staff are dropped).
    const activeIds = await filterActiveUserIds(memberIds);
    if (activeIds.length === 0) {
      await supabase.from('chat_channels').delete().eq('id', channelId);
      return { ok: false, usedLive: true, error: 'None of the selected people are active.' };
    }
    const uniqueMembers = [...new Set([uid, ...activeIds])];
    const { error: memErr } = await supabase.from('chat_members').insert(
      uniqueMembers.map((user_id) => ({ channel_id: channelId, user_id })),
    );
    if (memErr) return { ok: false, usedLive: true, error: memErr.message };

    await supabase.from('chat_messages').insert({
      channel_id: channelId,
      sender_id: uid,
      body: `Created “${title}”.`,
    });

    return { ok: true, usedLive: true, id: channelId };
  }

  const id = `g-${Date.now()}`;
  addChat({
    id,
    kind: 'group',
    title,
    subtitle: `Group · ${memberIds.length} members`,
    unread: 0,
    preview: 'Group created',
    at: 'Now',
    memberIds,
    messages: [{ id: 'm1', fromMe: true, text: `Created “${title}”.`, at: 'Now' }],
  });
  return { ok: true, usedLive: false, id };
}

/** Find existing DM with otherUserId or create one. */
export async function getOrCreateDm(otherUserId: string): Promise<WriteResult> {
  if (!otherUserId) return { ok: false, usedLive: false, error: 'Missing user' };

  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!uid || !profile?.org_id) {
      return {
        ok: false,
        usedLive: true,
        error: 'Profile missing org. Ask an admin to set your org_id.',
      };
    }
    if (otherUserId === uid) {
      return { ok: false, usedLive: true, error: 'Cannot DM yourself' };
    }
    const { data: otherRow } = await supabase
      .from('profiles')
      .select('active, org_id')
      .eq('id', otherUserId)
      .maybeSingle();
    if (otherRow && (otherRow.active === false || otherRow.org_id !== profile.org_id)) {
      return {
        ok: false,
        usedLive: true,
        error: 'That person is no longer active in your organisation.',
      };
    }

    // Channels where I am a member
    const { data: myMemberships, error: mErr } = await supabase
      .from('chat_members')
      .select('channel_id')
      .eq('user_id', uid);
    if (mErr) return { ok: false, usedLive: true, error: mErr.message };
    const myChannelIds = (myMemberships ?? []).map((r) => r.channel_id as string);

    if (myChannelIds.length > 0) {
      const { data: dmChannels } = await supabase
        .from('chat_channels')
        .select(CHANNEL_SELECT)
        .in('id', myChannelIds)
        .eq('kind', 'dm')
        .eq('org_id', profile.org_id);

      const dms = (dmChannels ?? []) as unknown as DbChannel[];
      if (dms.length > 0) {
        const membersMap = await fetchMembersForChannels(dms.map((d) => d.id));
        for (const ch of dms) {
          const mems = membersMap.get(ch.id) ?? [];
          const ids = new Set(mems.map((m) => m.user_id));
          if (ids.has(uid) && ids.has(otherUserId) && ids.size === 2) {
            return { ok: true, usedLive: true, id: ch.id };
          }
        }
      }
    }

    // Prefer RPC — avoids RLS chicken-and-egg on INSERT…RETURNING + members
    const { data: rpcId, error: rpcErr } = await supabase.rpc('create_or_get_dm', {
      p_other_user_id: otherUserId,
    });
    if (!rpcErr && rpcId) {
      return { ok: true, usedLive: true, id: rpcId as string };
    }
    if (rpcErr) {
      console.warn('create_or_get_dm rpc', rpcErr.message);
      // The database refused on purpose (inactive / other organisation): do NOT fall back to a direct insert.
      if (/active member|no longer active|Invalid DM target/i.test(rpcErr.message)) {
        return { ok: false, usedLive: true, error: rpcErr.message };
      }
    }

    const { data: otherProfile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', otherUserId)
      .maybeSingle();
    const otherName = (otherProfile?.full_name as string | null)?.trim() || 'DM';

    const { data, error } = await supabase
      .from('chat_channels')
      .insert({
        org_id: profile.org_id,
        kind: 'dm',
        name: otherName,
        purpose: null,
        created_by: uid,
      })
      .select('id')
      .single();
    if (error) return { ok: false, usedLive: true, error: error.message };
    const channelId = data.id as string;

    const { error: memErr } = await supabase.from('chat_members').insert([
      { channel_id: channelId, user_id: uid },
      { channel_id: channelId, user_id: otherUserId },
    ]);
    if (memErr) return { ok: false, usedLive: true, error: memErr.message };

    return { ok: true, usedLive: true, id: channelId };
  }

  // Mock fallback
  const w = workers.find((x) => x.id === otherUserId);
  let id = `dm-${otherUserId}`;
  if (otherUserId === 'w9') id = 'dm-funke';
  if (otherUserId === 'w4') id = 'dm-ngozi';
  if (!getChat(id)) {
    addChat({
      id,
      kind: 'dm',
      title: w?.name ?? 'Direct message',
      subtitle: `DM · ${w?.role ?? 'Colleague'}`,
      unread: 0,
      preview: 'New conversation',
      at: 'Now',
      memberIds: [otherUserId],
      messages: [],
    });
  }
  return { ok: true, usedLive: false, id };
}

export type ChatListResult = {
  threads: ChatThread[];
  live: boolean;
  error?: string;
  /** Branch / group / saved flags that came with the list (chat v2). */
  home?: ChatHomeMeta;
};

export async function loadChatList(): Promise<ChatListResult> {
  const r = await guardLoad(loadChatListInner, (error) => ({ threads: [], live: true, error }) as ChatListResult);
  return r.live && !r.error ? { ...r, home: getChatHomeMeta() } : r;
}

async function loadChatListInner(): Promise<ChatListResult> {
  const liveRows = await listChannels();
  if (liveRows === null) return { threads: chats, live: false };
  if (liveRows.length === 0) {
    const profile = await getMyProfile();
    if (!profile?.org_id) {
      return {
        threads: [],
        live: true,
        error:
          'Your account is not linked to an organisation yet. Finish onboarding, or ask HR to assign your org.',
      };
    }
    // One more ensure pass, then re-list once — covers first-open races for new orgs.
    await ensureGeneral();
    const again = await listChannels();
    if (again && again.length > 0) return { threads: again, live: true };
    return {
      threads: [],
      live: true,
      error:
        'Could not open General chat yet. Leave Chats and reopen. If it stays empty, ask an admin to confirm chat SQL is applied.',
    };
  }
  return { threads: liveRows, live: true };
}

export async function resolveChat(id: string): Promise<{
  thread: ChatThread | null;
  live: boolean;
}> {
  const live = await hasLiveSession();
  if (live) {
    // Live session: only UUID channels. Mock ids (general, dm-funke, …) stay empty — never Acme.
    if (isUuid(id)) {
      const row = await fetchChannelLive(id);
      if (row) return { thread: row, live: true };
      return { thread: null, live: true };
    }
    return { thread: null, live: true };
  }
  return { thread: getChat(id) ?? null, live: false };
}

/** Org directory for starting DMs. */
type DirectoryResult = {
  people: DirectoryPerson[];
  live: boolean;
  /** Surfaced to Directory UI — never swallow silently. */
  error?: string;
};

const DIRECTORY_TTL_MS = 60_000;
const directoryMemo = new Map<string, { at: number; value: DirectoryResult; uid: string }>();

/** Last directory this person loaded on this device (instant paint for search / pickers). */
export async function readCachedDirectory(forGroup = false): Promise<DirectoryPerson[] | null> {
  const uid = await getAuthUserId();
  if (!uid) return null;
  return readCache<DirectoryPerson[]>(`directory.${uid}.${forGroup ? 'g' : 'd'}`);
}

export async function listDirectoryPeople(opts?: {
  /**
   * Group-member picker: HR only offers active people of their own branch (no branch → people with
   * no branch); the CEO offers the whole org. DM directory (default) stays org-wide.
   */
  forGroup?: boolean;
}): Promise<DirectoryResult> {
  const uid = await getAuthUserId();
  const key = `${uid ?? 'anon'}:${opts?.forGroup ? 'g' : 'd'}`;
  const hit = directoryMemo.get(key);
  if (hit && uid && hit.uid === uid && Date.now() - hit.at < DIRECTORY_TTL_MS) return hit.value;
  const value = await listDirectoryPeopleUncached(opts);
  if (uid && value.live && !value.error) {
    directoryMemo.set(key, { at: Date.now(), value, uid });
    void writeCache(`directory.${uid}.${opts?.forGroup ? 'g' : 'd'}`, value.people);
  }
  return value;
}

async function listDirectoryPeopleUncached(opts?: { forGroup?: boolean }): Promise<DirectoryResult> {
  if (await hasLiveSession()) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!profile) {
      return {
        people: [],
        live: true,
        error: 'Could not load your profile. Sign out and sign in again.',
      };
    }
    if (!profile.org_id) {
      return {
        people: [],
        live: true,
        error:
          'Your account is not linked to an organisation yet. Ask HR to assign your org, or finish onboarding.',
      };
    }

    let dirQuery = supabase
      .from('profiles')
      .select(await withAvatar('id, full_name, initials, role, job_title, branch_id, active'))
      .eq('org_id', profile.org_id)
      .eq('active', true)
      .order('full_name', { ascending: true });
    if (opts?.forGroup && profile.role === 'hr') {
      dirQuery = profile.branch_id
        ? dirQuery.eq('branch_id', profile.branch_id)
        : dirQuery.is('branch_id', null);
    }
    const { data, error } = await dirQuery;

    if (error) {
      console.warn('listDirectoryPeople', error.message);
      return {
        people: [],
        live: true,
        error: friendlyLoadError(error.message),
      };
    }

    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    seedAvatars(rows as { id?: string; avatar_url?: string | null }[]);
    const people = rows
      .filter((p) => p.id !== uid)
      .map((p) => {
        const name = (p.full_name as string | null)?.trim() || 'Colleague';
        const title =
          (p.job_title as string | null)?.trim() || String(p.role ?? 'worker');
        return {
          id: p.id as string,
          name,
          initials:
            (p.initials as string | null)?.trim() || initialsFrom(name),
          role: title,
          branch: (p.branch_id as string | null) ?? undefined,
          avatarUrl: 'avatar_url' in p ? ((p.avatar_url as string | null) ?? null) : undefined,
        };
      });
    return { people, live: true };
  }

  return {
    people: workers.map((w) => ({
      id: w.id,
      name: w.name,
      initials: w.initials,
      role: w.role,
      branch: w.branch,
    })),
    live: false,
  };
}

export type MessageSubscription = { unsubscribe: () => void };

/**
 * Subscribe to new chat_messages inserts for an open thread.
 * Reconnect-friendly: create a fresh channel each subscribe; always cleanup on blur.
 * Dedup: callers should ignore messages already present by id (optimistic send).
 */
export function subscribeChannelMessages(
  channelId: string,
  onInsert: (message: ChatMessage) => void,
  myId?: string | null,
  onUpdate?: (message: ChatMessage) => void,
  /** Sender name/initials we already know (members list / earlier messages): saves a profile query per message. */
  lookupSender?: (senderId: string) => { name?: string; initials?: string } | undefined,
): MessageSubscription {
  if (!supabaseConfigured || !channelId) {
    return { unsubscribe: () => undefined };
  }

  const topic = `chat-messages:${channelId}:${Date.now()}`;
  const channel = supabase
    .channel(topic)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => {
        const row = payload.new as DbMessage | null;
        if (!row?.id) return;

        void (async () => {
          let enriched: DbMessage = {
            ...row,
            sender: row.sender ?? null,
          };
          const known = !enriched.sender?.full_name ? lookupSender?.(row.sender_id) : undefined;
          if (known?.name) {
            enriched = { ...enriched, sender: { full_name: known.name, initials: known.initials ?? null } };
          }
          if (!enriched.sender?.full_name) {
            const { data } = await supabase
              .from('profiles')
              .select('full_name, initials')
              .eq('id', row.sender_id)
              .maybeSingle();
            if (data) {
              enriched = {
                ...enriched,
                sender: {
                  full_name: (data.full_name as string | null) ?? null,
                  initials: (data.initials as string | null) ?? null,
                },
              };
            }
          }
          void enrichMessageMedia(mapMessage(enriched, myId ?? null)).then(onInsert);
        })();
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'chat_messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => {
        if (!onUpdate) return;
        const row = payload.new as DbMessage | null;
        if (!row?.id) return;
        onUpdate(mapMessage(row, myId ?? null));
      },
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('chat realtime', status, channelId);
      }
    });

  return {
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}


export type ChatPersonProfile = {
  id: string;
  name: string;
  initials: string;
  role: string;
  jobTitle: string | null;
  department: string | null;
  branch: string | null;
  workMode: 'onsite' | 'remote' | 'hybrid';
  active: boolean;
  isMe: boolean;
  /** Profile picture (storage path) from chat_person_profile (SQL 048); null = none. */
  avatarUrl: string | null;
};

/**
 * Brief profile for the chat screens (supabase/migrations/045 chat_person_profile): name, initials, role, department,
 * branch and work mode only — no email, phone, standing or attendance. Any member of the same organisation may open it.
 */
export async function loadChatPersonProfile(
  userId: string,
): Promise<{ profile: ChatPersonProfile | null; error?: string }> {
  if (!(await hasLiveSession())) {
    const w = workers.find((x) => x.id === userId);
    if (!w) return { profile: null, error: 'Profile not available in demo mode.' };
    return {
      profile: {
        id: w.id,
        name: w.name,
        initials: w.initials,
        role: w.role,
        jobTitle: w.role,
        department: null,
        branch: w.branch ?? null,
        workMode: w.mode,
        active: true,
        isMe: false,
        avatarUrl: null,
      },
    };
  }
  const { data, error } = await supabase.rpc('chat_person_profile', { p_user: userId });
  if (error) {
    if (/could not find the function|schema cache/i.test(error.message)) {
      return { profile: null, error: 'Profiles are not switched on for this server yet (SQL 045).' };
    }
    if (/not found in your organisation/i.test(error.message)) {
      return { profile: null, error: 'This person is not in your organisation.' };
    }
    return { profile: null, error: friendlyLoadError(error.message) };
  }
  const d = (data ?? {}) as Record<string, unknown>;
  const name = String(d.name ?? 'Colleague');
  const wm = String(d.work_mode ?? 'onsite').toLowerCase();
  const avatarUrl = (d.avatar_url as string | null | undefined) ?? null;
  seedAvatar(String(d.id ?? userId), 'avatar_url' in d ? avatarUrl : undefined);
  return {
    profile: {
      id: String(d.id ?? userId),
      name,
      initials: String(d.initials ?? '') || initialsFrom(name),
      role: String(d.role ?? 'worker'),
      jobTitle: (d.job_title as string | null) ?? null,
      department: (d.department as string | null) ?? null,
      branch: (d.branch as string | null) ?? null,
      workMode: wm === 'remote' || wm === 'hybrid' ? wm : 'onsite',
      active: d.active !== false,
      isMe: d.is_me === true,
      avatarUrl,
    },
  };
}
