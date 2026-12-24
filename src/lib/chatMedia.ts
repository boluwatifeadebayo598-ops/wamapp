import type { ChatMessage } from '../data/mock';
import { guessMime, type MediaKind } from '../utils/mediaPicker';
import { supabase, supabasePublicKey, supabaseUrl } from './supabase';

/**
 * Chat attachments: storage paths, signed-URL cache (ONE batched call, never one per picture) and the upload itself
 * with real progress.
 *
 * media_url used to store a 7-day signed URL (which dies after a week and had to be re-signed per picture on every
 * open). New uploads store the permanent storage PATH; old rows keep working because both forms are understood here.
 */

export const CHAT_BUCKET = 'chat-media';
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // matches the bucket limit (supabase/migrations/052)
const SIGN_TTL_S = 60 * 60 * 24 * 7;
const REUSE_MARGIN_MS = 6 * 60 * 60 * 1000; // re-sign when less than 6 h are left

type Signed = { url: string; exp: number };
const signedByPath = new Map<string, Signed>();

export function resetChatMediaCache(): void {
  signedByPath.clear();
}

/** Object path inside the bucket from a stored path or an old public / signed URL. null = some other site's URL. */
export function chatMediaObjectPath(urlOrPath: string | null | undefined): string | null {
  const s = (urlOrPath ?? '').trim();
  if (!s) return null;
  if (!s.includes('://') && !s.startsWith('/')) return s;
  const markers = [
    '/storage/v1/object/public/chat-media/',
    '/storage/v1/object/sign/chat-media/',
    '/storage/v1/object/authenticated/chat-media/',
    '/object/public/chat-media/',
    '/object/sign/chat-media/',
  ];
  for (const m of markers) {
    const i = s.indexOf(m);
    if (i >= 0) {
      const rest = s.slice(i + m.length).split('?')[0];
      try {
        return decodeURIComponent(rest);
      } catch {
        return rest;
      }
    }
  }
  return null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64urlToString(input: string): string {
  const s = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  let bits = 0;
  let acc = 0;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const v = B64.indexOf(s[i]);
    if (v < 0) return '';
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((acc >> bits) & 0xff);
    }
  }
  return out;
}

/** Expiry (ms epoch) of a Supabase signed URL, read from its JWT `token` query parameter. null = not a signed URL. */
export function signedUrlExpiry(url: string): number | null {
  const m = /[?&]token=([^&]+)/.exec(url);
  if (!m) return null;
  const parts = m[1].split('.');
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(b64urlToString(parts[1])) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function usable(sig: Signed | undefined): sig is Signed {
  return !!sig && sig.exp - Date.now() > REUSE_MARGIN_MS;
}

/**
 * Synchronous pass: fill attachmentUri when we already hold a URL that still works (memory cache, or the signed URL
 * stored on the row / in the on-device message cache). Anything else keeps attachmentUri undefined until signMedia().
 */
export function hydrateMedia(msgs: ChatMessage[]): ChatMessage[] {
  return msgs.map((m) => {
    const raw = m.attachmentUri;
    if (m.sendState || (!raw && !m.attachmentPath)) return m;
    const path = m.attachmentPath ?? chatMediaObjectPath(raw);
    if (!path) return m; // foreign URL or a local file:// of our own pending message
    const hit = signedByPath.get(path);
    if (usable(hit)) return { ...m, attachmentPath: path, attachmentUri: hit.url, attachmentExp: hit.exp };
    if (raw && raw.includes('://')) {
      const exp = m.attachmentExp ?? signedUrlExpiry(raw);
      if (exp && exp - Date.now() > REUSE_MARGIN_MS) {
        signedByPath.set(path, { url: raw, exp });
        return { ...m, attachmentPath: path, attachmentExp: exp };
      }
    }
    return { ...m, attachmentPath: path, attachmentUri: undefined, attachmentExp: undefined };
  });
}

/** Sign every message path that has no usable URL, in ONE request. Returns id -> {uri, exp} for the ones resolved. */
export async function signMedia(msgs: ChatMessage[]): Promise<Map<string, { uri: string; exp: number }>> {
  const out = new Map<string, { uri: string; exp: number }>();
  const need = new Set<string>();
  for (const m of msgs) {
    if (m.sendState || !m.attachmentPath) continue;
    const hit = signedByPath.get(m.attachmentPath);
    if (usable(hit)) out.set(m.id, { uri: hit.url, exp: hit.exp });
    else need.add(m.attachmentPath);
  }
  if (need.size > 0) {
    const paths = [...need];
    try {
      const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(paths, SIGN_TTL_S);
      if (!error && data) {
        const exp = Date.now() + SIGN_TTL_S * 1000;
        data.forEach((row, i) => {
          const p = row.path ?? paths[i];
          if (row.signedUrl && p) signedByPath.set(p, { url: row.signedUrl, exp });
        });
      }
    } catch {
      /* offline: bubbles keep their placeholder, the next open tries again */
    }
    for (const m of msgs) {
      if (!m.attachmentPath || out.has(m.id)) continue;
      const hit = signedByPath.get(m.attachmentPath);
      if (usable(hit)) out.set(m.id, { uri: hit.url, exp: hit.exp });
    }
  }
  return out;
}

export function applySigned(msgs: ChatMessage[], signed: Map<string, { uri: string; exp: number }>): ChatMessage[] {
  if (signed.size === 0) return msgs;
  let changed = false;
  const next = msgs.map((m) => {
    const s = signed.get(m.id);
    if (!s || m.attachmentUri === s.uri) return m;
    changed = true;
    return { ...m, attachmentUri: s.uri, attachmentExp: s.exp };
  });
  return changed ? next : msgs;
}

export function rememberSigned(path: string, url: string): void {
  signedByPath.set(path, { url, exp: Date.now() + SIGN_TTL_S * 1000 });
}

// ---------------------------------------------------------------------------------------------------------------------
// Types / names / errors
// ---------------------------------------------------------------------------------------------------------------------

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-100);
  return cleaned || `file-${Date.now()}`;
}

