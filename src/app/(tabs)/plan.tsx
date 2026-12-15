import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { allocationView } from '@/lib/allocation';
import { currentMonth, daysInMonth, monthLabel } from '@/lib/dates';
import { categoryMap, live, summarizeMonth } from '@/lib/ledger';
import { pickStandout } from '@/lib/motion';
import { formatMoney } from '@/lib/money';
import { buildYearPlan } from '@/lib/yearplan';
import { useData, useLedger, useRates } from '@/state/derived';
import { StackedBar } from '@/ui/charts';
import { ExpandingFab } from '@/ui/ExpandingFab';
import { TabPage } from '@/ui/chrome';
import { Button, Card, Empty, Icon, IconBubble, ProgressBar, Row, Screen, SectionHeader, T } from '@/ui/components';
import { Stagger, Standout } from '@/ui/motion';
import { radius, space, useTheme } from '@/ui/theme';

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
  // Von Restorff: of all the budgets, only the one closest to (or past) its limit stands out, and only once it is at 85%.
  const hot = pickStandout(
    budgets.map((b) => (b.amount ? (s.byCategory.get(b.categoryId) ?? 0) / b.amount : 0)),
    0.85,
  );
  const view = useMemo(() => allocationView(data, entries, month, rates, s.income), [data, entries, month, rates, s.income]);
  const thisYear = new Date().getFullYear();
  const ypThis = useMemo(() => buildYearPlan({ data, entries, rates, year: thisYear }), [data, entries, rates, thisYear]);
  const ypNext = useMemo(() => buildYearPlan({ data, entries, rates, year: thisYear + 1 }), [data, entries, rates, thisYear]);
  // Near the end of the year, show next year when that is where the goals are.
  const yp = ypThis.monthsLeft <= 2 && ypThis.goals.length === 0 && ypNext.goals.length > 0 ? ypNext : ypThis;
  const year = yp.year;
  const hasYearPlan = yp.survival.yearly > 0 || yp.goals.length > 0;
  const money = (v: number, compact = false) => formatMoney(v, base, { compact });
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
    <TabPage index={3}>
      <View style={{ flex: 1 }}>
        <Screen title="Plan" subtitle="Where your money is meant to go">
          {!view ? (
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
          ) : null}

          {method === '50-30-20' && !view ? (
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
                  Each category is tagged Need, Want or Savings — change it from the menu › Categories.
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
                {s.income - budgetTotal > 0
                  ? 'Assign the rest to a budget or savings goal.'
                  : s.income - budgetTotal < 0
                    ? 'Budgets exceed income — trim some.'
                    : 'Every unit has a job. 🎯'}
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

          {view ? (
            <>
              <SectionHeader title={`Salary split · ${monthLabel(month, true)}`} action="Edit" onAction={() => router.push('/allocation')} />
              <Card style={{ gap: space.md }}>
                <Row between>
                  <T v="small" muted>
                    {data.allocation?.base === 'actual' ? 'Based on income received this month' : 'Based on your monthly salary'}
                  </T>
                  <T v="h3">{money(view.income)}</T>
                </Row>
                {view.income <= 0 ? <Button title="Enter your salary" kind="secondary" small icon="cash-plus" onPress={() => router.push('/allocation')} /> : null}
                <StackedBar segments={view.rows.map((r) => ({ id: r.bucket.id, value: r.planned, color: r.bucket.color }))} height={16} />
                {view.rows.map((r) => (
                  <View key={r.bucket.id} style={{ gap: 6 }}>
                    <Row between>
                      <Row gap={space.sm} style={{ flex: 1 }}>
                        <IconBubble icon={r.bucket.icon} color={r.bucket.color} size={32} />
                        <View style={{ flex: 1 }}>
                          <T bold numberOfLines={1}>
                            {r.bucket.name}
                          </T>
                          <T v="small" faint>
                            {Math.round(r.sharePct * 10) / 10}%
                          </T>
                        </View>
                      </Row>
                      <View style={{ alignItems: 'flex-end' }}>
                        <T v="money">{money(r.planned)}</T>
                        <T v="small" muted>
                          {r.bucket.kind === 'save' ? 'put aside' : 'spent'} {money(r.actual, true)}
                        </T>
                      </View>
                    </Row>
                    <ProgressBar value={r.ratio} color={r.bucket.kind === 'save' ? (r.ratio >= 1 ? c.good : r.bucket.color) : undefined} />
                  </View>
                ))}
                {view.unassigned > 0 ? (
                  <T v="small" faint>
                    {money(view.unassigned)} of spending this month isn’t in any bucket.
                  </T>
                ) : null}
                {view.allPercent && Math.abs(view.totalPct - 100) >= 0.001 ? (
                  <T v="small" color={c.danger}>
                    Your buckets add up to {view.totalPct}%, not 100%.
                  </T>
                ) : null}
                {view.missingRates.length ? (
                  <T v="small" color={c.warn}>
                    No exchange rate for {view.missingRates.join(', ')} yet, so those buckets count as 0 until rates load.
                  </T>
                ) : null}
                {!view.allPercent && view.income > 0 && Math.abs(view.remaining) >= 0.5 ? (
                  <T v="small" color={view.remaining > 0 ? c.warn : c.danger}>
                    {view.remaining > 0 ? `${money(view.remaining)} of your salary has no job yet.` : `Planned ${money(-view.remaining)} more than you earn.`}
                  </T>
                ) : null}
              </Card>
            </>
          ) : (
            <>
              <SectionHeader title="Salary split" />
              <Card>
                <Empty
                  icon="chart-donut"
                  title="Split your salary into buckets"
                  body="Decide up front how much goes to essentials, fun, emergency fund and investing — e.g. 55 / 5 / 10 / 15 / 15. Pick a ready-made split or build your own."
                  action="Choose a split"
                  onAction={() => router.push('/allocation')}
                />
              </Card>
            </>
          )}

          <SectionHeader title={`Year plan · ${year}`} action="Open" onAction={() => router.push({ pathname: '/year-plan', params: { year: String(year) } })} />
          {hasYearPlan ? (
            <Card onPress={() => router.push({ pathname: '/year-plan', params: { year: String(year) } })} style={{ gap: space.md }}>
              <Row between>
                <View>
                  <T v="small" muted>
                    To survive
                  </T>
                  <T v="h2">{money(yp.survival.yearly)}</T>
                  <T v="small" faint>
                    {money(yp.survival.monthly)} a month
                  </T>
                </View>
                {yp.goals.length ? (
                  <View style={{ alignItems: 'flex-end' }}>
                    <T v="small" muted>
                      + {yp.goals.length} goal{yp.goals.length === 1 ? '' : 's'}
                    </T>
                    <T v="h2">{money(yp.goalsTotal, true)}</T>
                    <T v="small" faint>
                      total {money(yp.totalNeeded, true)}
                    </T>
                  </View>
                ) : null}
              </Row>
              <StackedBar
                segments={[{ id: 'survive', value: yp.survival.yearly, color: c.primary }, ...yp.goals.map((g) => ({ id: g.goal.id, value: g.need, color: g.goal.color }))]}
                marker={yp.expectedYearly > 0 ? { at: yp.expectedYearly, color: c.text } : undefined}
                height={14}
              />
              <T v="small" color={yp.expectedYearly <= 0 ? c.textMuted : yp.surplus >= 0 ? c.good : c.danger}>
                {yp.expectedYearly <= 0
                  ? 'Add your monthly salary to compare.'
                  : yp.surplus >= 0
                    ? `${money(yp.surplus)} left over after living costs and goals`
                    : `${money(-yp.surplus)} short of your income`}
              </T>
            </Card>
          ) : (
            <Card>
              <Empty
                icon="flag-checkered"
                title="Plan your year"
                body="Work out what a year of living costs, then add goals on top — travel, a party, a gadget — and see if your income covers it all."
                action="Start the year plan"
                onAction={() => router.push({ pathname: '/year-plan', params: { year: String(year) } })}
              />
            </Card>
          )}
          <Row>
            <Button style={{ flex: 1 }} title="Year budget grid" kind="secondary" small icon="table-edit" onPress={() => router.push('/year-budget')} />
            <Button
              style={{ flex: 1 }}
              title="Add a goal"
              kind="secondary"
              small
              icon="flag-plus"
              onPress={() => router.push({ pathname: '/goal', params: { year: String(year) } })}
            />
          </Row>

          <SectionHeader title={`Budgets · ${formatMoney(budgetTotal, base, { compact: true })}/month`} action="Add" onAction={() => router.push('/budget')} />
          {budgets.length === 0 ? (
            <Card>
              <Empty
                icon="target"
                title="No budgets yet"
                body="Set a monthly limit for categories like Food, Travel or Apps. You'll get a warning at 80% and 100%."
                action="Add a budget"
                onAction={() => router.push('/budget')}
              />
            </Card>
          ) : (
            budgets.map((b, bi) => {
              const cat = cats.get(b.categoryId);
              const spent = s.byCategory.get(b.categoryId) ?? 0;
              const left = b.amount - spent;
              const perDay = left / Math.max(1, dim - day + 1);
              return (
                <Stagger key={b.id} index={bi} count={budgets.length} seenKey={`plan:b:${b.id}`}>
                  <Standout active={bi === hot} radius={radius.lg}>
                    <Card onPress={() => router.push({ pathname: '/budget', params: { id: b.id } })}>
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
                  </Standout>
                </Stagger>
              );
            })
          )}

          <Button title="See all money tips" kind="ghost" icon="lightbulb-on" onPress={() => router.push('/tips')} />
        </Screen>
        <ExpandingFab
          actions={[
            { id: 'goal', icon: 'flag-plus', label: 'Add a goal', onPress: () => router.push({ pathname: '/goal', params: { year: String(new Date().getFullYear()) } }) },
            { id: 'budget', icon: 'target', label: 'Set a budget', onPress: () => router.push('/budget') },
            { id: 'bucket', icon: 'chart-donut', label: 'Add a bucket', onPress: () => router.push('/bucket') },
          ]}
        />
      </View>
    </TabPage>
  );
}
