import { describe, expect, it } from 'vitest';
import { MIN_GAP_MS, shouldAutoSync, shouldNudgeBackup, syncStatusText, type AutoSyncState } from '../autosync';

const base: AutoSyncState = { connected: true, enabled: true, status: 'idle', lastAttemptAt: null, now: 1_000_000 };

describe('shouldAutoSync', () => {
  it('syncs when connected and switched on', () => expect(shouldAutoSync(base)).toBe(true));
  it('does nothing when Drive is not connected', () => expect(shouldAutoSync({ ...base, connected: false })).toBe(false));
  it('does nothing when the switch is off', () => expect(shouldAutoSync({ ...base, enabled: false })).toBe(false));
  it('does not start a second sync while one runs', () => expect(shouldAutoSync({ ...base, status: 'syncing' })).toBe(false));
  it('waits for the person when a passphrase is needed', () => expect(shouldAutoSync({ ...base, status: 'needs-passphrase' })).toBe(false));
  it('retries after offline and after an error', () => {
    expect(shouldAutoSync({ ...base, status: 'offline' })).toBe(true);
    expect(shouldAutoSync({ ...base, status: 'error' })).toBe(true);
  });
  it('spaces automatic syncs apart', () => {
    expect(shouldAutoSync({ ...base, lastAttemptAt: base.now - MIN_GAP_MS + 1 })).toBe(false);
    expect(shouldAutoSync({ ...base, lastAttemptAt: base.now - MIN_GAP_MS })).toBe(true);
  });
});

describe('shouldNudgeBackup', () => {
  const o = { connected: false, dismissed: false, driveAvailable: true, entryCount: 5 };
  it('asks once there is data worth protecting', () => expect(shouldNudgeBackup(o)).toBe(true));
  it('waits for a few entries', () => expect(shouldNudgeBackup({ ...o, entryCount: 4 })).toBe(false));
  it('respects "not now"', () => expect(shouldNudgeBackup({ ...o, dismissed: true })).toBe(false));
  it('stays quiet when connected or unavailable', () => {
    expect(shouldNudgeBackup({ ...o, connected: true })).toBe(false);
    expect(shouldNudgeBackup({ ...o, driveAvailable: false })).toBe(false);
  });
});

describe('syncStatusText', () => {
  const s = { connected: true, enabled: true, status: 'idle' as const, lastSyncAt: 1_000_000 - 5 * 60000, now: 1_000_000 };
  it('says how fresh the backup is', () => expect(syncStatusText(s)).toBe('Up to date · synced 5 min ago'));
  it('explains offline calmly', () => expect(syncStatusText({ ...s, status: 'offline' })).toContain('safe on this phone'));
  it('reports the switch being off', () => expect(syncStatusText({ ...s, enabled: false })).toBe('Automatic sync is off'));
});
