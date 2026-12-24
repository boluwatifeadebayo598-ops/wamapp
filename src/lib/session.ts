import { supabase, supabaseConfigured } from './supabase';
import { clearAllSwr, setSwrScope } from '../utils/swrCache';
import { resetChatMediaCache } from './chatMedia';
import { releaseVoicePlayer } from './voicePlayer';
import { isMissingAvatarColumn, resetAvatarStore, seedAvatar, setAvatarColumnState } from './avatarStore';

export type Profile = {
  id: string;
  org_id: string | null;
  full_name: string | null;
  email: string | null;
  role: string;
  branch_id: string | null;
  dept_id: string | null;
  initials: string | null;
  job_title: string | null;
  /** false = removed / deactivated by HR or CEO. Treated as active when the column is missing. */
  active?: boolean | null;
  /** onsite | remote | hybrid (null on very old rows / before migration 029). */
  work_mode?: string | null;
  /** Storage path in the "avatars" bucket (SQL 048). null / missing = show initials. */
  avatar_url?: string | null;
};

export function isProfileInactive(p: Pick<Profile, 'active'> | null | undefined): boolean {
  return p?.active === false;
}

/** True when env is set and there is an authenticated Supabase session. */
export async function hasLiveSession(): Promise<boolean> {
  if (!supabaseConfigured) return false;
  // Once we know who is signed in (auth events keep this current, sign-out clears it) there is no need to read the
  // stored session again for every query: that read was repeated 5–10 times per screen.
  if (knownUid) return true;
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id ?? null;
  if (id) {
    knownUid = id;
    setSwrScope(id);
  }
  return Boolean(id);
}

/** Remembered from auth events so the many getAuthUserId() calls per screen don't each hit storage. */
let knownUid: string | null = null;

export async function getAuthUserId(): Promise<string | null> {
  if (!supabaseConfigured) return null;
  if (knownUid) return knownUid;
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id ?? null;
  if (id) {
    knownUid = id;
    setSwrScope(id);
  }
  return id;
}

const PROFILE_TTL_MS = 20_000;
let profileCache: { uid: string; at: number; profile: Profile } | null = null;
let profileInflight: { uid: string; promise: Promise<Profile | null> } | null = null;

/** Drop the cached profile (sign-out, onboarding, invite accept, role change). */
export function invalidateMyProfile(): void {
  profileCache = null;
  profileInflight = null;
}

if (supabaseConfigured) {
  // A different person signing in must never see the previous person's cached profile.
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
      invalidateMyProfile();
    }
    const uid = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT') {
      knownUid = null;
      resetAvatarStore();
      setSwrScope(null);
      void clearAllSwr();
      resetChatMediaCache();
      releaseVoicePlayer();
    } else if (uid) {
      if (knownUid && knownUid !== uid) {
        invalidateMyProfile();
        resetAvatarStore();
      }
      knownUid = uid;
      setSwrScope(uid);
    }
  });
}


const PROFILE_BASE = 'id, org_id, full_name, email, role, branch_id, dept_id, initials, job_title';
const PROFILE_FULL = `${PROFILE_BASE}, active, work_mode`;

/** Newest columns first (avatar_url from SQL 048), then older databases: work_mode / active, then the base columns. */
async function selectMyProfile(uid: string) {
  let res = await supabase.from('profiles').select(`${PROFILE_FULL}, avatar_url`).eq('id', uid).maybeSingle();
  if (!res.error) {
    setAvatarColumnState(true);
    if (res.data) seedAvatar(uid, (res.data as { avatar_url?: string | null }).avatar_url ?? null);
    return res;
  }
  if (isMissingAvatarColumn(res.error)) setAvatarColumnState(false);
  res = await supabase.from('profiles').select(PROFILE_FULL).eq('id', uid).maybeSingle();
  if (res.error) {
    // work_mode / active columns missing on very old databases: retry with the base columns.
    res = await supabase.from('profiles').select(PROFILE_BASE).eq('id', uid).maybeSingle();
  }
  return res;
}

type ProfileFetch = { state: 'ok'; profile: Profile } | { state: 'missing' } | { state: 'error' };

/** Uncached profile read that tells "no profile row" apart from "could not reach the server". */
async function fetchMyProfileStrict(uid: string): Promise<ProfileFetch> {
  const res = await selectMyProfile(uid);
  if (res.error) return { state: 'error' };
  if (!res.data) return { state: 'missing' };
  return { state: 'ok', profile: res.data as unknown as Profile };
}

/**
 * Fresh profile lookup for sign-in routing. `missing` = signed in but no profile row (repairable);
 * `error` = network / server problem (never treat as "needs onboarding").
 */
export async function getMyProfileStrict(): Promise<ProfileFetch> {
  const uid = await getAuthUserId();
  if (!uid) return { state: 'missing' };
  const r = await fetchMyProfileStrict(uid);
  if (r.state === 'ok') profileCache = { uid, at: Date.now(), profile: r.profile };
  return r;
}

async function fetchMyProfile(uid: string): Promise<Profile | null> {
  const res = await selectMyProfile(uid);
  if (res.error || !res.data) return null;
  return res.data as unknown as Profile;
}

/**
 * The signed-in person's profile. Cached for 20 s and de-duplicated while a request is in flight:
 * screens call this many times per navigation, and every call used to be a network round trip.
 * Pass { fresh: true } right after you changed the profile.
 */
export async function getMyProfile(opts?: { fresh?: boolean }): Promise<Profile | null> {
  const uid = await getAuthUserId();
  if (!uid) return null;
  if (!opts?.fresh) {
    if (profileCache && profileCache.uid === uid && Date.now() - profileCache.at < PROFILE_TTL_MS) {
      return profileCache.profile;
    }
    if (profileInflight && profileInflight.uid === uid) return profileInflight.promise;
  }
  const promise = fetchMyProfile(uid).then((profile) => {
    if (profile) profileCache = { uid, at: Date.now(), profile };
    if (profileInflight?.promise === promise) profileInflight = null;
    return profile;
  });
  profileInflight = { uid, promise };
  return promise;
}
