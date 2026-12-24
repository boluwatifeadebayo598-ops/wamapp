import { filterActiveUserIds, listChannelPeerIds, notifyUsers } from './push';
import { supabase } from './supabase';

/**
 * Phone notification for a chat message I just sent (chat v2).
 *
 * The DATABASE writes the in-app bell rows (SQL 058: mentions, thread replies, mute levels, 500-person General rule), so this
 * must NOT write them again. It only asks the database "who should get a phone push for this message?"
 * (chat_message_push_targets, SQL 060: the people who got a bell row and have a push token) and posts to Expo in batches of 100.
 *
 * On a server that does not have SQL 060 yet it falls back to the pre-v2 behaviour (notifyUsers: bell row + push for everybody
 * in the chat). Never throws: a notification problem must not affect sending.
 */
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
let targetsMissing = false;

type Target = { user_id: string; token: string; title: string; body: string; data: Record<string, unknown> | null };

async function postBatch(batch: Target[]): Promise<void> {
  try {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(
        batch.map((t) => ({
          to: t.token,
          sound: 'default',
          channelId: 'default',
          // never the message text, whatever the server sent
          title: /mention/i.test(t.title) ? 'You were mentioned' : /repl/i.test(t.title) ? 'New reply' : 'New message',
          body: 'Open Wamapp to read it.',
          data: t.data ?? { type: 'chat' },
        })),
      ),
    });
  } catch (err) {
    console.warn('chat push batch', err);
  }
}

async function fetchTargets(messageId: string): Promise<Target[] | 'missing' | 'error'> {
  const { data, error } = await supabase.rpc('chat_message_push_targets', { p_message: messageId });
  if (error) {
    if (/could not find the function|schema cache/i.test(error.message)) return 'missing';
    return 'error';
  }
  const rows = (Array.isArray(data) ? data : []) as Target[];
  // a token registered twice would otherwise buzz twice
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.token}|${r.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function deliver(messageId: string): Promise<'missing' | 'done'> {
  const targets = await fetchTargets(messageId);
  if (targets === 'missing') return 'missing';
  if (targets === 'error') return 'done';
  for (let i = 0; i < targets.length; i += 100) await postBatch(targets.slice(i, i + 100));
  return 'done';
}

/** Deliver the phone push for messages already stored (also used for scheduled messages this phone delivered). */
export async function pushForMessages(messageIds: string[]): Promise<void> {
  if (targetsMissing) return;
  for (const id of messageIds.slice(0, 20)) {
    if ((await deliver(id)) === 'missing') {
      targetsMissing = true;
      return;
    }
  }
}

export async function pushAfterSend(
  channelId: string,
  messageId: string,
  info: { senderName: string; preview: string; isReply: boolean },
): Promise<void> {
  try {
    if (!targetsMissing) {
      if ((await deliver(messageId)) === 'done') return;
      targetsMissing = true;
    }
    // Server without SQL 060: the old way (bell rows + push from the phone).
    const peers = await filterActiveUserIds(await listChannelPeerIds(channelId));
    if (!peers.length) return;
    await notifyUsers({
      userIds: peers,
      kind: 'chat',
      title: 'New message',
      body: 'Open Wamapp to read it.',
      data: { channelId, messageId, type: 'chat' },
    });
  } catch (err) {
    console.warn('chat push', err);
  }
}
