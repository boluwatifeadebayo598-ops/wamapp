/**
 * View-only state. When an organisation's trial / plan has ended (and the short grace period is over) the app still opens and
 * shows everything, but changes are refused. Nothing here mentions money: the app never sells anything (store rules).
 * The state itself is worked out by the database (billing_status()); this file only holds it and decides what to refuse.
 */
import { useSyncExternalStore } from 'react';

export type BillingState = 'unknown' | 'trial' | 'active' | 'grace' | 'locked';

export const VIEW_ONLY_MESSAGE = "Your organisation's plan has ended, so the app is view-only. Please contact your administrator.";
export const GRACE_MESSAGE = "Your organisation's plan has ended. In a few days the app becomes view-only. Please contact your administrator.";

let state: BillingState = 'unknown';
const listeners = new Set<() => void>();
let blockedHandler: (() => void) | null = null;

export const getBillingState = () => state;
export const isViewOnly = () => state === 'locked';

export function setBillingState(next: BillingState) {
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

export function useBillingState(): BillingState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

/** The banner registers a function that explains why an action was refused (shown at most once in a while). */
export function onBlocked(fn: (() => void) | null) {
  blockedHandler = fn;
}
let lastNotice = 0;
export function noticeBlocked() {
  const now = Date.now();
  if (now - lastNotice < 8000) return;
  lastNotice = now;
  blockedHandler?.();
}

// ---- what is refused while view-only
// Tables that stay writable: push tokens, notifications, read receipts, the error log.
const OPEN_TABLES = /(push|device|notification|read|receipt|seen|unread|presence|client_errors)/i;
// Server functions that CHANGE things. Reads, sign-in set-up, account deletion and leaving a call stay open.
const OPEN_RPC = /^(accept|ensure|register_push|delete_my_account|complete_onboarding|mark_|leave_call|end_call|call_heartbeat|lookup|billing_)/;
const CHANGING_RPC = /^(create|decide|approve|reject|assign|complete|issue|resolve|cancel|transfer|remove|promote|send|submit|record|raise|respond|contest|acknowledge|start_call|invite_to_call|clock_out|save_|set_|reassign|report_content|enqueue|notify|sweep|cleanup)/;

export const isBlockedTable = (table: string) => isViewOnly() && !OPEN_TABLES.test(table);
export const isBlockedRpc = (fn: string) => isViewOnly() && !OPEN_RPC.test(fn) && CHANGING_RPC.test(fn);

/** A stand-in for a Supabase query that resolves straight to the "view-only" error, whatever is chained onto it. */
export function blockedQuery(): unknown {
  noticeBlocked();
  const result = {
    data: null,
    count: null,
    status: 403,
    statusText: 'View-only',
    error: { message: VIEW_ONLY_MESSAGE, code: 'VIEW_ONLY', details: '', hint: '' },
  };
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}
