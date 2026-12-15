import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatMoney } from '@/lib/money';
import { radius, space, useTheme } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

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
}) {
  const { c } = useTheme();
  const base: TextStyle = {
    h1: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
    h2: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2 },
    h3: { fontSize: 16, fontWeight: '600' },
    body: { fontSize: 15 },
    small: { fontSize: 13 },
    label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
    money: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  }[v] as TextStyle;
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        base,
        { color: color ?? (faint ? c.textFaint : muted ? c.textMuted : c.text) },
        center && { textAlign: 'center' },
        bold && { fontWeight: '700' },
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
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = padded ? space.lg : 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[{ padding: pad, paddingBottom: pad + (footer ? 96 : 32), gap: space.md }, contentStyle]}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1, padding: pad }, contentStyle]}>{children}</View>
      )}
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
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { c } = useTheme();
  const s: StyleProp<ViewStyle> = [
    { backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, gap: space.sm },
    style,
  ];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={s}>{children}</View>;
}

export function Row({ children, gap = space.sm, style, between, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; between?: boolean; wrap?: boolean }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, between && { justifyContent: 'space-between' }, wrap && { flexWrap: 'wrap' }, style]}>
      {children}
    </View>
  );
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <Row between style={{ marginTop: space.sm }}>
      <T v="label" muted>
        {title}
      </T>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <T v="small" color={c.primary} bold>
            {action}
          </T>
        </Pressable>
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
    <Pressable
      accessibilityRole="button"
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.md,
          paddingVertical: small ? 8 : 14,
          paddingHorizontal: small ? 12 : 18,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <T v={small ? 'small' : 'h3'} color={fg}>
        {title}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, color, size = 22, label }: { icon: string; onPress?: () => void; color?: string; size?: number; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} hitSlop={10} style={({ pressed }) => ({ padding: 6, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={size} color={color ?? c.text} />
    </Pressable>
  );
}

export function Field({ label, children, hint, error }: { label?: string; children: ReactNode; hint?: string; error?: string | null }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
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
    </View>
  );
}

export function Input(props: TextInputProps & { big?: boolean; prefix?: string; suffix?: ReactNode }) {
  const { c } = useTheme();
  const { big, prefix, suffix, style, ...rest } = props;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: c.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c.border,
        paddingHorizontal: space.md,
        gap: 6,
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
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: radius.sm + 2,
              alignItems: 'center',
              backgroundColor: active ? c.surface : 'transparent',
            }}
          >
            <T v="small" bold={active} color={active ? o.color ?? c.text : c.textMuted}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, active, onPress, icon, color }: { label: string; active?: boolean; onPress?: () => void; icon?: string; color?: string }) {
  const { c } = useTheme();
  const tint = color ?? c.primary;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: active ? tint : c.border,
        backgroundColor: active ? tint + '22' : c.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={15} color={active ? tint : c.textMuted} /> : null}
      <T v="small" color={active ? tint : c.text} bold={active}>
        {label}
      </T>
    </Pressable>
  );
}

export function Toggle({ value, onChange, label, hint }: { value: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T>{label}</T>
        {hint ? (
          <T v="small" faint>
            {hint}
          </T>
        ) : null}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: value ? c.primary : c.track, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
      </View>
    </Pressable>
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
    <Pressable onPress={onPress} onLongPress={onLongPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, opacity: pressed && onPress ? 0.7 : 1 })}>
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
    </Pressable>
  );
}

export function IconBubble({ icon, color, size = 38 }: { icon: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color + '22', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

export function ProgressBar({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const { c } = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  const fill = color ?? (value >= 1 ? c.danger : value >= 0.8 ? c.warn : c.primary);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: c.track, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: height / 2, backgroundColor: fill }} />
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
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityLabel={label ?? 'Add'}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        right: space.lg,
        bottom: space.lg,
        height: 56,
        minWidth: 56,
        paddingHorizontal: label ? 20 : 0,
        borderRadius: 28,
        backgroundColor: c.primary,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
        opacity: pressed ? 0.85 : 1,
        elevation: 4,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      })}
    >
      <Icon name={icon} size={26} color={c.primaryText} />
      {label ? <T v="h3" color={c.primaryText}>{label}</T> : null}
    </Pressable>
  );
}

/* ---------------- Bottom sheet picker ---------------- */

export interface SheetOption<V> {
  value: V;
  label: string;
  subtitle?: string;
  icon?: string;
  color?: string;
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={onClose} />
      <View
        style={{
          backgroundColor: c.bg,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          maxHeight: '85%',
          paddingBottom: Math.max(insets.bottom, space.md),
        }}
      >
        <Row between style={{ padding: space.lg, paddingBottom: space.sm }}>
          <T v="h2">{title}</T>
          <IconButton icon="close" onPress={onClose} label="Close" />
        </Row>
        {children}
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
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
export function PickerField({ label, value, placeholder, icon, color, onPress }: { label?: string; value?: string; placeholder: string; icon?: string; color?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Field label={label}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          backgroundColor: c.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          paddingHorizontal: space.md,
          paddingVertical: 12,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        {icon ? <Icon name={icon} size={18} color={color ?? c.textMuted} /> : null}
        <T style={{ flex: 1 }} color={value ? c.text : c.textFaint} numberOfLines={1}>
          {value || placeholder}
        </T>
        <Icon name="chevron-down" color={c.textFaint} />
      </Pressable>
    </Field>
  );
}
