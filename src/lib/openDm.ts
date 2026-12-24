/**
 * Opening a direct chat must feel instant.
 *
 * Old flow: the profile / ticket screen AWAITED getOrCreateDm (profile, auth, membership list, channel list, member
 * list, then the RPC: 5–6 round trips, 3–5 s) and only then navigated.
 *
 * New flow:
 *  1. navigate at once: to the known chat id when we have it (this session, or the cached chat list), else to a
 *     "shell" id `u~<userId>`; the chat screen paints its header (name from the route) and a spinner immediately;
 *  2. resolve the channel with ONE call (`create_or_get_dm` already returns the existing DM or makes it);
 *  3. the screen swaps the shell for the real chat.
 */
import { useCallback } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { supabase, supabaseConfigured } from './supabase';
import { getSwrScope, swrPeek } from '../utils/swrCache';
import { hasLiveSession } from './session';
import { TAB_KEYS, TEAM_ROLES, teamDirKey } from './tabKeys';
import type { OrgPerson } from './people';
import { tabOfPath } from './tabNav';

export const DM_SHELL_PREFIX = 'u~';
export const isDmShellId = (id: string): boolean => id.startsWith(DM_SHELL_PREFIX);
export const dmShellUserId = (id: string): string => id.slice(DM_SHELL_PREFIX.length);
/** `u~hr`: "the HR person" (found from the cached people lists, else one lookup). */
export const HR_SHELL_USER = 'hr';

const MAX = Number.MAX_SAFE_INTEGER;
const dmIds = new Map<string, string>();
const k = (userId: string) => `${getSwrScope()}:${userId}`;

export function rememberDm(userId: string, channelId: string): void {
  if (userId && channelId) dmIds.set(k(userId), channelId);
}

/** The DM channel with this person when we already know it (this session, or the cached chat list). */
export function peekDmId(userId: string): string | null {
  const mine = dmIds.get(k(userId));
  if (mine) return mine;
  const threads = swrPeek<{ threads?: { id: string; kind: string; peerId?: string; memberIds?: string[] }[] }>(TAB_KEYS.chats, MAX)?.value?.threads;
  const hit = threads?.find((t) => t.kind === 'dm' && (t.peerId === userId || (t.memberIds ?? []).includes(userId)));
  return hit?.id ?? null;
}

export type DmResolve = { ok: boolean; usedLive: boolean; id?: string; error?: string };

const HARD_NO = /active member|no longer active|Invalid DM target/i;

/** Find or create the DM with one call. Falls back to the long path only if the RPC is unavailable. */
export async function resolveDmChannel(userId: string): Promise<DmResolve> {
  const known = peekDmId(userId);
  if (known) return { ok: true, usedLive: true, id: known };
  if (supabaseConfigured && (await hasLiveSession())) {
    const { data, error } = await supabase.rpc('create_or_get_dm', { p_other_user_id: userId });
    if (!error && data) {
      rememberDm(userId, data as string);
      return { ok: true, usedLive: true, id: data as string };
    }
    if (error && HARD_NO.test(error.message)) return { ok: false, usedLive: true, error: error.message };
  }
  const { getOrCreateDm } = await import('./chat');
  const r = await getOrCreateDm(userId);
  if (r.ok && r.id) {
    rememberDm(userId, r.id);
    return { ok: true, usedLive: r.usedLive, id: r.id };
  }
  return { ok: false, usedLive: r.usedLive, error: r.error ?? 'Could not open this chat.' };
}

const isHr = (p: OrgPerson) => p.role === 'hr' || /hr/i.test(p.jobTitle);
let hrCache: { scope: string; id: string } | null = null;

/** The HR person to message: from any cached people list first (no network), else one lookup. */
export async function resolveHrUserId(): Promise<string | null> {
  const scope = getSwrScope();
  if (hrCache && hrCache.scope === scope) return hrCache.id;
  const keys = [TAB_KEYS.peopleHr, ...TEAM_ROLES.map((r) => teamDirKey(r))];
  for (const key of keys) {
    const list = swrPeek<{ people?: OrgPerson[] }>(key, MAX)?.value?.people;
    const hit = list?.find(isHr);
    if (hit) {
      hrCache = { scope, id: hit.id };
      return hit.id;
    }
  }
  try {
    const { listOrgPeople } = await import('./people');
    const { people } = await listOrgPeople();
    const hit = people.find(isHr);
    if (hit) hrCache = { scope, id: hit.id };
    return hit?.id ?? null;
  } catch {
    return null;
  }
}

export type OpenDmOptions = {
  name?: string;
  /** Extra route params (e.g. adviseTicket). */
  params?: Record<string, string>;
};

/**
 * Returns `open(userId, opts)`: navigates immediately (never awaits the network) and remembers which tab the user
 * came from, so Back returns to that exact screen (profile → department → Team) instead of Home or the Chats list.
 */
export function useOpenDm(chatsBase: string) {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (userId: string, opts?: OpenDmOptions) => {
      const fromTab = tabOfPath(pathname, chatsBase);
      const id = userId === HR_SHELL_USER ? `${DM_SHELL_PREFIX}${HR_SHELL_USER}` : (peekDmId(userId) ?? `${DM_SHELL_PREFIX}${userId}`);
      const params: Record<string, string> = { ...(opts?.params ?? {}) };
      if (fromTab) params.fromTab = fromTab;
      if (opts?.name) params.name = opts.name;
      router.push({ pathname: `${chatsBase}/${id}` as never, params } as never);
    },
    [router, pathname, chatsBase],
  );
}
