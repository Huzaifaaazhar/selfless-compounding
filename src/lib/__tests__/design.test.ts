import { describe, expect, it } from 'vitest';
import { createInitialData, defaultSettings } from '../defaults';
import { accountsByUse, frequentCategories, peopleByUse, quickActionOrder } from '../frequency';
import { ledgerEntries, accountBalances, monthlyTrend, summarizeMonth } from '../ledger';
import { allocationView } from '../allocation';
import { personalTips } from '../insights';
import { DIM_OPACITY, DOHERTY_MS, DURATION, MAX_QUICK_ACTIONS, MIN_TARGET, blurAt, dimOpacity, rubberBand, rubberBandSigned, shouldDismiss, swipeDecision } from '../motion';
import type { AppData } from '../types';

const base = { createdAt: 1, updatedAt: 1 };
const TODAY = '2026-12-15';

describe('light mode is the default', () => {
  it('starts in light mode for a new user', () => {
    expect(defaultSettings('PKR', 0).theme).toBe('light');
    expect(createInitialData('PKR', 'x', 0).settings.theme).toBe('light');
  });
});

describe('Doherty threshold: nothing makes the user wait', () => {
  it('keeps every animation well under 400 ms', () => {
    for (const [name, ms] of Object.entries(DURATION)) expect(ms, name).toBeLessThan(DOHERTY_MS);
    expect(DURATION.instant).toBeLessThan(DURATION.fast);
    expect(DURATION.fast).toBeLessThan(DURATION.base);
    expect(DURATION.base).toBeLessThan(DURATION.slow);
  });

  it('computes everything the Home screen shows in a fraction of that, on five years of daily use', () => {
    const d = createInitialData('PKR', 'x', 1000);
    const cats = d.categories.filter((c) => c.parentId && c.kind === 'expense').map((c) => c.id);
    let n = 0;
    for (let y = 2022; y <= 2026; y++)
      for (let m = 0; m < 12; m++)
        for (let day = 1; day <= 28; day++)
          for (let k = 0; k < 3; k++)
            d.transactions.push({ id: `t${n++}`, kind: 'expense', amount: 100 + ((n * 37) % 5000), currency: n % 9 === 0 ? 'USD' : 'PKR', date: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, categoryId: cats[n % cats.length], accountId: 'acct:cash', ...base });
    d.settings.monthlyIncome = 150000;
    d.allocation = { updatedAt: 1, base: 'salary', rounding: 1, absorb: true, buckets: [{ id: 'a', name: 'A', percent: 60, icon: 'x', color: '#000', kind: 'spend', groups: ['need'] }, { id: 'b', name: 'B', percent: 40, icon: 'x', color: '#000', kind: 'spend', groups: ['want'] }] };
    const rates = { date: '2026-12-01', fetchedAt: 0, perUsd: { usd: 1, pkr: 280 } };
    const start = performance.now();
    const entries = ledgerEntries(d);
    accountBalances(d, rates);
    const thisMonth = summarizeMonth(d, entries, '2026-11', rates);
    monthlyTrend(d, entries, '2026-11', 6, rates);
    allocationView(d, entries, '2026-11', rates, 0);
    personalTips({ data: d, entries, month: '2026-11', thisMonth, lastMonth: summarizeMonth(d, entries, '2026-10', rates), rates, now: '2026-11-20' });
    const ms = performance.now() - start;
    // A phone is several times slower than this machine, so keep a wide margin below 400 ms.
    expect(d.transactions.length).toBeGreaterThan(5000);
    expect(ms).toBeLessThan(DOHERTY_MS / 2);
  });
});

describe('Fitts law: big, reachable targets', () => {
  it('keeps the minimum touch target at 44 points', () => {
    expect(MIN_TARGET).toBe(44);
  });
});

