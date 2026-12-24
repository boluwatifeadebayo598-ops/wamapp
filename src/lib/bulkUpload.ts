import * as DocumentPicker from 'expo-document-picker';
import { createInvite, listOrgInvites, sendInviteEmail } from './invites';
import { listOrgBranches, listOrgDepartments, listOrgJobTitles, listOrgPeople } from './people';
import { ensureDepartment, ensureOrgRole } from './orgCatalog';
import { getMyProfile, hasLiveSession } from './session';
import { roleWord } from './inviteRoles';
import {
  BULK_HEADERS,
  failedRowsCsv,
  getBulkTemplateCsv,
  parseBulkCsv,
  validateBulkRows,
  type BulkRow,
} from './bulkCsv';

export { BULK_HEADERS, BULK_MODE_VALUES, BULK_ROLE_VALUES, getBulkTemplateCsv, parseBulkCsv, failedRowsCsv } from './bulkCsv';
export type { BulkRow } from './bulkCsv';

export type BulkRowOutcome = {
  line: number;
  email: string;
  name: string;
  status: 'created' | 'failed';
  error?: string;
  /** created but the email could not be sent (the person can still log in with their email) */
  emailError?: string;
  emailSent?: boolean;
};

export type BulkImportResult = {
  ok: number;
  failed: number;
  /** invites created whose email did not go out */
  emailFailed: number;
  /** Human lines for every problem (validation, create, email) */
  errors: string[];
  outcomes: BulkRowOutcome[];
  /** CSV of the rows that failed (fix + upload again) or null when none failed */
  failedCsv: string | null;
};

const CONCURRENCY = 4;

/** Run `fn` over items with at most `limit` in flight (order of results = order of items). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function pickBulkCsv(): Promise<{ text: string; name: string } | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];
    const res = await fetch(asset.uri);
    const text = await res.text();
    return { text, name: asset.name || 'upload.csv' };
  } catch (err) {
    console.warn('pickBulkCsv', err);
    return null;
  }
}

/**
 * Parse + check a file against the organisation (who may invite which role, branches, duplicates,
 * people who are already members, people who already have a pending invite).
 */
export async function prepareBulkRows(text: string): Promise<BulkRow[]> {
  const parsed = parseBulkCsv(text);
  if (parsed.length === 0) return parsed;
  const live = await hasLiveSession();
  if (!live) return validateBulkRows(parsed, { inviterRole: 'ceo', branches: [] });
  const [profile, br, pend, ppl] = await Promise.all([
    getMyProfile(),
    listOrgBranches(),
    listOrgInvites({ status: 'pending', limit: 1000 }),
    listOrgPeople({ includeInactive: false }).catch(() => ({ people: [] as { email?: string | null }[] })),
  ]);
  return validateBulkRows(parsed, {
    inviterRole: profile?.role ?? null,
    inviterBranchId: profile?.branch_id ?? null,
    branches: br.branches.map((b) => ({ id: b.id, name: b.name })),
    pendingEmails: pend.invites.map((i) => i.email),
    memberEmails: (ppl.people ?? []).map((p) => p.email ?? '').filter(Boolean),
  });
}

