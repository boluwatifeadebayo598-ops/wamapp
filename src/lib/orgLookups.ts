import { supabase } from './supabase';
import { swrEpoch } from '../utils/swrCache';
import { catalogWriteCount } from './orgCatalogStore';

/**
 * Branch and department lists of an org are needed by almost every list / detail screen (to turn ids into names, to
 * resolve a manager's scope). They used to be re-queried by each loader, one after another. Now each is fetched once
 * (in parallel with whatever else the screen loads) and reused until the app writes something (swrEpoch changes)
 * or 30 s pass. Concurrent callers share the same in-flight request.
 */
export type BranchGeo = { id: string; name: string; state: string | null; region: string | null };
export type DeptRow = { id: string; name: string; /** SQL 067: the one branch it belongs to (null/undefined = shared) */ branchId?: string | null };

const TTL_MS = 30_000;
type Memo<T> = { orgId: string; at: number; epoch: number; writes: number; p: Promise<T> };
let branchesMemo: Memo<BranchGeo[]> | null = null;
let deptsMemo: Memo<DeptRow[] | null> | null = null;

function fresh<T>(m: Memo<T> | null, orgId: string): m is Memo<T> {
  // `writes` changes whenever a department / role / branch was created, renamed or deleted (orgCatalogStore)
  return !!m && m.orgId === orgId && m.epoch === swrEpoch() && m.writes === catalogWriteCount() && Date.now() - m.at < TTL_MS;
}

export function clearOrgLookups(): void {
  branchesMemo = null;
  deptsMemo = null;
}

/** All branches of the org (id, name, state, region), ordered by name. [] on error (never throws). */
export function orgBranches(orgId: string): Promise<BranchGeo[]> {
  if (fresh(branchesMemo, orgId)) return branchesMemo.p;
  const p = (async () => {
    const { data, error } = await supabase
      .from('branches')
      .select('id, name, state, region')
      .eq('org_id', orgId)
      .order('name', { ascending: true });
    if (error) {
      console.warn('orgBranches', error.message);
      branchesMemo = null;
      return [];
    }
    return (data ?? []).map((b) => ({
      id: b.id as string,
      name: b.name as string,
      state: (b.state as string | null) ?? null,
      region: (b.region as string | null) ?? null,
    }));
  })();
  branchesMemo = { orgId, at: Date.now(), epoch: swrEpoch(), writes: catalogWriteCount(), p };
  return p;
}

export async function orgBranchNameMap(orgId: string): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const b of await orgBranches(orgId)) map[b.id] = b.name;
  return map;
}

/** All departments of the org ordered by name; null when the query failed (callers show an error). */
export function orgDepartments(orgId: string): Promise<DeptRow[] | null> {
  if (fresh(deptsMemo, orgId)) return deptsMemo.p;
  const p = (async () => {
    let res = await supabase
      .from('departments')
      .select('id, name, branch_id')
      .eq('org_id', orgId)
      .order('name', { ascending: true });
    if (res.error && /branch_id/i.test(res.error.message)) {
      // 067 not applied yet: departments are org-wide
      res = (await supabase.from('departments').select('id, name').eq('org_id', orgId).order('name', { ascending: true })) as typeof res;
    }
    if (res.error) {
      console.warn('orgDepartments', res.error.message);
      deptsMemo = null;
      return null;
    }
    return (res.data ?? []).map((d) => ({
      id: (d as { id: string }).id,
      name: (d as { name: string }).name,
      branchId: ((d as { branch_id?: string | null }).branch_id ?? null) as string | null,
    }));
  })();
  deptsMemo = { orgId, at: Date.now(), epoch: swrEpoch(), writes: catalogWriteCount(), p };
  return p;
}

export async function orgDeptNameMap(orgId: string): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const d of (await orgDepartments(orgId)) ?? []) map[d.id] = d.name;
  return map;
}
