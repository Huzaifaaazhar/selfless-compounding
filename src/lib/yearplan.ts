/**
 * Year plan: what it costs to survive a year, what goals sit on top, and
 * whether the income covers it. Also the pure helpers behind the 12-month
 * expense grid (fill a whole year at once, then add or subtract on the go).
 */
import { addMonths, monthKey, today } from './dates';
import { categoryMap, live, summarizeMonth, type LedgerEntry } from './ledger';
import { allocate, convert, fromMinor, toMinor } from './money';
import type { AppData, CurrencyCode, Goal, GoalPriority, ID, PlanLine, RatesSnapshot, SurvivalMode } from './types';

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ------------------------------------------------------------------ */
/* Year grid                                                           */
/* ------------------------------------------------------------------ */

export type FillMode = 'monthly' | 'yearly' | 'pick';

export const emptyMonths = (): number[] => new Array(12).fill(0);

/**
 * Turn "one expense" into 12 monthly amounts.
 * - monthly: the same amount every month from `start`
 * - yearly: a yearly total spread evenly over the months from `start` (adds up exactly)
 * - pick: the amount in just the picked months (e.g. an annual insurance in March)
 */
export function buildMonths(mode: FillMode, amount: number, opts: { start?: number; picked?: number[]; currency: CurrencyCode }): number[] {
  const out = emptyMonths();
  if (!(amount > 0)) return out;
  const cur = opts.currency;
  const start = Math.min(11, Math.max(0, opts.start ?? 0));
  if (mode === 'monthly') {
    for (let i = start; i < 12; i++) out[i] = fromMinor(toMinor(amount, cur), cur);
  } else if (mode === 'yearly') {
    const parts = allocate(toMinor(amount, cur), new Array(12 - start).fill(1));
    parts.forEach((p, i) => (out[start + i] = fromMinor(p, cur)));
  } else {
    for (const i of opts.picked ?? []) if (i >= 0 && i < 12) out[i] = fromMinor(toMinor(amount, cur), cur);
  }
  return out;
}

export type AdjustOp = 'add' | 'subtract' | 'set';

/** Add to, subtract from, or set a range of months (inclusive). Never goes below zero. */
export function adjustMonths(months: number[], op: AdjustOp, amount: number, from: number, to: number, currency: CurrencyCode): number[] {
  const lo = Math.max(0, Math.min(from, to));
  const hi = Math.min(11, Math.max(from, to));
  return months.map((v, i) => {
    if (i < lo || i > hi) return v;
    const next = op === 'add' ? v + amount : op === 'subtract' ? v - amount : amount;
    return Math.max(0, fromMinor(toMinor(next, currency), currency));
  });
}

const sumMinor = (xs: number[], cur: CurrencyCode) => xs.reduce((a, v) => a + toMinor(v, cur), 0);

export const lineTotal = (l: Pick<PlanLine, 'months'>, cur: CurrencyCode): number => fromMinor(sumMinor(l.months, cur), cur);

export function monthTotals(lines: Pick<PlanLine, 'months'>[], cur: CurrencyCode): number[] {
  return Array.from({ length: 12 }, (_, i) => fromMinor(lines.reduce((a, l) => a + toMinor(l.months[i] ?? 0, cur), 0), cur));
}

export const yearTotal = (lines: Pick<PlanLine, 'months'>[], cur: CurrencyCode): number => fromMinor(lines.reduce((a, l) => a + sumMinor(l.months, cur), 0), cur);

export function planLinesFor(data: AppData, year: number): PlanLine[] {
  return live(data.planLines)
    .filter((l) => l.year === year)
    .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999) || a.createdAt - b.createdAt);
}

/** Actual spending per month of `year` (needs + wants, not savings), or null for months that haven't started. */
export function actualByMonth(data: AppData, entries: LedgerEntry[], rates: RatesSnapshot | null, year: number, todayStr = today()): (number | null)[] {
  const cur = monthKey(todayStr);
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    if (month > cur) return null;
    const s = summarizeMonth(data, entries, month, rates);
    return s.byGroup.need + s.byGroup.want;
  });
}

