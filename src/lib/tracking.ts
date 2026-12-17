/**
 * Money tracking: loans, credit cards, investments, committees and net worth.
 * Pure functions over AppData, so they are easy to test and run offline.
 */
import { addMonths, daysInMonth, diffDays, parseISODate, today } from './dates';
import { convert, formatMoney } from './money';
import {
  type Account,
  type AppData,
  type Committee,
  type CommitteePayment,
  type CurrencyCode,
  type ID,
  type ISODate,
  type Investment,
  type InvestmentLog,
  type Loan,
  type LoanPayment,
  type RatesSnapshot,
} from './types';

const live = <T extends { deleted?: boolean }>(xs: T[] | undefined): T[] => (xs ?? []).filter((x) => !x.deleted);
const byDate = <T extends { date: ISODate; createdAt: number }>(a: T, b: T) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1);
const round2 = (n: number) => Math.round(n * 100) / 100;

/* ---------------------------- Loans -------------------------------- */

export interface LoanStatus {
  loan: Loan;
  paid: number;
  outstanding: number;
  /** 0-1 */
  progress: number;
  settled: boolean;
  /** Days until the due date (negative = overdue). Undefined when there is no due date or it is settled. */
  daysToDue?: number;
  payments: LoanPayment[];
}

export function loanStatus(loan: Loan, payments: LoanPayment[], todayStr: ISODate = today()): LoanStatus {
  const mine = live(payments)
    .filter((p) => p.loanId === loan.id)
    .sort(byDate);
  const paid = round2(mine.reduce((a, p) => a + p.amount, 0));
  const outstanding = Math.max(0, round2(loan.principal - paid));
  const settled = outstanding <= 0 || !!loan.closed;
  return {
    loan,
    paid,
    outstanding: settled ? 0 : outstanding,
    progress: loan.principal > 0 ? Math.min(1, paid / loan.principal) : 0,
    settled,
    daysToDue: loan.dueDate && !settled ? diffDays(loan.dueDate, todayStr) : undefined,
    payments: mine,
  };
}

export function allLoanStatuses(data: AppData, todayStr: ISODate = today()): LoanStatus[] {
  return live(data.loans)
    .map((l) => loanStatus(l, data.loanPayments, todayStr))
    .sort((a, b) => Number(a.settled) - Number(b.settled) || (a.loan.dueDate ?? '9999').localeCompare(b.loan.dueDate ?? '9999') || b.loan.date.localeCompare(a.loan.date));
}

/* ---------------------------- Cards -------------------------------- */

export interface CardStatus {
  account: Account;
  /** Amount currently owed, in the card's own currency (0 when the balance is positive). */
  owed: number;
  limit?: number;
  available?: number;
  /** 0-1+ ; undefined when there is no limit. */
  utilization?: number;
  nextDueDate?: ISODate;
  daysToDue?: number;
  nextStatementDate?: ISODate;
}

