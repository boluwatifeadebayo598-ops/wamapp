import type { ChatThread } from '../data/mock';

/**
 * The Chats screen as a flat list of rows (header rows + chat rows), so one virtualised list can show everything.
 * Pure function: no React, no network; unit-tested in scripts/test-chat-list-model.mjs.
 *
 * Order (empty categories are simply left out, except the helpful hints for CEO / HR below):
 *   PINNED (pinned DMs / groups / General)  ·  COMPANY (General = the whole company)
 *   OWN LOCATION (2+ branches): the person's own branch (CEO = headquarters): its General chat + its departments, flat.
 *   BRANCHES (only when the company has 2+ branches): ONE row per OTHER branch; tapping it opens that branch's screen with
 *            the branch General chat + its department chats (see branchThreads). No other branch's departments up here.
 *   DEPARTMENTS (companies without branches; shared departments that belong to no branch)
 *   GROUPS  ·  DIRECT MESSAGES
 *
 * `hasBranches` is the server's flag (2+ real branches). When it is false NOTHING here may mention a branch.
 */

export type ChatRow =
  | {
      t: 'hdr';
      key: string;
      title: string;
      /** Number of chats in the section (shown small next to the title). */
      count: number;
      /** Collapsible sections carry the key that remembers their state. */
      collapseKey?: string;
      collapsed?: boolean;
      /** Unread inside a collapsed section. */
      unread?: number;
      kind: 'pinned' | 'company' | 'branches' | 'branch' | 'dept' | 'group' | 'dm';
      /** Branch cards only: accent colour index + people in the branch. */
      accent?: number;
      people?: number;
      /** Branch rows: tapping opens the branch screen (chats are not listed inline). */
      drill?: boolean;
      branchId?: string;
    }
  | {
      t: 'chat';
      key: string;
      thread: ChatThread;
      nested?: boolean;
      /** Branch cards: the colour of the card this row sits in. */
      accent?: number;
      /** Position inside its card, so the list can draw rounded corners. */
      pos: 'first' | 'mid' | 'last' | 'only';
    }
  | { t: 'more'; key: string; label: string; collapseKey: string }
  | { t: 'hint'; key: string; icon: 'business-outline' | 'layers-outline' | 'people-outline'; title: string; body: string; cta?: 'team' };

export type Workspace = { branchCount: number; deptCount: number };

export type BuildOptions = {
  hasBranches: boolean;
  /** collapseKey -> true when collapsed. Missing = the default for that section. */
  collapsed: Record<string, boolean>;
  showArchived?: boolean;
  unreadOf: (t: ChatThread) => number;
  /** How many DMs show before "Show more" (default 10). */
  dmLimit?: number;
  /** CEO / HR (people who can change the company structure): they get explanatory hints instead of missing sections. */
  canManageOrg?: boolean;
  /** Counts of real branches / departments (chat_workspace, SQL 062). Missing = unknown, no hints. */
  workspace?: Workspace | null;
  /** The person's own location (CEO = headquarters). Its chats are listed flat; every other branch is one drill row. */
  homeBranchId?: string | null;
  /** id -> accent index; defaults to a stable hash (see chatAccent). */
  accentOf?: (id: string) => number;
};

const byActivity = (a: ChatThread, b: ChatThread): number => {
  if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
  const ta = a.lastAt ? Date.parse(a.lastAt) : 0;
  const tb = b.lastAt ? Date.parse(b.lastAt) : 0;
  if (ta !== tb) return tb - ta;
  return a.title.localeCompare(b.title);
};

export const branchKey = (branchId: string) => `branch:${branchId}`;

/** Default for a section nobody has touched yet: branches with something unread are open; the rest are open too. */
export function defaultCollapsed(key: string, unread: number, branchCount: number): boolean {
  if (key.startsWith('branch:')) return unread <= 0 && branchCount > 3;
  return false;
}

const posOf = (i: number, n: number): 'first' | 'mid' | 'last' | 'only' => (n === 1 ? 'only' : i === 0 ? 'first' : i === n - 1 ? 'last' : 'mid');

