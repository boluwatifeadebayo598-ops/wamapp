import { deptFromDirectory, loadTeamDirectory, type OrgPerson, type TeamDirectory, type TeamManagerRole } from '../lib/people';
import { teamDirKey } from '../lib/tabKeys';
import { useSwrFocus } from './useSwrFocus';

export type TeamDeptResult = {
  people: OrgPerson[];
  deptName: string;
  live: boolean;
  scopeLabel: string;
  error?: string;
};

/**
 * A department's people, cut from the SAME cached directory the Team tab already shows (and the app prefetches), so
 * tapping a department paints on the very first frame. The directory is refreshed in the background on focus.
 * `onResult` runs with the cached cut first (cached = true) and then with the live one (cached = false).
 */
export function useTeamDept(opts: {
  role: TeamManagerRole;
  deptId: string;
  branchFilter?: string | null;
  tick?: number;
  onResult: (res: TeamDeptResult, cached: boolean) => void;
}): { loading: boolean } {
  const { role, deptId, branchFilter, tick, onResult } = opts;
  const filter = branchFilter && branchFilter !== 'all' ? branchFilter : null;
  return useSwrFocus<TeamDirectory>({
    key: teamDirKey(role, filter),
    load: () => loadTeamDirectory(role, filter ? { branchFilter: filter } : undefined),
    tick,
    onData: (dir, cached) => onResult(deptFromDirectory(dir, deptId), cached),
  });
}
