// Run: node --experimental-strip-types scripts/test-chat-list-model.mjs
import { buildChatRows, rowTitle, branchThreads, restrictedNote } from '../src/lib/chatListModel.ts';
import { activeMention, insertMention, collectMentions, splitMentions } from '../src/lib/chatMentions.ts';

let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n++; if (!cond) { failed++; console.error('FAIL', name, extra); } };
const T = (o) => ({ id: o.id, kind: o.kind, title: o.title ?? o.id, subtitle: '', unread: o.unread ?? 0, preview: '', at: '', messages: [], ...o });
const unreadOf = (t) => t.unread;
const heads = (rows) => rows.filter((r) => r.t === 'hdr').map((r) => r.title);
const ids = (rows) => rows.filter((r) => r.t === 'chat').map((r) => r.thread.id);

// E) nothing but General + a DM + a group
let rows = buildChatRows([T({ id: 'g', kind: 'general', title: 'General' }), T({ id: 'd1', kind: 'dm', lastAt: '2026-01-02' }), T({ id: 'gr', kind: 'group' })], { hasBranches: false, collapsed: {}, unreadOf });
check('E: headers', JSON.stringify(heads(rows)) === JSON.stringify(['Company', 'Groups', 'Direct messages']), JSON.stringify(heads(rows)));
check('E: order of chats', JSON.stringify(ids(rows)) === JSON.stringify(['g', 'gr', 'd1']));

// empty categories are hidden
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: false, collapsed: {}, unreadOf });
check('only Company when nothing else exists', JSON.stringify(heads(rows)) === JSON.stringify(['Company']));
check('no chats -> no rows', buildChatRows([], { hasBranches: false, collapsed: {}, unreadOf }).length === 0);

// A) one location with departments
const A = [T({ id: 'g', kind: 'general' }), T({ id: 'o', kind: 'department', title: 'Operations', deptName: 'Operations', lastAt: '2026-01-02' }), T({ id: 'f', kind: 'department', title: 'Finance', deptName: 'Finance', lastAt: '2026-01-03' }), T({ id: 'hr', kind: 'restricted', restrictedType: 'hr', title: 'HR' })];
rows = buildChatRows(A, { hasBranches: false, collapsed: {}, unreadOf });
check('A: Company then Departments, no branch section', JSON.stringify(heads(rows)) === JSON.stringify(['Company', 'Departments']), JSON.stringify(heads(rows)));
check('A: the old Management / HR chat is never listed (any role)', !ids(rows).includes('hr') && !ids(buildChatRows([T({ id: 'm', kind: 'restricted', restrictedType: 'management', pinned: true })], { hasBranches: false, collapsed: {}, unreadOf })).includes('m'));
check('A: General first, then departments by latest activity', JSON.stringify(ids(rows)) === JSON.stringify(['g', 'f', 'o']));
// single location whose chats still carry a branch id: no branch UI
rows = buildChatRows([T({ id: 'o', kind: 'department', title: 'Operations', branchId: 'b1', branchName: 'HQ' })], { hasBranches: false, collapsed: {}, unreadOf });
check('A: hasBranches=false never produces a branch header', !rows.some((r) => r.t === 'hdr' && r.kind === 'branch') && JSON.stringify(heads(rows)) === JSON.stringify(['Departments']));

// C) branches + departments
const C = [
  T({ id: 'g', kind: 'general' }),
  T({ id: 'bl', kind: 'branch', title: 'Lagos', branchId: 'l', branchName: 'Lagos' }),
  T({ id: 'blo', kind: 'department', title: 'Lagos Operations', branchId: 'l', branchName: 'Lagos', deptId: 'o', deptName: 'Operations', unread: 3 }),
  T({ id: 'blc', kind: 'department', title: 'Lagos Content', branchId: 'l', branchName: 'Lagos', deptId: 'c', deptName: 'Content' }),
  T({ id: 'ba', kind: 'branch', title: 'Abuja', branchId: 'a', branchName: 'Abuja' }),
  T({ id: 'bao', kind: 'department', title: 'Abuja Operations', branchId: 'a', branchName: 'Abuja', deptId: 'o', deptName: 'Operations' }),
  T({ id: 'x', kind: 'department', title: 'Roaming', deptName: 'Roaming' }),
];
rows = buildChatRows(C, { hasBranches: true, collapsed: {}, unreadOf });
check('C: sections = Company, Branches (one row per branch), shared departments only', JSON.stringify(heads(rows)) === JSON.stringify(['Company', 'Branches', 'Abuja', 'Lagos', 'Shared departments']), JSON.stringify(heads(rows)));
check('C: branch rows are drill-down rows; their chats are NOT listed in the main view', rows.filter((r) => r.t === 'hdr' && r.kind === 'branch').every((r) => r.drill && r.branchId) && !ids(rows).some((i) => ['bl', 'blo', 'blc', 'ba', 'bao'].includes(i)));
const lh = rows.find((r) => r.t === 'hdr' && r.title === 'Lagos');
check('C: Lagos row shows its unread and chat count', lh.unread === 3 && lh.count === 3);
check('C: nested row shows only the department name', rowTitle(C[2], true) === 'Operations' && rowTitle(C[1]) === 'Lagos General');
check('A: single-location department rows never show a branch name', rowTitle(C[2], false, false) === 'Operations');
check('C: a department with no branch goes under Shared departments', ids(rows).at(-1) === 'x');
// the branch screen: branch General first, then its departments
const bt = branchThreads(C, 'l');
check('branch screen: General first then departments, only this branch', bt.branchName === 'Lagos' && bt.general.id === 'bl' && bt.depts.map((t) => t.id).sort().join() === 'blc,blo');
check('branch screen: other branches never leak in', !bt.depts.some((t) => t.branchId !== 'l'));
check('no restricted note on normal chats', restrictedNote(T({ id: 'g', kind: 'general' })) === null);

