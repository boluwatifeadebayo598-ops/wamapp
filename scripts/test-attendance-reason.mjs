// Run: node --experimental-strip-types scripts/test-attendance-reason.mjs
// Labels for "why is this day Absent" (SQL 055: no clock-out / clock-out without clock-in).
import {
  ABSENT_REASON_LABEL,
  absentReasonHelp,
  absentReasonLabel,
  countDays,
  latestOwnAbsence,
  normalizeAbsentReason,
  outText,
} from '../src/lib/attendanceReason.ts';

let n = 0;
let failed = 0;
function check(name, cond, extra = '') {
  n += 1;
  if (!cond) {
    failed += 1;
    console.error(`FAIL ${name} ${extra}`);
  }
}

check('labels', ABSENT_REASON_LABEL.no_clock_out === 'No clock-out' && ABSENT_REASON_LABEL.no_clock_in === 'Clock-out without clock-in');
check('normalize accepts the two reasons', normalizeAbsentReason('no_clock_out') === 'no_clock_out' && normalizeAbsentReason('no_clock_in') === 'no_clock_in');
check('normalize drops anything else (old cache, null, junk)', normalizeAbsentReason(undefined) === null && normalizeAbsentReason(null) === null && normalizeAbsentReason('x') === null);
check('label only on Absent rows', absentReasonLabel('absent', 'no_clock_out') === 'No clock-out' && absentReasonLabel('on_time', 'no_clock_out') === null && absentReasonLabel('late', 'no_clock_in') === null);
check('plain no-show has no reason label', absentReasonLabel('absent', null) === null && absentReasonLabel('absent', undefined) === null);
check('help text', /never clocked out/.test(absentReasonHelp('absent', 'no_clock_out')) && /without clocking in/.test(absentReasonHelp('absent', 'no_clock_in')) && absentReasonHelp('holiday', 'no_clock_out') === null);

const fmt = (iso) => (iso ? iso.slice(11, 16) : '—');
check('out text: real clock-out', outText({ status: 'on_time', firstIn: '2026-10-01T08:00', lastOut: '2026-10-01T17:05' }, fmt) === '17:05');
check('out text: missed clock-out on an Absent day', outText({ status: 'absent', absentReason: 'no_clock_out', firstIn: '2026-10-01T08:00', lastOut: null }, fmt) === 'none');
check('out text: still in', outText({ status: 'on_time', firstIn: '2026-10-01T08:00', lastOut: null }, fmt) === 'not yet');
check('out text: no clock-in at all', outText({ status: 'absent', absentReason: 'no_clock_in', firstIn: null, lastOut: null }, fmt) === '—');

const recs = [
  { status: 'on_time' }, { status: 'excused' }, { status: 'late' }, { status: 'holiday' }, { status: 'pending' },
  { status: 'absent' }, { status: 'absent', absentReason: 'no_clock_out' }, { status: 'absent', absentReason: 'no_clock_out' }, { status: 'absent', absentReason: 'no_clock_in' },
];
const c = countDays(recs);
check('countDays', c.present === 2 && c.late === 1 && c.absent === 4 && c.noClockOut === 2 && c.noClockIn === 1, JSON.stringify(c));

const mine = (day, status, absentReason, isSelf = true) => ({ isSelf, day, status, absentReason });
const today = '2026-10-05';
check('home banner: yesterday absent with reason', latestOwnAbsence([mine('2026-10-04', 'absent', 'no_clock_out')], today)?.day === '2026-10-04');
check('home banner: picks the newest', latestOwnAbsence([mine('2026-10-03', 'absent', 'no_clock_in'), mine('2026-10-05', 'absent', 'no_clock_out')], today)?.day === '2026-10-05');
check('home banner: older than 3 days is quiet', latestOwnAbsence([mine('2026-10-02', 'absent', 'no_clock_out')], today) === null);
check('home banner: plain no-show / someone else / not absent are quiet',
  latestOwnAbsence([mine('2026-10-04', 'absent', null), mine('2026-10-04', 'absent', 'no_clock_out', false), mine('2026-10-04', 'late', null)], today) === null);

if (failed) {
  console.error(`${failed} of ${n} checks FAILED`);
  process.exit(1);
}
console.log(`${n} attendance-reason checks passed`);
