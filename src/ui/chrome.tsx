import { router, type Tabs } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ComponentProps, type ElementRef, type ReactNode } from 'react';
import {
  Animated,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DURATION, SPRING, durationFor, squashStretch, staggerDelay, swipeDecision } from '@/lib/motion';
import { useAnimatedValue } from './anim';
import * as feedback from './haptics';
import { MorphIcon, Press, ease, useSwipeNav, useReduceMotion } from './motion';
import { elevation, font, radius, space, useTheme } from './theme';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const NATIVE = Platform.OS !== 'web';

/* ------------------------------------------------------------------ */
/* Shared chrome state: scrolling shrinks the bars, the keyboard hides them. */
/* ------------------------------------------------------------------ */

interface ChromeState {
  /** Scrolling down: the tab pill and the + button shrink to their small form. */
  compact: boolean;
  keyboard: boolean;
  keyboardHeight: number;
}
let chrome: ChromeState = { compact: false, keyboard: false, keyboardHeight: 0 };
const chromeSubs = new Set<() => void>();
function setChrome(patch: Partial<ChromeState>) {
  const next = { ...chrome, ...patch };
  if (next.compact === chrome.compact && next.keyboard === chrome.keyboard && next.keyboardHeight === chrome.keyboardHeight) return;
  chrome = next;
  chromeSubs.forEach((f) => f());
}
export function useChrome(): ChromeState {
  return useSyncExternalStore(
    (cb) => {
      chromeSubs.add(cb);
      return () => chromeSubs.delete(cb);
    },
    () => chrome,
    () => chrome,
  );
}

let lastY = 0;
/** Feed scroll offsets in; the bars shrink on the way down and come back on the way up. */
export function reportScroll(y: number) {
  if (y < 24) {
    lastY = y;
    setChrome({ compact: false });
    return;
  }
  const dy = y - lastY;
  if (Math.abs(dy) < 8) return;
  lastY = y;
  setChrome({ compact: dy > 0 });
}

/** Track the keyboard once for the whole app. */
export function useKeyboardChrome() {
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) =>
      setChrome({ keyboard: true, keyboardHeight: e.endCoordinates?.height ?? 0 }),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setChrome({ keyboard: false, keyboardHeight: 0 }));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
}

/* ------------------------------------------------------------------ */
/* Geometry shared by the pill, the + button and screen padding.      */
/* ------------------------------------------------------------------ */

export const PILL_H = 62;
export const PILL_GAP = 10;
export const BAR_H = 52;
/** Space that content must leave at the bottom so the floating pill never covers it. */
export function useTabSpace(): number {
  const tabbed = useContext(TabbedContext);
  const insets = useSafeAreaInsets();
  return tabbed ? insets.bottom + PILL_GAP + PILL_H + 24 : 0;
}
/** Where the row above the pill (search + the + button) sits. */
export function useDockBottom(): number {
  const insets = useSafeAreaInsets();
  const { keyboard, keyboardHeight } = useChrome();
  if (keyboard) return (Platform.OS === 'ios' ? keyboardHeight : 0) + space.md;
  return insets.bottom + PILL_GAP + PILL_H + space.md;
}
export const TabbedContext = createContext(false);

/* ------------------------------------------------------------------ */
/* Floating pill tab bar                                              */
/* ------------------------------------------------------------------ */

const TAB_META: Record<string, { label: string; on: string; off: string }> = {
  index: { label: 'Home', on: 'view-dashboard', off: 'view-dashboard-outline' },
  activity: { label: 'Activity', on: 'text-box', off: 'text-box-outline' },
  split: { label: 'Split', on: 'account-group', off: 'account-group-outline' },
  plan: { label: 'Plan', on: 'bullseye-arrow', off: 'bullseye' },
  more: { label: 'Settings', on: 'cog', off: 'cog-outline' },
};

function TabCell({
  focused,
  meta,
  label,
  shrink,
  cellW,
  inactive,
  onPress,
}: {
  focused: boolean;
  meta: { on: string; off: string };
  label: string;
  shrink: Animated.Value;
  cellW: Animated.AnimatedInterpolation<number>;
  inactive: string;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const pop = useAnimatedValue(1);
  const was = useRef(focused);
  useEffect(() => {
    if (focused && !was.current && !reduce) {
      pop.setValue(0.6);
      Animated.spring(pop, { toValue: 1, ...SPRING.follow, useNativeDriver: NATIVE }).start();
    }
    was.current = focused;
  }, [focused, reduce, pop]);
  return (
    <Animated.View style={{ width: cellW, height: '100%' }}>
      <Press
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        onPress={onPress}
        scaleTo={0.92}
        dimTo={0.85}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }}
      >
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <MorphIcon name={focused ? meta.on : meta.off} size={23} color={focused ? c.accentText : inactive} />
        </Animated.View>
      </Press>
    </Animated.View>
  );
}

