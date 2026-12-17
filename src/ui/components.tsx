import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAnimatedValue } from './anim';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DIM_OPACITY, DURATION, MIN_TARGET, SPRING, rubberBand, shouldDismiss } from '@/lib/motion';
import { formatMoney } from '@/lib/money';
import { FieldIdProvider, FocusStage, MorphIcon, Press, Pulse, Collapse, ease, recentOrigin, useDimmed, useFocusStage, useReduceMotion, useStableId } from './motion';
import { BackButton, HeaderBar, LargeTitle, MenuButton, TabbedContext, useHeaderInset, useScrollHeader, useSwipeBack, useTabSpace } from './chrome';
import { elevation, font, radius, space, useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const NATIVE = Platform.OS !== 'web';

export function Icon({ name, size = 20, color, style }: { name: string; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color ?? c.text} style={style} />;
}

/* ---------------- Text ---------------- */

type Variant = 'h1' | 'h2' | 'h3' | 'body' | 'small' | 'label' | 'money';

export function T({
  children,
  v = 'body',
  color,
  muted,
  faint,
  center,
  bold,
  style,
  numberOfLines,
  adjustsFontSizeToFit,
}: {
  children?: ReactNode;
  v?: Variant;
  color?: string;
  muted?: boolean;
  faint?: boolean;
  center?: boolean;
  bold?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Shrink the text to fit its line instead of being cut off; use it for big amounts. */
  adjustsFontSizeToFit?: boolean;
}) {
  const { c } = useTheme();
  const base: TextStyle = {
    h1: { fontSize: 34, fontFamily: font.displayHeavy, letterSpacing: -1.2, lineHeight: 38 },
    h2: { fontSize: 22, fontFamily: font.display, letterSpacing: -0.5 },
    h3: { fontSize: 16, fontWeight: '600' },
    body: { fontSize: 15 },
    small: { fontSize: 13 },
    label: { fontSize: 14, fontFamily: font.displayMedium, letterSpacing: -0.1 },
    money: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  }[v] as TextStyle;
  return (
    <Text
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      minimumFontScale={adjustsFontSizeToFit ? 0.6 : undefined}
      style={[
        base,
        { color: color ?? (faint ? c.textFaint : muted ? c.textMuted : c.text) },
        center && { textAlign: 'center' },
        bold && !base.fontFamily && { fontWeight: '700' },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Money({
  amount,
  currency,
  kind,
  v = 'money',
  compact,
  style,
  sign,
}: {
  amount: number;
  currency: string;
  kind?: 'income' | 'expense' | 'transfer' | 'auto';
  v?: Variant;
  compact?: boolean;
  style?: StyleProp<TextStyle>;
  sign?: boolean;
}) {
  const { c } = useTheme();
  let color: string | undefined;
  let display = amount;
  let prefix = '';
  if (kind === 'income') {
    color = c.income;
    prefix = '+';
  } else if (kind === 'expense') {
    display = Math.abs(amount);
    prefix = '−';
  } else if (kind === 'auto') {
    color = amount < 0 ? c.expense : amount > 0 ? c.income : undefined;
  }
  return (
    <T v={v} color={color} style={style}>
      {prefix}
      {formatMoney(display, currency, { compact, sign })}
    </T>
  );
}

/* ---------------- Layout ---------------- */

export function Screen({
  children,
  scroll = true,
  padded = true,
  footer,
  contentStyle,
  title,
  subtitle,
  right,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** A large title that collapses into the bar as you scroll. Without one the screen has no header of its own. */
  title?: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const tabbed = useContext(TabbedContext);
  const tabSpace = useTabSpace();
  const header = useScrollHeader();
  const headerInset = useHeaderInset();
  const pad = padded ? space.lg : 0;
  // Pushed screens can be dragged away to the right from anywhere (iOS does it natively).
  const swipeBack = useSwipeBack(!!title && !tabbed && Platform.OS !== 'ios');
  const titled = !!title;
  const bottomPad = pad + (footer ? 96 : 32) + tabSpace;
  const body = (
    <FocusStage>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {scroll ? (
          <Animated.ScrollView
            keyboardShouldPersistTaps="handled"
            // Rubber band past the edge, the same on both platforms.
            bounces
            alwaysBounceVertical
            overScrollMode="always"
            onScroll={titled ? header.onScroll : undefined}
            scrollEventThrottle={16}
            contentContainerStyle={[{ padding: pad, paddingTop: pad + (titled ? headerInset : 0), paddingBottom: bottomPad, gap: space.md }, contentStyle]}
          >
            {titled ? <LargeTitle y={header.y} title={title} subtitle={subtitle} /> : null}
            {children}
          </Animated.ScrollView>
        ) : (
          <View style={[{ flex: 1, padding: pad, paddingTop: pad + (titled ? headerInset : 0) }, contentStyle]}>
            {titled ? <LargeTitle y={header.y} title={title} subtitle={subtitle} /> : null}
            {children}
          </View>
        )}
        {titled ? <HeaderBar y={header.y} title={title} left={tabbed ? <MenuButton /> : <BackButton />} right={right} /> : null}
        {footer ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: space.lg,
              paddingBottom: Math.max(insets.bottom, space.lg),
              backgroundColor: c.bg,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: c.border,
            }}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </FocusStage>
  );
  if (!titled || tabbed || Platform.OS === 'ios') return body;
  return (
    <Animated.View style={[{ flex: 1, backgroundColor: c.bg }, swipeBack.style]} {...swipeBack.panHandlers}>
      {body}
    </Animated.View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { c } = useTheme();
  const s: StyleProp<ViewStyle> = [{ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm }, style];
  if (onPress) {
    return (
      <Press onPress={onPress} style={s} scaleTo={0.985} dimTo={0.92}>
        {children}
      </Press>
    );
  }
  return <View style={s}>{children}</View>;
}

export function Row({ children, gap = space.sm, style, between, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; between?: boolean; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, between && { justifyContent: 'space-between' }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <Row between style={{ marginTop: space.sm, minHeight: 32 }}>
      <T v="label" muted>
        {title}
      </T>
      {action ? (
        // A generous target: the label is small, the area you can hit is not (Fitts).
        <Press onPress={onAction} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }} style={{ minHeight: MIN_TARGET - 8, justifyContent: 'center', paddingLeft: space.md }}>
          <T v="small" color={c.primary} bold>
            {action}
          </T>
        </Press>
      ) : null}
    </Row>
  );
}

/* ---------------- Controls ---------------- */

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: c.surfaceAlt, ghost: 'transparent', danger: c.danger }[kind];
  const fg = { primary: c.primaryText, secondary: c.text, ghost: c.primary, danger: '#fff' }[kind];
  return (
    <Press
      accessibilityRole="button"
      onPress={disabled || loading ? undefined : onPress}
      disabled={disabled}
      style={[
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          // Fitts: every button is at least 44 points tall, the main ones 52.
          minHeight: small ? MIN_TARGET : 52,
          paddingHorizontal: small ? 14 : 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <MorphIcon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <T v={small ? 'small' : 'h3'} color={fg}>
        {title}
      </T>
    </Press>
  );
}

export function IconButton({ icon, onPress, color, size = 22, label }: { icon: string; onPress?: () => void; color?: string; size?: number; label?: string }) {
  const { c } = useTheme();
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={4}
      style={{ width: MIN_TARGET, height: MIN_TARGET, alignItems: 'center', justifyContent: 'center' }}
    >
      <MorphIcon name={icon} size={size} color={color ?? c.text} />
    </Press>
  );
}

export function Field({ label, children, hint, error }: { label?: string; children: ReactNode; hint?: string; error?: string | null }) {
  const { c } = useTheme();
  const id = useStableId();
  const opacity = useDimmed(id);
  return (
    <FieldIdProvider value={id}>
      <Animated.View style={{ gap: 6, opacity }}>
        {label ? (
          <T v="small" muted bold>
            {label}
          </T>
        ) : null}
        {children}
        {error ? (
          <T v="small" color={c.danger}>
            {error}
          </T>
        ) : hint ? (
          <T v="small" faint>
            {hint}
          </T>
        ) : null}
      </Animated.View>
    </FieldIdProvider>
  );
}

export function Input(props: TextInputProps & { big?: boolean; prefix?: string; suffix?: ReactNode }) {
  const { c } = useTheme();
  const { big, prefix, suffix, style, onFocus, onBlur, ...rest } = props;
  const [focused, setFocused] = useState(false);
  const stage = useFocusStage(useStableId());
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: c.surface,
        borderRadius: radius.md,
        // The field being edited gets the accent ring: the focus is staged, not just implied.
        borderWidth: focused ? 2 : 1,
        borderColor: focused ? c.primary : c.border,
        paddingHorizontal: space.md - (focused ? 1 : 0),
        gap: 6,
        minHeight: MIN_TARGET + 4,
      }}
    >
      {prefix ? (
        <T v={big ? 'h2' : 'body'} muted>
          {prefix}
        </T>
      ) : null}
      <TextInput
        placeholderTextColor={c.textFaint}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          stage.onFocus();
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          stage.onBlur();
          onBlur?.(e);
        }}
        style={[{ flex: 1, minWidth: 0, color: c.text, fontSize: big ? 28 : 16, fontWeight: big ? '700' : '400', paddingVertical: big ? 10 : 12 }, style]}
      />
      {suffix}
    </View>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  style,
}: {
  value: T;
  options: { value: T; label: string; color?: string }[];
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <View style={[{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: radius.md, padding: 3 }, style]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Press
            key={o.value}
            onPress={() => onChange(o.value)}
            scaleTo={0.96}
            style={{
              flex: 1,
              minHeight: MIN_TARGET - 4,
              borderRadius: radius.sm + 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? c.surface : 'transparent',
            }}
          >
            <T v="small" bold={active} color={active ? (o.color ?? c.text) : c.textMuted}>
              {o.label}
            </T>
          </Press>
        );
      })}
    </View>
  );
}

