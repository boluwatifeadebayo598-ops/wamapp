import { supabase, supabaseConfigured } from './supabase';
import { catalogAdded } from './orgCatalogStore';
import { noteBranchesChanged } from './orgInfo';
import { getMyProfile, hasLiveSession } from './session';
import { friendlyLoadError } from './loadError';

export type StructureWriteResult = {
  ok: boolean;
  usedLive: boolean;
  error?: string;
  id?: string;
};

function slugify(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return s.length >= 2 ? s : `b-${Date.now().toString(36)}`;
}

export async function createBranchLive(input: {
  name: string;
  country: string;
  lat?: number | null;
  lng?: number | null;
  radius_m?: number;
  city?: string;
  address?: string;
  /** Used by State managers' scope (all branches sharing this state). */
  state?: string;
  /** Used by Regional managers' scope (all branches sharing this region). */
  region?: string;
}): Promise<StructureWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, id: slugify(input.name) };
  }
  const profile = await getMyProfile();
  if (!profile?.org_id) {
    return { ok: false, usedLive: true, error: 'No org on profile.' };
  }

  // branches.id is a GLOBAL text key (not per-org): another organisation may already own the slug,
  // and RLS hides it from us — so insert, and on a key clash retry with a unique suffix.
  const base = slugify(input.name);
  const row = {
    org_id: profile.org_id,
    name: input.name.trim(),
    country: input.country.trim() || 'Nigeria',
    city: input.city?.trim() || null,
    address: input.address?.trim() || null,
    state: input.state?.trim() || null,
    region: input.region?.trim() || null,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    radius_m: input.radius_m ?? 200,
  };
  let lastError = '';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const id = attempt === 0 ? base : `${base}-${uniqueSuffix()}`;
    const { error } = await supabase.from('branches').insert({ id, ...row });
    if (!error) {
      noteBranchesChanged();
      return { ok: true, usedLive: true, id };
    }
    lastError = error.message;
    if (error.code !== '23505') break;
  }
  return { ok: false, usedLive: true, error: lastError };
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36).slice(-3)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function updateBranchDetailsLive(input: {
  branchId: string;
  address?: string | null;
  city?: string | null;
  name?: string | null;
  state?: string | null;
  region?: string | null;
}): Promise<StructureWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, id: input.branchId };
  }
  const patch: Record<string, string | null> = {};
  if (input.address !== undefined) patch.address = input.address?.trim() || null;
  if (input.city !== undefined) patch.city = input.city?.trim() || null;
  if (input.name !== undefined) patch.name = input.name?.trim() || null;
  if (input.state !== undefined) patch.state = input.state?.trim() || null;
  if (input.region !== undefined) patch.region = input.region?.trim() || null;
  if (!Object.keys(patch).length) {
    return { ok: true, usedLive: true, id: input.branchId };
  }
  const { error } = await supabase.from('branches').update(patch).eq('id', input.branchId);
  if (error) return { ok: false, usedLive: true, error: error.message };
  return { ok: true, usedLive: true, id: input.branchId };
}

export async function updateBranchCoordsLive(input: {
  branchId: string;
  lat: number;
  lng: number;
  radius_m?: number;
}): Promise<StructureWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, id: input.branchId };
  }

  const patch: Record<string, number> = {
    lat: input.lat,
    lng: input.lng,
  };
  if (input.radius_m != null) patch.radius_m = input.radius_m;

  const { error } = await supabase
    .from('branches')
    .update(patch)
    .eq('id', input.branchId);

  if (error) {
    return { ok: false, usedLive: true, error: error.message };
  }
  return { ok: true, usedLive: true, id: input.branchId };
}

export async function createDepartmentLive(input: {
  name: string;
  hodLabel?: string;
}): Promise<StructureWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, id: slugify(input.name) };
  }
  const profile = await getMyProfile();
  if (!profile?.org_id) {
    return { ok: false, usedLive: true, error: 'No org on profile.' };
  }

  // departments.id is also a global key: insert and retry with a suffix on a clash.
  const base = slugify(input.name);
  let lastError = '';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const id = attempt === 0 ? base : `${base}-${uniqueSuffix()}`;
    const { error } = await supabase.from('departments').insert({
      id,
      org_id: profile.org_id,
      name: input.name.trim(),
      hod_label: input.hodLabel?.trim() || null,
    });
    if (!error) {
      catalogAdded('depts', { id, name: input.name.trim() }); // pickers show it at once
      return { ok: true, usedLive: true, id };
    }
    lastError = error.message;
    if (error.code !== '23505') break;
  }
  return { ok: false, usedLive: true, error: lastError };
}


export type LocationBranch = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
  state: string | null;
  region: string | null;
  /** profiles.id of the branch manager (branches.manager_user_id, migration 035). */
  managerUserId: string | null;
  /** Display name of the branch manager, when linked. */
  managerName: string | null;
};

