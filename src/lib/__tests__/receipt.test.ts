import { describe, expect, it } from 'vitest';
import { findDate, groupRows, parseMoneyToken, parseReceipt, suggestCategory, type OcrLine } from '../receipt';

/**
 * Build OCR output the way ML Kit / Vision return it for a columnar receipt:
 * left-column text and right-column prices as *separate* lines, optionally
 * with the photo slightly rotated (skew = vertical px per horizontal px).
 */
function ocr(rows: [string, string?][], opts: { skew?: number; shuffle?: boolean } = {}): OcrLine[] {
  const skew = opts.skew ?? 0;
  const lineH = 28;
  const out: OcrLine[] = [];
  rows.forEach(([left, right], i) => {
    const y = 40 + i * 42;
    if (left) out.push({ text: left, left: 20, top: y + skew * 20, width: left.length * 14, height: lineH });
    if (right) out.push({ text: right, left: 560, top: y + skew * 560, width: right.length * 14, height: lineH });
  });
  // OCR engines return the name column first, then the price column.
  if (opts.shuffle !== false) out.sort((a, b) => a.left - b.left || a.top - b.top);
  return out;
}

describe('parseMoneyToken', () => {
  it.each([
    ['1,800.00', 1800],
    ['1.800,00', 1800],
    ['1800', 1800],
    ['Rs.450', 450],
    ['12,50', 12.5],
    ['1,250', 1250],
    ['1.250', 1250],
    ['9.99', 9.99],
    ['-200.00', -200],
    ['1,8O0.00', 1800],
  ])('%s → %d', (raw, v) => expect(parseMoneyToken(raw)).toBe(v));
});

describe('groupRows', () => {
  it('re-pairs names with prices from separate columns, even when the photo is tilted', () => {
    const lines = ocr(
      [
        ['Chicken Karahi', '1,800.00'],
        ['Garlic Naan', '240.00'],
        ['Mint Margarita', '450.00'],
      ],
      { skew: 0.035 },
    );
    expect(groupRows(lines)).toEqual(['Chicken Karahi   1,800.00', 'Garlic Naan   240.00', 'Mint Margarita   450.00']);
  });
});

describe('parseReceipt — Pakistani restaurant bill', () => {
  const lines = ocr(
    [
      ['THE MONAL'],
      ['Pir Sohawa Road, Islamabad'],
      ['Tel: 051-2898044'],
      ['NTN: 1234567-8'],
      ['Date: 03/11/2026', '20:41'],
      ['Table: 12   Waiter: Asif'],
      ['Qty  Item', 'Amount'],
      ['1 Chicken Karahi Half', '1,800.00'],
      ['4 Garlic Naan', '240.00'],
      ['2 Mint Margarita', '900.00'],
      ['1 Fries', '600.00'],
      ['Sub Total', '3,540.00'],
      ['GST 16%', '566.40'],
      ['Service Charges 10%', '354.00'],
      ['Grand Total', '4,460.40'],
      ['Cash', '5,000.00'],
      ['Change', '539.60'],
      ['PRA POS Invoice # 182736', ''],
      ['Thank you for visiting!'],
    ],
    { skew: 0.02 },
  );
  const r = parseReceipt(lines, new Date(2026, 10, 29));

  it('finds merchant and date', () => {
    expect(r.merchant).toBe('The Monal');
    expect(r.date).toBe('2026-11-03');
  });
  it('extracts items with quantities and unit prices', () => {
    expect(r.items).toEqual([
      { name: 'Chicken Karahi Half', quantity: 1, price: 1800, total: 1800 },
      { name: 'Garlic Naan', quantity: 4, price: 60, total: 240 },
      { name: 'Mint Margarita', quantity: 2, price: 450, total: 900 },
      { name: 'Fries', quantity: 1, price: 600, total: 600 },
    ]);
    expect(r.itemsSum).toBe(3540);
  });
  it('extracts charges and ignores payment lines', () => {
    expect(r.subtotal).toBe(3540);
    expect(r.tax).toBe(566.4);
    expect(r.taxPct).toBe(16);
    expect(r.service).toBe(354);
    expect(r.servicePct).toBe(10);
    expect(r.total).toBe(4460.4);
    expect(r.warnings).toEqual([]);
  });
});

