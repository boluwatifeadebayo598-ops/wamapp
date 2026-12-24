/**
 * Pure routing decisions for auth / onboarding (no React Native imports, unit-testable in Node).
 *
 * Rules:
 *  - Signed-in + profile active + has org  -> role home.
 *  - Signed-in + no org (signed up but never finished onboarding, or profile row missing)
 *      -> resume organisation set-up where the saved draft left off.
 *  - Removed / deactivated profile -> sign out.
 */

export type ProfileLike = {
  org_id?: string | null;
  role?: string | null;
  active?: boolean | null;
} | null;

export type DraftLike = {
  country?: string;
  orgTypeOther?: string;
  companyName?: string;
  founderRole?: string;
  orgType?: string;
  teamSize?: string;
  industry?: string;
  locationsMode?: string;
  locationName?: string;
  locationLat?: string;
  locationLng?: string;
  workModel?: string;
  hasShifts?: boolean | null;
  shifts?: unknown[];
} | null;

export type OnboardingRoute =
  | '/onboarding/country'
  | '/onboarding/company-name'
  | '/onboarding/founder-role'
  | '/onboarding/org-type'
  | '/onboarding/team-size'
  | '/onboarding/industry'
  | '/onboarding/location-form'
  | '/onboarding/work-model'
  | '/onboarding/shifts-yes-no'
  | '/onboarding/shifts-setup'
  | '/onboarding/review';

import { needsIndustryQuestion } from './orgTerms.ts';

const filled = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

/** First onboarding step whose answer is still missing (account step is skipped: they are already signed in). */
export function nextOnboardingRoute(d: DraftLike | undefined): OnboardingRoute {
  if (!d) return '/onboarding/country';
  // The account step (email + password) sits between the role and the team size; a signed-in person skips it.
  if (!filled(d.country)) return '/onboarding/country';
  if (!filled(d.companyName)) return '/onboarding/company-name';
  if (!filled(d.orgType)) return '/onboarding/org-type';
  // Only a business (or "Other") is asked its industry (right after the type); a church, school, hospital ... already is its industry.
  if (needsIndustryQuestion(d.orgType === 'Other' ? d.orgTypeOther || d.orgType : d.orgType) && !filled(d.industry)) return '/onboarding/industry';
  if (!filled(d.founderRole)) return '/onboarding/founder-role';
  if (!filled(d.teamSize) || !filled(d.locationsMode)) return '/onboarding/team-size';
  if (!filled(d.locationLat) || !filled(d.locationLng)) return '/onboarding/location-form';
  if (!filled(d.workModel)) return '/onboarding/work-model';
  if (d.hasShifts === null || d.hasShifts === undefined) return '/onboarding/shifts-yes-no';
  if (d.hasShifts === true && Array.isArray(d.shifts) && d.shifts.length === 0) return '/onboarding/shifts-setup';
  return '/onboarding/review';
}

export type AuthDestination =
  | { kind: 'home'; role: string }
  | { kind: 'onboarding'; route: OnboardingRoute }
  | { kind: 'removed' };

/** Where a signed-in person belongs, given their (fresh) profile and any saved onboarding draft. */
export function decideAuthDestination(profile: ProfileLike, draft: DraftLike | undefined): AuthDestination {
  if (profile?.active === false) return { kind: 'removed' };
  if (!profile || !profile.org_id) {
    return { kind: 'onboarding', route: nextOnboardingRoute(draft) };
  }
  return { kind: 'home', role: profile.role || 'worker' };
}

/** Routes that a signed-in user must never be sent to / left sitting on via Back. */
export function isAuthEntryPath(path: string): boolean {
  const p = path.replace(/\/+$/, '') || '/';
  return p === '/login' || p === '/onboarding/welcome' || p === '/onboarding/create-account' || p === '/onboarding/create-password';
}