export async function importBulkRows(rows: BulkRow[]): Promise<BulkImportResult> {
  const bad = rows.filter((r) => r.error);
  const valid = rows.filter((r) => !r.error);
  const outcomes: BulkRowOutcome[] = [];
  const errors: string[] = [];
  const failedRows: { row: BulkRow; error: string }[] = [];

  for (const r of bad) {
    outcomes.push({ line: r.line, email: r.email, name: r.name, status: 'failed', error: r.error });
    errors.push(`Line ${r.line}${r.email ? ` (${r.email})` : ''}: ${r.error}`);
    failedRows.push({ row: r, error: r.error ?? 'invalid' });
  }
  const fail = (row: BulkRow, error: string) => {
    outcomes.push({ line: row.line, email: row.email, name: row.name, status: 'failed', error });
    errors.push(`Line ${row.line} (${row.email}): ${error}`);
    failedRows.push({ row, error });
  };

  const [{ branches, live: branchesLive }, { departments, live: depsLive }, { titles: existingTitles }] =
    await Promise.all([listOrgBranches(), listOrgDepartments(), listOrgJobTitles()]);
  const branchByName = new Map(branches.map((b) => [b.name.trim().toLowerCase(), b.id]));
  const deptByName = new Map(departments.map((d) => [d.name.trim().toLowerCase(), d.id]));
  const knownTitles = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const structureLive = branchesLive || depsLive;
  const soleBranchId = branches.length === 1 ? branches[0].id : null;

  // 1) Create each NEW department / job title once (sequential: no races between rows that share one).
  const failedDept = new Map<string, string>();
  if (structureLive) {
    const newDepts = [...new Set(valid.map((r) => r.department.trim()).filter((d) => d && !deptByName.has(d.toLowerCase())))];
    for (const d of newDepts) {
      const res = await ensureDepartment(d);
      if (res.ok && res.id) deptByName.set(d.toLowerCase(), res.id);
      else failedDept.set(d.toLowerCase(), res.error ?? 'failed');
    }
    const newTitles = [...new Set(valid.map((r) => r.jobTitleRaw.trim()).filter((t) => t && !knownTitles.has(t.toLowerCase())))];
    for (const t of newTitles) {
      const res = await ensureOrgRole(t);
      if (res.ok) knownTitles.add(t.toLowerCase());
      // a title that cannot be saved to the catalog does NOT block the invite (the title is still stored on the invite)
    }
  }

  // 2) Create the invites, 4 at a time.
  const created = await mapLimit(valid, CONCURRENCY, async (row) => {
    const branchId = (row.branch && branchByName.get(row.branch.toLowerCase())) || soleBranchId || null;
    const deptKey = row.department.trim().toLowerCase();
    const deptId = (deptKey && deptByName.get(deptKey)) || null;
    if (deptKey && !deptId && structureLive) {
      return { row, error: `could not save department "${row.department}" - ${failedDept.get(deptKey) ?? 'failed'}` };
    }
    const title = row.jobTitleRaw.trim() || roleWord(row.role);
    const res = await createInvite({
      email: row.email,
      fullName: row.name,
      role: row.role,
      jobTitle: title,
      branchId,
      deptId,
      deptName: row.department || undefined,
      duties: row.duties || undefined,
      workMode: row.mode,
    });
    return { row, res };
  });

  const toMail: { row: BulkRow; token: string; id?: string }[] = [];
  for (const c of created) {
    if ('error' in c && c.error) {
      fail(c.row, c.error);
    } else if (c.res && c.res.ok) {
      outcomes.push({ line: c.row.line, email: c.row.email, name: c.row.name, status: 'created' });
      if (c.res.usedLive && c.res.token) toMail.push({ row: c.row, token: c.res.token, id: c.res.id });
    } else {
      fail(c.row, c.res?.error ?? 'failed');
    }
  }

  // 3) Emails (never blocks sign-in: the person can log in with the invited email either way).
  const mailed = await mapLimit(toMail, 3, async (m) => {
    try {
      const mail = await sendInviteEmail({ email: m.row.email, fullName: m.row.name, token: m.token, inviteId: m.id });
      return { m, ok: mail.ok, error: mail.error };
    } catch (e) {
      return { m, ok: false, error: e instanceof Error ? e.message : 'email failed' };
    }
  });
  let emailFailed = 0;
  for (const x of mailed) {
    const o = outcomes.find((e) => e.line === x.m.row.line && e.status === 'created');
    if (!o) continue;
    o.emailSent = x.ok;
    if (!x.ok) {
      emailFailed += 1;
      o.emailError = x.error ?? 'email not sent';
      errors.push(
        `Line ${o.line} (${o.email}): invite created but the email was not sent - ${o.emailError}. They can still log in with this email.`,
      );
    }
  }

  outcomes.sort((a, b) => a.line - b.line);
  const ok = outcomes.filter((o) => o.status === 'created').length;
  const failed = outcomes.length - ok;
  return {
    ok,
    failed,
    emailFailed,
    errors,
    outcomes,
    failedCsv: failedRows.length ? failedRowsCsv(failedRows) : null,
  };
}

export const BULK_COLUMN_HELP = BULK_HEADERS.join(', ');
export { getBulkTemplateCsv as bulkTemplate };
