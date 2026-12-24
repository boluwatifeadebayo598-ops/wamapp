import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

const ENABLED_KEY = 'stand.biometricsEnabled';

/** In-memory: unlocked for the current foreground period (cleared on background). */
let unlockedThisForeground = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeBiometricUnlock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isBiometricUnlocked(): boolean {
  return unlockedThisForeground;
}

/** Call after password / invite sign-in so the gate does not immediately re-lock. */
export function markBiometricUnlocked(): void {
  unlockedThisForeground = true;
  notify();
}

/** Call when app backgrounds (or before forcing a re-challenge). */
export function markBiometricLocked(): void {
  unlockedThisForeground = false;
  notify();
}

export async function isBiometricsHardwareAvailable(): Promise<boolean> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    return enrolled;
  } catch {
    // Simulator / Expo Go without hardware — treat as unavailable.
    return false;
  }
}

/** Human label: "Face ID", "Touch ID", "fingerprint", or "biometrics". */
export async function getBiometricUnlockLabel(): Promise<string> {
  try {
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const facial = LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION;
    const finger = LocalAuthentication.AuthenticationType.FINGERPRINT;
    if (types.includes(facial)) {
      return Platform.OS === 'ios' ? 'Face ID' : 'face unlock';
    }
    if (types.includes(finger)) {
      return Platform.OS === 'ios' ? 'Touch ID' : 'fingerprint';
    }
    return 'biometrics';
  } catch {
    return 'biometrics';
  }
}

export async function getBiometricsEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(ENABLED_KEY);
  return v === 'true';
}

export async function setBiometricsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(ENABLED_KEY, enabled ? 'true' : 'false');
}

export async function clearBiometricsPreference(): Promise<void> {
  await AsyncStorage.removeItem(ENABLED_KEY);
}

/**
 * True when preference is on AND hardware/enrollment exists.
 * If hardware is missing (simulator), never force a lock — stay signed in.
 */
export async function shouldRequireBiometricGate(): Promise<boolean> {
  const [enabled, available] = await Promise.all([
    getBiometricsEnabled(),
    isBiometricsHardwareAvailable(),
  ]);
  return enabled && available;
}

export async function authenticateWithBiometrics(opts?: {
  promptMessage?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const available = await isBiometricsHardwareAvailable();
    if (!available) {
      return { success: false, error: 'unavailable' };
    }
    const label = await getBiometricUnlockLabel();
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: opts?.promptMessage ?? `Unlock Wamapp with ${label}`,
      cancelLabel: 'Cancel',
      // Allow device passcode fallback when biometrics fail / unavailable briefly.
      disableDeviceFallback: false,
      fallbackLabel: 'Use passcode',
    });
    if (result.success) {
      markBiometricUnlocked();
      return { success: true };
    }
    return {
      success: false,
      error: 'error' in result ? String(result.error) : 'failed',
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * After first join / password sign-in: offer Face ID (etc.) for next open.
 * Always marks this foreground as unlocked so the gate does not block immediately.
 */
export async function maybeOfferBiometricsAfterAuth(): Promise<void> {
  markBiometricUnlocked();

  const [enabled, available] = await Promise.all([
    getBiometricsEnabled(),
    isBiometricsHardwareAvailable(),
  ]);
  if (enabled || !available) return;

  const label = await getBiometricUnlockLabel();

  await new Promise<void>((resolve) => {
    Alert.alert(
      `Unlock with ${label} next time?`,
      `You'll stay signed in on this device. When you return to Wamapp, use ${label} or your device passcode — not your email password.`,
      [
        {
          text: 'Not now',
          style: 'cancel',
          onPress: () => resolve(),
        },
        {
          text: 'Enable',
          onPress: () => {
            void (async () => {
              const result = await authenticateWithBiometrics({
                promptMessage: `Enable ${label} for Wamapp`,
              });
              if (result.success) {
                await setBiometricsEnabled(true);
              }
              markBiometricUnlocked();
              resolve();
            })();
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve() },
    );
  });
}
