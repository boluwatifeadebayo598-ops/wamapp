import * as Linking from 'expo-linking';
import Constants from 'expo-constants';

/** True when running inside the Expo Go client (which does NOT register the wamapp:// scheme). */
export function isExpoGo(): boolean {
  return Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo';
}

/**
 * Where Supabase email links (reset, confirm, magic link) and OAuth should send the user back.
 * - Expo Go: Linking.createURL('auth/callback') → exp://<host>:8081/--/auth/callback
 * - Dev build / standalone: wamapp://auth/callback
 * Each must be in Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export function getAuthCallbackUrl(): string {
  if (isExpoGo()) return Linking.createURL('auth/callback');
  return Linking.createURL('auth/callback', { scheme: 'wamapp' });
}
