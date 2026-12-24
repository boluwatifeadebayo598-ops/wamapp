import { buildDeptRows, deptFromDirectory } from './deptRows';
import { seedAvatars, withAvatar } from './avatarStore';
import {
  branches as mockBranches,
  departments as mockDepartments,
  getWorker,
  hrWorkers,
  workers,
  type Worker,
} from '../data/mock';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';
import { listOrgRoles, resolveHodDeptId } from './orgCatalog';
import { loadScopeCtx } from './scope';
import { friendlyLoadError } from './loadError';
import { orgBranchNameMap, orgBranches, orgDeptNameMap, orgDepartments } from './orgLookups';

export type PeopleWriteResult = {
  ok: boolean;
  usedLive: boolean;
  error?: string;
};

import { normalizeWorkMode as normalizeMode, type WorkMode } from './workMode';
export type { WorkMode };

export type OrgPerson = {
  id: string;
  name: string;
  initials: string;
  /** App role enum (ceo, hr, worker, …) */
  role: string;
  /** Display title (job_title) when set */
  jobTitle: string;
  branchId: string | null;
  branchName: string;
  deptId: string | null;
  deptName: string;
  email: string | null;
  active: boolean;
  /** Assigned work mode from profiles.work_mode (live) or mock Worker.mode */
  workMode: WorkMode;
  /** Profile picture (storage path) — null = none, undefined = not loaded (before SQL 048). */
  avatarUrl?: string | null;
};

export type OrgBranch = { id: string; name: string };
export type OrgDepartment = { id: string; name: string; branchId?: string | null };

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}


function normalizeWorkMode(raw: unknown): WorkMode {
  return normalizeMode(raw);
}

function workerToOrgPerson(w: Worker): OrgPerson {
  return {
    id: w.id,
    name: w.name,
    initials: w.initials,
    role: w.isHod ? 'hod' : 'worker',
    jobTitle: w.role,
    branchId: w.branchId,
    branchName: w.branch,
    deptId: w.deptId,
    deptName: mockDepartments.find((d) => d.id === w.deptId)?.name ?? w.deptId,
    email: w.email,
    active: true,
    workMode: normalizeWorkMode(w.mode),
  };
}

const loadBranchNameMap = orgBranchNameMap;
const loadDeptNameMap = orgDeptNameMap;

