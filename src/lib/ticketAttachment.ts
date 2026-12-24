// A photo attached to a ticket contest / complaint / request note. No new table or bucket: the file goes to the existing private
// `chat-media` bucket under "<uid>/ticket-<id>/..." (the bucket's insert rule only needs the first folder to be the uploader),
// and its path travels at the end of the note as "[photo:<path>]". Readers split it off again and sign the path for display.
export const PHOTO_MARK = '[photo:';

/** note text + attached photo path (null when none). */
export function splitNotePhoto(note: string | null | undefined): { text: string; path: string | null } {
  const raw = String(note ?? '');
  const i = raw.lastIndexOf(PHOTO_MARK);
  if (i < 0 || !raw.trimEnd().endsWith(']')) return { text: raw, path: null };
  const path = raw.slice(i + PHOTO_MARK.length, raw.trimEnd().length - 1).trim();
  if (!path || /\s/.test(path)) return { text: raw, path: null };
  return { text: raw.slice(0, i).trimEnd(), path };
}

/** Add the photo path to a note (the visible text keeps its own length limit; the path is not counted). */
export function noteWithPhoto(text: string, path: string | null | undefined): string {
  const t = text.trim();
  return path ? `${t}\n${PHOTO_MARK}${path}]` : t;
}
