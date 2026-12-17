/**
 * Small secrets (the PIN hash, wrong-PIN counter) live in the phone's keychain /
 * keystore. In a browser preview, where there is none, they fall back to
 * localStorage so the screens can still be tried.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';

export async function vaultGet(key: string): Promise<string | null> {
  try {
    if (web) return globalThis.localStorage?.getItem('vault:' + key) ?? null;
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function vaultSet(key: string, value: string | null): Promise<void> {
  try {
    if (web) {
      if (value === null) globalThis.localStorage?.removeItem('vault:' + key);
      else globalThis.localStorage?.setItem('vault:' + key, value);
      return;
    }
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    // The keychain can be unavailable (restoring a device backup, a locked keystore). The caller treats null as "not set".
  }
}
