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
 *
 * Animation principles (see README):
 *  - ease           slow in, slow out: bezier curves for travelling, arriving and leaving
 *  - Press          anticipation (wind-up dip), squash and stretch, follow through (springs back past rest)
 *  - Stagger        staggering: group members arrive one after another
 *  - useCountUp     secondary action: numbers roll to their new value while the card pulses
 *  - Standout       von Restorff: the one item in a list that is different
 *  - Celebration    peak–end rule: a burst on arcs at the high points
 *  - Toast          peak–end rule: a kind closing line after an action
 *  - origin         origin awareness: where the last tap landed, so sheets grow from it
 *
 * Every animation starts from wherever the value is *now* and never resets,
 * so any of them can be interrupted (a tap, a drag) and reverse smoothly.
 */
import { useAnimatedValue } from './anim';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { DIM_OPACITY, DURATION, EASE, SPRING, arcSamples, blurAt, durationFor, exaggerate, rubberBandSigned, squashStretch, staggerDelay, swipeDecision } from '@/lib/motion';
import { useStore } from '@/state/store';
import * as feedback from './haptics';
import { elevation, useTheme } from './theme';
import { T } from './components';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Opacity and transform animate on the native thread; layout and colour need the JS driver. */
const NATIVE = Platform.OS !== 'web';

/** Slow in, slow out. Travel between two places uses `inOut`; arriving uses `out`; leaving uses `in`. */
export const ease = {
  inOut: Easing.bezier(...EASE.inOut),
  out: Easing.bezier(...EASE.out),
  in: Easing.bezier(...EASE.in),
};

/**
 * Origin awareness: where the last finger landed. Things that open because of a
 * tap (sheets, menus) grow out of that spot instead of appearing from nowhere.
 */
