/**
 * Motion and interaction building blocks. Everything here is built on React
 * Native's own Animated / PanResponder, finishes in well under 400 ms
 * (Doherty), and switches itself off when the phone's "reduce motion"
 * accessibility setting is on.
 *
 *  - Pulse          pulse to confirm success
 *  - MorphIcon      crossfade icons with a blur
 *  - MaskReveal     reveal with masks (left → right wipe)
 *  - Collapse       reveal with masks (top → bottom), used to expand an element in place
 *  - Scrim          dim the rest
 *  - FocusStage     stage the focus: unfocused fields step back while one is being edited
 *  - Press          instant press feedback (Doherty / Fitts)
 *  - useSwipeNav    swipe between items, rubber-banding at the last one
 */
import { useAnimatedValue } from './anim';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { DIM_OPACITY, DURATION, blurAt, rubberBandSigned, swipeDecision } from '@/lib/motion';
import { useStore } from '@/state/store';
import * as feedback from './haptics';
import { useTheme } from './theme';

/** Opacity and transform animate on the native thread; layout and colour need the JS driver. */
const NATIVE = Platform.OS !== 'web';

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/* ------------------------------------------------------------------ */
/* Pulse to confirm success                                            */
/* ------------------------------------------------------------------ */

/**
 * Tell the user, with their eyes and their thumb, that something worked: the
 * element they will look at next pulses once, and the phone gives a soft tick.
 * Call it right after a save; the destination screen shows the pulse.
 */
export function confirmed(ids: string | string[]) {
  useStore.getState().pulse(ids);
  feedback.success();
}

/** Wrap the thing that should pulse when `confirmed(id)` is called (a balance, a row, a card). */
export function Pulse({ id, children, radius = 16, style }: { id: string; children: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const stamp = useStore((s) => s.pulses[id]);
  const scale = useAnimatedValue(1);
  const ring = useAnimatedValue(0);
  const last = useRef(0);

  useEffect(() => {
    // Only a fresh pulse counts, so scrolling an old row back into view stays quiet.
    if (!stamp || stamp === last.current || Date.now() - stamp > 1500) return;
    last.current = stamp;
    ring.setValue(0);
    const grow = reduce
      ? Animated.delay(0)
      : Animated.sequence([
          Animated.timing(scale, { toValue: 1.035, duration: DURATION.instant, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }),
          Animated.spring(scale, { toValue: 1, friction: 5, tension: 170, useNativeDriver: NATIVE }),
        ]);
    Animated.parallel([grow, Animated.timing(ring, { toValue: 1, duration: DURATION.slow + 40, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE })]).start();
  }, [stamp, reduce, scale, ring]);

  return (
    <Animated.View style={[style, { transform: [{ scale }] }]}>
      {children}
      <Animated.View
        style={{
          ...StyleSheet.absoluteFill,
          margin: -3,
          borderRadius: radius + 3,
          borderWidth: 2,
          borderColor: c.good,
          opacity: ring.interpolate({ inputRange: [0, 0.18, 1], outputRange: [0, 0.95, 0] }),
          transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }],
          pointerEvents: 'none',
        }}
      />
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Crossfade icons with a blur                                         */
/* ------------------------------------------------------------------ */

/**
 * An icon that, when its name changes, crossfades into the new one while both
 * blur at the midpoint, so the swap reads as one object changing, not two
 * pictures swapping. (`filter: blur()` runs natively on Android and iOS.)
 */
export function MorphIcon({ name, size = 22, color }: { name: string; size?: number; color?: string }) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const progress = useAnimatedValue(1);
  const [state, setState] = useState({ cur: name, prev: null as string | null, n: 0 });
  const [blur, setBlur] = useState(0);
  // Derive "what changed" while rendering, so the old icon is still on screen for the first frame.
  if (state.cur !== name) setState({ cur: name, prev: state.cur, n: state.n + 1 });

  useEffect(() => {
    const id = progress.addListener(({ value }) => setBlur(blurAt(value, Math.max(2, size / 6))));
    return () => progress.removeListener(id);
  }, [progress, size]);

  useEffect(() => {
    if (state.n === 0 || reduce) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: DURATION.fast, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start(({ finished }) => {
      if (finished) {
        setBlur(0);
        setState((s) => ({ ...s, prev: null }));
      }
    });
  }, [state.n, reduce, progress]);

  const tint = color ?? c.text;
  const crossing = state.prev !== null && !reduce;
  const blurStyle = blur > 0 ? ({ filter: `blur(${blur}px)` } as ViewStyle) : null;
  const layer = (icon: string, opacity: Animated.AnimatedInterpolation<number> | number, scale: Animated.AnimatedInterpolation<number> | number) => (
    <Animated.View
      key={icon}
      style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity, transform: [{ scale }] }, blurStyle]}
    >
      <MaterialCommunityIcons name={icon as ComponentProps<typeof MaterialCommunityIcons>['name']} size={size} color={tint} />
    </Animated.View>
  );
  return (
    <View style={{ width: size, height: size }}>
      {crossing ? layer(state.prev as string, progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] })) : null}
      {layer(state.cur, crossing ? progress : 1, crossing ? progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) : 1)}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Reveal with masks                                                   */
