// Run: node scripts/test-auth-routing.mjs   (Node >= 22 strips TS types)
import assert from 'node:assert';
import { decideAuthDestination, nextOnboardingRoute, isAuthEntryPath } from '../src/lib/authRouting.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok -', m); };
const full = { country: 'Nigeria', companyName: 'Acme', founderRole: 'CEO', orgType: 'Company', teamSize: '11-50', industry: 'Tech',
  locationsMode: 'one', locationLat: '6.5', locationLng: '3.3', workModel: 'Onsite', hasShifts: false };

ok(decideAuthDestination({ org_id: 'o', role: 'hr', active: true }, null).role === 'hr', 'returning HR -> hr home');
ok(decideAuthDestination({ org_id: 'o', role: 'ceo' }, null).kind === 'home', 'CEO with org -> home even with no draft');
ok(decideAuthDestination({ org_id: null, role: 'worker' }, null).route === '/onboarding/country', 'signed up, no org, no draft -> country (the first question)');
ok(decideAuthDestination(null, null).kind === 'onboarding', 'no profile row -> resume onboarding (never "no invite")');
ok(decideAuthDestination({ org_id: null }, { ...full }).route === '/onboarding/review', 'complete draft -> review');
ok(nextOnboardingRoute({}) === '/onboarding/country', 'the country is the first question');
ok(nextOnboardingRoute({ country: 'Ghana' }) === '/onboarding/company-name', 'then the organisation name');
ok(decideAuthDestination({ org_id: null }, { country: 'Ghana', companyName: 'A' }).route === '/onboarding/org-type', 'resume at org-type (the type comes before the role, so the role choices fit it)');
ok(decideAuthDestination({ org_id: null }, { country: 'Ghana', companyName: 'A', orgType: 'Church / ministry' }).route === '/onboarding/founder-role', 'then who is setting this up');
ok(nextOnboardingRoute({ country: 'Nigeria', companyName: 'A', orgType: 'Company / business' }) === '/onboarding/industry', 'a company is asked its industry right after the type (before who is setting this up)');
ok(nextOnboardingRoute({ country: 'Nigeria', companyName: 'A', orgType: 'Church / ministry' }) === '/onboarding/founder-role', 'a church goes from the type straight to who is setting this up');
const upTo = { country: 'Nigeria', companyName: 'A', founderRole: 'Admin', teamSize: '11-50' };
ok(nextOnboardingRoute({ ...upTo, orgType: 'Church / ministry' }) === '/onboarding/team-size', 'a church is NOT asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'School' }) === '/onboarding/team-size', 'a school is NOT asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'University / college' }) === '/onboarding/team-size', 'a university is NOT asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'Hospital / clinic' }) === '/onboarding/team-size', 'a hospital is NOT asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'Company / business' }) === '/onboarding/industry', 'a company IS asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'Other', orgTypeOther: 'Cooperative' }) === '/onboarding/industry', '"Other" is asked its industry');
ok(nextOnboardingRoute({ ...upTo, orgType: 'Company / business', industry: 'Retail' }) === '/onboarding/team-size', 'once the industry is answered, on to locations');
ok(nextOnboardingRoute({ ...full, locationLat: '' }) === '/onboarding/location-form', 'missing pin -> location-form');
ok(nextOnboardingRoute({ ...full, hasShifts: null }) === '/onboarding/shifts-yes-no', 'shift choice missing');
ok(nextOnboardingRoute({ ...full, hasShifts: true, shifts: [] }) === '/onboarding/shifts-setup', 'chose shifts but added none -> shifts-setup');
ok(decideAuthDestination({ org_id: 'o', active: false }, null).kind === 'removed', 'deactivated -> removed');
for (const r of ['ceo','hr','hod','branch','state','regional','national','worker'])
  ok(decideAuthDestination({ org_id: 'o', role: r }, full).role === r, `role ${r} -> own home`);
ok(isAuthEntryPath('/login') && isAuthEntryPath('/onboarding/welcome') && !isAuthEntryPath('/(ceo)/home'), 'auth entry paths');
console.log('PASS', n);
