/**
 * Exchange rates, in order of preference:
 *  1. a download the phone made earlier (cached on the device)
 *  2. the snapshot that ships inside the app (src/data/fallback-rates.json)
 * so conversion works on a phone that has never been online. Refreshing is
 * optional and only needs the internet for a second or two. The request
 * contains no user data; it only asks for "today's USD rates".
 */
import fallback from '@/data/fallback-rates.json';
import { newerSnapshot } from '@/lib/rates';
import type { RatesSnapshot } from '@/lib/types';
import { readText, writeText } from './storage';

const FILE = 'rates.json';
const URLS = [
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
];
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** The rates built into the app. */
export function bundledRates(): RatesSnapshot {
  return { date: fallback.date, fetchedAt: 0, perUsd: fallback.perUsd as Record<string, number>, source: 'bundled' };
}

export async function loadCachedRates(): Promise<RatesSnapshot | null> {
  try {
    const t = await readText(FILE);
    return t ? ({ ...(JSON.parse(t) as RatesSnapshot), source: 'online' } as RatesSnapshot) : null;
  } catch {
    return null;
  }
}

/** The best rates available with no internet: a past download or the built-in set, whichever is newer. */
export async function loadLocalRates(): Promise<RatesSnapshot> {
  return newerSnapshot(await loadCachedRates(), bundledRates()) ?? bundledRates();
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Download today's rates and cache them. Throws if there is no internet. */
export async function fetchRates(): Promise<RatesSnapshot> {
  let lastErr: unknown;
  for (const url of URLS) {
    try {
      const res = await fetchWithTimeout(url, 10_000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { date: string; usd: Record<string, number> };
      if (!json.usd || typeof json.usd !== 'object') throw new Error('Unexpected response');
      const snapshot: RatesSnapshot = { date: json.date, fetchedAt: Date.now(), source: 'online', perUsd: { ...json.usd, usd: 1 } };
      await writeText(FILE, JSON.stringify(snapshot));
      return snapshot;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Could not load exchange rates');
}
