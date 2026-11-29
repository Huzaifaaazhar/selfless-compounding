import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createBackup, fromBase64, openBackup, parseBackup, toBase64, WrongPassphraseError, PassphraseRequiredError } from '../backup';
import { entriesToCsv } from '../csv';
import { nextOccurrence } from '../dates';
import { buildDefaultCategories, createInitialData } from '../defaults';
import { personalTips, GENERAL_TIPS } from '../insights';
import { accountBalances, ledgerEntries, materializeRecurring, summarizeMonth } from '../ledger';
import { mergeData, wouldChange } from '../merge';
import { convert } from '../money';
import { ME, type AppData, type RatesSnapshot, type Recurring } from '../types';

const random = (n: number) => new Uint8Array(randomBytes(n));
const fresh = (): AppData => createInitialData('PKR', 'ds1', 1000);

describe('default categories', () => {
  const cats = buildDefaultCategories(0);
  it('includes the requested categories and sub-categories', () => {
    const names = (parent: string) => cats.filter((c) => c.parentId === `cat:${parent}`).map((c) => c.name);
    expect(names('fitness')).toEqual(expect.arrayContaining(['Gym fees', 'Gym accessories']));
    expect(names('travel')).toEqual(expect.arrayContaining(['Bykea', 'inDrive', 'Train', 'Car', 'Bus', 'Airplane']));
    expect(names('food')).toEqual(
      expect.arrayContaining(['Bananas', 'Milk', 'Milk shake', 'Protein shake', 'Dates', 'Peanut butter', 'Chicken', 'Beef', 'Eggs', 'Oats', 'Roti', 'Chapati', 'Lunch', 'Dinner']),
    );
    expect(names('internet')).toContain('Internet fees');
    expect(names('apps')).toEqual(expect.arrayContaining(['Netflix', 'Amazon Prime', 'Spotify', 'F1 TV']));
  });
  it('has unique, deterministic ids', () => {
    const ids = cats.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('cat:food:milk');
  });
  it('gives food items sensible units', () => {
    expect(cats.find((c) => c.id === 'cat:food:chicken')?.defaultUnit).toBe('kg');
    expect(cats.find((c) => c.id === 'cat:food:eggs')?.defaultUnit).toBe('dozen');
  });
});

describe('merge', () => {
  it('keeps the newer version of each record and unions the rest', () => {
    const a = fresh();
    const b = fresh();
    a.transactions.push({ id: 't1', kind: 'expense', amount: 100, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 5 });
    b.transactions.push({ id: 't1', kind: 'expense', amount: 150, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 9 });
    b.transactions.push({ id: 't2', kind: 'income', amount: 9000, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 2 });
    const m = mergeData(a, b);
    expect(m.transactions.find((t) => t.id === 't1')!.amount).toBe(150);
    expect(m.transactions).toHaveLength(2);
    // Defaults have deterministic ids → no duplicates
    expect(m.categories.length).toBe(a.categories.length);
  });
  it('deletions win over older edits', () => {
    const a = fresh();
    const b = fresh();
    a.transactions.push({ id: 't1', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 3 });
    b.transactions.push({ id: 't1', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 4, deleted: true });
    expect(mergeData(a, b).transactions[0].deleted).toBe(true);
    expect(mergeData(b, a).transactions[0].deleted).toBe(true);
  });
  it('is idempotent and detects changes', () => {
    const a = fresh();
    const b = fresh();
    b.transactions.push({ id: 'x', kind: 'expense', amount: 1, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 1 });
    expect(wouldChange(a, b)).toBe(true);
    const m = mergeData(a, b);
    expect(wouldChange(m, b)).toBe(false);
    expect(mergeData(m, b)).toEqual(m);
  });
});

