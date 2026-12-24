/**
 * Organisation titles. Only WORDS change here: the 8 database roles and what they may do stay the same, and feature names
 * (Check-in, Tickets, Standing, Requests ...) are never touched.
 *
 *   database role   what it is                                   company default
 *   ceo             top leader, decides requests and tickets      CEO
 *   hr              admin office of a branch (decides too)        HR/Admin
 *   national        oversees the whole organisation               Manager
 *   branch          oversees one branch                           Branch Manager
 *   state           oversees the branches of a state              State manager
 *   regional        oversees the branches of a region             Regional manager
 *   hod             head of a department                          HOD
 *   worker          staff member                                  Worker
 *
 * Each organisation type has DEFAULT titles; the founder (CEO) can change any of them. The database stores only the
 * titles that were changed (organizations.terms, SQL 084); everything else comes from the defaults of the organisation type.
 * Pure: unit-tested in scripts/test-org-terms.mjs.
 */

export const TERM_KEYS = ['ceo', 'hr', 'national', 'branch', 'state', 'regional', 'hod', 'worker', 'branchUnit', 'departmentUnit'] as const;
export type TermKey = (typeof TERM_KEYS)[number];
export type Terms = Record<TermKey, string>;
export type TermOverrides = Partial<Record<TermKey, string>>;

export const ROLE_TERM_KEYS = ['ceo', 'hr', 'national', 'branch', 'state', 'regional', 'hod', 'worker'] as const;

/** What a field is called in the editor, and what it does (so a founder knows which title to type where). */
export const TERM_LABELS: Record<TermKey, { label: string; hint: string }> = {
  ceo: { label: 'Top leader', hint: 'Sees everything, approves requests and tickets' },
  national: { label: 'Overall manager', hint: 'Oversees the whole organisation' },
  hr: { label: 'Admin office', hint: 'Handles requests, tickets and people in a branch' },
  branch: { label: 'Branch head', hint: 'Oversees one branch' },
  state: { label: 'State head', hint: 'Oversees the branches of a state' },
  regional: { label: 'Regional head', hint: 'Oversees the branches of a region' },
  hod: { label: 'Head of department', hint: 'Leads one department' },
  worker: { label: 'Staff member', hint: 'Everyone else' },
  branchUnit: { label: 'A branch is called', hint: 'For example Parish, Campus, Facility' },
  departmentUnit: { label: 'A department is called', hint: 'For example Ministry, Faculty, Unit' },
};

export type OrgKind = 'company' | 'church' | 'school' | 'university' | 'hospital' | 'ngo' | 'government' | 'other';

export const DEFAULT_TERMS: Record<OrgKind, Terms> = {
  company: {
    ceo: 'CEO', hr: 'HR/Admin', national: 'Manager', branch: 'Branch Manager', state: 'State manager', regional: 'Regional manager',
    hod: 'HOD', worker: 'Worker', branchUnit: 'Branch', departmentUnit: 'Department',
  },
  church: {
    ceo: 'Senior Pastor', hr: 'Church Administrator', national: 'Assistant Senior Pastor', branch: 'Resident Pastor', state: 'Zonal Pastor',
    regional: 'Regional Pastor', hod: 'Head of Ministry', worker: 'Worker', branchUnit: 'Parish', departmentUnit: 'Ministry',
  },
  school: {
    ceo: 'Proprietor', hr: 'School Administrator', national: 'Principal', branch: 'Vice Principal', state: 'Zonal Director',
    regional: 'Regional Director', hod: 'HOD', worker: 'Teacher', branchUnit: 'Campus', departmentUnit: 'Department',
  },
  university: {
    ceo: 'Proprietor', hr: 'Registrar', national: 'Vice Chancellor', branch: 'Provost', state: 'State manager', regional: 'Regional manager',
    hod: 'Head of Department', worker: 'Lecturer', branchUnit: 'Campus', departmentUnit: 'Department',
  },
  hospital: {
    ceo: 'Proprietor', hr: 'Hospital Administrator', national: 'Medical Director', branch: 'Facility Manager', state: 'State manager',
    regional: 'Regional manager', hod: 'Head of Unit', worker: 'Staff', branchUnit: 'Facility', departmentUnit: 'Unit',
  },
  ngo: {
    ceo: 'Executive Director', hr: 'Admin Officer', national: 'Programme Director', branch: 'Field Office Manager', state: 'State Coordinator',
    regional: 'Regional Coordinator', hod: 'Programme Lead', worker: 'Officer', branchUnit: 'Field office', departmentUnit: 'Programme',
  },
  government: {
    ceo: 'Director General', hr: 'Admin Officer', national: 'Permanent Secretary', branch: 'Office Head', state: 'State Director',
    regional: 'Regional Director', hod: 'Head of Department', worker: 'Staff', branchUnit: 'Office', departmentUnit: 'Department',
  },
  other: {
    ceo: 'CEO', hr: 'HR/Admin', national: 'Manager', branch: 'Branch Manager', state: 'State manager', regional: 'Regional manager',
    hod: 'HOD', worker: 'Worker', branchUnit: 'Branch', departmentUnit: 'Department',
  },
};