/** Org directory for promote/transfer/remove select + HR people list. */
export async function listOrgPeople(opts?: {
  /** When set, only people on this branch (HR scoped directory). */
  branchId?: string | null;
  /** When set, only people on any of these branches (geo managers). */
  branchIds?: string[] | null;
  /** When set, only people in this department (HOD directory). */
  deptId?: string | null;
  /** Include soft-removed people. Default false. */
  includeInactive?: boolean;
  /** Only people with NO branch (HR / manager who has no branch yet must not see the whole org). */
  onlyNoBranch?: boolean;
  /**
   * Skip the automatic role scoping (HR/branch → own branch, state/regional → their branches,
   * HOD → own department). Only for org-wide surfaces such as the General channel member list.
   */
  scopeAll?: boolean;
}): Promise<{ people: OrgPerson[]; live: boolean; error?: string }> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    const uid = await getAuthUserId();
    if (!profile?.org_id) return { people: [], live: true };

    let q = supabase
      .from('profiles')
      .select(await withAvatar('id, full_name, initials, role, job_title, branch_id, dept_id, email, active, work_mode'))
      .eq('org_id', profile.org_id)
      .order('full_name', { ascending: true });

    if (!opts?.includeInactive) {
      q = q.eq('active', true);
    }
    // No explicit filter → default to what the caller's role may see (mirror of can_see_profile).
    const explicit =
      opts?.onlyNoBranch || opts?.branchId || opts?.deptId || (opts?.branchIds && opts.branchIds.length > 0);
    let o = opts;
    if (!explicit && !opts?.scopeAll) {
      const ctx = await loadScopeCtx(profile);
      if (ctx && (ctx.role === 'hr' || ctx.role === 'branch')) {
        o = ctx.branchId ? { ...opts, branchId: ctx.branchId } : { ...opts, onlyNoBranch: true };
      } else if (ctx && (ctx.role === 'state' || ctx.role === 'regional')) {
        o = { ...opts, branchIds: ctx.geoBranchIds?.length ? ctx.geoBranchIds : ['__none__'] };
      } else if (ctx && ctx.role === 'hod') {
        o = { ...opts, deptId: ctx.deptId ?? '__none__' };
      }
    }
    if (o?.onlyNoBranch) {
      q = q.is('branch_id', null);
    } else if (o?.branchId) {
      q = q.eq('branch_id', o.branchId);
    } else if (o?.branchIds && o.branchIds.length > 0) {
      q = q.in('branch_id', o.branchIds);
    }
    if (o?.deptId) {
      q = q.eq('dept_id', o.deptId);
    }

    // People + branch names + department names are independent: one round trip's worth of waiting, not three.
    const [{ data, error }, branchMap, deptMap] = await Promise.all([
      q,
      loadBranchNameMap(profile.org_id),
      loadDeptNameMap(profile.org_id),
    ]);
    if (error) {
      console.warn('listOrgPeople', error.message);
      return { people: [], live: true, error: friendlyLoadError(error.message) };
    }

    seedAvatars((data ?? []) as unknown as { id: string; avatar_url?: string | null }[]);

    const people = ((data ?? []) as unknown as Record<string, unknown>[])
      .filter((p) => p.id !== uid)
      .map((p) => {
        const name = (p.full_name as string | null)?.trim() || 'Colleague';
        const jobTitle =
          (p.job_title as string | null)?.trim() || String(p.role ?? 'worker');
        const branchId = (p.branch_id as string | null) ?? null;
        const deptId = (p.dept_id as string | null) ?? null;
        return {
          id: p.id as string,
          name,
          initials: (p.initials as string | null)?.trim() || initialsFrom(name),
          role: String(p.role ?? 'worker'),
          jobTitle,
          branchId,
          branchName: (branchId && branchMap[branchId]) || branchId || '—',
          deptId,
          deptName: (deptId && deptMap[deptId]) || deptId || '—',
          email: (p.email as string | null) ?? null,
          active: p.active !== false,
          workMode: normalizeWorkMode(p.work_mode),
          avatarUrl: 'avatar_url' in p ? ((p.avatar_url as string | null) ?? null) : undefined,
        } satisfies OrgPerson;
      });

    return { people, live: true };
  }

  // Demo: HR/branch passes branchId → hrWorkers(); else all workers. Optional dept filter.
  let mockList =
    opts?.branchId != null && opts.branchId !== ''
      ? hrWorkers()
      : opts?.branchIds && opts.branchIds.length > 0
        ? workers.filter((w) => opts.branchIds!.includes(w.branchId))
        : workers;
  if (opts?.deptId) {
    mockList = mockList.filter((w) => w.deptId === opts.deptId);
  }

  return {
    people: mockList.map(workerToOrgPerson),
    live: false,
  };
}

export async function getOrgPerson(personId: string): Promise<{
  person: OrgPerson | null;
  live: boolean;
}> {
  if (!personId) return { person: null, live: false };

  if (supabaseConfigured && (await hasLiveSession())) {
    const me = await getMyProfile();
    // Names come from the caller's own org (same org as anyone they can open), fetched beside the person row.
    const [{ data: rawPerson, error }, branchMap, deptMap] = await Promise.all([
      (async () =>
        supabase
          .from('profiles')
          .select(
            await withAvatar('id, full_name, initials, role, job_title, branch_id, dept_id, email, active, org_id, work_mode'),
          )
          .eq('id', personId)
          .maybeSingle())(),
      me?.org_id ? loadBranchNameMap(me.org_id) : Promise.resolve({} as Record<string, string>),
      me?.org_id ? loadDeptNameMap(me.org_id) : Promise.resolve({} as Record<string, string>),
    ]);

    if (error || !rawPerson) {
      if (error) console.warn('getOrgPerson', error.message);
      return { person: null, live: true };
    }
    const data = rawPerson as unknown as Record<string, unknown>;

    seedAvatars([data as unknown as { id: string; avatar_url?: string | null }]);
    const name = (data.full_name as string | null)?.trim() || 'Colleague';
    const branchId = (data.branch_id as string | null) ?? null;
    const deptId = (data.dept_id as string | null) ?? null;

    return {
      person: {
        id: data.id as string,
        name,
        initials: (data.initials as string | null)?.trim() || initialsFrom(name),
        role: String(data.role ?? 'worker'),
        jobTitle:
          (data.job_title as string | null)?.trim() ||
          String(data.role ?? 'worker'),
        branchId,
        branchName: (branchId && branchMap[branchId]) || branchId || '—',
        deptId,
        deptName: (deptId && deptMap[deptId]) || deptId || '—',
        email: (data.email as string | null) ?? null,
        active: data.active !== false,
        workMode: normalizeWorkMode(data.work_mode),
        avatarUrl: 'avatar_url' in data ? ((data.avatar_url as string | null) ?? null) : undefined,
      },
      live: true,
    };
  }

  const w = getWorker(personId);
  return { person: w ? workerToOrgPerson(w) : null, live: false };
}