// own location (CEO = HQ): its General + departments flat; every OTHER branch is only a row
rows = buildChatRows(C, { hasBranches: true, homeBranchId: 'l', collapsed: {}, unreadOf });
check('own location: Lagos listed flat (General + departments), Abuja only as a branch row', JSON.stringify(heads(rows)) === JSON.stringify(['Company', 'Lagos', 'Branches', 'Abuja']) && ['bl', 'blo', 'blc'].every((i) => ids(rows).includes(i)) && !ids(rows).some((i) => i === 'ba' || i === 'bao'), JSON.stringify(heads(rows)) + ids(rows));
check('CEO order: General, own location General, its departments, then other branches', JSON.stringify(ids(rows).slice(0, 3)) === JSON.stringify(['g', 'bl', 'blo']) || JSON.stringify(ids(rows).slice(0, 2)) === JSON.stringify(['g', 'bl']), JSON.stringify(ids(rows)));
check('own location: shared departments join the own-location list', ids(rows).includes('x'));
rows = buildChatRows([T({ id: 'g', kind: 'general' }), T({ id: 'bl', kind: 'branch', branchId: 'l', branchName: 'Lagos' })], { hasBranches: true, homeBranchId: 'l', collapsed: {}, unreadOf });
check('own location only: no empty Branches header', !heads(rows).includes('Branches'));

// D) department in one branch only: no phantom combos
rows = buildChatRows([T({ id: 'bf', kind: 'department', title: 'Ilorin Farm', branchId: 'i', branchName: 'Ilorin', deptName: 'Farm' })], { hasBranches: true, collapsed: {}, unreadOf });
check('D: only the branches that exist are listed (one drill row, no phantom department rows)', ids(rows).length === 0 && heads(rows).join() === 'Branches,Ilorin' && branchThreads([rows.length ? T({ id: 'bf', kind: 'department', branchId: 'i', branchName: 'Ilorin', deptName: 'Farm' }) : null].filter(Boolean), 'i').depts.length === 1);

// DMs: limit + hidden + archived
const dms = Array.from({ length: 14 }, (_, i) => T({ id: 'd' + i, kind: 'dm', lastAt: `2026-01-${String(i + 1).padStart(2, '0')}`, unread: i === 0 ? 1 : 0 }));
rows = buildChatRows(dms, { hasBranches: false, collapsed: {}, unreadOf });
check('DM limit 10 + unread always shown + "show more"', ids(rows).length === 11 && ids(rows).includes('d0') && rows.some((r) => r.t === 'more'), String(ids(rows).length));
rows = buildChatRows(dms, { hasBranches: false, collapsed: { 'sec:dm:all': true }, unreadOf });
check('DM show all', ids(rows).length === 14 && !rows.some((r) => r.t === 'more'));
rows = buildChatRows([T({ id: 'h', kind: 'dm', hidden: true }), T({ id: 's', kind: 'dm' })], { hasBranches: false, collapsed: {}, unreadOf });
check('hidden (archived) DMs are left out', JSON.stringify(ids(rows)) === JSON.stringify(['s']));
rows = buildChatRows([T({ id: 'h', kind: 'dm', hidden: true }), T({ id: 's', kind: 'dm' })], { hasBranches: false, collapsed: {}, unreadOf, showArchived: true });
check('... until "show archived"', ids(rows).length === 2);
rows = buildChatRows([T({ id: 'p', kind: 'dm', pinned: true, lastAt: '2020-01-01' }), T({ id: 'q', kind: 'dm', lastAt: '2026-01-01' })], { hasBranches: false, collapsed: {}, unreadOf });
check('pinned chat floats to the top of its section', ids(rows)[0] === 'p');
rows = buildChatRows([T({ id: 'a', kind: 'group', archived: true })], { hasBranches: false, collapsed: {}, unreadOf });
check('archived (system) chats are never listed', rows.length === 0);


