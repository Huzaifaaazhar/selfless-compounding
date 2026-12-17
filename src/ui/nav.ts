import { router } from 'expo-router';

/** Go back, or to Home when there is nothing to go back to (for example a screen opened from a reminder). */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
