/**
 * Receipt parser: turns on-device OCR output (text lines with positions) into
 * line items, charges and totals.
 *
 * Receipts are columnar ("Chicken Karahi ........ 1,800.00"). OCR engines
 * usually return the name column and the price column as separate lines, so
 * we first rebuild physical rows from line positions, then classify each row.
 * Everything runs on the phone.
 */
import type { ISODate } from './types';

export interface OcrLine {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ReceiptItem {
  name: string;
  quantity: number;
  /** Price of one unit. */
  price: number;
  /** quantity × price as printed on the receipt. */
  total: number;
}

export interface ParsedReceipt {
  merchant?: string;
  date?: ISODate;
  items: ReceiptItem[];
  subtotal?: number;
  discount?: number;
  tax?: number;
  taxPct?: number;
  service?: number;
  servicePct?: number;
  tip?: number;
  fees?: number;
  total?: number;
  itemsSum: number;
  /** Things the user should double-check. */
  warnings: string[];
  /** Reconstructed rows, useful for debugging and the "show text" view. */
  rows: string[];
}

/* ------------------------------------------------------------------ */
/* 1. Rebuild rows from positioned lines                               */
/* ------------------------------------------------------------------ */

export function groupRows(lines: OcrLine[]): string[] {
  const ls = lines.filter((l) => l.text.trim());
  if (!ls.length) return [];
  const heights = ls.map((l) => l.height).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 10;

  // Estimate page skew from wide rows: pairs of lines that are far apart
  // horizontally but close vertically are probably on the same row.
  const slope = estimateSlope(ls, medianH);
  const centre = (l: OcrLine) => l.top + l.height / 2 - slope * (l.left + l.width / 2);

  const sorted = [...ls].sort((a, b) => centre(a) - centre(b));
  const rows: { y: number; parts: OcrLine[] }[] = [];
  for (const l of sorted) {
    const y = centre(l);
    const row = rows.length ? rows[rows.length - 1] : undefined;
    if (row && Math.abs(y - row.y) <= medianH * 0.55) {
      row.parts.push(l);
      row.y = (row.y * (row.parts.length - 1) + y) / row.parts.length;
    } else {
      rows.push({ y, parts: [l] });
    }
  }
  return rows.map((r) =>
    r.parts
      .sort((a, b) => a.left - b.left)
      .map((p) => p.text.trim())
      .join('   '),
  );
}

function estimateSlope(ls: OcrLine[], medianH: number): number {
  const slopes: number[] = [];
  for (let i = 0; i < ls.length; i++) {
    for (let j = 0; j < ls.length; j++) {
      const a = ls[i];
      const b = ls[j];
      const dx = b.left - (a.left + a.width);
      if (dx < medianH * 4) continue; // only clearly separate columns
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      if (Math.abs(dy) > medianH * 1.2) continue;
      slopes.push(dy / (b.left + b.width / 2 - (a.left + a.width / 2)));
    }
  }
  if (slopes.length < 3) return 0;
  slopes.sort((x, y) => x - y);
  const m = slopes[Math.floor(slopes.length / 2)];
  return Math.abs(m) < 0.15 ? m : 0;
}

/* ------------------------------------------------------------------ */
/* 2. Numbers                                                          */
/* ------------------------------------------------------------------ */

/** Fix common OCR confusions inside numeric tokens (O→0, l/I→1, S→5). */
function fixDigits(token: string): string {
  if (!/\d/.test(token)) return token;
  if (!/^[\dOoIlS,.\-]+$/.test(token)) return token;
  return token.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5');
}

/** Parse a money token like `1,800.00`, `1.800,00`, `1800`, `Rs.450` → number. */
export function parseMoneyToken(raw: string): number | null {
  let t = fixDigits(raw.replace(/^(rs\.?|pkr|inr|aed|sar|usd|\$|€|£|₹|₨)/i, '')).replace(/[^\d.,\-]/g, '');
  if (!/\d/.test(t)) return null;
  const neg = t.startsWith('-');
  t = t.replace(/-/g, '');
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // Both present: whichever comes last is the decimal separator.
    if (lastDot > lastComma) t = t.replace(/,/g, '');
    else t = t.replace(/\./g, '').replace(',', '.');
  } else if (lastComma >= 0) {
    const decimals = t.length - lastComma - 1;
    t = decimals === 1 || decimals === 2 ? t.replace(/,(?=[^,]*$)/, '.').replace(/,/g, '') : t.replace(/,/g, '');
  } else if (lastDot >= 0) {
    const decimals = t.length - lastDot - 1;
    const dots = (t.match(/\./g) ?? []).length;
    if (dots > 1 || decimals === 3) t = t.replace(/\./g, '');
  }
  const v = Number(t);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

interface Amount {
  value: number;
  index: number;
  raw: string;
  isPercent: boolean;
}

// A number must start and end with a real digit; O/o/I/l/S in between are common OCR misreads.
const NUMBER_RE = /(?:[Rr][Ss]\.?\s?|PKR\s?|pkr\s?|\$|€|£|₹|₨)?-?\d(?:[\dOoIlS]*\d)?(?:[.,\s]\d{3})*(?:[.,]\d{1,3})?(?![\dA-Za-z])\s*%?/g;

function amountsIn(text: string): Amount[] {
  const out: Amount[] = [];
  // Skip dates, times and long ids (phone numbers, NTN, invoice numbers).
  const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
  const masked = text
    .replace(new RegExp(`\\b\\d{1,2}[\\s\\-/.]${MON}[\\s\\-/.,]+\\d{2,4}\\b`, 'gi'), (m) => ' '.repeat(m.length))
    .replace(new RegExp(`\\b${MON}\\s+\\d{1,2},?\\s+\\d{2,4}\\b`, 'gi'), (m) => ' '.repeat(m.length))
    .replace(/\b\d{1,4}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/g, (m) => ' '.repeat(m.length))
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, (m) => ' '.repeat(m.length))
    .replace(/\b\d{7,}\b/g, (m) => ' '.repeat(m.length));
  for (const m of masked.matchAll(NUMBER_RE)) {
    const raw = m[0].trim();
    // Thousands separated by spaces ("1 800") only if the groups really are 3 digits.
    const isPercent = raw.endsWith('%');
    const v = parseMoneyToken(raw.replace('%', '').replace(/\s/g, ''));
    if (v == null) continue;
    out.push({ value: v, index: m.index ?? 0, raw, isPercent });
  }
  return out;
}

