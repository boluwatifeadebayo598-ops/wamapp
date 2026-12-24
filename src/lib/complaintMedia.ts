import { pickMedia, type PickedMedia } from '../utils/mediaPicker';
import { CHAT_BUCKET, uploadChatFile } from './chatMedia';
import { getAuthUserId } from './session';
import { supabase, supabaseConfigured } from './supabase';

/** One stored complaint attachment (complaints.attachments, 077_complaint_attachments.sql). */
export type ComplaintAttachment = {
  path: string;
  kind: 'image' | 'video';
  name?: string;
  mime?: string;
  size?: number;
  w?: number;
  h?: number;
  durationMs?: number;
};

export const MAX_COMPLAINT_ATTACHMENTS = 10;

/** Library: photos (multiple) or one video. Camera: photo or video. Only images/videos come back. */
export async function pickComplaintMedia(
  kind: 'image' | 'video',
  source: 'library' | 'camera',
): Promise<{ items: PickedMedia[]; error?: string }> {
  const res = await pickMedia(kind, source);
  return { items: res.items.filter((x) => x.kind === 'image' || x.kind === 'video'), error: res.error };
}

/** Which record the attachments belong to: decides the storage folder and the table column read back. */
export type AttachmentOwner = 'complaint' | 'request';
const TABLE: Record<AttachmentOwner, 'complaints' | 'requests'> = { complaint: 'complaints', request: 'requests' };
const SQL_FILE: Record<AttachmentOwner, string> = {
  complaint: '077_complaint_attachments.sql',
  request: '078_request_attachments.sql',
};

/** Upload picked files to the private chat-media bucket under "<uid>/complaint-<stamp>/". */
export function uploadComplaintMedia(
  items: PickedMedia[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ attachments: ComplaintAttachment[] } | { error: string }> {
  return uploadAttachmentMedia('complaint', items, onProgress);
}

/** Upload picked files under "<uid>/<owner>-<stamp>/" (complaint-… or request-…). */
export async function uploadAttachmentMedia(
  owner: AttachmentOwner,
  items: PickedMedia[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ attachments: ComplaintAttachment[] } | { error: string }> {
  const uid = await getAuthUserId();
  if (!uid) return { error: 'Your session expired. Sign in again, then send.' };
  const folder = `${owner}-${Date.now()}`;
  const out: ComplaintAttachment[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const kind = it.kind === 'video' ? 'video' : 'image';
    const mime = it.mimeType || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
    const res = await uploadChatFile({ channelId: folder, uid, kind, uri: it.uri, name: it.label, mime, size: it.size });
    if ('error' in res) return { error: res.error };
    out.push({
      path: res.path,
      kind,
      name: it.label,
      mime,
      size: it.size,
      w: it.width,
      h: it.height,
      durationMs: it.durationMs,
    });
    onProgress?.(i + 1, items.length);
  }
  return { attachments: out };
}

const signed = new Map<string, { url: string; exp: number }>();

export async function signComplaintPaths(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const need: string[] = [];
  for (const p of paths) {
    const hit = signed.get(p);
    if (hit && hit.exp > Date.now() + 60_000) out.set(p, hit.url);
    else need.push(p);
  }
  if (need.length) {
    const { data } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(need, 3600);
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) {
        signed.set(row.path, { url: row.signedUrl, exp: Date.now() + 3600_000 });
        out.set(row.path, row.signedUrl);
      }
    }
  }
  return out;
}

const cache = new Map<string, ComplaintAttachment[]>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function peekAttachments(owner: AttachmentOwner, id: string): ComplaintAttachment[] | undefined {
  return cache.get(`${owner}:${id}`);
}

export function peekComplaintAttachments(id: string): ComplaintAttachment[] | undefined {
  return peekAttachments('complaint', id);
}

/** Reads <table>.attachments for one record. Empty when the column is missing (SQL not run), no access, or demo ids. */
export async function loadAttachments(owner: AttachmentOwner, id: string): Promise<ComplaintAttachment[]> {
  const key = `${owner}:${id}`;
  if (!supabaseConfigured || !id || !UUID.test(id)) return [];
  const { data, error } = await supabase.from(TABLE[owner]).select('attachments').eq('id', id).maybeSingle();
  if (error || !data) return cache.get(key) ?? [];
  const raw = (data as { attachments?: unknown }).attachments;
  const list = Array.isArray(raw)
    ? (raw as ComplaintAttachment[]).filter((a) => a && typeof a.path === 'string' && (a.kind === 'image' || a.kind === 'video'))
    : [];
  cache.set(key, list);
  return list;
}

export function loadComplaintAttachments(id: string): Promise<ComplaintAttachment[]> {
  return loadAttachments('complaint', id);
}

export function friendlyAttachmentError(message: string, owner: AttachmentOwner = 'complaint'): string {
  if (/attachments/i.test(message) && /column|schema cache/i.test(message)) {
    return `Photos and videos on ${TABLE[owner]} need the latest database update (supabase/migrations/${SQL_FILE[owner]}). Ask an admin to run it, or send without attachments.`;
  }
  return message;
}