export function Chip({ label, active, onPress, icon, color }: { label: string; active?: boolean; onPress?: () => void; icon?: string; color?: string }) {
  const { c } = useTheme();
  const tint = color ?? c.primary;
  return (
    <Press
      onPress={onPress}
      hitSlop={{ top: 2, bottom: 2 }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        minHeight: 40,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: active ? tint : c.border,
        backgroundColor: active ? tint + '22' : c.surface,
      }}
    >
      {icon ? <MorphIcon name={icon} size={15} color={active ? tint : c.textMuted} /> : null}
      <T v="small" color={active ? tint : c.text} bold={active}>
        {label}
      </T>
    </Press>
  );
}

export function Toggle({ value, onChange, label, hint }: { value: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const x = useAnimatedValue(value ? 1 : 0);
  useEffect(() => {
    if (reduce) x.setValue(value ? 1 : 0);
    // Follow through: the knob overshoots its end stop a little and settles. Interruptible: flip it twice quickly and it reverses from where it is.
    else Animated.spring(x, { toValue: value ? 1 : 0, ...SPRING.follow, useNativeDriver: false }).start();
  }, [value, reduce, x]);
  return (
    <Press
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      scaleTo={0.985}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TARGET + 4, paddingVertical: 4 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T>{label}</T>
        {hint ? (
          <T v="small" faint>
            {hint}
          </T>
        ) : null}
      </View>
      <Animated.View
        style={{
          width: 52,
          height: 32,
          borderRadius: 16,
          backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: [c.track, c.primary], extrapolate: 'clamp' }),
          padding: 3,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }}
        />
      </Animated.View>
    </Press>
  );
}

