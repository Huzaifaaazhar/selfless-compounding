/**
 * Daily exchange rates for 200+ currencies from the free, key-less
 * fawazahmed0/exchange-api (served via jsDelivr, with Cloudflare Pages as
 * fallback). The request contains no user data — it only asks for "today's
 * USD rates". Results are cached on the device.
 */
import type { RatesSnapshot } from '@/lib/types';
import { readText, writeText } from './storage';

const FILE = 'rates.json';
const URLS = [
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
];
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export async function loadCachedRates(): Promise<RatesSnapshot | null> {
  try {
    const t = await readText(FILE);
    return t ? (JSON.parse(t) as RatesSnapshot) : null;
  } catch {
    return null;
  }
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

export async function fetchRates(): Promise<RatesSnapshot> {
  let lastErr: unknown;
  for (const url of URLS) {
    try {
      const res = await fetchWithTimeout(url, 10_000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { date: string; usd: Record<string, number> };
      if (!json.usd || typeof json.usd !== 'object') throw new Error('Unexpected response');
      const snapshot: RatesSnapshot = { date: json.date, fetchedAt: Date.now(), perUsd: { ...json.usd, usd: 1 } };
      await writeText(FILE, JSON.stringify(snapshot));
      return snapshot;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Could not load exchange rates');
}

/** Returns cached rates, refreshing in the background when stale. */
export async function getRates(force = false): Promise<RatesSnapshot | null> {
  const cached = await loadCachedRates();
  if (!force && cached && Date.now() - cached.fetchedAt < MAX_AGE_MS) return cached;
  try {
    return await fetchRates();
  } catch {
    return cached;
  }
}