export async function listOrgBranches(): Promise<{
  branches: OrgBranch[];
  live: boolean;
  error?: string;
}> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    if (!profile?.org_id) return { branches: [], live: true };
    const { data, error } = await supabase
      .from('branches')
      .select('id, name')
      .eq('org_id', profile.org_id)
      .order('name', { ascending: true });
    if (error) {
      console.warn('listOrgBranches', error.message);
      return { branches: [], live: true, error: friendlyLoadError(error.message) };
    }
    return {
      branches: (data ?? []).map((b) => ({
        id: b.id as string,
        name: b.name as string,
      })),
      live: true,
    };
  }
  return {
    branches: mockBranches.map((b) => ({ id: b.id, name: b.name })),
    live: false,
  };
}

/**
 * Invite Branch picker rules (multi-branch org = 2+ rows in `branches`):
 * - 0–1 org branches: hide picker; auto-assign the only branch (or null).
 * - 2+ org branches: CEO/unscoped inviters see the full live list.
 * - HR/branch scoped to one home branch: hide/lock to that branch even if org is multi.
 * Departments belong to one branch (SQL 067 departments.branch_id); pickers filter them with deptsForBranch().
 */
export type InviteBranchContext = {
  /** Branches this inviter may assign on the invite. */
  branches: OrgBranch[];
  /** Show Branch chips when true (2+ selectable). */
  showPicker: boolean;
  defaultBranchId: string | null;
  /** Selection fixed to defaultBranchId (single-location or branch-scoped HR). */
  locked: boolean;
  live: boolean;
  /** How many branches the whole organisation has (Branch Manager role needs 2+). */
  orgBranchCount: number;
};

export async function resolveInviteBranchContext(): Promise<InviteBranchContext> {
  const [{ branches, live }, profile] = await Promise.all([
    listOrgBranches(),
    getMyProfile(),
  ]);
  return computeInviteBranchContext(branches, profile, live);
}

/** Pure part of resolveInviteBranchContext: lets a screen derive the picker rules from an already loaded (cached) branch list. */
export function computeInviteBranchContext(
  branches: OrgBranch[],
  profile: { role?: string | null; branch_id?: string | null } | null,
  live: boolean,
): InviteBranchContext {
  const role = (profile?.role ?? '').toLowerCase();
  const homeId = profile?.branch_id ?? null;
  const branchScoped = (role === 'hr' || role === 'branch') && !!homeId;

  let selectable = branches;
  if (branchScoped && homeId) {
    const mine = branches.filter((b) => b.id === homeId);
    selectable = mine.length > 0 ? mine : [{ id: homeId, name: 'My branch' }];
  }

  // Single-location org: never show picker
  if (branches.length <= 1) {
    return {
      branches: selectable.length ? selectable : branches,
      showPicker: false,
      defaultBranchId: branches[0]?.id ?? homeId ?? null,
      locked: true,
      live,
      orgBranchCount: branches.length,
    };
  }

  // Multi-branch but inviter only manages one → hide/lock
  if (selectable.length <= 1) {
    return {
      branches: selectable,
      showPicker: false,
      defaultBranchId: selectable[0]?.id ?? homeId ?? null,
      locked: true,
      live,
      orgBranchCount: branches.length,
    };
  }

  const defaultBranchId =
    (homeId && selectable.some((b) => b.id === homeId) ? homeId : null) ??
    selectable[0]?.id ??
    null;

  return {
    branches: selectable,
    showPicker: true,
    defaultBranchId,
    locked: false,
    live,
    orgBranchCount: branches.length,
  };
}