/** What the sign-up screen offers. `value` is stored in organizations.org_type. */
export const ORG_TYPE_CHOICES: { value: string; kind: OrgKind; hint?: string }[] = [
  { value: 'Company / business', kind: 'company', hint: 'Any business: limited or not, big or small' },
  { value: 'Church / ministry', kind: 'church', hint: 'Senior Pastor, Resident Pastor, ministries' },
  { value: 'School', kind: 'school', hint: 'Proprietor, Principal, Teachers' },
  { value: 'University / college', kind: 'university', hint: 'Proprietor, Vice Chancellor, Lecturers' },
  { value: 'Hospital / clinic', kind: 'hospital' },
  { value: 'NGO / non-profit', kind: 'ngo' },
  { value: 'Government / agency', kind: 'government' },
  { value: 'Other', kind: 'other', hint: 'Something else: you choose the wording' },
];

/** Older sign-ups stored these texts; they are all just "a company". */
const LEGACY_COMPANY = /^(limited company( \(ltd\))?|sole proprietorship|partnership|ngo \/ non-profit)$/i;

/**
 * Only a business (or "Other") is asked what industry it is in. A church, school, university, hospital, NGO or government
 * body already is its industry, so asking again is noise; the answer is filled in for them.
 */
export function needsIndustryQuestion(orgType: string | null | undefined): boolean {
  const k = kindOfOrgType(orgType);
  return k === 'company' || k === 'other';
}

export const INDUSTRY_FOR_KIND: Record<OrgKind, string> = {
  company: '',
  other: '',
  church: 'Religion & ministry',
  school: 'Education',
  university: 'Education',
  hospital: 'Healthcare',
  ngo: 'Non-profit',
  government: 'Government / public sector',
};

/** The industry to store: what they picked, or the one their type already means. */
export function industryFor(orgType: string | null | undefined, picked: string | null | undefined): string {
  return needsIndustryQuestion(orgType) ? (picked ?? '') : INDUSTRY_FOR_KIND[kindOfOrgType(orgType)];
}

/** The sign-up choice that matches a stored organisation type text (older texts map to their kind's choice; unknown text = "Other"). */
export function choiceForOrgType(orgType: string | null | undefined): string {
  const t = (orgType ?? '').trim();
  if (!t) return ORG_TYPE_CHOICES[0].value;
  const exact = ORG_TYPE_CHOICES.find((c) => c.value.toLowerCase() === t.toLowerCase());
  if (exact) return exact.value;
  if (LEGACY_COMPANY.test(t)) return t.toLowerCase().startsWith('ngo') ? 'NGO / non-profit' : 'Company / business';
  const kind = kindOfOrgType(t);
  return ORG_TYPE_CHOICES.find((c) => c.kind === kind && kind !== 'other' && kind !== 'company')?.value ?? 'Other';
}

/** The kind for a stored organisation type text (anything unknown, including free text from "Other", is company words). */
export function kindOfOrgType(orgType: string | null | undefined): OrgKind {
  const t = (orgType ?? '').trim().toLowerCase();
  if (!t) return 'company';
  const hit = ORG_TYPE_CHOICES.find((c) => c.value.toLowerCase() === t);
  if (hit) return hit.kind;
  if (/^ngo \/ non-profit$/.test(t)) return 'ngo';
  if (LEGACY_COMPANY.test(t)) return 'company';
  if (/church|ministry|mosque|parish|cathedral|assembly/.test(t)) return 'church';
  if (/universit|college|polytechnic|institute of/.test(t)) return 'university';
  if (/school|academy|nursery|primary|secondary/.test(t)) return 'school';
  if (/hospital|clinic|health/.test(t)) return 'hospital';
  if (/ngo|non-?profit|foundation|charity/.test(t)) return 'ngo';
  if (/government|agency|ministry of|council|commission/.test(t)) return 'government';
  return 'company';
}