function defaultAccent(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 6;
}

export function buildChatRows(threads: ChatThread[], opts: BuildOptions): ChatRow[] {
  const rows: ChatRow[] = [];
  const accentFor = opts.accentOf ?? defaultAccent;
  // the automatic Management / HR chats are gone (SQL 069); an old copy never shows, whatever the server sends
  const visible = threads.filter((t) => t.kind !== 'restricted' && !t.archived && (opts.showArchived || !t.hidden));
  const sum = (list: ChatThread[]) => list.reduce((n, t) => n + (t.muted ? 0 : opts.unreadOf(t)), 0);
  const isCollapsed = (key: string, unread: number, branchCount = 0) =>
    key in opts.collapsed ? !!opts.collapsed[key] : defaultCollapsed(key, unread, branchCount);

  /** A plain collapsible section whose chats sit together in one rounded card. */
  const section = (kind: 'pinned' | 'company' | 'dept' | 'group' | 'dm', title: string, list: ChatThread[], extra?: ChatRow[]) => {
    if (!list.length) return;
    const key = `sec:${kind}`;
    const collapsed = isCollapsed(key, 0);
    rows.push({ t: 'hdr', key: `h:${kind}`, title, count: list.length, collapseKey: key, collapsed, unread: collapsed ? sum(list) : undefined, kind });
    if (collapsed) return;
    list.forEach((t, i) => rows.push({ t: 'chat', key: `${kind}:${t.id}`, thread: t, pos: posOf(i, list.length) }));
    if (extra) rows.push(...extra);
  };

  // ---- pinned: pinned DMs / groups / General chats float to the top (branch + department chats stay in their cards)
  const pinnable = (t: ChatThread) => t.pinned && (t.kind === 'dm' || t.kind === 'group' || t.kind === 'general');
  const pinned = visible.filter(pinnable).sort(byActivity);
  const pinnedIds = new Set(pinned.map((t) => t.id));
  section('pinned', 'Pinned', pinned);

  // ---- company: General (the whole company)
  const company = visible.filter((t) => t.kind === 'general' && !pinnedIds.has(t.id)).sort(byActivity);
  section('company', 'Company', company);

  // ---- branches (never when the company has fewer than 2)
  const branchChats = visible.filter((t) => t.kind === 'branch');
  const deptChats = visible.filter((t) => t.kind === 'department');
  if (opts.hasBranches) {
    const ids = new Map<string, string>();
    for (const t of [...branchChats, ...deptChats]) {
      if (t.branchId) ids.set(t.branchId, t.branchName || (t.kind === 'branch' ? t.title : '') || ids.get(t.branchId) || 'Branch');
    }
    const home = opts.homeBranchId ?? null;
    // own location: General of the branch + its departments, flat (like a single-location company)
    if (home) {
      const own = [
        ...branchChats.filter((t) => t.branchId === home).sort(byActivity),
        ...deptChats.filter((t) => t.branchId === home || !t.branchId).sort(byActivity), // + shared (no-branch) departments
      ];
      const homeName = ids.get(home) || 'Your location';
      section('dept', homeName, own);
    }
    const branches = [...ids.entries()].filter(([id]) => id !== home).sort((a, b) => a[1].localeCompare(b[1]));
    if (branches.length > 0 || !home) rows.push({ t: 'hdr', key: 'h:branches', title: 'Branches', count: branches.length, kind: 'branches' });
    if (branches.length === 0 && opts.canManageOrg && !home) {
      rows.push({ t: 'hint', key: 'hint:branches', icon: 'business-outline', title: 'Branch chats will appear here', body: 'Each branch gets its own chat, with its departments inside, as soon as people are assigned to it.' });
    }
    for (const [bid, bname] of branches) {
      const mine = branchChats.filter((t) => t.branchId === bid).sort(byActivity);
      const depts = deptChats.filter((t) => t.branchId === bid).sort(byActivity);
      const all = [...mine, ...depts];
      const key = branchKey(bid);
      const unread = sum(all);
      const accent = accentFor(bid);
      const people = mine[0]?.memberCount;
      // one tappable row per branch; its chats live on the branch screen
      rows.push({ t: 'hdr', key: `h:${key}`, title: bname, count: all.length, unread, kind: 'branch', accent, people, drill: true, branchId: bid });
    }
  }

  // ---- departments (no branches, or departments that belong to no branch)
  const looseDepts = (opts.hasBranches ? (opts.homeBranchId ? [] : deptChats.filter((t) => !t.branchId)) : deptChats).sort(byActivity);
  if (looseDepts.length) {
    section('dept', opts.hasBranches ? 'Shared departments' : 'Departments', looseDepts);
  } else if (!opts.hasBranches && opts.canManageOrg && opts.workspace && opts.workspace.deptCount === 0) {
    rows.push({ t: 'hdr', key: 'h:dept', title: 'Departments', count: 0, kind: 'dept' });
    rows.push({ t: 'hint', key: 'hint:dept', icon: 'layers-outline', title: 'No departments yet', body: 'Add departments in your company setup and each one gets its own chat here automatically.', cta: 'team' });
  }

  // ---- groups
  section('group', 'Groups', visible.filter((t) => t.kind === 'group' && !pinnedIds.has(t.id)).sort(byActivity));

  // ---- direct messages
  const dms = visible.filter((t) => t.kind === 'dm' && !pinnedIds.has(t.id)).sort(byActivity);
  if (dms.length) {
    const limit = opts.dmLimit ?? 10;
    const showAll = !!opts.collapsed['sec:dm:all'];
    // unread / pinned DMs always show, even beyond the limit
    const shown = showAll ? dms : dms.filter((t, i) => i < limit || opts.unreadOf(t) > 0 || t.pinned);
    const more: ChatRow[] = !showAll && shown.length < dms.length ? [{ t: 'more', key: 'm:dm', label: `Show ${dms.length - shown.length} more`, collapseKey: 'sec:dm:all' }] : [];
    const key = 'sec:dm';
    const collapsed = isCollapsed(key, 0);
    rows.push({ t: 'hdr', key: 'h:dm', title: 'Direct messages', count: dms.length, collapseKey: key, collapsed, unread: collapsed ? sum(dms) : undefined, kind: 'dm' });
    if (!collapsed) {
      shown.forEach((t, i) => rows.push({ t: 'chat', key: `dm:${t.id}`, thread: t, pos: posOf(i, shown.length) }));
      rows.push(...more);
    }
  }
  return rows;
}

