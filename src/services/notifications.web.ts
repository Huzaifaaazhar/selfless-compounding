/** The web preview has no phone notifications; every call is a quiet no-op. */
import type { PlannedReminder } from '@/lib/reminders';

export type NotifyPermission = 'granted' | 'denied' | 'unavailable';

export async function configureNotifications(): Promise<void> {}
export async function permissionState(): Promise<NotifyPermission> {
  return 'unavailable';
}
export async function requestPermission(): Promise<NotifyPermission> {
  return 'unavailable';
}
export async function cancelAllReminders(): Promise<void> {}
export async function applyReminders(_plan: PlannedReminder[]): Promise<number> {
  return 0;
}
export async function sendTest(): Promise<boolean> {
  return false;
}
export async function scheduledCount(): Promise<number> {
  return 0;
}
export function onReminderOpened(_onOpen: (kind: string) => void): () => void {
  return () => {};
}
