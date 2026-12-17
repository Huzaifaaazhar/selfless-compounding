import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { addMonths, currentMonth } from '@/lib/dates';
import { summarizeMonth } from '@/lib/ledger';
import { formatMoney, parseAmount } from '@/lib/money';
import { useCategories, useData, useLedger, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, IconButton, Screen, SelectSheet, T, PickerField } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AmountField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function BudgetScreen() {
  const { c } = useTheme();
  const { id, categoryId: preset } = useLocalSearchParams<{ id?: string; categoryId?: string }>();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const { parents, map } = useCategories();
  const existing = id ? data.budgets.find((b) => b.id === id) : undefined;
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? preset);
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = data.settings.baseCurrency;
  const taken = new Set(data.budgets.filter((b) => !b.deleted && b.id !== existing?.id).map((b) => b.categoryId));
  const cat = categoryId ? map.get(categoryId) : undefined;

  const avg = useMemo(() => {
    if (!categoryId) return null;
    let sum = 0;
    for (let i = 1; i <= 3; i++) sum += summarizeMonth(data, entries, addMonths(currentMonth(), -i), rates).byCategory.get(categoryId) ?? 0;
    return sum / 3;
  }, [categoryId, data, entries, rates]);

  const save = () => {
    const v = parseAmount(amount);
    if (!categoryId) return setError('Choose a category.');
    if (!v || v <= 0) return setError('Enter a monthly amount.');
    const rid = existing?.id ?? newId();
    upsert('budgets', { id: rid, categoryId, amount: v });
    confirmed([`budget:${rid}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title="Save budget" onPress={save} />}>
      <Stack.Screen
        options={{
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete budget?', '', () => {
                      remove('budgets', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <PickerField label="Category" value={cat?.name} placeholder="Choose category" icon={cat?.icon ?? 'shape'} color={cat?.color} onPress={() => setOpen(true)} />
      <SelectSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Budget category"
        options={parents.filter((p) => p.kind === 'expense' && !taken.has(p.id)).map((p) => ({ value: p.id, label: p.name, icon: p.icon, color: p.color }))}
        value={categoryId}
        onSelect={setCategoryId}
      />
      <AmountField big label="Monthly limit" value={amount} onChange={setAmount} currency={base} error={error} />
      {avg != null && avg > 0 ? (
        <>
          <T v="small" muted>
            You spent about {formatMoney(avg, base)} a month on {cat?.name} over the last 3 months.
          </T>
          <Button title={`Use ${formatMoney(Math.round(avg * 0.9), base)} (10% less)`} small kind="secondary" onPress={() => setAmount(String(Math.round(avg * 0.9)))} />
        </>
      ) : null}
      <T v="small" faint>
        Budgets are in your main currency ({base}). Spending in other currencies is converted.
      </T>
    </Screen>
  );
}