/* ------------------------------------------------------------------ */

/**
 * Wipes its content in from the left through a moving mask, instead of fading
 * it in, so a chart appears to be drawn rather than switched on. Give it a
 * `width` when the parent does not decide the width itself.
 */
export function MaskReveal({ children, delay = 0, duration = DURATION.slow, width: fixed, style }: { children: ReactNode; delay?: number; duration?: number; width?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [measured, setMeasured] = useState(0);
  const p = useAnimatedValue(0);
  const started = useRef(false);
  const w = fixed ?? measured;

  const begin = (width: number) => {
    if (started.current || width <= 0) return;
    started.current = true;
    if (reduce) p.setValue(1);
    else Animated.timing(p, { toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  };

  return (
    <View
      style={style}
      onLayout={(e) => {
        const width = e.nativeEvent.layout.width;
        setMeasured(width);
        begin(fixed ?? width);
      }}
    >
      <Animated.View style={{ width: w ? p.interpolate({ inputRange: [0, 1], outputRange: [0, w] }) : 0, overflow: 'hidden' }}>
        <View style={{ width: w }}>{children}</View>
      </Animated.View>
    </View>
  );
}

/**
 * Opens and closes a block of content with a mask that slides down, so the
 * thing you tapped grows to hold its details instead of a new view replacing it.
 */
export function Collapse({ open, children, duration = DURATION.base }: { open: boolean; children: ReactNode; duration?: number }) {
  const reduce = useReduceMotion();
  const [h, setH] = useState(0);
  const p = useAnimatedValue(open ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      p.setValue(open ? 1 : 0);
      return;
    }
    Animated.timing(p, { toValue: open ? 1 : 0, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [open, reduce, duration, p]);

  return (
    <Animated.View
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={{
        height: p.interpolate({ inputRange: [0, 1], outputRange: [0, h] }),
        opacity: p.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0.5, 1] }),
        overflow: 'hidden',
        pointerEvents: open ? 'auto' : 'none',
      }}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Stage the focus, dim the rest                                       */
/* ------------------------------------------------------------------ */

/** A dark veil behind whatever has the focus (a menu, a sheet). */
export function Scrim({ visible, onPress, style }: { visible: boolean; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const a = useAnimatedValue(visible ? 1 : 0);
  useEffect(() => {
    Animated.timing(a, { toValue: visible ? 1 : 0, duration: DURATION.fast, useNativeDriver: NATIVE }).start();
  }, [visible, a]);
  return (
    <Animated.View style={[{ ...StyleSheet.absoluteFill, backgroundColor: c.overlay, opacity: a, pointerEvents: visible ? 'auto' : 'none' }, style]}>
      <Pressable style={{ flex: 1 }} onPress={onPress} accessibilityLabel="Close" />
    </Animated.View>
  );
}

interface FocusState {
  focused: string | null;
  setFocused: (id: string | null) => void;
}
const FocusCtx = createContext<FocusState | null>(null);
const FieldIdCtx = createContext<string | null>(null);

/** Put at the top of a form: while one field is being edited, the others step back. */
export function FocusStage({ children }: { children: ReactNode }) {
  const [focused, setFocused] = useState<string | null>(null);
  const value = useMemo(() => ({ focused, setFocused }), [focused]);
  return <FocusCtx.Provider value={value}>{children}</FocusCtx.Provider>;
}

/** The id of the Field an input lives in, so the whole Field (label, hint) stays lit while typing. */
export const FieldIdProvider = FieldIdCtx.Provider;

export function useFocusStage(ownId: string) {
  const stage = useContext(FocusCtx);
  const fieldId = useContext(FieldIdCtx);
  const id = fieldId ?? ownId;
  return {
    onFocus: () => stage?.setFocused(id),
    onBlur: () => stage?.setFocused(stage.focused === id ? null : stage.focused),
  };
}

/** Animated opacity for a Field: 1 normally, dimmed while a different field has the focus. */
export function useDimmed(id: string): Animated.Value {
  const stage = useContext(FocusCtx);
  const dim = stage != null && stage.focused != null && stage.focused !== id;
  const v = useAnimatedValue(1);
  useEffect(() => {
    Animated.timing(v, { toValue: dim ? DIM_OPACITY : 1, duration: DURATION.fast, useNativeDriver: NATIVE }).start();
  }, [dim, v]);
  return v;
}

export function useStableId(): string {
  return useId();
}

/* ------------------------------------------------------------------ */
/* Instant press feedback                                              */
/* ------------------------------------------------------------------ */

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A pressable that answers the touch within a frame: it sinks slightly and
 * dims the moment the finger lands, and springs back on release. Feedback
 * this fast keeps every tap feeling immediate.
 */
export function Press({ style, children, onPressIn, onPressOut, scaleTo = 0.97, dimTo = 0.86, disabled, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; dimTo?: number }) {
  const reduce = useReduceMotion();
  const a = useAnimatedValue(0);
  const to = (v: number, ms: number) => Animated.timing(a, { toValue: v, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();
  const base = disabled ? 0.45 : 1;
  const animated = {
    transform: [{ scale: reduce ? 1 : a.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }],
    opacity: a.interpolate({ inputRange: [0, 1], outputRange: [base, base * dimTo] }),
  };
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        to(1, DURATION.instant);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0, DURATION.fast);
        onPressOut?.(e);
      }}
      style={[style as object, animated] as never}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ------------------------------------------------------------------ */
/* Swipe between items, rubber-banding at the last one                 */
/* ------------------------------------------------------------------ */

/**
 * Horizontal swipe to move to the previous / next item (e.g. month). Content
 * follows the finger; where there is nothing further, it resists like a
 * rubber band and springs back.
 */
export function useSwipeNav({ canPrev, canNext, onPrev, onNext, width = 360 }: { canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void; width?: number }) {
  const x = useAnimatedValue(0);
  const latest = useRef({ canPrev, canNext, onPrev, onNext });
  useEffect(() => {
    latest.current = { canPrev, canNext, onPrev, onNext };
  });

  const pan = useMemo(() => {
    const spring = () => Animated.spring(x, { toValue: 0, friction: 7, tension: 120, useNativeDriver: NATIVE }).start();
    // The handlers read refs only inside touch events, never while rendering.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      // Only claim clearly horizontal drags so vertical scrolling is untouched.
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderMove: (_, g) => {
        const l = latest.current;
        const allowed = g.dx > 0 ? l.canPrev : l.canNext;
        x.setValue(allowed ? g.dx * 0.5 : rubberBandSigned(g.dx, width * 0.5));
      },
      onPanResponderRelease: (_, g) => {
        const l = latest.current;
        const d = swipeDecision(g.dx, g.vx, { canPrev: l.canPrev, canNext: l.canNext });
        if (d === 'prev' || d === 'next') {
          (d === 'prev' ? l.onPrev : l.onNext)();
          x.setValue(d === 'prev' ? -36 : 36); // the new item arrives from the side it was swiped toward
          feedback.tap();
        }
        spring();
      },
      onPanResponderTerminate: spring,
    });
  }, [x, width]);

  return { panHandlers: pan.panHandlers, style: { transform: [{ translateX: x }] } };
}
