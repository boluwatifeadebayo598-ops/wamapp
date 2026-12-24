/**
 * Org-defined catalogs: job roles (job titles) and departments.
 * Live orgs start EMPTY — nothing is seeded. CEO / HR create entries via the
 * Create role / Create department screens, or by choosing "Custom" in an invite / promote form
 * (which auto-saves through ensureOrgRole / ensureDepartment).
 */
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import { sendInviteEmail } from './invites';
import { catalogAdded, catalogRemoved, catalogRenamed } from './orgCatalogStore';

export type CatalogResult = { ok: boolean; usedLive: boolean; error?: string; id?: string };

export type OrgRole = { id: string; name: string };
export type OrgDept = {
  id: string;
  name: string;
  /** The branch the department belongs to (SQL 067). null = shared by every branch. */
  branchId: string | null;
  hodLabel: string | null;
  /** profiles.id of the department head (033). null = assign later. */
  hodUserId: string | null;
  hodName: string | null;
  /** Invited head who has not onboarded yet (049). */
  hodPendingName: string | null;
};
export type HodCandidate = { id: string; name: string; jobTitle: string; role: string };

const MISSING_HOD_COLUMN =
  'Department heads are not set up on the server yet. Run supabase/migrations/033_dept_hod_link.sql in the Supabase SQL Editor, then retry.';

const MISSING_ROLES_TABLE =
  'Job roles are not set up on the server yet. Run supabase/migrations/032_org_roles.sql in the Supabase SQL Editor, then retry.';

function humanize(msg: string): string {
  if (/hod_user_id/i.test(msg) && /(schema cache|does not exist|Could not find)/i.test(msg)) {
    return MISSING_HOD_COLUMN;
  }
  if (/HOD must be an active member/i.test(msg)) {
    return 'The chosen head of department must be an active member of your organisation.';
  }
  if (/org_roles/i.test(msg) && /(schema cache|does not exist|Could not find)/i.test(msg)) {
    return MISSING_ROLES_TABLE;
  }
  if (/create_department_with_head/i.test(msg) && /(schema cache|does not exist|Could not find)/i.test(msg)) {
    return 'Assigning a head of department needs supabase/migrations/049_roles_invite_chain_branch_ops.sql. Run it in the Supabase SQL Editor, then retry.';
  }
  if (/CEO cannot be a head of department/i.test(msg)) {
    return 'The CEO cannot be a head of department. Pick someone else.';
  }
  if (/duplicate key|unique/i.test(msg)) return 'That name already exists.';
  if (/row-level security|permission denied/i.test(msg)) {
    return 'Only the CEO or HR/Admin can change roles and departments.';
  }
  return msg;
}

function slugify(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return s.length >= 2 ? s : 'dept';
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

async function liveOrgId(): Promise<{ live: boolean; orgId: string | null }> {
  if (!supabaseConfigured || !(await hasLiveSession())) return { live: false, orgId: null };
  const profile = await getMyProfile();
  return { live: true, orgId: profile?.org_id ?? null };
}

// ---------------------------------------------------------------------------
// Job roles
// ---------------------------------------------------------------------------

/** The organisation's headquarters = its first branch (SQL 067 `org_hq_branch`). null when unknown / not live. */
export async function getHqBranchId(): Promise<string | null> {
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return null;
  const { data, error } = await supabase.rpc('org_hq_branch', { p_org: orgId });
  return error ? null : ((data as string | null) ?? null);
}

export async function listOrgRoles(): Promise<{
  roles: OrgRole[];
  live: boolean;
  error?: string;
}> {
  const { live, orgId } = await liveOrgId();
  if (!live) return { roles: [], live: false };
  if (!orgId) return { roles: [], live: true };
  const { data, error } = await supabase
    .from('org_roles')
    .select('id, name')
    .eq('org_id', orgId)
    .order('name', { ascending: true });
  if (error) {
    console.warn('listOrgRoles', error.message);
    return { roles: [], live: true, error: humanize(error.message) };
  }
  return {
    roles: (data ?? []).map((r) => ({ id: r.id as string, name: r.name as string })),
    live: true,
  };
}

export async function createOrgRole(name: string): Promise<CatalogResult> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: false, usedLive: false, error: 'Enter a role name.' };
  const { live, orgId } = await liveOrgId();
  if (!live) return { ok: true, usedLive: false };
  if (!orgId) return { ok: false, usedLive: true, error: 'No org on profile.' };
  const { data: existing } = await supabase
    .from('org_roles')
    .select('id')
    .eq('org_id', orgId)
    .ilike('name', escapeLike(clean))
    .maybeSingle();
  if (existing) return { ok: false, usedLive: true, error: `“${clean}” already exists.` };
  const { data, error } = await supabase
    .from('org_roles')
    .insert({ org_id: orgId, name: clean })
    .select('id')
    .single();
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogAdded('roles', { id: data.id as string, name: clean }); // pickers show it at once
  return { ok: true, usedLive: true, id: data.id as string };
}

