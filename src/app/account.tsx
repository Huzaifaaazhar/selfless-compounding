import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ACCOUNT_COLORS } from '@/lib/defaults';
import { parseAmount } from '@/lib/money';
import type { AccountType } from '@/lib/types';
import { useAccounts, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, Row, Screen, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AmountField, CurrencyField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';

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
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) return setError('Name the account.');
    const rid = existing?.id ?? newId();
    upsert('accounts', { id: rid, name: name.trim(), type, currency, openingBalance: parseAmount(opening) ?? 0, color, archived });
    confirmed([`account:${rid}`]);
    router.back();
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
                      router.back();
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
      <AmountField label="Opening balance" value={opening} onChange={setOpening} currency={currency} hint="What's in this account right now (before entries you record here)." />
      {existing ? (
        <T v="small" muted>
          Current balance: {(balances.get(existing.id) ?? 0).toFixed(2)} {existing.currency}
        </T>
      ) : null}
      <Field label="Colour">
        <Row wrap>
          {ACCOUNT_COLORS.map((col) => (
            <Chip key={col} label="●" color={col} active={color === col} onPress={() => setColor(col)} />
          ))}
        </Row>
      </Field>
      {existing ? <Toggle value={archived} onChange={setArchived} label="Archived" hint="Hide from pickers and total balance." /> : null}
    </Screen>
  );
}