describe('rubber band past the edge', () => {
  it('follows the finger closely at first, then resists', () => {
    const early = rubberBand(20, 400);
    const late = rubberBand(300, 400);
    // Like iOS, it starts at about 55% of the finger's movement …
    expect(early / 20).toBeGreaterThan(0.5);
    expect(early / 20).toBeLessThan(0.56);
    // … and resists more and more the further it is pulled.
    expect(late / 300).toBeLessThan(0.4);
    expect(late / 300).toBeLessThan(early / 20);
  });
  it('never travels further than the dimension, however far you pull', () => {
    expect(rubberBand(1_000_000, 400)).toBeLessThan(400);
    expect(rubberBand(1_000_000, 400)).toBeGreaterThan(399);
  });
  it('always moves forward as you pull further (monotonic) with shrinking gains', () => {
    let prev = 0;
    let prevGain = Infinity;
    for (let d = 10; d <= 400; d += 10) {
      const v = rubberBand(d, 300);
      expect(v).toBeGreaterThan(prev);
      expect(v - prev).toBeLessThanOrEqual(prevGain + 1e-9);
      prevGain = v - prev;
      prev = v;
    }
  });
  it('does nothing without a pull, and keeps the direction of the pull', () => {
    expect(rubberBand(0, 300)).toBe(0);
    expect(rubberBand(-5, 300)).toBe(0);
    expect(rubberBandSigned(-100, 300)).toBeCloseTo(-rubberBand(100, 300), 9);
    expect(rubberBandSigned(100, 300)).toBeCloseTo(rubberBand(100, 300), 9);
  });
  it('decides whether a dragged sheet closes', () => {
    expect(shouldDismiss(30, 0.1, 400)).toBe(false);
    expect(shouldDismiss(150, 0.1, 400)).toBe(true);
    expect(shouldDismiss(30, 1.2, 400)).toBe(true); // a quick flick closes it
    expect(shouldDismiss(5, 2, 400)).toBe(false); // a tap is not a flick
  });
  it('swipes to the neighbouring month, but bounces back at the current month', () => {
    expect(swipeDecision(120, 0, { canPrev: true, canNext: false })).toBe('prev');
    expect(swipeDecision(-120, 0, { canPrev: true, canNext: false })).toBe('stay'); // nothing newer than now
    expect(swipeDecision(-120, 0, { canPrev: true, canNext: true })).toBe('next');
    expect(swipeDecision(30, 0.1, { canPrev: true, canNext: true })).toBe('stay');
    expect(swipeDecision(30, 0.9, { canPrev: true, canNext: true })).toBe('prev'); // a quick flick counts
  });
});

describe('crossfade icons with a blur', () => {
  it('is sharp at both ends and softest in the middle', () => {
    expect(blurAt(0, 4)).toBe(0);
    expect(blurAt(1, 4)).toBe(0);
    expect(blurAt(0.5, 4)).toBe(4);
    expect(blurAt(0.25, 4)).toBeGreaterThan(0);
    expect(blurAt(0.25, 4)).toBeLessThan(4);
  });
  it('stays in range for any progress', () => {
    for (const p of [-1, 0.1, 0.9, 2]) {
      expect(blurAt(p, 4)).toBeGreaterThanOrEqual(0);
      expect(blurAt(p, 4)).toBeLessThanOrEqual(4);
    }
  });
});

describe('stage the focus, dim the rest', () => {
  it('dims everything except the focused thing, and nothing when nothing is focused', () => {
    expect(dimOpacity(true, true)).toBe(1);
    expect(dimOpacity(false, true)).toBe(DIM_OPACITY);
    expect(dimOpacity(false, false)).toBe(1);
    expect(DIM_OPACITY).toBeGreaterThan(0.3); // still readable
  });
});

