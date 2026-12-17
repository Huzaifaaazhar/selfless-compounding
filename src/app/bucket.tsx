import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { totalPercent } from '@/lib/allocation';
import { convert, formatMoney, parseAmount } from '@/lib/money';
import { live } from '@/lib/ledger';
import type { Bucket, BucketKind, BucketSource, BudgetGroup, CurrencyCode, ID } from '@/lib/types';
import { useAccounts, useCategories, useData, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconBubble, IconButton, Input, Row, Screen, Segmented, T } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AmountField, CategoryMultiSheet, CurrencySheet } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const ICONS = [
  'home',
  'party-popper',
  'shield-check',
  'timer-sand',
  'chart-line',
  'piggy-bank',
  'cart',
  'shopping',
  'hand-heart',
  'school',
  'credit-card-clock',
  'airplane',
  'glass-cocktail',
  'gift',
  'laptop',
  'car',
  'ring',
  'mosque',
  'camera',
  'medical-bag',
  'baby-carriage',
  'dumbbell',
  'palm-tree',
  'cash-multiple',
  'flag-checkered',
];
const COLORS = ['#2F6FBF', '#E8833A', '#2E9E5B', '#8E5BE8', '#2BA89A', '#E85A8B', '#C98712', '#5B6C8A', '#D64545', '#C25BE8'];
const GROUPS: { value: BudgetGroup; label: string }[] = [
  { value: 'need', label: 'All needs' },
  { value: 'want', label: 'All wants' },
  { value: 'savings', label: 'Savings & debt' },
];

