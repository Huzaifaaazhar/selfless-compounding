/**
 * App lock logic, free of React and of the phone so it can be tested.
 *
 * The lock is a per-device setting: it is never saved to Google Drive and
 * never synced, because a PIN chosen on one phone says nothing about who is
 * holding another. The PIN is stored only as a salted hash in the phone's
 * keychain / keystore.
 */
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export const PIN_MIN = 4;
export const PIN_MAX = 6;
const ITERATIONS = 20_000;

export type GraceMs = 0 | 30_000 | 60_000 | 300_000;

/** How long the app may be away before it asks again. */
export const GRACE_OPTIONS: { value: GraceMs; label: string }[] = [
  { value: 0, label: 'Right away' },
  { value: 30_000, label: 'After 30 seconds' },
  { value: 60_000, label: 'After 1 minute' },
  { value: 300_000, label: 'After 5 minutes' },
];

export interface LockPrefs {
  enabled: boolean;
  /** Offer fingerprint / face unlock next to the PIN. */
  biometric: boolean;
  grace: GraceMs;
}

export const DEFAULT_LOCK: LockPrefs = { enabled: false, biometric: true, grace: 0 };

/** Failed-attempt bookkeeping, kept in the keychain so restarting the app does not reset it. */
export interface AttemptState {
  failed: number;
  /** Epoch ms until which no PIN is accepted (0 = not locked out). */
  lockedUntil: number;
}

export const NO_ATTEMPTS: AttemptState = { failed: 0, lockedUntil: 0 };

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}

/** Very guessable PINs we ask people to avoid: 0000, 1234, 4321, 121212… */
export function isWeakPin(pin: string): boolean {
  if (!isValidPin(pin)) return false;
  if (/^(\d)\1+$/.test(pin)) return true;
  const digits = [...pin].map(Number);
  const step = digits[1] - digits[0];
  if (Math.abs(step) === 1 && digits.every((d, i) => i === 0 || d - digits[i - 1] === step)) return true;
  return false;
}

const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const utf8 = (s: string) => new TextEncoder().encode(s);

export function hashPin(pin: string, saltHex: string): string {
  return toHex(pbkdf2(sha256, utf8(pin), utf8(saltHex), { c: ITERATIONS, dkLen: 32 }));
}

/** Compare in constant time, so the time taken does not hint at how many digits matched. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface StoredPin {
  salt: string;
  hash: string;
  /** How many digits the PIN has, so the lock screen can unlock as soon as the last one is typed. */
  len: number;
}

export function makeStoredPin(pin: string, randomBytes: (n: number) => Uint8Array): StoredPin {
  const salt = toHex(randomBytes(16));
  return { salt, hash: hashPin(pin, salt), len: pin.length };
}

export function verifyPin(pin: string, stored: StoredPin): boolean {
  return isValidPin(pin) && safeEqual(hashPin(pin, stored.salt), stored.hash);
}

/**
 * After five wrong PINs the phone makes you wait, and the wait grows:
 * 30 s, 1 min, 5 min, 15 min, then an hour for every further miss.
 */
export function lockoutMs(failed: number): number {
  if (failed < 5) return 0;
  const steps = [30_000, 60_000, 300_000, 900_000, 3_600_000];
  return steps[Math.min(failed - 5, steps.length - 1)];
}

export function afterWrongPin(state: AttemptState, now: number): AttemptState {
  const failed = state.failed + 1;
  const wait = lockoutMs(failed);
  return { failed, lockedUntil: wait ? now + wait : 0 };
}

export function secondsLeft(state: AttemptState, now: number): number {
  return Math.max(0, Math.ceil((state.lockedUntil - now) / 1000));
}

/** Wrong PINs left before the next wait starts. */
export function triesBeforeWait(failed: number): number {
  return failed >= 5 ? 0 : 5 - failed;
}

/**
 * Should the app lock when it comes back to the front? `awayFor` is how long it was in the
 * background. A grace of 0 locks every time.
 */
export function shouldLock(opts: { enabled: boolean; alreadyLocked: boolean; grace: GraceMs; awayFor: number }): boolean {
  if (!opts.enabled) return false;
  if (opts.alreadyLocked) return true;
  return opts.awayFor >= opts.grace;
}
