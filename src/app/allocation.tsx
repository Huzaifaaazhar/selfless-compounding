import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ROUNDING_STEPS, plannedDetail, sourceOf, totalPercent } from '@/lib/allocation';
import { currentMonth } from '@/lib/dates';
import { summarizeMonth } from '@/lib/ledger';
import { formatMoney, parseAmount } from '@/lib/money';
import { ALLOCATION_PRESETS, type AllocationPreset } from '@/lib/presets';
import { useData, useLedger, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { StackedBar } from '@/ui/charts';
import { Button, Card, Chip, Icon, IconBubble, Input, MoreOptions, Row, Screen, SectionHeader, Segmented, T, Toggle } from '@/ui/components';
import { Pulse, celebrate } from '@/ui/motion';
import { fullyPlanned } from '@/lib/motion';
import { confirm } from '@/ui/confirm';
import { AmountField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

/** Percent box that keeps what you typed ("12.") until you leave it. Remounted via `key` when the value changes from outside. */
function PercentInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <Input
      value={text}
      onChangeText={(t) => {
        const clean = t.replace(/[^\d.,]/g, '');
        setText(clean);
        const n = parseAmount(clean);
        onChange(n && n > 0 ? n : 0);
      }}
      keyboardType="decimal-pad"
      suffix={<T muted>%</T>}
      style={{ paddingVertical: 8, fontSize: 15 }}
    />
  );
}

