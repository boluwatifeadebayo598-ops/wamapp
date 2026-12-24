import { getMyProfile, type Profile } from './session';

/**
 * Client mirror of the database rule `can_see_profile` (supabase/migrations/035_linkage_fixes.sql).
 * RLS is the real gate; this keeps lists correct (and tight) even before 035 is applied.
 *
 *   ceo / national  → whole organisation
 *   hr / branch     → same branch (no branch = only other people with no branch)
 *   state / regional→ branches that share the manager's state / region
 *   hod             → same department
 *   worker          → only themselves
 */
export type ScopeCtx = {
  role: string;
  userId: string;
  branchId: string | null;
  deptId: string | null;
  /** Branch ids covered by a state / regional manager (null for other roles). */
  geoBranchIds: string[] | null;
};

export async function loadScopeCtx(profile?: Profile | null): Promise<ScopeCtx | null> {
  const me = profile ?? (await getMyProfile());
  if (!me) return null;
  let geoBranchIds: string[] | null = null;
  if (me.role === 'state' || me.role === 'regional') {
    // Lazy import: people.ts imports session; avoid a module cycle at load time.
    const { resolveScopeBranchIds } = await import('./people');
    const scope = await resolveScopeBranchIds(me.role, me);
    geoBranchIds = scope.branchIds;
  }
  return {
    role: me.role,
    userId: me.id,
    branchId: me.branch_id ?? null,
    deptId: me.dept_id ?? null,
    geoBranchIds,
  };
}

export function personInScope(
  ctx: ScopeCtx | null,
  target: { id?: string | null; branchId?: string | null; deptId?: string | null },
): boolean {
  if (!ctx) return false;
  if (target.id && target.id === ctx.userId) return true;
  const branch = target.branchId ?? null;
  switch (ctx.role) {
    case 'ceo':
    case 'national':
      return true;
    case 'hr':
    case 'branch':
      return branch === ctx.branchId;
    case 'state':
    case 'regional':
      return branch != null && (ctx.geoBranchIds ?? []).includes(branch);
    case 'hod':
      return ctx.deptId != null && (target.deptId ?? null) === ctx.deptId;
    default:
      return false;
  }
}
