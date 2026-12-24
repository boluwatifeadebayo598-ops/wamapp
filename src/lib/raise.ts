import { createNotice } from './notices';
import { getOrgPerson } from './people';
import { hasLiveSession } from './session';

export type RaiseWriteResult = {
  ok: boolean;
  usedLive: boolean;
  id?: string;
  error?: string;
};

async function personLabel(workerId: string): Promise<string> {
  const { person } = await getOrgPerson(workerId);
  return person?.name ?? 'Worker';
}

/** Public commendation → Individual notice to the worker. */
export async function sendCommendation(input: {
  workerId: string;
  message: string;
}): Promise<RaiseWriteResult> {
  const body = input.message.trim();
  if (!body) return { ok: false, usedLive: false, error: 'Message required' };
  const name = await personLabel(input.workerId);
  const res = await createNotice({
    title: `Commendation · ${name}`,
    body,
    audience: 'Individual',
    audienceDetail: name,
    recipientIds: [input.workerId],
    accent: 'gold',
  });
  return res;
}

/** Private CEO/HR note → HR-audience notice (not shown as org-wide). */
export async function savePrivateNote(input: {
  workerId: string;
  note: string;
}): Promise<RaiseWriteResult> {
  const body = input.note.trim();
  if (!body) return { ok: false, usedLive: false, error: 'Note required' };
  const name = await personLabel(input.workerId);
  const res = await createNotice({
    title: `Private note · ${name}`,
    body,
    audience: 'HR',
    audienceDetail: `CEO/HR only · ${name} (${input.workerId})`,
    accent: 'indigo',
  });
  return res;
}

/** Certificate stub → Individual notice (no PDF pipeline in pilot). */
export async function issueCertificate(input: {
  workerId: string;
  title: string;
  citation: string;
}): Promise<RaiseWriteResult> {
  const title = input.title.trim() || 'Certificate of Excellence';
  const citation = input.citation.trim();
  if (!citation) return { ok: false, usedLive: false, error: 'Citation required' };
  const name = await personLabel(input.workerId);
  const res = await createNotice({
    title: `${title} · ${name}`,
    body: citation,
    audience: 'Individual',
    audienceDetail: name,
    recipientIds: [input.workerId],
    accent: 'teal',
    pinned: true,
  });
  return res;
}

export async function raiseUsesLive(): Promise<boolean> {
  return hasLiveSession();
}
