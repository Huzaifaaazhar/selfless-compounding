import { useState } from 'react';
import { Animated } from 'react-native';

/**
 * One stable Animated.Value per component instance.
 * (React Native ships a hook like this, but react-native-web does not, so we keep our own.)
 */
export function useAnimatedValue(initial: number): Animated.Value {
  return useState(() => new Animated.Value(initial))[0];
}
