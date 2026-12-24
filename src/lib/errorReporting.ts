import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase, supabaseConfigured } from './supabase';

/**
 * Crash / error reporting without a third-party service: errors are written to public.client_errors (SQL 082), which only
 * you can read in the Supabase dashboard. Reporting never throws, never blocks, and is rate limited so a loop cannot flood it.
 */

const MAX_PER_SESSION = 15;
const seen = new Set<string>();
let sent = 0;
let installed = false;

function clip(s: string | null | undefined, n: number): string | null {
  if (!s) return null;
  return s.length > n ? s.slice(0, n) : s;
}

export function reportError(error: unknown, context = 'unknown'): void {
  try {
    const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
    console.warn(`[error:${context}]`, err.message);
    if (!supabaseConfigured || sent >= MAX_PER_SESSION) return;
    const key = `${context}|${err.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    sent += 1;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user?.id;
        if (!uid) return; // the table only accepts signed-in users
        await supabase.from('client_errors').insert({
          user_id: uid,
          message: clip(err.message, 1000) ?? 'Unknown error',
          stack: clip(err.stack, 6000),
          context: clip(context, 200),
          app_version: Constants.expoConfig?.version ?? null,
          platform: `${Platform.OS} ${String(Platform.Version)}`,
        });
      } catch {
        /* reporting must never cause a second error */
      }
    })();
  } catch {
    /* ignore */
  }
}

/** Call once at startup: reports uncaught JS errors and unhandled promise rejections, then lets the default handler run. */
export function installGlobalErrorReporting(): void {
  if (installed) return;
  installed = true;
  try {
    const g = globalThis as unknown as {
      ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };
    };
    const eu = g.ErrorUtils;
    if (eu) {
      const prev = eu.getGlobalHandler();
      eu.setGlobalHandler((e, fatal) => {
        reportError(e, fatal ? 'fatal' : 'uncaught');
        prev?.(e, fatal);
      });
    }
  } catch {
    /* ignore */
  }
}