export type DepartmentHeadOutcome = 'later' | 'linked' | 'invited';

/**
 * Create a department and (optionally) its head in one step (SQL 049 `create_department_with_head`).
 *  - no email                    -> "Assign later"
 *  - email of an active person   -> linked right away (never the CEO)
 *  - any other email             -> saved, a HOD invite is created and emailed; when that person onboards they are
 *                                   linked to this department automatically.
 */
export async function createDepartmentWithHead(
  name: string,
  head?: { name: string; email: string; jobTitle?: string } | null,
  branchId?: string | null,
): Promise<CatalogResult & { head?: DepartmentHeadOutcome; emailed?: boolean; emailError?: string }> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: false, usedLive: false, error: 'Enter a department name.' };
  const { live, orgId } = await liveOrgId();
  if (!live) return { ok: true, usedLive: false };
  if (!orgId) return { ok: false, usedLive: true, error: 'No org on profile.' };

  const hasHead = !!head && (head.email.trim() || head.name.trim());
  if (!hasHead) {
    // Plain create keeps working on databases that have not run 049 yet.
    const res = await addDepartment(clean, undefined, branchId);
    return res.ok ? { ...res, head: 'later' } : res;
  }
  const { data, error } = await supabase.rpc('create_department_with_head', {
    p_name: clean,
    p_hod_name: head!.name.trim(),
    p_hod_email: head!.email.trim(),
    p_hod_job_title: head!.jobTitle?.trim() || null,
    ...(branchId ? { p_branch_id: branchId } : {}),
  });
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  const created = (data ?? {}) as { dept_id?: string };
  if (created.dept_id) {
    catalogAdded('depts', { id: created.dept_id, name: clean, branchId: (data as { branch_id?: string | null })?.branch_id ?? branchId ?? null });
  }
  const r = (data ?? {}) as {
    dept_id?: string;
    head?: DepartmentHeadOutcome;
    token?: string;
    email?: string;
    name?: string;
    invite_id?: string;
  };
  if (r.head === 'invited' && r.token && r.email) {
    const mail = await sendInviteEmail({
      email: r.email,
      fullName: r.name ?? head!.name,
      token: r.token,
      inviteId: r.invite_id,
    });
    return {
      ok: true,
      usedLive: true,
      id: r.dept_id,
      head: 'invited',
      emailed: mail.ok,
      emailError: mail.ok ? undefined : mail.error,
    };
  }
  return { ok: true, usedLive: true, id: r.dept_id, head: r.head ?? 'later' };
}