export async function listOrgDepartments(): Promise<{
  departments: OrgDepartment[];
  live: boolean;
  error?: string;
}> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const profile = await getMyProfile();
    if (!profile?.org_id) return { departments: [], live: true };
    const rows = await orgDepartments(profile.org_id);
    if (!rows) {
      return { departments: [], live: true, error: friendlyLoadError('Could not load departments') };
    }
    return { departments: rows, live: true };
  }
  return {
    departments: mockDepartments.map((d) => ({ id: d.id, name: d.name })),
    live: false,
  };
}

/** Demo-only sample titles. Never used for live (Supabase) sessions. */
const DEMO_JOB_TITLES = ['Cleaner', 'Accountant', 'Manager', 'Operations officer', 'Driver'];

/**
 * Job roles the org's CEO/HR created (org_roles table). Live orgs start empty — nothing is
 * pre-seeded and titles are NOT inferred from profiles/invites. Demo sessions get sample titles.
 */
export async function listOrgJobTitles(): Promise<{ titles: string[]; live: boolean }> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const { roles } = await listOrgRoles();
    return { titles: roles.map((r) => r.name), live: true };
  }
  return { titles: [...DEMO_JOB_TITLES], live: false };
}

/**
 * Shared guard for promote / transfer / remove: you cannot act on yourself or on the CEO
 * (the organisation must always keep its owner). The database enforces the same rules.
 */
async function guardPersonChange(
  personId: string,
  action: 'promote' | 'transfer' | 'remove',
): Promise<string | null> {
  const uid = await getAuthUserId();
  if (uid && uid === personId) {
    return action === 'remove'
      ? 'You cannot remove yourself.'
      : action === 'transfer'
        ? 'You cannot transfer yourself.'
        : 'You cannot change your own role.';
  }
  const { data } = await supabase.from('profiles').select('role').eq('id', personId).maybeSingle();
  if (data?.role === 'ceo') {
    return action === 'remove'
      ? 'The CEO cannot be removed.'
      : 'The CEO profile cannot be changed from here.';
  }
  return null;
}

