import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type MediaKind = 'image' | 'video' | 'audio' | 'file';

export type PickedMedia = {
  id: string;
  /** File name stored with the message. Pictures/videos get a WhatsApp-style name; the UI never shows it for pictures. */
  label: string;
  kind: MediaKind;
  uri: string;
  mimeType?: string;
  /** Bytes */
  size?: number;
  width?: number;
  height?: number;
  durationMs?: number;
};

/** Longest side of a photo we send. Phone photos are 3000–4000 px / 4–8 MB; 1600 px is sharp on a phone and ~10x faster. */
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;

const pad = (n: number) => String(n).padStart(2, '0');
function stamp(): string {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
const uid = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Make a picture ready to send: bake in the camera rotation (EXIF), convert HEIC to JPEG, cap the size.
 * Falls back to the original file if the manipulator fails (never blocks sending).
 */
async function prepareImage(asset: ImagePicker.ImagePickerAsset): Promise<PickedMedia> {
  const w = asset.width || 0;
  const h = asset.height || 0;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(w, h) > MAX_SIDE || w === 0 || h === 0) {
      if (w >= h && w > 0) ctx.resize({ width: Math.min(w, MAX_SIDE) });
      else if (h > w) ctx.resize({ height: Math.min(h, MAX_SIDE) });
    }
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
    return {
      id: uid('img'),
      label: `IMG-${stamp()}.jpg`,
      kind: 'image',
      uri: out.uri,
      mimeType: 'image/jpeg',
      width: out.width,
      height: out.height,
    };
  } catch {
    const lower = (asset.fileName || asset.uri).toLowerCase();
    const heic = /\.(heic|heif)$/.test(lower);
    return {
      id: uid('img'),
      label: asset.fileName || `IMG-${stamp()}.jpg`,
      kind: 'image',
      uri: asset.uri,
      mimeType: heic ? 'image/heic' : asset.mimeType && asset.mimeType !== 'image/jpg' ? asset.mimeType : 'image/jpeg',
      size: asset.fileSize,
      width: w || undefined,
      height: h || undefined,
    };
  }
}

function videoFromAsset(asset: ImagePicker.ImagePickerAsset): PickedMedia {
  const lower = (asset.fileName || asset.uri).toLowerCase();
  const ext = /\.(mov|mp4|m4v|3gp|webm|mkv)$/.exec(lower)?.[1] ?? 'mp4';
  return {
    id: uid('vid'),
    label: asset.fileName || `VID-${stamp()}.${ext}`,
    kind: 'video',
    uri: asset.uri,
    mimeType: asset.mimeType || (ext === 'mov' ? 'video/quicktime' : 'video/mp4'),
    size: asset.fileSize,
    width: asset.width || undefined,
    height: asset.height || undefined,
    durationMs: asset.duration ?? undefined,
  };
}

export type PickResult = { items: PickedMedia[]; error?: string };

/**
 * Library (photos / videos, several photos at once) or camera (photo, or video if the person switches in the camera).
 * Never throws: failures come back as { items: [], error }.
 */
export async function pickMedia(
  kind: 'image' | 'video',
  source: 'library' | 'camera',
): Promise<PickResult> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        return { items: [], error: 'Allow camera access in Settings to take photos and videos.' };
      }
    }
    // Library needs no permission: the system photo picker hands over only the items the person chooses.

    const options: ImagePicker.ImagePickerOptions =
      source === 'camera'
        ? { mediaTypes: ['images', 'videos'], quality: 0.9, allowsEditing: false, videoMaxDuration: 60 }
        : kind === 'video'
          ? { mediaTypes: ['videos'], allowsEditing: false, allowsMultipleSelection: false }
          : { mediaTypes: ['images'], quality: 0.9, allowsEditing: false, allowsMultipleSelection: true, selectionLimit: 10 };

    const result =
      source === 'library'
        ? await ImagePicker.launchImageLibraryAsync(options)
        : await ImagePicker.launchCameraAsync(options);

    if (result.canceled || !result.assets?.length) return { items: [] };
    const items: PickedMedia[] = [];
    for (const a of result.assets) {
      items.push(a.type === 'video' || (kind === 'video' && source === 'library') ? videoFromAsset(a) : await prepareImage(a));
    }
    return { items };
  } catch (err) {
    return { items: [], error: err instanceof Error ? err.message : 'Could not open the picker.' };
  }
}

/** Any document (PDF, Word, Excel, PowerPoint, text, zip…). */
export async function pickDocument(): Promise<PickResult> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return { items: [] };
    const asset = result.assets[0];
    return {
      items: [
        {
          id: uid('doc'),
          label: asset.name || `document-${stamp()}`,
          kind: 'file',
          uri: asset.uri,
          mimeType: asset.mimeType || undefined,
          size: asset.size ?? undefined,
        },
      ],
    };
  } catch (err) {
    return { items: [], error: err instanceof Error ? err.message : 'Could not open the document picker.' };
  }
}

/** Tell the person why nothing was attached. */
export function alertPickError(title: string, error?: string) {
  if (error) Alert.alert(title, error);
}

export function guessMime(kind: MediaKind, label: string, explicit?: string): string {
  if (explicit) return explicit;
  const lower = label.toLowerCase();
  if (kind === 'image') {
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    return 'image/jpeg';
  }
  if (kind === 'video') {
    if (lower.endsWith('.mov')) return 'video/quicktime';
    return 'video/mp4';
  }
  if (kind === 'audio') {
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.aac')) return 'audio/aac';
    if (lower.endsWith('.wav')) return 'audio/wav';
    return 'audio/mp4'; // .m4a (AAC) — what expo-audio records on iOS and Android
  }
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/octet-stream';
}
