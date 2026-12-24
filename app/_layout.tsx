import React, { useEffect } from 'react';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { OnboardingProvider } from '../src/context/OnboardingContext';
import { AttendanceProvider } from '../src/context/AttendanceContext';
import { ActiveCallProvider } from '../src/context/ActiveCallContext';
import { OrgProvider } from '../src/context/OrgContext';
import { BiometricGate } from '../src/components/BiometricGate';
import { AppErrorFallback } from '../src/components/AppErrorFallback';
import { installGlobalErrorReporting } from '../src/lib/errorReporting';
import { colors } from '../src/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
installGlobalErrorReporting();

/** A crash in any screen shows this (and is reported) instead of a white screen. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <AppErrorFallback error={error} retry={retry} />;
}

export default function RootLayout() {
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <OnboardingProvider>
        <OrgProvider>
          <AttendanceProvider>
            <BiometricGate>
             <ActiveCallProvider>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.bg },
                  animation: 'fade',
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="forgot-password" />
                <Stack.Screen name="auth/callback" />
                <Stack.Screen name="auth/reset-password" />
                <Stack.Screen name="auth/set-password" />
                <Stack.Screen name="auth/home-location" />
                <Stack.Screen name="invite/[token]" />
                <Stack.Screen name="privacy" />
                <Stack.Screen name="terms" />
                <Stack.Screen name="blocked-users" />
                <Stack.Screen name="onboarding" />
                <Stack.Screen name="(ceo)" />
                <Stack.Screen name="(hr)" />
                <Stack.Screen name="(hod)" />
                <Stack.Screen name="(branch)" />
                <Stack.Screen name="(state)" />
                <Stack.Screen name="(regional)" />
                <Stack.Screen name="(national)" />
                <Stack.Screen name="(worker)" />
              </Stack>
             </ActiveCallProvider>
            </BiometricGate>
          </AttendanceProvider>
        </OrgProvider>
      </OnboardingProvider>
    </GestureHandlerRootView>
  );
}
