import { Image as ExpoImage } from 'expo-image';
import type { ChatKind, ChatMessage, ChatThread } from '../data/mock';
import {
  fetchChannelLive,
  formatAt,
  mapChannelToThread,
  mapMessage,
  type DbMember,
  type DbMessage,
} from './chat';
import { applySigned, hydrateMedia, signMedia } from './chatMedia';
import { seedAvatars } from './avatarStore';
import { getAuthUserId, hasLiveSession } from './session';
import { supabase } from './supabase';
import { getSwrScope, readCache, writeCache } from '../utils/swrCache';

/**
 * Opening a chat in well under half a second.
 *
 *  - memory cache (synchronous, same session) and a persisted copy on the device (after an app restart)
 *  - the screen paints from the cache first; ONE call (chat_open, SQL 052) revalidates behind it
 *  - only the newest page (30–40) is fetched; older messages load when you scroll up
 *  - chats are prefetched after sign-in and when the chat list shows
 * The cache is a display hint only: the live result always replaces it.
 */

export const PAGE_SIZE = 40;
const PERSIST_MESSAGES = 40;

export type OpenedChat = {
  thread: ChatThread;
  /** Oldest first. */
  messages: ChatMessage[];
  /** There are older messages on the server than the ones held here. */
  hasMore: boolean;
  fetchedAt: number;
  /** Chat v2 extras from chat_open (absent on a server without SQL 059). */
  meta?: OpenedMeta;
};

export type OpenedMeta = {
  /** Newest pinned messages (up to 5) and how many are pinned in total. */
  pinned: ChatMessage[];
  pinnedCount: number;
  /** My own scheduled messages waiting to go out in this chat. */
  scheduledPending: number;
  lastReadAt?: string | null;
};

export type RpcMessage = DbMessage & {
  sender_name: string | null;
  sender_initials: string | null;
  sender_avatar: string | null;
};

type RpcOpen = {
  channel: {
    id: string;
    kind: ChatKind;
    name: string | null;
    purpose: string | null;
    created_at: string;
    branch_id?: string | null;
    dept_id?: string | null;
    branch_name?: string | null;
    dept_name?: string | null;
    restricted_type?: 'management' | 'hr' | null;
    archived?: boolean;
    my_role?: 'owner' | 'moderator' | 'member' | null;
    can_manage?: boolean;
    can_post?: boolean;
    muted_until?: string | null;
    notify?: 'all' | 'mentions' | 'none' | null;
    pinned_chat?: boolean;
    has_branches?: boolean;
  };
  member_count: number;
  members: { user_id: string; name: string | null; initials: string | null; role: string | null; avatar_url: string | null }[];
  messages: RpcMessage[];
  has_more: boolean;
  pinned?: RpcMessage[];
  pinned_count?: number;
  scheduled_pending?: number;
  last_read_at?: string | null;
};

/** chat_open / chat_thread / chat_message JSON -> app messages (oldest first). */
export function mapRpcMessages(list: RpcMessage[], channelId: string, myId: string | null, newestFirst = true): ChatMessage[] {
  const rows: DbMessage[] = (newestFirst ? [...list].reverse() : [...list]).map((r) => ({
    ...r,
    channel_id: r.channel_id ?? channelId,
    sender: { full_name: r.sender_name, initials: r.sender_initials },
  }));
  return hydrateMedia(rows.map((r) => mapMessage(r, myId)));
}

// --------------------------------------------------------------------------------------------------- cache

const mem = new Map<string, OpenedChat>();
let memScope = '';
const persistTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scoped(id: string): string {
  const sc = getSwrScope();
  if (sc !== memScope) {
    mem.clear();
    prefetchedAt.clear();
    memScope = sc;
  }
  return id;
}

const persistKey = (id: string) => `chatthread.${getSwrScope()}.${id}`;

/** Re-derive the time labels ("Yesterday", "14:03") from the ISO time so cached messages never go stale. */
export function relabel(msgs: ChatMessage[]): ChatMessage[] {
  return msgs.map((m) => (m.createdAt && !m.sendState ? { ...m, at: formatAt(m.createdAt) } : m));
}

/** Synchronous: the chat as last seen in this session, or null. */
export function peekChat(id: string): OpenedChat | null {
  const hit = mem.get(scoped(id));
  return hit ? { ...hit, messages: relabel(hit.messages) } : null;
}

/** The copy saved on the device (after an app restart). Also warms the memory cache. */
export async function readChatFromDevice(id: string): Promise<OpenedChat | null> {
  scoped(id);
  const hit = mem.get(id);
  if (hit) return { ...hit, messages: relabel(hit.messages) };
  if (!getSwrScope()) return null;
  const stored = await readCache<OpenedChat>(persistKey(id));
  if (!stored || !stored.thread || !Array.isArray(stored.messages)) return null;
  const opened: OpenedChat = { ...stored, messages: hydrateMedia(stored.messages) };
  if (!mem.has(id)) mem.set(id, opened);
  return { ...opened, messages: relabel(opened.messages) };
}

