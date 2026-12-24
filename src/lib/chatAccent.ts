/** A small, stable colour language for the Chats home: every branch / department keeps the same accent everywhere. */
export type Accent = { fg: string; bg: string };

export const ACCENTS: Accent[] = [
  { fg: '#0F6B5C', bg: '#D6ECE6' }, // teal
  { fg: '#A8863A', bg: '#F5EDD8' }, // gold
  { fg: '#5B4B8A', bg: '#EEE8FA' }, // purple
  { fg: '#C2410C', bg: '#FFEDD5' }, // orange
  { fg: '#2F6FA8', bg: '#E3EEF8' }, // blue
  { fg: '#B4435C', bg: '#FBE4EA' }, // rose
];

/** Same id -> same accent index, on every device and every launch. */
export function accentIndex(id: string | null | undefined): number {
  const s = id || '';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % ACCENTS.length;
}

export const accentOf = (i: number | undefined): Accent => ACCENTS[(i ?? 0) % ACCENTS.length];

/** "Content Management" -> "CM", "Farm" -> "FA". */
export function initialsOf(name: string | null | undefined): string {
  const w = (name || '').trim().split(/\s+/).filter(Boolean);
  if (w.length === 0) return '#';
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
  return (w[0][0] + w[1][0]).toUpperCase();
}
