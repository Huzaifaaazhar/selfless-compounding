/**
 * Keeps the phone's scheduled reminders in step with the data: rebuilds the
 * plan shortly after anything changes and every time the app comes to the front.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import { buildReminders } from '@/lib/reminders';
import { applyReminders, cancelAllReminders, onReminderOpened, permissionState } from '@/services/notifications';
import { useDevice } from './device';
import { useStore } from './store';

const DESTINATION: Record<string, string> = {
  charge: '/subscriptions',
  card: '/cards',
  loan: '/loans',
  committee: '/committees',
  daily: '/transaction',
  weekly: '/',
};

export async function rescheduleReminders(): Promise<void> {
  const { prefs, loaded } = useDevice.getState();
  if (!loaded) return;
  if (!prefs.reminders.enabled || (await permissionState()) !== 'granted') {
    await cancelAllReminders();
    return;
  }
  const { data, rates } = useStore.getState();
  await applyReminders(buildReminders(data, { prefs: prefs.reminders, hideAmounts: prefs.lock.enabled, rates }));
}

export function useReminderScheduler(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => rescheduleReminders().catch(() => {}), 1500);
    };
    const unsubData = useStore.subscribe((s, prev) => {
      if (s.data !== prev.data || s.rates !== prev.rates) soon();
    });
    const unsubDevice = useDevice.subscribe((s, prev) => {
      if (s.prefs.reminders !== prev.prefs.reminders || s.prefs.lock.enabled !== prev.prefs.lock.enabled || s.loaded !== prev.loaded) soon();
    });
    const appState = AppState.addEventListener('change', (st) => {
      if (st === 'active') soon();
    });
    const unsubTap = onReminderOpened((kind) => {
      const to = DESTINATION[kind];
      if (to) router.push(to as never);
    });
    soon();
    return () => {
      if (timer) clearTimeout(timer);
      unsubData();
      unsubDevice();
      appState.remove();
      unsubTap();
    };
  }, []);
}