/** Real mime type for a file: fix "image/jpg", fill gaps from the extension. */
export function normalizeMime(kind: MediaKind, name: string, explicit?: string | null): string {
  let m = (explicit ?? '').trim().toLowerCase();
  if (m === 'image/jpg' || m === 'image/pjpeg') m = 'image/jpeg';
  if (!m || m === '*/*' || m === 'application/octet-stream') {
    const lower = name.toLowerCase();
    if (/\.(heic)$/.test(lower)) return 'image/heic';
    if (/\.(heif)$/.test(lower)) return 'image/heif';
    if (/\.(3gp)$/.test(lower)) return 'video/3gpp';
    if (/\.(webm)$/.test(lower)) return kind === 'audio' ? 'audio/webm' : 'video/webm';
    if (/\.(m4v)$/.test(lower)) return 'video/x-m4v';
    if (/\.(xlsx)$/.test(lower)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (/\.(xls)$/.test(lower)) return 'application/vnd.ms-excel';
    if (/\.(csv)$/.test(lower)) return 'text/csv';
    if (/\.(txt)$/.test(lower)) return 'text/plain';
    if (/\.(zip)$/.test(lower)) return 'application/zip';
    if (/\.(rtf)$/.test(lower)) return 'application/rtf';
    return guessMime(kind, name);
  }
  return m;
}

export function formatBytes(n: number | null | undefined): string {
  if (!n || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** Short label under a document name: "PDF", "DOCX", ... */
export function docTypeLabel(name: string | undefined, mime: string | undefined): string {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name ?? '')?.[1]?.toUpperCase();
  if (ext) return ext;
  if (mime === 'application/pdf') return 'PDF';
  return 'FILE';
}

export type UploadErrorInfo = { message: string; /** retrying through the other path will not help */ final: boolean };

export function describeUploadError(status: number, raw: string, kind: MediaKind, mime: string, size?: number): UploadErrorInfo {
  const msg = (raw || '').toLowerCase();
  if (status === 413 || /exceed|too large|maximum allowed size|payload too large/.test(msg)) {
    return { final: true, message: `That file is too large to send${size ? ` (${formatBytes(size)})` : ''}. The limit is 50 MB. Try a shorter video or a smaller file.` };
  }
  if (status === 415 || /mime type|invalid_mime|not supported|not allowed/.test(msg)) {
    return {
      final: true,
      message: `This file type (${mime}) is not accepted by the server yet. Ask your admin to run supabase/migrations/052_chat_speed_media_shifts_manage.sql in the Supabase SQL Editor, then try again.`,
    };
  }
  if (/bucket not found/.test(msg) || (status === 404 && /bucket/.test(msg))) {
    return { final: true, message: 'Chat file storage is not set up (bucket "chat-media" missing). Ask your admin to run supabase/migrations/019b_chat_media_bucket_only.sql.' };
  }
  if (status === 401 || /jwt|token|expired/.test(msg)) {
    return { final: true, message: 'Your session expired. Sign in again, then send the file.' };
  }
  if (status === 403 || /row-level security|policy|unauthorized/.test(msg)) {
    return { final: true, message: 'The server did not allow this upload (permissions). Sign out and in again; if it persists ask your admin to run SQL 020 and 035.' };
  }
  if (status === 409 || /duplicate|already exists/.test(msg)) {
    return { final: false, message: 'That file was already uploaded. Try again.' };
  }
  if (status === 0) {
    return { final: false, message: 'No connection while uploading. Check your internet and tap to retry.' };
  }
  return { final: false, message: `Upload failed${status ? ` (${status})` : ''}. ${raw ? raw.slice(0, 140) : 'Try again.'}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------------------------------------------------

export type UploadInput = {
  channelId: string;
  uid: string;
  kind: MediaKind;
  uri: string;
  name: string;
  mime: string;
  size?: number;
  onProgress?: (fraction: number) => void;
};

type XhrResult = { status: number; body: string };

function postWithProgress(url: string, token: string, form: FormData, onProgress?: (f: number) => void): Promise<XhrResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', supabasePublicKey);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.timeout = 10 * 60 * 1000;
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (e: ProgressEvent) => {
        if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
      };
    }
    xhr.onload = () => resolve({ status: xhr.status, body: String(xhr.responseText ?? '') });
    xhr.onerror = () => resolve({ status: 0, body: 'network error' });
    xhr.ontimeout = () => resolve({ status: 0, body: 'timeout' });
    xhr.send(form);
  });
}

function bodyMessage(body: string): string {
  try {
    const j = JSON.parse(body) as { message?: string; error?: string };
    return j.message || j.error || body;
  } catch {
    return body;
  }
}

/**
 * Upload one file to chat-media under "<uid>/<channelId>/<timestamp>-<name>".
 *  1. Preferred: multipart POST straight from the file on disk (no memory copy, real upload progress).
 *  2. Fallback: read the file into memory and use supabase-js (the path the app used before) when path 1 failed
 *     for a reason that is not a clear server refusal (network, odd response).
 */
export async function uploadChatFile(input: UploadInput): Promise<{ path: string } | { error: string }> {
  const { channelId, uid, kind, uri, name, mime, size, onProgress } = input;
  if (size && size > MAX_UPLOAD_BYTES) {
    return { error: `That file is ${formatBytes(size)}. The limit is 50 MB. Try a shorter video or a smaller file.` };
  }
  const path = `${uid}/${channelId}/${Date.now()}-${sanitizeFileName(name)}`;
  onProgress?.(0);

  let first: UploadErrorInfo | null = null;
  try {
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) return { error: 'Your session expired. Sign in again, then send the file.' };
    const form = new FormData();
    form.append('cacheControl', '3600');
    form.append('file', { uri, name: sanitizeFileName(name), type: mime } as unknown as Blob);
    const target = `${supabaseUrl}/storage/v1/object/${CHAT_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const res = await postWithProgress(target, token, form, onProgress);
    if (res.status >= 200 && res.status < 300) {
      onProgress?.(1);
      return { path };
    }
    first = describeUploadError(res.status, bodyMessage(res.body), kind, mime, size);
    if (first.final) return { error: first.message };
  } catch (err) {
    first = { final: false, message: err instanceof Error ? err.message : 'Upload failed' };
  }

  // Fallback: in-memory upload through supabase-js (no progress; the bar stays where it was).
  try {
    const res = await fetch(uri);
    if (!res.ok) return { error: `Could not read the file (${res.status}). Pick it again.` };
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return { error: `That file is ${formatBytes(buffer.byteLength)}. The limit is 50 MB.` };
    }
    const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, buffer, { contentType: mime, upsert: false });
    if (error) {
      const info = describeUploadError(Number((error as { statusCode?: string | number }).statusCode) || 0, error.message, kind, mime, buffer.byteLength);
      return { error: info.message };
    }
    onProgress?.(1);
    return { path };
  } catch (err) {
    const info = first ?? { message: 'Upload failed', final: false };
    const detail = err instanceof Error ? err.message : '';
    return { error: `${info.message}${detail ? ` (${detail.slice(0, 80)})` : ''}` };
  }
}