/** One suggested grid row per category, based on the average of the last three months with spending. */
export function suggestLinesFromHistory(data: AppData, entries: LedgerEntry[], rates: RatesSnapshot | null, todayStr = today()): { name: string; categoryId?: ID; monthly: number }[] {
  const cats = categoryMap(data);
  const cur = monthKey(todayStr);
  const sums = new Map<string, number>();
  let months = 0;
  for (let i = 1; i <= 3; i++) {
    const s = summarizeMonth(data, entries, addMonths(cur, -i), rates);
    if (s.expense <= 0) continue;
    months++;
    for (const [id, v] of s.byCategory) sums.set(id, (sums.get(id) ?? 0) + v);
  }
  if (!months) return [];
  const out: { name: string; categoryId?: ID; monthly: number }[] = [];
  for (const [id, total] of sums) {
    const cat = cats.get(id);
    if (cat?.group === 'savings') continue; // saving isn't a cost of living
    const monthly = Math.round(total / months);
    if (monthly <= 0) continue;
    out.push({ name: cat?.name ?? 'Uncategorised', categoryId: cat?.id, monthly });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

/* ------------------------------------------------------------------ */
/* Survival number                                                     */
/* ------------------------------------------------------------------ */

export interface Survival {
  mode: SurvivalMode;
  monthly: number;
  /** What a year costs: 12 × monthly, or the exact sum of the year grid. */
  yearly: number;
  /** For the automatic modes: how many past months the average is based on. */
  basedOnMonths: number;
}

export function survival(data: AppData, entries: LedgerEntry[], rates: RatesSnapshot | null, year: number, todayStr = today()): Survival {
  const mode = data.settings.survivalMode ?? 'manual';
  const base = data.settings.baseCurrency;
  if (mode === 'plan') {
    const total = yearTotal(planLinesFor(data, year), base);
    return { mode, monthly: total / 12, yearly: total, basedOnMonths: 0 };
  }
  if (mode === 'manual') {
    const m = data.settings.survivalManual ?? 0;
    return { mode, monthly: m, yearly: m * 12, basedOnMonths: 0 };
  }
  const cur = monthKey(todayStr);
  const pick = (month: string) => {
    const s = summarizeMonth(data, entries, month, rates);
    return mode === 'essentials' ? s.byGroup.need : s.byGroup.need + s.byGroup.want;
  };
  const vals = [1, 2, 3].map((i) => pick(addMonths(cur, -i))).filter((v) => v > 0);
  if (!vals.length) {
    const now = pick(cur);
    if (now > 0) vals.push(now);
  }
  const monthly = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  return { mode, monthly, yearly: monthly * 12, basedOnMonths: vals.length };
}

/* ------------------------------------------------------------------ */
/* Goals + the full picture                                            */
/* ------------------------------------------------------------------ */

export function goalYear(g: Pick<Goal, 'year' | 'deadline'>, fallbackYear: number): number {
  if (g.year) return g.year;
  if (g.deadline) return Number(g.deadline.slice(0, 4)) || fallbackYear;
  return fallbackYear;
}

const RANK: Record<GoalPriority, number> = { must: 0, want: 1, dream: 2 };
export const PRIORITY_LABEL: Record<GoalPriority, string> = { must: 'Must have', want: 'Nice to have', dream: 'Dream' };

export interface GoalRow {
  goal: Goal;
  /** The goal's target in the base currency. */
  need: number;
  saved: number;
  remaining: number;
  /** What to set aside each remaining month of the year. */
  monthlyNeeded: number;
  /** How much of `need` the income can pay for after living costs and higher-priority goals. */
  funded: number;
  status: 'covered' | 'partial' | 'unfunded';
  /** Planned monthly contribution, in the base currency (0 if none). */
  monthly: number;
  /** saved + monthly × months left in the year. */
  projected: number;
  /** How far short of the target that pace leaves you. */
  shortBy: number;
  /** At the planned pace the target is reached within the year. */
  onTrack: boolean;
  /** Contributions needed to reach the target at the planned pace (null without a contribution). */
  monthsToTarget: number | null;
  /** The month (YYYY-MM) of the last contribution needed at the planned pace. */
  etaMonth: string | null;
}

export interface YearPlan {
  year: number;
  monthsLeft: number;
  survival: Survival;
  goals: GoalRow[];
  goalsTotal: number;
  totalNeeded: number;
  /** Income needed per month to pay for survival plus every goal. */
  requiredMonthly: number;
  expectedYearly: number;
  expectedSource: 'salary' | 'average' | 'none';
  earnedSoFar: number;
  /** expectedYearly − totalNeeded (negative = short). */
  surplus: number;
  survivalCovered: boolean;
  /** Monthly income (salary, or the recent average). */
  incomeMonthly: number;
  /** Total of the planned monthly goal contributions. */
  contributionsMonthly: number;
  /** Income − living costs − planned contributions, per month (negative = overspent). */
  leftMonthly: number;
  /** Extra monthly income needed for every goal to be reached on time. */
  extraIncomeNeeded: number;
}

export function buildYearPlan(args: { data: AppData; entries: LedgerEntry[]; rates: RatesSnapshot | null; year: number; todayStr?: string }): YearPlan {
  const { data, entries, rates, year } = args;
  const todayStr = args.todayStr ?? today();
  const base = data.settings.baseCurrency;
  const curYear = Number(todayStr.slice(0, 4));
  const curMonth = Number(todayStr.slice(5, 7));
  const monthsLeft = year < curYear ? 0 : year === curYear ? 13 - curMonth : 12;
  const surv = survival(data, entries, rates, year, todayStr);

  // Expected income: the salary × 12, else the average of recent months.
  let expectedYearly = 0;
  let expectedSource: YearPlan['expectedSource'] = 'none';
  const salary = data.settings.monthlyIncome;
  if (salary && salary > 0) {
    expectedYearly = salary * 12;
    expectedSource = 'salary';
  } else {
    const cur = monthKey(todayStr);
    const vals = [1, 2, 3].map((i) => summarizeMonth(data, entries, addMonths(cur, -i), rates).income).filter((v) => v > 0);
    if (vals.length) {
      expectedYearly = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 12);
      expectedSource = 'average';
    }
  }

  let earnedSoFar = 0;
  for (const e of entries) {
    if (e.kind !== 'income' || !e.date.startsWith(`${year}-`)) continue;
    earnedSoFar += convert(e.amount, e.currency, base, rates) ?? 0;
  }

  const goals = live(data.goals)
    .filter((g) => goalYear(g, curYear) === year)
    .sort((a, b) => RANK[a.priority ?? 'want'] - RANK[b.priority ?? 'want'] || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.createdAt - b.createdAt);

  const curMonthKey = monthKey(todayStr);
  let available = Math.max(0, expectedYearly - surv.yearly);
  const rows: GoalRow[] = goals.map((goal) => {
    const need = convert(goal.target, goal.currency, base, rates) ?? goal.target;
    const saved = convert(goal.saved, goal.currency, base, rates) ?? goal.saved;
    const funded = Math.min(need, available);
    available -= funded;
    const remaining = Math.max(0, need - saved);
    const monthly = goal.monthly ? (convert(goal.monthly, goal.currency, base, rates) ?? goal.monthly) : 0;
    const projected = saved + monthly * monthsLeft;
    const monthsToTarget = monthly > 0 ? (remaining > 0 ? Math.ceil(remaining / monthly - 1e-9) : 0) : null;
    // Contributions start this month, or in January if the goal is for a later year.
    const startMonth = year > curYear ? `${year}-01` : curMonthKey;
    return {
      goal,
      need,
      saved,
      remaining,
      monthlyNeeded: remaining / Math.max(1, monthsLeft),
      funded,
      status: funded >= need - 0.005 ? 'covered' : funded > 0 ? 'partial' : 'unfunded',
      monthly,
      projected,
      shortBy: Math.max(0, need - projected),
      onTrack: projected >= need - Math.max(1, need * 0.001),
      monthsToTarget,
      etaMonth: monthsToTarget == null ? null : monthsToTarget === 0 ? startMonth : addMonths(startMonth, monthsToTarget - 1),
    };
  });

  const goalsTotal = rows.reduce((a, r) => a + r.need, 0);
  const totalNeeded = surv.yearly + goalsTotal;
  const incomeMonthly = expectedYearly / 12;
  const contributionsMonthly = rows.reduce((a, r) => a + r.monthly, 0);
  const requiredContrib = rows.reduce((a, r) => a + r.monthlyNeeded, 0);
  return {
    incomeMonthly,
    contributionsMonthly,
    leftMonthly: incomeMonthly - surv.monthly - contributionsMonthly,
    extraIncomeNeeded: incomeMonthly > 0 ? Math.max(0, surv.monthly + requiredContrib - incomeMonthly) : 0,
    year,
    monthsLeft,
    survival: surv,
    goals: rows,
    goalsTotal,
    totalNeeded,
    requiredMonthly: totalNeeded / 12,
    expectedYearly,
    expectedSource,
    earnedSoFar,
    surplus: expectedYearly - totalNeeded,
    survivalCovered: expectedYearly >= surv.yearly,
  };
}
