/** When to sync on its own. Pure, so the rules are easy to test. */

/** While the app is open, look for changes made on another phone this often. */
export const POLL_MS = 3 * 60 * 1000;
/** Never start two automatic syncs closer together than this. */
export const MIN_GAP_MS = 20 * 1000;

export interface AutoSyncState {
  connected: boolean;
  /** The "keep Drive up to date" switch on this phone. */
  enabled: boolean;
  status: 'off' | 'idle' | 'syncing' | 'error' | 'needs-passphrase' | 'offline';
  lastAttemptAt: number | null;
  now: number;
}

/** True when an automatic sync should run now. A manual "Sync now" ignores all of this. */
export function shouldAutoSync(s: AutoSyncState): boolean {
  if (!s.connected || !s.enabled) return false;
  // These need the person: a passphrase, or a fix. Retrying in the background would only repeat the failure.
  if (s.status === 'syncing' || s.status === 'needs-passphrase') return false;
  if (s.lastAttemptAt != null && s.now - s.lastAttemptAt < MIN_GAP_MS) return false;
  return true;
}

/** Offer to connect Drive once there is something worth protecting. */
export function shouldNudgeBackup(opts: { connected: boolean; dismissed: boolean; driveAvailable: boolean; entryCount: number }): boolean {
  return opts.driveAvailable && !opts.connected && !opts.dismissed && opts.entryCount >= 5;
}

export function syncStatusText(s: { connected: boolean; enabled: boolean; status: AutoSyncState['status']; lastSyncAt: number | null; now: number }): string {
  if (!s.connected) return 'Not connected';
  if (s.status === 'syncing') return 'Syncing…';
  if (s.status === 'offline') return 'Waiting for internet. Your data is safe on this phone.';
  if (s.status === 'needs-passphrase') return 'Needs your backup passphrase';
  if (s.status === 'error') return 'Last sync failed';
  if (!s.enabled) return 'Automatic sync is off';
  if (!s.lastSyncAt) return 'Up to date soon';
  const min = Math.round((s.now - s.lastSyncAt) / 60000);
  return min < 1 ? 'Up to date' : `Up to date · synced ${min < 60 ? `${min} min` : `${Math.round(min / 60)} h`} ago`;
}
