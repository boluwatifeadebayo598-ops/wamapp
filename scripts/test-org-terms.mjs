// Run: node --experimental-strip-types scripts/test-org-terms.mjs
import * as T from '../src/lib/orgTerms.ts';
let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name} ${extra}`); } };

// every kind defines every key with real text
for (const [kind, terms] of Object.entries(T.DEFAULT_TERMS)) {
  check(`${kind}: all ${T.TERM_KEYS.length} titles present and short`, T.TERM_KEYS.every((k) => typeof terms[k] === 'string' && terms[k].length > 0 && terms[k].length <= T.MAX_TERM_LENGTH));
}
// existing organisations must not change
const co = T.resolveTerms('Company / business', {});
check('company defaults are EXACTLY today\'s words', co.ceo === 'CEO' && co.hr === 'HR/Admin' && co.national === 'Manager' && co.branch === 'Branch Manager' && co.state === 'State manager' && co.regional === 'Regional manager' && co.hod === 'HOD' && co.worker === 'Worker' && co.branchUnit === 'Branch' && co.departmentUnit === 'Department');
check('no org type (old accounts) = company words', T.resolveTerms(null, {}).ceo === 'CEO' && T.resolveTerms('', {}).worker === 'Worker' && T.resolveTerms(undefined, {}).hod === 'HOD');
check('"Other" and free text "Cooperative" = company words', T.resolveTerms('Other', {}).ceo === 'CEO' && T.resolveTerms('Cooperative', {}).ceo === 'CEO');
// the agreed church / school / university titles
const ch = T.resolveTerms('Church / ministry', {});
check('church: Senior Pastor, Resident Pastor, Zonal Pastor, Regional Pastor', ch.ceo === 'Senior Pastor' && ch.branch === 'Resident Pastor' && ch.state === 'Zonal Pastor' && ch.regional === 'Regional Pastor');
const sc = T.resolveTerms('School', {});
check('school: Proprietor, Principal, Vice Principal, Teacher, Zonal / Regional Director', sc.ceo === 'Proprietor' && sc.national === 'Principal' && sc.branch === 'Vice Principal' && sc.worker === 'Teacher' && sc.state === 'Zonal Director' && sc.regional === 'Regional Director');
const un = T.resolveTerms('University / college', {});
check('university: the owner is the Proprietor (a Chancellor is not the founder); Vice Chancellor, Lecturer', un.ceo === 'Proprietor' && un.national === 'Vice Chancellor' && un.worker === 'Lecturer');
// COSA vs Redeemed: same defaults, edited
const redeemed = T.resolveTerms('Church / ministry', { ceo: 'General Overseer', branch: 'Pastor in Charge' });
check('a church can rename the top leader and the branch head; the rest keep their defaults', redeemed.ceo === 'General Overseer' && redeemed.branch === 'Pastor in Charge' && redeemed.state === 'Zonal Pastor');
// kind detection
check('known choices map to their kind', T.ORG_TYPE_CHOICES.every((c) => T.kindOfOrgType(c.value) === c.kind));
check('free text is understood', T.kindOfOrgType('Redeemed Mission Parish') === 'church' && T.kindOfOrgType('Lagos State Polytechnic') === 'university' && T.kindOfOrgType('Bright Academy') === 'school');
// overrides
check('overridesFor stores only what differs from the type defaults', JSON.stringify(T.overridesFor('Church / ministry', { ...T.DEFAULT_TERMS.church, ceo: 'General Overseer' })) === '{"ceo":"General Overseer"}');
check('unchanged titles store nothing', Object.keys(T.overridesFor('School', T.DEFAULT_TERMS.school)).length === 0);
const co2 = T.cleanOverrides({ ceo: '  Pastor  ', hr: '', evil: 'x', worker: '<b>Hi</b>', hod: 'x'.repeat(100) });
check('cleanOverrides drops unknown keys, empty values, markup and long text', co2.ceo === 'Pastor' && !('hr' in co2) && !('evil' in co2) && !/[<>]/.test(co2.worker) && co2.hod === 'x'.repeat(40) && Object.keys(co2).length === 3);
check('cleanTerm of non-text is null', T.cleanTerm(5) === null && T.cleanTerm(null) === null && T.cleanTerm('   ') === null);
// roles
check('role -> title key', T.termKeyOfRole('branch') === 'branch' && T.termKeyOfRole(' CEO ') === 'ceo' && T.termKeyOfRole('wizard') === null && T.termKeyOfRole(null) === null);
check('role title lookup', T.roleTitleFrom(ch, 'ceo') === 'Senior Pastor' && T.roleTitleFrom(ch, 'nobody') === null);
// plural / article
const pl = [['Parish', 'Parishes'], ['Ministry', 'Ministries'], ['Branch', 'Branches'], ['Department', 'Departments'], ['Faculty', 'Faculties'], ['Staff', 'Staff'], ['Worker', 'Workers'], ['Member of staff', 'Members of staff'], ['Field office', 'Field offices'], ['Day', 'Days'], ['Campus', 'Campuses']];
for (const [a, b] of pl) check(`plural ${a} -> ${b}`, T.pluralize(a) === b, T.pluralize(a));
check('articles', T.withArticle('Pastor') === 'a Pastor' && T.withArticle('Administrator') === 'an Administrator' && T.withArticle('HR/Admin') === 'an HR/Admin' && T.withArticle('University Head') === 'a University Head');
check('every editor field has a label and a hint', T.TERM_KEYS.every((k) => T.TERM_LABELS[k].label && T.TERM_LABELS[k].hint));
// simplified organisation types + the questions that follow
check('the sign-up offers 8 simple types, one plain "Company / business"', T.ORG_TYPE_CHOICES.length === 8 && T.ORG_TYPE_CHOICES[0].value === 'Company / business' && !T.ORG_TYPE_CHOICES.some((c) => /partnership|sole|limited/i.test(c.value)));
check('older stored texts still mean a company', ['Limited company (Ltd)', 'Sole proprietorship', 'Partnership'].every((x) => T.kindOfOrgType(x) === 'company' && T.choiceForOrgType(x) === 'Company / business'));
check('industry is asked only of a company or "Other"', T.needsIndustryQuestion('Company / business') && T.needsIndustryQuestion('Other') && T.needsIndustryQuestion('Cooperative') && !['Church / ministry', 'School', 'University / college', 'Hospital / clinic', 'NGO / non-profit', 'Government / agency'].some((x) => T.needsIndustryQuestion(x)));
check('industry is filled in for the others', T.industryFor('Church / ministry', '') === 'Religion & ministry' && T.industryFor('School', 'x') === 'Education' && T.industryFor('University / college', '') === 'Education' && T.industryFor('Hospital / clinic', '') === 'Healthcare' && T.industryFor('Company / business', 'Retail') === 'Retail');
check('a school offers ONE owner word (Proprietor / Founder), never both separately, and never Principal', !T.FOUNDER_CHOICES.school.some((c) => /principal/i.test(c.id)) && T.FOUNDER_CHOICES.school[0].id === 'Proprietor / Founder' && T.FOUNDER_CHOICES.school.filter((c) => !c.admin).length === 1);
check('employee titles are never offered as the owner (Vice Chancellor, Medical Director, Principal)', !Object.values(T.FOUNDER_CHOICES).flat().some((c) => /^(vice chancellor|medical director|principal)$/i.test(c.id)));
check('every type has an "Admin / HR setting this up" choice', Object.values(T.FOUNDER_CHOICES).every((list) => list.some((c) => c.admin && c.id === T.ADMIN_CHOICE_ID)));
check('creator role: Admin -> hr, anything else -> ceo', T.creatorRoleOf('Admin') === 'hr' && T.creatorRoleOf('Senior Pastor') === 'ceo' && T.creatorRoleOf('') === 'ceo' && T.creatorRoleOf(null) === 'ceo');
check('the admin choice never changes the top-leader title', T.founderTitleOverride('Church / ministry', 'Admin') === null && T.founderTitleOverride('Church / ministry', 'General Overseer') === 'General Overseer' && T.founderTitleOverride('School', 'Proprietor') === null);
check('university: the owner is not a Chancellor', !T.FOUNDER_CHOICES.university.some((c) => /chancellor/i.test(c.id)) && T.FOUNDER_CHOICES.university[0].id === 'Proprietor / Founder');
check('company: only Founder / CEO or Admin (no Managing Director, no "Other")', JSON.stringify(T.FOUNDER_CHOICES.company.map((c) => c.id)) === JSON.stringify(['Founder / CEO', 'Admin']));
check('"Other" type uses the same company choices', T.FOUNDER_CHOICES.other === T.FOUNDER_CHOICES.company);
check('no type offers an "Other" role choice', !Object.values(T.FOUNDER_CHOICES).flat().some((c) => /^other$/i.test(c.id)));
check('Founder / CEO sets up as the CEO; Admin as the HR/Admin', T.creatorRoleOf('Founder / CEO') === 'ceo' && T.creatorRoleOf('Admin') === 'hr' && T.founderTitleOverride('Company / business', 'Founder / CEO') === null);
check('church keeps Senior Pastor and General Overseer as the leader choices', JSON.stringify(T.FOUNDER_CHOICES.church.filter((c) => !c.admin).map((c) => c.id)) === JSON.stringify(['Senior Pastor', 'General Overseer']));
check('Chancellor stays available as a title idea for a university', T.TERM_SUGGESTIONS.university.ceo.includes('Chancellor'));
console.log(`${n - failed}/${n} org-terms checks passed`);
if (failed) process.exit(1);