export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  right,
  onPress,
  onLongPress,
  chevron,
}: {
  icon?: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.985}
      dimTo={0.8}
      disabled={!onPress && !onLongPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: 8 }}
    >
      {icon ? <IconBubble icon={icon} color={iconColor ?? c.primary} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T numberOfLines={1}>{title}</T>
        {subtitle ? (
          <T v="small" muted numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-right" color={c.textFaint} /> : null}
    </Press>
  );
}

export function IconBubble({ icon, color, size = 38 }: { icon: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: color + '24', alignItems: 'center', justifyContent: 'center' }}>
      <MorphIcon name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

/**
 * A bar that fills by sliding in from behind a mask (the rounded track), so the
 * eye sees it being drawn. It animates from the old value to the new one.
 */
export function ProgressBar({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const pct = Math.max(0, Math.min(1, value));
  const fill = color ?? (value >= 1 ? c.danger : value >= 0.8 ? c.warn : c.primary);
  const [w, setW] = useState(0);
  const p = useAnimatedValue(0);
  useEffect(() => {
    if (reduce) p.setValue(pct);
    else Animated.timing(p, { toValue: pct, duration: DURATION.slow, easing: ease.inOut, useNativeDriver: NATIVE }).start();
  }, [pct, reduce, p]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, borderRadius: height / 2, backgroundColor: c.track, overflow: 'hidden' }}>
      <Animated.View
        style={{
          width: w,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: fill,
          transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] }) }],
        }}
      />
    </View>
  );
}

