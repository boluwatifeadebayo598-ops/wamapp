// Run: node --experimental-strip-types scripts/test-org-catalog.mjs
// The shared store behind every roles / departments / branches picker (src/lib/orgCatalogStore.ts): cache-first, patched at once
// after a create, invalidated (-> refetch) after any write, never stale for a picker that was opened before the data existed.
import * as S from '../src/lib/orgCatalogStore.ts';

let n = 0, failed = 0;
function check(name, cond, extra = '') { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name} ${extra}`); } }
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
const names = (kind) => (S.peekCatalog(kind)?.items ?? []).map((i) => i.name);
const tick = () => new Promise((r) => setTimeout(r, 0));

// A fake "server": the rows that exist in the database right now.
const db = { roles: [], depts: [], branches: [{ id: 'hq', name: 'HQ' }] };
let calls = { roles: 0, depts: 0, branches: 0 };
const fetcher = (kind, opts = {}) => async () => {
  calls[kind] += 1;
  if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
  if (opts.fail) return { items: [], live: true, error: 'network down' };
  return { items: db[kind].map((x) => ({ ...x })), live: true };
};
const events = [];
S.subscribeCatalog((e) => events.push(e));

// ---------- 1. the live bug: lists cached EMPTY before the data existed (picker opened first, stays mounted)
S.setCatalogOrg('org-1');
await S.refreshCatalogKind('roles', fetcher('roles'));
await S.refreshCatalogKind('depts', fetcher('depts'));
eq('cached empty lists: roles', names('roles'), []);
eq('cached empty lists: depts', names('depts'), []);
check('empty but loaded = a cached list (picker is ready, no spinner)', S.peekCatalog('roles') !== null && S.peekCatalog('roles').live === true);
check('a fresh load is not stale', S.peekCatalog('roles').stale === false);

// user goes to Create department / Create role (app writes) -> the picker must see them with NO manual reload
db.depts.push({ id: 'media-1', name: 'Media' }, { id: 'sparkles-1', name: 'Sparkles' });
db.roles.push({ id: 'r1', name: 'Content Writer' }, { id: 'r2', name: 'Project Manager' });
const before = S.catalogSnapshot();
S.catalogAdded('depts', { id: 'media-1', name: 'Media' });
S.catalogAdded('depts', { id: 'sparkles-1', name: 'Sparkles' });
S.catalogAdded('roles', { id: 'r1', name: 'Content Writer' });
S.catalogAdded('roles', { id: 'r2', name: 'Project Manager' });
eq('optimistic: departments visible at once (before any refetch)', names('depts'), ['Media', 'Sparkles']);
eq('optimistic: roles visible at once', names('roles'), ['Content Writer', 'Project Manager']);
check('... and still marked stale so a refetch confirms', S.peekCatalog('depts').stale && S.peekCatalog('roles').stale);
check('subscribers (useSyncExternalStore) were notified', S.catalogSnapshot() > before);
check('an "invalidate" event was emitted for depts and roles (mounted pickers refetch on it)',
  events.some((e) => e.type === 'invalidate' && e.kinds.includes('depts')) && events.some((e) => e.type === 'invalidate' && e.kinds.includes('roles')));
await S.refreshCatalogKind('depts', fetcher('depts'));
await S.refreshCatalogKind('roles', fetcher('roles'));
eq('after the refetch: departments from the server', names('depts'), ['Media', 'Sparkles']);
check('... no longer stale', S.peekCatalog('depts').stale === false && S.peekCatalog('roles').stale === false);

// ---------- 2. duplicates / ordering
S.catalogAdded('depts', { id: 'media-1', name: 'Media' });
eq('adding the same id twice does not duplicate', names('depts'), ['Media', 'Sparkles']);
S.catalogAdded('depts', { id: 'a-1', name: 'accounts' });
eq('sorted by name, case-insensitive', names('depts'), ['accounts', 'Media', 'Sparkles']);
S.catalogRenamed('depts', 'a-1', 'Zeta');
eq('rename is shown at once', names('depts'), ['Media', 'Sparkles', 'Zeta']);
S.catalogRemoved('depts', 'a-1');
eq('delete is shown at once', names('depts'), ['Media', 'Sparkles']);
check('patching a list that was never loaded is a no-op (the refetch loads it)', S.patchCatalog('branches', (x) => x) === false && S.peekCatalog('branches') === null);

// ---------- 3. a write that happens WHILE a fetch is running is not lost (stale response must not win)
db.depts = [{ id: 'media-1', name: 'Media' }, { id: 'sparkles-1', name: 'Sparkles' }];
calls.depts = 0;
const slow = S.refreshCatalogKind('depts', fetcher('depts', { delay: 20 }));     // request starts: server has 2 departments
db.depts.push({ id: 'ops-1', name: 'Ops' });                                         // ... HR creates "Ops" meanwhile
S.catalogAdded('depts', { id: 'ops-1', name: 'Ops' });
await slow;
eq('the list reflects the department created during the request', names('depts'), ['Media', 'Ops', 'Sparkles']);
check('... by loading once more (2 requests)', calls.depts === 2, `calls=${calls.depts}`);
check('... and ends fresh', S.peekCatalog('depts').stale === false);

// ---------- 4. concurrent refreshes share one request
calls.roles = 0;
await Promise.all([S.refreshCatalogKind('roles', fetcher('roles', { delay: 5 })), S.refreshCatalogKind('roles', fetcher('roles', { delay: 5 })), S.refreshCatalogKind('roles', fetcher('roles', { delay: 5 }))]);
check('three pickers asking at once = one request', calls.roles === 1, `calls=${calls.roles}`);

// ---------- 5. failures never wipe a good list
await S.refreshCatalogKind('roles', fetcher('roles', { fail: true }));
eq('failed refresh keeps the last good roles', names('roles'), ['Content Writer', 'Project Manager']);
check('... and reports the error + stays stale (retried on next focus)', S.peekCatalog('roles').error === 'network down' && S.peekCatalog('roles').stale);
await S.refreshCatalogKind('roles', fetcher('roles'));
check('next good refresh clears the error', S.peekCatalog('roles').error === undefined && S.peekCatalog('roles').stale === false);
await S.refreshCatalogKind('branches', fetcher('branches', { fail: true }));
check('failed first load = empty list with an error (never fake data)', S.peekCatalog('branches').items.length === 0 && !!S.peekCatalog('branches').error);
await S.refreshCatalogKind('branches', fetcher('branches'));
eq('branches load', names('branches'), ['HQ']);
await S.refreshCatalogKind('roles', async () => { throw new Error('boom'); });
eq('a throwing fetcher is handled too', names('roles'), ['Content Writer', 'Project Manager']);
await S.refreshCatalogKind('roles', fetcher('roles'));

// ---------- 6. device copy after an app restart
S.resetCatalog();
check('reset forgets everything', S.peekCatalog('roles') === null && S.peekCatalog('depts') === null && S.catalogOrgId() === null);
check('hydrate fills an empty slot', S.hydrateCatalog('roles', { items: [{ id: 'r1', name: 'Content Writer' }], live: true }) === true);
check('... the hydrated list is shown at once but is stale (live load follows)', names('roles').join() === 'Content Writer' && S.peekCatalog('roles').stale);
check('hydrate never overwrites what is in memory', S.hydrateCatalog('roles', { items: [], live: true }) === false && names('roles').length === 1);

// ---------- 7. another organisation / another person never sees the old lists
S.setCatalogOrg('org-1');
S.storeCatalog('depts', { items: [{ id: 'x', name: 'X' }], live: true }, S.catalogVersion('depts'));
S.setCatalogOrg('org-1');
eq('same org: lists kept', names('depts'), ['X']);
S.setCatalogOrg('org-2');
check('different org: lists dropped', S.peekCatalog('depts') === null && S.peekCatalog('roles') === null);
S.storeCatalog('depts', { items: [{ id: 'y', name: 'Y' }], live: true }, S.catalogVersion('depts'));
S.setCatalogOrg(null);
check('sign-out (org null): lists dropped', S.peekCatalog('depts') === null);

// ---------- 8. write watcher (supabase.from('departments').insert(...) etc.) invalidates AFTER the write settles
S.resetCatalog();
S.setCatalogOrg('org-1');
const seen = [];
const off = S.subscribeCatalog((e) => e.type === 'invalidate' && seen.push(e.kinds.join()));
function fakeQuery(result, rejectWith) {
  return { then(onF, onR) { return (rejectWith ? Promise.reject(rejectWith) : Promise.resolve(result)).then(onF, onR); } };
}
const q1 = fakeQuery({ data: { id: 'd1' }, error: null });
S.watchCatalogWrite('departments', q1);
eq('nothing invalidated while the write is still in flight', seen, []);
const out = await q1;
eq('write result is passed through unchanged', out, { data: { id: 'd1' }, error: null });
eq('departments invalidated once the write settled', seen, ['depts']);
await tick();
const q2 = fakeQuery(null, new Error('rls'));
S.watchCatalogWrite('org_roles', q2);
let thrown = null;
try { await q2; } catch (e) { thrown = e; }
check('a rejected write still rejects (and still invalidates roles)', thrown?.message === 'rls' && seen.includes('roles'));
const q3 = fakeQuery({});
S.watchCatalogWrite('branches', q3);
await q3;
check('branches writes invalidate branches', seen.includes('branches'));
const before2 = seen.length;
const q4 = fakeQuery({});
S.watchCatalogWrite('profiles', q4);
await q4;
check('writes to other tables are ignored', seen.length === before2);
S.watchCatalogWrite('departments', null);
S.watchCatalogWrite('departments', {});
check('non-thenables are ignored without throwing', true);
off();
check('write counter moves with every invalidation (used by the orgLookups memo)', S.catalogWriteCount() > 0);

// ---------- 9. source guard: every picker reads the shared store (no one-off load at mount that can go stale)
import fs from 'node:fs';
const PICKERS = ['src/components/InviteTeammateForm.tsx', 
  'app/(ceo)/people/promote.tsx', 'app/(hr)/people/promote.tsx', 'app/(ceo)/people/transfer.tsx', 'app/(hr)/people/transfer.tsx'];
for (const f of PICKERS) {
  const src = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  check(`${f} uses useOrgCatalog`, /useOrgCatalog\(/.test(src));
  check(`${f} has no one-off listOrgDepartments / listOrgJobTitles / listOrgBranches / resolveInviteBranchContext call`, !/\b(listOrgDepartments|listOrgJobTitles|listOrgBranches|resolveInviteBranchContext)\(/.test(src));
}
const sup = fs.readFileSync(new URL('../src/lib/supabase.ts', import.meta.url), 'utf8');
check('supabase.ts watches writes to the catalog tables', /watchCatalogWrite\(table, query\)/.test(sup));
const cat = fs.readFileSync(new URL('../src/lib/orgCatalog.ts', import.meta.url), 'utf8');
check('every create / rename / delete in orgCatalog.ts patches the store', (cat.match(/catalog(Added|Renamed|Removed)\(/g) ?? []).length >= 8);

console.log(failed ? `${failed} FAILED of ${n}` : `${n} checks passed`);
process.exit(failed ? 1 : 0);
