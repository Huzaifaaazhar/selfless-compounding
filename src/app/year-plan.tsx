import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { monthLabel } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import type { SurvivalMode } from '@/lib/types';
import { PRIORITY_LABEL, buildYearPlan, type GoalRow } from '@/lib/yearplan';
import { useData, useLedger, useRates } from '@/state/derived';
import { useStore } from '@/state/store';
import { StackedBar } from '@/ui/charts';
import { Button, Card, Chip, Divider, IconBubble, IconButton, ProgressBar, Row, Screen, SectionHeader, Segmented, T } from '@/ui/components';
import { Pulse } from '@/ui/motion';
import { AmountField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

const MODES: { value: SurvivalMode; label: string }[] = [
  { value: 'manual', label: 'Type it' },
  { value: 'essentials', label: 'Essentials' },
  { value: 'all', label: 'Spending' },
  { value: 'plan', label: 'Year grid' },
];

const MODE_HELP: Record<SurvivalMode, string> = {
  manual: 'Type what you spend in a normal month.',
  essentials: 'Average of your essentials (needs) over the last 3 months.',
  all: 'Average of all your spending on needs and wants over the last 3 months — not savings.',
  plan: 'The exact total of your 12-month expense grid, so rent rises and yearly fees are included.',
};

const IDEAS: [string, string][] = [
  ['Travel', 'airplane'],
  ['Party', 'glass-cocktail'],
  ['Gadget', 'laptop'],
  ['Wedding', 'ring'],
  ['Umrah / Hajj', 'mosque'],
  ['Car', 'car'],
  ['Home', 'home'],
  ['Education', 'school'],
];

export default function YearPlanScreen() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const updateSettings = useStore((s) => s.updateSettings);
  const base = data.settings.baseCurrency;
  const params = useLocalSearchParams<{ year?: string }>();
  const [year, setYear] = useState(Number(params.year) || new Date().getFullYear());
  const [manual, setManual] = useState(data.settings.survivalManual ? String(data.settings.survivalManual) : '');
  const [income, setIncome] = useState(data.settings.monthlyIncome ? String(data.settings.monthlyIncome) : '');
  const mode = data.settings.survivalMode ?? 'manual';
  const plan = useMemo(() => buildYearPlan({ data, entries, rates, year }), [data, entries, rates, year]);
  const money = (v: number, compact = false) => formatMoney(v, base, { compact });

  const statusText = (r: GoalRow) =>
    r.status === 'covered' ? 'Covered by your income' : r.status === 'partial' ? `Income covers ${money(r.funded, true)} of it` : 'Not covered by your income yet';
  const statusColor = (r: GoalRow) => (r.status === 'covered' ? c.good : r.status === 'partial' ? c.warn : c.danger);

  const segments = [{ id: 'survive', value: plan.survival.yearly, color: c.primary }, ...plan.goals.map((g) => ({ id: g.goal.id, value: g.need, color: g.goal.color }))];

  return (
    <Screen title="Year plan">
      <Row between>
        <Row gap={0}>
          <IconButton icon="chevron-left" onPress={() => setYear(year - 1)} label="Previous year" />
          <T v="h1">{year}</T>
          <IconButton icon="chevron-right" onPress={() => setYear(year + 1)} label="Next year" />
        </Row>
        <Button title="Year grid" icon="table-edit" kind="secondary" small onPress={() => router.push('/year-budget')} />
      </Row>

      {plan.monthsLeft > 0 && plan.monthsLeft <= 2 ? (
        <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
          <T v="small">
            Only {plan.monthsLeft} month{plan.monthsLeft === 1 ? '' : 's'} left in {year}. Planning ahead?
          </T>
          <Button title={`Plan ${year + 1}`} small kind="secondary" icon="calendar-arrow-right" onPress={() => setYear(year + 1)} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      <Card style={{ gap: space.md }}>
        <T v="label" color={c.primary}>
          1 · What it costs to survive
        </T>
        <Segmented<SurvivalMode> value={mode} onChange={(v) => updateSettings({ survivalMode: v })} options={MODES} />
        <T v="small" muted>
          {MODE_HELP[mode]}
        </T>
        {mode === 'manual' ? (
          <AmountField
            label="Monthly expenses"
            value={manual}
            onChange={(t) => {
              setManual(t);
              const v = parseAmount(t);
              updateSettings({ survivalManual: v && v > 0 ? v : undefined });
            }}
            currency={base}
          />
        ) : mode === 'plan' ? (
          <Button title="Open the year grid" kind="secondary" small icon="table-edit" onPress={() => router.push('/year-budget')} />
        ) : (
          <T v="small" faint>
            {plan.survival.basedOnMonths
              ? `Based on ${plan.survival.basedOnMonths} month${plan.survival.basedOnMonths === 1 ? '' : 's'} of your entries.`
              : 'Record some expenses first, or type the amount instead.'}
          </T>
        )}
        <Divider />
        <Row between>
          <T muted>{mode === 'plan' ? 'Sum of 12 months' : `${money(plan.survival.monthly)} × 12`}</T>
          <T v="h2">{money(plan.survival.yearly)}</T>
        </Row>
        <T v="small" muted>
          {plan.survival.yearly > 0
            ? `Earn at least this much in ${year} just to cover your living costs. Everything above it is a bonus.`
            : 'Enter your monthly expenses to see how much you must earn in a year to survive.'}
        </T>
      </Card>

      <Card style={{ gap: space.md }}>
        <T v="label" color={c.primary}>
          2 · What you earn
        </T>
        <AmountField
          label="Monthly salary / income"
          value={income}
          onChange={(t) => {
            setIncome(t);
            const v = parseAmount(t);
            updateSettings({ monthlyIncome: v && v > 0 ? v : undefined });
          }}
          currency={base}
          hint={plan.expectedSource === 'average' ? 'Not set — using the average of your last 3 months.' : undefined}
        />
        <Row between>
          <T muted>Expected in {year}</T>
          <T v="h3">{plan.expectedYearly ? money(plan.expectedYearly) : '—'}</T>
        </Row>
        {year === new Date().getFullYear() && plan.expectedYearly > 0 ? (
          <>
            <ProgressBar value={plan.earnedSoFar / plan.expectedYearly} color={c.good} />
            <T v="small" muted>
              Earned so far this year: {money(plan.earnedSoFar)} ({Math.round((plan.earnedSoFar / plan.expectedYearly) * 100)}%)
            </T>
          </>
        ) : null}
      </Card>

      <SectionHeader title={`3 · Your goals for ${year}`} action="Add" onAction={() => router.push({ pathname: '/goal', params: { year: String(year) } })} />
      <T v="small" muted>
        Anything beyond surviving is a plus — write down what it’s for and how much of the year’s money it needs.
      </T>
      {plan.goals.map((r) => (
        <Pulse key={r.goal.id} id={`goal:${r.goal.id}`}>
          <Card onPress={() => router.push({ pathname: '/goal', params: { id: r.goal.id } })}>
            <Row between>
              <Row gap={space.md} style={{ flex: 1 }}>
                <IconBubble icon={r.goal.icon ?? 'flag-checkered'} color={r.goal.color} size={38} />
                <View style={{ flex: 1 }}>
                  <T v="h3" numberOfLines={1}>
                    {r.goal.name}
                  </T>
                  <T v="small" faint>
                    {PRIORITY_LABEL[r.goal.priority ?? 'want']}
                  </T>
                </View>
              </Row>
              <T v="money">{money(r.need)}</T>
            </Row>
            {r.saved > 0 ? <ProgressBar value={r.saved / Math.max(1, r.need)} color={r.goal.color} /> : null}
            <T v="small" muted>
              {r.saved > 0 ? `Saved ${money(r.saved, true)} of ${money(r.need, true)}` : 'Nothing saved yet'}
              {r.remaining > 0 && plan.monthsLeft > 0 && r.monthly === 0
                ? ` · put aside ${money(r.monthlyNeeded)} a month for the ${plan.monthsLeft} month${plan.monthsLeft === 1 ? '' : 's'} left`
                : ''}
            </T>
            {r.monthly > 0 ? (
              <View style={{ gap: 2 }}>
                <T v="small" color={r.onTrack ? c.good : c.warn}>
                  At {money(r.monthly)} a month you’ll have {money(r.projected)} by December {year}
                  {r.onTrack ? ' — on track.' : ` — ${money(r.shortBy)} short.`}
                </T>
                {!r.onTrack && r.monthsToTarget != null && r.etaMonth ? (
                  <T v="small" muted>
                    At that pace you’d reach it in {r.monthsToTarget} months ({monthLabel(r.etaMonth, true)}), or put aside {money(r.monthlyNeeded)} a month to make {year}.
                  </T>
                ) : null}
              </View>
            ) : plan.expectedYearly > 0 ? (
              <T v="small" color={statusColor(r)}>
                {statusText(r)}
              </T>
            ) : null}
          </Card>
        </Pulse>
      ))}
      <Row wrap>
        {IDEAS.map(([label, icon]) => (
          <Chip key={label} label={label} icon={icon} onPress={() => router.push({ pathname: '/goal', params: { name: label, icon, year: String(year) } })} />
        ))}
      </Row>

      {plan.incomeMonthly > 0 ? (
        <>
          <SectionHeader title="Your monthly picture" />
          <Card style={{ gap: space.sm }}>
            <Row between>
              <T>Salary</T>
              <T v="money">{money(plan.incomeMonthly)}</T>
            </Row>
            <Row between>
              <T>Living costs</T>
              <T v="money" color={c.expense}>
                −{money(plan.survival.monthly)}
              </T>
            </Row>
            {plan.goals
              .filter((r) => r.monthly > 0)
              .map((r) => (
                <Row key={r.goal.id} between>
                  <T numberOfLines={1} style={{ flex: 1 }}>
                    {r.goal.name}
                  </T>
                  <T v="money" color={c.expense}>
                    −{money(r.monthly)}
                  </T>
                </Row>
              ))}
            <Divider />
            <Row between>
              <T bold color={plan.leftMonthly >= -0.5 ? c.good : c.danger}>
                {plan.leftMonthly >= -0.5 ? 'Left each month' : 'Over by'}
              </T>
              <T v="h3" color={plan.leftMonthly >= -0.5 ? c.good : c.danger}>
                {money(Math.abs(plan.leftMonthly))}
              </T>
            </Row>
            {plan.extraIncomeNeeded > 0.5 ? (
              <T v="small" muted>
                To have every goal by December {year} you would need about {money(plan.extraIncomeNeeded)} more income a month — or give the bigger goals more time.
              </T>
            ) : null}
          </Card>
        </>
      ) : null}

      <SectionHeader title="The full picture" />
      <Card style={{ gap: space.md }}>
        <StackedBar segments={segments} marker={plan.expectedYearly > 0 ? { at: plan.expectedYearly, color: c.text } : undefined} height={18} />
        <Row wrap gap={space.md}>
          <Row gap={6}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.primary }} />
            <T v="small" muted>
              Survive
            </T>
          </Row>
          {plan.goals.map((g) => (
            <Row key={g.goal.id} gap={6}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: g.goal.color }} />
              <T v="small" muted>
                {g.goal.name}
              </T>
            </Row>
          ))}
          {plan.expectedYearly > 0 ? (
            <Row gap={6}>
              <View style={{ width: 3, height: 12, backgroundColor: c.text }} />
              <T v="small" muted>
                Your income
              </T>
            </Row>
          ) : null}
        </Row>
        <Divider />
        <Row between>
          <T>Living costs</T>
          <T v="money">{money(plan.survival.yearly)}</T>
        </Row>
        <Row between>
          <T>Goals</T>
          <T v="money">{money(plan.goalsTotal)}</T>
        </Row>
        <Row between>
          <T bold>Total needed</T>
          <T v="h3">{money(plan.totalNeeded)}</T>
        </Row>
        <T v="small" muted>
          That is {money(plan.requiredMonthly)} a month of income.
        </T>
        <Divider />
        {plan.expectedYearly > 0 ? (
          <>
            <Row between>
              <T>Expected income</T>
              <T v="money">{money(plan.expectedYearly)}</T>
            </Row>
            <Row between>
              <T bold color={plan.surplus >= 0 ? c.good : c.danger}>
                {plan.surplus >= 0 ? 'Left over' : 'Short by'}
              </T>
              <T v="h2" color={plan.surplus >= 0 ? c.good : c.danger}>
                {money(Math.abs(plan.surplus))}
              </T>
            </Row>
            <T v="small" muted>
              {plan.surplus >= 0
                ? plan.goals.length
                  ? 'Your income covers living costs and every goal, with room for more.'
                  : 'Room for goals — what would you like this extra money to do?'
                : plan.survivalCovered
                  ? `Add ${money(-plan.surplus / 12)} a month to your income, or trim or reprioritise a goal.`
                  : 'Your income does not even cover living costs yet. Increase income or cut costs first.'}
            </T>
          </>
        ) : (
          <T v="small" muted>
            Enter your monthly salary above to see whether it covers all this.
          </T>
        )}
      </Card>
    </Screen>
  );
}
