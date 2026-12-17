import { describe, expect, it } from 'vitest';
import { createInitialData } from '../defaults';
import { accountBalances } from '../ledger';
import { mergeData, normalizeData } from '../merge';
import {
  allLoanStatuses,
  cardStatus,
  dueSoon,
  dueWords,
  committeeMonths,
  committeeStatus,
  investmentStatus,
  netWorth,
  nextDayOfMonth,
  trackingMoves,
  utilizationTone,
} from '../tracking';
import type { Account, AppData, Committee, CommitteePayment, Investment, InvestmentLog, Loan, LoanPayment } from '../types';

const T = 1_700_000_000_000;
const base = (): AppData => createInitialData('PKR', 'ds', T);
const e = { createdAt: T, updatedAt: T };

const loan = (o: Partial<Loan> = {}): Loan => ({ id: 'l1', direction: 'lent', who: 'Ali', currency: 'PKR', principal: 10000, date: '2026-12-01', ...e, ...o });
const pay = (o: Partial<LoanPayment> = {}): LoanPayment => ({ id: 'p1', loanId: 'l1', date: '2026-12-05', amount: 2500, ...e, ...o });

describe('loans', () => {
  it('tracks what is still owed', () => {
    const s = allLoanStatuses({ ...base(), loans: [loan()], loanPayments: [pay(), pay({ id: 'p2', amount: 1500 })] }, '2026-12-10')[0];
    expect(s.paid).toBe(4000);
    expect(s.outstanding).toBe(6000);
    expect(s.progress).toBeCloseTo(0.4);
    expect(s.settled).toBe(false);
  });
  it('settles when fully repaid and never goes negative', () => {
    const s = allLoanStatuses({ ...base(), loans: [loan()], loanPayments: [pay({ amount: 12000 })] })[0];
    expect(s.outstanding).toBe(0);
    expect(s.settled).toBe(true);
  });
  it('reports days to due date, negative when overdue', () => {
    const d = { ...base(), loans: [loan({ dueDate: '2026-12-20' })] };
    expect(allLoanStatuses(d, '2026-12-17')[0].daysToDue).toBe(3);
    expect(allLoanStatuses(d, '2026-12-25')[0].daysToDue).toBe(-5);
  });
  it('ignores deleted payments', () => {
    const s = allLoanStatuses({ ...base(), loans: [loan()], loanPayments: [pay({ deleted: true })] })[0];
    expect(s.paid).toBe(0);
  });
  it('lists open loans before settled ones', () => {
    const d = { ...base(), loans: [loan({ id: 'a', closed: true }), loan({ id: 'b' })] };
    expect(allLoanStatuses(d).map((s) => s.loan.id)).toEqual(['b', 'a']);
  });
});

describe('credit cards', () => {
  const card: Account = { id: 'c', name: 'HBL', type: 'card', currency: 'PKR', openingBalance: 0, color: '#000', creditLimit: 100000, dueDay: 25, statementDay: 10, ...e };
  it('shows owed, available and utilization', () => {
    const s = cardStatus(card, -30000, '2026-12-17');
    expect(s.owed).toBe(30000);
    expect(s.available).toBe(70000);
    expect(s.utilization).toBeCloseTo(0.3);
    expect(s.nextDueDate).toBe('2026-12-25');
    expect(s.daysToDue).toBe(8);
    expect(s.nextStatementDate).toBe('2027-01-10');
  });
  it('owes nothing when the balance is positive', () => {
    expect(cardStatus(card, 500, '2026-12-17').owed).toBe(0);
  });
  it('works without a limit or dates', () => {
    const s = cardStatus({ ...card, creditLimit: undefined, dueDay: undefined, statementDay: undefined }, -100);
    expect(s.utilization).toBeUndefined();
    expect(s.nextDueDate).toBeUndefined();
  });
  it('rolls the due day to the next month and clamps short months', () => {
    expect(nextDayOfMonth(25, '2026-12-26')).toBe('2027-01-25');
    expect(nextDayOfMonth(31, '2027-02-10')).toBe('2027-02-28');
    expect(nextDayOfMonth(17, '2026-12-17')).toBe('2026-12-17');
  });
  it('grades utilization', () => {
    expect(utilizationTone(0.1)).toBe('good');
    expect(utilizationTone(0.5)).toBe('warn');
    expect(utilizationTone(0.9)).toBe('bad');
    expect(utilizationTone(undefined)).toBe('none');
  });
});

