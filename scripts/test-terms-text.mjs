// Run: node --experimental-strip-types scripts/test-terms-text.mjs
import { translateText, isCompanyWords } from '../src/lib/termsTextCore.ts';
import { DEFAULT_TERMS, resolveTerms } from '../src/lib/orgTerms.ts';
let n = 0, failed = 0;
const check = (name, got, want) => { n += 1; if (got !== want) { failed += 1; console.error(`FAIL ${name}\n   got:  ${got}\n   want: ${want}`); } };
const company = DEFAULT_TERMS.company;
const church = resolveTerms('Church / ministry', {});
const school = resolveTerms('School', {});
const uni = resolveTerms('University / college', {});

// a company sees exactly what it always saw
for (const s of ['Only HR/Admin and the CEO can approve', 'Choose the department this HOD will head.', 'Branch Manager invited', 'Workers in this department', 'Tell HR what you need.']) {
  check(`company unchanged: ${s}`, translateText(s, company), s);
}
check('company words detected', isCompanyWords(company) && !isCompanyWords(church), true);

// church
check('church: approve sentence', translateText('Only HR/Admin and the CEO can approve or reject.', church), 'Only Church Administrator and the Senior Pastor can approve or reject.');
check('church: branch manager phrase', translateText('Branch Manager invited', church), 'Resident Pastor invited');
check('church: lowercase branch manager', translateText('No branch manager yet', church), 'No resident pastor yet');
check('church: HOD in a sentence', translateText('Choose the department this HOD will head.', church), 'Choose the ministry this Head of Ministry will head.');
check('church: article before a vowel title', translateText('You are a HOD', church), 'You are a Head of Ministry');
check('church: standalone HR', translateText('Tell HR what you need.', church), 'Tell Church Administrator what you need.');
check('church: workers plural', translateText('Workers in this department', church), 'Workers in this ministry');
check('church: Head of department (HOD)', translateText('Head of department (HOD)', church), 'Head of Ministry');
check('church: branch and branches', translateText('Pick a branch. All branches are shown. Branch name', church), 'Pick a parish. All parishes are shown. Parish name');
check('church: State / Regional', translateText('State manager and Regional manager', church), 'Zonal Pastor and Regional Pastor');
check('church: CEO possessive', translateText("CEO's approval", church), "Senior Pastor's approval");
check('church: replaced words are not replaced again', translateText('Open as CEO', resolveTerms('Church / ministry', { ceo: 'Branch Overseer' })), 'Open as Branch Overseer');

// school / university
check('school: workers become teachers', translateText('Workers and Worker list', school), 'Teachers and Teacher list');
check('school: campus', translateText('Branch comparison for each branch', school), 'Campus comparison for each campus');
check('school: principal chain', translateText('Goes up to HR / CEO / HOD / your Branch Manager', school), 'Goes up to School Administrator / Proprietor / HOD / your Vice Principal');
check('university: lecturer', translateText('Add a Worker', uni), 'Add a Lecturer');
check('university: vowel title gets "an"', translateText('Ask HR to invite you', uni), 'Ask Registrar to invite you');

// a company that only renamed one title: only that one changes
const custom = resolveTerms('Limited company (Ltd)', { hod: 'Team Lead' });
check('company with one renamed title', translateText('Only HR/Admin and the HOD can approve; the CEO decides.', custom), 'Only HR/Admin and the Team Lead can approve; the CEO decides.');
check('company with one renamed title keeps branch / department', translateText('Branch and department', custom), 'Branch and department');
// a vowel-starting unit
const clinic = resolveTerms('Hospital / clinic', {});
check('hospital: an Unit / a Facility wording', translateText('a department in a branch', clinic), 'a unit in a facility');
check('hospital: an before vowel word', translateText('Create a branch', resolveTerms('Other', { branchUnit: 'Office' })), 'Create an office');
// untouched text
check('text without the words is untouched', translateText('Check in at your location', church), 'Check in at your location');
check('feature names are untouched', translateText('Tickets · Standing · Requests · Check-in', church), 'Tickets · Standing · Requests · Check-in');
check('empty text', translateText('', church), '');
check('words inside other words are untouched', translateText('Choir HRM process', church), 'Choir HRM process');
console.log(`${n - failed}/${n} terms-text checks passed`);
if (failed) process.exit(1);
