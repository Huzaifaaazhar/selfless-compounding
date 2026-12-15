import { describe, expect, it } from 'vitest';
import { allocationView, bucketAmounts, bucketForCategory, totalPercent } from '../allocation';
import { categoryMap, ledgerEntries, summarizeMonth } from '../ledger';
import { createInitialData } from '../defaults';
import { personalTips } from '../insights';
import { mergeData, wouldChange } from '../merge';
import { toMinor } from '../money';
import { ALLOCATION_PRESETS } from '../presets';
import type { AppData, Bucket } from '../types';
import { adjustMonths, actualByMonth, buildMonths, buildYearPlan, goalYear, lineTotal, monthTotals, suggestLinesFromHistory, survival, yearTotal } from '../yearplan';

const fresh = (): AppData => createInitialData('PKR', 'ds', 1000);
const base = { createdAt: 1, updatedAt: 1 };
const preset = (id: string): Bucket[] => ALLOCATION_PRESETS.find((p) => p.id === id)!.buckets.map((b, i) => ({ ...b, id: `${id}-${i}` }));
const sum = (xs: number[]) => xs.reduce((a, v) => a + toMinor(v, 'PKR'), 0) / 100;

describe('salary split amounts', () => {
  const income = 166993;
  const pcts = [55, 5, 10, 15, 15];

  it('percentages of the preset add up to 100', () => {
    for (const p of ALLOCATION_PRESETS) expect(totalPercent(p.buckets), p.name).toBe(100);
  });
  it("reproduces the user's numbers when rounding to the nearest 5", () => {
    const a = bucketAmounts(income, pcts, { rounding: 5, absorb: false, currency: 'PKR' });
    expect(a).toEqual([91845, 8350, 16700, 25050, 25050]);
    expect(sum(a)).toBe(166995); // 2 more than the salary
  });
  it('lets the largest bucket absorb rounding so the total matches the salary', () => {
    const a = bucketAmounts(income, pcts, { rounding: 5, absorb: true, currency: 'PKR' });
    expect(a).toEqual([91843, 8350, 16700, 25050, 25050]);
    expect(sum(a)).toBe(income);
  });
  it('rounds to whole units by default and keeps the total exact', () => {
    const a = bucketAmounts(income, pcts, { rounding: 1, absorb: true, currency: 'PKR' });
    expect(a).toEqual([91846, 8350, 16699, 25049, 25049]);
    expect(sum(a)).toBe(income);
  });
  it('exact mode keeps the cents', () => {
    const a = bucketAmounts(income, pcts, { rounding: 0, absorb: true, currency: 'PKR' });
    expect(a).toEqual([91846.15, 8349.65, 16699.3, 25048.95, 25048.95]);
    expect(sum(a)).toBe(income);
  });
  it('does not force the total when percentages do not add up to 100', () => {
    const a = bucketAmounts(100000, [50, 30], { rounding: 0, absorb: true, currency: 'PKR' });
    expect(a).toEqual([50000, 30000]);
  });
});

describe('which bucket does a category belong to', () => {
  const data = fresh();
  const cats = categoryMap(data);
  const buckets = preset('essentials-first');
  const name = (id?: string) => bucketForCategory(buckets, cats, id)?.name;

  it('sends everyday spending to Essentials or Guilt free by its need/want group', () => {
    expect(name('cat:food:milk')).toBe('Essentials');
    expect(name('cat:internet:internet-fees')).toBe('Essentials');
    expect(name('cat:entertainment:movies')).toBe('Guilt free');
    expect(name('cat:apps:netflix')).toBe('Guilt free');
    expect(name(undefined)).toBe('Guilt free');
  });
  it('prefers the most specific match for savings', () => {
    expect(name('cat:saving:emergency-fund')).toBe('Emergency fund');
    expect(name('cat:saving:stocks')).toBe('Investment');
    expect(name('cat:saving:gold')).toBe('Investment');
    expect(name('cat:saving:short-term-savings')).toBe('Short term');
    expect(name('cat:saving:committee-bc')).toBe('Short term');
    expect(name('cat:saving')).toBe('Short term');
  });
  it('treats debt as essential in this plan', () => {
    expect(name('cat:debt:loan-repayment')).toBe('Essentials');
  });
  it('lets a category beat its group in the 6 jars plan', () => {
    const jars = preset('jars');
    expect(bucketForCategory(jars, cats, 'cat:education:books')?.name).toBe('Education');
    expect(bucketForCategory(jars, cats, 'cat:giving:zakat')?.name).toBe('Give');
    expect(bucketForCategory(jars, cats, 'cat:health:doctor')?.name).toBe('Necessities');
  });
});

