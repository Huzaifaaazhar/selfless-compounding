import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CURRENCIES } from '../currencies';
import { createInitialData } from '../defaults';
import { convert } from '../money';
import { isOfflineError, retryDelayMs } from '../net';
import { applyCustomRates, currenciesInUse, newerSnapshot, rateToBase, snapshotAgeDays } from '../rates';
import type { RatesSnapshot } from '../types';

const snap = (date: string, extra: Partial<RatesSnapshot> = {}): RatesSnapshot => ({ date, fetchedAt: 0, perUsd: { usd: 1, pkr: 280, eur: 0.9 }, ...extra });

describe('the exchange rates that ship inside the app', () => {
  const bundled = JSON.parse(readFileSync(new URL('../../data/fallback-rates.json', import.meta.url), 'utf8')) as { date: string; perUsd: Record<string, number> };

  it('cover every currency the app lists, so a phone that was never online can still convert', () => {
    for (const c of CURRENCIES) expect(bundled.perUsd[c.code.toLowerCase()], c.code).toBeGreaterThan(0);
    expect(bundled.perUsd.usd).toBe(1);
    expect(bundled.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('give sensible conversions', () => {
    const s: RatesSnapshot = { ...bundled, fetchedAt: 0, source: 'bundled' };
    const pkr = convert(1, 'USD', 'PKR', s)!;
    expect(pkr).toBeGreaterThan(100);
    expect(pkr).toBeLessThan(1000);
    expect(convert(100, 'PKR', 'PKR', s)).toBe(100);
  });
});

describe('choosing and adjusting rates', () => {
  it('prefers the newer snapshot, and a download over the bundled copy on the same day', () => {
    expect(newerSnapshot(snap('2026-01-01'), snap('2026-03-01'))!.date).toBe('2026-03-01');
    expect(newerSnapshot(null, snap('2026-03-01'))!.date).toBe('2026-03-01');
    expect(newerSnapshot(snap('2026-03-01', { source: 'bundled' }), snap('2026-03-01', { source: 'online', fetchedAt: 99 }))!.source).toBe('online');
    expect(newerSnapshot(null, null)).toBeNull();
  });

  it('counts how old the rates are', () => {
    expect(snapshotAgeDays(snap('2026-12-01'), Date.parse('2026-12-31T12:00:00Z'))).toBe(30);
    expect(snapshotAgeDays(snap('2027-01-01'), Date.parse('2026-12-31T12:00:00Z'))).toBe(0);
  });

  it('applies your own rate: 1 USD = 285 PKR', () => {
    const adjusted = applyCustomRates(snap('2026-12-01'), 'PKR', { USD: 285 })!;
    expect(convert(1, 'USD', 'PKR', adjusted)).toBeCloseTo(285, 6);
    expect(convert(285, 'PKR', 'USD', adjusted)).toBeCloseTo(1, 6);
    // other currencies keep their relationship to the rupee
    expect(convert(1, 'EUR', 'PKR', adjusted)).toBeCloseTo(convert(1, 'EUR', 'PKR', snap('2026-12-01'))!, 6);
  });

  it('can set a rate for a currency the downloaded rates do not have', () => {
    const adjusted = applyCustomRates(snap('2026-12-01'), 'PKR', { XYZ: 2 })!;
    expect(convert(10, 'XYZ', 'PKR', adjusted)).toBeCloseTo(20, 6);
  });

  it('leaves the rates alone when there is nothing to apply', () => {
    const s = snap('2026-12-01');
    expect(applyCustomRates(s, 'PKR', undefined)).toBe(s);
    expect(applyCustomRates(s, 'PKR', {})).toBe(s);
    expect(applyCustomRates(s, 'PKR', { PKR: 5, USD: -1 })).toBe(s);
    expect(applyCustomRates(null, 'PKR', { USD: 285 })).toBeNull();
  });

  it('reports the rate of a currency in the base currency', () => {
    expect(rateToBase(snap('2026-12-01'), 'USD', 'PKR')).toBe(280);
    expect(rateToBase(snap('2026-12-01'), 'ZZZ', 'PKR')).toBeNull();
  });

  it('lists the currencies the data actually uses', () => {
    const d = createInitialData('PKR', 'x', 0);
    const base = { createdAt: 1, updatedAt: 1 };
    d.transactions.push({ id: 't', kind: 'expense', amount: 5, currency: 'usd', date: '2026-12-01', ...base });
    d.goals.push({ id: 'g', name: 'Trip', target: 1, saved: 0, currency: 'EUR', color: '#000', ...base });
    d.settings.customRates = { AED: 77 };
    expect(currenciesInUse(d)).toEqual(['AED', 'EUR', 'USD']);
  });
});

describe('recognising "no internet"', () => {
  it.each([
    new TypeError('Network request failed'),
    new Error('Failed to fetch'),
    Object.assign(new Error('x'), { name: 'AbortError' }),
    new Error('Unable to resolve host "www.googleapis.com"'),
    Object.assign(new Error('Something went wrong'), { code: 'NETWORK_ERROR' }),
    new Error('The Internet connection appears to be offline.'),
    new Error('SocketTimeoutException: timeout'),
  ])('offline: %s', (e) => expect(isOfflineError(e)).toBe(true));

  it.each([new Error('Google Drive error 403: forbidden'), new Error('Passphrase is wrong'), new Error('Unexpected token < in JSON')])('not offline: %s', (e) => expect(isOfflineError(e)).toBe(false));

  it('backs off between retries: 1, 2, 4 … 15 minutes', () => {
    expect([0, 1, 2, 3, 10].map(retryDelayMs)).toEqual([60_000, 120_000, 240_000, 480_000, 900_000]);
  });
});
