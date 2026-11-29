import { describe, expect, it } from 'vitest';
import { allocate, evaluateArithmetic, parseAmount, toMinor } from '../money';
import { computeSplit, payerError } from '../split';

describe('allocate', () => {
  it('always sums to the total', () => {
    for (const total of [0, 1, 7, 100, 1001, 99999]) {
      for (const w of [[1], [1, 1, 1], [3, 1], [33, 33, 34], [0, 5, 0, 2]]) {
        expect(allocate(total, w).reduce((a, b) => a + b, 0)).toBe(total);
      }
    }
  });
  it('splits 100 three ways as 34/33/33', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
  });
  it('handles negative totals', () => {
    expect(allocate(-100, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(-100);
  });
});

describe('parseAmount', () => {
  it('parses plain and grouped numbers', () => {
    expect(parseAmount('1250')).toBe(1250);
    expect(parseAmount('1,250.50')).toBe(1250.5);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
  it('evaluates simple sums', () => {
    expect(parseAmount('120+80')).toBe(200);
    expect(parseAmount('3*450')).toBe(1350);
    expect(evaluateArithmetic('(100+50)/3')).toBe(50);
  });
});

describe('computeSplit — itemized restaurant bill', () => {
  // Worked example: 16% tax + 10% service, both on subtotal, fries shared 3 ways.
  const input = {
    currency: 'PKR',
    mode: 'itemized' as const,
    participantIds: ['ali', 'sara', 'me'],
    items: [
      { id: '1', name: 'Burger', price: 1200, quantity: 1, sharedBy: [{ personId: 'ali', weight: 1 }] },
      { id: '2', name: 'Pasta', price: 1500, quantity: 1, sharedBy: [{ personId: 'sara', weight: 1 }] },
      { id: '3', name: 'Pizza', price: 900, quantity: 1, sharedBy: [{ personId: 'me', weight: 1 }] },
      {
        id: '4',
        name: 'Fries',
        price: 300,
        quantity: 2,
        sharedBy: [
          { personId: 'ali', weight: 1 },
          { personId: 'sara', weight: 1 },
          { personId: 'me', weight: 1 },
        ],
      },
    ],
    charges: { tax: { type: 'percent' as const, value: 16 }, service: { type: 'percent' as const, value: 10 } },
  };

  it('matches the worked example', () => {
    const r = computeSplit(input);
    expect(r.errors).toEqual([]);
    expect(r.subtotal).toBe(4200);
    expect(r.tax).toBe(672);
    expect(r.service).toBe(420);
    expect(r.total).toBe(5292);
    expect(r.shares).toEqual({ ali: 1764, sara: 2142, me: 1386 });
  });

  it('per-person totals always add up to the bill total', () => {
    const r = computeSplit({ ...input, charges: { ...input.charges, tip: { type: 'percent', value: 7.5 }, fee: 199, discount: { type: 'percent', value: 12.5 } } });
    const sum = r.people.reduce((a, p) => a + toMinor(p.total, 'PKR'), 0);
    expect(sum).toBe(toMinor(r.total, 'PKR'));
  });

  it('applies discount before tax, and tip after tax when asked', () => {
    const r = computeSplit({
      ...input,
      charges: {
        discount: { type: 'fixed', value: 200 },
        tax: { type: 'percent', value: 10 },
        tip: { type: 'percent', value: 10 },
        tipAfterTax: true,
      },
    });
    // subtotal 4200 - 200 = 4000; tax 400; tip 10% of 4400 = 440
    expect(r.discount).toBe(200);
    expect(r.tax).toBe(400);
    expect(r.tip).toBe(440);
    expect(r.total).toBe(4840);
  });

  it('splits delivery fee equally when asked', () => {
    const r = computeSplit({ ...input, charges: { fee: 300, feeSplitEqually: true } });
    expect(r.people.map((p) => p.fee)).toEqual([100, 100, 100]);
  });

  it('spreads a printed-total difference proportionally', () => {
    const r = computeSplit({ ...input, charges: { billTotal: 4410 } });
    expect(r.total).toBe(4410);
    expect(r.adjustment).toBe(210);
    expect(r.people.reduce((a, p) => a + p.total, 0)).toBe(4410);
  });

  it('supports custom % sharing of one item', () => {
    const r = computeSplit({
      currency: 'USD',
      mode: 'itemized',
      participantIds: ['a', 'b'],
      items: [{ id: 'x', name: 'Platter', price: 50, quantity: 1, sharedBy: [{ personId: 'a', weight: 70 }, { personId: 'b', weight: 30 }] }],
    });
    expect(r.shares).toEqual({ a: 35, b: 15 });
  });

  it('flags unassigned items', () => {
    const r = computeSplit({
      currency: 'USD',
      mode: 'itemized',
      participantIds: ['a'],
      items: [{ id: 'x', name: 'Drink', price: 5, quantity: 1, sharedBy: [] }],
    });
    expect(r.errors[0]).toMatch(/Drink/);
  });

  it('rounds once per bill so leftover cents do not pile up on one person', () => {
    const all = [{ personId: 'a', weight: 1 }, { personId: 'b', weight: 1 }, { personId: 'c', weight: 1 }];
    const r = computeSplit({
      currency: 'PKR',
      mode: 'itemized',
      participantIds: ['a', 'b', 'c'],
      items: [
        { id: '1', name: 'Mutton Karahi', price: 2650, quantity: 1, sharedBy: all },
        { id: '2', name: 'Roti', price: 60, quantity: 6, sharedBy: all },
        { id: '3', name: 'Margarita', price: 450, quantity: 2, sharedBy: all },
        { id: '4', name: 'Fish Tikka', price: 1850, quantity: 1, sharedBy: all },
      ],
      charges: { tax: { type: 'fixed', value: 921.6 }, service: { type: 'fixed', value: 288 }, billTotal: 6969.6 },
    });
    expect(r.people.map((p) => p.total)).toEqual([2323.2, 2323.2, 2323.2]);
    expect(r.total).toBe(6969.6);
  });

  it('respects zero-decimal currencies', () => {
    const r = computeSplit({ currency: 'JPY', mode: 'equal', participantIds: ['a', 'b', 'c'], baseAmount: 1000 });
    expect(r.people.map((p) => p.total)).toEqual([334, 333, 333]);
  });

  it('respects three-decimal currencies', () => {
    const r = computeSplit({ currency: 'KWD', mode: 'equal', participantIds: ['a', 'b', 'c'], baseAmount: 10 });
    expect(r.people.map((p) => p.total)).toEqual([3.334, 3.333, 3.333]);
  });
});

describe('computeSplit — other modes', () => {
  it('equal with tax', () => {
    const r = computeSplit({ currency: 'USD', mode: 'equal', participantIds: ['a', 'b'], baseAmount: 100, charges: { tax: { type: 'percent', value: 8 } } });
    expect(r.total).toBe(108);
    expect(r.shares).toEqual({ a: 54, b: 54 });
  });
  it('percent mode validates 100%', () => {
    const r = computeSplit({ currency: 'USD', mode: 'percent', participantIds: ['a', 'b'], baseAmount: 100, values: { a: 60, b: 30 } });
    expect(r.errors[0]).toMatch(/90%/);
  });
  it('shares mode', () => {
    const r = computeSplit({ currency: 'USD', mode: 'shares', participantIds: ['a', 'b'], baseAmount: 90, values: { a: 2, b: 1 } });
    expect(r.shares).toEqual({ a: 60, b: 30 });
  });
  it('exact mode warns on mismatch', () => {
    const r = computeSplit({ currency: 'USD', mode: 'exact', participantIds: ['a', 'b'], baseAmount: 100, values: { a: 40, b: 50 } });
    expect(r.errors.length).toBe(1);
    expect(r.subtotal).toBe(90);
  });
  it('payerError detects mismatch', () => {
    expect(payerError({ currency: 'USD', payers: [{ personId: 'a', amount: 50 }] }, 50)).toBeNull();
    expect(payerError({ currency: 'USD', payers: [{ personId: 'a', amount: 40 }] }, 50)).toMatch(/40/);
  });
});
