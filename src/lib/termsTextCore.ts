import { DEFAULT_TERMS, pluralize, type Terms } from './orgTerms.ts';

/**
 * Turns the app's fixed wording ("Only HR/Admin and the CEO can approve") into the organisation's own words
 * ("Only Church Administrator and the Senior Pastor can approve"). Used ONLY on fixed text written in the app's code
 * (see plugins/babel-terms.js): names, chat messages and anything else people type never goes through it.
 *
 * Only titles that differ from the company words are replaced, so a company sees exactly what it always saw (and pays nothing).
 * Pure: unit-tested in scripts/test-terms-text.mjs.
 */
const COMPANY = DEFAULT_TERMS.company;

type Rule = { re: RegExp; to: (m: string, ...g: string[]) => string };

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const low = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const startsUpper = (s: string) => /^[A-Z]/.test(s);
const anFor = (w: string) => ((/^[aeiou]/i.test(w) && !/^(uni|use|eu)/i.test(w)) || /^(hr|hod)\b/i.test(w) ? 'an' : 'a');

/** Replace a phrase, keeping the capital letter the fixed text started with, and fixing a / an in front of it. */
function phraseRule(source: string, target: string): Rule {
  const body = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return {
    re: new RegExp(`(\\b(?:an?\\s+)?)(${body})(?![\\w])`, 'gi'),
    to: (_m, article, found) => {
      const acronym = /^[A-Z]{2,}(\/[A-Za-z]+)?$/.test(target); // CEO, HOD, HR/Admin stay as they are
      const word = startsUpper(found) ? cap(target) : acronym ? target : target.toLowerCase();
      if (!article) return word;
      const a = article.trim();
      const next = anFor(word);
      const fixed = startsUpper(a) ? cap(next) : next;
      return `${fixed} ${word}`;
    },
  };
}

/** The ordered list of replacements for one set of titles (longest phrases first). */
export function buildRules(t: Terms): Rule[] {
  const rules: Rule[] = [];
  const add = (source: string, target: string) => {
    if (target && target.toLowerCase() !== source.toLowerCase()) rules.push(phraseRule(source, target));
  };
  // phrases that contain other titles first
  if (t.hod !== COMPANY.hod) add('Head of department (HOD)', t.hod);
  if (t.hod !== COMPANY.hod) add('Head of department', t.hod);
  add('Branch Manager', t.branch);
  add('State manager', t.state);
  add('Regional manager', t.regional);
  add('HR / Admin', t.hr);
  add('HR/Admin', t.hr);
  if (t.hr !== COMPANY.hr) add('HR', t.hr);
  add('CEO', t.ceo);
  add('HOD', t.hod);
  if (t.worker !== COMPANY.worker) {
    add('Workers', pluralize(t.worker));
    add('Worker', t.worker);
  }
  if (t.branchUnit !== COMPANY.branchUnit) {
    add('Branches', pluralize(t.branchUnit));
    add('Branch', t.branchUnit);
  }
  if (t.departmentUnit !== COMPANY.departmentUnit) {
    add('Departments', pluralize(t.departmentUnit));
    add('Department', t.departmentUnit);
  }
  return rules;
}

/** Same titles as the company defaults: nothing to change. */
export function isCompanyWords(t: Terms): boolean {
  return (Object.keys(COMPANY) as (keyof Terms)[]).every((k) => t[k] === COMPANY[k]);
}

const WORDS = /(CEO|HR|HOD|Branch|branch|Department|department|Worker|worker|manager|Manager|Head of department)/;

/** Translate one piece of fixed text with the given rules. Text with none of the known words is returned untouched. */
export function translateWith(rules: Rule[], text: string): string {
  if (rules.length === 0 || !text || !WORDS.test(text)) return text;
  let out = text;
  // replace in one pass per rule, but never inside text a previous rule already produced: protect with placeholders
  const stash: string[] = [];
  for (const r of rules) {
    out = out.replace(r.re, (...args) => {
      const m = args[0] as string;
      const groups = args.slice(1, -2) as string[];
      stash.push(r.to(m, ...groups));
      return `\u0001${stash.length - 1}\u0002`;
    });
  }
  return out.replace(/\u0001(\d+)\u0002/g, (_m, i) => stash[Number(i)]);
}

/** Convenience for tests and one-off use. */
export function translateText(text: string, t: Terms): string {
  return translateWith(buildRules(t), text);
}
