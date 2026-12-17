import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView } from 'react-native';
import { ACCOUNT_COLORS } from '@/lib/defaults';
import { formatMoney, parseAmount } from '@/lib/money';
import type { GoalPriority } from '@/lib/types';
import { PRIORITY_LABEL } from '@/lib/yearplan';
import { useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconBubble, IconButton, Input, Row, Screen, Segmented, T } from '@/ui/components';
import { confirmed, celebrate } from '@/ui/motion';
import { goalReached } from '@/lib/motion';
import { confirm } from '@/ui/confirm';
import { AmountField, CurrencyField } from '@/ui/pickers';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const ICONS = [
  'flag-checkered',
  'airplane',
  'glass-cocktail',
  'laptop',
  'cellphone',
  'ring',
  'mosque',
  'car',
  'motorbike',
  'home',
  'school',
  'gift',
  'camera',
  'medical-bag',
  'baby-carriage',
  'dumbbell',
  'palm-tree',
  'music',
  'shield-check',
  'cash-multiple',
];

export default function GoalScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id?: string; name?: string; icon?: string; year?: string }>();
  const data = useData();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = params.id ? data.goals.find((g) => g.id === params.id) : undefined;
  const thisYear = new Date().getFullYear();
  const [name, setName] = useState(existing?.name ?? params.name ?? '');
  const [target, setTarget] = useState(existing ? String(existing.target) : '');
  const [saved, setSaved] = useState(existing ? String(existing.saved) : '0');
  const [add, setAdd] = useState('');
  const [monthly, setMonthly] = useState(existing?.monthly ? String(existing.monthly) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? data.settings.baseCurrency);
  const [year, setYear] = useState(existing?.year ?? (existing?.deadline ? Number(existing.deadline.slice(0, 4)) : Number(params.year) || thisYear));
  const [priority, setPriority] = useState<GoalPriority>(existing?.priority ?? 'want');
  const [icon, setIcon] = useState(existing?.icon ?? params.icon ?? 'flag-checkered');
  const [deadline, setDeadline] = useState(existing?.deadline ?? '');
  const [color, setColor] = useState(existing?.color ?? ACCOUNT_COLORS[data.goals.length % ACCOUNT_COLORS.length]);
  const [error, setError] = useState<string | null>(null);
  const years = [...new Set([thisYear, thisYear + 1, thisYear + 2, thisYear + 3, year])].sort();
  const monthsLeft = year < thisYear ? 0 : year === thisYear ? 12 - new Date().getMonth() : 12;
  const remaining = Math.max(0, (parseAmount(target) ?? 0) - (parseAmount(saved) ?? 0));
  const needed = monthsLeft > 0 && remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0;

  const save = () => {
    const t = parseAmount(target);
    if (!name.trim()) return setError('Give your goal a name.');
    if (!t || t <= 0) return setError('Enter how much money it needs.');
    const s = (parseAmount(saved) ?? 0) + (parseAmount(add) ?? 0);
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return setError('Use YYYY-MM-DD for the date.');
    const rid = existing?.id ?? newId();
    upsert('goals', {
      id: rid,
      name: name.trim(),
      target: t,
      saved: s,
      monthly: parseAmount(monthly) || undefined,
      currency,
      deadline: deadline || undefined,
      color,
      year,
      icon,
      priority,
    });
    confirmed([`goal:${rid}`]);
    // Peak: the save that takes a goal to its target is the high point of the whole plan.
    if (goalReached({ saved: existing?.saved ?? 0, target: existing?.target ?? t }, { saved: s, target: t }))
      celebrate('goal-reached', `${name.trim()} is fully funded. Well done.`);
    else useStore.getState().say('Goal saved.');
    goBack();
  };

  return (
    <Screen footer={<Button title="Save goal" onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit goal' : 'New goal',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete goal?', '', () => {
                      remove('goals', existing.id);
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
          Something you want to do or buy on top of covering your living costs.
        </T>
      </Row>
      <Field label="Goal" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Trip to the north, Friends' party, New laptop, Umrah"
        />
      </Field>
      <AmountField label={`Money needed in ${year}`} value={target} onChange={setTarget} currency={currency} />
      <CurrencyField value={currency} onChange={setCurrency} />
      <Field label="Which year?">
        <Row wrap>
          {years.map((y) => (
            <Chip key={y} label={String(y)} active={year === y} onPress={() => setYear(y)} />
          ))}
        </Row>
      </Field>
      <Field label="How important?" hint="Your income pays for goals in this order, after living costs.">
        <Segmented<GoalPriority>
          value={priority}
          onChange={setPriority}
          options={(Object.keys(PRIORITY_LABEL) as GoalPriority[]).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
        />
      </Field>
      <AmountField label="Saved so far" value={saved} onChange={setSaved} currency={currency} />
      <AmountField
        label="Monthly contribution (optional)"
        value={monthly}
        onChange={setMonthly}
        currency={currency}
        hint={
          needed
            ? `To have it all by December ${year} you would put aside ${formatMoney(needed, currency)} a month.`
            : 'What you plan to put toward it each month. The year plan shows where that gets you.'
        }
      />
      {needed ? (
        <Button title={`Use ${formatMoney(needed, currency)} a month`} kind="secondary" small onPress={() => setMonthly(String(needed))} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {existing ? <AmountField label="Add to savings now" value={add} onChange={setAdd} currency={currency} hint="Added to 'saved so far' when you save." /> : null}
      <Field label="Exact date (optional)" hint="YYYY-MM-DD — otherwise the end of the chosen year.">
        <Input value={deadline} onChangeText={setDeadline} placeholder={`${year}-06-30`} keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} />
      </Field>
      <Field label="Icon">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ICONS.map((i) => (
            <Chip key={i} label="" icon={i} active={icon === i} color={color} onPress={() => setIcon(i)} />
          ))}
        </ScrollView>
      </Field>
      <Field label="Colour">
        <Row wrap>
          {ACCOUNT_COLORS.map((col) => (
            <Chip key={col} label="●" color={col} active={color === col} onPress={() => setColor(col)} />
          ))}
        </Row>
      </Field>
    </Screen>
  );
}
