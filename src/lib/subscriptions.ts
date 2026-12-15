/**
 * Subscriptions are recurring expenses that are charged to an account or card.
 * Each one records its amount (in any currency), billing cycle, next charge
 * date and the account it is attached to; the app then posts the charge to
 * that account on the day, like any other recurring entry.
 */
import { diffDays, parseISODate, today, toISODate } from './dates';
import { slug } from './defaults';
import { live, monthlyEquivalent } from './ledger';
import { convert, fromMinor, toMinor } from './money';
import type { AppData, CurrencyCode, Frequency, ID, ISODate, RatesSnapshot, Recurring } from './types';

export interface SubscriptionPreset {
  name: string;
  categoryId: ID;
  icon: string;
}

const app = (name: string, icon: string): SubscriptionPreset => ({ name, categoryId: `cat:apps:${slug(name)}`, icon });

/** Quick picks; the categories already exist as sub-categories of Apps. */
export const SUBSCRIPTION_PRESETS: SubscriptionPreset[] = [
  app('Netflix', 'netflix'),
  app('Spotify', 'spotify'),
  app('Amazon Prime', 'cart'),
  app('F1 TV', 'flag-checkered'),
  app('YouTube Premium', 'youtube'),
  app('Disney+', 'movie-open'),
  app('Apple Music', 'apple'),
  app('iCloud', 'apple-icloud'),
  app('Google One', 'google'),
  app('ChatGPT', 'robot'),
  app('Claude', 'robot'),
  app('Canva', 'palette'),
  app('Xbox Game Pass', 'microsoft-xbox'),
  app('PlayStation Plus', 'sony-playstation'),
  { name: 'Gym', categoryId: 'cat:fitness:gym-fees', icon: 'dumbbell' },
  { name: 'Internet', categoryId: 'cat:internet:internet-fees', icon: 'wifi' },
];

/** The brand-style icon of a quick pick, if the category is one of them. */
export const presetIcon = (categoryId?: ID): string | undefined => SUBSCRIPTION_PRESETS.find((p) => p.categoryId === categoryId)?.icon;

export const CYCLE_LABEL: Record<Frequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
export const CYCLE_SHORT: Record<Frequency, string> = { daily: '/day', weekly: '/wk', monthly: '/mo', yearly: '/yr' };

export function subscriptionsOf(data: AppData): Recurring[] {
  return live(data.recurring).filter((r) => r.subscription && r.kind === 'expense');
}

/** Whole days from today until the next charge (negative = overdue, charged when the app is next opened). */
export function daysUntil(date: ISODate, todayStr = today()): number {
  return diffDays(date, todayStr);
}

export function dueText(date: ISODate, todayStr = today()): string {
  const d = daysUntil(date, todayStr);
  if (d < 0) return `${-d} day${d === -1 ? '' : 's'} overdue`;
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  return `in ${d} days`;
}

export interface SubscriptionSummary {
  monthly: number;
  yearly: number;
  count: number;
  /** account id (or 'none') → monthly cost in the base currency */
  byAccount: Map<ID | 'none', { monthly: number; count: number }>;
  /** Currencies with no exchange rate yet; those subscriptions are left out of the totals. */
  missingRates: CurrencyCode[];
}

export function summarizeSubscriptions(subs: Recurring[], base: CurrencyCode, rates: RatesSnapshot | null): SubscriptionSummary {
  const byAccount: SubscriptionSummary['byAccount'] = new Map();
  const missing = new Set<CurrencyCode>();
  let monthly = 0;
  let count = 0;
  for (const s of subs) {
    if (s.paused) continue;
    count++;
    const v = convert(monthlyEquivalent(s), s.currency, base, rates);
    if (v == null) {
      missing.add(s.currency);
      continue;
    }
    monthly += v;
    const key = s.accountId ?? 'none';
    const cur = byAccount.get(key) ?? { monthly: 0, count: 0 };
    byAccount.set(key, { monthly: cur.monthly + v, count: cur.count + 1 });
  }
  return { monthly, yearly: monthly * 12, count, byAccount, missingRates: [...missing] };
}

/** Active recurring expenses charged within the next `days` days, soonest first. */
export function upcomingCharges(data: AppData, days: number, todayStr = today()): Recurring[] {
  return live(data.recurring)
    .filter((r) => r.kind === 'expense' && !r.paused && daysUntil(r.nextDate, todayStr) <= days && (!r.endDate || r.nextDate <= r.endDate))
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

/**
 * What the subscriptions cost in each month of `year`, in the base currency,
 * for the year expense grid. Monthly ones count every month, yearly ones in
 * the month of their charge date, weekly ones once per week.
 */
export function subscriptionMonths(subs: Recurring[], year: number, base: CurrencyCode, rates: RatesSnapshot | null): number[] {
  const minor = new Array(12).fill(0);
  const add = (month: number, amount: number, currency: CurrencyCode) => {
    const v = convert(amount, currency, base, rates);
    if (v != null) minor[month] += toMinor(v, base);
  };
  for (const s of subs) {
    if (s.paused) continue;
    const anchor = parseISODate(s.nextDate);
    const ended = (d: ISODate) => !!s.endDate && d > s.endDate;
    if (s.frequency === 'monthly') {
      for (let m = 0; m < 12; m++) {
        const day = Math.min(anchor.getDate(), new Date(year, m + 1, 0).getDate());
        if (!ended(toISODate(new Date(year, m, day)))) add(m, s.amount, s.currency);
      }
    } else if (s.frequency === 'yearly') {
      const day = Math.min(anchor.getDate(), new Date(year, anchor.getMonth() + 1, 0).getDate());
      if (!ended(toISODate(new Date(year, anchor.getMonth(), day)))) add(anchor.getMonth(), s.amount, s.currency);
    } else {
      const step = s.frequency === 'weekly' ? 7 : 1;
      for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
        const iso = toISODate(d);
        if (ended(iso)) break;
        if (diffDays(iso, s.nextDate) % step === 0) add(d.getMonth(), s.amount, s.currency);
      }
    }
  }
  return minor.map((m) => fromMinor(m, base));
}
