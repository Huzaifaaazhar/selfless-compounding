import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { today } from '@/lib/dates';
import { parseAmount } from '@/lib/money';
import { ME, type ID } from '@/lib/types';
import { useData, usePeople } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, Row, Screen, SectionHeader, T } from '@/ui/components';
import { confirmed, celebrate } from '@/ui/motion';
import { allSettled, netBalances } from '@/lib/balances';
import { confirm } from '@/ui/confirm';
import { AccountField, AmountField, CurrencySheet, DateField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function SettleScreen() {
  const { c } = useTheme();
  const p = useLocalSearchParams<{ id?: string; from?: string; to?: string; amount?: string; currency?: string; groupId?: string }>();
  const data = useData();
  const { list, name } = usePeople();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = p.id ? data.settlements.find((s) => s.id === p.id) : undefined;
  const [fromId, setFromId] = useState<ID>(existing?.fromId ?? p.from ?? ME);
  const [toId, setToId] = useState<ID>(existing?.toId ?? p.to ?? list[0]?.id ?? ME);
  const [amount, setAmount] = useState(existing ? String(existing.amount) : (p.amount ?? ''));
  const [currency, setCurrency] = useState(existing?.currency ?? p.currency ?? data.settings.baseCurrency);
  const [date, setDate] = useState(existing?.date ?? today());
  const [accountId, setAccountId] = useState<ID | undefined>(existing?.accountId ?? data.accounts.find((a) => !a.deleted)?.id);
  const [note, setNote] = useState(existing?.note ?? '');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const everyone = [ME, ...list.map((x) => x.id)];
  const involvesMe = fromId === ME || toId === ME;

  const save = () => {
    const v = parseAmount(amount);
    if (!v || v <= 0) return setError('Enter an amount.');
    if (fromId === toId) return setError('Choose two different people.');
    const rid = existing?.id ?? newId();
    const scope = (existing?.groupId ?? p.groupId) ? { groupId: existing?.groupId ?? p.groupId } : undefined;
    const owedBefore = !allSettled(netBalances(data.splits, data.settlements, scope));
    upsert('settlements', {
      id: rid,
      fromId,
      toId,
      amount: v,
      currency,
      date,
      groupId: existing?.groupId ?? p.groupId,
      accountId: involvesMe ? accountId : undefined,
      note: note.trim() || undefined,
    });
    confirmed([`settle:${rid}`]);
    // Peak: the payment that leaves nobody owing anybody.
    const now = useStore.getState().data;
    if (owedBefore && allSettled(netBalances(now.splits, now.settlements, scope))) celebrate('debts-cleared', 'All settled up. Nobody owes anybody.');
    else useStore.getState().say('Payment recorded.');
    goBack();
  };

  return (
    <Screen footer={<Button title="Record payment" icon="cash-check" onPress={save} />}>
      <Stack.Screen
        options={{
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete payment?', 'Balances will be recalculated.', () => {
                      remove('settlements', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <SectionHeader title="Who paid" />
      <Row wrap>
        {everyone.map((id) => (
          <Chip key={id} label={name(id)} active={fromId === id} onPress={() => setFromId(id)} />
        ))}
      </Row>
      <SectionHeader title="Who received" />
      <Row wrap>
        {everyone.map((id) => (
          <Chip key={id} label={name(id)} active={toId === id} onPress={() => setToId(id)} />
        ))}
      </Row>
      <AmountField big label="Amount" value={amount} onChange={setAmount} currency={currency} onCurrencyPress={() => setCurrencyOpen(true)} error={error} />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />
      {involvesMe ? <AccountField label={fromId === ME ? 'Paid from' : 'Received into'} value={accountId} onChange={setAccountId} allowNone /> : null}
      <DateField value={date} onChange={setDate} />
      <Field label="Note">
        <Input value={note} onChangeText={setNote} placeholder="e.g. JazzCash, bank transfer, cash" />
      </Field>
      <T v="small" faint>
        Settling up moves money between you and a friend. It isn’t counted as income or spending.
      </T>
    </Screen>
  );
}
