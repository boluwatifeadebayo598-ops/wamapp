// Run: node --experimental-strip-types scripts/test-onboarding-back.mjs
import { previousOnboardingRoute as prev, onboardingSlug } from '../src/lib/onboardingBack.ts';
import { nextOnboardingRoute } from '../src/lib/authRouting.ts';
let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name} ${extra}`); } };
const co = { orgType: 'Company / business' };
const ch = { orgType: 'Church / ministry' };
check('first question goes back to the welcome screen', prev('/onboarding/country', co) === '/onboarding/welcome');
check('name -> country, type -> name', prev('/onboarding/company-name', co) === '/onboarding/country' && prev('/onboarding/org-type', co) === '/onboarding/company-name');
check('company: role goes back to industry; church: role goes back to the type', prev('/onboarding/founder-role', co) === '/onboarding/industry' && prev('/onboarding/founder-role', ch) === '/onboarding/org-type');
check('"Other" is asked its industry, so the role goes back to it', prev('/onboarding/founder-role', { orgType: 'Other', orgTypeOther: 'Cooperative' }) === '/onboarding/industry');
check('team size goes back to the role question, not into the account screens', prev('/onboarding/team-size', co) === '/onboarding/founder-role');
check('account screens', prev('/onboarding/create-account', co) === '/onboarding/founder-role' && prev('/onboarding/create-password', co) === '/onboarding/create-account');
check('locations: one vs several', prev('/onboarding/location-form', { locationsMode: 'one' }) === '/onboarding/team-size' && prev('/onboarding/location-form', { locationsMode: 'multiple' }) === '/onboarding/branch-count');
check('schedule: shifts vs fixed hours', prev('/onboarding/grace', { hasShifts: true }) === '/onboarding/shifts-setup' && prev('/onboarding/grace', { hasShifts: false }) === '/onboarding/hours' && prev('/onboarding/shifts-setup', {}) === '/onboarding/shifts-yes-no' && prev('/onboarding/hours', {}) === '/onboarding/shifts-yes-no');
check('review goes back to the last question (grace time and working days)', prev('/onboarding/review', {}) === '/onboarding/grace');
check('other routes are not part of the sign-up', prev('/login', {}) === null && prev('/(ceo)/home', {}) === null && prev('/onboarding/welcome', {}) === null);
check('slug parsing', onboardingSlug('/onboarding/team-size') === 'team-size' && onboardingSlug('/x') === null);
// every screen's Back leads to a screen that exists in the order, and following Back from review reaches the welcome screen
for (const [label, a] of [['company', { orgType: 'Company / business', hasShifts: false, locationsMode: 'one' }], ['church multi-branch shifts', { orgType: 'Church / ministry', hasShifts: true, locationsMode: 'multiple' }]]) {
  let at = '/onboarding/review', hops = 0;
  while (at && at !== '/onboarding/welcome' && hops < 30) { at = prev(at, a); hops += 1; }
  check(`${label}: pressing Back from review always reaches the very beginning`, at === '/onboarding/welcome', `${at} after ${hops}`);
}
// Back is the reverse of Next for the question screens (a screen's Back target asks a question that comes before it)
const order = ['country', 'company-name', 'org-type', 'industry', 'founder-role', 'team-size', 'location-form', 'work-model', 'shifts-yes-no', 'grace', 'review'];
const full = { country: 'x', companyName: 'x', orgType: 'Company / business', industry: 'x', founderRole: 'Admin', teamSize: '1–10', locationsMode: 'one', locationLat: '1', locationLng: '1', workModel: 'Onsite', hasShifts: false };
for (const slug of ['team-size', 'work-model', 'shifts-yes-no', 'review']) {
  const p = prev(`/onboarding/${slug}`, full).replace('/onboarding/', '');
  check(`Back from ${slug} (${p}) comes earlier in the order`, order.indexOf(p) >= 0 && order.indexOf(p) < order.indexOf(slug), p);
}
console.log(`${n - failed}/${n} onboarding-back checks passed`);
if (failed) process.exit(1);