/**
 * The tab bar floats as a pill. The live tab sits in a gold capsule that slides
 * between tabs, the whole pill shrinks on scroll, and it steps aside for the keyboard.
 */
export function PillTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const { compact, keyboard } = useChrome();
  const reduce = useReduceMotion();
  const n = state.routes.length;
  const fullW = Math.min(screenW - 32, n * 60 + 12);
  const smallW = n * 46 + 12;
  const shrink = useAnimatedValue(0);
  const idx = useAnimatedValue(state.index);
  const away = useAnimatedValue(0);

  useEffect(() => {
    Animated.timing(shrink, { toValue: compact ? 1 : 0, duration: reduce ? 0 : DURATION.base, easing: ease.inOut, useNativeDriver: false }).start();
  }, [compact, reduce, shrink]);
  useEffect(() => {
    // Follow through: the capsule overshoots its tab a touch and settles back. Starting from where it is makes it interruptible.
    Animated.spring(idx, { toValue: state.index, ...SPRING.follow, useNativeDriver: false }).start();
  }, [state.index, idx]);
  useEffect(() => {
    Animated.timing(away, { toValue: keyboard ? 1 : 0, duration: reduce ? 0 : DURATION.fast, useNativeDriver: false }).start();
  }, [keyboard, reduce, away]);

  const width = shrink.interpolate({ inputRange: [0, 1], outputRange: [fullW, smallW] });
  const height = shrink.interpolate({ inputRange: [0, 1], outputRange: [PILL_H, 52] });
  const cellW = shrink.interpolate({ inputRange: [0, 1], outputRange: [(fullW - 12) / n, (smallW - 12) / n] });
  const capsuleH = shrink.interpolate({ inputRange: [0, 1], outputRange: [PILL_H - 12, 40] });
  const capsuleX = Animated.multiply(cellW, idx);
  // Squash and stretch: halfway between two tabs the capsule is at its longest and thinnest, back to normal on each tab.
  const stops = Array.from({ length: n * 2 - 1 }, (_, i) => i / 2);
  const mid = squashStretch(0.28);
  const stretchX = idx.interpolate({ inputRange: stops, outputRange: stops.map((v) => (v % 1 === 0 ? 1 : mid.x)), extrapolate: 'clamp' });
  const stretchY = idx.interpolate({ inputRange: stops, outputRange: stops.map((v) => (v % 1 === 0 ? 1 : mid.y)), extrapolate: 'clamp' });
  // Arcs: it lifts a little in transit rather than sliding along a ruler.
  const lift = idx.interpolate({ inputRange: stops, outputRange: stops.map((v) => (v % 1 === 0 ? 0 : -5)), extrapolate: 'clamp' });
  const bg = dark ? c.surfaceAlt : c.text;
  const inactive = dark ? c.textMuted : 'rgba(255,255,255,0.62)';

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + PILL_GAP, alignItems: 'center' }}>
      <Animated.View
        style={{
          width,
          height,
          borderRadius: radius.pill,
          backgroundColor: bg,
          padding: 6,
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, PILL_H + 40] }) }],
          ...elevation(4, dark),
        }}
        pointerEvents={keyboard ? 'none' : 'auto'}
      >
        <Animated.View
          style={{
            position: 'absolute',
            left: 6,
            top: 6,
            height: capsuleH,
            width: cellW,
            borderRadius: radius.pill,
            backgroundColor: c.accent,
            transform: [{ translateX: capsuleX }, { translateY: lift }, { scaleX: stretchX }, { scaleY: stretchY }],
          }}
        />
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {state.routes.map((route, i) => {
            const meta = TAB_META[route.name] ?? { label: route.name, on: 'circle', off: 'circle-outline' };
            const focused = state.index === i;
            return (
              <TabCell
                key={route.key}
                focused={focused}
                meta={meta}
                label={meta.label}
                shrink={shrink}
                cellW={cellW}
                inactive={inactive}
                onPress={() => {
                  const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!focused && !e.defaultPrevented) {
                    feedback.tap();
                    navigateToTab(route.key);
                  }
                }}
              />
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Collapsing large title                                             */
/* ------------------------------------------------------------------ */

/** One scroll value drives the large title, the small title and the bar. Also reports to the pill. */
export function useScrollHeader() {
  const y = useAnimatedValue(0);
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: false,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => reportScroll(e.nativeEvent.contentOffset.y),
      }),
    [y],
  );
  return { y, onScroll };
}