/**
 * Title shown on a row: department chats inside a branch card show just the department ("Content Management"), not
 * "Lagos Content Management". In a single-location company a department chat NEVER shows a branch name.
 */
export function rowTitle(t: ChatThread, nested?: boolean, hasBranches = true): string {
  if (t.kind === 'department' && t.deptName && (nested || !hasBranches || !t.branchId)) return t.deptName;
  if (t.kind === 'branch') return t.branchName ? `${t.branchName} General` : t.title;
  return t.title;
}

/**
 * What one branch screen lists: the branch General chat first, then that branch's department chats (A-Z by activity).
 * Pure; the same visibility rules as the main list (archived / hidden are left out).
 */
export function branchThreads(threads: ChatThread[], branchId: string): { branchName: string; general: ChatThread | null; depts: ChatThread[] } {
  const mine = threads.filter((t) => !t.archived && !t.hidden && t.branchId === branchId);
  const general = mine.filter((t) => t.kind === 'branch').sort(byActivity)[0] ?? null;
  const depts = mine.filter((t) => t.kind === 'department').sort(byActivity);
  const branchName = general?.branchName || mine.find((t) => t.branchName)?.branchName || general?.title || 'Branch';
  return { branchName, general, depts };
}

/** One line under Management / HR chats: who is in them. Other chats: null. */
export function restrictedNote(t: ChatThread): string | null {
  if (t.kind !== 'restricted') return null;
  if (t.restrictedType === 'management') return 'Private: CEO, Branch Managers and HR/Admin';
  if (t.restrictedType === 'hr') return 'Private: HR/Admin and CEO only';
  return null;
}
