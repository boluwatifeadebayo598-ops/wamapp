import { requireOptionalNativeModule } from 'expo-modules-core';

type CallServiceNative = {
  start(title: string, text: string): boolean;
  stop(): boolean;
};

/** Android only. null on iOS, web and Expo Go (and in builds made before this module existed). */
const native = requireOptionalNativeModule<CallServiceNative>('WamappCallService');

/** Show the "call in progress" notification and keep the microphone alive in the background. */
export function startCallService(title: string, text: string): void {
  try {
    native?.start(title, text);
  } catch {
    /* optional: the call still works in the foreground */
  }
}

export function stopCallService(): void {
  try {
    native?.stop();
  } catch {
    /* ignore */
  }
}