export function useHeaderInset(): number {
  return useSafeAreaInsets().top + BAR_H;
}

/** The big title scrolls with the content; as it slides under the bar, a small one fades in. */
export function LargeTitle({ y, title, subtitle }: { y: Animated.Value; title: string; subtitle?: string }) {
  const { c } = useTheme();
  return (
    <Animated.View
      style={{
        paddingTop: space.sm,
        paddingBottom: space.md,
        opacity: y.interpolate({ inputRange: [0, 46], outputRange: [1, 0], extrapolate: 'clamp' }),
        transform: [
          { translateY: y.interpolate({ inputRange: [-120, 0, 60], outputRange: [-18, 0, 14], extrapolate: 'clamp' }) },
          { scale: y.interpolate({ inputRange: [-120, 0], outputRange: [1.08, 1], extrapolate: 'clamp' }) },
        ],
        transformOrigin: 'left center',
      }}
    >
      <Text accessibilityRole="header" style={{ color: c.text, fontFamily: font.displayHeavy, fontSize: 38, lineHeight: 42, letterSpacing: -1.4 }}>
        {title}
      </Text>
      {subtitle ? <Text style={{ color: c.textMuted, fontSize: 15, marginTop: 2 }}>{subtitle}</Text> : null}
    </Animated.View>
  );
}

export function HeaderBar({ y, title, left, right }: { y: Animated.Value; title: string; left?: ReactNode; right?: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const solid = y.interpolate({ inputRange: [10, 56], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + BAR_H }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: solid, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]} />
      <View pointerEvents="box-none" style={{ flex: 1, paddingTop: insets.top, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm }}>
        <View style={{ width: 52, alignItems: 'flex-start' }}>{left}</View>
        <Animated.Text
          numberOfLines={1}
          style={{
            flex: 1,
            textAlign: 'center',
            color: c.text,
            fontFamily: font.display,
            fontSize: 17,
            opacity: y.interpolate({ inputRange: [34, 62], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ translateY: y.interpolate({ inputRange: [34, 62], outputRange: [8, 0], extrapolate: 'clamp' }) }],
          }}
        >
          {title}
        </Animated.Text>
        <View style={{ minWidth: 52, alignItems: 'flex-end' }}>{right}</View>
      </View>
    </View>
  );
}

export function MenuButton() {
  const { c } = useTheme();
  const open = useDrawerOpen();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={open ? 'Close menu' : 'Open menu'}
      onPress={toggleDrawer}
      hitSlop={4}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <MorphIcon name={open ? 'close' : 'menu'} size={24} color={c.text} />
    </Press>
  );
}

export function BackButton() {
  const { c } = useTheme();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => router.back()}
      hitSlop={4}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <MorphIcon name="arrow-left" size={24} color={c.text} />
    </Press>
  );
}

/* ------------------------------------------------------------------ */
/* Swipe between tabs, swipe back from anywhere                       */
/* ------------------------------------------------------------------ */

const TAB_ORDER = ['/', '/activity', '/split', '/plan', '/more'] as const;

