import { useEffect } from 'react';
import { setBackgroundSync } from '@/services/backgroundSync';
import { useDevice } from './device';
import { useStore } from './store';

/** Keeps the phone's background sync job registered only while it is wanted. */
export function useBackgroundSync(): void {
  useEffect(() => {
    const apply = () => {
      const connected = !!useStore.getState().sync.user;
      const { loaded, prefs } = useDevice.getState();
      if (loaded) setBackgroundSync(connected && prefs.autoSync).catch(() => {});
    };
    const a = useStore.subscribe((s, prev) => {
      if (!!s.sync.user !== !!prev.sync.user) apply();
    });
    const b = useDevice.subscribe((s, prev) => {
      if (s.prefs.autoSync !== prev.prefs.autoSync || s.loaded !== prev.loaded) apply();
    });
    apply();
    return () => {
      a();
      b();
    };
  }, []);
}
