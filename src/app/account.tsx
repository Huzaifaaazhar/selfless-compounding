import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ACCOUNT_COLORS } from '@/lib/defaults';
import { parseAmount } from '@/lib/money';
import type { AccountType } from '@/lib/types';
import { useAccounts, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, Row, Screen, T, Toggle, Swatch } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AmountField, CurrencyField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const TYPES: { value: AccountType; label: string; icon: string }[] = [
  { value: 'cash', label: 'Cash', icon: 'cash' },
  { value: 'bank', label: 'Bank', icon: 'bank' },
  { value: 'card', label: 'Card', icon: 'credit-card' },
  { value: 'wallet', label: 'Mobile wallet', icon: 'cellphone' },
  { value: 'savings', label: 'Savings', icon: 'piggy-bank' },
  { value: 'other', label: 'Other', icon: 'wallet' },
];

export default function AccountScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const { balances } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.accounts.find((a) => a.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<AccountType>(existing?.type ?? 'bank');
  const [currency, setCurrency] = useState(existing?.currency ?? data.settings.baseCurrency);
  const [opening, setOpening] = useState(existing ? String(existing.openingBalance) : '');
  const [color, setColor] = useState(existing?.color ?? ACCOUNT_COLORS[data.accounts.length % ACCOUNT_COLORS.length]);
  const [archived, setArchived] = useState(!!existing?.archived);
  const [limit, setLimit] = useState(existing?.creditLimit ? String(existing.creditLimit) : '');
  const [statementDay, setStatementDay] = useState(existing?.statementDay ? String(existing.statementDay) : '');
  const [dueDay, setDueDay] = useState(existing?.dueDay ? String(existing.dueDay) : '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) return setError('Name the account.');
    const day = (v: string) => {
      const n = Math.round(Number(v));
      return n >= 1 && n <= 31 ? n : undefined;
    };
    const isCard = type === 'card';
    const rid = existing?.id ?? newId();
    upsert('accounts', {
      id: rid,
      name: name.trim(),
      type,
      currency,
      openingBalance: parseAmount(opening) ?? 0,
      color,
      archived,
      creditLimit: isCard ? parseAmount(limit) || undefined : undefined,
      statementDay: isCard ? day(statementDay) : undefined,
      dueDay: isCard ? day(dueDay) : undefined,
    });
    confirmed([`account:${rid}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title="Save account" onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit account' : 'New account',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete account?', 'Entries stay, but will no longer be linked to an account. Consider archiving instead.', () => {
                      remove('accounts', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Field label="Name" error={error}>
        <Input value={name} onChangeText={setName} placeholder="e.g. Meezan Bank, JazzCash, Easypaisa, Wallet" />
      </Field>
      <Field label="Type">
        <Row wrap>
          {TYPES.map((t) => (
            <Chip key={t.value} label={t.label} icon={t.icon} active={type === t.value} onPress={() => setType(t.value)} />
          ))}
        </Row>
      </Field>
      <CurrencyField value={currency} onChange={setCurrency} />
      <AmountField
        label="Opening balance"
        value={opening}
        onChange={setOpening}
        currency={currency}
        hint={
          type === 'card'
            ? 'For a credit card, enter what you owe as a negative number, e.g. -15000. Leave empty if it is paid off.'
            : "What's in this account right now (before entries you record here)."
        }
      />
      {type === 'card' ? (
        <>
          <AmountField label="Credit limit (optional)" value={limit} onChange={setLimit} currency={currency} hint="Shows how much of the limit you are using." />
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="Statement day" hint="Day of the month">
                <Input value={statementDay} onChangeText={setStatementDay} keyboardType="number-pad" maxLength={2} placeholder="e.g. 10" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Payment due day" hint="Day of the month">
                <Input value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" maxLength={2} placeholder="e.g. 25" />
              </Field>
            </View>
          </Row>
        </>
      ) : null}
      {existing ? (
        <T v="small" muted>
          Current balance: {(balances.get(existing.id) ?? 0).toFixed(2)} {existing.currency}
        </T>
      ) : null}
      <Field label="Colour">
        <Row wrap>
          {ACCOUNT_COLORS.map((col) => (
            <Swatch key={col} color={col} active={color === col} onPress={() => setColor(col)} />
          ))}
        </Row>
      </Field>
      {existing ? <Toggle value={archived} onChange={setArchived} label="Archived" hint="Hide from pickers and total balance." /> : null}
    </Screen>
  );
}