export const MAX_TERM_LENGTH = 40;

/** One typed title -> clean text, or null when empty / invalid (empty means "use the default"). */
export function cleanTerm(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!v) return null;
  return v.slice(0, MAX_TERM_LENGTH);
}

/** Only keep known keys with real text (what the database also does). */
export function cleanOverrides(input: unknown): TermOverrides {
  const out: TermOverrides = {};
  if (!input || typeof input !== 'object') return out;
  for (const k of TERM_KEYS) {
    const v = cleanTerm((input as Record<string, unknown>)[k]);
    if (v) out[k] = v;
  }
  return out;
}

/** The titles an organisation shows: defaults of its type, with its own changes on top. */
export function resolveTerms(orgType: string | null | undefined, overrides: unknown): Terms {
  return { ...DEFAULT_TERMS[kindOfOrgType(orgType)], ...cleanOverrides(overrides) };
}

/** The changes needed to turn the defaults of `orgType` into `wanted` (what is stored in the database). */
export function overridesFor(orgType: string | null | undefined, wanted: Partial<Terms>): TermOverrides {
  const base = DEFAULT_TERMS[kindOfOrgType(orgType)];
  const out: TermOverrides = {};
  for (const k of TERM_KEYS) {
    const v = cleanTerm(wanted[k]);
    if (v && v !== base[k]) out[k] = v;
  }
  return out;
}

/** Database role value -> its title key. Unknown roles have no title (the caller shows the raw role). */
export function termKeyOfRole(role: string | null | undefined): (typeof ROLE_TERM_KEYS)[number] | null {
  const r = (role ?? '').trim().toLowerCase();
  return (ROLE_TERM_KEYS as readonly string[]).includes(r) ? (r as (typeof ROLE_TERM_KEYS)[number]) : null;
}

/** "Parish" -> "Parishes", "Ministry" -> "Ministries", "Member of staff" -> "Members of staff". */
export function pluralize(word: string): string {
  const w = word.trim();
  if (!w) return w;
  const of = /^(.*?)(\s+(?:of|in|for|at)\s+.*)$/i.exec(w);
  if (of) return `${pluralize(of[1])}${of[2]}`;
  const last = /^(.*\s)?(\S+)$/.exec(w);
  const head = last?.[1] ?? '';
  const base = last?.[2] ?? w;
  let p: string;
  if (/(staff|clergy|crew)$/i.test(base)) p = base; // "Staff" stays "Staff"
  else if (/[^aeiou]y$/i.test(base)) p = `${base.slice(0, -1)}ies`;
  else if (/(s|x|z|ch|sh)$/i.test(base)) p = `${base}es`;
  else p = `${base}s`;
  return `${head}${p}`;
}

/** "a Pastor" / "an Administrator". */
export function withArticle(word: string): string {
  const w = word.trim();
  const an = (/^[aeiou]/i.test(w) && !/^(uni|use|eu)/i.test(w)) || /^(hr|hod)\b/i.test(w);
  return `${an ? 'an' : 'a'} ${w}`;
}

export function roleTitleFrom(terms: Terms, role: string | null | undefined): string | null {
  const k = termKeyOfRole(role);
  return k ? terms[k] : null;
}

/**
 * "Your role" choices at sign-up, per organisation type. `asTitle` = the choice is a real title for the top leader of that
 * kind of organisation, so it becomes the organisation's top-leader title (the others only describe the founder).
 */
export type FounderChoice = { id: string; sub: string; asTitle?: boolean; admin?: boolean };

/** The choice that means "I am the admin / HR setting this up; the top leader joins later by invite". */
export const ADMIN_CHOICE_ID = 'Admin';

/** Employees (a Principal, a Vice Chancellor, a Medical Director) are NOT offered as the person who owns the organisation. */
const adminChoice = (leader: string): FounderChoice => ({
  id: ADMIN_CHOICE_ID,
  sub: `I am the admin / HR setting this up. The ${leader} joins when I invite them.`,
  admin: true,
});

const GENERIC_FOUNDER: FounderChoice[] = [
  { id: 'Founder / CEO', sub: 'I own or lead the organisation' },
  adminChoice('CEO'),
];