function percentIn(text: string): number | undefined {
  const m = text.match(/(?<![\d.,])(\d{1,2}(?:[.,]\d{1,3})?)\s*%/);
  return m ? Number(m[1].replace(',', '.')) : undefined;
}

/* ------------------------------------------------------------------ */
/* 3. Classify rows                                                    */
/* ------------------------------------------------------------------ */

type Kind = 'subtotal' | 'total' | 'tax' | 'service' | 'tip' | 'discount' | 'fee' | 'ignore' | 'item';

const RULES: [Kind, RegExp][] = [
  ['subtotal', /\b(sub\s*-?\s*total|subtotal|gross(\s+amount)?|total\s+before\s+tax|food\s+total|items?\s+total|zwischensumme|sous[-\s]total|subtotale|ara\s*toplam)\b/i],
  ['discount', /\b(discount|disc\.?|promo|voucher|coupon|savings|deal\s+off|\d+\s*%\s*off)\b/i],
  ['service', /\b(service|serv\.?\s*ch|s\.\s*c\.|svc)\b/i],
  ['tip', /\b(tip|gratuity)\b/i],
  ['tax', /\b(tax|gst|vat|pst|hst|fed|sales\s*tax|s\.?\s*tax|ptax|pra|srb|kpra|bra|mwst|ust|iva|tva|btw|kdv|moms)\b/i],
  ['fee', /\b(delivery|packing|packaging|platform\s+fee|small\s+order|takeaway\s+charges?|bag\s+charges?|container|carry\s*bag)\b/i],
  [
    'total',
    /\b(grand\s*total|net\s*total|total\s*(amount|payable|due|bill|incl\.?)?|amount\s*(payable|due)|bill\s*amount|net\s*payable|payable|balance\s*due|to\s*pay|summe|gesamt(betrag)?|totale|montant|toplam|totaal)\b/i,
  ],
  [
    'ignore',
    /\b(cash|change|tender(ed)?|card|visa|master\s*card|debit|credit|paid|received|return|ntn|strn|gstin|invoice|inv\s*#|bill\s*(no|#)|receipt\s*(no|#)|order\s*(no|#|id)|token|table|tbl|waiter|server|steward|cashier|guest|covers?|pax|date|time|tel|phone|ph\b|mob|www|http|\.com|thank|visit|pos\b|fbr|terminal|qty\s+item|description|items?\s*count|no\.?\s*of\s*items|points|loyalty|wifi|password|feedback|counter|customer|address|branch|round(ing)?\s*off|exchange|approval|auth)\b/i,
  ],
];

/** Checked first: lines that mention tax/total words but are never amounts to use. */
const PRE_IGNORE = /\b(invoice|inv\s*#|ntn|strn|gstin|fbr|pos\s*(no|#|id)|terminal|total\s*(qty|items?|quantity|pcs)|no\.?\s*of\s*items|items?\s*count|tax\s*(no|id|reg))\b/i;

function classify(text: string): Kind {
  if (PRE_IGNORE.test(text)) return 'ignore';
  for (const [kind, re] of RULES) if (re.test(text)) return kind;
  return 'item';
}

function letters(text: string): string {
  return text
    .replace(NUMBER_RE, ' ')
    .replace(/[^\p{L}\p{N}\s&'()+\-/.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseItem(text: string): ReceiptItem | null {
  const amounts = amountsIn(text).filter((a) => !a.isPercent);
  if (!amounts.length) return null;
  const total = amounts[amounts.length - 1].value;
  if (total <= 0) return null;
  let name = letters(text.slice(0, amounts[0].index) || text);
  let quantity = 1;
  let price = total;

  // Leading quantity: "2 x Chai", "2x Chai", "2 Chai"
  const lead = text.match(/^\s*(\d{1,3})\s*[x×*]?\s+(?=\p{L})/u);
  if (lead) {
    quantity = Number(lead[1]);
    name = letters(text.slice(lead[0].length, amounts.find((a) => a.index >= lead[0].length)?.index ?? text.length));
  }
  // Inline "x2" / "2 x 250"
  const xq = text.match(/(?:^|\s)[x×*]\s?(\d{1,3})(?:\s|$)/i) ?? text.match(/(?:^|\s)(\d{1,3})\s?[x×*@]\s?\d/i);
  if (xq && !lead) quantity = Number(xq[1]);

  // Column layouts: "Name  qty  unit  total" or "Name  qty  total"
  const nums = amounts.filter((a) => !lead || a.index >= lead[0].length).map((a) => a.value);
  if (nums.length >= 3) {
    const [q, unit, tot] = nums.slice(-3);
    if (Number.isInteger(q) && q > 0 && q < 100 && Math.abs(q * unit - tot) <= Math.max(1, tot * 0.01)) {
      quantity = q;
      price = unit;
    } else if (Math.abs(nums[nums.length - 2] - tot) < 0.005) {
      price = tot;
    }
  } else if (nums.length === 2) {
    const [a, b] = nums;
    if (Number.isInteger(a) && a > 0 && a < 50 && b > a) {
      // Either "qty total" or "unit total" when qty is in the name.
      if (quantity > 1 && Math.abs(a * quantity - b) < 0.01) price = a;
      else {
        quantity = a;
        price = b / a;
      }
    } else if (quantity > 1 && Math.abs(a * quantity - b) <= Math.max(1, b * 0.01)) {
      price = a;
    }
  }
  if (price === total && quantity > 1) price = total / quantity;
  if (!name || name.replace(/[^\p{L}]/gu, '').length < 2) return null;
  return { name: tidyName(name), quantity, price: round2(price), total: round2(total) };
}

function tidyName(name: string): string {
  const n = name.replace(/^[-.\s]+|[-.\s]+$/g, '').replace(/\s{2,}/g, ' ');
  // Title-case shouty receipts ("CHICKEN KARAHI" → "Chicken Karahi")
  if (n === n.toUpperCase() && /[A-Z]{3}/.test(n)) {
    // Keep sizes like 1L / 400G / 12PCS as printed.
    return n
      .split(' ')
      .map((w) => (/\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
      .join(' ');
  }
  return n;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/* ------------------------------------------------------------------ */
/* 4. Dates and merchant                                               */
/* ------------------------------------------------------------------ */

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

export function findDate(text: string, now = new Date()): ISODate | undefined {
  const pad = (n: number) => String(n).padStart(2, '0');
  const ok = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > now.getFullYear() + 1) return undefined;
    return `${y}-${pad(m)}-${pad(d)}`;
  };
  let m = text.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})[-\s/.]([A-Za-z]{3,4})[a-z]*[-\s/.,]+(\d{2,4})\b/);
  if (m && MONTHS[m[2].toLowerCase()]) return ok(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = text.match(/\b([A-Za-z]{3,4})[a-z]*\s+(\d{1,2}),?\s+(\d{2,4})\b/);
  if (m && MONTHS[m[1].toLowerCase()]) return ok(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  m = text.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    // Day-first is the norm outside the US; switch only when unambiguous.
    return a > 12 ? ok(+m[3], b, a) : b > 12 ? ok(+m[3], a, b) : ok(+m[3], b, a);
  }
  return undefined;
}

function findMerchant(rows: string[]): string | undefined {
  for (const r of rows.slice(0, 6)) {
    const t = r.replace(/\s{2,}/g, ' ').trim();
    if (classify(t) === 'ignore') continue;
    if (amountsIn(t).length && /\d{3,}/.test(t)) continue;
    const l = t.replace(/[^\p{L}]/gu, '');
    if (l.length < 3 || /^(receipt|invoice|bill|tax invoice|sales receipt|duplicate|copy|welcome)$/i.test(t)) continue;
    return tidyName(t.replace(/[*#=_~]+/g, '').trim());
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* 5. Main                                                             */
/* ------------------------------------------------------------------ */

export function parseReceipt(input: OcrLine[] | string[], now = new Date()): ParsedReceipt {
  let rows = typeof input[0] === 'string' ? (input as string[]).flatMap((s) => s.split(/\r?\n/)) : groupRows(input as OcrLine[]);
  rows = rows.map((r) => r.replace(/\t/g, '   ').trim()).filter(Boolean);
  rows = mergeOrphans(rows);

  const res: ParsedReceipt = { items: [], itemsSum: 0, warnings: [], rows };
  res.merchant = findMerchant(rows);
  res.date = findDate(rows.join('\n'), now);

  let reachedTotals = false;
  for (const row of rows) {
    const kind = classify(row);
    const amounts = amountsIn(row);
    const money = amounts.filter((a) => !a.isPercent);
    const last = money.length ? money[money.length - 1].value : undefined;

    switch (kind) {
      case 'subtotal':
        if (last != null) res.subtotal = last;
        reachedTotals = true;
        break;
      case 'total':
        // Keep the largest "total" — receipts often print "Total" then "Grand total".
        if (last != null && (res.total == null || last >= res.total)) res.total = last;
        reachedTotals = true;
        break;
      case 'tax':
        if (last != null && !(money.length === 1 && amounts.some((a) => a.isPercent) && last < 100 && last === percentIn(row))) res.tax = (res.tax ?? 0) + Math.abs(last);
        res.taxPct = res.taxPct ?? percentIn(row);
        reachedTotals = true;
        break;
      case 'service':
        if (last != null) res.service = (res.service ?? 0) + Math.abs(last);
        res.servicePct = res.servicePct ?? percentIn(row);
        reachedTotals = true;
        break;
      case 'tip':
        if (last != null) res.tip = (res.tip ?? 0) + Math.abs(last);
        reachedTotals = true;
        break;
      case 'discount':
        if (last != null) res.discount = (res.discount ?? 0) + Math.abs(last);
        break;
      case 'fee':
        if (last != null) res.fees = (res.fees ?? 0) + Math.abs(last);
        break;
      case 'item': {
        if (reachedTotals) break; // lines after the totals block are payment info
        const item = parseItem(row);
        if (item) res.items.push(item);
        break;
      }
      default:
        break;
    }
  }

  res.itemsSum = round2(res.items.reduce((a, i) => a + i.total, 0));

  // If a "total" equals the items sum and there's no separate subtotal, it's the subtotal.
  if (res.subtotal == null && res.total != null && res.items.length && Math.abs(res.total - res.itemsSum) < 0.01 && (res.tax || res.service || res.tip)) {
    res.subtotal = res.total;
    res.total = round2(res.itemsSum - (res.discount ?? 0) + (res.tax ?? 0) + (res.service ?? 0) + (res.tip ?? 0) + (res.fees ?? 0));
  }
  // An item that is really the total (some receipts print it without a label).
  if (res.items.length > 1) {
    const lastItem = res.items[res.items.length - 1];
    const rest = round2(res.itemsSum - lastItem.total);
    if (Math.abs(lastItem.total - rest) < 0.01) {
      res.items.pop();
      res.itemsSum = rest;
      res.subtotal ??= rest;
    }
  }

  // Sanity checks for the user.
  if (!res.items.length) res.warnings.push('No items were found — you can still use the total, or add items by hand.');
  if (res.subtotal != null && res.items.length && Math.abs(res.subtotal - res.itemsSum) > Math.max(1, res.subtotal * 0.01)) {
    res.warnings.push(`Items add up to ${res.itemsSum} but the receipt's subtotal is ${res.subtotal}. Some items may be missing or misread.`);
  }
  if (res.total != null) {
    const expected = round2((res.subtotal ?? res.itemsSum) - (res.discount ?? 0) + (res.tax ?? 0) + (res.service ?? 0) + (res.tip ?? 0) + (res.fees ?? 0));
    if (res.items.length && Math.abs(expected - res.total) > Math.max(1, res.total * 0.01)) {
      res.warnings.push(`Calculated total ${expected} differs from the printed total ${res.total}. The printed total will be used and the difference shared fairly.`);
    }
  }
  return res;
}

/** Merge rows where OCR split a label and its amount onto separate rows. */
function mergeOrphans(rows: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const next = rows[i + 1];
    const hasLetters = /\p{L}{2,}/u.test(r);
    const hasMoney = amountsIn(r).some((a) => !a.isPercent);
    const nextIsBareAmount = next != null && !/\p{L}{2,}/u.test(next) && amountsIn(next).length > 0 && amountsIn(next).length <= 3;
    if (hasLetters && !hasMoney && nextIsBareAmount && classify(r) !== 'ignore') {
      out.push(`${r}   ${next}`);
      i++;
    } else {
      out.push(r);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 6. Category suggestion from merchant name                           */
/* ------------------------------------------------------------------ */

const MERCHANT_HINTS: [RegExp, string][] = [
  [/\b(pso|shell|total\s*parco|attock|caltex|go\s+petrol|hascol|byco|petrol|fuel|filling\s+station)\b/i, 'cat:travel:fuel'],
  [/\b(imtiaz|carrefour|al[-\s]?fatah|metro|chase\s*up|naheed|hyperstar|green\s+valley|springs|d\s*watson|utility\s+store|mart|grocer|supermarket|super\s+store|cash\s*&\s*carry)\b/i, 'cat:food:groceries-other'],
  [/\b(foodpanda|careem\s+food|cheetay)\b/i, 'cat:food:food-delivery'],
  [/\b(kfc|mcdonald|burger|pizza|hardee|subway|domino|broadway|optp|fries)\b/i, 'cat:food:fast-food'],
  [/\b(restaurant|cafe|café|coffee|grill|bbq|karahi|dhaba|kitchen|bistro|diner|eatery|tea\s+house|chai|biryani|monal|kolachi|salt'?n'?pepper|howdy|ginsoy)\b/i, 'cat:food:restaurant'],
  [/\b(pharmacy|chemist|medical\s+store|clinic|hospital|lab(oratory)?|dawai|servaid|d\.?\s*watson)\b/i, 'cat:health:medicine'],
  [/\b(gym|fitness|shapes|gold'?s)\b/i, 'cat:fitness:gym-fees'],
  [/\b(bykea|indrive|careem|uber|yango)\b/i, 'cat:travel'],
  [/\b(daraz|amazon|outfitters|khaadi|gul\s*ahmed|sapphire|j\.?\s*\.|bonanza|limelight|nishat|ideas|breakout|bata|service\s+shoes|stylo)\b/i, 'cat:shopping'],
  [/\b(k-?electric|lesco|iesco|mepco|fesco|pesco|sngpl|ssgc|wasa)\b/i, 'cat:bills'],
  [/\b(ptcl|nayatel|stormfiber|storm\s*fiber|wateen|zong|jazz|ufone|telenor)\b/i, 'cat:internet'],
  [/\b(cinema|cinepax|nueplex|atrium|cinestar)\b/i, 'cat:entertainment:movies'],
];

export function suggestCategory(text: string | undefined): string | undefined {
  if (!text) return undefined;
  for (const [re, id] of MERCHANT_HINTS) if (re.test(text)) return id;
  return undefined;
}