/** Keep this chat for next time (memory now, device a moment later). Local pending messages are never saved. */
export function storeChat(id: string, chat: OpenedChat): void {
  scoped(id);
  mem.set(id, chat);
  const old = persistTimers.get(id);
  if (old) clearTimeout(old);
  persistTimers.set(
    id,
    setTimeout(() => {
      persistTimers.delete(id);
      const latest = mem.get(id);
      if (!latest) return;
      const settled = latest.messages.filter((m) => !m.sendState && !m.id.startsWith('temp-') && !m.id.startsWith('local-'));
      void writeCache(persistKey(id), {
        ...latest,
        messages: settled.slice(-PERSIST_MESSAGES),
        hasMore: latest.hasMore || settled.length > PERSIST_MESSAGES,
      });
    }, 500),
  );
}

export function dropChatCache(id: string): void {
  mem.delete(id);
}

/** Header taken from any thread list we already have (title/subtitle appear before the messages do). */
export function headerThread(id: string, lists: (ChatThread[] | null | undefined)[]): ChatThread | null {
  for (const l of lists) {
    const t = l?.find((x) => x.id === id);
    if (t) return { ...t, messages: [] };
  }
  return null;
}

// --------------------------------------------------------------------------------------------------- merge

const ts = (m: ChatMessage): number => (m.createdAt ? Date.parse(m.createdAt) : Number.POSITIVE_INFINITY);

/**
 * Put a freshly fetched newest page on top of what we hold: fresh wins for the messages it contains, older cached
 * history is kept when the pages connect, pending local sends stay at the end.
 */
export function mergeLatest(
  prev: ChatMessage[],
  fresh: ChatMessage[],
  freshHasMore: boolean,
  prevHasMore = false,
): { messages: ChatMessage[]; hasMore: boolean } {
  const isPending = (m: ChatMessage) => !!m.sendState || m.id.startsWith('temp-') || m.id.startsWith('local-');
  const pending = prev.filter(isPending);
  const settled = prev.filter((m) => !isPending(m));
  const freshIds = new Set(fresh.map((m) => m.id));
  // A pending text of mine that already came back from the server is the same message.
  const keptPending = pending.filter(
    (p) => !(p.fromMe && !p.attachmentKind && fresh.some((f) => f.fromMe && !f.attachmentKind && f.text === p.text && Math.abs(ts(f) - Date.now()) < 120_000)),
  );
  if (fresh.length === 0) return { messages: keptPending, hasMore: false };
  // The pages connect when the fresh page reaches the start of the chat or overlaps what we hold.
  const connected = !freshHasMore || settled.some((m) => freshIds.has(m.id));
  const firstFresh = Math.min(...fresh.map(ts));
  const older = connected ? settled.filter((m) => !freshIds.has(m.id) && ts(m) < firstFresh) : [];
  const hasMore = connected && older.length > 0 ? prevHasMore : freshHasMore;
  return { messages: [...older, ...fresh, ...keptPending], hasMore };
}

// --------------------------------------------------------------------------------------------------- fetch

export type FetchChatResult =
  | { ok: true; chat: OpenedChat }
  | { ok: false; error: string; notFound?: boolean };

let rpcMissing = false;

function mapRpc(id: string, data: RpcOpen, myId: string | null): OpenedChat {
  const members: DbMember[] = (data.members ?? []).map((m) => ({
    channel_id: id,
    user_id: m.user_id,
    profile: { full_name: m.name, initials: m.initials, role: m.role },
  }));
  seedAvatars([
    ...(data.members ?? []).map((m) => ({ id: m.user_id, avatar_url: m.avatar_url })),
    ...(data.messages ?? []).map((m) => ({ id: m.sender_id, avatar_url: m.sender_avatar })),
  ]);
  const messages = mapRpcMessages(data.messages ?? [], id, myId);
  const ch = data.channel;
  const thread = mapChannelToThread(
    { id: ch.id, org_id: '', kind: ch.kind, name: ch.name, purpose: ch.purpose, created_by: null, created_at: ch.created_at },
    members.length ? members : [],
    undefined,
    myId,
    [],
  );
  const n = data.member_count || members.length || 0;
  if (ch.kind === 'group') thread.subtitle = `Group · ${n || '?'} members`;
  else if (ch.kind === 'branch') thread.subtitle = `${n} people`;
  else if (ch.kind === 'department') thread.subtitle = ch.branch_name ? `${ch.branch_name} · ${n} people` : `${n} people`;
  else if (ch.kind === 'restricted') thread.subtitle = ch.restricted_type === 'hr' ? 'HR/Admin only' : 'Leadership only';
  else if (ch.kind === 'general') thread.subtitle = ch.purpose?.trim() || 'Everyone in the company';
  thread.memberCount = n;
  thread.branchId = ch.branch_id ?? null;
  thread.deptId = ch.dept_id ?? null;
  thread.branchName = ch.has_branches === false ? null : ch.branch_name ?? null;
  thread.deptName = ch.dept_name ?? null;
  thread.restrictedType = ch.restricted_type ?? null;
  thread.archived = !!ch.archived;
  thread.myRole = ch.my_role ?? null;
  thread.canManage = !!ch.can_manage;
  thread.canPost = ch.can_post !== false;
  thread.mutedUntil = ch.muted_until ?? null;
  thread.muted = !!ch.muted_until && Date.parse(ch.muted_until) > Date.now();
  thread.notify = ch.notify ?? 'all';
  thread.pinned = !!ch.pinned_chat;
  const meta: OpenedMeta | undefined =
    data.pinned !== undefined || data.pinned_count !== undefined
      ? {
          pinned: mapRpcMessages(data.pinned ?? [], id, myId, false),
          pinnedCount: Number(data.pinned_count) || 0,
          scheduledPending: Number(data.scheduled_pending) || 0,
          lastReadAt: data.last_read_at ?? null,
        }
      : undefined;
  return { thread, messages, hasMore: !!data.has_more, fetchedAt: Date.now(), meta };
}

