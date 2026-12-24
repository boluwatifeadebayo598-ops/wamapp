import { pickMedia, type PickedMedia } from '../utils/mediaPicker';
import { uploadChatFile } from './chatMedia';
import { getAuthUserId } from './session';
import { supabase } from './supabase';
import { CHAT_BUCKET } from './chatMedia';

export type PickedPhoto = { uri: string; label: string; mimeType?: string; size?: number };

/** Opens the photo library (the iOS system picker: no permission prompt needed). One photo, JPEG, longest side 1600 px. */
export async function pickTicketPhoto(): Promise<{ photo?: PickedPhoto; error?: string }> {
  const res = await pickMedia('image', 'library');
  if (res.error) return { error: res.error };
  const it: PickedMedia | undefined = res.items[0];
  if (!it) return {};
  return { photo: { uri: it.uri, label: it.label, mimeType: it.mimeType, size: it.size } };
}

/** Takes a photo with the camera (asks for camera permission first). */
export async function takeTicketPhoto(): Promise<{ photo?: PickedPhoto; error?: string }> {
  const res = await pickMedia('image', 'camera');
  if (res.error) return { error: res.error };
  const it = res.items.find((x) => x.kind === 'image');
  if (!it) return {};
  return { photo: { uri: it.uri, label: it.label, mimeType: it.mimeType, size: it.size } };
}

/** Uploads to the private chat-media bucket; returns the storage path to put in the note. */
export async function uploadTicketPhoto(ticketId: string, photo: PickedPhoto): Promise<{ path: string } | { error: string }> {
  const uid = await getAuthUserId();
  if (!uid) return { error: 'Your session expired. Sign in again, then submit.' };
  return uploadChatFile({
    channelId: `ticket-${ticketId}`,
    uid,
    kind: 'image',
    uri: photo.uri,
    name: photo.label,
    mime: photo.mimeType || 'image/jpeg',
    size: photo.size,
  });
}

const signed = new Map<string, { url: string; exp: number }>();
/** A short-lived URL for a stored photo (cached for the session). */
export async function signTicketPhoto(path: string): Promise<string | null> {
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now() + 60_000) return hit.url;
  const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  signed.set(path, { url: data.signedUrl, exp: Date.now() + 3600_000 });
  return data.signedUrl;
}