describe('allocationView', () => {
  const make = () => {
    const d = fresh();
    d.settings = { ...d.settings, monthlyIncome: 166993 };
    d.allocation = { updatedAt: 5, base: 'salary', rounding: 5, absorb: true, buckets: preset('essentials-first') };
    d.accounts.push({ id: 'acct:save', name: 'Savings', type: 'savings', currency: 'PKR', openingBalance: 0, color: '#000', ...base });
    d.allocation.buckets[2] = { ...d.allocation.buckets[2], accountIds: ['acct:save'] };
    const tx = (id: string, amount: number, categoryId: string, extra = {}) =>
      d.transactions.push({ id, kind: 'expense', amount, currency: 'PKR', date: '2026-11-05', categoryId, ...base, ...extra });
    tx('a', 60000, 'cat:home:rent');
    tx('b', 8000, 'cat:food:chicken');
    tx('c', 9000, 'cat:entertainment:outings');
    tx('d', 5000, 'cat:saving:stocks');
    tx('e', 700, 'cat:fees:fines'); // need group → Essentials
    d.transactions.push({ id: 't1', kind: 'transfer', amount: 12000, currency: 'PKR', date: '2026-11-06', accountId: 'acct:cash', toAccountId: 'acct:save', ...base });
    d.transactions.push({ id: 't2', kind: 'transfer', amount: 2000, currency: 'PKR', date: '2026-11-20', accountId: 'acct:save', toAccountId: 'acct:cash', ...base });
    d.transactions.push({ id: 'old', kind: 'expense', amount: 99999, currency: 'PKR', date: '2026-10-05', categoryId: 'cat:home:rent', ...base });
    return d;
  };

  it('compares what was planned with what was actually spent or saved', () => {
    const d = make();
    const v = allocationView(d, ledgerEntries(d), '2026-11', null, 0)!;
    const row = (n: string) => v.rows.find((r) => r.bucket.name === n)!;
    expect(row('Essentials').planned).toBe(91843);
    expect(row('Essentials').actual).toBe(68700);
    expect(row('Guilt free').actual).toBe(9000);
    expect(row('Guilt free').ratio).toBeCloseTo(9000 / 8350, 5);
    expect(row('Investment').actual).toBe(5000);
    // Transfers into / out of the emergency account: +12,000 − 2,000
    expect(row('Emergency fund').actual).toBe(10000);
    expect(v.unassigned).toBe(0);
    expect(v.totalPct).toBe(100);
  });

  it('can split what was actually received this month', () => {
    const d = make();
    d.allocation!.base = 'actual';
    const entries = ledgerEntries(d);
    const v = allocationView(d, entries, '2026-11', null, 100000)!;
    expect(v.income).toBe(100000);
    expect(v.plannedTotal).toBe(100000);
  });

  it('returns null without a plan', () => {
    expect(allocationView(fresh(), [], '2026-11', null, 0)).toBeNull();
  });

  it('turns overspending into tips', () => {
    const d = make();
    const entries = ledgerEntries(d);
    const tips = personalTips({
      data: d,
      entries,
      month: '2026-11',
      thisMonth: summarizeMonth(d, entries, '2026-11', null),
      lastMonth: summarizeMonth(d, entries, '2026-10', null),
      rates: null,
      now: '2026-11-25',
    });
    const ids = tips.map((t) => t.id);
    expect(ids).toContain('alloc-over-essentials-first-1'); // Guilt free used up (9,000 of 8,350)
    expect(ids).toContain('alloc-behind-essentials-first-4'); // Investment 5,000 of 25,050 late in the month
  });
});

