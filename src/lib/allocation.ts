/**
 * Salary split: divide an income into buckets, then track how much of each
 * bucket has actually been spent or put aside this month.
 *
 * A bucket's monthly amount can be a share of the salary, a fixed amount, the
 * month's total in the year expense grid (e.g. all living costs), or the
 * monthly contribution of a goal. Whatever is left over is "unassigned".
 */
import { monthKey } from './dates';
import { categoryMap, live, type LedgerEntry } from './ledger';
import { convert, fromMinor, toMinor } from './money';
import type { AppData, Bucket, BucketSource, Category, CurrencyCode, ID, RatesSnapshot } from './types';
import { monthTotals, planLinesFor } from './yearplan';

export const ROUNDING_STEPS = [0, 1, 5, 10, 50, 100, 500];

export const sourceOf = (b: Pick<Bucket, 'source'>): BucketSource => b.source ?? 'percent';

/** Total of the percentage-based buckets. */
export function totalPercent(buckets: Pick<Bucket, 'percent' | 'source'>[]): number {
  return Math.round(buckets.filter((b) => sourceOf(b) === 'percent').reduce((a, b) => a + (b.percent || 0), 0) * 1000) / 1000;
}

/**
 * Amount for each percentage. `rounding` rounds every bucket to a multiple of
 * that step; with `absorb`, the largest bucket takes up the difference so that
 * the buckets add up to the income exactly (only when the percentages total 100).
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

/**
 * Monthly amount of every bucket for `month`, whatever its source, plus the
 * currencies that could not be converted because no exchange rate is known yet
 * (those buckets count as 0 rather than a wrong number).
 */
export function plannedDetail(
  data: AppData,
  buckets: Bucket[],
  income: number,
  month: string,
  rates: RatesSnapshot | null,
  opts: { rounding: number; absorb: boolean },
): { amounts: number[]; missing: CurrencyCode[] } {
  const base = data.settings.baseCurrency;
  const missing = new Set<CurrencyCode>();
  const toBase = (amount: number, currency: CurrencyCode): number => {
    const v = convert(amount, currency, base, rates);
    if (v == null) {
      missing.add(currency);
      return 0;
    }
    return fromMinor(toMinor(v, base), base);
  };
  const percentIdx = buckets.map((b, i) => (sourceOf(b) === 'percent' ? i : -1)).filter((i) => i >= 0);
  const percentAmounts = bucketAmounts(
    income,
    percentIdx.map((i) => buckets[i].percent),
    // Rounding the difference into a bucket only makes sense when the buckets are meant to be 100% of the income.
    { rounding: opts.rounding, absorb: opts.absorb && percentIdx.length === buckets.length, currency: base },
  );
  const year = Number(month.slice(0, 4));
  const monthIdx = Number(month.slice(5, 7)) - 1;
  const grid = monthTotals(planLinesFor(data, year), base)[monthIdx] ?? 0;
  const goals = new Map(live(data.goals).map((g) => [g.id, g]));
  const amounts = buckets.map((b, i) => {
    switch (sourceOf(b)) {
      case 'amount':
        return toBase(b.amount ?? 0, b.amountCurrency ?? base);
      case 'grid':
        return grid;
      case 'goal': {
        const g = b.goalId ? goals.get(b.goalId) : undefined;
        return g?.monthly ? toBase(g.monthly, g.currency) : 0;
      }
      default:
        return percentAmounts[percentIdx.indexOf(i)] ?? 0;
    }
  });
  return { amounts, missing: [...missing] };
}

/** Just the amounts of {@link plannedDetail}. */
export function plannedAmounts(
  data: AppData,
  buckets: Bucket[],
  income: number,
  month: string,
  rates: RatesSnapshot | null,
  opts: { rounding: number; absorb: boolean },
): number[] {
  return plannedDetail(data, buckets, income, month, rates, opts).amounts;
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
  /** planned as a share of the income. */
  sharePct: number;
}

export interface AllocationView {
  income: number;
  rows: BucketRow[];
  /** Spending this month that doesn't belong to any bucket. */
  unassigned: number;
  /** Total of the percentage-based buckets. */
  totalPct: number;
  /** True when every bucket is a percentage (so the total should be 100). */
  allPercent: boolean;
  /** Sum of all bucket amounts. */
  allocated: number;
  plannedTotal: number;
  /** income − allocated: salary not given a job yet (negative = over-allocated). */
  remaining: number;
  /** Currencies with no exchange rate yet; buckets in them count as 0 until rates load. */
  missingRates: CurrencyCode[];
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
  const { amounts: planned, missing: missingRates } = plannedDetail(data, plan.buckets, income, month, rates, { rounding: plan.rounding, absorb: plan.absorb });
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
    return { bucket, planned: planned[i], actual: a, ratio: planned[i] > 0 ? a / planned[i] : 0, sharePct: income > 0 ? (planned[i] / income) * 100 : bucket.percent };
  });
  const allocated = rows.reduce((a, r) => a + r.planned, 0);
  return {
    income,
    rows,
    unassigned,
    totalPct: totalPercent(plan.buckets),
    allPercent: plan.buckets.every((b) => sourceOf(b) === 'percent'),
    allocated,
    plannedTotal: allocated,
    remaining: fromMinor(toMinor(income, base) - toMinor(allocated, base), base),
    missingRates,
  };
}