describe('backup encryption', () => {
  const fastKdf = { name: 'scrypt' as const, N: 1024, r: 8, p: 1, salt: toBase64(random(16)) };
  it('base64 round-trips', () => {
    for (const n of [0, 1, 2, 3, 4, 31, 100]) {
      const b = random(n);
      expect(Array.from(fromBase64(toBase64(b)))).toEqual(Array.from(b));
    }
    expect(toBase64(new TextEncoder().encode('hello'))).toBe(Buffer.from('hello').toString('base64'));
  });
  it('encrypts and decrypts with the right passphrase only', async () => {
    const data = fresh();
    data.transactions.push({ id: 't', kind: 'expense', amount: 42, currency: 'PKR', date: '2026-11-01', createdAt: 1, updatedAt: 1, note: 'secret lunch' });
    const file = await createBackup(data, { passphrase: 'correct horse', random, kdf: fastKdf });
    const json = JSON.stringify(file);
    expect(json).not.toContain('secret lunch');
    expect(json).not.toContain('"currency"');
    const parsed = parseBackup(json);
    expect(await openBackup(parsed, 'correct horse')).toEqual(data);
    await expect(openBackup(parsed, 'wrong')).rejects.toBeInstanceOf(WrongPassphraseError);
    await expect(openBackup(parsed)).rejects.toBeInstanceOf(PassphraseRequiredError);
  });
  it('plain backups round-trip', async () => {
    const data = fresh();
    const file = await createBackup(data, { random });
    expect(await openBackup(parseBackup(JSON.stringify(file)))).toEqual(data);
  });
});

describe('ledger', () => {
  it('counts my split share as spending but full payment against my account', () => {
    const d = fresh();
    d.splits.push({
      id: 's1',
      createdAt: 1,
      updatedAt: 1,
      title: 'Dinner',
      date: '2026-11-10',
      currency: 'PKR',
      mode: 'equal',
      participantIds: [ME, 'ali', 'sara'],
      baseAmount: 3000,
      payers: [{ personId: ME, amount: 3000 }],
      categoryId: 'cat:food:dinner',
      accountId: 'acct:cash',
    });
    d.settlements.push({ id: 'st', createdAt: 1, updatedAt: 1, fromId: 'ali', toId: ME, amount: 1000, currency: 'PKR', date: '2026-11-11', accountId: 'acct:cash' });
    const entries = ledgerEntries(d);
    const sum = summarizeMonth(d, entries, '2026-11', null);
    expect(sum.expense).toBe(1000);
    expect(sum.byCategory.get('cat:food')).toBe(1000);
    expect(sum.income).toBe(0); // settlement is not income
    expect(accountBalances(d, null).get('acct:cash')).toBe(-3000 + 1000);
  });

  it('handles transfers between accounts', () => {
    const d = fresh();
    d.accounts.push({ id: 'acct:bank', name: 'Bank', type: 'bank', currency: 'PKR', openingBalance: 5000, color: '#000', createdAt: 1, updatedAt: 1 });
    d.transactions.push({ id: 'tr', kind: 'transfer', amount: 2000, currency: 'PKR', date: '2026-11-01', accountId: 'acct:bank', toAccountId: 'acct:cash', createdAt: 1, updatedAt: 1 });
    const b = accountBalances(d, null);
    expect(b.get('acct:bank')).toBe(3000);
    expect(b.get('acct:cash')).toBe(2000);
    expect(summarizeMonth(d, ledgerEntries(d), '2026-11', null).expense).toBe(0);
  });

  it('converts foreign-currency spending to base', () => {
    const rates: RatesSnapshot = { date: '2026-11-01', fetchedAt: 0, perUsd: { usd: 1, pkr: 280, eur: 0.9 } };
    expect(convert(10, 'USD', 'PKR', rates)).toBe(2800);
    expect(convert(10, 'USD', 'XYZ', rates)).toBeNull();
    const d = fresh();
    d.transactions.push({ id: 't', kind: 'expense', amount: 9, currency: 'EUR', date: '2026-11-02', categoryId: 'cat:travel:train', createdAt: 1, updatedAt: 1 });
    const s = summarizeMonth(d, ledgerEntries(d), '2026-11', rates);
    expect(Math.round(s.expense)).toBe(2800);
    expect(summarizeMonth(d, ledgerEntries(d), '2026-11', null).missingRates).toEqual(['EUR']);
  });
});

