import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  authenticateWithBiometrics,
  getBiometricUnlockLabel,
  getBiometricsEnabled,
  isBiometricUnlocked,
  markBiometricLocked,
  markBiometricUnlocked,
  shouldRequireBiometricGate,
  subscribeBiometricUnlock,
} from '../lib/biometrics';
import { getMyProfile, hasLiveSession, isProfileInactive } from '../lib/session';
import { allowDemoLogin } from '../lib/appEnv';
import { colors, font } from '../theme/tokens';
import { getSessionLoggedIn, signOut } from '../utils/storage';
import { Button } from './Button';

type GatePhase = 'pending' | 'open' | 'locked';

/**
 * Overlay lock when a persisted session exists and biometrics are enabled.
 * - Cold start / return from background → challenge (Face ID / fingerprint / passcode).
 * - No hardware (simulator) or preference off → stay signed in, no password forced.
 * - Sign out from lock clears session + biometric preference.
 */
export function BiometricGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [phase, setPhase] = useState<GatePhase>('open');
  const [label, setLabel] = useState('biometrics');
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  /** Removed / deactivated people are signed out as soon as the app is opened or foregrounded. */
  const signOutIfInactive = useCallback(async () => {
    try {
      if (!(await hasLiveSession())) return;
      const me = await getMyProfile();
      if (isProfileInactive(me)) {
        await signOut();
        markBiometricUnlocked();
        setPhase('open');
        router.replace('/login');
      }
    } catch {
      // network / transient: keep the session, RLS already hides all org data from inactive users
    }
  }, [router]);

  const evaluate = useCallback(async (opts?: { autoPrompt?: boolean }) => {
    try {
      const [live, demoSession, requireGate] = await Promise.all([
        hasLiveSession(),
        getSessionLoggedIn(),
        shouldRequireBiometricGate(),
      ]);
      const hasSession = live || (allowDemoLogin() && demoSession);

      if (!hasSession || !requireGate) {
        if (!requireGate) markBiometricUnlocked();
        setPhase('open');
        return;
      }

      if (isBiometricUnlocked()) {
        setPhase('open');
        return;
      }

      const unlockLabel = await getBiometricUnlockLabel();
      setLabel(unlockLabel);
      setPhase('locked');

      if (opts?.autoPrompt) {
        setAuthLoading(true);
        setError(undefined);
        const result = await authenticateWithBiometrics({
          promptMessage: `Unlock Wamapp with ${unlockLabel}`,
        });
        setAuthLoading(false);
        if (result.success) {
          setPhase('open');
        } else if (
          result.error &&
          result.error !== 'user_cancel' &&
          result.error !== 'system_cancel'
        ) {
          setError('Could not unlock. Try again, or sign out.');
        }
      }
    } catch {
      // Fail open: stay signed in without forcing password.
      markBiometricUnlocked();
      setPhase('open');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Avoid covering login for users without biometrics; only pending when preference is on.
      const enabled = await getBiometricsEnabled();
      if (cancelled) return;
      if (enabled && !isBiometricUnlocked()) {
        setPhase('pending');
      }
      await evaluate({ autoPrompt: true });
      void signOutIfInactive();
    })();
    const unsub = subscribeBiometricUnlock(() => {
      if (isBiometricUnlocked()) {
        setPhase('open');
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [evaluate, signOutIfInactive]);

  useEffect(() => {
    let prev: AppStateStatus = AppState.currentState;
    const onChange = (next: AppStateStatus) => {
      // Only re-lock after a true background (not Control Center / inactive).
      if (prev === 'background' && next === 'active') {
        void signOutIfInactive();
        void (async () => {
          const requireGate = await shouldRequireBiometricGate();
          if (!requireGate) {
            markBiometricUnlocked();
            setPhase('open');
            return;
          }
          markBiometricLocked();
          setPhase('pending');
          await evaluate({ autoPrompt: true });
        })();
      } else if (next === 'background') {
        void (async () => {
          if (await shouldRequireBiometricGate()) {
            markBiometricLocked();
          }
        })();
      }
      prev = next;
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [evaluate, signOutIfInactive]);

  const onUnlock = async () => {
    setAuthLoading(true);
    setError(undefined);
    const result = await authenticateWithBiometrics({
      promptMessage: `Unlock Wamapp with ${label}`,
    });
    setAuthLoading(false);
    if (result.success) {
      setPhase('open');
    } else if (result.error === 'unavailable') {
      markBiometricUnlocked();
      setPhase('open');
    } else if (
      result.error &&
      result.error !== 'user_cancel' &&
      result.error !== 'system_cancel'
    ) {
      setError('Could not unlock. Try again, or sign out.');
    }
  };

  const onSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOut();
      markBiometricUnlocked();
      setPhase('open');
      router.replace('/login');
    } finally {
      setAuthLoading(false);
    }
  };

  const showOverlay = phase === 'pending' || phase === 'locked';

  return (
    <View style={{ flex: 1 }}>
      {children}
      {showOverlay ? (
        <View style={styles.overlay} accessibilityViewIsModal>
          {phase === 'pending' ? (
            <ActivityIndicator color={colors.teal} size="large" />
          ) : (
            <>
              <Image
                source={require('../../assets/wamapp-logo.png')}
                style={styles.logo}
              />
              <Text style={styles.brand}>Wamapp</Text>
              <Text style={styles.title}>Unlock to continue</Text>
              <Text style={styles.sub}>
                You're still signed in. Use {label} or your device passcode.
              </Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.actions}>
                <Button
                  label={`Unlock with ${label}`}
                  onPress={onUnlock}
                  loading={authLoading}
                />
                <Button
                  label="Sign out"
                  variant="ghost"
                  disabled={authLoading}
                  onPress={onSignOut}
                />
              </View>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    zIndex: 9999,
    elevation: 9999,
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 16,
    marginBottom: 12,
  },
  brand: {
    color: colors.teal,
    fontFamily: font.semibold,
    fontSize: 12,
    letterSpacing: 1.4,
    marginBottom: 10,
  },
  title: {
    fontFamily: font.bold,
    fontSize: 24,
    color: colors.ink,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  sub: {
    marginTop: 8,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  error: {
    marginTop: 12,
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.danger,
    textAlign: 'center',
  },
  actions: {
    marginTop: 28,
    width: '100%',
    maxWidth: 360,
    gap: 8,
  },
});
