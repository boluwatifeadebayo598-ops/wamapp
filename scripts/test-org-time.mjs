// Run: node --experimental-strip-types scripts/test-org-time.mjs   (also run it with TZ=Asia/Tokyo / TZ=America/Los_Angeles: the result must not change)
// The company time zone helper (SQL 063): day boundaries, clock times, DST, half-hour zones, validation, the bundled zone list.
import * as T from '../src/lib/orgTime.ts';
import { TIME_ZONES } from '../src/lib/timezones.ts';
import { dayStateAt } from '../src/lib/attendanceState.ts';

let n = 0;
let failed = 0;
function check(name, cond, extra = '') {
  n += 1;
  if (!cond) {
    failed += 1;
    console.error(`FAIL ${name} ${extra}`);
  }
}
const eq = (name, got, want) => check(name, got === want, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
const LAGOS = 'Africa/Lagos', NY = 'America/New_York', KOL = 'Asia/Kolkata';

// default + state
eq('default zone is Lagos (what every company had before 063)', T.getOrgTimeZone(), 'Africa/Lagos');
let calls = 0;
const off = T.subscribeOrgTimeZone(() => { calls += 1; });
eq('invalid zone is ignored', T.setOrgTimeZone('Mars/Phobos'), false);
eq('... and the zone is unchanged', T.getOrgTimeZone(), LAGOS);
eq('same zone: no change', T.setOrgTimeZone('Africa/Lagos'), false);
eq('set New York', T.setOrgTimeZone(NY), true);
eq('... is the current zone', T.getOrgTimeZone(), NY);
eq('legacy spelling is mapped (Asia/Calcutta -> Asia/Kolkata)', T.setOrgTimeZone('Asia/Calcutta'), true);
eq('... stored as Kolkata', T.getOrgTimeZone(), KOL);
eq('subscribers were told about both changes', calls, 2);
T.resetOrgTimeZone();
eq('reset goes back to Lagos', T.getOrgTimeZone(), LAGOS);
eq('... and tells subscribers', calls, 3);
off();
eq('non-string is ignored', T.setOrgTimeZone(undefined), false);

// validation
check('valid names', T.isValidTimeZone('Africa/Lagos') && T.isValidTimeZone('America/Argentina/Buenos_Aires') && T.isValidTimeZone('UTC'));
check('invalid names', !T.isValidTimeZone('') && !T.isValidTimeZone('Mars/Phobos') && !T.isValidTimeZone('+01:00') && !T.isValidTimeZone(' ; drop') && !T.isValidTimeZone(42));
eq('normalize trims', T.normalizeTimeZone('  Africa/Lagos '), LAGOS);
eq('normalize maps legacy', T.normalizeTimeZone('Europe/Kiev'), 'Europe/Kyiv');
eq('normalize rejects junk', T.normalizeTimeZone('nope'), null);
check('device zone is a valid zone', T.isValidTimeZone(T.deviceTimeZone()));

// the same instant is a different day / time in each zone
const I = '2026-03-04T03:30:00Z';
eq('Lagos day', T.dayKeyOf(I, LAGOS), '2026-03-04');
eq('New York day (still the evening before)', T.dayKeyOf(I, NY), '2026-03-03');
eq('Kolkata day', T.dayKeyOf(I, KOL), '2026-03-04');
eq('Lagos time', T.orgTime(I, LAGOS), '04:30');
eq('New York time', T.orgTime(I, NY), '22:30');
eq('Kolkata time (half-hour zone)', T.orgTime(I, KOL), '09:00');
eq('12-hour clock', T.orgClock12(I, NY), '10:30 PM');
eq('12-hour clock, midnight', T.orgClock12('2026-03-04T00:05:00Z', LAGOS), '1:05 AM');
eq('12-hour clock, 12:xx', T.orgClock12('2026-03-04T11:05:00Z', LAGOS), '12:05 PM');
eq('midnight is 00:00, not 24:00', T.orgTime('2026-03-04T23:00:00Z', LAGOS), '00:00');
eq('missing time', T.orgTime(null, LAGOS), '—');
eq('garbage time', T.orgTime('nope', LAGOS), '—');
eq('date + time label', T.orgDateTime(I, NY), '2026-03-03 · 22:30');
eq('short date', T.orgShortDate(I, NY), '3 Mar');
eq('stamp', T.orgStamp(I, KOL), '4 Mar 2026, 09:00');
eq('orgToday follows the zone', T.orgToday(NY, Date.parse('2026-03-04T03:30:00Z')), '2026-03-03');
eq('orgHour', T.orgHour('2026-03-04T03:30:00Z', NY), 22);
// day boundary: 23:59 vs 00:01 local
eq('23:59 local is still the day (Kolkata)', T.dayKeyOf('2026-03-04T18:29:00Z', KOL), '2026-03-04');
eq('00:01 local is the next day (Kolkata)', T.dayKeyOf('2026-03-04T18:31:00Z', KOL), '2026-03-05');

// DST (New York 2026: spring forward 8 Mar, fall back 1 Nov)
eq('NY offset before spring-forward', T.zoneOffsetMinutes('2026-03-07T12:00:00Z', NY), -300);
eq('NY offset after spring-forward', T.zoneOffsetMinutes('2026-03-09T12:00:00Z', NY), -240);
eq('NY offset before fall-back', T.zoneOffsetMinutes('2026-10-31T12:00:00Z', NY), -240);
eq('NY offset after fall-back', T.zoneOffsetMinutes('2026-11-02T12:00:00Z', NY), -300);
eq('Lagos never changes', T.zoneOffsetMinutes('2026-07-01T00:00:00Z', LAGOS) === 60 && T.zoneOffsetMinutes('2026-01-01T00:00:00Z', LAGOS) === 60, true);
eq('Kolkata is +5:30', T.zoneOffsetMinutes('2026-07-01T00:00:00Z', KOL), 330);
eq('09:00 on 6 Mar in NY (EST) = 14:00Z', T.zonedTimeToInstant('2026-03-06', '09:00', NY).toISOString(), '2026-03-06T14:00:00.000Z');
eq('09:00 on 9 Mar in NY (EDT) = 13:00Z', T.zonedTimeToInstant('2026-03-09', '09:00', NY).toISOString(), '2026-03-09T13:00:00.000Z');
eq('02:30 on 8 Mar does not exist in NY: first instant after the gap', T.zonedTimeToInstant('2026-03-08', '02:30', NY).toISOString(), '2026-03-08T07:30:00.000Z');
eq('01:30 on 1 Nov happens twice in NY: the later (standard-time) one', T.zonedTimeToInstant('2026-11-01', '01:30', NY).toISOString(), '2026-11-01T06:30:00.000Z');
eq('09:00 in Kolkata = 03:30Z', T.zonedTimeToInstant('2026-03-04', '09:00', KOL).toISOString(), '2026-03-04T03:30:00.000Z');
eq('start of 8 Mar in NY (the 23-hour day)', T.startOfOrgDay('2026-03-08', NY).toISOString(), '2026-03-08T05:00:00.000Z');
eq('... the next midnight is 23 h later', T.startOfOrgDay('2026-03-09', NY).getTime() - T.startOfOrgDay('2026-03-08', NY).getTime(), 23 * 3600_000);
eq('start of 1 Nov in NY (the 25-hour day)', T.startOfOrgDay('2026-11-02', NY).getTime() - T.startOfOrgDay('2026-11-01', NY).getTime(), 25 * 3600_000);
eq('start of month', T.startOfOrgMonth('2026-03-17', LAGOS).toISOString(), '2026-02-28T23:00:00.000Z');
// round trip: local wall time -> instant -> same wall time, in many zones, every 7th day of 2026
let rt = true;
for (const z of ['Africa/Lagos', NY, KOL, 'Asia/Kathmandu', 'Australia/Lord_Howe', 'Pacific/Auckland', 'America/St_Johns', 'Europe/London', 'America/Sao_Paulo']) {
  for (let d = 0; d < 365; d += 7) {
    const day = T.addDays('2026-01-01', d);
    const inst = T.zonedTimeToInstant(day, '09:30', z);
    if (T.dayKeyOf(inst, z) !== day || T.orgTime(inst, z) !== '09:30') { rt = false; console.error('round trip', z, day, inst.toISOString(), T.orgTime(inst, z)); }
  }
}
check('09:30 local round-trips on every 7th day of 2026 in 9 zones (incl. DST zones, +5:30, -3:30, +10:30)', rt);

// labels
eq('offset label Lagos', T.offsetLabel(LAGOS, Date.parse('2026-03-04T00:00:00Z')), 'UTC+1');
eq('offset label Kolkata', T.offsetLabel(KOL, Date.parse('2026-03-04T00:00:00Z')), 'UTC+5:30');
eq('offset label NY winter', T.offsetLabel(NY, Date.parse('2026-01-04T00:00:00Z')), 'UTC-5');
eq('offset label NY summer', T.offsetLabel(NY, Date.parse('2026-07-04T00:00:00Z')), 'UTC-4');
eq('offset label UTC', T.offsetLabel('UTC', 0), 'UTC');
eq('city', T.zoneCity('America/Argentina/Buenos_Aires'), 'Buenos Aires');
eq('pretty', T.zonePretty('America/New_York'), 'America · New York');
check('search by city / words / offset', T.zoneMatches(NY, 'new york') && T.zoneMatches(NY, 'york') && T.zoneMatches(KOL, 'kolkata') && T.zoneMatches(KOL, 'utc+5') && T.zoneMatches(LAGOS, 'africa lag') && !T.zoneMatches(LAGOS, 'tokyo') && T.zoneMatches(LAGOS, '  '));

// calendar helpers
eq('addDays across month', T.addDays('2026-02-28', 1), '2026-03-01');
eq('addDays negative across year', T.addDays('2026-01-01', -1), '2025-12-31');
eq('isoWeekday Sunday = 7', T.isoWeekday('2026-03-08'), 7);
eq('isoWeekday Monday = 1', T.isoWeekday('2026-03-09'), 1);
eq('first of month', T.firstOfMonth('2026-03-17'), '2026-03-01');
check('isValidDay', T.isValidDay('2026-02-28') && !T.isValidDay('2026-02-30') && !T.isValidDay('26-1-1'));
eq('formatDay', T.formatDay('2026-03-04'), '4 Mar 2026');

// "clocked in / done today" uses company days when the app passes the company day key
const ev = (iso) => ({ kind: 'check_in', at: iso });
const out = (iso) => ({ kind: 'check_out', at: iso });
const keyNY = (d) => T.dayKeyOf(d, NY);
// NY worker in at 08:00 EST (13:00Z), out 17:00 EST (22:00Z) on 4 Mar; at 22:30Z it is 17:30 NY: still the same company day -> done
let s = dayStateAt([ev('2026-03-04T13:00:00Z'), out('2026-03-04T22:00:00Z')], new Date('2026-03-04T23:30:00Z'), keyNY);
eq('NY: same company day -> done', s.status, 'done');
// next company day starts at 05:00Z; at 2026-03-05T05:30Z it is a new day -> out
s = dayStateAt([ev('2026-03-04T13:00:00Z'), out('2026-03-04T22:00:00Z')], new Date('2026-03-05T05:30:00Z'), keyNY);
eq('NY: after company midnight -> fresh day', s.status, 'out');
// in Lagos terms 2026-03-05T05:30Z is 06:30 on the 5th and 22:00Z on the 4th is 23:00 on the 4th -> also a fresh day; but at 2026-03-04T23:30Z Lagos is already the 5th (00:30)
s = dayStateAt([ev('2026-03-04T13:00:00Z'), out('2026-03-04T22:00:00Z')], new Date('2026-03-04T23:30:00Z'), (d) => T.dayKeyOf(d, LAGOS));
eq('Lagos: the same instants are already the next company day', s.status, 'out');

// the bundled list
check('list has the zones people need', ['Africa/Lagos', 'America/New_York', 'Asia/Kolkata', 'Asia/Kathmandu', 'Europe/London', 'UTC', 'Australia/Sydney', 'Pacific/Auckland'].every((z) => TIME_ZONES.includes(z)));
check('list has no duplicates', new Set(TIME_ZONES).size === TIME_ZONES.length);
check('list is big enough', TIME_ZONES.length > 350);
check('every listed zone works with Intl', TIME_ZONES.every((z) => T.isValidTimeZone(z)));
check('no legacy spellings in the list', Object.keys(T.LEGACY_ZONES).every((z) => !TIME_ZONES.includes(z)));

if (failed) {
  console.error(`${failed}/${n} checks FAILED`);
  process.exit(1);
}
console.log(`${n} checks passed`);