/** Wrap a tab screen: swipe sideways to move to the next or previous tab. Past Home, it opens the drawer. */
export function TabPage({ index, children }: { index: number; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const swipe = useSwipeNav({
    canPrev: true,
    canNext: index < TAB_ORDER.length - 1,
    onPrev: () => (index === 0 ? openDrawer() : router.navigate(TAB_ORDER[index - 1])),
    onNext: () => router.navigate(TAB_ORDER[index + 1]),
    width,
  });
  return (
    <Animated.View style={[{ flex: 1 }, swipe.style]} {...swipe.panHandlers}>
      {children}
    </Animated.View>
  );
}

/**
 * Drag a pushed screen to the right from anywhere to go back. The screen follows the
 * finger and the one beneath shows through. (iOS does this natively; see the Stack options.)
 */
export function useSwipeBack(enabled: boolean) {
  const { width } = useWindowDimensions();
  const x = useAnimatedValue(0);
  const on = useRef(enabled);
  useEffect(() => {
    on.current = enabled;
  });
  const pan = useMemo(() => {
    const reset = () => Animated.spring(x, { toValue: 0, ...SPRING.settle, useNativeDriver: NATIVE }).start();
    // The handlers read the ref only inside touch events, never while rendering.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => on.current && g.dx > 18 && g.dx > Math.abs(g.dy) * 2.2,
      // Interruptible: grabbing the screen while it is still sliding back takes over from where it is.
      onPanResponderGrant: () => x.stopAnimation(),
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (swipeDecision(g.dx, g.vx, { canPrev: true, canNext: false }) === 'prev' || g.dx > width * 0.33) {
          feedback.tap();
          // Timing: the less is left to travel, the faster it finishes.
          Animated.timing(x, {
            toValue: width,
            duration: durationFor(width - g.dx, { min: DURATION.instant + 60, max: DURATION.base }),
            easing: ease.out,
            useNativeDriver: NATIVE,
          }).start(() => {
            if (router.canGoBack()) router.back();
            else reset();
          });
        } else reset();
      },
      onPanResponderTerminate: reset,
    });
  }, [x, width]);
  return { panHandlers: enabled ? pan.panHandlers : {}, style: { transform: [{ translateX: x }] } };
}

/* ------------------------------------------------------------------ */
/* Push-over drawer: the screen slides aside and shrinks, the menu is beneath it. */
/* ------------------------------------------------------------------ */

const drawerProgress = new Animated.Value(0);
let drawerValue = 0;
drawerProgress.addListener(({ value }) => {
  drawerValue = value;
});
let drawerIsOpen = false;
const drawerSubs = new Set<() => void>();
function animateDrawer(open: boolean) {
  drawerIsOpen = open;
  drawerSubs.forEach((f) => f());
  const to = open ? 1 : 0;
  // Interruptible: both start from wherever the drawer is now (mid-drag, mid-flight) and never jump.
  if (open) {
    // Follow through: it swings a little past its resting place and settles.
    Animated.spring(drawerProgress, { toValue: 1, ...SPRING.heavy, useNativeDriver: false }).start();
  } else {
    // Timing: a drawer that is nearly closed needs less time than one fully open. Slow in, slow out.
    Animated.timing(drawerProgress, {
      toValue: to,
      duration: durationFor(Math.abs(drawerValue - to) * 320, { min: DURATION.fast, max: DURATION.slow }),
      easing: ease.inOut,
      useNativeDriver: false,
    }).start();
  }
}
export const openDrawer = () => {
  feedback.soft();
  animateDrawer(true);
};
export const closeDrawer = () => animateDrawer(false);
export const toggleDrawer = () => (drawerIsOpen ? closeDrawer() : openDrawer());
export function useDrawerOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      drawerSubs.add(cb);
      return () => drawerSubs.delete(cb);
    },
    () => drawerIsOpen,
    () => drawerIsOpen,
  );
}

export interface DrawerItem {
  icon: string;
  label: string;
  href: string;
  /** A small heading shown above this item; set it on the first item of each group (Hick's law: groups, not one long list). */
  section?: string;
}

