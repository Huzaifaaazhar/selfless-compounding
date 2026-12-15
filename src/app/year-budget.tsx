import { router } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatMoney, parseAmount } from '@/lib/money';
import type { PlanLine } from '@/lib/types';
import { MONTH_SHORT, actualByMonth, adjustMonths, buildMonths, lineTotal, monthTotals, planLinesFor, suggestLinesFromHistory, yearTotal, type AdjustOp } from '@/lib/yearplan';
import { useData, useLedger, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Chip, Empty, Icon, IconButton, Input, Row, Screen, Segmented, Sheet, T, Toggle } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { cell } from '@/ui/format';
import { space, useTheme } from '@/ui/theme';

const NAME_W = 118;
const COL_W = 76;
const ROW_H = 46;
const HEAD_H = 34;

const months12 = (l: PlanLine) => Array.from({ length: 12 }, (_, i) => l.months[i] ?? 0);

export default function YearBudget() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const upsert = useStore((s) => s.upsert);
  const updateSettings = useStore((s) => s.updateSettings);
  const base = data.settings.baseCurrency;
  const thisYear = new Date().getFullYear();
  const curIdx = new Date().getMonth();
  const [year, setYear] = useState(thisYear);
  const gridRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolledOnce = useRef(false);
  const [cellSel, setCellSel] = useState<{ id: string; month: number } | null>(null);
  const [lineSel, setLineSel] = useState<string | null>(null);

  const lines = useMemo(() => planLinesFor(data, year), [data, year]);
  const prevLines = useMemo(() => planLinesFor(data, year - 1), [data, year]);
  const totals = useMemo(() => monthTotals(lines, base), [lines, base]);
  const total = yearTotal(lines, base);
  const actual = useMemo(() => actualByMonth(data, entries, rates, year), [data, entries, rates, year]);
  const suggestions = useMemo(() => (lines.length ? [] : suggestLinesFromHistory(data, entries, rates)), [lines.length, data, entries, rates]);
  const salary = data.settings.monthlyIncome;
  const highlight = (i: number) => year === thisYear && i === curIdx;
  const border = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } as const;

  const startFromHistory = () =>
    suggestions.forEach((s, i) => upsert('planLines', { id: newId(), year, name: s.name, categoryId: s.categoryId, months: buildMonths('monthly', s.monthly, { currency: base }), sort: i }));
  const copyPrevious = () =>
    prevLines.forEach((l, i) => upsert('planLines', { id: newId(), year, name: l.name, categoryId: l.categoryId, months: months12(l), sort: i }));

  const cellLine = lines.find((l) => l.id === cellSel?.id);
  const sheetLine = lines.find((l) => l.id === lineSel);

  return (
    <Screen title="Year budget">
      <Card>
        <Row between>
          <Row gap={0}>
            <IconButton icon="chevron-left" onPress={() => setYear(year - 1)} label="Previous year" />
            <T v="h2">{year}</T>
            <IconButton icon="chevron-right" onPress={() => setYear(year + 1)} label="Next year" />
          </Row>
          <Button title="Add expense" icon="plus" small onPress={() => router.push({ pathname: '/plan-line', params: { year: String(year) } })} />
        </Row>
        <T v="small" muted>
          Planned spending for the year
        </T>
        <T v="h1">{formatMoney(total, base)}</T>
        <T v="small" muted>
          {formatMoney(total / 12, base)} a month on average
          {salary ? ` · salary ${formatMoney(salary * 12, base, { compact: true })} a year` : ''}
        </T>
        {salary && total > 0 ? (
          <T v="small" color={salary * 12 >= total ? c.good : c.danger}>
            {salary * 12 >= total ? `${formatMoney(salary * 12 - total, base)} left over after these expenses` : `${formatMoney(total - salary * 12, base)} more than your income`}
          </T>
        ) : null}
        <Toggle
          value={data.settings.survivalMode === 'plan'}
          onChange={(on) => updateSettings({ survivalMode: on ? 'plan' : 'manual' })}
          label="Use this as my cost of living"
          hint="Feeds the “how much do I need to survive” number in your Year plan."
        />
      </Card>

      {lines.length === 0 ? (
        <Card>
          <Empty
            icon="table-edit"
            title={`Plan ${year} in one go`}
            body="Add an expense once and it fills every month — rent, internet, school fees, insurance. Then tap any month to tweak it, or add and subtract on the go."
            action="Add your first expense"
            onAction={() => router.push({ pathname: '/plan-line', params: { year: String(year) } })}
          />
          {suggestions.length ? <Button title={`Start from my last 3 months (${suggestions.length} rows)`} kind="secondary" icon="history" onPress={startFromHistory} /> : null}
          {prevLines.length ? <Button title={`Copy ${year - 1}'s ${prevLines.length} expenses`} kind="secondary" icon="content-copy" onPress={copyPrevious} /> : null}
        </Card>
      ) : (
        <>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row' }}>
              {/* Names stay in place while the months scroll sideways */}
              <View style={{ width: NAME_W, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.border }}>
                <View style={{ height: HEAD_H, justifyContent: 'center', paddingHorizontal: space.md }}>
                  <T v="label" muted>
                    Expense
                  </T>
                </View>
                {lines.map((l) => (
                  <Pressable key={l.id} onPress={() => setLineSel(l.id)} style={[{ height: ROW_H, justifyContent: 'center', paddingHorizontal: space.md }, border]}>
                    <T v="small" bold numberOfLines={1}>
                      {l.name}
                    </T>
                    <T v="small" faint numberOfLines={1}>
                      {cell(lineTotal(l, base))} / yr
                    </T>
                  </Pressable>
                ))}
                <View style={[{ height: ROW_H, justifyContent: 'center', paddingHorizontal: space.md, backgroundColor: c.surfaceAlt }, border]}>
                  <T v="small" bold>
                    Planned
                  </T>
                </View>
                <View style={[{ height: ROW_H, justifyContent: 'center', paddingHorizontal: space.md }, border]}>
                  <T v="small" muted>
                    Actual
                  </T>
                </View>
              </View>

              <ScrollView
                ref={gridRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={() => {
                  // Open on the current month instead of January.
                  if (!scrolledOnce.current && year === thisYear) {
                    scrolledOnce.current = true;
                    gridRef.current?.scrollTo({ x: Math.max(0, (curIdx - 1) * COL_W), animated: false });
                  }
                }}
              >
                <View>
                  <View style={{ flexDirection: 'row', height: HEAD_H }}>
                    {MONTH_SHORT.map((m, i) => (
                      <View key={m} style={{ width: COL_W, alignItems: 'center', justifyContent: 'center' }}>
                        <T v="label" color={highlight(i) ? c.primary : c.textMuted}>
                          {m}
                        </T>
                      </View>
                    ))}
                  </View>
                  {lines.map((l) => (
                    <View key={l.id} style={[{ flexDirection: 'row', height: ROW_H }, border]}>
                      {months12(l).map((v, i) => (
                        <Pressable
                          key={i}
                          onPress={() => setCellSel({ id: l.id, month: i })}
                          style={({ pressed }) => ({ width: COL_W, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surfaceAlt : highlight(i) ? c.primarySoft : undefined })}
                        >
                          <T v="small" color={v ? c.text : c.textFaint}>
                            {cell(v)}
                          </T>
                        </Pressable>
                      ))}
                    </View>
                  ))}
                  <View style={[{ flexDirection: 'row', height: ROW_H, backgroundColor: c.surfaceAlt }, border]}>
                    {totals.map((v, i) => (
                      <View key={i} style={{ width: COL_W, alignItems: 'center', justifyContent: 'center' }}>
                        <T v="small" bold>
                          {cell(v)}
                        </T>
                      </View>
                    ))}
                  </View>
                  <View style={[{ flexDirection: 'row', height: ROW_H }, border]}>
                    {actual.map((v, i) => (
                      <View key={i} style={{ width: COL_W, alignItems: 'center', justifyContent: 'center' }}>
                        <T v="small" color={v == null ? c.textFaint : totals[i] > 0 && v > totals[i] ? c.danger : c.good}>
                          {cell(v)}
                        </T>
                      </View>
                    ))}
                  </View>
                </View>
              </ScrollView>
            </View>
          </Card>
          <Row gap={6} style={{ alignItems: 'flex-start' }}>
            <Icon name="gesture-tap" size={16} color={c.textFaint} />
            <T v="small" faint style={{ flex: 1 }}>
              Tap a month to change it. Tap an expense’s name to add or subtract across several months. Green “Actual” means you stayed within the plan that month.
            </T>
          </Row>
          <Button title="Add expense" icon="plus" kind="secondary" onPress={() => router.push({ pathname: '/plan-line', params: { year: String(year) } })} />
        </>
      )}

      {cellSel && cellLine ? <CellEditor key={`${cellSel.id}:${cellSel.month}`} line={cellLine} month={cellSel.month} onClose={() => setCellSel(null)} /> : null}
      {sheetLine ? <LineSheet key={sheetLine.id} line={sheetLine} defaultFrom={year === thisYear ? curIdx : 0} onClose={() => setLineSel(null)} /> : null}
    </Screen>
  );
}

