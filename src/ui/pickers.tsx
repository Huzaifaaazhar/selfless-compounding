import DateTimePicker from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { CURRENCIES, currencyInfo } from '@/lib/currencies';
import { addDays, friendlyDate, parseISODate, toISODate, today } from '@/lib/dates';
import { accountsByUse, frequentCategories } from '@/lib/frequency';
import { parseAmount } from '@/lib/money';
import type { CategoryKind, CurrencyCode, ID, ISODate } from '@/lib/types';
import { useAccounts, useCategories, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, Icon, IconBubble, Input, ListRow, PickerField, Row, SelectSheet, Sheet, T } from './components';
import { radius, space, useTheme } from './theme';

/* ---------------- Amount ---------------- */

export function AmountField({
  label,
  value,
  onChange,
  currency,
  onCurrencyPress,
  big,
  placeholder = '0',
  hint,
  error,
  autoFocus,
}: {
  label?: string;
  value: string;
  onChange: (text: string) => void;
  currency?: CurrencyCode;
  onCurrencyPress?: () => void;
  big?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const { c } = useTheme();
  const parsed = parseAmount(value);
  const showCalc = /[+\-*/]/.test(value.slice(1)) && parsed != null;
  return (
    <Field label={label} hint={showCalc ? `= ${parsed}` : hint} error={error}>
      <Input
        big={big}
        autoFocus={autoFocus}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^\d.,+\-*/() ]/g, ''))}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'}
        placeholder={placeholder}
        onBlur={() => {
          if (showCalc && parsed != null) onChange(String(Number(parsed.toFixed(currency ? currencyInfo(currency).decimals : 2))));
        }}
        suffix={
          currency ? (
            <Pressable
              onPress={onCurrencyPress}
              disabled={!onCurrencyPress}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: c.surfaceAlt }}
            >
              <T v="small" bold>
                {currency}
              </T>
              {onCurrencyPress ? <Icon name="chevron-down" size={16} color={c.textMuted} /> : null}
            </Pressable>
          ) : undefined
        }
      />
    </Field>
  );
}

/* ---------------- Currency ---------------- */

export function CurrencySheet({ visible, onClose, value, onSelect }: { visible: boolean; onClose: () => void; value?: CurrencyCode; onSelect: (c: CurrencyCode) => void }) {
  const base = useStore((s) => s.data.settings.baseCurrency);
  const options = useMemo(() => {
    const pinned = [base, 'USD', 'EUR', 'GBP', 'AED', 'SAR'].filter((x, i, a) => a.indexOf(x) === i);
    const rest = CURRENCIES.filter((c) => !pinned.includes(c.code));
    return [...pinned.map((p) => currencyInfo(p)), ...rest].map((c) => ({ value: c.code, label: `${c.code} — ${c.name}`, subtitle: c.crypto ? 'Crypto' : undefined }));
  }, [base]);
  return <SelectSheet visible={visible} onClose={onClose} title="Currency" options={options} value={value} onSelect={onSelect} searchable />;
}

export function CurrencyField({ label = 'Currency', value, onChange }: { label?: string; value: CurrencyCode; onChange: (c: CurrencyCode) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickerField label={label} value={`${value} — ${currencyInfo(value).name}`} placeholder="Choose currency" icon="currency-usd" onPress={() => setOpen(true)} />
      <CurrencySheet visible={open} onClose={() => setOpen(false)} value={value} onSelect={onChange} />
    </>
  );
}

/* ---------------- Account ---------------- */

export function AccountField({
  label = 'Account',
  value,
  onChange,
  allowNone,
  exclude,
}: {
  label?: string;
  value?: ID;
  onChange: (id: ID | undefined) => void;
  allowNone?: boolean;
  exclude?: ID;
}) {
  const [open, setOpen] = useState(false);
  const { active, map } = useAccounts();
  const data = useData();
  const order = useMemo(() => accountsByUse(data), [data]);
  const a = value ? map.get(value) : undefined;
  const sorted = useMemo(() => [...active].sort((x, y) => (order.indexOf(x.id) + 1 || 999) - (order.indexOf(y.id) + 1 || 999)), [active, order]);
  const options = [
    ...(allowNone ? [{ value: '__none', label: 'No account', icon: 'minus-circle-outline' }] : []),
    ...sorted.filter((x) => x.id !== exclude).map((x) => ({ value: x.id, label: x.name, subtitle: x.currency, icon: accountIcon(x.type), color: x.color })),
  ];
  return (
    <>
      <PickerField
        label={label}
        value={a ? `${a.name} · ${a.currency}` : allowNone ? 'No account' : undefined}
        placeholder="Choose account"
        icon={a ? accountIcon(a.type) : 'wallet'}
        color={a?.color}
        onPress={() => setOpen(true)}
      />
      <SelectSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label}
        options={options}
        value={value ?? '__none'}
        onSelect={(v) => onChange(v === '__none' ? undefined : v)}
      />
    </>
  );
}

