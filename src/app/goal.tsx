import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { ACCOUNT_COLORS } from '@/lib/defaults';
import { parseAmount } from '@/lib/money';
import { useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, Row, Screen, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { AmountField, CurrencyField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';

export default function GoalScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.goals.find((g) => g.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState(existing ? String(existing.target) : '');
  const [saved, setSaved] = useState(existing ? String(existing.saved) : '0');
  const [add, setAdd] = useState('');
  const [currency, setCurrency] = useState(existing?.currency ?? data.settings.baseCurrency);
  const [deadline, setDeadline] = useState(existing?.deadline ?? '');
  const [color, setColor] = useState(existing?.color ?? ACCOUNT_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const t = parseAmount(target);
    if (!name.trim()) return setError('Give your goal a name.');
    if (!t || t <= 0) return setError('Enter a target amount.');
    const s = (parseAmount(saved) ?? 0) + (parseAmount(add) ?? 0);
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return setError('Use YYYY-MM-DD for the date.');
    upsert('goals', { id: existing?.id ?? newId(), name: name.trim(), target: t, saved: s, currency, deadline: deadline || undefined, color });
    router.back();
  };

  return (
    <Screen footer={<Button title="Save goal" onPress={save} />}>
      <Stack.Screen
        options={{
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete goal?', '', () => {
                      remove('goals', existing.id);
                      router.back();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Field label="Goal" error={error}>
        <Input value={name} onChangeText={setName} placeholder="e.g. Emergency fund, New laptop, Umrah" />
      </Field>
      <AmountField label="Target" value={target} onChange={setTarget} currency={currency} />
      <CurrencyField value={currency} onChange={setCurrency} />
      <AmountField label="Saved so far" value={saved} onChange={setSaved} currency={currency} />
      {existing ? <AmountField label="Add to savings now" value={add} onChange={setAdd} currency={currency} hint="Adds to 'saved so far' when you save." /> : null}
      <Field label="Target date (optional)" hint="YYYY-MM-DD — you'll get a monthly savings suggestion.">
        <Input value={deadline} onChangeText={setDeadline} placeholder="2027-06-30" keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} />
      </Field>
      <Field label="Colour">
        <Row wrap>
          {ACCOUNT_COLORS.map((col) => (
            <Chip key={col} label="●" color={col} active={color === col} onPress={() => setColor(col)} />
          ))}
        </Row>
      </Field>
      <T v="small" faint>
        Tip: record the actual transfer as a Savings & Investing expense (or a transfer to a savings account), then update the goal here.
      </T>
    </Screen>
  );
}