/** Change one month, with − / + steppers and an option to carry the change to the rest of the year. */
function CellEditor({ line, month, onClose }: { line: PlanLine; month: number; onClose: () => void }) {
  const { c } = useTheme();
  const base = useStore((s) => s.data.settings.baseCurrency);
  const upsert = useStore((s) => s.upsert);
  const [val, setVal] = useState(String(line.months[month] || ''));
  const [step, setStep] = useState(1000);
  const [rest, setRest] = useState(false);
  const nudge = (d: number) => setVal(String(Math.max(0, (parseAmount(val) ?? 0) + d)));
  const save = () => {
    const amount = Math.max(0, parseAmount(val) ?? 0);
    upsert('planLines', { ...line, months: adjustMonths(months12(line), 'set', amount, month, rest ? 11 : month, base) });
    onClose();
  };
  return (
    <Sheet visible onClose={onClose} title={`${line.name} · ${MONTH_SHORT[month]}`}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
        <Row>
          <IconButton icon="minus-circle" size={34} color={c.danger} label={`Subtract ${step}`} onPress={() => nudge(-step)} />
          <View style={{ flex: 1 }}>
            <Input big value={val} onChangeText={(t) => setVal(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="0" prefix={base} />
          </View>
          <IconButton icon="plus-circle" size={34} color={c.good} label={`Add ${step}`} onPress={() => nudge(step)} />
        </Row>
        <Row wrap>
          {[100, 500, 1000, 5000, 10000].map((s) => (
            <Chip key={s} label={`± ${s.toLocaleString()}`} active={step === s} onPress={() => setStep(s)} />
          ))}
        </Row>
        {month < 11 ? <Toggle value={rest} onChange={setRest} label={`Also for ${MONTH_SHORT[month + 1]} – Dec`} hint="Use this amount for every month after, too." /> : null}
        <Button title="Save" onPress={save} />
      </View>
    </Sheet>
  );
}

/** Add to, subtract from, or set a range of months for one expense. */
function LineSheet({ line, defaultFrom, onClose }: { line: PlanLine; defaultFrom: number; onClose: () => void }) {
  const { c } = useTheme();
  const base = useStore((s) => s.data.settings.baseCurrency);
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const [op, setOp] = useState<AdjustOp>('add');
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(11);
  const value = parseAmount(amount) ?? 0;
  const current = months12(line);
  const next = value > 0 || op === 'set' ? adjustMonths(current, op, value, from, to, base) : current;
  const before = lineTotal({ months: current }, base);
  const after = lineTotal({ months: next }, base);
  const apply = () => {
    upsert('planLines', { ...line, months: next });
    onClose();
  };
  return (
    <Sheet visible onClose={onClose} title={line.name}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
        <Segmented<AdjustOp>
          value={op}
          onChange={setOp}
          options={[
            { value: 'add', label: 'Add', color: c.good },
            { value: 'subtract', label: 'Subtract', color: c.danger },
            { value: 'set', label: 'Set to' },
          ]}
        />
        <Input value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="Amount per month" prefix={base} />
        <T v="small" muted>
          From
        </T>
        <Row wrap>
          {MONTH_SHORT.map((m, i) => (
            <Chip key={m} label={m} active={from === i} onPress={() => setFrom(i)} />
          ))}
        </Row>
        <T v="small" muted>
          Until
        </T>
        <Row wrap>
          {MONTH_SHORT.map((m, i) => (
            <Chip key={m} label={m} active={to === i} onPress={() => setTo(i)} />
          ))}
        </Row>
        <Row wrap>
          <Chip label="Whole year" icon="calendar" onPress={() => { setFrom(0); setTo(11); }} />
          <Chip label="Rest of the year" icon="calendar-arrow-right" onPress={() => { setFrom(defaultFrom); setTo(11); }} />
        </Row>
        <T v="small" muted>
          Year total: {formatMoney(before, base)} → <T v="small" bold>{formatMoney(after, base)}</T>
        </T>
        <Button title="Apply" disabled={op !== 'set' && value <= 0} onPress={apply} />
        <Row>
          <Button style={{ flex: 1 }} title="Edit details" kind="secondary" small icon="pencil" onPress={() => { onClose(); router.push({ pathname: '/plan-line', params: { id: line.id } }); }} />
          <Button
            style={{ flex: 1 }}
            title="Delete"
            kind="secondary"
            small
            icon="trash-can-outline"
            onPress={() =>
              confirm('Delete this expense?', `${line.name} will be removed from the year.`, () => {
                remove('planLines', line.id);
                onClose();
              })
            }
          />
        </Row>
      </ScrollView>
    </Sheet>
  );
}
