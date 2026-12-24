// Run: node --experimental-strip-types scripts/test-attendance-filter.mjs
import { filterAttendance } from '../src/lib/attendanceFilter.ts';
let failed = 0;
const check = (n, c) => { if (!c) { failed++; console.error('FAIL', n); } };
const rec = (day, userId, name) => ({ day, userId, name });
const all = [rec('2026-10-03', 'a', 'Ada Obi'), rec('2026-10-02', 'a', 'Ada Obi'), rec('2026-10-02', 'b', 'Bola Ade'), rec('2026-09-10', 'b', 'Bola Ade')];
check('today only', filterAttendance(all, { from: '2026-10-03', to: '2026-10-03' }).length === 1);
check('range inclusive', filterAttendance(all, { from: '2026-10-02', to: '2026-10-03' }).length === 3);
check('person', filterAttendance(all, { from: '2026-09-01', to: '2026-10-03', personId: 'b' }).length === 2);
check('search case-insens', filterAttendance(all, { from: '2026-09-01', to: '2026-10-03', search: ' ADA ' }).length === 2);
check('order kept', filterAttendance(all, { from: '2026-09-01', to: '2026-10-03' })[0].day === '2026-10-03');
if (failed) process.exit(1);
console.log('attendance filter ok');
