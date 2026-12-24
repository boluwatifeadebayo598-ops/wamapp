import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { AVATAR_BUCKET, avatarColumnReady, isMissingAvatarColumn, seedAvatar } from './avatarStore';
import { getAuthUserId, getMyProfile, invalidateMyProfile } from './session';
import { supabase } from './supabase';
import { markSwrDirty } from '../utils/swrCache';

export { avatarSrc } from './avatarStore';

export type AvatarResult =
  | { ok: true; path: string | null }
  | { ok: false; cancelled?: boolean; error?: string };

const SIZE = 512;
const NOT_READY =
  'Profile pictures are not switched on for this server yet. Ask your admin to run SQL 048 (supabase/migrations/048_profile_avatars.sql).';

/**
 * Pick a square picture. Library uses the system photo picker (no storage permission on Android / PHPicker on iOS);
 * only "Take photo" asks for the camera permission.
 */
async function pickSquare(source: 'camera' | 'library'): Promise<ImagePicker.ImagePickerAsset | AvatarResult> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        return {
          ok: false,
          error: 'Camera access is off. Allow the camera for Wamapp in your phone settings, or choose from your library instead.',
        };
      }
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
      exif: false,
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return { ok: false, cancelled: true };
    return result.assets[0];
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not open the picker.' };
  }
}

/** Centre-crop to a square (the editor should already give 1:1, some devices ignore it) and shrink to 512 px JPEG. */
async function toAvatarJpeg(asset: ImagePicker.ImagePickerAsset): Promise<{ uri: string }> {
  const w = asset.width || 0;
  const h = asset.height || 0;
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (w > 0 && h > 0 && w !== h) {
    const side = Math.min(w, h);
    ctx.crop({ originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side });
  }
  if (Math.min(w || SIZE, h || SIZE) > SIZE || (w === 0 && h === 0)) ctx.resize({ width: SIZE, height: SIZE });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { uri: out.uri };
}

function friendlyUploadError(msg: string): string {
  if (/bucket not found|not found/i.test(msg)) return NOT_READY;
  if (/exceed|too large|maximum allowed size|payload/i.test(msg)) return 'That picture is too large (limit 2 MB). Try another one.';
  if (/mime|not allowed|not supported/i.test(msg)) return 'Use a JPEG, PNG or WebP picture.';
  if (/row-level security|policy|permission|unauthori[sz]ed/i.test(msg)) return 'You are not allowed to change this picture.';
  if (/network|failed to fetch/i.test(msg)) return 'No connection. Check your internet and try again.';
  return msg || 'Could not upload your picture.';
}

/** Delete every file in my folder except `keep` (the previous picture and any orphans). Best effort. */
async function cleanupOld(uid: string, keep: string | null): Promise<void> {
  try {
    const { data } = await supabase.storage.from(AVATAR_BUCKET).list(uid, { limit: 100 });
    const stale = (data ?? [])
      .map((f) => `${uid}/${f.name}`)
      .filter((p) => p !== keep && f_isFile(p));
    if (stale.length > 0) await supabase.storage.from(AVATAR_BUCKET).remove(stale);
  } catch {
    // ignore: an orphan file is harmless (own folder, 2 MB max)
  }
}
function f_isFile(p: string): boolean {
  return /\.[A-Za-z0-9]+$/.test(p);
}

async function afterChange(uid: string, path: string | null) {
  invalidateMyProfile();
  seedAvatar(uid, path);
  markSwrDirty(); // cached lists refresh on next focus so every screen picks the change up
  void getMyProfile({ fresh: true });
}

/** Pick (camera or library), crop square, compress to ~512 px, upload and save as my profile picture. */
export async function changeMyAvatar(source: 'camera' | 'library'): Promise<AvatarResult> {
  const uid = await getAuthUserId();
  if (!uid) return { ok: false, error: 'Sign in with your work account to add a picture.' };
  if (!(await avatarColumnReady())) return { ok: false, error: NOT_READY };

  const picked = await pickSquare(source);
  if ('ok' in picked) return picked;

  let jpeg: { uri: string };
  try {
    jpeg = await toAvatarJpeg(picked);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not process that picture.' };
  }

  const path = `${uid}/${Date.now()}.jpg`;
  try {
    const res = await fetch(jpeg.uri);
    if (!res.ok) return { ok: false, error: `Could not read the picture (${res.status}).` };
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > 2 * 1024 * 1024) return { ok: false, error: 'That picture is too large (limit 2 MB). Try another one.' };
    const up = await supabase.storage.from(AVATAR_BUCKET).upload(path, buffer, {
      contentType: 'image/jpeg',
      upsert: false,
      cacheControl: '31536000',
    });
    if (up.error) return { ok: false, error: friendlyUploadError(up.error.message) };
  } catch (err) {
    return { ok: false, error: friendlyUploadError(err instanceof Error ? err.message : '') };
  }

  const { error } = await supabase.from('profiles').update({ avatar_url: path }).eq('id', uid);
  if (error) {
    void supabase.storage.from(AVATAR_BUCKET).remove([path]);
    return { ok: false, error: isMissingAvatarColumn(error) ? NOT_READY : friendlyUploadError(error.message) };
  }
  await afterChange(uid, path);
  void cleanupOld(uid, path);
  return { ok: true, path };
}

/** Remove my picture (initials show again) and delete the stored file(s). */
export async function removeMyAvatar(): Promise<AvatarResult> {
  const uid = await getAuthUserId();
  if (!uid) return { ok: false, error: 'Sign in with your work account first.' };
  if (!(await avatarColumnReady())) return { ok: false, error: NOT_READY };
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', uid);
  if (error) return { ok: false, error: isMissingAvatarColumn(error) ? NOT_READY : friendlyUploadError(error.message) };
  await afterChange(uid, null);
  void cleanupOld(uid, null);
  return { ok: true, path: null };
}

/** Best effort: delete my stored pictures (used right before account deletion). */
export async function purgeMyAvatarFiles(): Promise<void> {
  const uid = await getAuthUserId();
  if (!uid) return;
  try {
    if (await avatarColumnReady()) await supabase.from('profiles').update({ avatar_url: null }).eq('id', uid);
  } catch {
    // ignore
  }
  await cleanupOld(uid, null);
}