/** The next date a day-of-month falls on, today included. Short months clamp to their last day. */
export function nextDayOfMonth(day: number, from: ISODate = today()): ISODate {
  const base = parseISODate(from);
  const month = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`;
  const clamp = (m: string) => Math.min(day, daysInMonth(m));
  const thisMonth = `${month}-${String(clamp(month)).padStart(2, '0')}`;
  if (thisMonth >= from) return thisMonth;
  const next = addMonths(month, 1);
  return `${next}-${String(clamp(next)).padStart(2, '0')}`;
}

export function cardStatus(account: Account, balance: number, todayStr: ISODate = today()): CardStatus {
  const owed = Math.max(0, round2(-balance));
  const limit = account.creditLimit && account.creditLimit > 0 ? account.creditLimit : undefined;
  const nextDueDate = account.dueDay ? nextDayOfMonth(account.dueDay, todayStr) : undefined;
  return {
    account,
    owed,
    limit,
    available: limit != null ? Math.max(0, round2(limit - owed)) : undefined,
    utilization: limit != null ? owed / limit : undefined,
    nextDueDate,
    daysToDue: nextDueDate ? diffDays(nextDueDate, todayStr) : undefined,
    nextStatementDate: account.statementDay ? nextDayOfMonth(account.statementDay, todayStr) : undefined,
  };
}

export function cardStatuses(data: AppData, balances: Map<ID, number>, todayStr: ISODate = today()): CardStatus[] {
  return live(data.accounts)
    .filter((a) => a.type === 'card' && !a.archived)
    .map((a) => cardStatus(a, balances.get(a.id) ?? 0, todayStr));
}

/** Banks like to see under 30% used. */
export function utilizationTone(u: number | undefined): 'good' | 'warn' | 'bad' | 'none' {
  if (u == null) return 'none';
  return u < 0.3 ? 'good' : u < 0.7 ? 'warn' : 'bad';
}

/* ------------------------- Investments ----------------------------- */

export interface InvestmentStatus {
  investment: Investment;
  /** Money put in minus money taken out. */
  invested: number;
  /** Latest recorded value; falls back to what you put in when no value was ever recorded. */
  value: number;
  valueDate?: ISODate;
  gain: number;
  /** gain / total bought, undefined until something was bought. */
  returnPct?: number;
  hasValue: boolean;
  logs: InvestmentLog[];
  /** Value over time, oldest first, for the chart. */
  series: { date: ISODate; value: number }[];
}

export function investmentStatus(inv: Investment, logs: InvestmentLog[]): InvestmentStatus {
  const mine = live(logs)
    .filter((l) => l.investmentId === inv.id)
    .sort(byDate);
  let bought = 0;
  let sold = 0;
  let latest: InvestmentLog | undefined;
  const series: InvestmentStatus['series'] = [];
  let runningNet = 0;
  for (const l of mine) {
    if (l.kind === 'buy') {
      bought += l.amount;
      runningNet += l.amount;
    } else if (l.kind === 'sell') {
      sold += l.amount;
      runningNet -= l.amount;
    } else latest = l;
    // The chart follows recorded values; between them, it follows what you put in.
    series.push({ date: l.date, value: l.kind === 'value' ? l.amount : latest ? latest.amount : runningNet });
  }
  const invested = round2(bought - sold);
  const hasValue = !!latest;
  const value = latest ? latest.amount : Math.max(0, invested);
  // A buy or sell made after the last recorded value shifts the holding by that amount.
  let adjusted = value;
  if (latest) {
    // Only lines recorded after the latest value; `mine` is already in date-then-entry order.
    for (const l of mine.slice(mine.indexOf(latest) + 1)) {
      if (l.kind === 'buy') adjusted += l.amount;
      else if (l.kind === 'sell') adjusted -= l.amount;
    }
  }
  const finalValue = round2(Math.max(0, adjusted));
  const gain = round2(finalValue + sold - bought);
  return {
    investment: inv,
    invested,
    value: finalValue,
    valueDate: latest?.date,
    gain,
    returnPct: bought > 0 ? gain / bought : undefined,
    hasValue,
    logs: mine,
    series,
  };
}

export function allInvestmentStatuses(data: AppData): InvestmentStatus[] {
  return live(data.investments)
    .filter((i) => !i.archived)
    .map((i) => investmentStatus(i, data.investmentLogs));
}

/* ------------------------- Committees ------------------------------ */

export interface CommitteeStatus {
  committee: Committee;
  payout: number;
  /** Month numbers 1..members that have an installment recorded. */
  paidMonths: number;
  paidTotal: number;
  received: number;
  receivedPot: boolean;
  /** Installments still to pay. */
  remainingMonths: number;
  remainingTotal: number;
  /** YYYY-MM of the month you get the pot. */
  payoutMonth: string;
  lastMonth: string;
  /** Next committee month without a recorded installment, with its due date. */
  nextDue?: { month: string; date: ISODate; daysAway: number };
  finished: boolean;
  payments: CommitteePayment[];
}

export function committeeMonths(c: Committee): string[] {
  return Array.from({ length: Math.max(1, c.members) }, (_, i) => addMonths(c.startMonth, i));
}

export function committeeStatus(c: Committee, payments: CommitteePayment[], todayStr: ISODate = today()): CommitteeStatus {
  const mine = live(payments).filter((p) => p.committeeId === c.id);
  const months = committeeMonths(c);
  const paidSet = new Set(mine.filter((p) => p.kind === 'paid').map((p) => p.month));
  const paidTotal = round2(mine.filter((p) => p.kind === 'paid').reduce((a, p) => a + p.amount, 0));
  const received = round2(mine.filter((p) => p.kind === 'received').reduce((a, p) => a + p.amount, 0));
  const pending = months.filter((m) => !paidSet.has(m));
  const nextMonth = pending[0];
  const dueDay = Math.min(28, Math.max(1, c.dueDay || 1));
  const nextDate = nextMonth ? (`${nextMonth}-${String(dueDay).padStart(2, '0')}` as ISODate) : undefined;
  const payoutMonth = months[Math.min(months.length, Math.max(1, c.myTurn)) - 1];
  const finished = pending.length === 0 && received > 0;
  return {
    committee: c,
    payout: c.payout ?? c.installment * c.members,
    paidMonths: months.length - pending.length,
    paidTotal,
    received,
    receivedPot: received > 0,
    remainingMonths: pending.length,
    remainingTotal: round2(pending.length * c.installment),
    payoutMonth,
    lastMonth: months[months.length - 1],
    nextDue: nextMonth && nextDate ? { month: nextMonth, date: nextDate, daysAway: diffDays(nextDate, todayStr) } : undefined,
    finished: finished || !!c.closed,
    payments: mine.sort(byDate),
  };
}

export function allCommitteeStatuses(data: AppData, todayStr: ISODate = today()): CommitteeStatus[] {
  return live(data.committees)
    .map((c) => committeeStatus(c, data.committeePayments, todayStr))
    .sort((a, b) => Number(a.finished) - Number(b.finished) || a.committee.name.localeCompare(b.committee.name));
}

/* --------------------------- Due soon ------------------------------ */

export interface DueItem {
  id: string;
  kind: 'card' | 'loan' | 'committee';
  icon: string;
  title: string;
  detail: string;
  /** Negative = overdue. */
  daysAway: number;
  href: string;
}

/** Card payments, loan due dates and committee instalments coming up within `days` (overdue ones included). */
export function dueSoon(data: AppData, balances: Map<ID, number>, days = 7, todayStr: ISODate = today()): DueItem[] {
  const out: DueItem[] = [];
  for (const c of cardStatuses(data, balances, todayStr)) {
    if (c.owed > 0 && c.daysToDue != null && c.daysToDue <= days) {
      out.push({
        id: `card:${c.account.id}`,
        kind: 'card',
        icon: 'credit-card-outline',
        title: `${c.account.name} payment`,
        detail: `You owe ${formatMoney(c.owed, c.account.currency)}`,
        daysAway: c.daysToDue,
        href: '/cards',
      });
    }
  }
  for (const s of allLoanStatuses(data, todayStr)) {
    if (s.settled || s.daysToDue == null || s.daysToDue > days) continue;
    const lent = s.loan.direction === 'lent';
    out.push({
      id: `loan:${s.loan.id}`,
      kind: 'loan',
      icon: lent ? 'arrow-top-right' : 'arrow-bottom-left',
      title: lent ? `${s.loan.who} owes you` : `Pay back ${s.loan.who}`,
      detail: formatMoney(s.outstanding, s.loan.currency),
      daysAway: s.daysToDue,
      href: '/loans',
    });
  }
  for (const s of allCommitteeStatuses(data, todayStr)) {
    if (s.finished || !s.nextDue || s.nextDue.daysAway > days) continue;
    out.push({
      id: `committee:${s.committee.id}`,
      kind: 'committee',
      icon: 'account-group-outline',
      title: `${s.committee.name} instalment`,
      detail: formatMoney(s.committee.installment, s.committee.currency),
      daysAway: s.nextDue.daysAway,
      href: '/committees',
    });
  }
  return out.sort((a, b) => a.daysAway - b.daysAway);
}

export function dueWords(daysAway: number): string {
  if (daysAway < 0) return `${-daysAway} day${daysAway === -1 ? '' : 's'} overdue`;
  if (daysAway === 0) return 'Today';
  if (daysAway === 1) return 'Tomorrow';
  return `In ${daysAway} days`;
}

/* --------------------------- Net worth ----------------------------- */

export interface NetWorth {
  assets: { accounts: number; investments: number; lent: number; committees: number };
  liabilities: { cards: number; borrowed: number; committees: number; negativeAccounts: number };
  totalAssets: number;
  totalLiabilities: number;
  net: number;
  /** Currencies with no exchange rate yet; those items are left out. */
  missing: CurrencyCode[];
}

export function netWorth(data: AppData, balances: Map<ID, number>, rates: RatesSnapshot | null, todayStr: ISODate = today()): NetWorth {
  const base = data.settings.baseCurrency;
  const missing = new Set<CurrencyCode>();
  const toBase = (amount: number, cur: CurrencyCode) => {
    const v = convert(amount, cur, base, rates);
    if (v == null) {
      if (amount) missing.add(cur);
      return 0;
    }
    return v;
  };
  const a = { accounts: 0, investments: 0, lent: 0, committees: 0 };
  const l = { cards: 0, borrowed: 0, committees: 0, negativeAccounts: 0 };

  for (const acct of live(data.accounts)) {
    if (acct.archived) continue;
    const b = balances.get(acct.id) ?? 0;
    if (b >= 0) a.accounts += toBase(b, acct.currency);
    else if (acct.type === 'card') l.cards += toBase(-b, acct.currency);
    else l.negativeAccounts += toBase(-b, acct.currency);
  }
  for (const s of allInvestmentStatuses(data)) a.investments += toBase(s.value, s.investment.currency);
  for (const s of allLoanStatuses(data, todayStr)) {
    if (s.loan.direction === 'lent') a.lent += toBase(s.outstanding, s.loan.currency);
    else l.borrowed += toBase(s.outstanding, s.loan.currency);
  }
  for (const s of allCommitteeStatuses(data, todayStr)) {
    // What you have paid in but not yet received back is yours; taking the pot early means you owe the rest.
    const net = s.paidTotal - s.received;
    if (net > 0) a.committees += toBase(net, s.committee.currency);
    else if (net < 0 && !s.finished) l.committees += toBase(Math.min(-net, s.remainingTotal), s.committee.currency);
  }
  const sum = (o: Record<string, number>) => Object.values(o).reduce((x, y) => x + y, 0);
  const totalAssets = sum(a);
  const totalLiabilities = sum(l);
  return { assets: a, liabilities: l, totalAssets, totalLiabilities, net: totalAssets - totalLiabilities, missing: [...missing] };
}

/* ----------------- Money that moves between accounts ---------------- */

export interface AccountMove {
  accountId: ID;
  amount: number;
  currency: CurrencyCode;
}

/**
 * Cash movements from loans, investments and committees, as signed amounts
 * (positive = into the account). None of these are income or spending; they
 * only change where your money is.
 */
export function trackingMoves(data: AppData): AccountMove[] {
  const out: AccountMove[] = [];
  const push = (accountId: ID | undefined, amount: number, currency: CurrencyCode) => {
    if (accountId && amount) out.push({ accountId, amount, currency });
  };
  const loans = new Map(live(data.loans).map((l) => [l.id, l]));
  for (const l of loans.values()) push(l.accountId, l.direction === 'lent' ? -l.principal : l.principal, l.currency);
  for (const p of live(data.loanPayments)) {
    const l = loans.get(p.loanId);
    if (l) push(p.accountId, l.direction === 'lent' ? p.amount : -p.amount, l.currency);
  }
  const invs = new Map(live(data.investments).map((i) => [i.id, i]));
  for (const g of live(data.investmentLogs)) {
    const i = invs.get(g.investmentId);
    if (!i || g.kind === 'value') continue;
    push(g.accountId, g.kind === 'buy' ? -g.amount : g.amount, i.currency);
  }
  const cms = new Map(live(data.committees).map((c) => [c.id, c]));
  for (const p of live(data.committeePayments)) {
    const c = cms.get(p.committeeId);
    if (c) push(p.accountId ?? c.accountId, p.kind === 'paid' ? -p.amount : p.amount, c.currency);
  }
  return out;
}
