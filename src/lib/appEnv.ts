/**
 * Build-time environment. EAS sets APP_ENV per profile (development/preview/production).
 * Expo also inlines EXPO_PUBLIC_* from .env.
 *
 * Live-only product: demo login (stand123 / Acme personas) is permanently OFF.
 * allowDemoLogin() always returns false so login/welcome never offer demo chips.
 */
export type AppEnv = 'development' | 'preview' | 'production' | string;

function readRawEnv(): string | undefined {
  if (typeof process === 'undefined') return undefined;
  const raw = process.env.EXPO_PUBLIC_APP_ENV || process.env.APP_ENV;
  if (raw == null || !String(raw).trim()) return undefined;
  return String(raw).trim().toLowerCase();
}

export function getAppEnv(): AppEnv {
  const raw = readRawEnv();
  if (raw) return raw;
  if (typeof __DEV__ !== 'undefined' && __DEV__) return 'development';
  return 'production';
}

/** Demo accounts removed — live product only. Kept so call sites do not crash. */
export function allowDemoLogin(): boolean {
  return false;
}