/** One word for the owner (never "Proprietor" AND "Founder"): they mean the same person. */
const OWNER: FounderChoice = { id: 'Proprietor / Founder', sub: 'I own or started it' };

export const FOUNDER_CHOICES: Record<OrgKind, FounderChoice[]> = {
  company: GENERIC_FOUNDER,
  other: GENERIC_FOUNDER,
  church: [
    { id: 'Senior Pastor', sub: 'I lead the church and approve requests', asTitle: true },
    { id: 'General Overseer', sub: 'I lead the whole ministry', asTitle: true },
    adminChoice('Senior Pastor'),
  ],
  school: [OWNER, adminChoice('Proprietor')],
  university: [OWNER, adminChoice('Proprietor')],
  hospital: [OWNER, adminChoice('Proprietor')],
  ngo: [{ id: 'Founder / Executive Director', sub: 'I started or lead the organisation' }, adminChoice('Executive Director')],
  government: [{ id: 'Director General', sub: 'I head the agency' }, adminChoice('Director General')],
};

/** 'hr' when the person setting up is the admin, otherwise 'ceo'. */
export function creatorRoleOf(founderRole: string | null | undefined): 'ceo' | 'hr' {
  return (founderRole ?? '').trim() === ADMIN_CHOICE_ID ? 'hr' : 'ceo';
}

/** The top-leader title implied by the founder's choice, or null (the type's default applies). */
export function founderTitleOverride(orgType: string | null | undefined, founderRole: string | null | undefined): string | null {
  const choice = FOUNDER_CHOICES[kindOfOrgType(orgType)].find((c) => c.id === (founderRole ?? '').trim());
  if (!choice?.asTitle) return null;
  return choice.id === DEFAULT_TERMS[kindOfOrgType(orgType)].ceo ? null : choice.id;
}

/** Ideas shown under a title field, so a church can pick "Point Man" or "General Overseer" in one tap (any text can still be typed). */
export const TERM_SUGGESTIONS: Partial<Record<OrgKind, Partial<Record<TermKey, string[]>>>> = {
  church: {
    ceo: ['Senior Pastor', 'General Overseer', 'Presiding Pastor', 'Lead Pastor'],
    national: ['Assistant Senior Pastor', 'Assistant General Overseer', 'General Superintendent'],
    branch: ['Resident Pastor', 'Branch Pastor', 'Point Man', 'Pastor in Charge'],
    hr: ['Church Administrator', 'Admin Pastor', 'Secretary'],
    state: ['Zonal Pastor', 'State Overseer', 'Provincial Pastor'],
    regional: ['Regional Pastor', 'Regional Overseer'],
    hod: ['Head of Ministry', 'Ministry Leader', 'HOD'],
    worker: ['Worker', 'Member of staff', 'Volunteer'],
    branchUnit: ['Parish', 'Branch', 'Assembly', 'Province'],
    departmentUnit: ['Ministry', 'Department', 'Unit'],
  },
  school: {
    ceo: ['Proprietor', 'Proprietress', 'Chairman', 'Director'],
    national: ['Principal', 'Head Teacher', 'Headmaster'],
    branch: ['Vice Principal', 'Head of Campus', 'Branch Head'],
    hr: ['School Administrator', 'Bursar', 'Registrar'],
    hod: ['HOD', 'Head of Department', 'Class Teacher'],
    worker: ['Teacher', 'Staff', 'Class Teacher'],
  },
  university: {
    ceo: ['Proprietor', 'Chancellor', 'Pro-Chancellor', 'Founder'],
    national: ['Vice Chancellor', 'Rector', 'Provost', 'Chancellor'],
    branch: ['Provost', 'Campus Director', 'Dean'],
    hr: ['Registrar', 'Bursar', 'Director of Administration'],
    hod: ['Head of Department', 'Dean', 'HOD'],
    worker: ['Lecturer', 'Staff', 'Assistant Lecturer'],
    departmentUnit: ['Department', 'Faculty', 'School'],
  },
  company: {
    ceo: ['CEO', 'Managing Director', 'Chairman', 'Owner'],
    national: ['Manager', 'General Manager', 'Operations Manager'],
    branch: ['Branch Manager', 'Store Manager', 'Site Manager'],
    hr: ['HR/Admin', 'Admin Officer', 'Office Manager'],
    hod: ['HOD', 'Team Lead', 'Supervisor'],
    worker: ['Worker', 'Employee', 'Staff'],
  },
};
