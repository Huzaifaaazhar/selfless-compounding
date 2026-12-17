/**
 * Local notifications. Everything is scheduled on the phone itself; nothing is
 * sent through a server, so reminders work offline and the developer sees nothing.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import type { PlannedReminder } from '@/lib/reminders';

export type NotifyPermission = 'granted' | 'denied' | 'unavailable';

const CHANNEL = 'reminders';
let configured = false;

/** Show reminders even while the app is open, and set up the Android channel. */
export async function configureNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Reminders',
      importance: AndroidImportance.DEFAULT,
      lightColor: '#0B2D5B',
    }).catch(() => {});
  }
}

export async function permissionState(): Promise<NotifyPermission> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

/** Ask for permission (shows the system prompt the first time). */
export async function requestPermission(): Promise<NotifyPermission> {
  try {
    await configureNotifications();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'granted';
    if (!current.canAskAgain) return 'denied';
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function cancelAllReminders(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    /* nothing scheduled, or notifications are unavailable */
  }
}

/** Replace everything that is scheduled with this plan. Returns how many were scheduled. */
export async function applyReminders(plan: PlannedReminder[]): Promise<number> {
  await configureNotifications();
  await cancelAllReminders();
  let n = 0;
  for (const r of plan) {
    try {
      const trigger: Notifications.NotificationTriggerInput = r.repeat
        ? r.repeat.weekday
          ? { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: r.repeat.weekday, hour: r.repeat.hour, minute: r.repeat.minute, channelId: CHANNEL }
          : { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: r.repeat.hour, minute: r.repeat.minute, channelId: CHANNEL }
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at as number, channelId: CHANNEL };
      await Notifications.scheduleNotificationAsync({ identifier: r.id, content: { title: r.title, body: r.body, data: { kind: r.kind } }, trigger });
      n++;
    } catch {
      /* skip one bad reminder rather than losing the rest */
    }
  }
  return n;
}

/** A reminder five seconds from now, so the person can see what they will get. */
export async function sendTest(): Promise<boolean> {
  try {
    await configureNotifications();
    await Notifications.scheduleNotificationAsync({
      identifier: 'test',
      content: { title: 'Reminders are on', body: 'This is how a reminder looks.', data: { kind: 'weekly' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL },
    });
    return true;
  } catch {
    return false;
  }
}

export async function scheduledCount(): Promise<number> {
  try {
    return (await Notifications.getAllScheduledNotificationsAsync()).length;
  } catch {
    return 0;
  }
}

/** Calls `onOpen(kind)` when the user taps a reminder. Returns an unsubscribe function. */
export function onReminderOpened(onOpen: (kind: string) => void): () => void {
  try {
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const kind = res.notification.request.content.data?.kind;
      if (typeof kind === 'string') onOpen(kind);
    });
    return () => sub.remove();
  } catch {
    return () => {};
  }
}
