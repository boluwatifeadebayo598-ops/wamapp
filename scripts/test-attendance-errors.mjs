// Run: node --experimental-strip-types scripts/test-attendance-errors.mjs
import { friendlyAttendanceError } from '../src/lib/loadError.ts';
let n = 0, failed = 0;
const check = (name, cond) => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name}`); } };
const net = friendlyAttendanceError('TypeError: Network request failed', 'check in');
check('a network error says the check-in was NOT saved and what to do', /No internet connection/.test(net) && /NOT saved/.test(net) && /check in/.test(net));
check('check-out wording', /check out/.test(friendlyAttendanceError('Failed to fetch', 'check out')));
check('timeout counts as no connection', /No internet/.test(friendlyAttendanceError('request timed out', 'check in')));
check('a server rule message is passed through unchanged', friendlyAttendanceError('You are too far from your branch', 'check in') === 'You are too far from your branch');
check('empty message gets a fallback', friendlyAttendanceError('', 'check in') === 'Could not save attendance.');
check('null message gets a fallback', friendlyAttendanceError(null, 'check out') === 'Could not save attendance.');
console.log(`${n - failed}/${n} attendance-error checks passed`);
if (failed) process.exit(1);
