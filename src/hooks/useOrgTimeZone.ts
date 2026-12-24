import { useSyncExternalStore } from 'react';
import { getOrgTimeZone, subscribeOrgTimeZone } from '../lib/orgTime';

/** The company's time zone (SQL 063). Synchronous (cached), re-renders the screen when it changes. */
export function useOrgTimeZone(): string {
  return useSyncExternalStore(subscribeOrgTimeZone, getOrgTimeZone, getOrgTimeZone);
}
