/** Pure helpers shared by onboarding and the Working hours & shifts screen (no network, easy to test). */

export type DraftShift = { name: string; start: string; end: string; grace?: string };

export const SHIFT_PRESETS: { name: string; start: string; end: string; hint: string }[] = [
  { name: 'Morning', start: '06:00', end: '14:00', hint: '06:00 – 14:00' },
  { name: 'Afternoon', start: '14:00', end: '22:00', hint: '14:00 – 22:00' },
  { name: 'Evening', start: '16:00', end: '00:00', hint: '16:00 – 00:00' },
  { name: 'Night', start: '22:00', end: '06:00', hint: '22:00 – 06:00 (overnight)' },
];

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const GRACE_CHOICES = [0, 5, 10, 15, 30] as const;
export const DEFAULT_GRACE = 10;

export function isTime(t: string): boolean {
  return /^([01]?\d|2[0-3]):[0-5]\d$/.test((t ?? '').trim());
}

export function padTime(t: string): string {
  const [h, m] = (t ?? '').trim().split(':');
  return `${(h ?? '').padStart(2, '0')}:${m ?? '00'}`;
}

/** Typing helper: "0930" or "930" -> "09:30"; keeps what was typed while incomplete. */
export function typeTime(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '').slice(0, 4);
  if (digits.length <= 2) return digits.length === 2 && raw.includes(':') ? `${digits}:` : digits;
  return `${digits.slice(0, digits.length - 2)}:${digits.slice(-2)}`;
}

export function toMinutes(t: string): number {
  const [h, m] = padTime(t).split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function stepTime(t: string, deltaMinutes: number): string {
  return fromMinutes((isTime(t) ? toMinutes(t) : 9 * 60) + deltaMinutes);
}

/** Ends the next day (e.g. Night 22:00 - 06:00). */
export function isOvernight(start: string, end: string): boolean {
  return isTime(start) && isTime(end) && toMinutes(end) < toMinutes(start);
}

export function durationLabel(start: string, end: string): string {
  if (!isTime(start) || !isTime(end) || padTime(start) === padTime(end)) return '';
  let d = toMinutes(end) - toMinutes(start);
  if (d < 0) d += 1440;
  const h = Math.floor(d / 60);
  const m = d % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function shiftProblem(s: DraftShift, others: DraftShift[]): string | null {
  if (!s.name.trim()) return 'Give the shift a name.';
  if (!isTime(s.start) || !isTime(s.end)) return 'Use times like 06:00.';
  if (padTime(s.start) === padTime(s.end)) return 'Start and end must be different.';
  const dup = others.some((o) => o !== s && o.name.trim().toLowerCase() === s.name.trim().toLowerCase());
  if (dup) return 'Two shifts have the same name.';
  if (s.grace != null && s.grace !== '') {
    const g = Number(s.grace);
    if (!Number.isInteger(g) || g < 0 || g > 240) return 'Grace must be 0 to 240 minutes.';
  }
  return null;
}

export function shiftsProblem(list: DraftShift[]): string | null {
  if (list.length === 0) return 'Add at least one shift.';
  for (const s of list) {
    const p = shiftProblem(s, list);
    if (p) return `${s.name.trim() || 'A shift'}: ${p}`;
  }
  return null;
}

export function nextPreset(existing: DraftShift[]): DraftShift | null {
  const used = new Set(existing.map((s) => s.name.trim().toLowerCase()));
  const p = SHIFT_PRESETS.find((x) => !used.has(x.name.toLowerCase()));
  return p ? { name: p.name, start: p.start, end: p.end } : null;
}

export function parseGrace(raw: string): number | null {
  const t = (raw ?? '').trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 240 ? n : null;
}

export function dayNumbers(labels: string[]): number[] {
  const idx = (l: string) => DAY_LABELS.findIndex((d) => d.toLowerCase() === String(l).slice(0, 3).toLowerCase()) + 1;
  return Array.from(new Set(labels.map(idx).filter((n) => n > 0))).sort((a, b) => a - b);
}