export default function BucketScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const plan = data.allocation;
  const setAllocation = useStore((s) => s.setAllocation);
  const { map: catMap } = useCategories();
  const { active: accounts } = useAccounts();
  const existing = id ? plan?.buckets.find((b) => b.id === id) : undefined;
  const others = (plan?.buckets ?? []).filter((b) => b.id !== existing?.id);

  const [name, setName] = useState(existing?.name ?? '');
  const [percent, setPercent] = useState(String(existing?.percent ?? Math.max(0, Math.round((100 - totalPercent(others)) * 1000) / 1000)));
  const [source, setSource] = useState<BucketSource>(existing?.source ?? 'percent');
  const [amount, setAmount] = useState(existing?.amount != null ? String(existing.amount) : '');
  const [goalId, setGoalId] = useState<ID | undefined>(existing?.goalId);
  const goals = live(data.goals);
  const base = data.settings.baseCurrency;
  const rates = useRates();
  const income = data.settings.monthlyIncome ?? 0;
  const [amountCurrency, setAmountCurrency] = useState<CurrencyCode>(existing?.amountCurrency ?? base);
  const [curOpen, setCurOpen] = useState(false);
  const [kind, setKind] = useState<BucketKind>(existing?.kind ?? 'spend');
  const [icon, setIcon] = useState(existing?.icon ?? 'piggy-bank');
  // A new bucket gets a colour no other bucket is using, so the split bar stays readable.
  const [color, setColor] = useState(existing?.color ?? COLORS.find((col) => !others.some((b) => b.color === col)) ?? COLORS[0]);
  const [groups, setGroups] = useState<BudgetGroup[]>(existing?.groups ?? []);
  const [categoryIds, setCategoryIds] = useState<ID[]>(existing?.categoryIds ?? []);
  const [accountIds, setAccountIds] = useState<ID[]>(existing?.accountIds ?? []);
  const [pickCats, setPickCats] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const typedAmount = parseAmount(amount);
  const amountInBase = typedAmount != null ? convert(typedAmount, amountCurrency, base, rates) : null;
  const typedPercent = parseAmount(percent);

  // Switching between a percentage and an amount keeps the same value, so nothing has to be retyped.
  const switchSource = (next: BucketSource) => {
    if (next === 'amount' && source === 'percent' && !amount.trim() && income > 0 && typedPercent) {
      setAmount(String(Math.round(income * typedPercent) / 100));
      setAmountCurrency(base);
    }
    if (next === 'percent' && source === 'amount' && income > 0 && amountInBase && amountInBase > 0) {
      setPercent(String(Math.round((amountInBase / income) * 10000) / 100));
    }
    setSource(next);
  };

  const save = () => {
    if (!name.trim()) return setError('Give the bucket a name, e.g. Emergency fund.');
    if (source === 'goal' && !goalId) return setError('Choose which goal this bucket follows.');
    const bucket: Bucket = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      percent: source === 'percent' ? (parseAmount(percent) ?? 0) : 0,
      source: source === 'percent' ? undefined : source,
      amount: source === 'amount' ? (parseAmount(amount) ?? 0) : undefined,
      amountCurrency: source === 'amount' && amountCurrency !== base ? amountCurrency : undefined,
      goalId: source === 'goal' ? goalId : undefined,
      icon,
      color,
      kind,
      groups: groups.length ? groups : undefined,
      categoryIds: categoryIds.length ? categoryIds : undefined,
      accountIds: accountIds.length ? accountIds : undefined,
    };
    const buckets = existing ? (plan?.buckets ?? []).map((b) => (b.id === existing.id ? bucket : b)) : [...(plan?.buckets ?? []), bucket];
    setAllocation({ buckets, presetId: undefined });
    confirmed([`bucket:${bucket.id}`]);
    goBack();
  };

  return (
    <Screen footer={<Button title="Save bucket" onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit bucket' : 'New bucket',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this bucket?', 'Its share of your salary becomes unassigned.', () => {
                      setAllocation({ buckets: others, presetId: undefined });
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Row>
        <IconBubble icon={icon} color={color} size={52} />
        <T muted style={{ flex: 1 }}>
          {kind === 'save' ? 'Money you put aside' : 'Money you spend'}
        </T>
      </Row>
      <Field label="Name" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Emergency fund, Guilt free, Hajj fund"
          autoFocus={!existing}
        />
      </Field>
      <Field label="How much each month">
        <Segmented<BucketSource>
          value={source}
          onChange={switchSource}
          options={[
            { value: 'percent', label: '% of salary' },
            { value: 'amount', label: 'Amount' },
            { value: 'grid', label: 'Year grid' },
            { value: 'goal', label: 'Goal' },
          ]}
        />
      </Field>
      {source === 'percent' ? (
        <Field
          label="Share of salary"
          hint={income > 0 && typedPercent ? `≈ ${formatMoney((income * typedPercent) / 100, base)} a month` : 'Add your monthly salary to see the amount.'}
        >
          <Input value={percent} onChangeText={(t) => setPercent(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" suffix={<T muted>%</T>} />
        </Field>
      ) : null}
      {source === 'amount' ? (
        <>
          <AmountField
            label="Amount per month"
            value={amount}
            onChange={setAmount}
            currency={amountCurrency}
            onCurrencyPress={() => setCurOpen(true)}
            hint={
              amountInBase == null
                ? typedAmount
                  ? `No exchange rate for ${amountCurrency} yet — it counts as 0 until rates load.`
                  : 'Any currency — tap the code to change it.'
                : `${amountCurrency !== base ? `= ${formatMoney(amountInBase, base)}` : ''}${amountCurrency !== base && income > 0 ? ' · ' : ''}${income > 0 ? `${Math.round((amountInBase / income) * 1000) / 10}% of your salary` : ''}` ||
                  'Any currency — tap the code to change it.'
            }
          />
          <CurrencySheet visible={curOpen} onClose={() => setCurOpen(false)} value={amountCurrency} onSelect={setAmountCurrency} />
        </>
      ) : null}
      {source === 'grid' ? (
        <T v="small" muted>
          Uses that month’s total from your year expense grid — for example all your living costs in one bucket.
        </T>
      ) : null}
      {source === 'goal' ? (
        <Field label="Follows the monthly contribution of" hint="Change the amount on the goal and this bucket follows.">
          {goals.length ? (
            <Row wrap>
              {goals.map((g) => (
                <Chip
                  key={g.id}
                  label={g.name}
                  icon={g.icon ?? 'flag-checkered'}
                  color={g.color}
                  active={goalId === g.id}
                  onPress={() => {
                    setGoalId(g.id);
                    if (!existing) {
                      // Borrow the goal's look so the bucket is recognisable at a glance.
                      setIcon(g.icon ?? 'flag-checkered');
                      setColor(g.color);
                      if (!name.trim()) setName(g.name);
                    }
                  }}
                />
              ))}
            </Row>
          ) : (
            <T v="small" muted>
              Add a goal first (Plan tab → Year plan).
            </T>
          )}
        </Field>
      ) : null}
      <Field label="Type" hint={kind === 'spend' ? 'Aim to stay under the amount.' : 'Aim to reach the amount.'}>
        <Segmented<BucketKind>
          value={kind}
          onChange={setKind}
          options={[
            { value: 'spend', label: 'Spend' },
            { value: 'save', label: 'Save' },
          ]}
        />
      </Field>

      <Field label="What counts toward it" hint="Spending in these counts as used. A specific category beats a whole group if both are picked in different buckets.">
        <Row wrap>
          {GROUPS.map((g) => (
            <Chip key={g.value} label={g.label} active={groups.includes(g.value)} onPress={() => setGroups(toggle(groups, g.value))} />
          ))}
        </Row>
        <Row wrap>
          {categoryIds.map((cid) => (
            <Chip
              key={cid}
              label={catMap.get(cid)?.name ?? 'Category'}
              icon="close"
              active
              color={catMap.get(cid)?.color}
              onPress={() => setCategoryIds(categoryIds.filter((x) => x !== cid))}
            />
          ))}
        </Row>
        <Button
          title={categoryIds.length ? `Categories (${categoryIds.length})` : 'Choose categories'}
          kind="secondary"
          small
          icon="shape"
          onPress={() => setPickCats(true)}
          style={{ alignSelf: 'flex-start' }}
        />
      </Field>
      <CategoryMultiSheet visible={pickCats} onClose={() => setPickCats(false)} selected={categoryIds} onChange={setCategoryIds} />

      {accounts.length ? (
        <Field label="Savings accounts (optional)" hint="Money you transfer into these accounts counts too. Use either this or categories for the same money, not both.">
          <Row wrap>
            {accounts.map((a) => (
              <Chip key={a.id} label={a.name} icon="wallet" color={a.color} active={accountIds.includes(a.id)} onPress={() => setAccountIds(toggle(accountIds, a.id))} />
            ))}
          </Row>
        </Field>
      ) : null}

      <Field label="Icon">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ICONS.map((i) => (
            <Chip key={i} label="" icon={i} active={icon === i} color={color} onPress={() => setIcon(i)} />
          ))}
        </ScrollView>
      </Field>
      <Field label="Colour">
        <Row wrap>
          {COLORS.map((col) => (
            <Chip key={col} label="●" color={col} active={color === col} onPress={() => setColor(col)} />
          ))}
        </Row>
      </Field>
    </Screen>
  );
}
