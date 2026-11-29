/**
 * The backup passphrase is kept in the OS keychain / keystore so automatic
 * sync can run without asking every time. It never leaves the device.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'backup-passphrase';

export async function getPassphrase(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function setPassphrase(value: string | null): Promise<void> {
  if (value) await SecureStore.setItemAsync(KEY, value);
  else await SecureStore.deleteItemAsync(KEY);
}
