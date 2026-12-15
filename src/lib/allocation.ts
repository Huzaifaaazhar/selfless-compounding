/**
 * Salary split: divide an income into percentage buckets, then track how much
 * of each bucket has actually been spent or put aside this month.
 */
import { monthKey } from './dates';
import { categoryMap, type LedgerEntry } from './ledger';
import { convert, fromMinor, toMinor } from './money';
import type { AppData, Bucket, Category, CurrencyCode, ID, RatesSnapshot } from './types';

export const ROUNDING_STEPS = [0, 1, 5, 10, 50, 100, 500];

export function totalPercent(buckets: Pick<Bucket, 'percent'>[]): number {
  return Math.round(buckets.reduce((a, b) => a + (b.percent || 0), 0) * 1000) / 1000;
}

/**
 * Amount for each bucket. `rounding` rounds every bucket to a multiple of that
 * step; with `absorb`, the largest bucket takes up the difference so that the
 * buckets add up to the income exactly (only when the percentages total 100).
 */
export function bucketAmounts(income: number, percents: number[], opts: { rounding: number; absorb: boolean; currency: CurrencyCode }): number[] {
  const { rounding, absorb, currency } = opts;
  const clean = (v: number) => fromMinor(toMinor(v, currency), currency);
  const rounded = percents.map((p) => {
    const exact = (income * p) / 100;
    return clean(rounding > 0 ? Math.round(exact / rounding) * rounding : exact);
  });
  const totalPct = percents.reduce((a, b) => a + b, 0);
  if (absorb && rounded.length && Math.abs(totalPct - 100) < 0.001) {
    const diffMinor = toMinor(income, currency) - rounded.reduce((a, v) => a + toMinor(v, currency), 0);
    if (diffMinor !== 0) {
      let largest = 0;
      percents.forEach((p, i) => {
        if (p > percents[largest]) largest = i;
      });
      rounded[largest] = fromMinor(toMinor(rounded[largest], currency) + diffMinor, currency);
    }
  }
  return rounded;
}

/** Which bucket does spending in this category count toward? The most specific match wins. */
export function bucketForCategory(buckets: Bucket[], cats: Map<ID, Category>, categoryId: ID | undefined): Bucket | undefined {
  if (!categoryId) return buckets.find((b) => b.groups?.includes('want'));
  const cat = cats.get(categoryId);
  const chain = cat?.parentId ? [categoryId, cat.parentId] : [categoryId];
  for (const id of chain) {
    const hit = buckets.find((b) => b.categoryIds?.includes(id));
    if (hit) return hit;
  }
  const root = cat?.parentId ? (cats.get(cat.parentId) ?? cat) : cat;
  return root ? buckets.find((b) => b.groups?.includes(root.group)) : undefined;
}

export interface BucketRow {
  bucket: Bucket;
  planned: number;
  actual: number;
  /** actual ÷ planned (0 when nothing is planned). */
  ratio: number;
}

export interface AllocationView {
  income: number;
  rows: BucketRow[];
  /** Spending this month that doesn't belong to any bucket. */
  unassigned: number;
  totalPct: number;
  plannedTotal: number;
}

export function allocationIncome(data: AppData, monthIncome: number): number {
  const plan = data.allocation;
  if (!plan) return 0;
  return plan.base === 'actual' ? monthIncome : (data.settings.monthlyIncome ?? 0);
}

export function allocationView(data: AppData, entries: LedgerEntry[], month: string, rates: RatesSnapshot | null, monthIncome: number): AllocationView | null {
  const plan = data.allocation;
  if (!plan || !plan.buckets.length) return null;
  const base = data.settings.baseCurrency;
  const income = allocationIncome(data, monthIncome);
  const planned = bucketAmounts(
    income,
    plan.buckets.map((b) => b.percent),
    { rounding: plan.rounding, absorb: plan.absorb, currency: base },
  );
  const cats = categoryMap(data);
  const actual = new Map<ID, number>();
  const add = (id: ID, v: number) => actual.set(id, (actual.get(id) ?? 0) + v);
  let unassigned = 0;

  for (const e of entries) {
    if (monthKey(e.date) !== month) continue;
    const v = convert(e.amount, e.currency, base, rates);
    if (v == null) continue;
    if (e.kind === 'expense') {
      const b = bucketForCategory(plan.buckets, cats, e.categoryId);
      if (b) add(b.id, v);
      else unassigned += v;
    } else if (e.kind === 'transfer') {
      // Money moved into a bucket's account counts as put aside; moved out counts back.
      const into = e.toAccountId ? plan.buckets.find((b) => b.accountIds?.includes(e.toAccountId as ID)) : undefined;
      const from = e.accountId ? plan.buckets.find((b) => b.accountIds?.includes(e.accountId as ID)) : undefined;
      if (into) add(into.id, v);
      if (from) add(from.id, -v);
    }
  }

  const rows: BucketRow[] = plan.buckets.map((bucket, i) => {
    const a = Math.max(0, actual.get(bucket.id) ?? 0);
    return { bucket, planned: planned[i], actual: a, ratio: planned[i] > 0 ? a / planned[i] : 0 };
  });
  return { income, rows, unassigned, totalPct: totalPercent(plan.buckets), plannedTotal: rows.reduce((a, r) => a + r.planned, 0) };
}
