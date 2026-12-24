import { AppState } from 'react-native';
import { supabase } from './supabase';
import { setBillingState, type BillingState } from './billingLock';

const KNOWN: BillingState[] = ['trial', 'active', 'grace', 'locked'];

/** Ask the database whether this organisation's plan is active. A failed check never locks anyone. */
export async function refreshBillingStatus(): Promise<void> {
  try {
    const { data, error } = await supabase.rpc('billing_status');
    if (error) return;
    const status = (data as { status?: string } | null)?.status as BillingState | undefined;
    if (status && KNOWN.includes(status)) setBillingState(status);
  } catch {
    /* offline: keep whatever we knew */
  }
}

/** Check now, whenever the app comes back to the front, and every 15 minutes. Returns a stop function. */
export function startBillingWatch(): () => void {
  void refreshBillingStatus();
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') void refreshBillingStatus();
  });
  const timer = setInterval(() => void refreshBillingStatus(), 15 * 60 * 1000);
  return () => {
    sub.remove();
    clearInterval(timer);
    setBillingState('unknown');
  };
}
