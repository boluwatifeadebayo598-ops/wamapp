import { purgeMyAvatarFiles } from './avatar';
import { getAuthUserId } from './session';
import { supabase } from './supabase';
import { signOut } from '../utils/storage';

export type DeleteAccountResult = { ok: boolean; code?: string; error?: string; orgDeleted?: boolean };

/** Best effort: remove the person's chat-media uploads (path = <uid>/<channelId>/<file>) via the Storage API. */
async function removeMyChatMedia(uid: string): Promise<void> {
  try {
    const bucket = supabase.storage.from('chat-media');
    const { data: top } = await bucket.list(uid, { limit: 100 });
    for (const entry of top ?? []) {
      if (entry.id) {
        await bucket.remove([`${uid}/${entry.name}`]); // file directly under <uid>/
        continue;
      }
      const { data: files } = await bucket.list(`${uid}/${entry.name}`, { limit: 1000 });
      const paths = (files ?? []).filter((f) => f.id).map((f) => `${uid}/${entry.name}/${f.name}`);
      if (paths.length) await bucket.remove(paths);
    }
  } catch {
    // non-fatal: the account is still deleted; leftover files are unreachable once the profile is inactive
  }
}

/**
 * Permanently delete the signed-in person's account (Apple 5.1.1(v) / Google Play requirement).
 * Server side: supabase/migrations/039_delete_my_account.sql. On success the local session is cleared.
 */
export async function deleteMyAccount(): Promise<DeleteAccountResult> {
  const uid = await getAuthUserId();
  if (!uid) return { ok: false, error: 'You are not signed in.' };

  await removeMyChatMedia(uid);
  await purgeMyAvatarFiles();

  const { data, error } = await supabase.rpc('delete_my_account');
  if (error) {
    const missing = /could not find the function/i.test(error.message);
    return {
      ok: false,
      error: missing
        ? 'Account deletion is not switched on for this server yet. Please contact support at support@wamapp.org and we will delete it for you.'
        : error.message,
    };
  }
  const res = (data ?? {}) as { ok?: boolean; code?: string; message?: string; org_deleted?: boolean };
  if (!res.ok) {
    return { ok: false, code: res.code, error: res.message ?? 'Could not delete the account.' };
  }
  await signOut();
  return { ok: true, orgDeleted: Boolean(res.org_deleted) };
}
