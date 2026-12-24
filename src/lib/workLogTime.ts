/**
 * Time maths for the work log. Times are "HH:MM" (24 h) in the company's time zone, same day. Pure: unit-tested in
 * scripts/test-work-log-time.mjs.
 */
export type Meridiem = 'AM' | 'PM';

export function isHm(v: string | null | undefined): v is string {
  return !!v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

/** "09:05" or "09:05:00" -> "09:05". */
export function normalizeHm(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^(\d{2}):(\d{2})/.exec(v);
  return m && isHm(`${m[1]}:${m[2]}`) ? `${m[1]}:${m[2]}` : null;
}

export function toMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(total: number): string {
  const t = Math.max(0, Math.min(1439, Math.round(total)));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** 12-hour pieces for the wheels: "14:05" -> { hour: 2, minute: 5, meridiem: 'PM' }. */
export function toParts(hm: string): { hour: number; minute: number; meridiem: Meridiem } {
  const [h, m] = hm.split(':').map(Number);
  return { hour: h % 12 || 12, minute: m, meridiem: h >= 12 ? 'PM' : 'AM' };
}

export function fromParts(hour: number, minute: number, meridiem: Meridiem): string {
  const h24 = (hour % 12) + (meridiem === 'PM' ? 12 : 0);
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "14:05" -> "2:05 PM". */
export function format12(hm: string | null | undefined): string {
  const n = normalizeHm(hm ?? null);
  if (!n) return '';
  const p = toParts(n);
  return `${p.hour}:${String(p.minute).padStart(2, '0')} ${p.meridiem}`;
}

export function durationMinutes(start: string, end: string): number {
  return toMinutes(end) - toMinutes(start);
}

/** 150 -> "2 h 30 min", 60 -> "1 h", 45 -> "45 min". */
export function minutesLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

/** The sentence under the pickers, or null when the range is fine. `nowHm` = the company's current time (today only). */
export function rangeError(start: string | null, end: string | null, nowHm?: string | null): string | null {
  if (!isHm(start) || !isHm(end)) return 'Choose when you started and when you finished.';
  const d = durationMinutes(start, end);
  if (d <= 0) return 'The finish time must be after the start time.';
  if (nowHm && isHm(nowHm) && toMinutes(end) > toMinutes(nowHm) + 1) return 'The finish time cannot be later than now.';
  return null;
}

/** Ranges (HH:MM pairs) that overlap [start, end); used for a gentle warning, not a block. */
export function overlaps(start: string, end: string, others: { startTime: string | null; endTime: string | null }[]): boolean {
  const a = toMinutes(start);
  const b = toMinutes(end);
  return others.some((o) => {
    const s = normalizeHm(o.startTime);
    const e = normalizeHm(o.endTime);
    return !!s && !!e && toMinutes(s) < b && a < toMinutes(e);
  });
}

/** Total minutes of a set of entries (entries without minutes count as 0). */
export function totalMinutes(rows: { minutes: number | null }[]): number {
  return rows.reduce((sum, r) => sum + (r.minutes && r.minutes > 0 ? r.minutes : 0), 0);
}

/**
 * The first lines of a message a manager sends about someone's work log entry, so the person sees exactly which entry is meant.
 * `dayLabel` is the formatted date (e.g. "16 Oct 2026").
 */
export function workLogReference(e: { dayLabel: string; startTime: string | null; endTime: string | null; minutes: number | null; description: string }): string {
  const when =
    e.startTime && e.endTime ? `${format12(e.startTime)} to ${format12(e.endTime)}` : '';
  const spent = minutesLabel(e.minutes);
  const head = ['Work log', e.dayLabel, when, spent ? `(${spent})` : ''].filter(Boolean).join(' · ');
  const text = e.description.replace(/\s+/g, ' ').trim();
  const quote = text.length > 220 ? `${text.slice(0, 217)}...` : text;
  return `${head}\n"${quote}"`;
}

/** Reference + the manager's own words, ready to send as one chat message. */
export function workLogMessage(ref: string, message: string): string {
  return `${ref}\n\n${message.trim()}`;
}