export function Empty({ icon, title, body, action, onAction }: { icon: string; title: string; body?: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: space.xl, gap: space.sm }}>
      <IconBubble icon={icon} color={c.primary} size={56} />
      <T v="h3" center>
        {title}
      </T>
      {body ? (
        <T v="small" muted center>
          {body}
        </T>
      ) : null}
      {action ? <Button title={action} onPress={onAction} small style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

export function Fab({ icon = 'plus', onPress, label }: { icon?: string; onPress: () => void; label?: string }) {
  const { c, dark } = useTheme();
  return (
    <Press
      accessibilityLabel={label ?? 'Add'}
      onPress={onPress}
      scaleTo={0.94}
      style={{
        position: 'absolute',
        right: space.lg,
        bottom: space.lg,
        height: 60,
        minWidth: 60,
        paddingHorizontal: label ? 22 : 0,
        borderRadius: 30,
        backgroundColor: c.accent,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
        ...elevation(3, dark),
      }}
    >
      <MorphIcon name={icon} size={26} color={c.accentText} />
      {label ? (
        <T v="h3" color={c.accentText}>
          {label}
        </T>
      ) : null}
    </Press>
  );
}

/* ---------------- Expand an element in place ---------------- */

interface ExpandGroupState {
  expanded: string | null;
  toggle: (id: string) => void;
}
const ExpandCtx = createContext<ExpandGroupState | null>(null);

/**
 * A list where one row is open at a time. The open row grows in place and the
 * others step back (stage the focus), so the eye never has to find it again.
 */
export function ExpandGroup({ children, onExpandedChange }: { children: ReactNode; onExpandedChange?: (anyOpen: boolean) => void }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    onExpandedChange?.(expanded != null);
  }, [expanded, onExpandedChange]);
  const value = useMemo(() => ({ expanded, toggle: (id: string) => setExpanded((cur) => (cur === id ? null : id)) }), [expanded]);
  return <ExpandCtx.Provider value={value}>{children}</ExpandCtx.Provider>;
}

/**
 * A row that expands into its own details instead of opening a new screen.
 * `header` is what is always visible; `children` is revealed by a mask.
 */