describe('investments', () => {
  const inv: Investment = { id: 'i', name: 'Meezan fund', kind: 'fund', currency: 'PKR', ...e };
  const log = (o: Partial<InvestmentLog>): InvestmentLog => ({ id: Math.random().toString(), investmentId: 'i', date: '2026-01-01', kind: 'buy', amount: 0, ...e, ...o });
  it('computes gain and return from a recorded value', () => {
    const s = investmentStatus(inv, [log({ amount: 100000 }), log({ date: '2026-06-01', kind: 'value', amount: 112000 })]);
    expect(s.invested).toBe(100000);
    expect(s.value).toBe(112000);
    expect(s.gain).toBe(12000);
    expect(s.returnPct).toBeCloseTo(0.12);
  });
  it('treats it as flat until a value is recorded', () => {
    const s = investmentStatus(inv, [log({ amount: 50000 })]);
    expect(s.value).toBe(50000);
    expect(s.gain).toBe(0);
    expect(s.hasValue).toBe(false);
  });
  it('adds buys made after the last value', () => {
    const s = investmentStatus(inv, [log({ amount: 100000 }), log({ date: '2026-03-01', kind: 'value', amount: 110000 }), log({ date: '2026-04-01', amount: 20000 })]);
    expect(s.value).toBe(130000);
    expect(s.gain).toBe(10000);
  });
  it('does not count a same-day purchase twice when the value is recorded after it', () => {
    const s = investmentStatus(inv, [log({ amount: 100000, createdAt: T }), log({ kind: 'value', amount: 112000, createdAt: T + 1 })]);
    expect(s.value).toBe(112000);
    expect(s.gain).toBe(12000);
    expect(s.returnPct).toBeCloseTo(0.12);
  });
  it('counts money taken out as part of the gain', () => {
    const s = investmentStatus(inv, [
      log({ amount: 100000 }),
      log({ date: '2026-02-01', kind: 'value', amount: 120000 }),
      log({ date: '2026-02-02', kind: 'sell', amount: 60000 }),
    ]);
    expect(s.value).toBe(60000);
    expect(s.invested).toBe(40000);
    expect(s.gain).toBe(20000);
  });
  it('shows a loss as negative', () => {
    const s = investmentStatus(inv, [log({ amount: 100000 }), log({ date: '2026-02-01', kind: 'value', amount: 80000 })]);
    expect(s.gain).toBe(-20000);
    expect(s.returnPct).toBeCloseTo(-0.2);
  });
});

