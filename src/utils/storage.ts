import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OrgMode } from '../data/mock';

const ONBOARDING_KEY = 'stand.hasCompletedOnboarding';
const ONBOARDING_DATA_KEY = 'stand.onboardingData';
const ONBOARDING_DRAFT_KEY = 'stand.onboardingDraft';
const ORG_PREFS_KEY = 'stand.orgPrefs';
const ROLE_KEY = 'stand.demoRole';
const SESSION_KEY = 'stand.sessionLoggedIn';

export async function getHasCompletedOnboarding(): Promise<boolean> {
  const v = await AsyncStorage.getItem(ONBOARDING_KEY);
  return v === 'true';
}

export async function setHasCompletedOnboarding(done: boolean): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_KEY, done ? 'true' : 'false');
}

export async function saveOnboardingData(data: unknown): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_DATA_KEY, JSON.stringify(data));
}

export async function getOnboardingData<T>(): Promise<T | null> {
  const raw = await AsyncStorage.getItem(ONBOARDING_DATA_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** In-progress founder onboarding answers (never includes the password). Lets sign-in resume where they left off. */
export async function saveOnboardingDraft(data: unknown): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(data));
}

export async function getOnboardingDraft<T>(): Promise<T | null> {
  const raw = await AsyncStorage.getItem(ONBOARDING_DRAFT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function clearOnboardingDraft(): Promise<void> {
  await AsyncStorage.removeItem(ONBOARDING_DRAFT_KEY);
}

export type OrgPrefs = { orgMode?: OrgMode; hasRemotes?: boolean };

export async function getOrgPrefs(): Promise<OrgPrefs | null> {
  const raw = await AsyncStorage.getItem(ORG_PREFS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OrgPrefs;
  } catch {
    return null;
  }
}

export async function setOrgPrefs(prefs: OrgPrefs): Promise<void> {
  const prev = (await getOrgPrefs()) ?? {};
  await AsyncStorage.setItem(ORG_PREFS_KEY, JSON.stringify({ ...prev, ...prefs }));
}

/** Dev helper — clear onboarding so welcome flow shows again */
export async function resetOnboarding(): Promise<void> {
  await AsyncStorage.multiRemove([ONBOARDING_KEY, ONBOARDING_DATA_KEY, ONBOARDING_DRAFT_KEY]);
}

export type DemoRole = 'ceo' | 'hr' | 'hod' | 'branch' | 'state' | 'regional' | 'national' | 'worker';

export function homeForRole(
  role: DemoRole,
):
  | '/(hr)/home'
  | '/(ceo)/home'
  | '/(hod)/home'
  | '/(branch)/home'
  | '/(state)/home'
  | '/(regional)/home'
  | '/(national)/home'
  | '/(worker)/home' {
  if (role === 'hr') return '/(hr)/home';
  if (role === 'hod') return '/(hod)/home';
  if (role === 'branch') return '/(branch)/home';
  if (role === 'state') return '/(state)/home';
  if (role === 'regional') return '/(regional)/home';
  if (role === 'national') return '/(national)/home';
  if (role === 'worker') return '/(worker)/home';
  return '/(ceo)/home';
}

export async function getDemoRole(): Promise<DemoRole> {
  const v = await AsyncStorage.getItem(ROLE_KEY);
  if (v === 'hr' || v === 'hod' || v === 'branch' || v === 'state' || v === 'regional' || v === 'national' || v === 'ceo' || v === 'worker') return v;
  return 'worker';
}

/** The role remembered from the last successful sign-in, or null when none was ever stored. */
export async function getStoredRole(): Promise<DemoRole | null> {
  const v = await AsyncStorage.getItem(ROLE_KEY);
  if (v === 'hr' || v === 'hod' || v === 'branch' || v === 'state' || v === 'regional' || v === 'national' || v === 'ceo' || v === 'worker') return v;
  return null;
}

export async function setDemoRole(role: DemoRole): Promise<void> {
  await AsyncStorage.setItem(ROLE_KEY, role);
}

export async function getSessionLoggedIn(): Promise<boolean> {
  const v = await AsyncStorage.getItem(SESSION_KEY);
  return v === 'true';
}

export async function setSessionLoggedIn(loggedIn: boolean): Promise<void> {
  await AsyncStorage.setItem(SESSION_KEY, loggedIn ? 'true' : 'false');
}

/** Clear login session. Keeps onboarding by default; optionally clear role / onboarding. */
export async function clearSession(opts?: {
  clearRole?: boolean;
  clearOnboarding?: boolean;
}): Promise<void> {
  const keys = [SESSION_KEY];
  if (opts?.clearRole) keys.push(ROLE_KEY);
  if (opts?.clearOnboarding) keys.push(ONBOARDING_KEY, ONBOARDING_DATA_KEY, ONBOARDING_DRAFT_KEY);
  await AsyncStorage.multiRemove(keys);
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let signOutInFlight: Promise<void> | null = null;

/**
 * Sign out: clear logged-in flag, demo role, biometrics preference, and Supabase session. Caller navigates to /login.
 * Fast on purpose (it used to wait up to 4 s for the network, so people tapped again and again): the local session is cleared
 * within about a second even with no signal, the server-side clean-up (revoking the session, removing the push token) carries
 * on in the background, and a second tap while one sign-out is running joins it instead of starting another.
 */
export function signOut(): Promise<void> {
  if (!signOutInFlight) {
    signOutInFlight = runSignOut().finally(() => {
      signOutInFlight = null;
    });
  }
  return signOutInFlight;
}

async function runSignOut(): Promise<void> {
  let pushDone: Promise<unknown> = Promise.resolve();
  try {
    const { unregisterPushTokenForDevice } = await import('../lib/push');
    pushDone = unregisterPushTokenForDevice().catch(() => undefined); // needs the session, so it starts BEFORE the session is cleared
    await Promise.race([pushDone, wait(700)]);
  } catch {
    // ignore: never block sign-out
  }
  try {
    const { supabase, supabaseConfigured } = await import('../lib/supabase');
    if (supabaseConfigured) {
      const revoke = supabase.auth.signOut().catch(() => undefined); // revokes the session on the server (network)
      await Promise.race([revoke, wait(800)]);
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined); // always clears this phone, with or without signal
    }
  } catch {
    // ignore: still clear local session
  }
  try {
    const { clearBiometricsPreference, markBiometricUnlocked } = await import('../lib/biometrics');
    await clearBiometricsPreference();
    markBiometricUnlocked();
  } catch {
    // ignore
  }
  // Clear founder onboarding snapshot so a later invitee on this device
  // does not inherit Founder/CEO title from AsyncStorage.
  await clearSession({ clearRole: true, clearOnboarding: true });
}
