import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { CHAT_BUCKET } from './chatMedia';
import { markSwrDirty } from '../utils/swrCache';

/**
 * Pictures for group chats (General, groups, branch and department chats): chat id -> a signed picture address.
 * Kept in memory so lists and headers paint at once; refreshed in the background. A server without SQL 091 simply has none.
 */
let urls: Record<string, string> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useGroupAvatars(): Record<string, string> {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => urls,
    () => urls,
  );
}
export const groupAvatarUrl = (channelId: string): string | undefined => urls[channelId];

/** Ask which of my chats have a picture, and sign them all in one request. Never throws. */
export async function refreshGroupAvatars(): Promise<void> {
  try {
    const { data, error } = await supabase.from('chat_channels').select('id, avatar_path').not('avatar_path', 'is', null);
    if (error) return; // column not there yet (SQL 091 not run)
    const rows = ((data ?? []) as { id: string; avatar_path: string | null }[]).filter((r) => !!r.avatar_path);
    if (rows.length === 0) {
      if (Object.keys(urls).length) {
        urls = {};
        emit();
      }
      return;
    }
    const { data: signed } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(rows.map((r) => r.avatar_path as string), 60 * 60 * 24 * 6);
    const byPath = new Map<string, string>();
    for (const s of signed ?? []) if (s.path && s.signedUrl) byPath.set(s.path, s.signedUrl);
    const next: Record<string, string> = {};
    for (const r of rows) {
      const u = byPath.get(r.avatar_path as string);
      if (u) next[r.id] = u;
    }
    urls = next;
    emit();
  } catch {
    /* offline: keep what we have */
  }
}

export type GroupAvatarResult = { ok: true } | { ok: false; cancelled?: boolean; error?: string };

function friendly(msg: string): string {
  if (/only the person who made/i.test(msg)) {
    return 'Only the person who made this group, HR / Admin or the CEO can change its picture.';
  }
  if (/row-level security|policy|permission|not allowed/i.test(msg)) {
    return 'The picture could not be saved. Update the app and try again; if it keeps happening, tell support.';
  }
  if (/function .*does not exist|schema cache/i.test(msg)) return 'Group pictures are not switched on for this server yet. Ask your admin to run SQL 091.';
  if (/network|failed to fetch/i.test(msg)) return 'No connection. Check your internet and try again.';
  return msg || 'Could not change the picture.';
}

/** Pick a picture, make it a 512 px square, upload it into the chat's own folder and save it as the group picture. */
export async function changeGroupAvatar(channelId: string): Promise<GroupAvatarResult> {
  let asset: ImagePicker.ImagePickerAsset;
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9, exif: false });
    if (result.canceled || !result.assets?.[0]) return { ok: false, cancelled: true };
    asset = result.assets[0];
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not open your photos.' };
  }
  let uri: string;
  try {
    const w = asset.width || 0;
    const h = asset.height || 0;
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (w > 0 && h > 0 && w !== h) {
      const side = Math.min(w, h);
      ctx.crop({ originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side });
    }
    ctx.resize({ width: 512, height: 512 });
    const ref = await ctx.renderAsync();
    uri = (await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not process that picture.' };
  }
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, error: 'Sign in again to change the picture.' };
  // the chat-media rule only lets people upload into their own folder; the file name says which chat it is for
  const path = `${uid}/grp-${channelId}-${Date.now()}.jpg`;
  try {
    const buffer = await (await fetch(uri)).arrayBuffer();
    const up = await supabase.storage.from(CHAT_BUCKET).upload(path, buffer, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
    if (up.error) return { ok: false, error: friendly(up.error.message) };
  } catch (e) {
    return { ok: false, error: friendly(e instanceof Error ? e.message : '') };
  }
  const { error } = await supabase.rpc('chat_set_group_avatar', { p_channel: channelId, p_path: path });
  if (error) {
    void supabase.storage.from(CHAT_BUCKET).remove([path]);
    return { ok: false, error: friendly(error.message) };
  }
  markSwrDirty();
  await refreshGroupAvatars();
  return { ok: true };
}

export async function removeGroupAvatar(channelId: string): Promise<GroupAvatarResult> {
  const { error } = await supabase.rpc('chat_set_group_avatar', { p_channel: channelId, p_path: null });
  if (error) return { ok: false, error: friendly(error.message) };
  markSwrDirty();
  await refreshGroupAvatars();
  return { ok: true };
}