describe('committees', () => {
  const c: Committee = { id: 'c', name: 'Office BC', currency: 'PKR', installment: 10000, members: 6, startMonth: '2026-11', myTurn: 4, dueDay: 5, ...e };
  const paid = (month: string, o: Partial<CommitteePayment> = {}): CommitteePayment => ({
    id: 'p' + month,
    committeeId: 'c',
    kind: 'paid',
    month,
    date: `${month}-05`,
    amount: 10000,
    ...e,
    ...o,
  });
  it('lists one month per member', () => {
    expect(committeeMonths(c)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
  });
  it('tracks progress, the next due date and your payout month', () => {
    const s = committeeStatus(c, [paid('2026-11')], '2026-12-01');
    expect(s.paidMonths).toBe(1);
    expect(s.remainingMonths).toBe(5);
    expect(s.remainingTotal).toBe(50000);
    expect(s.payout).toBe(60000);
    expect(s.payoutMonth).toBe('2027-02');
    expect(s.nextDue).toEqual({ month: '2026-12', date: '2026-12-05', daysAway: 4 });
    expect(s.finished).toBe(false);
  });
  it('is finished when every month is paid and the pot was received', () => {
    const all = committeeMonths(c).map((m) => paid(m));
    all.push(paid('2027-02', { id: 'r', kind: 'received', amount: 60000 }));
    const s = committeeStatus(c, all);
    expect(s.finished).toBe(true);
    expect(s.nextDue).toBeUndefined();
  });
});

describe('balances and net worth', () => {
  const d = (): AppData => {
    const x = base();
    x.accounts = [{ id: 'bank', name: 'Bank', type: 'bank', currency: 'PKR', openingBalance: 100000, color: '#000', ...e }];
    return x;
  };
  it('moves accounts for loans, investments and committees without touching spending', () => {
    const x = d();
    x.loans = [loan({ accountId: 'bank' })];
    x.loanPayments = [pay({ accountId: 'bank' })];
    x.investments = [{ id: 'i', name: 'Fund', kind: 'fund', currency: 'PKR', ...e }];
    x.investmentLogs = [
      { id: 'g', investmentId: 'i', date: '2026-12-02', kind: 'buy', amount: 20000, accountId: 'bank', ...e },
      { id: 'v', investmentId: 'i', date: '2026-12-03', kind: 'value', amount: 25000, ...e },
    ];
    x.committees = [{ id: 'c', name: 'BC', currency: 'PKR', installment: 5000, members: 4, startMonth: '2026-12', myTurn: 2, dueDay: 5, accountId: 'bank', ...e }];
    x.committeePayments = [{ id: 'cp', committeeId: 'c', kind: 'paid', month: '2026-12', date: '2026-12-05', amount: 5000, ...e }];
    // 100000 - 10000 (lent) + 2500 (repaid) - 20000 (bought) - 5000 (BC)
    expect(accountBalances(x, null).get('bank')).toBe(67500);
  });
  it('does not move an account when none was chosen', () => {
    const x = d();
    x.loans = [loan()];
    expect(trackingMoves(x)).toEqual([]);
    expect(accountBalances(x, null).get('bank')).toBe(100000);
  });
  it('adds up assets and liabilities in the main currency', () => {
    const x = d();
    x.accounts.push({ id: 'card', name: 'Card', type: 'card', currency: 'PKR', openingBalance: -15000, color: '#000', ...e });
    x.loans = [loan({ id: 'a', principal: 10000 }), loan({ id: 'b', direction: 'borrowed', principal: 4000 })];
    x.investments = [{ id: 'i', name: 'Fund', kind: 'fund', currency: 'PKR', ...e }];
    x.investmentLogs = [{ id: 'v', investmentId: 'i', date: '2026-12-03', kind: 'value', amount: 30000, ...e }];
    const nw = netWorth(x, accountBalances(x, null), null, '2026-12-10');
    expect(nw.totalAssets).toBe(100000 + 30000 + 10000);
    expect(nw.totalLiabilities).toBe(15000 + 4000);
    expect(nw.net).toBe(121000);
    expect(nw.missing).toEqual([]);
  });
  it('reports a currency with no rate and leaves it out', () => {
    const x = d();
    x.loans = [loan({ currency: 'EUR' })];
    const nw = netWorth(x, accountBalances(x, null), null);
    expect(nw.missing).toEqual(['EUR']);
    expect(nw.assets.lent).toBe(0);
  });
});

describe('due soon', () => {
  it('collects cards, loans and committees, soonest first', () => {
    const x = base();
    x.accounts.push({ id: 'card', name: 'HBL', type: 'card', currency: 'PKR', openingBalance: -9000, color: '#000', dueDay: 20, ...e });
    x.loans = [loan({ dueDate: '2026-12-16' }), loan({ id: 'far', dueDate: '2027-03-01' })];
    x.committees = [{ id: 'c', name: 'BC', currency: 'PKR', installment: 5000, members: 4, startMonth: '2026-12', myTurn: 2, dueDay: 18, ...e }];
    const items = dueSoon(x, accountBalances(x, null), 7, '2026-12-17');
    expect(items.map((i) => [i.kind, i.daysAway])).toEqual([
      ['loan', -1],
      ['committee', 1],
      ['card', 3],
    ]);
  });
  it('ignores a card that is paid off', () => {
    const x = base();
    x.accounts.push({ id: 'card', name: 'HBL', type: 'card', currency: 'PKR', openingBalance: 0, color: '#000', dueDay: 20, ...e });
    expect(dueSoon(x, accountBalances(x, null), 7, '2026-12-17')).toEqual([]);
  });
  it('words the distance', () => {
    expect([dueWords(-2), dueWords(0), dueWords(1), dueWords(4)]).toEqual(['2 days overdue', 'Today', 'Tomorrow', 'In 4 days']);
  });
});

describe('merge and normalize', () => {
  it('fills the new collections on old files', () => {
    const old = { ...base() } as Partial<AppData>;
    delete old.loans;
    delete old.committeePayments;
    const n = normalizeData(old as AppData);
    expect(n.loans).toEqual([]);
    expect(n.committeePayments).toEqual([]);
  });
  it('merges loans from two phones, newest edit wins', () => {
    const a = { ...base(), loans: [loan({ updatedAt: T + 10, principal: 12000 })] };
    const b = { ...base(), loans: [loan(), loan({ id: 'l2', who: 'Sara' })] };
    const m = mergeData(a, b);
    expect(m.loans).toHaveLength(2);
    expect(m.loans.find((l) => l.id === 'l1')?.principal).toBe(12000);
  });
});