describe('recurring', () => {
  const rule: Recurring = {
    id: 'r1',
    kind: 'expense',
    name: 'Netflix',
    amount: 1100,
    currency: 'PKR',
    frequency: 'monthly',
    startDate: '2026-08-31',
    nextDate: '2026-08-31',
    categoryId: 'cat:apps:netflix',
    createdAt: 1,
    updatedAt: 1,
  };
  it('creates each due occurrence with deterministic ids and month-end clamping', () => {
    const { transactions, updatedRules } = materializeRecurring([rule], new Set(), '2026-11-29', 5);
    expect(transactions.map((t) => t.date)).toEqual(['2026-08-31', '2026-09-30', '2026-10-31']);
    expect(transactions[0].id).toBe('rec:r1:2026-08-31');
    expect(updatedRules[0].nextDate).toBe('2026-11-30');
  });
  it('does not duplicate existing occurrences', () => {
    const { transactions } = materializeRecurring([rule], new Set(['rec:r1:2026-08-31']), '2026-09-01', 5);
    expect(transactions).toHaveLength(0);
  });
  it('nextOccurrence handles weekly/yearly', () => {
    expect(nextOccurrence('2026-11-29', 'weekly')).toBe('2026-12-06');
    expect(nextOccurrence('2028-02-29', 'yearly')).toBe('2029-02-28');
  });
});

describe('insights', () => {
  it('produces budget and savings tips', () => {
    const d = fresh();
    d.budgets.push({ id: 'b', categoryId: 'cat:food', amount: 10000, createdAt: 1, updatedAt: 1 });
    d.transactions.push(
      { id: 'i', kind: 'income', amount: 100000, currency: 'PKR', date: '2026-11-01', categoryId: 'cat:salary', createdAt: 1, updatedAt: 1 },
      { id: 'e', kind: 'expense', amount: 9500, currency: 'PKR', date: '2026-11-05', categoryId: 'cat:food:chicken', quantity: 10, unit: 'kg', createdAt: 1, updatedAt: 1 },
    );
    const entries = ledgerEntries(d);
    const tips = personalTips({
      data: d,
      entries,
      month: '2026-11',
      thisMonth: summarizeMonth(d, entries, '2026-11', null),
      lastMonth: summarizeMonth(d, entries, '2026-10', null),
      rates: null,
      now: '2026-11-20',
    });
    const ids = tips.map((t) => t.id);
    expect(ids).toContain('budget-warn-b');
    expect(ids).toContain('savings-good');
    expect(tips.find((t) => t.id === 'unit-price')?.body).toMatch(/950/);
  });
  it('has a general tips library', () => {
    expect(GENERAL_TIPS.length).toBeGreaterThan(10);
  });
});

describe('csv', () => {
  it('escapes fields', () => {
    const d = fresh();
    d.transactions.push({ id: 't', kind: 'expense', amount: 5, currency: 'PKR', date: '2026-11-01', note: 'Tea, "chai"', createdAt: 1, updatedAt: 1 });
    const csv = entriesToCsv(d, ledgerEntries(d));
    expect(csv.split('\r\n')[1]).toContain('"Tea, ""chai"""');
  });
});

describe('utf8', () => {
  it('matches TextEncoder/TextDecoder', async () => {
    const { utf8ToBytes, bytesToUtf8 } = await import('../backup');
    for (const s of ['hello', 'Rs ₨ 1,250', 'Café — naïve', '🍔🍕 split', 'اردو متن', '']) {
      expect(Array.from(utf8ToBytes(s))).toEqual(Array.from(new TextEncoder().encode(s)));
      expect(bytesToUtf8(utf8ToBytes(s))).toBe(s);
    }
  });
});
