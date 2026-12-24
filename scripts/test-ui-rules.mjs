// Pure UI rules: branch comparison gate, who decides requests/tickets, one-screen Standing tiles.
// Run: node --experimental-strip-types scripts/test-ui-rules.mjs
import assert from 'assert';
import { shouldShowBranchComparison } from '../src/lib/branchRule.ts';
import { canDecideRequests, canIssueOrResolveTickets, canDecideThisRequest } from '../src/lib/requestRules.ts';
import { standingTiles, hasStandingData, scoreOf, scoreTone } from '../src/lib/standingView.ts';

let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };

// 1) branch comparison: never for < 2 branches or while the count is unknown
ok(shouldShowBranchComparison(2) && shouldShowBranchComparison(7), 'shown for 2+ branches');
ok(!shouldShowBranchComparison(1) && !shouldShowBranchComparison(0), 'hidden for 1 or 0 branches');
ok(!shouldShowBranchComparison(null) && !shouldShowBranchComparison(undefined) && !shouldShowBranchComparison(NaN), 'hidden (no spinner either) while the count is unknown');

// 6) requests / tickets
for (const r of ['hr', 'ceo']) ok(canDecideRequests(r), `${r} can approve / reject requests`);
for (const r of ['hod', 'branch', 'state', 'regional', 'national', 'worker', null, undefined, '']) ok(!canDecideRequests(r), `${r ?? 'no role'} cannot approve / reject (view only)`);
ok(canIssueOrResolveTickets('hr') && !canIssueOrResolveTickets('ceo') && !canIssueOrResolveTickets('national') && !canIssueOrResolveTickets('branch'), 'tickets: HR/Admin only (not CEO, not managers)');
ok(canDecideThisRequest('ceo', 'w1', 'c1') && !canDecideThisRequest('ceo', 'c1', 'c1') && !canDecideThisRequest('ceo', 'w1', null), 'nobody decides their own request');

// 4) standing tiles
const base = {
  attendanceRate: '92%', onTimeRate: '80%', latenessEvents: 3, ticketsOpen: 1, requests: 4, dutiesDone: '5 / 6', presentDays: 22, absentDays: 2,
  standingScore: 81, badge: 'good',
};
const withA = { ...base, analytics: { presentDays: 22, workingDays: 24, absentDays: 2, score: 84, tickets: { received: 2 }, requests: { approved: 3, pending: 1 } } };
const t = standingTiles(withA);
ok(t.length === 6 && t.map((x) => x.id).join() === 'attendance,punctuality,late,tickets,requests,duties', 'six tiles in the agreed order');
ok(t[0].value === '92%' && t[0].tone === 'ok' && t[1].tone === 'warn' && t[2].tone === 'warn' && t[3].tone === 'warn', 'tones follow the numbers');
ok(t[4].sub === '3 approved · 1 pending' && t[5].value === '5 / 6', 'requests + duties tiles');
ok(scoreOf(withA) === 84 && scoreTone(84) === 'ok' && scoreTone(65) === 'warn' && scoreTone(30) === 'bad' && scoreTone(null) === 'neutral', 'score uses analytics first; tones');
const none = { ...base, attendanceRate: '—', badge: 'none' };
ok(!hasStandingData(none) && scoreOf(none) === null && standingTiles(none).every((x) => x.value === '–' && x.tone === 'neutral'), 'no data: dashes, no fake zeros');
console.log(`\n${pass} checks passed`);
