import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { convert, formatMoney, parseAmount } from '@/lib/money';
import { addDays, today } from '@/lib/dates';
import { SUBSCRIPTION_PRESETS } from '@/lib/subscriptions';
import type { Frequency } from '@/lib/types';
import { useAccounts, useData, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, Row, Screen, Segmented, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AccountField, AmountField, CategoryField, CurrencySheet, DateField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function SubscriptionScreen() {
  const { c } = useTheme();
  const { id, preset } = useLocalSearchParams<{ id?: string; preset?: string }>();
  const data = useData();
  const rates = useRates();
  const { active } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const base = data.settings.baseCurrency;
  const existing = id ? data.recurring.find((r) => r.id === id) : undefined;
  const start = preset ? SUBSCRIPTION_PRESETS.find((p) => p.name === preset) : undefined;
  // Default to a card if there is one: that is where most subscriptions are charged.
  const defaultAccount = existing?.accountId ?? active.find((a) => a.type === 'card')?.id ?? active[0]?.id;

  const [name, setName] = useState(existing?.name ?? start?.name ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? base);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [date, setDate] = useState(existing?.nextDate ?? addDays(today(), 1));
  const [accountId, setAccountId] = useState<string | undefined>(defaultAccount);
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId ?? start?.categoryId ?? 'cat:apps');
  const [note, setNote] = useState(existing?.note ?? '');
  const [paused, setPaused] = useState(!!existing?.paused);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value = parseAmount(amount);
  const inBase = value && currency !== base ? convert(value, currency, base, rates) : null;

  const save = () => {
    if (!name.trim()) return setError('Name the subscription, e.g. Netflix.');
    if (!value || value <= 0) return setError('Enter the amount that is charged.');
    if (!accountId) return setError('Choose the account or card it is charged to.');
    const rid = existing?.id ?? newId();
    upsert('recurring', {
      id: rid,
      kind: 'expense',
      name: name.trim(),
      amount: value,
      currency,
      accountId,
      categoryId,
      frequency,
      // The chosen date is the anchor: later charges fall on the same day of the month.
      startDate: date,
      nextDate: date,
      endDate: existing?.endDate,
      paused,
      subscription: true,
      note: note.trim() || undefined,
    });
    confirmed([`sub:${rid}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title={existing ? 'Save' : 'Add subscription'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit subscription' : 'New subscription',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this subscription?', 'Charges already recorded stay in your history.', () => {
                      remove('recurring', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      {!existing ? (
        <Field label="Quick pick">
          <Row wrap>
            {SUBSCRIPTION_PRESETS.map((p) => (
              <Chip
                key={p.name}
                label={p.name}
                icon={p.icon}
                active={name === p.name}
                onPress={() => {
                  setName(p.name);
                  setCategoryId(p.categoryId);
                  setError(null);
                }}
              />
            ))}
          </Row>
        </Field>
      ) : null}

      <Field label="Name" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Netflix, Gym, PTCL internet"
        />
      </Field>
      <AmountField
        big
        label="Amount charged"
        value={amount}
        onChange={(t) => {
          setAmount(t);
          setError(null);
        }}
        currency={currency}
        onCurrencyPress={() => setCurrencyOpen(true)}
        hint={inBase != null ? `≈ ${formatMoney(inBase, base)} at today's rate` : currency !== base ? 'Any currency — the charge is recorded in it.' : undefined}
      />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />

      <Field label="Billed">
        <Segmented<Frequency>
          value={frequency}
          onChange={setFrequency}
          options={[
            { value: 'weekly', label: 'Weekly' },
            { value: 'monthly', label: 'Monthly' },
            { value: 'yearly', label: 'Yearly' },
          ]}
        />
      </Field>
      <DateField label="Next charge date" value={date} onChange={setDate} future />
      {date <= today() ? (
        <T v="small" color={c.warn}>
          That date is today or earlier, so the charge is recorded right away
          {frequency === 'monthly' ? ' (and for each month since)' : ''}. Pick the next upcoming date if it is already in your records.
        </T>
      ) : null}

      <AccountField label="Charged to (account or card)" value={accountId} onChange={setAccountId} />
      <Button title="Add a card or account" kind="ghost" small icon="credit-card-plus" onPress={() => router.push('/account')} style={{ alignSelf: 'flex-start' }} />
      <CategoryField kind="expense" value={categoryId} onChange={setCategoryId} />
      <Field label="Note (optional)">
        <Input value={note} onChangeText={setNote} placeholder="e.g. Family plan shared with Ali, cancel before March" />
      </Field>
      {existing ? <Toggle value={paused} onChange={setPaused} label="Paused" hint="Stops recording charges and leaves it out of the totals." /> : null}
      <T v="small" faint>
        On the charge date the app records the payment against this account or card, then moves on to the next date.
      </T>
    </Screen>
  );
}