export function accountIcon(type: string): string {
  return { cash: 'cash', bank: 'bank', card: 'credit-card', wallet: 'cellphone', savings: 'piggy-bank', other: 'wallet' }[type] ?? 'wallet';
}

/* ---------------- Date ---------------- */

export function DateField({ label = 'Date', value, onChange, future }: { label?: string; value: ISODate; onChange: (d: ISODate) => void; future?: boolean }) {
  const [open, setOpen] = useState(false);
  const t = today();
  const alt = addDays(t, future ? 1 : -1);
  return (
    <Field label={label}>
      <Row wrap>
        <Chip label="Today" active={value === t} onPress={() => onChange(t)} />
        <Chip label={future ? 'Tomorrow' : 'Yesterday'} active={value === alt} onPress={() => onChange(alt)} />
        {Platform.OS === 'web' ? (
          <View style={{ minWidth: 150 }}>
            <Input value={value} onChangeText={(x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && onChange(x)} placeholder="YYYY-MM-DD" />
          </View>
        ) : (
          <Chip icon="calendar" label={value === t || value === alt ? 'Pick date' : friendlyDate(value)} active={value !== t && value !== alt} onPress={() => setOpen(true)} />
        )}
      </Row>
      {open && Platform.OS !== 'web' ? (
        <DateTimePicker
          value={parseISODate(value)}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(e, d) => {
            setOpen(Platform.OS === 'ios');
            if (e.type === 'set' && d) onChange(toISODate(d));
            if (e.type === 'dismissed') setOpen(false);
          }}
        />
      ) : null}
      {open && Platform.OS === 'ios' ? <Button title="Done" kind="secondary" small onPress={() => setOpen(false)} /> : null}
    </Field>
  );
}

/* ---------------- Category (two-level) ---------------- */

