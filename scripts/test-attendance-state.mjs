// Run: node --experimental-strip-types scripts/test-attendance-state.mjs
import { dayStateAt, lateLabel } from '../src/lib/attendanceState.ts';

let n = 0;
let failed = 0;
function check(name, cond, extra = '') {
  n += 1;
  if (!cond) {
    failed += 1;
    console.error(`FAIL ${name} ${extra}`);
  }
}
const at = (d, h, m = 0) => new Date(2026, 9, d, h, m).toISOString();
const D = (d, h, m = 0) => new Date(2026, 9, d, h, m);

// Day shift worker
let s = dayStateAt([{ kind: 'check_in', at: at(5, 8, 0) }], D(5, 9, 0));
check('day: in at 09:00', s.status === 'in' && s.lateMinutes === null);
s = dayStateAt([{ kind: 'check_in', at: at(5, 8, 0) }, { kind: 'check_out', at: at(5, 17, 0) }], D(5, 18, 0));
check('day: done after check-out same day', s.status === 'done');
s = dayStateAt([{ kind: 'check_in', at: at(5, 8, 0) }, { kind: 'check_out', at: at(5, 17, 0) }], D(6, 7, 0));
check('day: next morning is a fresh day', s.status === 'out');

// 4pm shift worker: server stamps late_minutes; the app shows it and stays "in"
s = dayStateAt([{ kind: 'check_in', at: at(5, 16, 0), late_minutes: 0 }], D(5, 16, 1));
check('4pm: on time -> in, no late', s.status === 'in' && s.lateMinutes === null);
s = dayStateAt([{ kind: 'check_in', at: at(5, 16, 25), late_minutes: 25 }], D(5, 17, 0));
check('4pm: 25 min late carried through', s.status === 'in' && s.lateMinutes === 25);
check('lateLabel minutes', lateLabel(25) === '25 min late' && lateLabel(0) === null && lateLabel(null) === null);
check('lateLabel hours', lateLabel(90) === '1h 30m late' && lateLabel(120) === '2h late');

// Overnight shift 22:00-06:00: the bug was losing the "in" state after midnight
s = dayStateAt([{ kind: 'check_in', at: at(5, 22, 0) }], D(6, 1, 0));
check('overnight: still IN at 01:00 next day (was lost before)', s.status === 'in');
s = dayStateAt([{ kind: 'check_in', at: at(5, 22, 0) }], D(6, 5, 59));
check('overnight: still IN at 05:59', s.status === 'in');
s = dayStateAt([{ kind: 'check_in', at: at(5, 22, 0) }, { kind: 'check_out', at: at(6, 6, 0) }], D(6, 7, 0));
check('overnight: DONE at 07:00 after clocking out at 06:00', s.status === 'done');
s = dayStateAt([{ kind: 'check_in', at: at(5, 22, 0) }, { kind: 'check_out', at: at(6, 6, 0) }], D(6, 21, 30));
check('overnight: next shift can start at 21:30 (fresh)', s.status === 'out');
s = dayStateAt([{ kind: 'check_in', at: at(5, 22, 10), late_minutes: 10 }], D(6, 2, 0));
check('overnight: late minutes kept after midnight', s.lateMinutes === 10);

// Forgotten clock-out
s = dayStateAt([{ kind: 'check_in', at: at(5, 16, 0) }], D(6, 14, 0));
check('forgotten clock-out (22 h) is not "still in"', s.status === 'out');

// Unordered input + stray check_out first
s = dayStateAt(
  [
    { kind: 'check_out', at: at(5, 17, 0) },
    { kind: 'check_in', at: at(5, 8, 0) },
  ],
  D(5, 18, 0),
);
check('events are sorted before use', s.status === 'done');
s = dayStateAt([{ kind: 'check_out', at: at(5, 6, 0) }], D(5, 7, 0));
check('lone check-out (previous session outside window) -> out', s.status === 'out');

console.log(`${n - failed}/${n} checks passed`);
process.exit(failed ? 1 : 0);
