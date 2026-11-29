import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { currentMonth, daysInMonth, monthLabel } from '@/lib/dates';
import { categoryMap, live, summarizeMonth } from '@/lib/ledger';
import { formatMoney } from '@/lib/money';
import { useData, useLedger, useRates } from '@/state/derived';
import { Button, Card, Empty, Icon, IconBubble, ProgressBar, Row, Screen, SectionHeader, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const METHOD_NAME: Record<string, string> = {
  '50-30-20': '50/30/20 rule',
  'zero-based': 'Zero-based budget',
  envelope: 'Envelope budget',
  'pay-yourself-first': 'Pay yourself first',
};

const METHOD_TEXT: Record<string, string> = {
  '50-30-20': '50% needs · 30% wants · 20% savings & debt',
  'zero-based': 'Give every unit of income a job: income − budgets should be 0.',
  envelope: 'Each budget is an envelope. When it is empty, stop spending in that category.',
  'pay-yourself-first': 'Move your savings % out on payday; spend the rest freely.',
};

export default function Plan() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const base = data.settings.baseCurrency;
  const month = currentMonth();
  const s = useMemo(() => summarizeMonth(data, entries, month, rates), [data, entries, month, rates]);
  const cats = useMemo(() => categoryMap(data), [data]);
  const budgets = live(data.budgets).sort((a, b) => (cats.get(a.categoryId)?.name ?? '').localeCompare(cats.get(b.categoryId)?.name ?? ''));
  const goals = live(data.goals);
  const budgetTotal = budgets.reduce((a, b) => a + b.amount, 0);
  const day = new Date().getDate();
  const dim = daysInMonth(month);
  const method = data.settings.budgetMethod;

  const buckets = [
    { key: 'need', label: 'Needs', target: 50, color: c.info, value: s.byGroup.need },
    { key: 'want', label: 'Wants', target: 30, color: c.warn, value: s.byGroup.want },
    { key: 'savings', label: 'Savings & debt', target: 20, color: c.good, value: s.byGroup.savings + Math.max(0, s.net) },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Card onPress={() => router.push('/more')}>
          <Row between>
            <T v="label" color={c.primary}>
              {METHOD_NAME[method]}
            </T>
            <Icon name="cog" size={16} color={c.textFaint} />
          </Row>
          <T v="small" muted>
            {METHOD_TEXT[method]}
          </T>
        </Card>

        {method === '50-30-20' ? (
          <>
            <SectionHeader title={`50 / 30 / 20 · ${monthLabel(month, true)}`} />
            <Card style={{ gap: space.md }}>
              {s.income > 0 ? (
                buckets.map((b) => {
                  const pct = (b.value / s.income) * 100;
                  return (
                    <View key={b.key} style={{ gap: 4 }}>
                      <Row between>
                        <T>{b.label}</T>
                        <T v="small" muted>
                          {Math.round(pct)}% of income · target {b.target}%
                        </T>
                      </Row>
                      <ProgressBar value={pct / b.target} color={b.key !== 'savings' && pct > b.target ? c.danger : b.color} />
                      <T v="small" faint>
                        {formatMoney(b.value, base)} {b.key === 'savings' ? 'saved or put toward debt' : 'spent'}
                      </T>
                    </View>
                  );
                })
              ) : (
                <T v="small" muted>
                  Record this month’s income to see your 50/30/20 split.
                </T>
              )}
              <T v="small" faint>
                Each category is tagged Need, Want or Savings — change it in More › Categories.
              </T>
            </Card>
          </>
        ) : null}

        {method === 'zero-based' && s.income > 0 ? (
          <Card>
            <Row between>
              <T>Income − budgets</T>
              <T v="h3" color={Math.abs(s.income - budgetTotal) < 1 ? c.good : c.warn}>
                {formatMoney(s.income - budgetTotal, base)}
              </T>
            </Row>
            <T v="small" faint>
              {s.income - budgetTotal > 0 ? 'Assign the rest to a budget or savings goal.' : s.income - budgetTotal < 0 ? 'Budgets exceed income — trim some.' : 'Every unit has a job. 🎯'}
            </T>
          </Card>
        ) : null}

        {method === 'pay-yourself-first' && s.income > 0 ? (
          <Card>
            <T>Save first: {formatMoney((s.income * data.settings.savingsTargetPct) / 100, base)}</T>
            <ProgressBar value={Math.max(0, s.byGroup.savings + Math.max(0, s.net)) / ((s.income * data.settings.savingsTargetPct) / 100)} color={c.good} />
            <T v="small" faint>
              {data.settings.savingsTargetPct}% of {formatMoney(s.income, base)} income this month.
            </T>
          </Card>
        ) : null}

        <SectionHeader title={`Budgets · ${formatMoney(budgetTotal, base, { compact: true })}/month`} action="Add" onAction={() => router.push('/budget')} />
        {budgets.length === 0 ? (
          <Card>
            <Empty icon="target" title="No budgets yet" body="Set a monthly limit for categories like Food, Travel or Apps. You'll get a warning at 80% and 100%." action="Add a budget" onAction={() => router.push('/budget')} />
          </Card>
        ) : (
          budgets.map((b) => {
            const cat = cats.get(b.categoryId);
            const spent = s.byCategory.get(b.categoryId) ?? 0;
            const left = b.amount - spent;
            const perDay = left / Math.max(1, dim - day + 1);
            return (
              <Card key={b.id} onPress={() => router.push({ pathname: '/budget', params: { id: b.id } })}>
                <Row between>
                  <Row gap={space.sm}>
                    <IconBubble icon={cat?.icon ?? 'shape'} color={cat?.color ?? c.primary} size={32} />
                    <T v="h3">{cat?.name ?? 'Category'}</T>
                  </Row>
                  <T v="small" muted>
                    {formatMoney(spent, base, { compact: true })} / {formatMoney(b.amount, base, { compact: true })}
                  </T>
                </Row>
                <ProgressBar value={b.amount ? spent / b.amount : 0} />
                <T v="small" color={left < 0 ? c.danger : c.textMuted}>
                  {left >= 0 ? `${formatMoney(left, base)} left · ~${formatMoney(perDay, base, { compact: true })}/day` : `${formatMoney(-left, base)} over budget`}
                </T>
              </Card>
            );
          })
        )}

        <SectionHeader title="Savings goals" action="Add" onAction={() => router.push('/goal')} />
        {goals.length === 0 ? (
          <Card>
            <Empty icon="flag-checkered" title="No goals yet" body="Emergency fund, new phone, Umrah, wedding… give your savings a name and a date." action="Add a goal" onAction={() => router.push('/goal')} />
          </Card>
        ) : (
          goals.map((g) => (
            <Card key={g.id} onPress={() => router.push({ pathname: '/goal', params: { id: g.id } })}>
              <Row between>
                <T v="h3">{g.name}</T>
                <T v="small" muted>
                  {Math.round((g.saved / Math.max(1, g.target)) * 100)}%
                </T>
              </Row>
              <ProgressBar value={g.saved / Math.max(1, g.target)} color={g.color} />
              <T v="small" muted>
                {formatMoney(g.saved, g.currency)} of {formatMoney(g.target, g.currency)}
                {g.deadline ? ` · by ${g.deadline}` : ''}
              </T>
            </Card>
          ))
        )}
        <Button title="See all money tips" kind="ghost" icon="lightbulb-on" onPress={() => router.push('/tips')} />
      </Screen>
    </View>
  );
}