export function CategoryField({ kind, value, onChange, label = 'Category' }: { kind: CategoryKind; value?: ID; onChange: (id: ID | undefined) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const { map } = useCategories();
  const cat = value ? map.get(value) : undefined;
  const parent = cat?.parentId ? map.get(cat.parentId) : undefined;
  const text = cat ? (parent ? `${parent.name} › ${cat.name}` : cat.name) : undefined;
  return (
    <>
      <PickerField label={label} value={text} placeholder="Choose category" icon={cat?.icon ?? 'shape'} color={cat?.color} onPress={() => setOpen(true)} />
      <CategorySheet visible={open} onClose={() => setOpen(false)} kind={kind} value={value} onSelect={onChange} />
    </>
  );
}

export function CategorySheet({ visible, onClose, kind, value, onSelect }: { visible: boolean; onClose: () => void; kind: CategoryKind; value?: ID; onSelect: (id: ID) => void }) {
  const { c } = useTheme();
  const { parents, children, map } = useCategories();
  const data = useData();
  const upsert = useStore((s) => s.upsert);
  const mostUsed = useMemo(
    () =>
      frequentCategories(data, kind, 5, today())
        .map((id) => map.get(id))
        .filter((x) => x != null),
    [data, kind, map],
  );
  const initialParent = value ? (map.get(value)?.parentId ?? value) : undefined;
  const [parentId, setParentId] = useState<ID | undefined>(undefined);
  const [q, setQ] = useState('');
  const [newSub, setNewSub] = useState('');
  const activeParent = parentId ?? (visible ? initialParent : undefined);
  const list = parents.filter((p) => p.kind === kind);

  const close = () => {
    setParentId(undefined);
    setQ('');
    setNewSub('');
    onClose();
  };
  const pick = (id: ID) => {
    onSelect(id);
    close();
  };

  // Search across all sub-categories, e.g. typing "milk" finds Food › Milk.
  const searchResults = q ? [...list.flatMap((p) => [p, ...children(p.id)])].filter((x) => x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40) : [];

  const parent = activeParent ? map.get(activeParent) : undefined;

  return (
    <Sheet visible={visible} onClose={close} title={parent && !q ? parent.name : 'Category'}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Input placeholder="Search e.g. milk, bykea, netflix" value={q} onChangeText={setQ} autoCorrect={false} />
        {parent && !q ? (
          <Pressable onPress={() => setParentId(undefined)} hitSlop={8}>
            <Row gap={4}>
              <Icon name="arrow-left" size={16} color={c.primary} />
              <T v="small" color={c.primary} bold>
                All categories
              </T>
            </Row>
          </Pressable>
        ) : null}
        {!q && !parent && mostUsed.length ? (
          <View style={{ gap: 4 }}>
            <T v="label" muted>
              Most used
            </T>
            <Row wrap>
              {mostUsed.map((x) => (
                <Chip key={x.id} label={x.name} icon={x.icon} active={x.id === value} onPress={() => pick(x.id)} />
              ))}
            </Row>
          </View>
        ) : null}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}>
        {q ? (
          searchResults.map((x) => {
            const p = x.parentId ? map.get(x.parentId) : undefined;
            return (
              <ListRow
                key={x.id}
                icon={x.icon}
                iconColor={x.color}
                title={x.name}
                subtitle={p?.name}
                onPress={() => pick(x.id)}
                right={x.id === value ? <Icon name="check" color={c.primary} /> : undefined}
              />
            );
          })
        ) : parent ? (
          <>
            <ListRow
              icon={parent.icon}
              iconColor={parent.color}
              title={`${parent.name} (general)`}
              onPress={() => pick(parent.id)}
              right={value === parent.id ? <Icon name="check" color={c.primary} /> : undefined}
            />
            <Row wrap style={{ paddingVertical: space.sm }}>
              {children(parent.id).map((s) => (
                <Chip key={s.id} label={s.name} active={s.id === value} color={parent.color} onPress={() => pick(s.id)} />
              ))}
            </Row>
            <Row style={{ marginTop: space.sm }}>
              <View style={{ flex: 1 }}>
                <Input placeholder={`Add to ${parent.name}…`} value={newSub} onChangeText={setNewSub} />
              </View>
              <Button
                title="Add"
                small
                disabled={!newSub.trim()}
                onPress={() => {
                  const id = newId();
                  upsert('categories', { id, name: newSub.trim(), kind: parent.kind, icon: parent.icon, color: parent.color, group: parent.group, parentId: parent.id, sort: 999 });
                  pick(id);
                }}
              />
            </Row>
          </>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {list.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => (children(p.id).length ? setParentId(p.id) : pick(p.id))}
                style={({ pressed }) => ({
                  width: '31%',
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: space.md,
                  borderRadius: radius.md,
                  backgroundColor: initialParent === p.id ? p.color + '22' : c.surface,
                  borderWidth: 1,
                  borderColor: initialParent === p.id ? p.color : c.border,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <IconBubble icon={p.icon} color={p.color} size={40} />
                <T v="small" center numberOfLines={2}>
                  {p.name}
                </T>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** Multi-select of categories and sub-categories (a parent chip means "all of it"). */
export function CategoryMultiSheet({
  visible,
  onClose,
  selected,
  onChange,
  title = 'Choose categories',
}: {
  visible: boolean;
  onClose: () => void;
  selected: ID[];
  onChange: (ids: ID[]) => void;
  title?: string;
}) {
  const { parents, children } = useCategories();
  const toggle = (id: ID) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md }}>
        {parents
          .filter((p) => p.kind === 'expense')
          .map((p) => (
            <View key={p.id} style={{ gap: 6 }}>
              <Chip label={`${p.name} (all)`} icon={p.icon} color={p.color} active={selected.includes(p.id)} onPress={() => toggle(p.id)} />
              <Row wrap>
                {children(p.id).map((s) => (
                  <Chip key={s.id} label={s.name} color={p.color} active={selected.includes(s.id)} onPress={() => toggle(s.id)} />
                ))}
              </Row>
            </View>
          ))}
        <Button title="Done" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}
