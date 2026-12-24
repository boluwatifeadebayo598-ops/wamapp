import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createChunkedStorage, type KeyValueStore } from './chunkedStorage';

// SecureStore keys may only contain letters, digits, ".", "-" and "_" (supabase's key is like "sb-<ref>-auth-token").
const safe = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const secure: KeyValueStore = {
  getItem: (k) => SecureStore.getItemAsync(safe(k), OPTIONS),
  setItem: (k, v) => SecureStore.setItemAsync(safe(k), v, OPTIONS),
  removeItem: (k) => SecureStore.deleteItemAsync(safe(k), OPTIONS),
};

/**
 * Where the Supabase sign-in session (access + refresh token) is kept: the phone's secure storage, with the old plain
 * AsyncStorage as a fallback and as the source for the one-time move on update. The web build keeps using AsyncStorage.
 */
export const sessionStorage: KeyValueStore =
  Platform.OS === 'web'
    ? AsyncStorage
    : createChunkedStorage({ secure, plain: AsyncStorage });
