import { unitLabel } from './defaults';
import { categoryLabel, categoryMap, type LedgerEntry } from './ledger';
import type { AppData } from './types';

function cell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Spreadsheet-friendly export of personal entries (including my share of split bills). */
export function entriesToCsv(data: AppData, entries: LedgerEntry[]): string {
  const cats = categoryMap(data);
  const accts = new Map(data.accounts.map((a) => [a.id, a.name]));
  const header = ['Date', 'Type', 'Title', 'Category', 'Amount', 'Currency', 'Account', 'To account', 'Quantity', 'Unit', 'Paid by me', 'Bill total', 'Note'];
  const rows = entries.map((e) => [
    e.date,
    e.source === 'split' ? 'split share' : e.kind,
    e.title,
    e.kind === 'transfer' ? '' : categoryLabel(cats, e.categoryId),
    e.amount,
    e.currency,
    e.accountId ? accts.get(e.accountId) ?? '' : '',
    e.toAccountId ? accts.get(e.toAccountId) ?? '' : '',
    e.quantity ?? '',
    unitLabel(e.unit),
    e.paidByMe ?? '',
    e.billTotal ?? '',
    e.note ?? '',
  ]);
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
