/**
 * App state. One zustand store holds the whole AppData document; every change
 * is saved to the device immediately and, if Drive sync is on, pushed to
 * Drive a few seconds later.
 */
import * as Crypto from 'expo-crypto';
import { getLocales } from 'expo-localization';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { PassphraseRequiredError, WrongPassphraseError } from '@/lib/backup';
import { isKnownCurrency } from '@/lib/currencies';
import { today } from '@/lib/dates';
import { createInitialData, DEFAULT_ALLOCATION, ensureDefaultCategories } from '@/lib/defaults';
import { materializeRecurring } from '@/lib/ledger';
import { isAppData, mergeData, normalizeData } from '@/lib/merge';
import type { AllocationPlan, AppData, CollectionItem, CollectionName, ID, RatesSnapshot, Settings } from '@/lib/types';
import * as drive from '@/services/drive';
import { bundledRates, fetchRates, loadCachedRates, loadLocalRates, MAX_AGE_MS } from '@/services/rates';
import { POLL_MS, shouldAutoSync } from '@/lib/autosync';
import { DEFAULT_DEVICE } from '@/lib/devicePrefs';
import { recolorLegacy } from '@/lib/palette';
import { isOfflineError, retryDelayMs } from '@/lib/net';
import { newerSnapshot } from '@/lib/rates';
import { setPassphrase } from '@/services/secrets';
import { readText, writeText } from '@/services/storage';
import { cancelAllReminders } from '@/services/notifications';
import { useDevice } from './device';
import { useLock } from './lock';
import { syncWithDrive } from '@/services/sync';

const DATA_FILE = 'data.json';
const SYNC_META_FILE = 'sync.json';
const SYNC_DELAY_MS = 4000;

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error' | 'needs-passphrase' | 'offline';

export type RatesStatus = 'idle' | 'refreshing' | 'ok' | 'offline' | 'error';

export interface SyncState {
  user: drive.DriveUser | null;
  status: SyncStatus;
  lastSyncAt: number | null;
  error: string | null;
}

interface Store {
  ready: boolean;
  data: AppData;
  rates: RatesSnapshot | null;
  ratesStatus: RatesStatus;
  /** id → time of the last success pulse (see `confirmed` in ui/motion). */
  pulses: Record<string, number>;
  sync: SyncState;

  init: () => Promise<void>;
  pulse: (ids: string | string[]) => void;
  /** A high point worth celebrating (peak–end rule); shown by <Celebration/>. */
  celebration: { kind: string; at: number } | null;
  celebrate: (kind: string) => void;
  /** The closing line after an action (peak–end rule); shown by <Toast/>. */
  toast: { text: string; at: number } | null;
  say: (text: string) => void;
  upsert: <C extends CollectionName>(collection: C, item: Omit<CollectionItem<C>, 'createdAt' | 'updatedAt'> & Partial<Pick<CollectionItem<C>, 'createdAt'>>) => void;
  remove: (collection: CollectionName, id: ID) => void;
  updateSettings: (patch: Partial<Omit<Settings, 'updatedAt'>>) => void;
  /** Change the salary split (buckets, rounding, base). Creates it if it doesn't exist yet. */
  setAllocation: (patch: Partial<Omit<AllocationPlan, 'updatedAt'>>) => void;
  replaceData: (data: AppData) => void;
  /** Erase this phone's copy of everything (data, Drive sign-in, app lock). Used by "Forgot PIN"; a Drive backup is untouched. */
  resetEverything: () => Promise<void>;
  /** Download fresh rates if the saved ones are old (or `force`). Never needed for the app to work. */
  refreshRates: (force?: boolean) => Promise<{ ok: boolean; offline: boolean }>;
  connectDrive: () => Promise<boolean>;
  disconnectDrive: (revoke?: boolean) => Promise<void>;
  syncNow: (opts?: { forceUpload?: boolean; passphrase?: string | null }) => Promise<void>;
}

export const newId = () => Crypto.randomUUID();