/** Get-or-create (case-insensitive). Used by "Custom" entries so they appear in future dropdowns. */
export async function ensureOrgRole(name: string): Promise<CatalogResult> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: true, usedLive: false };
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const { data: existing, error: selErr } = await supabase
    .from('org_roles')
    .select('id')
    .eq('org_id', orgId)
    .ilike('name', escapeLike(clean))
    .maybeSingle();
  if (selErr) return { ok: false, usedLive: true, error: humanize(selErr.message) };
  if (existing) return { ok: true, usedLive: true, id: existing.id as string };
  const { data, error } = await supabase
    .from('org_roles')
    .insert({ org_id: orgId, name: clean })
    .select('id')
    .single();
  if (error) {
    // Lost a race with another insert of the same name → fine.
    if (/duplicate key|unique/i.test(error.message)) return { ok: true, usedLive: true };
    return { ok: false, usedLive: true, error: humanize(error.message) };
  }
  catalogAdded('roles', { id: data.id as string, name: clean });
  return { ok: true, usedLive: true, id: data.id as string };
}

async function countPeopleWithTitle(orgId: string, title: string): Promise<number> {
  const pat = escapeLike(title);
  const [p, i] = await Promise.all([
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('active', true)
      .ilike('job_title', pat),
    supabase
      .from('invites')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .ilike('job_title', pat),
  ]);
  return (p.count ?? 0) + (i.count ?? 0);
}

export async function renameOrgRole(id: string, oldName: string, newName: string): Promise<CatalogResult> {
  const clean = newName.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: false, usedLive: false, error: 'Enter a role name.' };
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const { error } = await supabase
    .from('org_roles')
    .update({ name: clean })
    .eq('id', id)
    .eq('org_id', orgId);
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogRenamed('roles', id, clean);
  if (oldName.trim().toLowerCase() !== clean.toLowerCase()) {
    // Best-effort: keep existing people / pending invites on the renamed title.
    await supabase
      .from('profiles')
      .update({ job_title: clean })
      .eq('org_id', orgId)
      .ilike('job_title', escapeLike(oldName.trim()));
    await supabase
      .from('invites')
      .update({ job_title: clean })
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .ilike('job_title', escapeLike(oldName.trim()));
  }
  return { ok: true, usedLive: true, id };
}

