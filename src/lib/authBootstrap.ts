import { ensureGeneral } from './chat';
import { invalidateCatalog } from './orgCatalogStore';
import { acceptPendingInviteForSession } from './invites';
import { registerPushTokenForSession } from './push';
import { decideAuthDestination, type OnboardingRoute } from './authRouting';
import { getMyProfileStrict, hasLiveSession, invalidateMyProfile } from './session';
import { supabase, supabaseConfigured } from './supabase';
import {
  getOnboardingDraft,
  homeForRole,
  resetOnboarding,
  setDemoRole,
  setHasCompletedOnboarding,
  setSessionLoggedIn,
  signOut,
  type DemoRole,
} from '../utils/storage';

export type AuthBootstrapResult = {
  ok: boolean;
  role: DemoRole;
  home: ReturnType<typeof homeForRole> | OnboardingRoute;
  /** True when a pending invite was attached on this sign-in */
  acceptedInvite: boolean;
  /**
   * True when a legacy magic-link session just claimed an invite and should
   * still choose a password. Password email-join skips this (password set at claim).
   */
  needsPasswordSetup: boolean;
  /**
   * True when the account exists but has no organisation yet (signed up, onboarding not finished,
   * or profile row missing). `home` is then the onboarding step to resume at, not a role home.
   */
  needsOnboarding: boolean;
  error?: string;
};

/** Repair a missing profile row / unlinked founder org on the server (043). Non-fatal when 043 is not applied. */
async function repairMyAccount(): Promise<void> {
  try {
    await supabase.rpc('ensure_my_profile');
  } catch {
    // function missing (043 not applied) or network: sign-in still resumes onboarding
  }
  invalidateMyProfile();
  invalidateCatalog(); // a new / different organisation: pick-lists must be re-read
}

/**
 * After any successful auth (password sign-in/sign-up, Google, or legacy link):
 * auto-accept pending invite/onboard by email when profile has no org, then
 * persist role/session. Used by login, auth callback, and index bootstrap.
 *
 * Security: first join claims a seat only when auth email matches a pending invite;
 * returning users sign in with email + password.
 */
export async function bootstrapSessionAfterAuth(opts?: {
  /** Force password-setup prompt (legacy magic-link join) */
  preferPasswordSetup?: boolean;
  /** Password already chosen at claim / returning sign-in — go straight home */
  skipPasswordSetup?: boolean;
}): Promise<AuthBootstrapResult> {
  const fallback: AuthBootstrapResult = {
    ok: false,
    role: 'worker',
    home: homeForRole('worker'),
    acceptedInvite: false,
    needsPasswordSetup: false,
    needsOnboarding: false,
  };

  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ...fallback, error: 'No live session' };
  }

  let acceptedInvite = false;
  try {
    const accept = await acceptPendingInviteForSession();
    acceptedInvite = Boolean(accept.ok && accept.id);
    if (accept.ok && accept.id) {
      // Drop any leftover founder onboarding snapshot from a prior account
      // on this device so profile headers don't show Founder/CEO.
      try {
        await resetOnboarding();
      } catch {
        // non-fatal
      }
      try {
        await ensureGeneral();
      } catch {
        // Non-fatal — General is also ensured on first Chats open
      }
    }
  } catch {
    // Non-fatal — already attached or no pending invite
  }

  let role: DemoRole = 'worker';
  let onboardingRoute: OnboardingRoute | null = null;
  try {
    let fetched = await getMyProfileStrict();
    // No profile row, or a profile with no org and no invite to claim: ask the server to repair
    // (create the row / re-attach a founder to the org they created) before deciding they must onboard.
    if (fetched.state === 'missing' || (fetched.state === 'ok' && !fetched.profile.org_id)) {
      await repairMyAccount();
      fetched = await getMyProfileStrict();
    }
    if (fetched.state === 'error') {
      // Offline / server hiccup: never guess "needs onboarding". Caller keeps the session.
      return { ...fallback, error: 'Could not reach the server. Check your connection and try again.' };
    }
    const draft = await getOnboardingDraft<Record<string, string>>();
    const dest = decideAuthDestination(fetched.state === 'ok' ? fetched.profile : null, draft);
    if (dest.kind === 'removed') {
      // Removed / deactivated by HR or the CEO: no session, no push, no data.
      await signOut();
      return {
        ...fallback,
        error: 'Your access to this organisation has been removed. Contact your HR or CEO.',
      };
    }
    if (dest.kind === 'onboarding') {
      onboardingRoute = dest.route;
      role = 'ceo';
    } else {
      role = dest.role as DemoRole;
    }
  } catch {
    return { ...fallback, error: 'Could not reach the server. Check your connection and try again.' };
  }

  if (onboardingRoute) {
    // Unfinished founder: keep them signed in and send them to the step they left off at.
    await setDemoRole('ceo');
    await setHasCompletedOnboarding(false);
    await setSessionLoggedIn(true);
    return {
      ok: true,
      role: 'ceo',
      home: onboardingRoute,
      acceptedInvite,
      needsPasswordSetup: false,
      needsOnboarding: true,
    };
  }

  await setDemoRole(role);
  await setHasCompletedOnboarding(true);
  await setSessionLoggedIn(true);
  void registerPushTokenForSession();

  const needsPasswordSetup =
    !opts?.skipPasswordSetup &&
    (acceptedInvite || Boolean(opts?.preferPasswordSetup));

  return {
    ok: true,
    role,
    home: homeForRole(role),
    acceptedInvite,
    needsPasswordSetup,
    needsOnboarding: false,
  };
}

/** Refresh profile role from Supabase into local storage (no invite logic). */
export async function syncLocalRoleFromProfile(): Promise<DemoRole> {
  let role: DemoRole = 'worker';
  if (!supabaseConfigured) return role;
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user?.id;
  if (!uid) return role;
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', uid)
    .maybeSingle();
  if (profile?.role) role = profile.role as DemoRole;
  await setDemoRole(role);
  return role;
}
