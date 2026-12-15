import { router, type Tabs } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ComponentProps, type ElementRef, type ReactNode } from 'react';
import {
  Animated,
  Easing,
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
import { DURATION, swipeDecision } from '@/lib/motion';
import { useAnimatedValue } from './anim';
import * as feedback from './haptics';
import { MorphIcon, Press, useSwipeNav, useReduceMotion } from './motion';
import { font, radius, space, useTheme } from './theme';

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
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 200, useNativeDriver: NATIVE }).start();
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
 * The tab bar floats as a pill. The live tab sits in a saffron capsule that slides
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
    Animated.timing(shrink, { toValue: compact ? 1 : 0, duration: reduce ? 0 : DURATION.base, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [compact, reduce, shrink]);
  useEffect(() => {
    Animated.spring(idx, { toValue: state.index, friction: 8, tension: 150, useNativeDriver: false }).start();
  }, [state.index, idx]);
  useEffect(() => {
    Animated.timing(away, { toValue: keyboard ? 1 : 0, duration: reduce ? 0 : DURATION.fast, useNativeDriver: false }).start();
  }, [keyboard, reduce, away]);

  const width = shrink.interpolate({ inputRange: [0, 1], outputRange: [fullW, smallW] });
  const height = shrink.interpolate({ inputRange: [0, 1], outputRange: [PILL_H, 52] });
  const cellW = shrink.interpolate({ inputRange: [0, 1], outputRange: [(fullW - 12) / n, (smallW - 12) / n] });
  const capsuleH = shrink.interpolate({ inputRange: [0, 1], outputRange: [PILL_H - 12, 40] });
  const capsuleX = Animated.multiply(cellW, idx);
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
          shadowColor: '#0F1430',
          shadowOpacity: dark ? 0.5 : 0.28,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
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
            transform: [{ translateX: capsuleX }],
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
    const reset = () => Animated.spring(x, { toValue: 0, friction: 8, tension: 140, useNativeDriver: NATIVE }).start();
    // The handlers read the ref only inside touch events, never while rendering.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => on.current && g.dx > 18 && g.dx > Math.abs(g.dy) * 2.2,
      onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (swipeDecision(g.dx, g.vx, { canPrev: true, canNext: false }) === 'prev' || g.dx > width * 0.33) {
          feedback.tap();
          Animated.timing(x, { toValue: width, duration: 170, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start(() => {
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
let drawerIsOpen = false;
const drawerSubs = new Set<() => void>();
function animateDrawer(open: boolean) {
  drawerIsOpen = open;
  drawerSubs.forEach((f) => f());
  Animated.timing(drawerProgress, { toValue: open ? 1 : 0, duration: DURATION.slow, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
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
          {items.map((it) => (
            <Press
              key={it.href}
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
          ))}
          {footer}
        </ScrollView>
      </View>

      <Animated.View {...pan.panHandlers} style={{ flex: 1, backgroundColor: c.bg, overflow: 'hidden', borderRadius: corner, transform: [{ translateX }, { scale }] }}>
        {children}
        {open ? <Pressable accessibilityLabel="Close menu" onPress={closeDrawer} style={StyleSheet.absoluteFill} /> : null}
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
          shadowColor: '#0F1430',
          shadowOpacity: dark ? 0.4 : 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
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