/** One call: channel + members + newest page (older pages: pass `before`). Falls back to the old multi-query path. */
export async function fetchChat(id: string, opts?: { limit?: number; before?: string }): Promise<FetchChatResult> {
  if (!(await hasLiveSession())) return { ok: false, error: 'Not signed in' };
  const myId = await getAuthUserId();
  if (!rpcMissing) {
    const { data, error } = await supabase.rpc('chat_open', {
      p_channel: id,
      p_limit: opts?.limit ?? PAGE_SIZE,
      p_before: opts?.before ?? null,
    });
    if (!error && data) return { ok: true, chat: mapRpc(id, data as RpcOpen, myId) };
    if (error) {
      if (/chat not found/i.test(error.message)) return { ok: false, error: 'Chat not found', notFound: true };
      if (/not a member/i.test(error.message)) return { ok: false, error: 'You are not a member of this chat.', notFound: true };
      if (error.code === 'PGRST202' || /chat_open|schema cache|could not find the function/i.test(error.message)) {
        rpcMissing = true; // SQL 052 not run yet: slower path below
      } else {
        return { ok: false, error: error.message };
      }
    }
  }
  const thread = await fetchChannelLive(id);
  if (!thread) return { ok: false, error: 'Chat not found', notFound: true };
  const messages = hydrateMedia(thread.messages);
  return { ok: true, chat: { thread: { ...thread, messages: [] }, messages, hasMore: false, fetchedAt: Date.now() } };
}

/** Sign pictures/files that have no usable URL yet and return the chat with URLs filled (one request). */
export async function withSignedMedia(chat: OpenedChat): Promise<OpenedChat> {
  const signed = await signMedia(chat.messages);
  return signed.size ? { ...chat, messages: applySigned(chat.messages, signed) } : chat;
}

// --------------------------------------------------------------------------------------------------- prefetch

const prefetchedAt = new Map<string, number>();
const PREFETCH_EVERY_MS = 45_000;

/** Fill the cache for one chat in the background (no-op while a recent copy exists). */
export function prefetchChat(id: string, opts?: { force?: boolean }): void {
  scoped(id);
  const last = prefetchedAt.get(id) ?? 0;
  if (!opts?.force && Date.now() - last < PREFETCH_EVERY_MS) return;
  prefetchedAt.set(id, Date.now());
  void (async () => {
    try {
      await readChatFromDevice(id); // so the merge below keeps older history
      const r = await fetchChat(id, { limit: 30 });
      if (!r.ok) return;
      const prev = mem.get(id);
      const merged = prev ? mergeLatest(prev.messages, r.chat.messages, r.chat.hasMore, prev.hasMore) : { messages: r.chat.messages, hasMore: r.chat.hasMore };
      let chat: OpenedChat = { ...r.chat, messages: merged.messages, hasMore: merged.hasMore };
      storeChat(id, chat);
      chat = await withSignedMedia(chat);
      storeChat(id, chat);
      const pics = chat.messages
        .filter((m) => m.attachmentKind === 'image' && m.attachmentUri && m.attachmentUri.startsWith('http'))
        .slice(-4)
        .map((m) => m.attachmentUri as string);
      if (pics.length) void ExpoImage.prefetch(pics, 'memory-disk').catch(() => undefined);
    } catch {
      prefetchedAt.delete(id);
    }
  })();
}

/** After sign-in / when the chat list shows: General first, then the most recent chats and any with unread. */
export function prefetchChats(threads: ChatThread[], max = 6): void {
  const live = threads.filter((t) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(t.id));
  const ordered = [
    ...live.filter((t) => t.kind === 'general'),
    ...live.filter((t) => t.kind !== 'general' && t.unread > 0),
    ...live.filter((t) => t.kind !== 'general' && t.unread <= 0),
  ];
  const seen = new Set<string>();
  for (const t of ordered) {
    if (seen.size >= max) break;
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    prefetchChat(t.id);
  }
}
