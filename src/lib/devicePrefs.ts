/**
 * Settings that belong to one phone, not to the user's money data: the app
 * lock, notification choices and whether to sync automatically. They are kept
 * in their own file and never go to Google Drive.
 */
import { DEFAULT_LOCK, type LockPrefs } from './applock';

export interface ReminderPrefs {
  /** Master switch. Turning it on asks the phone for permission. */
  enabled: boolean;
  /** Subscriptions and recurring bills about to be charged. */
  charges: boolean;
  /** Credit card payment due dates. */
  cards: boolean;
  /** Loans you lent or borrowed that are about to fall due. */
  loans: boolean;
  /** Committee (BC) instalments and your payout month. */
  committees: boolean;
  /** How many days ahead to warn (0 = on the day). */
  daysBefore: number;
  /** Hour of the day (0-23) the due-date reminders arrive. */
  hour: number;
  /** A nightly nudge to record the day's spending. */
  daily: boolean;
  dailyHour: number;
  dailyMinute: number;
  /** A Sunday evening look at the week. */
  weekly: boolean;
}

export const DEFAULT_REMINDERS: ReminderPrefs = {
  enabled: false,
  charges: true,
  cards: true,
  loans: true,
  committees: true,
  daysBefore: 1,
  hour: 9,
  daily: false,
  dailyHour: 21,
  dailyMinute: 0,
  weekly: false,
};

export interface DevicePrefs {
  lock: LockPrefs;
  reminders: ReminderPrefs;
  /** Keep Google Drive up to date by itself. Only matters once Drive is connected. */
  autoSync: boolean;
  /** The user dismissed the "back up your data" suggestion. */
  syncNudgeDismissed: boolean;
}

export const DEFAULT_DEVICE: DevicePrefs = {
  lock: DEFAULT_LOCK,
  reminders: DEFAULT_REMINDERS,
  autoSync: true,
  syncNudgeDismissed: false,
};

/** Read saved prefs defensively: missing or wrong-typed fields fall back to defaults. */
export function normalizeDevicePrefs(raw: unknown): DevicePrefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<DevicePrefs>;
  const pick = <T extends object>(base: T, v: unknown): T => {
    const out = { ...base } as Record<string, unknown>;
    if (v && typeof v === 'object') {
      for (const k of Object.keys(base)) {
        const x = (v as Record<string, unknown>)[k];
        if (typeof x === typeof (base as Record<string, unknown>)[k]) out[k] = x;
      }
    }
    return out as T;
  };
  return {
    lock: pick(DEFAULT_LOCK, o.lock),
    reminders: pick(DEFAULT_REMINDERS, o.reminders),
    autoSync: typeof o.autoSync === 'boolean' ? o.autoSync : true,
    syncNudgeDismissed: o.syncNudgeDismissed === true,
  };
}