export function ExpandRow({
  id,
  header,
  children,
  pulseId,
  radiusSize = radius.md,
}: {
  id: string;
  header: ReactNode;
  children: ReactNode;
  pulseId?: string;
  radiusSize?: number;
}) {
  const { c } = useTheme();
  const group = useContext(ExpandCtx);
  const [own, setOwn] = useState(false);
  const open = group ? group.expanded === id : own;
  const someoneElseOpen = group != null && group.expanded != null && group.expanded !== id;
  const dim = useAnimatedValue(1);
  useEffect(() => {
    Animated.timing(dim, { toValue: someoneElseOpen ? DIM_OPACITY : 1, duration: DURATION.fast, useNativeDriver: NATIVE }).start();
  }, [someoneElseOpen, dim]);

  const body = (
    <Animated.View
      style={{
        opacity: dim,
        borderRadius: radiusSize,
        // The open row lifts onto a surface of its own: it is the same row, just larger.
        backgroundColor: open ? c.surfaceAlt : 'transparent',
        paddingHorizontal: open ? space.sm : 0,
        marginHorizontal: open ? -space.sm : 0,
      }}
    >
      <Press
        onPress={() => (group ? group.toggle(id) : setOwn(!own))}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        scaleTo={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}
      >
        <View style={{ flex: 1 }}>{header}</View>
        <MorphIcon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={c.textFaint} />
      </Press>
      <Collapse open={open}>
        <View style={{ paddingBottom: space.md, gap: space.sm }}>{children}</View>
      </Collapse>
    </Animated.View>
  );
  return pulseId ? (
    <Pulse id={pulseId} radius={radiusSize}>
      {body}
    </Pulse>
  ) : (
    body
  );
}

/** "More options" that reveals the rarely used fields (Hick's law: fewer choices up front). */
export function MoreOptions({ children, label = 'More options', defaultOpen = false }: { children: ReactNode; label?: string; defaultOpen?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={{ gap: space.sm }}>
      <Press
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TARGET, alignSelf: 'flex-start' }}
      >
        <MorphIcon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.primary} />
        <T v="small" color={c.primary} bold>
          {open ? 'Fewer options' : label}
        </T>
      </Press>
      <Collapse open={open}>
        <View style={{ gap: space.md, paddingBottom: space.sm }}>{children}</View>
      </Collapse>
    </View>
  );
}

/* ---------------- Bottom sheet ---------------- */

export interface SheetOption<V> {
  value: V;
  label: string;
  subtitle?: string;
  icon?: string;
  color?: string;
}

