/**
 * Derived views over AppData: account balances, personal spending (including
 * my share of split bills), monthly totals and category breakdowns.
 *
 * Key rule for splits: my *spending* is my share of the bill; the cash that
 * left my account is what I actually paid. The difference is a receivable,
 * not spending. Settlements move cash but are neither income nor spending.
 */
import { addMonths, monthKey, nextOccurrence, parseISODate } from './dates';
import { convert } from './money';
import { computeSplitExpense } from './split';
import { trackingMoves } from './tracking';
import {
  ME,
  type Account,
  type AppData,
  type Category,
  type CurrencyCode,
  type ID,
  type ISODate,
  type RatesSnapshot,
  type Recurring,
  type Transaction,
  type Unit,
} from './types';

export interface LedgerEntry {
  /** Transaction id, or `split:<id>` for my share of a split bill. */
  id: string;
  source: 'transaction' | 'split';
  sourceId: ID;
  kind: 'expense' | 'income' | 'transfer';
  /** Spending/income amount (my share for splits). */
  amount: number;
  currency: CurrencyCode;
  date: ISODate;
  categoryId?: ID;
  accountId?: ID;
  toAccountId?: ID;
  note?: string;
  title: string;
  quantity?: number;
  unit?: Unit;
  /** For splits: what I paid and the whole bill. */
  paidByMe?: number;
  billTotal?: number;
}

export function live<T extends { deleted?: boolean }>(xs: T[]): T[] {
  return xs.filter((x) => !x.deleted);
}

export function categoryMap(data: AppData): Map<ID, Category> {
  return new Map(data.categories.map((c) => [c.id, c]));
}

/** Top-level parent of a (sub)category id. */
export function rootCategory(cats: Map<ID, Category>, id?: ID): Category | undefined {
  if (!id) return undefined;
  let c = cats.get(id);
  let guard = 0;
  while (c?.parentId && guard++ < 5) c = cats.get(c.parentId) ?? c;
  return c;
}

export function categoryLabel(cats: Map<ID, Category>, id?: ID): string {
  if (!id) return 'Uncategorised';
  const c = cats.get(id);
  if (!c) return 'Uncategorised';
  if (c.parentId) {
    const p = cats.get(c.parentId);
    return p ? `${p.name} › ${c.name}` : c.name;
  }
  return c.name;
}

