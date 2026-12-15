import { describe, expect, it } from 'vitest';
import { allocationView, plannedAmounts } from '../allocation';
import { createInitialData } from '../defaults';
import { accountBalances, materializeRecurring } from '../ledger';
import { SUBSCRIPTION_PRESETS, dueText, subscriptionMonths, subscriptionsOf, summarizeSubscriptions, upcomingCharges } from '../subscriptions';
import type { AppData, RatesSnapshot, Recurring } from '../types';

const base = { createdAt: 1, updatedAt: 1 };
const rates: RatesSnapshot = { date: '2026-12-01', fetchedAt: 0, perUsd: { usd: 1, pkr: 280, eur: 0.9 } };
const TODAY = '2026-12-15';

const sub = (id: string, name: string, amount: number, extra: Partial<Recurring> = {}): Recurring => ({
  id,
  kind: 'expense',
  name,
  amount,
  currency: 'PKR',
  frequency: 'monthly',
  startDate: '2026-12-20',
  nextDate: '2026-12-20',
  subscription: true,
  accountId: 'acct:card',
  ...base,
  ...extra,
});

const make = (): AppData => {
  const d = createInitialData('PKR', 'x', 1000);
  d.accounts.push({ id: 'acct:card', name: 'HBL Visa', type: 'card', currency: 'PKR', openingBalance: 50000, color: '#000', ...base });
  d.accounts.push({ id: 'acct:jazz', name: 'JazzCash', type: 'wallet', currency: 'PKR', openingBalance: 5000, color: '#000', ...base });
  d.recurring.push(
    sub('n', 'Netflix', 1000, { nextDate: '2026-12-18' }),
    sub('s', 'Spotify', 500, { nextDate: '2026-12-25', accountId: 'acct:jazz' }),
    sub('c', 'Claude', 20, { currency: 'USD', nextDate: '2027-01-03' }),
    sub('i', 'iCloud', 12000, { frequency: 'yearly', nextDate: '2027-03-10' }),
    sub('p', 'Paused thing', 9999, { paused: true }),
    { ...sub('r', 'Rent', 45000), subscription: undefined }, // a bill, not a subscription
  );
  return d;
};