export default function AllocationScreen() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const base = data.settings.baseCurrency;
  const plan = data.allocation;
  const buckets = useMemo(() => plan?.buckets ?? [], [plan]);
  const setAllocation = useStore((s) => s.setAllocation);
  const updateSettings = useStore((s) => s.updateSettings);
  const [income, setIncome] = useState(data.settings.monthlyIncome ? String(data.settings.monthlyIncome) : '');
  const [rev, setRev] = useState(0); // bumped when percentages change from outside the inputs

  const monthIncome = useMemo(() => summarizeMonth(data, entries, currentMonth(), rates).income, [data, entries, rates]);
  const incomeBase = plan?.base === 'actual' ? monthIncome : (data.settings.monthlyIncome ?? 0);
  const rounding = plan?.rounding ?? 1;
  const absorb = plan?.absorb ?? true;
  const detail = useMemo(() => plannedDetail(data, buckets, incomeBase, currentMonth(), rates, { rounding, absorb }), [data, buckets, incomeBase, rates, rounding, absorb]);
  const amounts = detail.amounts;
  const allPercent = buckets.every((b) => sourceOf(b) === 'percent');
  const allocated = amounts.reduce((a, v) => a + v, 0);
  const unassigned = Math.round((incomeBase - allocated) * 100) / 100;
  // Peak: the moment the last unassigned rupee is given a job.
  const prevUnassigned = useRef<number | null>(null);
  useEffect(() => {
    const before = prevUnassigned.current;
    prevUnassigned.current = unassigned;
    if (before !== null && fullyPlanned(before, unassigned, incomeBase)) celebrate('fully-planned', 'Every rupee has a job.');
  }, [unassigned, incomeBase]);
  const total = totalPercent(buckets);
  const remaining = Math.round((100 - total) * 1000) / 1000;
  const largest = buckets.reduce<number>((best, b, i) => (b.percent > (buckets[best]?.percent ?? -1) ? i : best), 0);

  const setPercent = (id: string, percent: number) => setAllocation({ buckets: buckets.map((b) => (b.id === id ? { ...b, percent } : b)), presetId: undefined });
  const apply = (p: AllocationPreset) => {
    const run = () => {
      setAllocation({ presetId: p.id, buckets: p.buckets.map((b) => ({ ...b, id: newId() })) });
      setRev((r) => r + 1);
    };
    if (buckets.length) confirm('Switch to this split?', 'Your current buckets will be replaced.', run, 'Switch');
    else run();
  };
  const fixRemaining = () => {
    if (!buckets.length) return;
    setAllocation({ buckets: buckets.map((b, i) => (i === largest ? { ...b, percent: Math.max(0, Math.round((b.percent + remaining) * 1000) / 1000) } : b)) });
    setRev((r) => r + 1);
  };

  const presetCard = (p: AllocationPreset) => {
    const active = plan?.presetId === p.id;
    return (
      <Card key={p.id} onPress={() => apply(p)} style={active ? { borderColor: c.primary, borderWidth: 2 } : undefined}>
        <Row between>
          <T v="h3">{p.name}</T>
          {active ? (
            <Icon name="check-circle" color={c.primary} />
          ) : (
            <T v="small" muted>
              {p.summary}
            </T>
          )}
        </Row>
        <StackedBar segments={p.buckets.map((b, i) => ({ id: String(i), value: b.percent, color: b.color }))} height={10} />
        <T v="small" muted>
          {p.description}
        </T>
      </Card>
    );
  };

  return (
    <Screen title="Salary split">
      <Card>
        <AmountField
          big
          label="Monthly salary"
          value={income}
          onChange={(t) => {
            setIncome(t);
            const v = parseAmount(t);
            updateSettings({ monthlyIncome: v && v > 0 ? v : undefined });
          }}
          currency={base}
          hint="A bucket can be a percentage of this, or an amount in any currency."
        />
        {plan ? (
          <Segmented
            value={plan.base}
            onChange={(v) => setAllocation({ base: v })}
            options={[
              { value: 'salary', label: 'My salary' },
              { value: 'actual', label: 'Received this month' },
            ]}
          />
        ) : null}
        {plan?.base === 'actual' ? (
          <T v="small" muted>
            This month you’ve received {formatMoney(monthIncome, base)}. Buckets follow that amount instead of your salary.
          </T>
        ) : null}
      </Card>

      {buckets.length ? (
        <>
          <SectionHeader title="Your split" />
          <Card style={{ gap: space.md }}>
            <StackedBar segments={buckets.map((b, i) => ({ id: b.id, value: incomeBase > 0 ? amounts[i] : b.percent, color: b.color }))} height={16} />
            {buckets.map((b, i) => (
              <Pulse key={`${b.id}:${rev}`} id={`bucket:${b.id}`}>
                <Row gap={space.md}>
                  <Pressable
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }}
                    onPress={() => router.push({ pathname: '/bucket', params: { id: b.id } })}
                  >
                    <IconBubble icon={b.icon} color={b.color} size={36} />
                    <View style={{ flex: 1 }}>
                      <T numberOfLines={1} bold>
                        {b.name}
                      </T>
                      <T v="small" muted numberOfLines={1}>
                        {(incomeBase > 0 ? formatMoney(amounts[i], base) : b.kind === 'save' ? 'saves' : 'spends') +
                          (sourceOf(b) === 'amount' && b.amountCurrency && b.amountCurrency !== base ? ` (${formatMoney(b.amount ?? 0, b.amountCurrency)})` : '')}
                      </T>
                    </View>
                  </Pressable>
                  {sourceOf(b) === 'percent' ? (
                    <View style={{ width: 104 }}>
                      <PercentInput value={b.percent} onChange={(v) => setPercent(b.id, v)} />
                    </View>
                  ) : (
                    <Pressable onPress={() => router.push({ pathname: '/bucket', params: { id: b.id } })} style={{ width: 104, alignItems: 'flex-end' }}>
                      <T v="small" color={c.primary} bold>
                        {sourceOf(b) === 'amount' ? 'Amount' : sourceOf(b) === 'grid' ? 'Year grid' : 'Goal'}
                      </T>
                      <T v="small" faint>
                        {incomeBase > 0 ? `${Math.round((amounts[i] / incomeBase) * 1000) / 10}%` : ''}
                      </T>
                    </Pressable>
                  )}
                </Row>
              </Pulse>
            ))}
            {allPercent ? (
              <>
                <Row between>
                  <T v="small" muted>
                    Total
                  </T>
                  <T v="h3" color={Math.abs(remaining) < 0.001 ? c.good : c.danger}>
                    {total}%{incomeBase > 0 ? ` · ${formatMoney(allocated, base)}` : ''}
                  </T>
                </Row>
                {Math.abs(remaining) >= 0.001 ? (
                  <View style={{ gap: space.sm }}>
                    <T v="small" color={c.danger}>
                      {remaining > 0 ? `${remaining}% is not assigned yet.` : `${-remaining}% too much — percentages should add up to 100.`}
                    </T>
                    <Button
                      title={`${remaining > 0 ? 'Add' : 'Take'} ${Math.abs(remaining)}% ${remaining > 0 ? 'to' : 'from'} ${buckets[largest].name}`}
                      kind="secondary"
                      small
                      onPress={fixRemaining}
                    />
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <Row between>
                  <T v="small" muted>
                    Given a job
                  </T>
                  <T v="money">{formatMoney(allocated, base)}</T>
                </Row>
                <Row between>
                  <T bold color={Math.abs(unassigned) < 0.5 ? c.good : unassigned > 0 ? c.warn : c.danger}>
                    {unassigned < -0.5 ? 'Over by' : 'Unassigned'}
                  </T>
                  <T v="h3" color={Math.abs(unassigned) < 0.5 ? c.good : unassigned > 0 ? c.warn : c.danger}>
                    {formatMoney(Math.abs(unassigned), base)}
                  </T>
                </Row>
                <T v="small" faint>
                  {Math.abs(unassigned) < 0.5
                    ? 'Every rupee of your salary has a purpose.'
                    : unassigned > 0
                      ? 'Add a bucket or raise one to use the rest.'
                      : 'You have planned more than you earn.'}
                </T>
              </>
            )}
            {detail.missing.length ? (
              <T v="small" color={c.warn}>
                No exchange rate for {detail.missing.join(', ')} yet, so those buckets count as 0 until rates load (open the app online once).
              </T>
            ) : null}
            <Button title="Add your own bucket" kind="ghost" icon="plus" small onPress={() => router.push('/bucket')} />
          </Card>
        </>
      ) : null}

      <SectionHeader title={buckets.length ? 'Switch to another split' : 'Pick a split to start'} />
      {ALLOCATION_PRESETS.slice(0, 3).map(presetCard)}
      {ALLOCATION_PRESETS.length > 3 ? <MoreOptions label={`${ALLOCATION_PRESETS.length - 3} more splits`}>{ALLOCATION_PRESETS.slice(3).map(presetCard)}</MoreOptions> : null}
      {!buckets.length ? <Button title="Start from scratch" kind="secondary" icon="plus" onPress={() => router.push('/bucket')} /> : null}

      {buckets.length ? (
        <>
          <SectionHeader title="Rounding" />
          <Card>
            <T v="small" muted>
              Round every bucket to the nearest…
            </T>
            <Row wrap>
              {ROUNDING_STEPS.map((s) => (
                <Chip key={s} label={s === 0 ? 'Exact' : String(s)} active={rounding === s} onPress={() => setAllocation({ rounding: s })} />
              ))}
            </Row>
            <Toggle
              value={absorb}
              onChange={(v) => setAllocation({ absorb: v })}
              label="Make the total match my salary exactly"
              hint="The largest bucket takes up any rounding difference, so nothing goes missing."
            />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
