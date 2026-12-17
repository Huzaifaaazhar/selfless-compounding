import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatMoney, parseAmount } from '@/lib/money';
import { MONTH_SHORT, buildMonths, lineTotal, type FillMode } from '@/lib/yearplan';
import { useCategories, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Chip, Field, IconButton, Input, Row, Screen, Segmented, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { cell } from '@/ui/format';
import { AmountField, CategoryField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const MODE_HELP: Record<FillMode, string> = {
  monthly: 'The same amount every month — rent, internet, a subscription.',
  yearly: 'One yearly amount, spread evenly over the months. Handy for “I need 240,000 for school fees this year”.',
  pick: 'An amount in just the months you choose — an annual insurance in March, fees in January and August.',
};

export default function PlanLineScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id?: string; year?: string }>();
  const data = useData();
  const base = data.settings.baseCurrency;
  const { map: catMap } = useCategories();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = params.id ? data.planLines.find((l) => l.id === params.id) : undefined;
  const year = existing?.year ?? (Number(params.year) || new Date().getFullYear());

  const [name, setName] = useState(existing?.name ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId);
  const [change, setChange] = useState(!existing);
  const [mode, setMode] = useState<FillMode>('monthly');
  const [amount, setAmount] = useState('');
  const [start, setStart] = useState(year === new Date().getFullYear() ? 0 : 0);
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const value = parseAmount(amount) ?? 0;
  const months = useMemo(
    () => (change ? buildMonths(mode, value, { start, picked, currency: base }) : Array.from({ length: 12 }, (_, i) => existing?.months[i] ?? 0)),
    [change, mode, value, start, picked, base, existing],
  );
  const total = lineTotal({ months }, base);

  const save = () => {
    if (!name.trim()) return setError('Name the expense, e.g. Rent.');
    if (change && !(value > 0)) return setError('Enter an amount.');
    if (change && mode === 'pick' && picked.length === 0) return setError('Pick at least one month.');
    const rid = existing?.id ?? newId();
    upsert('planLines', {
      id: rid,
      year,
      name: name.trim(),
      categoryId,
      months,
      sort: existing?.sort ?? data.planLines.filter((l) => l.year === year && !l.deleted).length,
    });
    confirmed([`line:${rid}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title={existing ? 'Save' : `Add to ${year}`} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit expense' : `New expense · ${year}`,
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this expense?', 'It will be removed from the year.', () => {
                      remove('planLines', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Field label="Expense" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Rent, School fees, Internet, Car insurance"
        />
      </Field>
      <CategoryField
        kind="expense"
        label="Category (optional)"
        value={categoryId}
        onChange={(id) => {
          setCategoryId(id);
          if (!name.trim() && id) setName(catMap.get(id)?.name ?? '');
        }}
      />

      {existing ? <Toggle value={change} onChange={setChange} label="Fill the months again" hint="Replaces all 12 amounts. Leave off to keep your edits." /> : null}

      {change ? (
        <>
          <Segmented<FillMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'monthly', label: 'Every month' },
              { value: 'yearly', label: 'Yearly total' },
              { value: 'pick', label: 'Pick months' },
            ]}
          />
          <T v="small" muted>
            {MODE_HELP[mode]}
          </T>
          <AmountField
            big
            label={mode === 'monthly' ? 'Amount per month' : mode === 'yearly' ? 'Total for the year' : 'Amount in each picked month'}
            value={amount}
            onChange={(t) => {
              setAmount(t);
              setError(null);
            }}
            currency={base}
            hint={mode === 'yearly' && value > 0 ? `≈ ${formatMoney(value / (12 - start), base)} a month` : 'Tip: you can type sums like 40000+5000'}
          />
          {mode === 'pick' ? (
            <Field label="Months">
              <Row wrap>
                {MONTH_SHORT.map((m, i) => (
                  <Chip key={m} label={m} active={picked.includes(i)} onPress={() => setPicked(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i])} />
                ))}
                <Chip label="All" icon="check-all" onPress={() => setPicked([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])} />
              </Row>
            </Field>
          ) : (
            <Field label={mode === 'monthly' ? 'Starting from' : 'Spread from'}>
              <Row wrap>
                {MONTH_SHORT.map((m, i) => (
                  <Chip key={m} label={m} active={start === i} onPress={() => setStart(i)} />
                ))}
              </Row>
            </Field>
          )}
        </>
      ) : null}

      <Card style={{ gap: space.sm }}>
        <Row between>
          <T v="label" muted>
            {year} preview
          </T>
          <T v="h3">{formatMoney(total, base)}</T>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {months.map((v, i) => (
            <View key={i} style={{ width: '16.66%', alignItems: 'center', paddingVertical: 4 }}>
              <T v="small" faint>
                {MONTH_SHORT[i]}
              </T>
              <T v="small" bold={v > 0} color={v > 0 ? c.text : c.textFaint}>
                {cell(v)}
              </T>
            </View>
          ))}
        </View>
        <T v="small" faint>
          You can change any single month later from the year grid, or add and subtract across months.
        </T>
      </Card>
    </Screen>
  );
}
