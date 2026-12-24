/**
 * Browsing the team work log the way an organisation is built: branch -> department -> person -> their entries.
 * One location (or one department) skips straight to the next level. Pure functions, no network: the screen feeds them
 * the people the database lets me read and the entries already loaded, so every step is instant.
 */
export type BrowsePerson = {
  id: string;
  name: string;
  initials: string;
  role: string | null;
  branchId: string | null;
  deptId: string | null;
};
export type BrowseEntry = { userId: string; minutes: number | null };
export type BrowseCatalog = { branches: Record<string, string>; depts: Record<string, string> };

/** What has been chosen so far. undefined = not chosen yet. The key '_none' means "no branch" / "no department". */
export type BrowsePath = { branchKey?: string; deptKey?: string; userId?: string };
export type BrowseLevel = 'branch' | 'dept' | 'person' | 'entries';

export type BrowseNode = {
  key: string;
  title: string;
  /** e.g. "12 people · 30 entries · 14h" */
  subtitle: string;
  people: number;
  entries: number;
  minutes: number;
  /** only on person rows */
  person?: BrowsePerson;
};

const NONE = '_none';
export const branchKeyOf = (p: BrowsePerson) => p.branchId ?? NONE;
export const deptKeyOf = (p: BrowsePerson) => p.deptId ?? NONE;

export function hoursLabel(minutes: number): string {
  if (minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

function stats(people: BrowsePerson[], entries: BrowseEntry[]) {
  const ids = new Set(people.map((p) => p.id));
  let n = 0;
  let minutes = 0;
  for (const e of entries) {
    if (!ids.has(e.userId)) continue;
    n += 1;
    minutes += e.minutes ?? 0;
  }
  return { entries: n, minutes };
}

function subtitle(people: number, entries: number, minutes: number, showPeople = true): string {
  const parts: string[] = [];
  if (showPeople) parts.push(`${people} ${people === 1 ? 'person' : 'people'}`);
  parts.push(entries === 0 ? 'no entries' : `${entries} ${entries === 1 ? 'entry' : 'entries'}`);
  const h = hoursLabel(minutes);
  if (h) parts.push(h);
  return parts.join(' · ');
}

const distinct = (xs: string[]) => [...new Set(xs)];
const byTitle = (a: BrowseNode, b: BrowseNode) => (a.key === NONE ? 1 : b.key === NONE ? -1 : a.title.localeCompare(b.title));

/** Which level is on screen for this path, and the people inside the chosen branch / department. */
export function resolveBrowse(people: BrowsePerson[], path: BrowsePath) {
  const branches = distinct(people.map(branchKeyOf));
  const branchKey = path.branchKey ?? (branches.length <= 1 ? branches[0] : undefined);
  const inBranch = branchKey === undefined ? people : people.filter((p) => branchKeyOf(p) === branchKey);
  const depts = distinct(inBranch.map(deptKeyOf));
  const deptKey = path.deptKey ?? (branchKey !== undefined && depts.length <= 1 ? depts[0] : undefined);
  const scope = deptKey === undefined ? inBranch : inBranch.filter((p) => deptKeyOf(p) === deptKey);
  let level: BrowseLevel;
  if (path.userId) level = 'entries';
  else if (branchKey === undefined) level = 'branch';
  else if (deptKey === undefined) level = 'dept';
  else level = 'person';
  return { level, branchKey, deptKey, scope, multiBranch: branches.length > 1, multiDept: depts.length > 1 };
}

export function browseNodes(people: BrowsePerson[], entries: BrowseEntry[], catalog: BrowseCatalog, path: BrowsePath): BrowseNode[] {
  const r = resolveBrowse(people, path);
  if (r.level === 'branch') {
    return distinct(people.map(branchKeyOf))
      .map((k) => {
        const group = people.filter((p) => branchKeyOf(p) === k);
        const s = stats(group, entries);
        return { key: k, title: k === NONE ? 'Head office' : catalog.branches[k] ?? 'Branch', subtitle: subtitle(group.length, s.entries, s.minutes), people: group.length, ...s };
      })
      .sort(byTitle);
  }
  if (r.level === 'dept') {
    const inBranch = r.branchKey === undefined ? people : people.filter((p) => branchKeyOf(p) === r.branchKey);
    return distinct(inBranch.map(deptKeyOf))
      .map((k) => {
        const group = inBranch.filter((p) => deptKeyOf(p) === k);
        const s = stats(group, entries);
        return { key: k, title: k === NONE ? 'No department' : catalog.depts[k] ?? 'Department', subtitle: subtitle(group.length, s.entries, s.minutes), people: group.length, ...s };
      })
      .sort(byTitle);
  }
  if (r.level === 'person') {
    return r.scope
      .map((p) => {
        const s = stats([p], entries);
        return { key: p.id, title: p.name, subtitle: subtitle(1, s.entries, s.minutes, false), people: 1, ...s, person: p };
      })
      .sort((a, b) => b.entries - a.entries || a.title.localeCompare(b.title));
  }
  return [];
}

/** Title of each step already taken, for the breadcrumb ("Lagos › Operations › Ada"). */
export function breadcrumb(people: BrowsePerson[], catalog: BrowseCatalog, path: BrowsePath): string[] {
  const out: string[] = [];
  const r = resolveBrowse(people, path);
  if (r.multiBranch && r.branchKey !== undefined) out.push(r.branchKey === NONE ? 'Head office' : catalog.branches[r.branchKey] ?? 'Branch');
  if (r.multiDept && r.deptKey !== undefined) out.push(r.deptKey === NONE ? 'No department' : catalog.depts[r.deptKey] ?? 'Department');
  if (path.userId) out.push(people.find((p) => p.id === path.userId)?.name ?? 'Person');
  return out;
}

/** One step back. Steps the screen skipped (a single branch or department) are skipped on the way back too. */
export function stepBack(people: BrowsePerson[], path: BrowsePath): BrowsePath | null {
  const r = resolveBrowse(people, path);
  if (path.userId) return { branchKey: path.branchKey, deptKey: path.deptKey };
  if (r.level === 'person' && r.multiDept) return { branchKey: path.branchKey };
  if ((r.level === 'person' || r.level === 'dept') && r.multiBranch) return {};
  return null; // already at the top: leave the screen
}
