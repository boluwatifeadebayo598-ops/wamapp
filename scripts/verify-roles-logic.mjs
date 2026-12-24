// Pure-logic checks for the role / invite-chain helpers (no network, no database).
// Run: node --experimental-strip-types scripts/verify-roles-logic.mjs   (Node 22.6+)
import assert from 'node:assert/strict';
import { canDecide, canInvite, inviteRoleOptions, mapUiRoleToEnum, roleWord } from '../src/lib/inviteRoles.ts';
import { validateHomeInput } from '../src/lib/homeLocationRules.ts';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('CEO offers Manager always, Branch Manager only with 2+ branches', () => {
  assert.ok(inviteRoleOptions('ceo', false).includes('Manager'));
  assert.ok(!inviteRoleOptions('ceo', false).includes('Branch Manager'));
  assert.ok(inviteRoleOptions('ceo', true).includes('Branch Manager'));
});
ok('Branch Manager invites HR/Admin, HOD, Worker (never Manager / Branch Manager)', () => {
  const o = inviteRoleOptions('branch', true);
  assert.ok(o.includes('HR/Admin') && o.includes('HOD') && o.includes('Worker'));
  assert.ok(!o.includes('Manager') && !o.includes('Branch Manager'));
});
ok('HR/Admin invites only HOD and Worker', () => {
  assert.deepEqual(inviteRoleOptions('hr', true), ['Worker', 'HOD']);
});
ok('Manager invites HR/Admin, HOD, Worker', () => {
  const o = inviteRoleOptions('national', true);
  assert.ok(o.includes('HR/Admin') && !o.includes('Branch Manager'));
});
ok('only CEO and HR/Admin decide', () => {
  assert.ok(canDecide('hr') && canDecide('ceo'));
  for (const r of ['branch', 'national', 'state', 'regional', 'hod', 'worker']) assert.ok(!canDecide(r), r);
});
ok('who can invite', () => {
  for (const r of ['ceo', 'hr', 'branch', 'national']) assert.ok(canInvite(r), r);
  for (const r of ['hod', 'worker', 'state', null]) assert.ok(!canInvite(r), String(r));
});
ok('labels map to database roles', () => {
  assert.equal(mapUiRoleToEnum('HR/Admin'), 'hr');
  assert.equal(mapUiRoleToEnum('HR / Admin'), 'hr');
  assert.equal(mapUiRoleToEnum('Manager'), 'national');
  assert.equal(mapUiRoleToEnum('Branch Manager'), 'branch');
  assert.equal(roleWord('hr'), 'HR/Admin');
  assert.equal(roleWord('national'), 'Manager');
  assert.equal(roleWord('branch'), 'Branch Manager');
});
ok('home location validation', () => {
  assert.equal(validateHomeInput(6.5, 3.3, 150), null);
  assert.ok(validateHomeInput(91, 3.3, 150));
  assert.ok(validateHomeInput(6.5, 181, 150));
  assert.ok(validateHomeInput(6.5, 3.3, 10));
  assert.ok(validateHomeInput(6.5, 3.3, 5000));
});
console.log(`${n} checks passed`);
