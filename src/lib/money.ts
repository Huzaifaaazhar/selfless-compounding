import { decimalsFor } from './currencies';
import type { CurrencyCode, RatesSnapshot } from './types';

/** Convert a major-unit amount (e.g. 12.34) to integer minor units (1234). */
export function toMinor(amount: number, currency: CurrencyCode): number {
  const d = decimalsFor(currency);
  return Math.round(amount * 10 ** d);
}

export function fromMinor(minor: number, currency: CurrencyCode): number {
  const d = decimalsFor(currency);
  return Number((minor / 10 ** d).toFixed(d));
}

/** Round a major-unit amount to the currency's precision. */
export function roundMoney(amount: number, currency: CurrencyCode): number {
  return fromMinor(toMinor(amount, currency), currency);
}

/**
 * Split an integer `total` into parts proportional to `weights` using the
 * largest-remainder method, so the parts are integers that always add up to
 * exactly `total`. Ties go to the earlier index, which makes it deterministic.
 */
export function allocate(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sumW <= 0) {
    // No usable weights: spread evenly.
    return allocate(total, weights.map(() => 1));
  }
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const exact = weights.map((w) => (abs * Math.max(0, w)) / sumW);
  const floors = exact.map((x) => Math.floor(x + 1e-9));
  let remainder = abs - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - floors[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; remainder > 0 && k < order.length; k++, remainder--) {
    floors[order[k].i] += 1;
  }
  return floors.map((x) => x * sign);
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const fmtCache = new Map<string, Intl.NumberFormat | null>();

function getFormatter(currency: string, compact: boolean): Intl.NumberFormat | null {
  const key = `${currency}|${compact}`;
  if (fmtCache.has(key)) return fmtCache.get(key)!;
  let f: Intl.NumberFormat | null = null;
  try {
    const d = decimalsFor(currency);
    f = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: compact ? 0 : d,
      maximumFractionDigits: compact ? Math.min(d, 1) : d,
      ...(compact ? { notation: 'compact' as const } : {}),
    });
  } catch {
    f = null;
  }
  fmtCache.set(key, f);
  return f;
}

function plainNumber(amount: number, decimals: number): string {
  const fixed = Math.abs(amount).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (amount < 0 ? '-' : '') + grouped + (frac ? '.' + frac : '');
}

/** Format an amount with its currency, e.g. `Rs 1,250.00`, `€12.50`, `BTC 0.00120000`. */
export function formatMoney(amount: number, currency: CurrencyCode, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const f = getFormatter(currency, !!opts.compact);
  let out: string;
  if (f) {
    try {
      out = f.format(safe);
    } catch {
      out = `${currency} ${plainNumber(safe, decimalsFor(currency))}`;
    }
  } else {
    out = `${currency} ${plainNumber(safe, decimalsFor(currency))}`;
  }
  if (opts.sign && safe > 0) out = '+' + out;
  return out;
}

/** Parse what a user typed into an amount field. Accepts `1,250.5`, `1250,5`, and simple sums like `120+80`. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/\s/g, '');
  if (!s) return null;
  // Allow a simple calculator: 120+80-10, 3*450, 1200/4
  if (/^[\d.,+\-*/()]+$/.test(s) && /[+\-*/]/.test(s.slice(1))) {
    const normalized = s.replace(/,/g, '');
    try {
      const v = evaluateArithmetic(normalized);
      return Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }
  let t = s;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  else t = t.replace(/,/g, '');
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** Tiny safe arithmetic evaluator (+ - * / and parentheses) — no eval(). */
export function evaluateArithmetic(expr: string): number {
  let pos = 0;
  const peek = () => expr[pos];
  const parseNumber = (): number => {
    const start = pos;
    while (pos < expr.length && /[\d.]/.test(expr[pos])) pos++;
    if (start === pos) throw new Error('number expected');
    return Number(expr.slice(start, pos));
  };
  const parseFactor = (): number => {
    if (peek() === '-') {
      pos++;
      return -parseFactor();
    }
    if (peek() === '(') {
      pos++;
      const v = parseExpr();
      if (peek() !== ')') throw new Error(') expected');
      pos++;
      return v;
    }
    return parseNumber();
  };
  const parseTerm = (): number => {
    let v = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = expr[pos++];
      const r = parseFactor();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = expr[pos++];
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const v = parseExpr();
  if (pos !== expr.length) throw new Error('unexpected input');
  return v;
}

/* ------------------------------------------------------------------ */
/* Currency conversion                                                 */
/* ------------------------------------------------------------------ */

/**
 * Convert between currencies using a USD-based snapshot. Returns `null` when
 * either rate is unknown so callers can show "rate unavailable" instead of a
 * wrong number.
 */
export function convert(amount: number, from: CurrencyCode, to: CurrencyCode, rates: RatesSnapshot | null): number | null {
  if (from.toUpperCase() === to.toUpperCase()) return amount;
  if (!rates) return null;
  const rf = rates.perUsd[from.toLowerCase()];
  const rt = rates.perUsd[to.toLowerCase()];
  if (!rf || !rt) return null;
  return (amount / rf) * rt;
}
