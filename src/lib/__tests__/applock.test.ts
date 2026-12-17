import { describe, expect, it } from 'vitest';
import { DEFAULT_DEVICE, normalizeDevicePrefs } from '../devicePrefs';
import { NO_ATTEMPTS, afterWrongPin, hashPin, isValidPin, isWeakPin, lockoutMs, makeStoredPin, safeEqual, secondsLeft, shouldLock, triesBeforeWait, verifyPin } from '../applock';

const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256);

describe('PIN rules', () => {
  it('accepts 4 to 6 digits only', () => {
    for (const ok of ['1357', '24680', '987654']) expect(isValidPin(ok)).toBe(true);
    for (const bad of ['', '123', '1234567', '12a4', '12 34', '１２３４']) expect(isValidPin(bad)).toBe(false);
  });
  it('flags repeated and straight-run PINs as weak', () => {
    for (const weak of ['0000', '1111', '1234', '4321', '123456', '9876']) expect(isWeakPin(weak)).toBe(true);
    for (const fine of ['1357', '2580', '8429', '1212']) expect(isWeakPin(fine)).toBe(false);
  });
});

describe('PIN hashing', () => {
  it('stores a salted hash, never the PIN', () => {
    const s = makeStoredPin('8429', rnd);
    expect(JSON.stringify(s)).not.toContain('8429');
    expect(s.salt).toHaveLength(32);
    expect(s.hash).toHaveLength(64);
    expect(s.len).toBe(4);
  });
  it('verifies the right PIN and rejects the wrong one', () => {
    const s = makeStoredPin('8429', rnd);
    expect(verifyPin('8429', s)).toBe(true);
    expect(verifyPin('8430', s)).toBe(false);
    expect(verifyPin('', s)).toBe(false);
    expect(verifyPin('84290000', s)).toBe(false);
  });
  it('gives different hashes for different salts', () => {
    expect(hashPin('8429', 'aa')).not.toBe(hashPin('8429', 'ab'));
    expect(hashPin('8429', 'aa')).toBe(hashPin('8429', 'aa'));
  });
  it('compares strings without early exit', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'ab')).toBe(false);
  });
});

describe('wrong-PIN lockout', () => {
  it('allows five misses, then makes you wait longer each time', () => {
    expect([0, 4].map(lockoutMs)).toEqual([0, 0]);
    expect([5, 6, 7, 8, 9, 20].map(lockoutMs)).toEqual([30_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000]);
  });
  it('counts misses and sets the time you may try again', () => {
    let s = NO_ATTEMPTS;
    for (let i = 0; i < 4; i++) s = afterWrongPin(s, 1000);
    expect(s).toEqual({ failed: 4, lockedUntil: 0 });
    s = afterWrongPin(s, 1000);
    expect(s.failed).toBe(5);
    expect(s.lockedUntil).toBe(31_000);
    expect(secondsLeft(s, 1000)).toBe(30);
    expect(secondsLeft(s, 20_000)).toBe(11);
    expect(secondsLeft(s, 40_000)).toBe(0);
  });
  it('tells you how many tries are left before a wait', () => {
    expect(triesBeforeWait(0)).toBe(5);
    expect(triesBeforeWait(3)).toBe(2);
    expect(triesBeforeWait(5)).toBe(0);
  });
});

describe('when to lock', () => {
  it('never locks when the lock is off', () => {
    expect(shouldLock({ enabled: false, alreadyLocked: false, grace: 0, awayFor: 99999 })).toBe(false);
  });
  it('locks every time when the grace is zero', () => {
    expect(shouldLock({ enabled: true, alreadyLocked: false, grace: 0, awayFor: 0 })).toBe(true);
  });
  it('waits out the grace period', () => {
    expect(shouldLock({ enabled: true, alreadyLocked: false, grace: 60_000, awayFor: 20_000 })).toBe(false);
    expect(shouldLock({ enabled: true, alreadyLocked: false, grace: 60_000, awayFor: 61_000 })).toBe(true);
  });
  it('stays locked once locked', () => {
    expect(shouldLock({ enabled: true, alreadyLocked: true, grace: 300_000, awayFor: 0 })).toBe(true);
  });
});

describe('device settings', () => {
  it('falls back to defaults for missing or damaged files', () => {
    expect(normalizeDevicePrefs(undefined)).toEqual(DEFAULT_DEVICE);
    expect(normalizeDevicePrefs('junk')).toEqual(DEFAULT_DEVICE);
    expect(normalizeDevicePrefs({ lock: { enabled: 'yes', grace: '5' }, autoSync: 3 })).toEqual(DEFAULT_DEVICE);
  });
  it('keeps valid saved values and fills the rest', () => {
    const p = normalizeDevicePrefs({ lock: { enabled: true, grace: 60000 }, reminders: { enabled: true, daysBefore: 3 }, autoSync: false });
    expect(p.lock.enabled).toBe(true);
    expect(p.lock.grace).toBe(60000);
    expect(p.lock.biometric).toBe(true);
    expect(p.reminders.enabled).toBe(true);
    expect(p.reminders.daysBefore).toBe(3);
    expect(p.reminders.hour).toBe(9);
    expect(p.autoSync).toBe(false);
  });
});
