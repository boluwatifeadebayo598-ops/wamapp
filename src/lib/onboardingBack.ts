import { needsIndustryQuestion } from './orgTerms.ts';

/**
 * Where "Back" goes on every sign-up screen. It follows the QUESTION ORDER, not the phone's screen history: after the account
 * step the history is rewritten (replace), so history-based Back went to the wrong place or nowhere.
 * Pure: unit-tested in scripts/test-onboarding-back.mjs.
 *
 *   welcome > country > company-name > org-type > (industry) > founder-role > (account) > team-size (size + locations)
 *   > (branch-count) > location-form > work-model > shifts-yes-no > (shifts-setup | hours) > grace (grace time + working days) > review
 */
export type BackAnswers = {
  orgType?: string;
  orgTypeOther?: string;
  hasShifts?: boolean | null;
  locationsMode?: string;
};

const SLUGS = [
  'country', 'company-name', 'org-type', 'industry', 'founder-role', 'create-account', 'create-password', 'team-size',
  'branch-count', 'location-form', 'work-model', 'shifts-yes-no', 'shifts-setup', 'hours', 'grace',
  'review',
] as const;

export function onboardingSlug(pathname: string): string | null {
  const m = /\/onboarding\/([a-z-]+)/.exec(pathname);
  return m ? m[1] : null;
}

/** The route Back leads to, or null when the screen is not part of the sign-up questions. */
export function previousOnboardingRoute(pathname: string, a: BackAnswers): string | null {
  const slug = onboardingSlug(pathname);
  if (!slug || !(SLUGS as readonly string[]).includes(slug)) return null;
  const typeText = a.orgType === 'Other' ? a.orgTypeOther || a.orgType : a.orgType;
  switch (slug) {
    case 'country': return '/onboarding/welcome';
    case 'company-name': return '/onboarding/country';
    case 'org-type': return '/onboarding/company-name';
    case 'industry': return '/onboarding/org-type';
    case 'founder-role': return needsIndustryQuestion(typeText) ? '/onboarding/industry' : '/onboarding/org-type';
    case 'create-account': return '/onboarding/founder-role';
    case 'create-password': return '/onboarding/create-account';
    case 'team-size': return '/onboarding/founder-role'; // the account step is skipped on the way back: it already exists
    case 'branch-count': return '/onboarding/team-size';
    case 'location-form': return a.locationsMode === 'multiple' ? '/onboarding/branch-count' : '/onboarding/team-size';
    case 'work-model': return '/onboarding/location-form';
    case 'shifts-yes-no': return '/onboarding/work-model';
    case 'shifts-setup': return '/onboarding/shifts-yes-no';
    case 'hours': return '/onboarding/shifts-yes-no';
    case 'grace': return a.hasShifts ? '/onboarding/shifts-setup' : '/onboarding/hours';
    case 'review': return '/onboarding/grace';
    default: return null;
  }
}