export function PushDrawer({ children, items, footer }: { children: ReactNode; items: DrawerItem[]; footer?: ReactNode }) {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const open = useDrawerOpen();
  const panelW = Math.min(width * 0.76, 320);
  const openRef = useRef(open);
  const startX = useRef(9999);
  useEffect(() => {
    openRef.current = open;
  });

  const pan = useMemo(() => {
    // The handlers read the ref only inside touch events, never while rendering.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      // Remember where the touch began (g.x0 is unreliable for mouse input on the web).
      onStartShouldSetPanResponderCapture: (e) => {
        startX.current = e.nativeEvent.pageX;
        return false;
      },
      // Open: drag from the left edge. Close: drag left anywhere.
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const horizontal = Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 2;
        return openRef.current ? horizontal && g.dx < 0 : horizontal && g.dx > 0 && startX.current < 26;
      },
      onPanResponderGrant: () => drawerProgress.stopAnimation(),
      onPanResponderMove: (_, g) => {
        const base = openRef.current ? 1 : 0;
        drawerProgress.setValue(Math.min(1, Math.max(0, base + g.dx / panelW)));
      },
      onPanResponderRelease: (_, g) => {
        const base = openRef.current ? 1 : 0;
        const p = base + g.dx / panelW;
        animateDrawer(g.vx > 0.35 ? true : g.vx < -0.35 ? false : p > 0.5);
      },
      onPanResponderTerminate: () => animateDrawer(openRef.current),
    });
  }, [panelW]);

  const translateX = drawerProgress.interpolate({ inputRange: [0, 1], outputRange: [0, panelW] });
  const scale = drawerProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] });
  const corner = drawerProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 30] });
  const panelBg = dark ? c.surface : c.primary;
  const ink = dark ? c.text : '#FFFFFF';
  const soft = dark ? c.textMuted : 'rgba(255,255,255,0.7)';

  return (
    <View style={{ flex: 1, backgroundColor: panelBg }}>
      <View
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: panelW, paddingTop: insets.top + space.lg }}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        <Text style={{ color: soft, fontFamily: font.displayMedium, fontSize: 14, paddingHorizontal: space.xl }}>Compounding</Text>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.xl }} showsVerticalScrollIndicator={false}>
          {items.map((it, i) => {
            // Staggering: items slide out from the edge one after another as the drawer opens.
            const from = 0.25 + (staggerDelay(i, items.length, 30) / 150) * 0.4;
            const stage = drawerProgress.interpolate({ inputRange: [from, Math.min(1, from + 0.35)], outputRange: [0, 1], extrapolate: 'clamp' });
            return (
              <Animated.View key={it.href} style={{ opacity: stage, transform: [{ translateX: stage.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }] }}>
                {it.section ? (
                  <Text
                    style={{ color: soft, fontFamily: font.displayMedium, fontSize: 13, paddingHorizontal: space.md, paddingTop: i === 0 ? 0 : space.lg, paddingBottom: space.xs }}
                  >
                    {it.section}
                  </Text>
                ) : null}
                <Press
                  accessibilityRole="button"
                  onPress={() => {
                    closeDrawer();
                    setTimeout(() => router.push(it.href as never), 140);
                  }}
                  scaleTo={0.97}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, borderRadius: radius.lg }}
                >
                  <MorphIcon name={it.icon} size={22} color={soft} />
                  <Text style={{ color: ink, fontFamily: font.display, fontSize: 21, letterSpacing: -0.4 }}>{it.label}</Text>
                </Press>
              </Animated.View>
            );
          })}
          {footer}
        </ScrollView>
      </View>

      {/* Solid drawing: the screen is a real sheet lying above the menu, so it casts a shadow onto it. */}
      <Animated.View {...pan.panHandlers} style={{ flex: 1, backgroundColor: c.bg, borderRadius: corner, transform: [{ translateX }, { scale }], ...elevation(4, dark) }}>
        <Animated.View style={{ flex: 1, overflow: 'hidden', borderRadius: corner }}>
          {children}
          {open ? <Pressable accessibilityLabel="Close menu" onPress={closeDrawer} style={StyleSheet.absoluteFill} /> : null}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Search at the bottom, where the thumb is                           */
/* ------------------------------------------------------------------ */

export function BottomSearch({ value, onChangeText, placeholder, rightInset = 0 }: { value: string; onChangeText: (t: string) => void; placeholder: string; rightInset?: number }) {
  const { c, dark } = useTheme();
  const bottom = useDockBottom();
  const ref = useRef<ElementRef<typeof TextInput>>(null);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, right: space.lg + rightInset, bottom }}>
      <Pressable
        onPress={() => ref.current?.focus()}
        accessibilityRole="search"
        style={{
          height: 52,
          borderRadius: radius.pill,
          backgroundColor: c.surface,
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: space.lg,
          paddingRight: space.sm,
          gap: space.sm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.border,
          ...elevation(3, dark),
        }}
      >
        <MorphIcon name={value ? 'magnify-close' : 'magnify'} size={22} color={c.textMuted} />
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.textFaint}
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 0, height: 48 }}
        />
        {value ? (
          <Press accessibilityLabel="Clear search" onPress={() => onChangeText('')} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <MorphIcon name="close-circle" size={20} color={c.textFaint} />
          </Press>
        ) : null}
      </Pressable>
    </View>
  );
}
