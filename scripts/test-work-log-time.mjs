// Run: node --experimental-strip-types scripts/test-work-log-time.mjs
import * as T from '../src/lib/workLogTime.ts';
let n = 0, failed = 0;
const check = (name, cond) => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name}`); } };
check('12-hour format morning', T.format12('08:59') === '8:59 AM');
check('12-hour format afternoon', T.format12('14:00') === '2:00 PM');
check('midnight is 12:00 AM', T.format12('00:00') === '12:00 AM');
check('noon is 12:00 PM', T.format12('12:00') === '12:00 PM');
check('seconds are ignored', T.format12('09:05:00') === '9:05 AM');
check('empty / junk gives empty', T.format12(null) === '' && T.format12('25:00') === '');
for (const hm of ['00:00', '00:59', '08:59', '11:59', '12:00', '12:30', '14:00', '23:59']) {
  const p = T.toParts(hm);
  check(`parts round trip ${hm}`, T.fromParts(p.hour, p.minute, p.meridiem) === hm);
}
check('8:59 AM to 2:00 PM is 5 h 1 min', T.durationMinutes('08:59', '14:00') === 301 && T.minutesLabel(301) === '5 h 1 min');
check('labels', T.minutesLabel(60) === '1 h' && T.minutesLabel(45) === '45 min' && T.minutesLabel(150) === '2 h 30 min' && T.minutesLabel(0) === '' && T.minutesLabel(null) === '');
check('range ok', T.rangeError('09:00', '10:30', '12:00') === null);
check('range needs both', /Choose/.test(T.rangeError(null, '10:00')) && /Choose/.test(T.rangeError('10:00', null)));
check('end must be after start', /after the start/.test(T.rangeError('10:00', '10:00')) && /after the start/.test(T.rangeError('11:00', '10:00')));
check('end cannot be in the future', /later than now/.test(T.rangeError('09:00', '13:00', '12:00')));
check('end equal to now is allowed (1 min tolerance)', T.rangeError('09:00', '12:00', '12:00') === null && T.rangeError('09:00', '12:01', '12:00') === null);
check('overlap detected', T.overlaps('09:00', '10:00', [{ startTime: '09:30:00', endTime: '11:00:00' }]));
check('touching ranges do not overlap', !T.overlaps('09:00', '10:00', [{ startTime: '10:00', endTime: '11:00' }]));
check('old entries without times never overlap', !T.overlaps('09:00', '10:00', [{ startTime: null, endTime: null }]));
check('total minutes', T.totalMinutes([{ minutes: 30 }, { minutes: null }, { minutes: 90 }]) === 120);
check('minutes <-> hm', T.fromMinutes(T.toMinutes('13:07')) === '13:07' && T.fromMinutes(-5) === '00:00' && T.fromMinutes(5000) === '23:59');
const ref = T.workLogReference({ dayLabel: '16 Oct 2026', startTime: '08:59:00', endTime: '14:00:00', minutes: 301, description: '  Fixed   the pump\nand tested  ' });
check('reference line has date, range, duration and the quoted work', ref === 'Work log · 16 Oct 2026 · 8:59 AM to 2:00 PM · (5 h 1 min)\n"Fixed the pump and tested"');
check('reference of an old entry without times', T.workLogReference({ dayLabel: '1 Jan 2026', startTime: null, endTime: null, minutes: null, description: 'x' }) === 'Work log · 1 Jan 2026\n"x"');
check('long work is shortened', T.workLogReference({ dayLabel: 'd', startTime: null, endTime: null, minutes: null, description: 'a'.repeat(400) }).length < 260);
check('message = reference + blank line + words', T.workLogMessage('REF', '  What did you check? ') === 'REF\n\nWhat did you check?');
console.log(`${n - failed}/${n} work-log-time checks passed`);
if (failed) process.exit(1);
