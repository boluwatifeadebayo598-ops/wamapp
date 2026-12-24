import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import {
  getDemoRole,
  getStoredRole,
  getSessionLoggedIn,
  homeForRole,
  setSessionLoggedIn,
  type DemoRole,
} from '../src/utils/storage';
import { bootstrapSessionAfterAuth } from '../src/lib/authBootstrap';
import { hasLiveSession } from '../src/lib/session';
import { allowDemoLogin } from '../src/lib/appEnv';
import { colors } from '../src/theme/tokens';

/** Same checks as a normal start, run after the Home is already on screen. Redirects only when the answer differs. */
async function verifyInBackground(shownRole: DemoRole): Promise<void> {
  try {
    const boot = await bootstrapSessionAfterAuth();
    if (boot.ok) {
      await setSessionLoggedIn(true);
      if (boot.needsOnboarding) router.replace(boot.home as never);
      else if (boot.needsPasswordSetup) router.replace('/auth/set-password' as never);
      else if (boot.role !== shownRole) router.replace(homeForRole(boot.role) as never);
    } else if (!(await hasLiveSession())) {
      router.replace('/login' as never); // removed or signed out while we were looking
    }
    // not ok but still signed in (offline / server hiccup): keep the screen, the session is kept
  } catch {
    /* offline: keep what is on screen */
  }
}

export default function Index() {
  const [ready, setReady] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [role, setRole] = useState<DemoRole>('ceo');
  const [needsPasswordSetup, setNeedsPasswordSetup] = useState(false);
  const [resumeRoute, setResumeRoute] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [session, r, live, stored] = await Promise.all([
        getSessionLoggedIn(),
        getDemoRole(),
        hasLiveSession(),
        getStoredRole(),
      ]);

      // Fast start: someone who signed in before opens straight onto their Home (cached data paints at once).
      // The server checks (invite, profile, role, removed account) used to run BEFORE anything was shown (2-3 round trips,
      // 5-6 s on a slow network); they now run behind the screen and redirect only if something changed.
      if (live && session && stored) {
        setLoggedIn(true);
        setRole(stored);
        setReady(true);
        void verifyInBackground(stored);
        return;
      }

      if (live) {
        const boot = await bootstrapSessionAfterAuth();
        if (!alive) return;
        if (boot.ok) {
          await setSessionLoggedIn(true);
          setLoggedIn(true);
          setRole(boot.role);
          setNeedsPasswordSetup(boot.needsPasswordSetup);
          setResumeRoute(boot.needsOnboarding ? boot.home : null);
          setReady(true);
          return;
        }
      }

      if (live && !session) {
        await setSessionLoggedIn(true);
      }
      if (alive) {
        setLoggedIn(live || (allowDemoLogin() && session));
        setRole(r);
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
        }}
      >
        <ActivityIndicator color={colors.teal} />
      </View>
    );
  }

  if (!loggedIn) return <Redirect href="/login" />;
  if (resumeRoute) return <Redirect href={resumeRoute as never} />;
  if (needsPasswordSetup) return <Redirect href="/auth/set-password" />;
  return <Redirect href={homeForRole(role)} />;
}
