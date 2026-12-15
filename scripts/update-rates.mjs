#!/usr/bin/env node
/**
 * Refreshes src/data/fallback-rates.json: the exchange rates that ship inside
 * the app so currency conversion works on a phone that has never been online.
 * Run it before a release build:
 *
 *   node scripts/update-rates.mjs                 # downloads today's rates
 *   node scripts/update-rates.mjs saved-usd.json  # or reads a saved copy of the feed
 *
 * The feed is the free, key-less fawazahmed0/exchange-api (USD-based).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const URLS = [
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
];

async function load() {
  const file = process.argv[2];
  if (file) return JSON.parse(readFileSync(file, 'utf8'));
  let last;
  for (const url of URLS) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

// Keep only the currencies the app lists (src/lib/currencies.ts), so the file stays small.
const source = readFileSync(join(root, 'src/lib/currencies.ts'), 'utf8');
const wanted = new Set([...source.matchAll(/^\s*\['([A-Z]{3,4})'/gm)].map((m) => m[1].toLowerCase()));

const feed = await load();
if (!feed.usd || typeof feed.usd !== 'object' || !feed.date) throw new Error('Unexpected feed format');
const perUsd = {};
for (const code of [...wanted].sort()) {
  const v = feed.usd[code];
  if (typeof v === 'number' && v > 0) perUsd[code] = Number(v.toPrecision(10));
}
perUsd.usd = 1;
writeFileSync(join(root, 'src/data/fallback-rates.json'), JSON.stringify({ date: feed.date, perUsd }) + '\n');
console.log(`Wrote ${Object.keys(perUsd).length} currencies for ${feed.date}`);