/**
 * Slides up over a dimmed screen. Drag the handle down to close it; drag it up
 * and it resists like a rubber band.
 */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { c, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { height: winH } = useWindowDimensions();
  const y = useAnimatedValue(winH);
  const dim = useAnimatedValue(0);
  // Origin awareness: the sheet grows out of the spot that was tapped, widening from that point as it rises.
  const grow = useAnimatedValue(0);
  const [originX, setOriginX] = useState<number | null>(null);
  const sheetH = useRef(winH * 0.5);
  const closeRef = useRef(onClose);
  const [shown, setShown] = useState(visible);
  if (visible && !shown) {
    setShown(true);
    setOriginX(recentOrigin()?.x ?? null);
  }

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const ms = reduce ? 0 : DURATION.base;
    if (visible) {
      Animated.parallel([
        Animated.timing(y, { toValue: 0, duration: ms, easing: ease.out, useNativeDriver: NATIVE }),
        Animated.timing(grow, { toValue: 1, duration: ms, easing: ease.out, useNativeDriver: NATIVE }),
        Animated.timing(dim, { toValue: 1, duration: DURATION.fast, easing: ease.out, useNativeDriver: NATIVE }),
      ]).start();
    } else if (shown) {
      Animated.parallel([
        Animated.timing(y, { toValue: winH, duration: reduce ? 0 : DURATION.fast, easing: ease.in, useNativeDriver: NATIVE }),
        Animated.timing(grow, { toValue: 0, duration: reduce ? 0 : DURATION.fast, easing: ease.in, useNativeDriver: NATIVE }),
        Animated.timing(dim, { toValue: 0, duration: DURATION.fast, easing: ease.in, useNativeDriver: NATIVE }),
      ]).start(({ finished }) => finished && setShown(false));
    }
  }, [visible, shown, reduce, winH, y, dim, grow]);

  const pan = useMemo(() => {
    const settle = () =>
      Animated.parallel([
        Animated.spring(y, { toValue: 0, ...SPRING.settle, useNativeDriver: NATIVE }),
        Animated.timing(dim, { toValue: 1, duration: DURATION.fast, useNativeDriver: NATIVE }),
      ]).start();
    // The handlers read refs only inside touch events, never while rendering.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      // Interruptible: grab the sheet while it is still rising or settling and it follows the finger from where it is.
      onPanResponderGrant: () => y.stopAnimation(),
      onPanResponderMove: (_, g) => {
        // Down follows the finger; up is past the edge, so it resists.
        y.setValue(g.dy >= 0 ? g.dy : -rubberBand(-g.dy, 120));
        dim.setValue(1 - Math.min(1, Math.max(0, g.dy) / Math.max(1, sheetH.current)) * 0.7);
      },
      onPanResponderRelease: (_, g) => {
        if (shouldDismiss(g.dy, g.vy, sheetH.current)) closeRef.current();
        else settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [y, dim]);

  if (!shown) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={{ ...StyleSheet.absoluteFill, backgroundColor: c.overlay, opacity: dim }}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          onLayout={(e) => {
            sheetH.current = e.nativeEvent.layout.height;
          }}
          style={{
            backgroundColor: c.bg,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            maxHeight: '85%',
            paddingBottom: Math.max(insets.bottom, space.md),
            ...(originX !== null ? { transformOrigin: `${Math.round(originX)}px 100%` } : null),
            ...elevation(4, dark),
            transform: [{ translateY: y }, { scaleX: grow.interpolate({ inputRange: [0, 1], outputRange: [originX !== null ? 0.86 : 1, 1] }) }],
          }}
        >
          <View {...pan.panHandlers}>
            <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.border }} />
            </View>
            <Row between style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs }}>
              <T v="h2">{title}</T>
              <IconButton icon="close" onPress={onClose} label="Close" />
            </Row>
          </View>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

export function SelectSheet<V extends string>({
  visible,
  onClose,
  title,
  options,
  value,
  onSelect,
  searchable,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: SheetOption<V>[];
  value?: V;
  onSelect: (v: V) => void;
  searchable?: boolean;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const filtered = q ? options.filter((o) => (o.label + ' ' + (o.subtitle ?? '')).toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {searchable ? (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <Input placeholder="Search" value={q} onChangeText={setQ} autoCorrect={false} />
        </View>
      ) : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
      >
        {filtered.map((o) => (
          <ListRow
            key={o.value}
            icon={o.icon}
            iconColor={o.color}
            title={o.label}
            subtitle={o.subtitle}
            onPress={() => {
              onSelect(o.value);
              setQ('');
              onClose();
            }}
            right={o.value === value ? <Icon name="check" color={c.primary} /> : undefined}
          />
        ))}
        {filtered.length === 0 ? (
          <T muted center style={{ padding: space.lg }}>
            Nothing found
          </T>
        ) : null}
        {footer}
      </ScrollView>
    </Sheet>
  );
}

/** Tappable field that opens a picker. */
export function PickerField({
  label,
  value,
  placeholder,
  icon,
  color,
  onPress,
}: {
  label?: string;
  value?: string;
  placeholder: string;
  icon?: string;
  color?: string;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Field label={label}>
      <Press
        onPress={onPress}
        scaleTo={0.99}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          backgroundColor: c.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          paddingHorizontal: space.md,
          minHeight: MIN_TARGET + 4,
        }}
      >
        {icon ? <MorphIcon name={icon} size={18} color={color ?? c.textMuted} /> : null}
        <T style={{ flex: 1 }} color={value ? c.text : c.textFaint} numberOfLines={1}>
          {value || placeholder}
        </T>
        <Icon name="chevron-down" color={c.textFaint} />
      </Press>
    </Field>
  );
}
