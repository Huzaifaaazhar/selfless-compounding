/**
 * Frequency of use: put what a person does most within the easiest reach.
 * Everything is computed from the user's own entries, on the phone.
 */
import { diffDays, today } from './dates';
import { live } from './ledger';
import { ME, type AppData, type ID, type ISODate } from './types';

/** Recent use counts more: ×4 within 2 weeks, ×2 within 2 months, ×1 before that. */
function weight(date: ISODate, todayStr: ISODate): number {
  const age = diffDays(todayStr, date);
  return age <= 14 ? 4 : age <= 60 ? 2 : 1;
}

function rank(counts: Map<ID, number>, n: number): ID[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([id]) => id);
}

/** The categories (usually sub-categories) used most, most-used first. */
export function frequentCategories(data: AppData, kind: 'expense' | 'income', n = 6, todayStr = today()): ID[] {
  const counts = new Map<ID, number>();
  const valid = new Set(live(data.categories).filter((c) => c.kind === kind).map((c) => c.id));
  for (const t of live(data.transactions)) {
    if (t.kind !== kind || !t.categoryId || !valid.has(t.categoryId)) continue;
    counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + weight(t.date, todayStr));
  }
  if (kind === 'expense') {
    for (const s of live(data.splits)) if (s.categoryId && valid.has(s.categoryId)) counts.set(s.categoryId, (counts.get(s.categoryId) ?? 0) + weight(s.date, todayStr));
  }
  return rank(counts, n);
}

/** Account ids ordered by how often they are used. */
export function accountsByUse(data: AppData, todayStr = today()): ID[] {
  const counts = new Map<ID, number>();
  const bump = (id: ID | undefined, date: ISODate) => id && counts.set(id, (counts.get(id) ?? 0) + weight(date, todayStr));
  for (const t of live(data.transactions)) {
    bump(t.accountId, t.date);
    bump(t.toAccountId, t.date);
  }
  for (const s of live(data.splits)) bump(s.accountId, s.date);
  for (const r of live(data.recurring)) bump(r.accountId, r.nextDate);
  return rank(counts, 999);
}

/** Friends (not the user) ordered by how often they share a bill with the user. */
export function peopleByUse(data: AppData, todayStr = today()): ID[] {
  const counts = new Map<ID, number>();
  for (const s of live(data.splits)) for (const id of s.participantIds) if (id !== ME) counts.set(id, (counts.get(id) ?? 0) + weight(s.date, todayStr));
  return rank(counts, 999);
}

export type QuickActionId = 'expense' | 'income' | 'split' | 'scan' | 'transfer';

/**
 * The quick-add menu, most-used first. "Expense" always leads: it is by far the
 * most common thing to do, so it sits closest to the thumb.
 */
export function quickActionOrder(data: AppData, todayStr = today()): QuickActionId[] {
  const recent = (date: ISODate) => diffDays(todayStr, date) <= 60;
  const tx = live(data.transactions).filter((t) => recent(t.date));
  const count = (kind: string) => tx.filter((t) => t.kind === kind).length;
  const scores: Record<QuickActionId, number> = {
    expense: Number.MAX_SAFE_INTEGER,
    income: count('income'),
    transfer: count('transfer'),
    split: live(data.splits).filter((s) => recent(s.date)).length,
    // Scanning is a way of adding an expense or a bill, so it ranks with them.
    scan: Math.round(count('expense') / 10),
  };
  // Ties keep a sensible default order.
  const base: QuickActionId[] = ['expense', 'income', 'split', 'scan', 'transfer'];
  return base.sort((a, b) => scores[b] - scores[a] || base.indexOf(a) - base.indexOf(b));
}
