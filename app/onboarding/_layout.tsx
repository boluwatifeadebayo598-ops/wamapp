import React, { useEffect } from 'react';
import { BackHandler } from 'react-native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { colors } from '../../src/theme/tokens';
import { sessionHasChosenPassword } from '../../src/lib/onboarding';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { previousOnboardingRoute } from '../../src/lib/onboardingBack';

/** Steps that may be shown without a chosen password (they create it or come before it). */
const PASSWORD_FREE = ['/onboarding/welcome', '/onboarding/create-account', '/onboarding/create-password'];

export default function OnboardingLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { data } = useOnboarding();

  // Phone's Back button: same as the on-screen Back (the previous question), never a leftover screen from the history.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const prev = previousOnboardingRoute(pathname, data);
      if (!prev) return false;
      router.replace(prev as never);
      return true;
    });
    return () => sub.remove();
  }, [pathname, data, router]);

  // Guard: signed in (Google, leftover link, resumed setup) but never chose a password → make them choose one
  // before any other onboarding step, so no founder account is left without a password they know.
  useEffect(() => {
    if (PASSWORD_FREE.some((p) => pathname === p || pathname.endsWith(p))) return;
    let alive = true;
    void sessionHasChosenPassword().then((chosen) => {
      if (alive && chosen === false) router.replace('/onboarding/create-password?mode=session');
    });
    return () => {
      alive = false;
    };
  }, [pathname, router]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
      }}
    />
  );
}
