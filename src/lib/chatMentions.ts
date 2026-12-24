/**
 * @mention helpers for the composer (pure, unit-tested in scripts/test-chat-list-model.mjs).
 *
 * The person types "@" and a few letters; the app shows people/groups of THIS chat (chat_mention_search); picking one writes
 * "@Name " into the text and remembers what it stands for. On send, only mentions whose "@Name" is still in the text are sent
 * (the database re-checks that each person is in the chat and that the sender may use group mentions).
 */

export type MentionTarget = { label: string; userId?: string; group?: string };

/** The "@abc" being typed at the end of the text, or null. */
export function activeMention(text: string): { query: string; start: number } | null {
  const m = /(^|\s)@([^\s@]{0,30})$/.exec(text);
  if (!m) return null;
  return { query: m[2], start: text.length - m[2].length - 1 };
}

export function insertMention(text: string, start: number, label: string): string {
  return `${text.slice(0, start)}@${label} `;
}

/** Work out what to send: mentions still present in the final text, de-duplicated. */
export function collectMentions(text: string, picked: MentionTarget[]): { users: string[]; groups: string[] } {
  const users = new Set<string>();
  const groups = new Set<string>();
  const lower = text.toLowerCase();
  for (const p of picked) {
    const needle = `@${p.label}`.toLowerCase();
    let at = lower.indexOf(needle);
    while (at >= 0) {
      const end = at + needle.length;
      const before = at === 0 || /\s/.test(text[at - 1]);
      const after = end >= text.length || /[\s.,;:!?)]/.test(text[end]);
      if (before && after) {
        if (p.userId) users.add(p.userId);
        if (p.group) groups.add(p.group);
        break;
      }
      at = lower.indexOf(needle, at + 1);
    }
  }
  return { users: [...users], groups: [...groups] };
}

/** Split a message into plain and @mention parts so the bubble can colour the mentions. */
export function splitMentions(text: string, labels: string[]): { text: string; mention: boolean }[] {
  const sorted = [...new Set(labels.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!sorted.length || !text.includes('@')) return [{ text, mention: false }];
  const out: { text: string; mention: boolean }[] = [];
  let i = 0;
  let buf = '';
  const flush = () => {
    if (buf) out.push({ text: buf, mention: false });
    buf = '';
  };
  while (i < text.length) {
    if (text[i] === '@' && (i === 0 || /\s/.test(text[i - 1]))) {
      const hit = sorted.find((l) => text.slice(i + 1, i + 1 + l.length).toLowerCase() === l.toLowerCase());
      if (hit && (i + 1 + hit.length >= text.length || /[\s.,;:!?)]/.test(text[i + 1 + hit.length]))) {
        flush();
        out.push({ text: text.slice(i, i + 1 + hit.length), mention: true });
        i += 1 + hit.length;
        continue;
      }
    }
    buf += text[i];
    i += 1;
  }
  flush();
  return out;
}
