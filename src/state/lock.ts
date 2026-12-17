/**
 * The app lock at run time: is the app locked, covered for the app switcher,
 * and the checks that unlock it. Settings live in `useDevice`; the PIN hash and
 * the wrong-PIN counter live in the keychain (`vault`).
 */
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { NO_ATTEMPTS, afterWrongPin, isValidPin, makeStoredPin, shouldLock, verifyPin, type AttemptState, type StoredPin } from '@/lib/applock';
import { vaultGet, vaultSet } from '@/services/vault';
import { useDevice } from './device';

const PIN_KEY = 'applock.pin';
const ATTEMPT_KEY = 'applock.attempts';

export type PinResult = 'ok' | 'wrong' | 'wait';

interface LockStore {
  /** The lock settings and the PIN have been read; before this the screen stays covered. */
  ready: boolean;
  hasPin: boolean;
  pinLength: number;
  locked: boolean;
  /** Hide the app while it is not in front (the app switcher takes its picture then). */
  covered: boolean;
  attempts: AttemptState;
  biometricAvailable: boolean;

  init: () => Promise<void>;
  /** Save a new PIN and turn the lock on. */
  setPin: (pin: string) => Promise<void>;
  /** Check a PIN against the saved one without unlocking (used before changing or removing it). */
  checkPin: (pin: string) => Promise<PinResult>;
  /** Check a PIN and unlock on success. */
  unlockWithPin: (pin: string) => Promise<PinResult>;
  unlockWithBiometric: () => Promise<boolean>;
  /** Remove the PIN and turn the lock off. */
  clearPin: () => Promise<void>;
  lockNow: () => void;
}

let awayAt: number | null = null;
let authenticating = false;
let attached = false;

async function readStored(): Promise<StoredPin | null> {
  const raw = await vaultGet(PIN_KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as StoredPin;
    return typeof p.salt === 'string' && typeof p.hash === 'string' ? p : null;
  } catch {
    return null;
  }
}

async function readAttempts(): Promise<AttemptState> {
  const raw = await vaultGet(ATTEMPT_KEY);
  if (!raw) return NO_ATTEMPTS;
  try {
    const a = JSON.parse(raw) as AttemptState;
    return { failed: Number(a.failed) || 0, lockedUntil: Number(a.lockedUntil) || 0 };
  } catch {
    return NO_ATTEMPTS;
  }
}

export const useLock = create<LockStore>((set, get) => {
  const saveAttempts = (a: AttemptState) => {
    set({ attempts: a });
    vaultSet(ATTEMPT_KEY, a.failed || a.lockedUntil ? JSON.stringify(a) : null).catch(() => {});
  };

  const check = async (pin: string): Promise<PinResult> => {
    const now = Date.now();
    if (get().attempts.lockedUntil > now) return 'wait';
    const stored = await readStored();
    if (stored && verifyPin(pin, stored)) {
      saveAttempts(NO_ATTEMPTS);
      return 'ok';
    }
    const next = afterWrongPin(get().attempts, now);
    saveAttempts(next);
    return next.lockedUntil > now ? 'wait' : 'wrong';
  };

  return {
    ready: false,
    hasPin: false,
    pinLength: 4,
    locked: false,
    covered: false,
    attempts: NO_ATTEMPTS,
    biometricAvailable: false,

    async init() {
      await useDevice.getState().load();
      const [stored, attempts] = await Promise.all([readStored(), readAttempts()]);
      let biometricAvailable = false;
      if (Platform.OS !== 'web') {
        try {
          biometricAvailable = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
        } catch {
          biometricAvailable = false;
        }
      }
      const enabled = useDevice.getState().prefs.lock.enabled && !!stored;
      // A lock that is switched on but whose PIN has vanished (a restored phone backup, a cleared keychain) is switched off
      // rather than locking you out of a PIN that no longer exists.
      if (useDevice.getState().prefs.lock.enabled && !stored) useDevice.getState().setLock({ enabled: false });
      set({ ready: true, hasPin: !!stored, pinLength: stored?.len ?? 4, attempts, biometricAvailable, locked: enabled });

      if (!attached) {
        attached = true;
        AppState.addEventListener('change', (state) => {
          if (authenticating) return;
          const { enabled: on, grace } = useDevice.getState().prefs.lock;
          if (!on || !get().hasPin) return;
          if (state === 'active') {
            const away = awayAt === null ? 0 : Date.now() - awayAt;
            const lock = awayAt === null ? false : shouldLock({ enabled: on, alreadyLocked: get().locked, grace, awayFor: away });
            awayAt = null;
            set({ covered: false, locked: get().locked || lock });
          } else {
            // 'inactive' (iOS app switcher, a call) and 'background' both hide the screen.
            if (state === 'background' && awayAt === null) awayAt = Date.now();
            set({ covered: true });
          }
        });
      }
    },

    async setPin(pin) {
      if (!isValidPin(pin)) throw new Error('A PIN is 4 to 6 digits.');
      const stored = makeStoredPin(pin, (n) => Crypto.getRandomBytes(n));
      await vaultSet(PIN_KEY, JSON.stringify(stored));
      saveAttempts(NO_ATTEMPTS);
      useDevice.getState().setLock({ enabled: true });
      set({ hasPin: true, pinLength: stored.len });
    },

    checkPin: check,

    async unlockWithPin(pin) {
      const r = await check(pin);
      if (r === 'ok') set({ locked: false, covered: false });
      return r;
    },

    async unlockWithBiometric() {
      if (!get().biometricAvailable || !useDevice.getState().prefs.lock.biometric) return false;
      authenticating = true;
      try {
        const r = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Unlock Compounding',
          cancelLabel: 'Use PIN',
          disableDeviceFallback: true,
        });
        if (r.success) {
          set({ locked: false, covered: false });
          saveAttempts(NO_ATTEMPTS);
        }
        return r.success;
      } catch {
        return false;
      } finally {
        // iOS reports the app as active a moment after the prompt closes; ignore that too.
        setTimeout(() => {
          authenticating = false;
          awayAt = null;
        }, 400);
      }
    },

    async clearPin() {
      await vaultSet(PIN_KEY, null);
      saveAttempts(NO_ATTEMPTS);
      useDevice.getState().setLock({ enabled: false });
      set({ hasPin: false, locked: false, covered: false });
    },

    lockNow() {
      if (get().hasPin && useDevice.getState().prefs.lock.enabled) set({ locked: true });
    },
  };
});