// ---- 062: structure stays visible + single-location never shows branch wording
const W0 = { branchCount: 0, deptCount: 0 };
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: false, collapsed: {}, unreadOf, canManageOrg: true, workspace: W0 });
check('CEO of an org with no departments sees a hint (not a missing section)', rows.some((r) => r.t === 'hint' && r.cta === 'team') && heads(rows).includes('Departments'));
check('single-location hint never mentions branches', rows.filter((r) => r.t === 'hint').every((r) => !/branch/i.test(r.title + r.body)) && !heads(rows).some((h) => /branch/i.test(h)));
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: false, collapsed: {}, unreadOf, canManageOrg: false, workspace: W0 });
check('a worker gets no hint', !rows.some((r) => r.t === 'hint'));
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: false, collapsed: {}, unreadOf, canManageOrg: true, workspace: null });
check('unknown workspace (older server) -> no hint', !rows.some((r) => r.t === 'hint'));
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: true, collapsed: {}, unreadOf, canManageOrg: true, workspace: { branchCount: 2, deptCount: 0 } });
check('multi-branch CEO with no branch chat yet still sees a Branches section + hint', heads(rows).includes('Branches') && rows.some((r) => r.t === 'hint'));
rows = buildChatRows([T({ id: 'g', kind: 'general' })], { hasBranches: true, collapsed: {}, unreadOf, canManageOrg: false, workspace: null });
check('multi-branch worker: Branches header always present for a multi-branch company', heads(rows).includes('Branches'));
// General -> Branches -> departments under each branch -> tap department
rows = buildChatRows(C, { hasBranches: true, collapsed: {}, unreadOf });
const order = rows.filter((r) => r.t === 'hdr').map((r) => r.title);
check('multi-branch order: Company, Branches, each branch row, Shared departments (unassigned only)', order.join() === 'Company,Branches,Abuja,Lagos,Shared departments', order.join());
// pinned section
rows = buildChatRows([T({ id: 'g', kind: 'general', pinned: true }), T({ id: 'd', kind: 'dm', pinned: true }), T({ id: 'o', kind: 'department', title: 'Ops', pinned: true }), T({ id: 'e', kind: 'dm' })], { hasBranches: false, collapsed: {}, unreadOf });
check('pinned DMs/company chats float into PINNED, once (no duplicates); department chats stay in their section', heads(rows).join() === 'Pinned,Departments,Direct messages' && ids(rows).join() === 'd,g,o,e', heads(rows).join() + '|' + ids(rows).join());
// positions in a plain section
rows = buildChatRows([T({ id: 'a', kind: 'group', lastAt: '2026-02-01' }), T({ id: 'b', kind: 'group', lastAt: '2026-02-02' }), T({ id: 'c', kind: 'group', lastAt: '2026-02-03' })], { hasBranches: false, collapsed: {}, unreadOf });
check('card positions first/mid/last', rows.filter((r) => r.t === 'chat').map((r) => r.pos).join() === 'first,mid,last');
check('a collapsed plain section shows its unread', (() => { const r = buildChatRows([T({ id: 'a', kind: 'group', unread: 4 })], { hasBranches: false, collapsed: { 'sec:group': true }, unreadOf }); return r.length === 1 && r[0].unread === 4; })());

// mentions
check('typing @ma', JSON.stringify(activeMention('hello @ma')) === JSON.stringify({ query: 'ma', start: 6 }));
check('typing just @', activeMention('@')?.query === '' );
check('no mention in the middle of a word', activeMention('mail@ex') === null);
check('a space ends the mention', activeMention('hi @ma ') === null);
check('insert', insertMention('hello @ma', 6, 'Mary Jane') === 'hello @Mary Jane ');
const picked = [{ label: 'Mary Jane', userId: 'u1' }, { label: 'everyone', group: 'everyone' }, { label: 'Bob', userId: 'u2' }];
let got = collectMentions('hello @Mary Jane and @everyone!', picked);
got = collectMentions('Team meeting at 9 @all', [{ label: 'all', group: 'everyone' }]);
check('@all collects the everyone group', got.groups.join() === 'everyone');
got = collectMentions("hello @Mary Jane and @everyone!", picked);
check('collect users + groups', got.users.join() === 'u1' && got.groups.join() === 'everyone');
got = collectMentions('hello Mary Jane and @Bobby', picked);
check('deleted or partial mentions are not sent', got.users.length === 0 && got.groups.length === 0);
got = collectMentions('x@Bob', picked);
check('must start a word', got.users.length === 0);
const parts = splitMentions('hi @Mary Jane, see @everyone', ['Mary Jane', 'everyone']);
check('split for colouring', parts.filter((p) => p.mention).map((p) => p.text).join('|') === '@Mary Jane|@everyone', JSON.stringify(parts));
check('split without mentions', splitMentions('plain', ['Bob']).length === 1);

console.log(`${n - failed}/${n} checks passed`);
if (failed) process.exit(1);