function detectCurrency(): string {
  try {
    const code = getLocales()[0]?.currencyCode;
    if (code && isKnownCurrency(code)) return code;
  } catch {
    // ignore
  }
  return 'PKR';
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncing: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let offlineAttempts = 0;
let lastAttemptAt: number | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

export const useStore = create<Store>((set, get) => {
  const persist = (data: AppData) => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      writeText(DATA_FILE, JSON.stringify(data)).catch(() => {});
    }, 250);
    scheduleSync();
  };

  /** Sync on our own, unless the person turned automatic sync off on this phone. A manual "Sync now" never goes through here. */
  const autoSync = () => {
    const { sync } = get();
    const ok = shouldAutoSync({ connected: !!sync.user, enabled: useDevice.getState().prefs.autoSync, status: sync.status, lastAttemptAt, now: Date.now() });
    if (ok)
      get()
        .syncNow()
        .catch(() => {});
  };

  const scheduleSync = () => {
    if (!get().sync.user || !useDevice.getState().prefs.autoSync) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      // A change was just made, so the gap between automatic syncs does not apply.
      if (get().sync.user && useDevice.getState().prefs.autoSync)
        get()
          .syncNow()
          .catch(() => {});
    }, SYNC_DELAY_MS);
  };

  /** While the app is open, look for changes from another phone every few minutes. */
  const startPolling = () => {
    if (pollTimer) return;
    pollTimer = setInterval(autoSync, POLL_MS);
  };
  const stopPolling = () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  };

  const commit = (data: AppData) => {
    set({ data });
    persist(data);
  };

  const runRecurring = (data: AppData): AppData => {
    const ids = new Set(data.transactions.map((t) => t.id));
    const { transactions, updatedRules } = materializeRecurring(data.recurring, ids, today(), Date.now());
    if (!transactions.length && !updatedRules.length) return data;
    const ruleMap = new Map(updatedRules.map((r) => [r.id, r]));
    return {
      ...data,
      transactions: [...data.transactions, ...transactions],
      recurring: data.recurring.map((r) => ruleMap.get(r.id) ?? r),
    };
  };

  return {
    ready: false,
    // Placeholder until init() loads from disk.
    data: createInitialData('PKR', 'pending', 0),
    // The rates built into the app are there from the very first frame.
    rates: bundledRates(),
    ratesStatus: 'idle',
    pulses: {},
    celebration: null,
    toast: null,
    sync: { user: null, status: 'off', lastSyncAt: null, error: null },

    celebrate(kind) {
      set({ celebration: { kind, at: Date.now() } });
    },
    say(text) {
      set({ toast: { text, at: Date.now() } });
    },

    pulse(ids) {
      const now = Date.now();
      const list = Array.isArray(ids) ? ids : [ids];
      set((s) => ({ pulses: { ...s.pulses, ...Object.fromEntries(list.map((id) => [id, now])) } }));
    },

    async init() {
      let data: AppData | null = null;
      try {
        const text = await readText(DATA_FILE);
        if (text) {
          const parsed = JSON.parse(text);
          if (isAppData(parsed)) data = normalizeData(parsed);
        }
      } catch {
        data = null;
      }
      if (!data) {
        // updatedAt = 0 so that restoring from Drive on a new phone always
        // prefers the backed-up settings and categories.
        data = createInitialData(detectCurrency(), newId(), 0);
      }
      data = recolorLegacy(ensureDefaultCategories(runRecurring(data)));
      const rates = await loadLocalRates().catch(() => bundledRates());
      set({ data, rates, ready: true });
      persist(data);

      try {
        const meta = await readText(SYNC_META_FILE);
        if (meta) set((s) => ({ sync: { ...s.sync, lastSyncAt: JSON.parse(meta).lastSyncAt ?? null } }));
      } catch {
        // ignore
      }

      get()
        .refreshRates()
        .catch(() => {});

      const user = await drive.restoreSession().catch(() => null);
      if (user) {
        set((s) => ({ sync: { ...s.sync, user, status: 'idle' } }));
        get()
          .syncNow()
          .catch(() => {});
      }

      if (AppState.currentState === 'active') startPolling();
      AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          const d = runRecurring(get().data);
          if (d !== get().data) commit(d);
          get()
            .refreshRates()
            .catch(() => {});
          autoSync();
          startPolling();
        } else if (state === 'background') {
          stopPolling();
          // Push whatever changed just before the app was put away.
          autoSync();
        } else {
          stopPolling();
        }
      });
    },

    upsert(collection, item) {
      const now = Date.now();
      const data = get().data;
      const list = data[collection] as CollectionItem<typeof collection>[];
      const existing = list.find((x) => x.id === item.id);
      const full = { ...item, createdAt: existing?.createdAt ?? item.createdAt ?? now, updatedAt: now } as CollectionItem<typeof collection>;
      const next = existing ? list.map((x) => (x.id === item.id ? full : x)) : [...list, full];
      let updated = { ...data, [collection]: next } as AppData;
      if (collection === 'recurring') updated = runRecurring(updated);
      commit(updated);
    },

    remove(collection, id) {
      const now = Date.now();
      const data = get().data;
      const list = data[collection] as { id: ID; deleted?: boolean; updatedAt: number }[];
      commit({ ...data, [collection]: list.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)) } as AppData);
    },

    updateSettings(patch) {
      const data = get().data;
      commit({ ...data, settings: { ...data.settings, ...patch, updatedAt: Date.now() } });
    },

    setAllocation(patch) {
      const data = get().data;
      const current = data.allocation ?? { ...DEFAULT_ALLOCATION, updatedAt: 0 };
      commit({ ...data, allocation: { ...current, ...patch, updatedAt: Date.now() } });
    },

    replaceData(data) {
      commit(runRecurring(normalizeData(data)));
    },

    async resetEverything() {
      if (syncTimer) clearTimeout(syncTimer);
      if (retryTimer) clearTimeout(retryTimer);
      // Sign out first so that the fresh, empty data can never be uploaded over the backup.
      await drive.signOut(false).catch(() => {});
      await setPassphrase(null).catch(() => {});
      const fresh = ensureDefaultCategories(createInitialData(detectCurrency(), newId(), 0));
      set({ data: fresh, sync: { user: null, status: 'off', lastSyncAt: null, error: null } });
      await writeText(DATA_FILE, JSON.stringify(fresh)).catch(() => {});
      await writeText(SYNC_META_FILE, '{}').catch(() => {});
      await useLock.getState().clearPin();
      // This phone's own settings go too: reminders, automatic sync and the lock switch.
      useDevice.getState().set({ ...DEFAULT_DEVICE });
      lastAttemptAt = null;
      await cancelAllReminders();
    },

    async refreshRates(force = false) {
      try {
        const cached = await loadCachedRates();
        if (!force && cached && Date.now() - cached.fetchedAt < MAX_AGE_MS) {
          set({ ratesStatus: 'ok' });
          return { ok: true, offline: false };
        }
        set({ ratesStatus: 'refreshing' });
        const fresh = await fetchRates();
        set({ rates: newerSnapshot(fresh, get().rates), ratesStatus: 'ok' });
        return { ok: true, offline: false };
      } catch (e) {
        // No internet is normal: keep using the saved or built-in rates.
        const offline = isOfflineError(e);
        set({ ratesStatus: offline ? 'offline' : 'error' });
        return { ok: false, offline };
      }
    },

    async connectDrive() {
      set((s) => ({ sync: { ...s.sync, error: null } }));
      try {
        const user = await drive.signIn();
        if (!user) return false;
        set((s) => ({ sync: { ...s.sync, user, status: 'idle' } }));
        await get().syncNow();
        return true;
      } catch (e) {
        const offline = isOfflineError(e);
        set((s) => ({
          sync: {
            ...s.sync,
            status: offline ? 'off' : 'error',
            error: offline ? 'You need internet to connect Google Drive the first time. Everything else works offline.' : e instanceof Error ? e.message : String(e),
          },
        }));
        return false;
      }
    },

    async disconnectDrive(revoke = false) {
      if (retryTimer) clearTimeout(retryTimer);
      if (syncTimer) clearTimeout(syncTimer);
      await drive.signOut(revoke).catch(() => {});
      set({ sync: { user: null, status: 'off', lastSyncAt: null, error: null } });
    },

    async syncNow(opts) {
      if (!get().sync.user) return;
      if (syncing) return syncing;
      if (syncTimer) clearTimeout(syncTimer);
      if (retryTimer) clearTimeout(retryTimer);
      set((s) => ({ sync: { ...s.sync, status: 'syncing', error: null } }));
      lastAttemptAt = Date.now();
      syncing = (async () => {
        try {
          const before = get().data;
          const result = await syncWithDrive(before, opts);
          // If the user edited something while we were syncing, keep those edits too.
          const after = get().data;
          const merged = after === before ? result.merged : mergeData(after, result.merged);
          if (merged !== after) {
            const withRecurring = runRecurring(merged);
            set({ data: withRecurring });
            await writeText(DATA_FILE, JSON.stringify(withRecurring));
          }
          const lastSyncAt = Date.now();
          await writeText(SYNC_META_FILE, JSON.stringify({ lastSyncAt })).catch(() => {});
          offlineAttempts = 0;
          set((s) => ({ sync: { ...s.sync, status: 'idle', lastSyncAt, error: null } }));
          get().pulse(['sync']);
          if (after !== before) scheduleSync();
        } catch (e) {
          if (e instanceof PassphraseRequiredError || e instanceof WrongPassphraseError) {
            set((s) => ({ sync: { ...s.sync, status: 'needs-passphrase', error: e.message } }));
          } else if (isOfflineError(e)) {
            // Not an error: the data is safe on the phone and goes to Drive once there is a connection.
            set((s) => ({ sync: { ...s.sync, status: 'offline', error: null } }));
            retryTimer = setTimeout(() => {
              // Stops quietly if sync was turned off or Drive was disconnected while waiting.
              if (get().sync.user && useDevice.getState().prefs.autoSync)
                get()
                  .syncNow()
                  .catch(() => {});
            }, retryDelayMs(offlineAttempts++));
            return;
          } else {
            set((s) => ({ sync: { ...s.sync, status: 'error', error: e instanceof Error ? e.message : String(e) } }));
          }
          throw e;
        } finally {
          syncing = null;
        }
      })();
      return syncing;
    },
  };
});
