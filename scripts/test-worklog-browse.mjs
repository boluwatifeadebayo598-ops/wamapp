// Work log browsing: branch -> department -> person -> entries.
import assert from 'node:assert/strict';
import { resolveBrowse, browseNodes, breadcrumb, stepBack, hoursLabel } from '../src/lib/workLogBrowse.ts';

let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };
const P = (id, name, branchId, deptId) => ({ id, name, initials: name.slice(0, 2), role: 'worker', branchId, deptId });
const cat = { branches: { lag: 'Lagos', abj: 'Abuja' }, depts: { ops: 'Operations', fin: 'Finance' } };
const people = [P('a', 'Ada', 'lag', 'ops'), P('b', 'Bola', 'lag', 'ops'), P('c', 'Chi', 'lag', 'fin'), P('d', 'Dayo', 'abj', 'ops'), P('e', 'Emeka', 'abj', 'ops')];
const entries = [{ userId: 'a', minutes: 60 }, { userId: 'a', minutes: 90 }, { userId: 'c', minutes: 30 }, { userId: 'd', minutes: null }];

// several branches: start at the branches
let r = resolveBrowse(people, {});
ok(r.level === 'branch' && r.multiBranch, 'several branches: the list starts with the branches');
let n = browseNodes(people, entries, cat, {});
ok(n.map((x) => x.title).join() === 'Abuja,Lagos', 'branches are listed by name');
ok(n.find((x) => x.key === 'lag').subtitle === '3 people · 3 entries · 3h', 'a branch shows its people, entries and time');
ok(n.find((x) => x.key === 'abj').subtitle === '2 people · 1 entry', 'a branch with one entry and no minutes');

// into Lagos: departments
r = resolveBrowse(people, { branchKey: 'lag' });
ok(r.level === 'dept', 'inside a branch: the departments');
n = browseNodes(people, entries, cat, { branchKey: 'lag' });
ok(n.map((x) => x.title).join() === 'Finance,Operations' && n.find((x) => x.key === 'ops').people === 2, 'departments of that branch only, with their people');

// into Operations: people, busiest first
r = resolveBrowse(people, { branchKey: 'lag', deptKey: 'ops' });
ok(r.level === 'person', 'inside a department: the people');
n = browseNodes(people, entries, cat, { branchKey: 'lag', deptKey: 'ops' });
ok(n.map((x) => x.title).join() === 'Ada,Bola', 'people, the ones with entries first');
ok(n[0].subtitle === '2 entries · 2h 30m' && n[1].subtitle === 'no entries', 'a person shows entries and time, or "no entries"');
ok(resolveBrowse(people, { branchKey: 'lag', deptKey: 'ops', userId: 'a' }).level === 'entries', 'choosing a person opens their entries');
ok(breadcrumb(people, cat, { branchKey: 'lag', deptKey: 'ops', userId: 'a' }).join(' > ') === 'Lagos > Operations > Ada', 'the breadcrumb names every step');

// going back
ok(JSON.stringify(stepBack(people, { branchKey: 'lag', deptKey: 'ops', userId: 'a' })) === JSON.stringify({ branchKey: 'lag', deptKey: 'ops' }), 'back from a person goes to the people list');
ok(JSON.stringify(stepBack(people, { branchKey: 'lag', deptKey: 'ops' })) === JSON.stringify({ branchKey: 'lag' }), 'back from people goes to the departments');
ok(JSON.stringify(stepBack(people, { branchKey: 'lag' })) === '{}', 'back from departments goes to the branches');
ok(stepBack(people, {}) === null, 'at the top, back leaves the screen');

// one location: no branch level
const one = people.filter((p) => p.branchId === 'lag');
r = resolveBrowse(one, {});
ok(r.level === 'dept' && !r.multiBranch, 'one location: starts at the departments');
ok(resolveBrowse(one, stepBack(one, { deptKey: 'ops' })).level === 'dept', 'one location: back from the people returns to the departments');
ok(stepBack(one, {}) === null, 'one location: back from the departments leaves the screen');

// one location, one department: straight to the people (an HOD)
const hod = people.filter((p) => p.branchId === 'lag' && p.deptId === 'ops');
r = resolveBrowse(hod, {});
ok(r.level === 'person', 'one branch and one department: straight to the people');
ok(stepBack(hod, {}) === null, '... and back leaves the screen');
ok(resolveBrowse(hod, { userId: 'a' }).level === 'entries' && stepBack(hod, { userId: 'a' }) !== null, 'from a person the back step returns to the list');

// no branch / no department
const odd = [P('x', 'Xena', null, null), P('y', 'Yemi', 'lag', 'ops')];
n = browseNodes(odd, [], cat, {});
ok(n.map((x) => x.title).join() === 'Lagos,Head office', 'people with no branch are grouped as "Head office", listed last');
ok(hoursLabel(0) === '' && hoursLabel(45) === '45m' && hoursLabel(120) === '2h' && hoursLabel(95) === '1h 35m', 'time labels');
console.log(`${pass} work-log browse checks passed`);
