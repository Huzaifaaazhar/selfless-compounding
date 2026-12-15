/**
 * Exchange-rate helpers. Rates come from, in order of preference: a download
 * the phone made earlier, or the snapshot that ships inside the app. On top
 * of either, the user can set their own rate for any currency, so conversion
 * works with no internet at all.
 */
import { convert } from './money';
import type { AppData, CurrencyCode, RatesSnapshot } from './types';

export const STALE_AFTER_DAYS = 45;

/** Whichever snapshot is newer by date; on a tie a downloaded one wins over the bundled one. */
export function newerSnapshot(a: RatesSnapshot | null, b: RatesSnapshot | null): RatesSnapshot | null {
  if (!a) return b;
  if (!b) return a;
  if (a.date !== b.date) return a.date > b.date ? a : b;
  return (a.fetchedAt || 0) >= (b.fetchedAt || 0) ? a : b;
}

export function snapshotAgeDays(s: Pick<RatesSnapshot, 'date'>, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(`${s.date}T00:00:00Z`)) / 86_400_000));
}

/**
 * Apply the user's own rates. `custom.USD = 285` means 1 USD = 285 of the base
 * currency; the other currencies keep their relationship to the base.
 */
export function applyCustomRates(snap: RatesSnapshot | null, base: CurrencyCode, custom?: Record<string, number>): RatesSnapshot | null {
  if (!snap || !custom) return snap;
  const entries = Object.entries(custom).filter(([code, r]) => r > 0 && code.toUpperCase() !== base.toUpperCase());
  const perBase = snap.perUsd[base.toLowerCase()];
  if (!entries.length || !perBase) return snap;
  const perUsd = { ...snap.perUsd };
  for (const [code, r] of entries) perUsd[code.toLowerCase()] = perBase / r;
  return { ...snap, perUsd };
}

/** How many `base` one unit of `code` is worth, or null if no rate is known. */
export function rateToBase(snap: RatesSnapshot | null, code: CurrencyCode, base: CurrencyCode): number | null {
  return convert(1, code, base, snap);
}

/** Every currency the user's data mentions (other than the base), for the rates screen. */
export function currenciesInUse(data: AppData): CurrencyCode[] {
  const set = new Set<CurrencyCode>();
  const add = (c?: string) => c && set.add(c.toUpperCase());
  for (const a of data.accounts) if (!a.deleted) add(a.currency);
  for (const t of data.transactions) if (!t.deleted) add(t.currency);
  for (const s of data.splits) if (!s.deleted) add(s.currency);
  for (const s of data.settlements) if (!s.deleted) add(s.currency);
  for (const g of data.goals) if (!g.deleted) add(g.currency);
  for (const r of data.recurring) if (!r.deleted) add(r.currency);
  for (const b of data.allocation?.buckets ?? []) add(b.amountCurrency);
  for (const code of Object.keys(data.settings.customRates ?? {})) add(code);
  set.delete(data.settings.baseCurrency.toUpperCase());
  return [...set].sort();
}
