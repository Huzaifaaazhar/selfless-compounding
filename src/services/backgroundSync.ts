/**
 * Lets the phone wake the app now and then to sync with Google Drive, even
 * when it is closed. The phone decides when (roughly every 15 minutes at best,
 * and only with internet), so this is a bonus on top of syncing when the app opens.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { useDevice } from '@/state/device';
import { useStore } from '@/state/store';

export const SYNC_TASK = 'compounding-background-sync';

// Must run when the app's code loads, so the phone can find the task when it wakes us.
TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    const store = useStore.getState();
    if (!store.ready) await store.init();
    await useDevice.getState().load();
    const s = useStore.getState();
    if (!s.sync.user || !useDevice.getState().prefs.autoSync) return BackgroundTask.BackgroundTaskResult.Success;
    await s.syncNow();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Turn the background job on or off to match whether Drive is connected and automatic sync is allowed. */
export async function setBackgroundSync(on: boolean): Promise<void> {
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(SYNC_TASK);
    if (on && !registered) await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 30 });
    else if (!on && registered) await BackgroundTask.unregisterTaskAsync(SYNC_TASK);
  } catch {
    // Some phones restrict background work; syncing when the app opens still works.
  }
}
