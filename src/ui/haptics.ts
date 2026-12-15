import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const run = (f: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  f().catch(() => {});
};

/** A light tick for choices. */
export const tap = () => run(() => Haptics.selectionAsync());

/** A soft bump when something opens or lands. */
export const soft = () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

/** The felt version of the success pulse. */
export const success = () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
