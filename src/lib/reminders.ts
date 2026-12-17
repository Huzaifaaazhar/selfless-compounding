/**
 * Works out which reminders should exist, as plain data. A separate service
 * hands them to the phone's notification system. Nothing here touches the
 * network or the clock except through the `now` argument, so it is easy to test.
 */
import { addDays, nextOccurrence, parseISODate, toISODate } from './dates';
import { formatMoney } from './money';
import { allCommitteeStatuses, allLoanStatuses, cardStatuses, nextDayOfMonth } from './tracking';
import { accountBalances } from './ledger';
import type { ReminderPrefs } from './devicePrefs';
import type { AppData, ISODate, RatesSnapshot } from './types';

export type ReminderKind = 'charge' | 'card' | 'loan' | 'committee' | 'daily' | 'weekly';

export interface PlannedReminder {
  /** Stable, so rescheduling the same plan gives the same ids. */
  id: string;
  kind: ReminderKind;
  title: string;
  body: string;
  /** Fire once at this time (ms). Absent for repeating reminders. */
  at?: number;
  /** Repeating reminders fire at this local time. `weekday` is 1 (Sunday) to 7 (Saturday). */
  repeat?: { hour: number; minute: number; weekday?: number };
}

/** iOS keeps at most 64 pending notifications; stay well under it on both systems. */
export const MAX_REMINDERS = 60;
/** How far ahead dated reminders are planned. The plan is rebuilt whenever the app opens. */
export const HORIZON_DAYS = 45;

function atHour(date: ISODate, daysBefore: number, hour: number): number {
  const d = parseISODate(addDays(date, -daysBefore));
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

function when(daysBefore: number, what: string): string {
  if (daysBefore <= 0) return `${what} today`;
  if (daysBefore === 1) return `${what} tomorrow`;
  return `${what} in ${daysBefore} days`;
}

export interface BuildOptions {
  prefs: ReminderPrefs;
  /** Keep amounts out of notification text (they show on a locked screen). */
  hideAmounts?: boolean;
  rates?: RatesSnapshot | null;
  now?: number;
}

export function buildReminders(data: AppData, opts: BuildOptions): PlannedReminder[] {
  const { prefs } = opts;
  if (!prefs.enabled) return [];
  const now = opts.now ?? Date.now();
  const todayStr = toISODate(new Date(now));
  const horizon = addDays(todayStr, HORIZON_DAYS);
  const hide = !!opts.hideAmounts;
  const money = (n: number, cur: string) => (hide ? '' : ` (${formatMoney(n, cur)})`);
  const out: PlannedReminder[] = [];
  const add = (r: PlannedReminder) => {
    if (r.at != null && r.at <= now) return;
    out.push(r);
  };
  const daysBefore = Math.max(0, Math.min(14, Math.round(prefs.daysBefore)));
  const hour = Math.max(0, Math.min(23, Math.round(prefs.hour)));

  if (prefs.charges) {
    for (const r of data.recurring) {
      if (r.deleted || r.paused || r.kind !== 'expense') continue;
      let date = r.nextDate;
      const anchor = parseISODate(r.startDate).getDate();
      // The first date may already be behind us; the app records it and moves nextDate on.
      for (let guard = 0; date <= horizon && guard < 60; guard++) {
        if (r.endDate && date > r.endDate) break;
        add({
          id: `charge:${r.id}:${date}`,
          kind: 'charge',
          title: when(daysBefore, `${r.name} is charged`),
          body: `${r.subscription ? 'Subscription' : 'Bill'}${money(r.amount, r.currency)}`,
          at: atHour(date, daysBefore, hour),
        });
        date = nextOccurrence(date, r.frequency, anchor);
      }
    }
  }

  if (prefs.cards) {
    const balances = accountBalances(data, opts.rates ?? null);
    for (const c of cardStatuses(data, balances, todayStr)) {
      if (!c.nextDueDate || c.owed <= 0) continue;
      let date = c.nextDueDate;
      for (let guard = 0; date <= horizon && guard < 3; guard++) {
        add({
          id: `card:${c.account.id}:${date}`,
          kind: 'card',
          title: when(daysBefore, `${c.account.name} payment is due`),
          body: hide ? 'Pay your card to avoid charges.' : `You owe ${formatMoney(c.owed, c.account.currency)} right now.`,
          at: atHour(date, daysBefore, hour),
        });
        date = nextDayOfMonth(c.account.dueDay ?? 1, addDays(date, 1));
      }
    }
  }

  if (prefs.loans) {
    for (const s of allLoanStatuses(data, todayStr)) {
      if (s.settled || !s.loan.dueDate || s.loan.dueDate > horizon) continue;
      const lent = s.loan.direction === 'lent';
      add({
        id: `loan:${s.loan.id}:${s.loan.dueDate}`,
        kind: 'loan',
        title: lent ? when(daysBefore, `${s.loan.who} should pay you back`) : when(daysBefore, `Pay back ${s.loan.who}`),
        body: `${hide ? '' : `${formatMoney(s.outstanding, s.loan.currency)} is still ${lent ? 'owed to you' : 'owed'}. `}${s.loan.name ?? 'Loan'} is due on ${s.loan.dueDate}.`.trim(),
        at: atHour(s.loan.dueDate, daysBefore, hour),
      });
    }
  }

  if (prefs.committees) {
    for (const s of allCommitteeStatuses(data, todayStr)) {
      if (s.finished) continue;
      const c = s.committee;
      const paid = new Set(s.payments.filter((p) => p.kind === 'paid').map((p) => p.month));
      let shown = 0;
      for (let i = 0; i < Math.max(1, c.members) && shown < 3; i++) {
        const [y, m] = c.startMonth.split('-').map(Number);
        const d = new Date(y, m - 1 + i, 1);
        const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (paid.has(month)) continue;
        const date = `${month}-${String(Math.min(28, Math.max(1, c.dueDay || 1))).padStart(2, '0')}` as ISODate;
        if (date > horizon) break;
        shown++;
        const isPayout = month === s.payoutMonth;
        add({
          id: `committee:${c.id}:${month}`,
          kind: 'committee',
          title: when(daysBefore, `${c.name} instalment is due`),
          body: `${hide ? 'Time to pay your share.' : `Pay ${formatMoney(c.installment, c.currency)}.`}${isPayout ? ' This is also your payout month.' : ''}`,
          at: atHour(date, daysBefore, hour),
        });
      }
    }
  }

  if (prefs.daily) {
    out.push({
      id: 'daily',
      kind: 'daily',
      title: 'Anything to log today?',
      body: 'A quick note now keeps your month accurate.',
      repeat: { hour: clamp(prefs.dailyHour, 0, 23), minute: clamp(prefs.dailyMinute, 0, 59) },
    });
  }
  if (prefs.weekly) {
    out.push({
      id: 'weekly',
      kind: 'weekly',
      title: 'Your week in money',
      body: 'See where it went and what is coming up.',
      repeat: { hour: 18, minute: 0, weekday: 1 },
    });
  }

  const repeating = out.filter((r) => r.repeat);
  const dated = out.filter((r) => r.at != null).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  return [...dated.slice(0, MAX_REMINDERS - repeating.length), ...repeating];
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.round(n) || 0));
}