describe('parseReceipt — supermarket with qty × price columns', () => {
  const r = parseReceipt(
    [
      'IMTIAZ SUPER MARKET',
      'Invoice No: 99812  12-Nov-2026',
      'Description          Qty   Rate    Amount',
      'OLPERS MILK 1L        4   280.00  1,120.00',
      'EGGS 12PCS            2   420.00    840.00',
      'BANANA DOZEN          1   180.00    180.00',
      'NESTLE OATS 400G      1   650.00    650.00',
      'Total Qty: 8',
      'Total              2,790.00',
      'Card Payment       2,790.00',
    ],
    new Date(2026, 10, 29),
  );
  it('reads qty, rate and amount columns', () => {
    expect(r.merchant).toBe('Imtiaz Super Market');
    expect(r.date).toBe('2026-11-12');
    expect(r.items.map((i) => [i.quantity, i.price, i.total])).toEqual([
      [4, 280, 1120],
      [2, 420, 840],
      [1, 180, 180],
      [1, 650, 650],
    ]);
    expect(r.items[0].name).toBe('Olpers Milk 1L');
    expect(r.total).toBe(2790);
    expect(r.warnings).toEqual([]);
  });
  it('suggests a grocery category from the merchant', () => {
    expect(suggestCategory(r.merchant)).toBe('cat:food:groceries-other');
  });
});

describe('parseReceipt — US style with tip and discount', () => {
  const r = parseReceipt(
    [
      "Joe's Diner",
      'Nov 14, 2026 7:02 PM',
      '2 x Cheeseburger     25.98',
      'Caesar Salad          9.50',
      '3 Iced Tea            8.85',
      'Happy hour discount  -5.00',
      'Subtotal             39.33',
      'Sales Tax 8.875%      3.49',
      'Tip 18%               7.08',
      'TOTAL                49.90',
      'VISA ****1234        49.90',
    ],
    new Date(2026, 10, 29),
  );
  it('parses all parts', () => {
    expect(r.date).toBe('2026-11-14');
    expect(r.items).toEqual([
      { name: 'Cheeseburger', quantity: 2, price: 12.99, total: 25.98 },
      { name: 'Caesar Salad', quantity: 1, price: 9.5, total: 9.5 },
      { name: 'Iced Tea', quantity: 3, price: 2.95, total: 8.85 },
    ]);
    expect(r.discount).toBe(5);
    expect(r.tax).toBe(3.49);
    expect(r.taxPct).toBe(8.875);
    expect(r.tip).toBe(7.08);
    expect(r.total).toBe(49.9);
  });
});

describe('parseReceipt — European decimals and orphaned amounts', () => {
  it('handles comma decimals and labels split from their amounts', () => {
    const r = parseReceipt(['Café Central', '05.10.2026', 'Cappuccino   3,80', 'Croissant   2,50', 'Summe', '6,30', 'MwSt 10%   0,57']);
    expect(r.items.map((i) => i.total)).toEqual([3.8, 2.5]);
    expect(r.date).toBe('2026-10-05');
  });
  it('treats a "Total" equal to the items as the subtotal when charges follow', () => {
    const r = parseReceipt(['Pizza Point', 'Pizza Large   1,999', 'Drinks   300', 'Total   2,299', 'GST 16%   368', 'Delivery   150']);
    expect(r.subtotal).toBe(2299);
    expect(r.tax).toBe(368);
    expect(r.fees).toBe(150);
    expect(r.total).toBe(2817);
  });
  it('warns when items do not match the subtotal', () => {
    const r = parseReceipt(['Cafe', 'Tea   200', 'Sub Total   500', 'Total   500']);
    expect(r.warnings.some((w) => w.includes('subtotal'))).toBe(true);
  });
  it('returns a helpful warning when nothing is readable', () => {
    const r = parseReceipt(['blurry', '???']);
    expect(r.items).toEqual([]);
    expect(r.warnings[0]).toMatch(/No items/);
  });
});

describe('findDate', () => {
  const now = new Date(2026, 10, 29);
  it.each([
    ['2026-11-03', '2026-11-03'],
    ['03/11/2026', '2026-11-03'],
    ['11/23/2026', '2026-11-23'],
    ['3 Nov 2026', '2026-11-03'],
    ['Nov 3, 2026', '2026-11-03'],
    ['03-Nov-26', '2026-11-03'],
  ])('%s', (s, d) => expect(findDate(s, now)).toBe(d));
});