describe('frequency of use', () => {
  const make = (): AppData => {
    const d = createInitialData('PKR', 'x', 1000);
    const tx = (id: string, date: string, categoryId: string, extra = {}) => d.transactions.push({ id, kind: 'expense', amount: 10, currency: 'PKR', date, categoryId, accountId: 'acct:cash', ...base, ...extra });
    for (let i = 0; i < 6; i++) tx(`milk${i}`, `2026-12-${String(1 + i).padStart(2, '0')}`, 'cat:food:milk');
    for (let i = 0; i < 3; i++) tx(`bykea${i}`, `2026-12-${String(5 + i).padStart(2, '0')}`, 'cat:travel:bykea');
    tx('old', '2026-01-02', 'cat:apps:netflix');
    tx('old2', '2026-01-03', 'cat:apps:netflix');
    return d;
  };

  it('ranks the categories you use most first', () => {
    expect(frequentCategories(make(), 'expense', 3, TODAY)).toEqual(['cat:food:milk', 'cat:travel:bykea', 'cat:apps:netflix']);
  });
  it('counts recent use more than old use', () => {
    const d = make();
    // Netflix: two old entries; Gym: one entry this week. Recent beats old.
    d.transactions.push({ id: 'g', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-12-14', categoryId: 'cat:fitness:gym-fees', ...base });
    d.transactions.push({ id: 'g2', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-12-13', categoryId: 'cat:fitness:gym-fees', ...base });
    const top = frequentCategories(d, 'expense', 6, TODAY);
    expect(top.indexOf('cat:fitness:gym-fees')).toBeLessThan(top.indexOf('cat:apps:netflix'));
  });
  it('ignores deleted entries, other kinds and removed categories', () => {
    const d = make();
    d.transactions.forEach((t) => { if (t.categoryId === 'cat:food:milk') t.deleted = true; });
    d.transactions.push({ id: 'inc', kind: 'income', amount: 1, currency: 'PKR', date: '2026-12-10', categoryId: 'cat:salary:monthly-salary', ...base });
    expect(frequentCategories(d, 'expense', 6, TODAY)[0]).toBe('cat:travel:bykea');
    expect(frequentCategories(d, 'income', 6, TODAY)).toEqual(['cat:salary:monthly-salary']);
  });
  it('orders accounts and friends by how often they are used', () => {
    const d = make();
    d.accounts.push({ id: 'acct:bank', name: 'Bank', type: 'bank', currency: 'PKR', openingBalance: 0, color: '#000', ...base });
    d.transactions.push({ id: 'b1', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-12-10', accountId: 'acct:bank', ...base });
    expect(accountsByUse(d, TODAY)[0]).toBe('acct:cash');
    d.splits.push({ id: 's1', title: 'x', date: '2026-12-10', currency: 'PKR', mode: 'equal', participantIds: ['me', 'ali'], baseAmount: 10, payers: [{ personId: 'me', amount: 10 }], ...base });
    d.splits.push({ id: 's2', title: 'y', date: '2026-12-11', currency: 'PKR', mode: 'equal', participantIds: ['me', 'ali', 'sara'], baseAmount: 10, payers: [{ personId: 'me', amount: 10 }], ...base });
    expect(peopleByUse(d, TODAY)).toEqual(['ali', 'sara']); // the user is not one of their own friends
  });
  it('keeps "Expense" first in the quick-add menu and orders the rest by use', () => {
    const d = make();
    expect(quickActionOrder(d, TODAY)[0]).toBe('expense');
    expect(quickActionOrder(d, TODAY)).toHaveLength(MAX_QUICK_ACTIONS);
    d.transactions.push({ id: 't1', kind: 'transfer', amount: 5, currency: 'PKR', date: '2026-12-10', accountId: 'acct:cash', toAccountId: 'acct:cash', ...base });
    d.transactions.push({ id: 't2', kind: 'transfer', amount: 5, currency: 'PKR', date: '2026-12-11', accountId: 'acct:cash', toAccountId: 'acct:cash', ...base });
    const order = quickActionOrder(d, TODAY);
    expect(order.indexOf('transfer')).toBeLessThan(order.indexOf('income'));
    expect(new Set(order).size).toBe(order.length);
  });
});
