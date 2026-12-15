import { useEffect, useState } from 'react';
import { useAnimatedValue } from './anim';
import { Animated, BackHandler, Easing, View } from 'react-native';
import { DURATION } from '@/lib/motion';
import { IconBubble, T } from './components';
import * as feedback from './haptics';
import { useChrome, useDockBottom } from './chrome';
import { MorphIcon, Press, Scrim, useReduceMotion } from './motion';
import { space, useTheme } from './theme';

export interface FabAction {
  id: string;
  icon: string;
  label: string;
  onPress: () => void;
}

const FACE = 56;
const ITEM_H = 56;
const PAD = 8;
const MENU_W = 272;
const CLOSED_W = 118;

/**
 * The add button. Tapping it does not open something new: the same round button
 * grows into the menu, the plus turns into a cross in the same spot, and the
 * rest of the screen dims. `actions` run closest-to-the-thumb first, so put the
 * most frequent one first (Fitts + frequency of use); keep it to five (Hick).
 */
export function ExpandingFab({
  actions,
  label = 'Add',
  hidden,
  iconOnly,
}: {
  actions: FabAction[];
  label?: string;
  /** Step aside while something else (an expanded row) needs the corner. */ hidden?: boolean;
  /** Keep it a plain round button (the search bar shares its row). */
  iconOnly?: boolean;
}) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const [open, setOpen] = useState(false);
  const p = useAnimatedValue(0);
  const away = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(away, { toValue: hidden && !open ? 1 : 0, duration: reduce ? 0 : DURATION.fast, useNativeDriver: false }).start();
  }, [hidden, open, reduce, away]);
  const menuH = actions.length * ITEM_H + PAD;
  const openH = FACE + menuH;

  useEffect(() => {
    Animated.timing(p, { toValue: open ? 1 : 0, duration: reduce ? 0 : DURATION.base, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [open, reduce, p]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const toggle = () => {
    if (!open) feedback.soft();
    setOpen(!open);
  };
  // Shrink on scroll: the label folds away so the button stops covering content.
  const { compact } = useChrome();
  const dock = useDockBottom();
  const small = compact || !!iconOnly;
  const sh = useAnimatedValue(small ? 1 : 0);
  useEffect(() => {
    Animated.timing(sh, { toValue: small ? 1 : 0, duration: reduce ? 0 : DURATION.base, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [small, reduce, sh]);
  const baseW = sh.interpolate({ inputRange: [0, 1], outputRange: [CLOSED_W, FACE] });
  const growW = baseW.interpolate({ inputRange: [FACE, CLOSED_W], outputRange: [MENU_W - FACE, MENU_W - CLOSED_W] });
  const width = Animated.add(baseW, Animated.multiply(p, growW));
  const height = p.interpolate({ inputRange: [0, 1], outputRange: [FACE, openH] });
  const corner = p.interpolate({ inputRange: [0, 1], outputRange: [FACE / 2, 24] });
  const shape = {
    width,
    height,
    borderRadius: corner,
    opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [{ scale: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] }) }],
  };
  const shown = [...actions].reverse(); // first action sits at the bottom, nearest the thumb

  return (
    <>
      <Scrim visible={open} onPress={() => setOpen(false)} />
      <Animated.View
        style={[
          {
            position: 'absolute',
            right: space.lg,
            bottom: dock,
            backgroundColor: p.interpolate({ inputRange: [0, 1], outputRange: [c.accent, c.surface] }),
            elevation: 6,
            shadowColor: '#000',
            shadowOpacity: 0.22,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
          },
          shape,
        ]}
        pointerEvents={hidden && !open ? 'none' : 'auto'}
      >
        <Animated.View style={[{ flex: 1, overflow: 'hidden' }, { borderRadius: corner }]}>
          <View
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: menuH, paddingTop: PAD / 2, pointerEvents: open ? 'auto' : 'none' }}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          >
            {shown.map((a, i) => {
              // Items appear one after another, nearest the button first.
              const start = 0.25 + (actions.length - 1 - i) * 0.1;
              const stage = p.interpolate({ inputRange: [start, Math.min(1, start + 0.4)], outputRange: [0, 1], extrapolate: 'clamp' });
              return (
                <Animated.View key={a.id} style={{ opacity: stage, transform: [{ translateY: stage.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={a.label}
                    onPress={() => {
                      setOpen(false);
                      a.onPress();
                    }}
                    scaleTo={0.98}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, height: ITEM_H, paddingHorizontal: space.lg }}
                  >
                    <IconBubble icon={a.icon} color={c.primary} size={38} />
                    <T v="h3">{a.label}</T>
                  </Press>
                </Animated.View>
              );
            })}
          </View>
          <Press
            accessibilityRole="button"
            accessibilityLabel={open ? 'Close menu' : label}
            accessibilityState={{ expanded: open }}
            onPress={toggle}
            scaleTo={0.97}
            dimTo={0.92}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: FACE, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}
          >
            <Animated.View
              style={{
                opacity: Animated.multiply(
                  p.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: 'clamp' }),
                  sh.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }),
                ),
              }}
            >
              <T v="h3" color={c.accentText}>
                {label}
              </T>
            </Animated.View>
            <View style={{ width: FACE, alignItems: 'center', justifyContent: 'center' }}>
              <MorphIcon name={open ? 'close' : 'plus'} size={26} color={open ? c.text : c.accentText} />
            </View>
          </Press>
        </Animated.View>
      </Animated.View>
    </>
  );
}