export const origin = { x: 0, y: 0, at: 0 };
export function recentOrigin(maxAgeMs = 2000): { x: number; y: number } | null {
  return Date.now() - origin.at < maxAgeMs && origin.at > 0 ? { x: origin.x, y: origin.y } : null;
}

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
          // Exaggerated on purpose: a 3% bump goes unseen on a phone, 6% reads as a heartbeat.
          Animated.timing(scale, { toValue: exaggerate(1.035, 1.7), duration: DURATION.instant + 20, easing: ease.out, useNativeDriver: NATIVE }),
          Animated.spring(scale, { toValue: 1, ...SPRING.follow, useNativeDriver: NATIVE }),
        ]);
    Animated.parallel([grow, Animated.timing(ring, { toValue: 1, duration: DURATION.slow + 40, easing: ease.out, useNativeDriver: NATIVE })]).start();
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
    Animated.timing(progress, { toValue: 1, duration: DURATION.fast, easing: ease.inOut, useNativeDriver: false }).start(({ finished }) => {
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
      {crossing
        ? layer(state.prev as string, progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] }))
        : null}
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
export function MaskReveal({
  children,
  delay = 0,
  duration = DURATION.slow,
  width: fixed,
  style,
}: {
  children: ReactNode;
  delay?: number;
  duration?: number;
  width?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const [measured, setMeasured] = useState(0);
  const p = useAnimatedValue(0);
  const started = useRef(false);
  const w = fixed ?? measured;

  const begin = (width: number) => {
    if (started.current || width <= 0) return;
    started.current = true;
    if (reduce) p.setValue(1);
    else Animated.timing(p, { toValue: 1, duration, delay, easing: ease.inOut, useNativeDriver: false }).start();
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
export function Collapse({ open, children, duration }: { open: boolean; children: ReactNode; duration?: number }) {
  const reduce = useReduceMotion();
  const [h, setH] = useState(0);
  const p = useAnimatedValue(open ? 1 : 0);

  useEffect(() => {
    if (reduce) {
      p.setValue(open ? 1 : 0);
      return;
    }
    // Timing: a tall block takes longer than a short one. Arriving decelerates, leaving accelerates.
    Animated.timing(p, {
      toValue: open ? 1 : 0,
      duration: duration ?? durationFor(h, { min: DURATION.fast, max: DURATION.base, perPx: 0.12 }),
      easing: open ? ease.out : ease.in,
      useNativeDriver: false,
    }).start();
    // `h` is read once per change of `open`; re-running on every measure would restart the motion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    Animated.timing(a, { toValue: visible ? 1 : 0, duration: DURATION.fast, easing: visible ? ease.out : ease.in, useNativeDriver: NATIVE }).start();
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
 * A pressable that answers the touch within a frame.
 *  - Anticipation: it winds up the moment the finger lands, sinking and widening a touch.
 *  - Squash and stretch: pressed it flattens; released it stretches taller as it springs up.
 *  - Follow through: the spring carries it a little past rest before it settles.
 *  - Interruptible: a new touch takes over from wherever the last motion had got to.
 */
export function Press({
  style,
  children,
  onPressIn,
  onPressOut,
  scaleTo = 0.96,
  dimTo = 0.86,
  disabled,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; dimTo?: number }) {
  const reduce = useReduceMotion();
  const a = useAnimatedValue(0);
  const down = () => Animated.timing(a, { toValue: 1, duration: DURATION.instant, easing: ease.out, useNativeDriver: NATIVE }).start();
  const up = () => Animated.spring(a, { toValue: 0, ...SPRING.follow, useNativeDriver: NATIVE }).start();
  const base = disabled ? 0.45 : 1;
  const flat = Math.max(0.5, Math.min(1, scaleTo)); // how low it sinks
  const squash = squashStretch((1 - flat) * 0.5);
  const lift = 1 + (1 - flat) * 1.2; // the stretch on the way back up
  const animated = reduce
    ? { opacity: a.interpolate({ inputRange: [0, 1], outputRange: [base, base * dimTo], extrapolate: 'clamp' }) }
    : {
        transform: [
          { scaleX: a.interpolate({ inputRange: [-1, 0, 1], outputRange: [2 - lift, 1, squash.x] }) },
          { scaleY: a.interpolate({ inputRange: [-1, 0, 1], outputRange: [lift, 1, flat] }) },
        ],
        opacity: a.interpolate({ inputRange: [0, 1], outputRange: [base, base * dimTo], extrapolate: 'clamp' }),
      };
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        origin.x = e.nativeEvent?.pageX ?? origin.x;
        origin.y = e.nativeEvent?.pageY ?? origin.y;
        origin.at = Date.now();
        down();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        up();
        onPressOut?.(e);
      }}
      style={[style as object, animated] as never}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * A button with a hard edge under its face, like a key. Pressed, the face drops
 * into the edge (it travels exactly as far as the edge is thick); released, it
 * springs back with a little follow through. This replaces the usual soft pill.
 */
export const KEY_EDGE = 4;

export function Keycap({
  face,
  edge,
  borderColor,
  radius = 12,
  minHeight = 52,
  depth = KEY_EDGE,
  style,
  faceStyle,
  children,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  face: string;
  edge: string;
  /** Draws an outline on the face (used by the outlined kind). */
  borderColor?: string;
  radius?: number;
  minHeight?: number;
  depth?: number;
  /** Layout of the whole key: margins, flex, alignSelf. */
  style?: StyleProp<ViewStyle>;
  /** Layout of what is inside the face. */
  faceStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const reduce = useReduceMotion();
  const a = useAnimatedValue(0);
  const down = () => Animated.timing(a, { toValue: 1, duration: reduce ? 0 : 55, easing: ease.out, useNativeDriver: NATIVE }).start();
  const up = () => (reduce ? a.setValue(0) : Animated.spring(a, { toValue: 0, ...SPRING.follow, useNativeDriver: NATIVE }).start());
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        origin.x = e.nativeEvent?.pageX ?? origin.x;
        origin.y = e.nativeEvent?.pageY ?? origin.y;
        origin.at = Date.now();
        down();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        up();
        onPressOut?.(e);
      }}
      style={[{ backgroundColor: edge, borderRadius: radius, paddingBottom: depth, opacity: disabled ? 0.5 : 1 }, style]}
    >
      <Animated.View
        style={[
          { backgroundColor: face, borderRadius: radius, minHeight, borderWidth: borderColor ? 1.5 : 0, borderColor },
          faceStyle,
          { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, depth] }) }] },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Staggering                                                          */
/* ------------------------------------------------------------------ */

const seenStagger = new Set<string>();

/**
 * Members of a group arrive one after another instead of all at once, so the eye
 * is led down the list. Runs once per `seenKey` for the life of the app, so
 * scrolling a row back into view (or switching tabs) stays quiet.
 */
export function Stagger({ index, count = 8, seenKey, children, style }: { index: number; count?: number; seenKey?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [play] = useState(() => !seenKey || !seenStagger.has(seenKey));
  const p = useAnimatedValue(play ? 0 : 1);
  useEffect(() => {
    if (seenKey) seenStagger.add(seenKey);
    if (!play) return;
    if (reduce) {
      p.setValue(1);
      return;
    }
    Animated.timing(p, { toValue: 1, duration: DURATION.base, delay: staggerDelay(index, count), easing: ease.out, useNativeDriver: NATIVE }).start();
  }, [play, reduce, index, count, seenKey, p]);
  return <Animated.View style={[style, { opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>{children}</Animated.View>;
}

/* ------------------------------------------------------------------ */
/* Secondary action: numbers roll to their new value                   */
/* ------------------------------------------------------------------ */

/**
 * The balance does not just jump when an entry is saved: it rolls to the new
 * figure while the card around it pulses, a second thing happening beside the
 * main one. Starts from where it is, so it can be interrupted by another change.
 */
export function useCountUp(value: number): number {
  const reduce = useReduceMotion();
  const a = useAnimatedValue(value);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const id = a.addListener(({ value: v }) => setShown(v));
    return () => a.removeListener(id);
  }, [a]);
  useEffect(() => {
    if (reduce) {
      a.setValue(value);
      return;
    }
    Animated.timing(a, { toValue: value, duration: DURATION.slow, easing: ease.inOut, useNativeDriver: false }).start();
  }, [value, reduce, a]);
  return shown;
}

/* ------------------------------------------------------------------ */
/* Von Restorff: the one that is different                             */
/* ------------------------------------------------------------------ */

/**
 * Marks the single most important row of a list. Everything else stays quiet, so
 * this one is the one remembered: a gold edge grows down its side and it takes
 * a faint gold tint. Use it on at most one item per list (see `pickStandout`).
 */
export function Standout({ active, children, radius = 16 }: { active: boolean; children: ReactNode; radius?: number }) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const p = useAnimatedValue(active ? 0 : 1);
  useEffect(() => {
    if (!active) return;
    if (reduce) {
      p.setValue(1);
      return;
    }
    Animated.timing(p, { toValue: 1, duration: DURATION.slow, delay: DURATION.fast, easing: ease.inOut, useNativeDriver: false }).start();
  }, [active, reduce, p]);
  if (!active) return <>{children}</>;
  return (
    <View style={{ borderRadius: radius, backgroundColor: c.accent + '1F', overflow: 'hidden' }}>
      <Animated.View
        style={{ position: 'absolute', left: 0, top: 0, width: 4, height: p.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), backgroundColor: c.accent }}
      />
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Peak–end rule: celebrate the high point, close kindly               */
/* ------------------------------------------------------------------ */

/** Call at a high point: a goal reached, every debt cleared, every rupee given a job. */
export function celebrate(kind: string, message?: string) {
  useStore.getState().celebrate(kind);
  if (message) useStore.getState().say(message);
  feedback.success();
}

const PARTICLES = 22;

/**
 * Pieces of confetti thrown from the middle of the screen on arcs: they rise
 * fast, hang, and fall (slow in, slow out). Mount once at the root.
 */
export function Celebration() {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const stamp = useStore((s) => s.celebration?.at ?? 0);
  const t = useAnimatedValue(0);
  const last = useRef(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!stamp || stamp === last.current || Date.now() - stamp > 1500 || reduce) return;
    last.current = stamp;
    t.stopAnimation();
    t.setValue(0);
    setRound(stamp);
    Animated.timing(t, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: NATIVE }).start();
  }, [stamp, reduce, t]);

  const pieces = useMemo(() => {
    if (!round) return [];
    // A seeded spread, so it looks scattered but is the same on every render.
    let seed = round % 2147483647;
    const rnd = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const palette = [c.accent, c.primary, c.good, c.accent];
    return Array.from({ length: PARTICLES }, (_, i) => {
      const angle = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
      const reach = 110 + rnd() * 170;
      const apex = { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
      const land = { x: apex.x * 1.25 + (rnd() - 0.5) * 40, y: height * 0.28 + rnd() * 80 };
      const up = arcSamples({ x: 0, y: 0 }, apex, -10, 4);
      const down = arcSamples(apex, land, 14, 4);
      const pts = [...up.map((p) => ({ t: p.t * 0.4, x: p.x, y: p.y })), ...down.slice(1).map((p) => ({ t: 0.4 + p.t * 0.6, x: p.x, y: p.y }))];
      return { key: i, color: palette[i % palette.length], size: 6 + Math.round(rnd() * 6), spin: (rnd() - 0.5) * 6, pts };
    });
  }, [round, c, height]);

  if (!round || reduce) return null;
  return (
    <View pointerEvents="none" style={{ ...StyleSheet.absoluteFill, zIndex: 50 }}>
      {pieces.map((p) => (
        <Animated.View
          key={p.key}
          style={{
            position: 'absolute',
            left: width / 2,
            top: height * 0.58,
            width: p.size,
            height: p.size * 0.6,
            borderRadius: 2,
            backgroundColor: p.color,
            opacity: t.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: t.interpolate({ inputRange: p.pts.map((q) => q.t), outputRange: p.pts.map((q) => q.x) }) },
              { translateY: t.interpolate({ inputRange: p.pts.map((q) => q.t), outputRange: p.pts.map((q) => q.y) }) },
              { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin * 180}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

/**
 * The last moment of an action, a short kind line that rises, stays long enough
 * to read, and leaves. Interruptible: a new line replaces the old one at once.
 */
export function Toast() {
  const { c, dark } = useTheme();
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const toast = useStore((s) => s.toast);
  const p = useAnimatedValue(0);
  const [text, setText] = useState('');
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!toast || toast.at === last.current || Date.now() - toast.at > 1500) return;
    last.current = toast.at;
    if (timer.current) clearTimeout(timer.current);
    setText(toast.text);
    if (reduce) p.setValue(1);
    else Animated.spring(p, { toValue: 1, ...SPRING.settle, useNativeDriver: NATIVE }).start();
    timer.current = setTimeout(() => Animated.timing(p, { toValue: 0, duration: DURATION.fast, easing: ease.in, useNativeDriver: NATIVE }).start(), 2800);
  }, [toast, reduce, p]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  if (!text) return null;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: insets.bottom + 96,
        alignItems: 'center',
        zIndex: 40,
        opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
        transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
      }}
    >
      <Pressable
        accessibilityRole="alert"
        onPress={() => Animated.timing(p, { toValue: 0, duration: DURATION.fast, easing: ease.in, useNativeDriver: NATIVE }).start()}
        style={{ backgroundColor: dark ? c.surface : c.text, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 420, ...elevation(3, dark) }}
      >
        <T v="body" color={dark ? c.text : c.bg}>
          {text}
        </T>
      </Pressable>
    </Animated.View>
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