export async function deleteOrgRole(id: string, name: string): Promise<CatalogResult & { assigned?: number }> {
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const assigned = await countPeopleWithTitle(orgId, name.trim());
  if (assigned > 0) {
    return {
      ok: false,
      usedLive: true,
      assigned,
      error: `${assigned} ${assigned === 1 ? 'person has' : 'people have'} the role “${name}”. Change their job title first.`,
    };
  }
  const { error } = await supabase.from('org_roles').delete().eq('id', id).eq('org_id', orgId);
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogRemoved('roles', id);
  return { ok: true, usedLive: true, id };
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------

export async function listOrgDepts(): Promise<{ depts: OrgDept[]; live: boolean; error?: string }> {
  const { live, orgId } = await liveOrgId();
  if (!live) return { depts: [], live: false };
  if (!orgId) return { depts: [], live: true };
  let hasHodCol = true;
  let rows: Record<string, unknown>[] | null = null;
  let first = await supabase
    .from('departments')
    .select('id, name, hod_label, hod_user_id, hod_name, branch_id')
    .eq('org_id', orgId)
    .order('name', { ascending: true });
  if (first.error && /branch_id/i.test(first.error.message)) {
    // 067 not applied yet: departments are org-wide
    first = (await supabase
      .from('departments')
      .select('id, name, hod_label, hod_user_id, hod_name')
      .eq('org_id', orgId)
      .order('name', { ascending: true })) as typeof first;
  }
  if (first.error) {
    if (/hod_user_id|hod_name/i.test(first.error.message)) {
      // 033 not applied yet — list departments without the HOD link.
      hasHodCol = false;
      const second = await supabase
        .from('departments')
        .select('id, name, hod_label')
        .eq('org_id', orgId)
        .order('name', { ascending: true });
      if (second.error) {
        console.warn('listOrgDepts', second.error.message);
        return { depts: [], live: true, error: humanize(second.error.message) };
      }
      rows = second.data as Record<string, unknown>[];
    } else {
      console.warn('listOrgDepts', first.error.message);
      return { depts: [], live: true, error: humanize(first.error.message) };
    }
  } else {
    rows = first.data as Record<string, unknown>[];
  }
  const hodIds = hasHodCol
    ? Array.from(new Set((rows ?? []).map((r) => r.hod_user_id as string | null).filter(Boolean) as string[]))
    : [];
  const names: Record<string, string> = {};
  if (hodIds.length) {
    const { data: ppl } = await supabase.from('profiles').select('id, full_name').in('id', hodIds);
    for (const p of ppl ?? []) names[p.id as string] = ((p.full_name as string | null) ?? '').trim();
  }
  // HR / Branch Manager only manage their own branch's departments (plus shared ones)
  const me = await getMyProfile();
  const scoped = me && (me.role === 'hr' || me.role === 'branch') && me.branch_id ? me.branch_id : null;
  return {
    depts: (rows ?? [])
      .filter((d) => !scoped || !d.branch_id || d.branch_id === scoped)
      .map((d) => {
      const uid = (d.hod_user_id as string | null | undefined) ?? null;
      return {
        id: d.id as string,
        name: d.name as string,
        branchId: (d.branch_id as string | null | undefined) ?? null,
        hodLabel: (d.hod_label as string | null) ?? null,
        hodUserId: uid,
        hodName: uid ? names[uid] || null : null,
        hodPendingName: uid ? null : ((d.hod_name as string | null | undefined) ?? null),
      };
    }),
    live: true,
  };
}

/** Active people in the org who can be chosen as a department head. */
export async function listHodCandidates(): Promise<{ people: HodCandidate[]; live: boolean }> {
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { people: [], live };
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, job_title, role')
    .eq('org_id', orgId)
    .eq('active', true)
    .neq('role', 'ceo') // the CEO is never offered as a head of department
    .order('full_name', { ascending: true });
  if (error) {
    console.warn('listHodCandidates', error.message);
    return { people: [], live: true };
  }
  return {
    people: (data ?? []).map((p) => ({
      id: p.id as string,
      name: ((p.full_name as string | null) ?? '').trim() || 'Unnamed',
      jobTitle: ((p.job_title as string | null) ?? '').trim(),
      role: (p.role as string) ?? 'worker',
    })),
    live: true,
  };
}

/**
 * HOD dashboard scope: the department this HOD heads. Prefers the explicit link
 * (departments.hod_user_id, 033) and falls back to profiles.dept_id.
 */
export async function resolveHodDeptId(profile: {
  id: string;
  org_id: string | null;
  dept_id: string | null;
}): Promise<string | null> {
  if (profile.org_id) {
    const { data, error } = await supabase
      .from('departments')
      .select('id')
      .eq('org_id', profile.org_id)
      .eq('hod_user_id', profile.id)
      .limit(1)
      .maybeSingle();
    if (!error && data?.id) return data.id as string;
  }
  return profile.dept_id ?? null;
}

/**
 * The branch a new department goes to when the caller does not say: HR / Branch Manager = their own branch;
 * the CEO = HQ (SQL 067 trigger enforces the same, this just lets the picker cache and the duplicate check agree).
 */
async function defaultDeptBranch(): Promise<string | null> {
  const me = await getMyProfile();
  if (me && (me.role === 'hr' || me.role === 'branch')) return me.branch_id ?? null;
  return null; // CEO: the server picks HQ
}

async function insertDepartment(
  orgId: string,
  name: string,
  hod?: { userId?: string | null; label?: string },
  branchId?: string | null,
): Promise<CatalogResult> {
  const id = `${slugify(name)}-${uniqueSuffix()}`;
  const row: Record<string, unknown> = {
    id,
    org_id: orgId,
    name,
    hod_label: hod?.label?.trim() || null,
  };
  const branch = branchId ?? (await defaultDeptBranch());
  if (branch) row.branch_id = branch;
  if (hod?.userId) row.hod_user_id = hod.userId;
  let { error } = await supabase.from('departments').insert(row);
  if (error && /branch_id/i.test(error.message) && 'branch_id' in row) {
    delete row.branch_id; // 067 not applied yet
    ({ error } = await supabase.from('departments').insert(row));
  }
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogAdded('depts', { id, name, branchId: branch ?? null });
  return { ok: true, usedLive: true, id };
}

export async function addDepartment(
  name: string,
  hod?: { userId?: string | null; label?: string },
  branchId?: string | null,
): Promise<CatalogResult> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: false, usedLive: false, error: 'Enter a department name.' };
  const { live, orgId } = await liveOrgId();
  if (!live) return { ok: true, usedLive: false };
  if (!orgId) return { ok: false, usedLive: true, error: 'No org on profile.' };
  const branch = branchId ?? (await defaultDeptBranch());
  if (branch) {
    // the same name may exist in ANOTHER branch; only this branch (or a shared department) clashes
    const { data: existing } = await supabase
      .from('departments')
      .select('id')
      .eq('org_id', orgId)
      .ilike('name', escapeLike(clean))
      .or(`branch_id.eq.${branch},branch_id.is.null`)
      .limit(1);
    if (existing && existing.length) return { ok: false, usedLive: true, error: `“${clean}” already exists in this branch.` };
  }
  return insertDepartment(orgId, clean, hod, branch);
}

