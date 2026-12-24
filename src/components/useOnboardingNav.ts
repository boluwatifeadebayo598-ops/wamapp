import { useCallback } from 'react';
import { Alert } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useOnboarding } from '../context/OnboardingContext';
import { previousOnboardingRoute } from '../lib/onboardingBack';
import { signOut } from '../utils/storage';

/**
 * Back and Start over for every sign-up screen. Back follows the order of the questions (see lib/onboardingBack.ts), so it
 * works after the account step too, where the phone's screen history no longer matches the questions.
 */
export function useOnboardingNav() {
  const router = useRouter();
  const pathname = usePathname();
  const { data, reset } = useOnboarding();

  const goBack = useCallback(() => {
    const prev = previousOnboardingRoute(pathname, data);
    if (prev) router.replace(prev as never);
    else if (router.canGoBack()) router.back();
    else router.replace('/onboarding/welcome');
  }, [pathname, data, router]);

  const startOver = useCallback(() => {
    Alert.alert(
      'Start over?',
      'Everything you entered is cleared and you go back to the first question. Nothing has been created yet.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start over',
          style: 'destructive',
          onPress: () => {
            void reset().then(() => router.replace('/onboarding/welcome'));
          },
        },
        {
          text: 'Leave and sign out',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await reset();
              await signOut();
              router.replace('/login');
            })();
          },
        },
      ],
    );
  }, [reset, router]);

  return { goBack, startOver };
}
