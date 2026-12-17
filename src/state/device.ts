import { create } from 'zustand';
import { DEFAULT_DEVICE, normalizeDevicePrefs, type DevicePrefs } from '@/lib/devicePrefs';
import { readText, writeText } from '@/services/storage';

const FILE = 'device.json';

interface DeviceStore {
  prefs: DevicePrefs;
  loaded: boolean;
  load: () => Promise<void>;
  /** Change some device settings and save them. */
  set: (patch: Partial<DevicePrefs>) => void;
  setLock: (patch: Partial<DevicePrefs['lock']>) => void;
  setReminders: (patch: Partial<DevicePrefs['reminders']>) => void;
}

export const useDevice = create<DeviceStore>((set, get) => {
  const save = (prefs: DevicePrefs) => {
    set({ prefs });
    writeText(FILE, JSON.stringify(prefs)).catch(() => {});
  };
  return {
    prefs: DEFAULT_DEVICE,
    loaded: false,
    async load() {
      let prefs = DEFAULT_DEVICE;
      try {
        const text = await readText(FILE);
        if (text) prefs = normalizeDevicePrefs(JSON.parse(text));
      } catch {
        prefs = DEFAULT_DEVICE;
      }
      set({ prefs, loaded: true });
    },
    set: (patch) => save({ ...get().prefs, ...patch }),
    setLock: (patch) => save({ ...get().prefs, lock: { ...get().prefs.lock, ...patch } }),
    setReminders: (patch) => save({ ...get().prefs, reminders: { ...get().prefs.reminders, ...patch } }),
  };
});
