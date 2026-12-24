// Pure department-card helpers (no app imports, so node tests can load this file).
import type { OrgPerson, TeamDirectory, TeamDeptRow } from './people';

/** Virtual "department" for people with no department (CEO, HR/Admin, branch managers…), so nobody drops out of the Team tab. */
export const LEADERSHIP_DEPT_ID = '_leadership';
export const LEADERSHIP_DEPT_NAME = 'Leadership & Admin';


const hodLabel = (name?: string) => (name ? `HOD · ${name}` : 'No HOD yet');

/** The "Leadership & Admin" card for people who belong to no department (null when there are none). */
export function leadershipRow(members: OrgPerson[]): TeamDeptRow | null {
  if (members.length === 0) return null;
  const rank = (p: OrgPerson) => (p.role === 'ceo' ? 0 : p.role === 'hr' ? 1 : 2);
  const head = members.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))[0];
  const title = head.role === 'ceo' ? 'CEO' : head.role === 'hr' ? 'HR/Admin' : head.jobTitle || 'Lead';
  return {
    id: LEADERSHIP_DEPT_ID,
    name: LEADERSHIP_DEPT_NAME,
    hodName: head.name,
    headLabel: `${title} · ${head.name}`,
    count: members.length,
    headcount: members.length,
  };
}

/** Department cards (with a Leadership & Admin card for people without one) cut from a people list. */
export function deptRowsFromPeople(people: OrgPerson[], deptCatalog: CatalogDept[] = [], branchIds?: string[]): TeamDeptRow[] {
  return buildDeptRows(people, deptCatalog, branchIds);
}

type CatalogDept = { id: string; name: string; branchId?: string | null };

/**
 * Department cards for a scope. A department that belongs to a branch (SQL 067) shows ONLY in that branch, even while it is
 * still empty; a shared (no-branch) department shows wherever it has people.
 */
export function buildDeptRows(people: OrgPerson[], deptCatalog: CatalogDept[], branchIds?: string[]): TeamDeptRow[] {
  const inScope = new Set(branchIds ?? []);
  const byDept = new Map<string, OrgPerson[]>();
  for (const p of people) {
    const key = p.deptId || '_none';
    const arr = byDept.get(key) ?? [];
    arr.push(p);
    byDept.set(key, arr);
  }

  const rows: TeamDeptRow[] = [];
  const seen = new Set<string>();

  for (const d of deptCatalog) {
    const members = byDept.get(d.id) ?? [];
    // belongs to another branch and nobody from this scope is in it: not part of this view
    if (d.branchId && inScope.size > 0 && !inScope.has(d.branchId) && members.length === 0) continue;
    seen.add(d.id);
    const hod = members.find((m) => m.role === 'hod');
    rows.push({
      id: d.id,
      name: d.name,
      hodName: hod?.name ?? '—',
      headLabel: hodLabel(hod?.name),
      count: members.length,
      headcount: members.length,
      ...(d.branchId && inScope.has(d.branchId) ? { ownBranch: true } : {}),
    } as TeamDeptRow);
  }

  for (const [deptId, members] of byDept) {
    if (deptId === '_none' || seen.has(deptId)) continue;
    const hod = members.find((m) => m.role === 'hod');
    rows.push({
      id: deptId,
      name: members[0]?.deptName || deptId,
      hodName: hod?.name ?? '—',
      headLabel: hodLabel(hod?.name),
      count: members.length,
      headcount: members.length,
    });
  }

  // Prefer depts that have people; keep empty catalog depts only when nothing matched
  const withPeople = rows.filter((r) => r.count > 0 || (r as { ownBranch?: boolean }).ownBranch);
  const sorted = (withPeople.length > 0 ? withPeople : rows).sort((a, b) => a.name.localeCompare(b.name));
  const lead = leadershipRow(byDept.get('_none') ?? []);
  return lead ? [lead, ...sorted] : sorted;
}


export function deptFromDirectory(
  dir: TeamDirectory,
  deptId: string,
): { people: OrgPerson[]; deptName: string; live: boolean; scopeLabel: string; error?: string } {
  const isLead = deptId === LEADERSHIP_DEPT_ID;
  const people = dir.people.filter((p) => (isLead ? !p.deptId : p.deptId === deptId));
  const deptName = isLead
    ? LEADERSHIP_DEPT_NAME
    : dir.departments.find((d) => d.id === deptId)?.name ??
    people[0]?.deptName ??
    deptId;
  return { people, deptName, live: dir.live, scopeLabel: dir.scopeLabel, error: dir.error };
}



/** "HOD · Ada" / "CEO · Ada" / "No HOD yet" for a department card (works for live rows and demo rows). */
export function deptHeadText(d: { hodName: string; headLabel?: string }): string {
  return d.headLabel ?? (d.hodName && d.hodName !== '—' ? `HOD · ${d.hodName}` : 'No HOD yet');
}