describe('year grid operations', () => {
  it('monthly: the same amount in every month, optionally from a start month', () => {
    expect(buildMonths('monthly', 5000, { currency: 'PKR' })).toEqual(new Array(12).fill(5000));
    const m = buildMonths('monthly', 5000, { start: 6, currency: 'PKR' });
    expect(m.slice(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(m.slice(6)).toEqual([5000, 5000, 5000, 5000, 5000, 5000]);
  });
  it('yearly: spreads a total so the months add up exactly', () => {
    const m = buildMonths('yearly', 100000, { currency: 'PKR' });
    expect(m.reduce((a, v) => a + toMinor(v, 'PKR'), 0)).toBe(toMinor(100000, 'PKR'));
    expect(Math.max(...m) - Math.min(...m)).toBeLessThan(0.02);
    const late = buildMonths('yearly', 6000, { start: 6, currency: 'PKR' });
    expect(late).toEqual([0, 0, 0, 0, 0, 0, 1000, 1000, 1000, 1000, 1000, 1000]);
  });
  it('pick: only the chosen months', () => {
    expect(buildMonths('pick', 24000, { picked: [2, 8], currency: 'PKR' })).toEqual([0, 0, 24000, 0, 0, 0, 0, 0, 24000, 0, 0, 0]);
  });
  it('ignores zero or invalid amounts', () => {
    expect(buildMonths('monthly', 0, { currency: 'PKR' })).toEqual(new Array(12).fill(0));
  });
  it('adds, subtracts and sets a range of months on the go', () => {
    const months = new Array(12).fill(45000);
    const raised = adjustMonths(months, 'add', 5000, 6, 11, 'PKR');
    expect(raised.slice(0, 6)).toEqual(new Array(6).fill(45000));
    expect(raised.slice(6)).toEqual(new Array(6).fill(50000));
    expect(adjustMonths(months, 'subtract', 2500, 0, 2, 'PKR').slice(0, 4)).toEqual([42500, 42500, 42500, 45000]);
    expect(adjustMonths([1000, 1000], 'subtract', 5000, 0, 1, 'PKR')).toEqual([0, 0]); // never below zero
    expect(adjustMonths(months, 'set', 30000, 3, 3, 'PKR')[3]).toBe(30000);
    expect(adjustMonths(months, 'add', 1, 9, 2, 'PKR').filter((v) => v === 45001)).toHaveLength(8); // reversed range
  });
  it('totals by month and by year', () => {
    const lines = [
      { months: buildMonths('monthly', 45000, { currency: 'PKR' }) },
      { months: buildMonths('pick', 24000, { picked: [2], currency: 'PKR' }) },
    ];
    expect(lineTotal(lines[0], 'PKR')).toBe(540000);
    expect(monthTotals(lines, 'PKR')[2]).toBe(69000);
    expect(monthTotals(lines, 'PKR')[3]).toBe(45000);
    expect(yearTotal(lines, 'PKR')).toBe(564000);
  });
});

describe('year plan', () => {
  const TODAY = '2026-12-15';
  const goal = (id: string, name: string, target: number, priority: 'must' | 'want' | 'dream', extra = {}) => ({ id, name, target, saved: 0, currency: 'PKR', color: '#000', priority, year: 2027, ...base, ...extra });

  it("60k a month means 720k a year just to survive", () => {
    const d = fresh();
    d.settings = { ...d.settings, survivalMode: 'manual', survivalManual: 60000, monthlyIncome: 100000 };
    const p = buildYearPlan({ data: d, entries: [], rates: null, year: 2027, todayStr: TODAY });
    expect(p.survival.yearly).toBe(720000);
    expect(p.expectedYearly).toBe(1200000);
    expect(p.requiredMonthly).toBe(60000);
    expect(p.surplus).toBe(480000);
    expect(p.survivalCovered).toBe(true);
  });

  it('pays for goals in priority order from what is left after surviving', () => {
    const d = fresh();
    d.settings = { ...d.settings, survivalMode: 'manual', survivalManual: 60000, monthlyIncome: 100000 };
    d.goals.push(goal('p', 'Party', 50000, 'dream'), goal('u', 'Umrah', 300000, 'must'), goal('t', 'Travel', 150000, 'want'));
    const p = buildYearPlan({ data: d, entries: [], rates: null, year: 2027, todayStr: TODAY });
    expect(p.goals.map((g) => g.goal.name)).toEqual(['Umrah', 'Travel', 'Party']);
    expect(p.goals.map((g) => g.status)).toEqual(['covered', 'covered', 'partial']);
    expect(p.goals[2].funded).toBe(30000);
    expect(p.goalsTotal).toBe(500000);
    expect(p.totalNeeded).toBe(1220000);
    expect(p.surplus).toBe(-20000);
    expect(p.requiredMonthly).toBeCloseTo(1220000 / 12, 5);
  });

  it('leaves goals unfunded when income does not even cover living costs', () => {
    const d = fresh();
    d.settings = { ...d.settings, survivalMode: 'manual', survivalManual: 60000, monthlyIncome: 50000 };
    d.goals.push(goal('t', 'Travel', 150000, 'want'));
    const p = buildYearPlan({ data: d, entries: [], rates: null, year: 2027, todayStr: TODAY });
    expect(p.survivalCovered).toBe(false);
    expect(p.goals[0].status).toBe('unfunded');
  });

  it('counts the months left in the year for the monthly saving target', () => {
    const d = fresh();
    d.goals.push(goal('t', 'Travel', 120000, 'want', { saved: 20000, year: 2026 }), goal('n', 'Next year', 120000, 'want'));
    const now = buildYearPlan({ data: d, entries: [], rates: null, year: 2026, todayStr: TODAY });
    expect(now.monthsLeft).toBe(1);
    expect(now.goals[0].monthlyNeeded).toBe(100000);
    const next = buildYearPlan({ data: d, entries: [], rates: null, year: 2027, todayStr: TODAY });
    expect(next.monthsLeft).toBe(12);
    expect(next.goals[0].monthlyNeeded).toBe(10000);
    expect(buildYearPlan({ data: d, entries: [], rates: null, year: 2025, todayStr: TODAY }).monthsLeft).toBe(0);
  });

  it('uses the exact sum of the year grid as the cost of surviving', () => {
    const d = fresh();
    d.settings = { ...d.settings, survivalMode: 'plan', monthlyIncome: 100000 };
    d.planLines.push(
      { id: 'rent', year: 2027, name: 'Rent', months: [...new Array(6).fill(45000), ...new Array(6).fill(50000)], ...base },
      { id: 'ins', year: 2027, name: 'Insurance', months: buildMonths('pick', 24000, { picked: [2], currency: 'PKR' }), ...base },
      { id: 'other', year: 2026, name: 'Other year', months: new Array(12).fill(1), ...base },
    );
    const s = survival(d, [], null, 2027, TODAY);
    expect(s.yearly).toBe(45000 * 6 + 50000 * 6 + 24000);
    expect(s.monthly).toBeCloseTo(s.yearly / 12, 5);
  });

  it('works out survival costs from real spending', () => {
    const d = fresh();
    d.settings = { ...d.settings, survivalMode: 'essentials' };
    const tx = (id: string, month: string, amount: number, cat: string) => d.transactions.push({ id, kind: 'expense', amount, currency: 'PKR', date: `${month}-10`, categoryId: cat, ...base });
    for (const m of ['2026-09', '2026-10', '2026-11']) {
      tx(`r${m}`, m, 40000, 'cat:home:rent');
      tx(`g${m}`, m, 20000, 'cat:entertainment:movies'); // a want, not counted as essential
    }
    const s = survival(d, ledgerEntries(d), null, 2026, TODAY);
    expect(s.monthly).toBe(40000);
    expect(s.basedOnMonths).toBe(3);
    expect(survival({ ...d, settings: { ...d.settings, survivalMode: 'all' } }, ledgerEntries(d), null, 2026, TODAY).monthly).toBe(60000);
  });

  it('picks the right year for a goal', () => {
    expect(goalYear({ year: 2028 }, 2026)).toBe(2028);
    expect(goalYear({ deadline: '2027-06-30' }, 2026)).toBe(2027);
    expect(goalYear({}, 2026)).toBe(2026);
  });

  it('compares the grid with what was actually spent, month by month', () => {
    const d = fresh();
    d.transactions.push({ id: 'x', kind: 'expense', amount: 48000, currency: 'PKR', date: '2026-11-02', categoryId: 'cat:home:rent', ...base });
    d.transactions.push({ id: 'y', kind: 'expense', amount: 20000, currency: 'PKR', date: '2026-11-03', categoryId: 'cat:saving:stocks', ...base });
    const actual = actualByMonth(d, ledgerEntries(d), null, 2026, TODAY);
    expect(actual[10]).toBe(48000); // savings are not living costs
    expect(actual[11]).toBe(0);
    expect(actualByMonth(d, ledgerEntries(d), null, 2027, TODAY).every((v) => v === null)).toBe(true);
  });

  it('suggests grid rows from recent spending', () => {
    const d = fresh();
    for (const m of ['2026-10', '2026-11']) {
      d.transactions.push({ id: `a${m}`, kind: 'expense', amount: 40000, currency: 'PKR', date: `${m}-02`, categoryId: 'cat:home:rent', ...base });
      d.transactions.push({ id: `b${m}`, kind: 'expense', amount: 10000, currency: 'PKR', date: `${m}-04`, categoryId: 'cat:food:eggs', ...base });
      d.transactions.push({ id: `c${m}`, kind: 'expense', amount: 5000, currency: 'PKR', date: `${m}-05`, categoryId: 'cat:saving:stocks', ...base });
    }
    const lines = suggestLinesFromHistory(d, ledgerEntries(d), null, TODAY);
    expect(lines.map((l) => [l.name, l.monthly])).toEqual([['Home', 40000], ['Food', 10000]]);
  });
});

describe('merging the salary split and the year grid between phones', () => {
  it('keeps the newer salary split', () => {
    const a = fresh();
    const b = fresh();
    a.allocation = { updatedAt: 5, base: 'salary', rounding: 1, absorb: true, buckets: preset('50-30-20') };
    b.allocation = { updatedAt: 9, base: 'salary', rounding: 5, absorb: true, buckets: preset('essentials-first') };
    expect(mergeData(a, b).allocation!.buckets).toHaveLength(5);
    expect(mergeData(b, a).allocation!.buckets).toHaveLength(5);
    expect(mergeData(fresh(), a).allocation!.updatedAt).toBe(5);
    expect(wouldChange(a, b)).toBe(true);
    expect(wouldChange(b, a)).toBe(false);
  });
  it('merges grid rows one by one', () => {
    const a = fresh();
    const b = fresh();
    a.planLines.push({ id: 'rent', year: 2027, name: 'Rent', months: new Array(12).fill(45000), ...base, updatedAt: 5 });
    b.planLines.push({ id: 'rent', year: 2027, name: 'Rent', months: new Array(12).fill(50000), ...base, updatedAt: 9 });
    b.planLines.push({ id: 'gym', year: 2027, name: 'Gym', months: new Array(12).fill(3500), ...base });
    const m = mergeData(a, b);
    expect(m.planLines).toHaveLength(2);
    expect(m.planLines.find((l) => l.id === 'rent')!.months[0]).toBe(50000);
  });
});

/* ------------------------------------------------------------------ */
/* A full plan written in rupees, not percentages                       */
/* ------------------------------------------------------------------ */

describe('a salary planned in fixed rupee amounts', () => {
  const SALARY = 166991;
  const living: [string, number][] = [['Home contribution', 60000], ['Internet', 2500], ['Netflix', 1000], ['Spotify', 500], ['F1 subscription', 900], ['Gym', 2500], ['Transport', 14000], ['Food', 15000], ['Cause / charity', 3000]];

  const make = (marriageMonthly: number): AppData => {
    const d = fresh();
    d.settings = { ...d.settings, monthlyIncome: SALARY, survivalMode: 'plan' };
    for (const [name, amt] of living) d.planLines.push({ id: name, year: 2027, name, months: buildMonths('monthly', amt, { currency: 'PKR' }), ...base });
    const goal = (id: string, name: string, target: number, monthly: number) => ({ id, name, target, saved: 0, monthly, currency: 'PKR', color: '#000', year: 2027, priority: 'must' as const, ...base });
    d.goals.push(goal('m', 'Marriage', 2000000, marriageMonthly), goal('u', 'University fees', 220000, 18333), goal('f', 'Mutual funds', 120000, 10000));
    d.allocation = {
      updatedAt: 1,
      base: 'salary',
      rounding: 1,
      absorb: true,
      buckets: [
        { id: 'b1', name: 'Living expenses', percent: 0, source: 'grid', icon: 'home', color: '#000', kind: 'spend', groups: ['need', 'want'] },
        { id: 'b2', name: 'Marriage fund', percent: 0, source: 'goal', goalId: 'm', icon: 'ring', color: '#000', kind: 'save' },
        { id: 'b3', name: 'University fund', percent: 0, source: 'goal', goalId: 'u', icon: 'school', color: '#000', kind: 'save' },
        { id: 'b4', name: 'Mutual funds', percent: 0, source: 'amount', amount: 10000, icon: 'chart-line', color: '#000', kind: 'save' },
      ],
    };
    return d;
  };

  it('adds up the living costs: 99,400 a month, 1,192,800 a year', () => {
    const d = make(39258);
    expect(monthTotals(d.planLines, 'PKR')[0]).toBe(99400);
    expect(yearTotal(d.planLines, 'PKR')).toBe(1192800);
  });

  it('assigns every rupee of the salary: nothing left over', () => {
    const d = make(39258);
    const v = allocationView(d, [], '2027-03', null, 0)!;
    expect(v.rows.map((r) => r.planned)).toEqual([99400, 39258, 18333, 10000]);
    expect(v.allocated).toBe(SALARY);
    expect(v.remaining).toBe(0);
    expect(v.allPercent).toBe(false);
  });

  it('shows what is still unassigned when the marriage contribution is only 20,000', () => {
    const d = make(20000);
    const v = allocationView(d, [], '2027-03', null, 0)!;
    expect(v.allocated).toBe(147733);
    expect(v.remaining).toBe(19258);
  });

  it('reports over-allocation as a negative remainder', () => {
    const d = make(60000);
    expect(allocationView(d, [], '2027-03', null, 0)!.remaining).toBe(-1 * (99400 + 60000 + 18333 + 10000 - SALARY));
  });

  it('mixes percent and fixed buckets: percentages are shares of the whole salary', () => {
    const d = fresh();
    d.settings = { ...d.settings, monthlyIncome: 100000 };
    d.allocation = {
      updatedAt: 1,
      base: 'salary',
      rounding: 0,
      absorb: true,
      buckets: [
        { id: 'a', name: 'Fixed', percent: 0, source: 'amount', amount: 30000, icon: 'home', color: '#000', kind: 'spend' },
        { id: 'b', name: 'Share', percent: 20, icon: 'home', color: '#000', kind: 'save' },
      ],
    };
    const v = allocationView(d, [], '2027-03', null, 0)!;
    expect(v.rows.map((r) => r.planned)).toEqual([30000, 20000]);
    expect(v.remaining).toBe(50000);
  });

  it('projects 39,258 a month into 4.71 lac by December, not 20 lac', () => {
    const p = buildYearPlan({ data: make(39258), entries: [], rates: null, year: 2027, todayStr: '2026-12-15' });
    const m = p.goals.find((g) => g.goal.name === 'Marriage')!;
    expect(m.monthly).toBe(39258);
    expect(m.projected).toBe(471096);
    expect(m.shortBy).toBe(2000000 - 471096);
    expect(m.onTrack).toBe(false);
    expect(m.monthlyNeeded).toBeCloseTo(166666.67, 1);
    // At that pace: 51 monthly contributions from January 2027 → the last one in March 2031.
    expect(m.monthsToTarget).toBe(51);
    expect(m.etaMonth).toBe('2031-03');
  });

  it('treats the university and mutual-fund goals as on track', () => {
    const p = buildYearPlan({ data: make(39258), entries: [], rates: null, year: 2027, todayStr: '2026-12-15' });
    expect(p.goals.find((g) => g.goal.name === 'University fees')!.onTrack).toBe(true); // 18,333 × 12 = 219,996 ≈ 220,000
    const mf = p.goals.find((g) => g.goal.name === 'Mutual funds')!;
    expect(mf.onTrack).toBe(true);
    expect(mf.monthsToTarget).toBe(12);
    expect(mf.etaMonth).toBe('2027-12');
  });

  it('shows the monthly picture and how much more income would be needed', () => {
    const full = buildYearPlan({ data: make(39258), entries: [], rates: null, year: 2027, todayStr: '2026-12-15' });
    expect(full.incomeMonthly).toBe(SALARY);
    expect(full.contributionsMonthly).toBe(39258 + 18333 + 10000);
    expect(full.leftMonthly).toBe(0);
    // To reach 20 lac in 12 months you need 166,667 a month, i.e. about 127,409 more than today's 39,258.
    expect(Math.round(full.extraIncomeNeeded)).toBeGreaterThan(127000);
    expect(Math.round(full.extraIncomeNeeded)).toBeLessThan(127500);
    const spare = buildYearPlan({ data: make(20000), entries: [], rates: null, year: 2027, todayStr: '2026-12-15' });
    expect(spare.leftMonthly).toBe(19258);
  });

  it('has no projection without a monthly contribution', () => {
    const d = make(39258);
    d.goals[0] = { ...d.goals[0], monthly: undefined };
    const p = buildYearPlan({ data: d, entries: [], rates: null, year: 2027, todayStr: '2026-12-15' });
    expect(p.goals[0].monthsToTarget).toBeNull();
    expect(p.goals[0].etaMonth).toBeNull();
  });
});
