import { useSyncExternalStore } from 'react';
import {
  DEFAULT_TERMS,
  pluralize,
  resolveTerms,
  roleTitleFrom,
  type TermOverrides,
  type Terms,
} from './orgTerms';

/**
 * The titles the signed-in person's organisation uses. Synchronous (screens never wait for it), filled in the background
 * by orgTermsSync.ts. Until it is known (or when signed out) it is the company words, i.e. exactly what the app always said.
 */
type State = { orgType: string | null; overrides: TermOverrides; terms: Terms };

let state: State = { orgType: null, overrides: {}, terms: DEFAULT_TERMS.company };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* a listener must never break the store */
    }
  });
}

export function setOrgTerms(orgType: string | null | undefined, overrides: unknown): void {
  const terms = resolveTerms(orgType, overrides);
  const same = state.orgType === (orgType ?? null) && TERM_SAME(state.terms, terms);
  state = { orgType: orgType ?? null, overrides: (overrides && typeof overrides === 'object' ? (overrides as TermOverrides) : {}), terms };
  if (!same) emit();
}

const TERM_SAME = (a: Terms, b: Terms) => (Object.keys(a) as (keyof Terms)[]).every((k) => a[k] === b[k]);

export function resetOrgTerms(): void {
  setOrgTerms(null, {});
}

export function getOrgTerms(): Terms {
  return state.terms;
}
export function getOrgTypeText(): string | null {
  return state.orgType;
}
export function getOrgOverrides(): TermOverrides {
  return state.overrides;
}

export function subscribeOrgTerms(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: re-renders the screen when the organisation's titles change. */
export function useOrgTerms(): Terms {
  return useSyncExternalStore(subscribeOrgTerms, getOrgTerms, getOrgTerms);
}

/** The organisation's word for a database role ("ceo" -> "Senior Pastor"), or null for an unknown role. */
export function roleTitle(role: string | null | undefined): string | null {
  return roleTitleFrom(state.terms, role);
}

/** What a branch / department is called here: unit('branch') = "Parish", unit('branch', true) = "Parishes". */
export function unit(which: 'branch' | 'department', plural = false): string {
  const w = which === 'branch' ? state.terms.branchUnit : state.terms.departmentUnit;
  return plural ? pluralize(w) : w;
}

/** Same words in lower case, for the middle of a sentence ("Choose a parish"). */
export function unitLower(which: 'branch' | 'department', plural = false): string {
  return unit(which, plural).toLowerCase();
}

/**
 * Role word for lists and profiles where the app used a longer plain word for the two generic roles
 * ("Head of department", "Team member"). Any other title, or a changed one, is shown as the organisation wrote it.
 */
export function roleTitleLong(role: string | null | undefined): string | null {
  const t = roleTitle(role);
  if (t === 'HOD' && (role ?? '').trim().toLowerCase() === 'hod') return 'Head of department';
  if (t === 'Worker' && (role ?? '').trim().toLowerCase() === 'worker') return 'Team member';
  return t;
}