describe('subscriptions', () => {
  it('only lists recurring expenses marked as subscriptions', () => {
    expect(subscriptionsOf(make()).map((s) => s.name)).toEqual(['Netflix', 'Spotify', 'Claude', 'iCloud', 'Paused thing']);
  });

  it('adds up the monthly and yearly cost, converting other currencies and skipping paused ones', () => {
    const s = summarizeSubscriptions(subscriptionsOf(make()), 'PKR', rates);
    // 1,000 + 500 + 20 USD × 280 + 12,000 / 12
    expect(s.monthly).toBeCloseTo(1000 + 500 + 5600 + 1000, 5);
    expect(s.yearly).toBeCloseTo(s.monthly * 12, 5);
    expect(s.count).toBe(4);
  });

  it('groups the monthly cost by the account or card it is charged to', () => {
    const s = summarizeSubscriptions(subscriptionsOf(make()), 'PKR', rates);
    expect(s.byAccount.get('acct:card')).toEqual({ monthly: 1000 + 5600 + 1000, count: 3 });
    expect(s.byAccount.get('acct:jazz')).toEqual({ monthly: 500, count: 1 });
  });

  it('leaves out a currency with no exchange rate and says so', () => {
    const s = summarizeSubscriptions(subscriptionsOf(make()), 'PKR', null);
    expect(s.missingRates).toEqual(['USD']);
    expect(s.monthly).toBeCloseTo(1000 + 500 + 1000, 5);
  });

  it('lists everything charged in the next two weeks, soonest first (bills included)', () => {
    const d = make();
    expect(upcomingCharges(d, 14, TODAY).map((r) => r.name)).toEqual(['Netflix', 'Rent', 'Spotify']);
    expect(upcomingCharges(d, 100, TODAY).map((r) => r.name)).toContain('iCloud');
    expect(upcomingCharges(d, 100, TODAY).map((r) => r.name)).not.toContain('Paused thing');
  });

  it('describes when a charge is due', () => {
    expect(dueText('2026-12-15', TODAY)).toBe('today');
    expect(dueText('2026-12-16', TODAY)).toBe('tomorrow');
    expect(dueText('2026-12-20', TODAY)).toBe('in 5 days');
    expect(dueText('2026-12-13', TODAY)).toBe('2 days overdue');
  });

  it('posts the charge to the card on the due date, in the subscription currency', () => {
    const d = make();
    const claude = d.recurring.find((r) => r.id === 'c')!;
    const { transactions } = materializeRecurring([{ ...claude, nextDate: '2026-12-10' }], new Set(), TODAY, 5);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({ amount: 20, currency: 'USD', accountId: 'acct:card', date: '2026-12-10' });
    d.transactions.push(...transactions);
    // 20 USD on a PKR card at 280 → 5,600 off the card
    expect(accountBalances(d, rates).get('acct:card')).toBeCloseTo(50000 - 5600, 5);
  });

  it('works out what the subscriptions cost in each month of a year', () => {
    const months = subscriptionMonths(subscriptionsOf(make()), 2027, 'PKR', rates);
    // Netflix 1,000 + Spotify 500 + Claude 5,600 every month; iCloud 12,000 in March only
    expect(months[0]).toBe(7100);
    expect(months[2]).toBe(7100 + 12000);
    expect(months.reduce((a, v) => a + v, 0)).toBe(7100 * 12 + 12000);
  });

  it('counts weekly subscriptions once per week and stops at the end date', () => {
    const weekly = sub('w', 'Weekly thing', 100, { frequency: 'weekly', nextDate: '2027-01-04' });
    const total = subscriptionMonths([weekly], 2027, 'PKR', null).reduce((a, v) => a + v, 0);
    expect(total).toBe(100 * 52); // 2027-01-04 is a Monday; 52 Mondays in 2027
    const ending = sub('e', 'Trial', 100, { endDate: '2027-03-31', nextDate: '2027-01-05' });
    expect(subscriptionMonths([ending], 2027, 'PKR', null).filter((v) => v > 0)).toHaveLength(3);
  });

  it('has quick picks that match real default categories', () => {
    const ids = new Set(createInitialData('PKR', 'x', 0).categories.map((c) => c.id));
    for (const p of SUBSCRIPTION_PRESETS) expect(ids.has(p.categoryId), p.name).toBe(true);
  });
});

describe('fixed bucket amounts in any currency', () => {
  const make2 = (): AppData => {
    const d = createInitialData('PKR', 'x', 1000);
    d.settings = { ...d.settings, monthlyIncome: 200000 };
    d.allocation = {
      updatedAt: 1,
      base: 'salary',
      rounding: 0,
      absorb: true,
      buckets: [
        { id: 'usd', name: 'Dollar savings', percent: 0, source: 'amount', amount: 100, amountCurrency: 'USD', icon: 'cash', color: '#000', kind: 'save' },
        { id: 'pkr', name: 'Rupee fixed', percent: 0, source: 'amount', amount: 20000, icon: 'cash', color: '#000', kind: 'save' },
        { id: 'pct', name: 'Share', percent: 10, icon: 'cash', color: '#000', kind: 'save' },
      ],
    };
    return d;
  };

  it('converts a fixed amount in another currency to the base currency', () => {
    const d = make2();
    expect(plannedAmounts(d, d.allocation!.buckets, 200000, '2026-12', rates, { rounding: 0, absorb: true })).toEqual([28000, 20000, 20000]);
  });

  it('shows percent, rupee and dollar buckets side by side with their share of the salary', () => {
    const d = make2();
    const v = allocationView(d, [], '2026-12', rates, 0)!;
    expect(v.rows.map((r) => Math.round(r.sharePct * 10) / 10)).toEqual([14, 10, 10]);
    expect(v.allocated).toBe(68000);
    expect(v.remaining).toBe(132000);
    expect(v.missingRates).toEqual([]);
  });

  it('counts a bucket as 0 and flags the currency when no exchange rate is known', () => {
    const d = make2();
    const v = allocationView(d, [], '2026-12', null, 0)!;
    expect(v.rows[0].planned).toBe(0);
    expect(v.missingRates).toEqual(['USD']);
    expect(v.rows[1].planned).toBe(20000);
  });
});