/** Get-or-create (case-insensitive) → department id. Used by "Custom" department entries. */
export async function ensureDepartment(name: string, branchId?: string | null): Promise<CatalogResult> {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: true, usedLive: false };
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const branch = branchId ?? (await defaultDeptBranch());
  let sel = supabase.from('departments').select('id').eq('org_id', orgId).ilike('name', escapeLike(clean));
  if (branch) sel = sel.or(`branch_id.eq.${branch},branch_id.is.null`);
  const { data: rows, error: selErr } = await sel.limit(1);
  if (selErr) return { ok: false, usedLive: true, error: humanize(selErr.message) };
  if (rows && rows.length) return { ok: true, usedLive: true, id: rows[0].id as string };
  return insertDepartment(orgId, clean, undefined, branch);
}

export async function updateDepartment(
  id: string,
  patch: { name: string; hodUserId?: string | null; hodLabel?: string | null },
): Promise<CatalogResult> {
  const clean = patch.name.trim().replace(/\s+/g, ' ');
  if (!clean) return { ok: false, usedLive: false, error: 'Enter a department name.' };
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const upd: Record<string, unknown> = { name: clean, hod_label: patch.hodLabel?.trim() || null };
  // undefined = leave the HOD link alone; null = "Assign later" (clears it)
  if (patch.hodUserId !== undefined) upd.hod_user_id = patch.hodUserId;
  const { error } = await supabase.from('departments').update(upd).eq('id', id).eq('org_id', orgId);
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogRenamed('depts', id, clean);
  return { ok: true, usedLive: true, id };
}

export async function deleteDepartment(
  id: string,
  name: string,
): Promise<CatalogResult & { assigned?: number }> {
  const { live, orgId } = await liveOrgId();
  if (!live || !orgId) return { ok: true, usedLive: false };
  const [p, i] = await Promise.all([
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('active', true)
      .eq('dept_id', id),
    supabase
      .from('invites')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .eq('dept_id', id),
  ]);
  const assigned = (p.count ?? 0) + (i.count ?? 0);
  if (assigned > 0) {
    return {
      ok: false,
      usedLive: true,
      assigned,
      error: `${assigned} ${assigned === 1 ? 'person is' : 'people are'} assigned to “${name}”. Transfer them to another department first.`,
    };
  }
  const { error } = await supabase.from('departments').delete().eq('id', id).eq('org_id', orgId);
  if (error) return { ok: false, usedLive: true, error: humanize(error.message) };
  catalogRemoved('depts', id);
  return { ok: true, usedLive: true, id };
}
