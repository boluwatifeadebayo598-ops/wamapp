import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase, supabaseConfigured } from './supabase';
import { hasLiveSession } from './session';

/**
 * Is this person the Admin who set the organisation up for a CEO who has not joined yet? (SQL 085)
 * Then Home shows "Invite your CEO" and the invite form offers the CEO role. Everyone else: false.
 */
export async function fetchNeedsCeo(): Promise<boolean> {
  try {
    if (!supabaseConfigured || !(await hasLiveSession())) return false;
    const { data, error } = await supabase.rpc('is_org_setup_admin');
    return !error && data === true; // database without 085, or not the setup admin: no banner
  } catch {
    return false;
  }
}

let last: boolean | null = null;

/** { needsCeo }: refreshed every time the screen is focused; shows the last known answer straight away. */
export function useNeedsCeo(): { needsCeo: boolean } {
  const [needsCeo, setNeedsCeo] = useState<boolean>(last === true);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void fetchNeedsCeo().then((v) => {
        last = v;
        if (live) setNeedsCeo(v);
      });
      return () => {
        live = false;
      };
    }, []),
  );
  return { needsCeo };
}
