import { sessionStorage } from './secureSessionStorage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { markSwrDirty } from '../utils/swrCache';
import { watchCatalogWrite } from './orgCatalogStore';
import { blockedQuery, isBlockedRpc, isBlockedTable } from './billingLock';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
};

const url =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  extra.supabaseUrl ||
  '';
const anonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  extra.supabaseAnonKey ||
  '';

export const supabaseConfigured = Boolean(url && anonKey);
/** Needed by the chat upload (XHR with progress); never log these. */
export const supabaseUrl = url;
export const supabasePublicKey = anonKey;

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder',
  {
    auth: {
      storage: sessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

/**
 * Every write the app makes marks the cached tab lists stale, so the next time a list is shown it is refreshed
 * (the cached copy still paints first). Reads, push-token upserts and read-receipts do not count.
 */
const SKIP_WRITE_TABLES = /^(push_tokens|device_tokens|notifications)$/;
const WRITE_RPC = /^(create|accept|decide|approve|reject|assign|complete|issue|resolve|cancel|transfer|remove|promote|delete|send|submit|record|raise|respond|contest|acknowledge)/;
const rawFrom = supabase.from.bind(supabase);
(supabase as unknown as { from: unknown }).from = (table: string) => {
  const builder = rawFrom(table) as unknown as Record<string, (...a: unknown[]) => unknown>;
  if (!SKIP_WRITE_TABLES.test(table)) {
    for (const m of ['insert', 'update', 'upsert', 'delete']) {
      const orig = builder[m];
      if (typeof orig === 'function') {
        builder[m] = (...args: unknown[]) => {
          // View-only (the organisation's plan has ended): refuse changes, keep reading
          if (isBlockedTable(table)) return blockedQuery();
          markSwrDirty();
          const query = orig.apply(builder, args);
          // roles / departments / branches: once the write settles, every open picker refetches (orgCatalogStore)
          watchCatalogWrite(table, query);
          return query;
        };
      }
    }
  }
  return builder;
};
const rawRpc = supabase.rpc.bind(supabase) as (fn: string, ...rest: unknown[]) => unknown;
(supabase as unknown as { rpc: unknown }).rpc = (fn: string, ...rest: unknown[]) => {
  if (isBlockedRpc(fn)) return blockedQuery();
  if (WRITE_RPC.test(fn)) markSwrDirty();
  return rawRpc(fn, ...rest);
};