type BranchRow = Record<string, unknown>;

const BRANCH_COLS = 'id, name, country, city, address, lat, lng, radius_m, state, region';

/** Fetch branch rows; manager_user_id only exists after 035, so retry without it. */
async function fetchBranchRows(
  build: (cols: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<{ rows: BranchRow[]; error?: string }> {
  let res = await build(`${BRANCH_COLS}, manager_user_id`);
  if (res.error) res = await build(BRANCH_COLS);
  if (res.error) return { rows: [], error: res.error.message };
  const d = res.data;
  return { rows: (Array.isArray(d) ? d : d ? [d] : []) as BranchRow[] };
}

async function managerNames(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await supabase.from('profiles').select('id, full_name').in('id', unique);
  const map: Record<string, string> = {};
  for (const p of data ?? []) {
    map[p.id as string] = (p.full_name as string | null)?.trim() || 'Manager';
  }
  return map;
}

function toLocationBranch(b: BranchRow, names: Record<string, string>): LocationBranch {
  const mid = (b.manager_user_id as string | null | undefined) ?? null;
  return {
    id: b.id as string,
    name: b.name as string,
    country: (b.country as string | null) ?? null,
    city: (b.city as string | null) ?? null,
    address: (b.address as string | null) ?? null,
    lat: b.lat == null ? null : Number(b.lat),
    lng: b.lng == null ? null : Number(b.lng),
    radius_m: b.radius_m == null ? null : Number(b.radius_m),
    state: (b.state as string | null) ?? null,
    region: (b.region as string | null) ?? null,
    managerUserId: mid,
    managerName: mid ? names[mid] ?? null : null,
  };
}

/** Live branch list with coords for Location settings. Demo returns null. */
export async function listBranchesForLocations(): Promise<{
  branches: LocationBranch[];
  live: boolean;
  error?: string;
}> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { branches: [], live: false };
  }
  const profile = await getMyProfile();
  if (!profile?.org_id) return { branches: [], live: true };

  const { rows, error } = await fetchBranchRows((cols) =>
    supabase
      .from('branches')
      .select(cols)
      .eq('org_id', profile.org_id as string)
      .order('name', { ascending: true }),
  );
  if (error) {
    console.warn('listBranchesForLocations', error);
    return { branches: [], live: true, error: friendlyLoadError(error) };
  }
  const names = await managerNames(rows.map((r) => (r.manager_user_id as string) ?? ''));
  return { branches: rows.map((r) => toLocationBranch(r, names)), live: true };
}

export async function getBranchForLocation(branchId: string): Promise<{
  branch: LocationBranch | null;
  live: boolean;
}> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { branch: null, live: false };
  }
  const { rows, error } = await fetchBranchRows((cols) =>
    supabase.from('branches').select(cols).eq('id', branchId).limit(1),
  );
  if (error) {
    console.warn('getBranchForLocation', error);
    return { branch: null, live: true };
  }
  if (!rows.length) return { branch: null, live: true };
  const names = await managerNames([(rows[0].manager_user_id as string) ?? '']);
  return { branch: toLocationBranch(rows[0], names), live: true };
}

export type BranchManagerCandidate = { id: string; name: string; role: string };

/** Active people who can be named manager of this branch (already there, or not yet placed anywhere). */
export async function listBranchManagerCandidates(branchId: string): Promise<BranchManagerCandidate[]> {
  if (!supabaseConfigured || !(await hasLiveSession())) return [];
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, branch_id')
    .eq('org_id', profile.org_id)
    .eq('active', true)
    .in('role', ['worker', 'branch', 'hr'])
    .or(`branch_id.eq.${branchId},branch_id.is.null`)
    .order('full_name', { ascending: true });
  if (error) {
    console.warn('listBranchManagerCandidates', error.message);
    return [];
  }
  return (data ?? []).map((p) => ({
    id: p.id as string,
    name: (p.full_name as string | null)?.trim() || 'Colleague',
    role: String(p.role ?? 'worker'),
  }));
}

/**
 * Name (or clear) the manager of a branch. Needs migration 035: triggers keep the person's profile
 * (role = branch, branch_id) and branches.manager_user_id in sync; the replaced manager steps back to worker.
 */
export async function setBranchManagerLive(input: {
  branchId: string;
  managerUserId: string | null;
}): Promise<StructureWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: true, usedLive: false, id: input.branchId };
  }
  const { error } = await supabase
    .from('branches')
    .update({ manager_user_id: input.managerUserId })
    .eq('id', input.branchId);
  if (error) {
    const missing = /manager_user_id|schema cache|column/i.test(error.message);
    return {
      ok: false,
      usedLive: true,
      error: missing
        ? 'Branch managers need supabase/migrations/035_linkage_fixes.sql to be run first.'
        : error.message,
    };
  }
  return { ok: true, usedLive: true, id: input.branchId };
}