/** All personal ledger entries: real transactions + my share of each split bill. */
export function ledgerEntries(data: AppData): LedgerEntry[] {
  const cats = categoryMap(data);
  const out: LedgerEntry[] = [];
  for (const t of live(data.transactions)) {
    out.push({
      id: t.id,
      source: 'transaction',
      sourceId: t.id,
      kind: t.kind,
      amount: t.amount,
      currency: t.currency,
      date: t.date,
      categoryId: t.categoryId,
      accountId: t.accountId,
      toAccountId: t.toAccountId,
      note: t.note,
      title: t.note?.trim() || (t.kind === 'transfer' ? 'Transfer' : categoryLabel(cats, t.categoryId)),
      quantity: t.quantity,
      unit: t.unit,
    });
  }
  for (const s of live(data.splits)) {
    const r = computeSplitExpense(s);
    const myShare = r.shares[ME] ?? 0;
    const paidByMe = s.payers.filter((p) => p.personId === ME).reduce((a, p) => a + p.amount, 0);
    if (myShare === 0 && paidByMe === 0) continue;
    out.push({
      id: `split:${s.id}`,
      source: 'split',
      sourceId: s.id,
      kind: 'expense',
      amount: myShare,
      currency: s.currency,
      date: s.date,
      categoryId: s.categoryId,
      accountId: paidByMe > 0 ? s.accountId : undefined,
      title: s.title || 'Split bill',
      note: s.note,
      paidByMe,
      billTotal: r.total,
    });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}

/** Current balance of each account, in the account's own currency. */
export function accountBalances(data: AppData, rates: RatesSnapshot | null): Map<ID, number> {
  const accts = new Map<ID, Account>(data.accounts.map((a) => [a.id, a]));
  const bal = new Map<ID, number>();
  for (const a of live(data.accounts)) bal.set(a.id, a.openingBalance);

  const move = (accountId: ID | undefined, amount: number, currency: CurrencyCode) => {
    if (!accountId) return;
    const a = accts.get(accountId);
    if (!a || a.deleted) return;
    const v = convert(amount, currency, a.currency, rates);
    // Without a rate we fall back to the raw amount rather than dropping it.
    bal.set(a.id, (bal.get(a.id) ?? 0) + (v ?? amount));
  };

  for (const t of live(data.transactions)) {
    if (t.kind === 'income') move(t.accountId, t.amount, t.currency);
    else if (t.kind === 'expense') move(t.accountId, -t.amount, t.currency);
    else {
      move(t.accountId, -t.amount, t.currency);
      const dest = accts.get(t.toAccountId ?? '');
      if (dest) move(dest.id, t.toAmount ?? t.amount, t.toAmount != null ? dest.currency : t.currency);
    }
  }
  for (const s of live(data.splits)) {
    const paid = s.payers.filter((p) => p.personId === ME).reduce((a, p) => a + p.amount, 0);
    if (paid) move(s.accountId, -paid, s.currency);
  }
  for (const st of live(data.settlements)) {
    if (st.fromId === ME) move(st.accountId, -st.amount, st.currency);
    else if (st.toId === ME) move(st.accountId, st.amount, st.currency);
  }
  for (const m of trackingMoves(data)) move(m.accountId, m.amount, m.currency);
  return bal;
}

export function totalInBase(balances: Map<ID, number>, data: AppData, rates: RatesSnapshot | null): { total: number; missing: CurrencyCode[] } {
  const base = data.settings.baseCurrency;
  let total = 0;
  const missing = new Set<CurrencyCode>();
  for (const a of live(data.accounts)) {
    if (a.archived) continue;
    const v = convert(balances.get(a.id) ?? 0, a.currency, base, rates);
    if (v == null) missing.add(a.currency);
    else total += v;
  }
  return { total, missing: [...missing] };
}

export interface MonthSummary {
  month: string;
  income: number;
  expense: number;
  net: number;
  /** Top-level category id → spend in base currency. */
  byCategory: Map<ID, number>;
  /** 50/30/20 buckets. */
  byGroup: { need: number; want: number; savings: number };
  missingRates: CurrencyCode[];
}

export function summarizeMonth(data: AppData, entries: LedgerEntry[], month: string, rates: RatesSnapshot | null): MonthSummary {
  const cats = categoryMap(data);
  const base = data.settings.baseCurrency;
  const s: MonthSummary = {
    month,
    income: 0,
    expense: 0,
    net: 0,
    byCategory: new Map(),
    byGroup: { need: 0, want: 0, savings: 0 },
    missingRates: [],
  };
  const missing = new Set<CurrencyCode>();
  for (const e of entries) {
    if (monthKey(e.date) !== month || e.kind === 'transfer') continue;
    const v = convert(e.amount, e.currency, base, rates);
    if (v == null) {
      missing.add(e.currency);
      continue;
    }
    if (e.kind === 'income') s.income += v;
    else {
      s.expense += v;
      const root = rootCategory(cats, e.categoryId);
      const key = root?.id ?? 'uncategorised';
      s.byCategory.set(key, (s.byCategory.get(key) ?? 0) + v);
      s.byGroup[root?.group ?? 'want'] += v;
    }
  }
  s.net = s.income - s.expense;
  s.missingRates = [...missing];
  return s;
}

export function monthlyTrend(data: AppData, entries: LedgerEntry[], endMonth: string, count: number, rates: RatesSnapshot | null): MonthSummary[] {
  const out: MonthSummary[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(summarizeMonth(data, entries, addMonths(endMonth, -i), rates));
  return out;
}

/** Spending by day of a month (base currency), for the daily-pace sparkline. */
export function dailySpend(data: AppData, entries: LedgerEntry[], month: string, rates: RatesSnapshot | null): number[] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const out = new Array(days).fill(0);
  for (const e of entries) {
    if (e.kind !== 'expense' || monthKey(e.date) !== month) continue;
    const v = convert(e.amount, e.currency, data.settings.baseCurrency, rates);
    if (v == null) continue;
    out[parseISODate(e.date).getDate() - 1] += v;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Recurring                                                           */
/* ------------------------------------------------------------------ */

/**
 * Create transactions for every due occurrence of each recurring rule up to
 * `upTo`. Ids are deterministic (`rec:<ruleId>:<date>`), so two phones that
 * both materialise the same rent payment produce one record after sync.
 */
export function materializeRecurring(
  rules: Recurring[],
  existingIds: Set<string>,
  upTo: ISODate,
  now: number,
): { transactions: Transaction[]; updatedRules: Recurring[] } {
  const transactions: Transaction[] = [];
  const updatedRules: Recurring[] = [];
  for (const r of rules) {
    if (r.deleted || r.paused) continue;
    let next = r.nextDate;
    const anchor = parseISODate(r.startDate).getDate();
    let changed = false;
    let guard = 0;
    while (next <= upTo && (!r.endDate || next <= r.endDate) && guard++ < 400) {
      const id = `rec:${r.id}:${next}`;
      if (!existingIds.has(id)) {
        transactions.push({
          id,
          kind: r.kind,
          amount: r.amount,
          currency: r.currency,
          date: next,
          accountId: r.accountId,
          categoryId: r.categoryId,
          note: r.name,
          recurringId: r.id,
          createdAt: now,
          updatedAt: now,
        });
      }
      next = nextOccurrence(next, r.frequency, anchor);
      changed = true;
    }
    if (changed) updatedRules.push({ ...r, nextDate: next, updatedAt: now });
  }
  return { transactions, updatedRules };
}

/** Approximate monthly cost of a recurring rule. */
export function monthlyEquivalent(r: Recurring): number {
  switch (r.frequency) {
    case 'daily':
      return r.amount * 30.44;
    case 'weekly':
      return (r.amount * 52) / 12;
    case 'monthly':
      return r.amount;
    case 'yearly':
      return r.amount / 12;
  }
}
