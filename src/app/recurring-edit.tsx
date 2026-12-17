import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { today } from '@/lib/dates';
import { parseAmount } from '@/lib/money';
import type { Frequency } from '@/lib/types';
import { useCategories, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Field, IconButton, Input, Screen, Segmented, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AccountField, AmountField, CategoryField, CurrencySheet, DateField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function RecurringEdit() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const { map } = useCategories();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.recurring.find((r) => r.id === id) : undefined;
  const [kind, setKind] = useState<'expense' | 'income'>(existing?.kind ?? 'expense');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? data.settings.baseCurrency);
  const [categoryId, setCategoryId] = useState(existing?.categoryId);
  const [accountId, setAccountId] = useState(existing?.accountId ?? data.accounts.find((a) => !a.deleted)?.id);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [start, setStart] = useState(existing?.nextDate ?? today());
  const [paused, setPaused] = useState(!!existing?.paused);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const v = parseAmount(amount);
    if (!v || v <= 0) return setError('Enter an amount.');
    const label = name.trim() || (categoryId ? map.get(categoryId)?.name : undefined) || 'Recurring';
    const rid = existing?.id ?? newId();
    upsert('recurring', {
      id: rid,
      kind,
      name: label,
      amount: v,
      currency,
      categoryId,
      accountId,
      frequency,
      startDate: existing?.startDate ?? start,
      nextDate: start,
      paused,
    });
    confirmed([`rec:${rid}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title="Save" onPress={save} />}>
      <Stack.Screen
        options={{
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete recurring entry?', 'Entries already created are kept.', () => {
                      remove('recurring', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Expense', color: c.expense },
          { value: 'income', label: 'Income', color: c.income },
        ]}
      />
      <Field label="Name">
        <Input value={name} onChangeText={setName} placeholder="e.g. Salary, Rent, PTCL internet, Netflix" />
      </Field>
      <AmountField big label="Amount" value={amount} onChange={setAmount} currency={currency} onCurrencyPress={() => setOpen(true)} error={error} />
      <CurrencySheet visible={open} onClose={() => setOpen(false)} value={currency} onSelect={setCurrency} />
      <CategoryField kind={kind} value={categoryId} onChange={setCategoryId} />
      <AccountField value={accountId} onChange={setAccountId} allowNone />
      <Field label="Repeats">
        <Segmented
          value={frequency}
          onChange={setFrequency}
          options={[
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
            { value: 'monthly', label: 'Monthly' },
            { value: 'yearly', label: 'Yearly' },
          ]}
        />
      </Field>
      <DateField label={existing ? 'Next date' : 'First date'} value={start} onChange={setStart} />
      {existing ? <Toggle value={paused} onChange={setPaused} label="Paused" hint="Stop creating new entries for now." /> : null}
      <T v="small" faint>
        If the first date is today or earlier, the entry is recorded right away.
      </T>
    </Screen>
  );
}