/** Promote: set display job_title (and optionally app role enum). */
export async function promotePerson(input: {
  personId: string;
  jobTitle: string;
  appRole?: string;
  /** Required when appRole is 'hod': the department they will head (DB trigger 033 sets departments.hod_user_id). */
  deptId?: string | null;
}): Promise<PeopleWriteResult> {
  const title = input.jobTitle.trim();
  if (!input.personId || !title) {
    return { ok: false, usedLive: false, error: 'Missing person or title.' };
  }

  if (supabaseConfigured && (await hasLiveSession())) {
    const blocked = await guardPersonChange(input.personId, 'promote');
    if (blocked) return { ok: false, usedLive: true, error: blocked };
    if (input.appRole?.trim().toLowerCase() === 'ceo') {
      return { ok: false, usedLive: true, error: 'Only the organisation owner holds the CEO role.' };
    }
    const patch: Record<string, string> = { job_title: title };
    if (input.appRole?.trim()) {
      patch.role = input.appRole.trim().toLowerCase();
    }
    if (patch.role === 'hod') {
      if (!input.deptId) {
        return { ok: false, usedLive: true, error: 'Choose the department this HOD will head.' };
      }
      patch.dept_id = input.deptId;
    }
    const { error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', input.personId);
    if (error) return { ok: false, usedLive: true, error: error.message };
    return { ok: true, usedLive: true };
  }

  return { ok: true, usedLive: false };
}

/** Transfer: update branch_id and dept_id. */
export async function transferPerson(input: {
  personId: string;
  branchId: string;
  deptId: string;
  /** Optional: change the work mode (onsite | remote | hybrid) in the same step. */
  workMode?: WorkMode;
}): Promise<PeopleWriteResult> {
  if (!input.personId || !input.branchId || !input.deptId) {
    return { ok: false, usedLive: false, error: 'Missing destination.' };
  }

  if (supabaseConfigured && (await hasLiveSession())) {
    const blocked = await guardPersonChange(input.personId, 'transfer');
    if (blocked) return { ok: false, usedLive: true, error: blocked };
    // Transfers clear HOD / branch-manager links server-side (triggers 033 + 035).
    const { error } = await supabase
      .from('profiles')
      .update({
        branch_id: input.branchId,
        dept_id: input.deptId,
        ...(input.workMode ? { work_mode: input.workMode } : {}),
      })
      .eq('id', input.personId);
    if (error) return { ok: false, usedLive: true, error: error.message };
    return { ok: true, usedLive: true };
  }

  return { ok: true, usedLive: false };
}

/** Soft-remove: active=false, keep org_id / history. */
export async function removePerson(input: {
  personId: string;
  reason: string;
}): Promise<PeopleWriteResult> {
  const reason = input.reason.trim();
  if (!input.personId || !reason) {
    return { ok: false, usedLive: false, error: 'Reason required.' };
  }

  if (supabaseConfigured && (await hasLiveSession())) {
    const blocked = await guardPersonChange(input.personId, 'remove');
    if (blocked) return { ok: false, usedLive: true, error: blocked };
    // Triggers (033/035) clear HOD / branch-manager links, push tokens, group + General membership.
    const { error } = await supabase
      .from('profiles')
      .update({
        active: false,
        removed_at: new Date().toISOString(),
        removal_reason: reason,
      })
      .eq('id', input.personId);
    if (error) return { ok: false, usedLive: true, error: error.message };
    return { ok: true, usedLive: true };
  }

  return { ok: true, usedLive: false };
}

export type TeamManagerRole = 'hod' | 'branch' | 'state' | 'regional' | 'national' | 'ceo';

export { LEADERSHIP_DEPT_ID, LEADERSHIP_DEPT_NAME, leadershipRow, deptRowsFromPeople, deptFromDirectory, deptHeadText } from './deptRows';

export type TeamDeptRow = {
  id: string;
  name: string;
  hodName: string;
  /** Who heads it, ready to print: "HOD · Ada", "CEO · Ada" or "No HOD yet". */
  headLabel?: string;
  count: number;
  headcount: number;
};

export type TeamDirectory = {
  people: OrgPerson[];
  departments: TeamDeptRow[];
  /** Human-readable scope (dept name, branch name, state, region, or org). */
  scopeLabel: string;
  branchIds: string[];
  /** Live branches in scope (for regional chips). Empty in demo unless known. */
  branchChips: OrgBranch[];
  live: boolean;
  deptName: string | null;
  branchName: string | null;
  /** Set when the people query failed (people is then empty): show an error + Retry. */
  error?: string;
};

type BranchGeoRow = {
  id: string;
  name: string;
  state: string | null;
  region: string | null;
};

const loadOrgBranchesGeo = orgBranches;

/**
 * Resolve branch ids visible to a manager role from live `branches.state` / `branches.region`.
 * Does not invent geography: if state/region columns are null, falls back to home branch only
 * (national/CEO-style roles still get all org branches).
 */
export async function resolveScopeBranchIds(
  role: TeamManagerRole | 'hr' | 'worker',
  profile?: { org_id: string | null; branch_id: string | null } | null,
): Promise<{ branchIds: string[]; branches: OrgBranch[]; scopeLabel: string; live: boolean }> {
  if (supabaseConfigured && (await hasLiveSession())) {
    const me = profile ?? (await getMyProfile());
    if (!me?.org_id) {
      return { branchIds: [], branches: [], scopeLabel: 'Your org', live: true };
    }
    const rows = await loadOrgBranchesGeo(me.org_id);
    const homeId = me.branch_id;
    const home = homeId ? rows.find((b) => b.id === homeId) : undefined;

    if (role === 'ceo' || role === 'national') {
      return {
        branchIds: rows.map((b) => b.id),
        branches: rows.map((b) => ({ id: b.id, name: b.name })),
        scopeLabel: 'All locations',
        live: true,
      };
    }

    if (role === 'state') {
      if (home?.state) {
        const scoped = rows.filter(
          (b) => (b.state ?? '').trim().toLowerCase() === home.state!.trim().toLowerCase(),
        );
        return {
          branchIds: scoped.map((b) => b.id),
          branches: scoped.map((b) => ({ id: b.id, name: b.name })),
          scopeLabel: home.state,
          live: true,
        };
      }
      // No state column → do not invent multi-branch geography
      const one = home ? [home] : homeId ? [{ id: homeId, name: 'My branch', state: null, region: null }] : [];
      return {
        branchIds: one.map((b) => b.id),
        branches: one.map((b) => ({ id: b.id, name: b.name })),
        scopeLabel: home?.name ?? 'Your branch',
        live: true,
      };
    }

    if (role === 'regional') {
      if (home?.region) {
        const scoped = rows.filter(
          (b) => (b.region ?? '').trim().toLowerCase() === home.region!.trim().toLowerCase(),
        );
        return {
          branchIds: scoped.map((b) => b.id),
          branches: scoped.map((b) => ({ id: b.id, name: b.name })),
          scopeLabel: home.region,
          live: true,
        };
      }
      const one = home ? [home] : homeId ? [{ id: homeId, name: 'My branch', state: null, region: null }] : [];
      return {
        branchIds: one.map((b) => b.id),
        branches: one.map((b) => ({ id: b.id, name: b.name })),
        scopeLabel: home?.name ?? 'Your branch',
        live: true,
      };
    }

    // hod / branch / hr / worker → home branch
    const one = home
      ? [home]
      : homeId
        ? [{ id: homeId, name: 'My branch', state: null, region: null }]
        : [];
    return {
      branchIds: one.map((b) => b.id),
      branches: one.map((b) => ({ id: b.id, name: b.name })),
      scopeLabel: home?.name ?? 'Your location',
      live: true,
    };
  }

  // Demo fallbacks matching mock.ts fixtures
  if (role === 'national' || role === 'ceo') {
    return {
      branchIds: ['ikeja', 'lekki', 'ibadan'],
      branches: [
        { id: 'ikeja', name: 'Ikeja HQ' },
        { id: 'lekki', name: 'Lekki Depot' },
        { id: 'ibadan', name: 'Ibadan Hub' },
      ],
      scopeLabel: 'Nigeria',
      live: false,
    };
  }
  if (role === 'regional') {
    return {
      branchIds: ['ikeja', 'lekki', 'ibadan'],
      branches: [
        { id: 'ikeja', name: 'Ikeja HQ' },
        { id: 'lekki', name: 'Lekki Depot' },
        { id: 'ibadan', name: 'Ibadan Hub' },
      ],
      scopeLabel: 'South West',
      live: false,
    };
  }
  if (role === 'state') {
    return {
      branchIds: ['ikeja', 'lekki'],
      branches: [
        { id: 'ikeja', name: 'Ikeja HQ' },
        { id: 'lekki', name: 'Lekki Depot' },
      ],
      scopeLabel: 'Lagos',
      live: false,
    };
  }
  return {
    branchIds: ['ikeja'],
    branches: [{ id: 'ikeja', name: 'Ikeja HQ' }],
    scopeLabel: 'Ikeja HQ',
    live: false,
  };
}

/**
 * Manager team directory: live org people scoped by role.
 * - HOD → own department only
 * - Branch → own branch
 * - State / Regional → branches sharing live state/region with home branch (else home only)
 * - National / CEO → all org branches
 */
export async function loadTeamDirectory(
  role: TeamManagerRole,
  opts?: { branchFilter?: string | null },
): Promise<TeamDirectory> {
  const profile = await getMyProfile();
  const filtered = !!opts?.branchFilter && opts.branchFilter !== 'all';
  // Everything that does not depend on the scope result starts NOW, in parallel (was: scope -> dept -> people -> depts).
  const deptCatalogP = listOrgDepartments();
  const earlyPeopleP =
    (role === 'ceo' || role === 'national') && !filtered ? listOrgPeople({ scopeAll: true }) : null;
  const [scope, deptId] = await Promise.all([
    resolveScopeBranchIds(role, profile),
    role === 'hod' && profile ? resolveHodDeptId(profile) : Promise.resolve<string | null>(null),
  ]);
  let branchIds = scope.branchIds;
  let branchChips = scope.branches;
  let scopeLabel = scope.scopeLabel;

  if (opts?.branchFilter && opts.branchFilter !== 'all') {
    if (branchIds.includes(opts.branchFilter) || !scope.live) {
      branchIds = [opts.branchFilter];
      const hit = scope.branches.find((b) => b.id === opts.branchFilter);
      scopeLabel = hit?.name ?? opts.branchFilter;
    }
  }

  // Live managers without a resolvable scope must not see the whole org.
  if (scope.live && role !== 'hod' && branchIds.length === 0) {
    return {
      people: [],
      departments: [],
      scopeLabel: scopeLabel || 'Your location',
      branchIds: [],
      branchChips: scope.branches,
      live: true,
      deptName: null,
      branchName: null,
    };
  }
  if (scope.live && role === 'hod' && !deptId) {
    return {
      people: [],
      departments: [],
      scopeLabel: 'Your department',
      branchIds: branchIds,
      branchChips: scope.branches,
      live: true,
      deptName: null,
      branchName: null,
    };
  }

  const peopleOpts =
    role === 'hod'
      ? { deptId: deptId ?? undefined }
      : branchIds.length === 1
        ? { branchId: branchIds[0] }
        : { branchIds };

  const [{ people, live, error: peopleError }, { departments: deptCatalog }] = await Promise.all([
    earlyPeopleP ?? listOrgPeople(peopleOpts),
    deptCatalogP,
  ]);

  let scopedPeople = people;
  if (role === 'hod' && deptId) {
    scopedPeople = people.filter((p) => p.deptId === deptId);
  } else if (role !== 'hod' && branchIds.length > 0) {
    const set = new Set(branchIds);
    scopedPeople = people.filter((p) => p.branchId != null && set.has(p.branchId));
  }

  const departments = role === 'hod' ? [] : buildDeptRows(scopedPeople, deptCatalog, branchIds);

  let deptName: string | null = null;
  if (role === 'hod' && deptId) {
    deptName = deptCatalog.find((d) => d.id === deptId)?.name ?? scopedPeople[0]?.deptName ?? null;
    if (deptName) scopeLabel = deptName;
  }

  const branchName =
    branchIds.length === 1
      ? branchChips.find((b) => b.id === branchIds[0])?.name ?? scopedPeople[0]?.branchName ?? null
      : null;

  return {
    people: scopedPeople,
    departments,
    scopeLabel,
    branchIds,
    branchChips: scope.branches,
    live: live || scope.live,
    deptName,
    branchName,
    error: peopleError,
  };
}

/** One department cut out of an already-loaded team directory (pure: no network). */
/** People in one department within an already-resolved branch scope. */
export async function listTeamDeptPeople(
  role: TeamManagerRole,
  deptId: string,
  opts?: { branchFilter?: string | null },
): Promise<{ people: OrgPerson[]; deptName: string; live: boolean; scopeLabel: string; error?: string }> {
  return deptFromDirectory(await loadTeamDirectory(role, opts), deptId);
}

/**
 * CEO only (SQL 049 `reassign_branch_manager`): make someone the Branch Manager of a branch.
 * The previous Branch Manager is moved back to Worker (SQL 035 triggers); nothing else about them is lost.
 */
export async function reassignBranchManager(branchId: string, userId: string): Promise<PeopleWriteResult> {
  if (!branchId || !userId) return { ok: false, usedLive: false, error: 'Choose a person.' };
  if (!(supabaseConfigured && (await hasLiveSession()))) return { ok: true, usedLive: false };
  const { error } = await supabase.rpc('reassign_branch_manager', { p_branch_id: branchId, p_user: userId });
  if (error) {
    const missing = /reassign_branch_manager/i.test(error.message) && /(schema cache|does not exist|Could not find)/i.test(error.message);
    return {
      ok: false,
      usedLive: true,
      error: missing
        ? 'Changing a branch manager needs supabase/migrations/049_roles_invite_chain_branch_ops.sql. Run it in the Supabase SQL Editor.'
        : error.message,
    };
  }
  return { ok: true, usedLive: true };
}
