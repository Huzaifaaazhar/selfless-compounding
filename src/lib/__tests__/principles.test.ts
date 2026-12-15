import { describe, expect, it } from 'vitest';
import { ANTICIPATE_SCALE, DOHERTY_MS, DURATION, EASE, SPRING, STAGGER_BUDGET, arcPoint, arcSamples, closingLine, durationFor, elevationFor, exaggerate, fullyPlanned, goalReached, pickStandout, squashStretch, staggerDelay } from '../motion';

describe('slow in, slow out', () => {
  it('has ease-in-out curves that start and end flat (control points on 0 and 1)', () => {
    for (const k of ['inOut', 'out', 'in'] as const) {
      const [x1, y1, x2, y2] = EASE[k];
      expect(x1).toBeGreaterThanOrEqual(0);
      expect(x2).toBeLessThanOrEqual(1);
      expect(y1).toBe(0);
      expect(y2).toBe(1);
    }
    // Arriving decelerates from the start; leaving accelerates.
    expect(EASE.out[0]).toBe(0);
    expect(EASE.in[2]).toBe(1);
  });
});

describe('timing', () => {
  it('gives longer trips more time, within the limits', () => {
    expect(durationFor(0)).toBe(DURATION.fast);
    expect(durationFor(100)).toBeGreaterThan(durationFor(20));
    expect(durationFor(5000)).toBe(DURATION.slow);
    expect(durationFor(5000)).toBeLessThan(DOHERTY_MS);
  });
  it('treats negative distances the same as positive', () => {
    expect(durationFor(-120)).toBe(durationFor(120));
  });
});

describe('staggering', () => {
  it('starts the first at once and spaces the rest', () => {
    expect(staggerDelay(0, 5)).toBe(0);
    expect(staggerDelay(1, 5)).toBe(38);
    expect(staggerDelay(2, 5)).toBeGreaterThan(staggerDelay(1, 5));
  });
  it('never delays past the budget, however long the list', () => {
    for (const n of [2, 5, 11, 40, 200]) {
      expect(staggerDelay(n - 1, n)).toBeLessThanOrEqual(STAGGER_BUDGET);
      expect(staggerDelay(n + 20, n)).toBeLessThanOrEqual(STAGGER_BUDGET);
    }
    expect(STAGGER_BUDGET + DURATION.base).toBeLessThanOrEqual(DOHERTY_MS);
  });
  it('is zero for a single item', () => {
    expect(staggerDelay(3, 1)).toBe(0);
  });
});

describe('squash and stretch', () => {
  it('keeps volume constant', () => {
    for (const a of [-0.2, -0.05, 0, 0.1, 0.25]) {
      const { x, y } = squashStretch(a);
      expect(x * y).toBeCloseTo(1, 10);
    }
  });
  it('stretches wider when moving and squashes when negative', () => {
    expect(squashStretch(0.2).x).toBeGreaterThan(1);
    expect(squashStretch(0.2).y).toBeLessThan(1);
    expect(squashStretch(-0.1).x).toBeLessThan(1);
  });
  it('caps the distortion', () => {
    expect(squashStretch(5).x).toBeCloseTo(1.3);
  });
});

describe('exaggeration', () => {
  it('pushes a scale further from 1 in the same direction', () => {
    expect(exaggerate(1.04)).toBeGreaterThan(1.04);
    expect(exaggerate(0.96)).toBeLessThan(0.96);
    expect(exaggerate(1)).toBe(1);
  });
});

describe('arcs', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  it('starts and ends on the endpoints', () => {
    expect(arcPoint(0, a, b, -20)).toEqual({ x: 0, y: 0 });
    const end = arcPoint(1, a, b, -20);
    expect(end.x).toBeCloseTo(100);
    expect(end.y).toBeCloseTo(0);
  });
  it('bulges off the straight line in the middle, upward for a negative bulge', () => {
    const mid = arcPoint(0.5, a, b, -20);
    expect(mid.x).toBeCloseTo(50);
    expect(mid.y).toBeLessThan(-5);
  });
  it('is a straight line when the bulge is zero', () => {
    expect(arcPoint(0.5, a, b, 0).y).toBeCloseTo(0);
  });
  it('samples evenly from 0 to 1', () => {
    const s = arcSamples(a, b, -10, 4);
    expect(s.map((p) => p.t)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});

describe('follow through and anticipation', () => {
  it('uses springs that overshoot (low damping), livelier ones first', () => {
    expect(SPRING.follow.friction).toBeLessThan(SPRING.settle.friction);
    expect(SPRING.settle.friction).toBeLessThan(SPRING.heavy.friction);
  });
  it('winds up by shrinking a little before the move', () => {
    expect(ANTICIPATE_SCALE).toBeLessThan(1);
    expect(ANTICIPATE_SCALE).toBeGreaterThan(0.8);
  });
});

describe('peak–end rule', () => {
  it('celebrates the moment a goal is reached, once', () => {
    expect(goalReached({ saved: 90, target: 100 }, { saved: 100, target: 100 })).toBe(true);
    expect(goalReached({ saved: 100, target: 100 }, { saved: 120, target: 100 })).toBe(false);
    expect(goalReached({ saved: 10, target: 100 }, { saved: 20, target: 100 })).toBe(false);
    expect(goalReached({ saved: 0, target: 0 }, { saved: 0, target: 0 })).toBe(false);
  });
  it('celebrates when every rupee gets a job', () => {
    expect(fullyPlanned(500, 0, 100000)).toBe(true);
    expect(fullyPlanned(0, 0, 100000)).toBe(false);
    expect(fullyPlanned(500, 300, 100000)).toBe(false);
    expect(fullyPlanned(500, 0, 0)).toBe(false);
  });
  it('ends an entry with a line about what matters next', () => {
    expect(closingLine({ kind: 'income' })).toBe('Added to your balance.');
    expect(closingLine({ kind: 'transfer' })).toMatch(/accounts/);
    expect(closingLine({ kind: 'expense' })).toBe('Saved.');
    expect(closingLine({ kind: 'expense', budgetName: 'Food', budgetUsed: 0.62 })).toBe('Saved. Food is at 62% of its budget, on track.');
    expect(closingLine({ kind: 'expense', budgetName: 'Food', budgetUsed: 0.9 })).toBe('Saved. Food is at 90% of its budget.');
    expect(closingLine({ kind: 'expense', budgetName: 'Food', budgetUsed: 1.2 })).toMatch(/over its budget \(120%\)/);
  });
});

describe('von Restorff effect', () => {
  it('picks exactly one item, the one that stands out most', () => {
    expect(pickStandout([0.2, 0.9, 0.5])).toBe(1);
  });
  it('picks none when nothing deserves it', () => {
    expect(pickStandout([0, 0, 0])).toBe(-1);
    expect(pickStandout([])).toBe(-1);
    expect(pickStandout([0.2, 0.3], 0.5)).toBe(-1);
  });
  it('takes the first of equals so the choice does not flicker', () => {
    expect(pickStandout([0.7, 0.7])).toBe(0);
  });
});

describe('solid drawing', () => {
  it('lights every level from the same direction: shadows fall down and slightly right', () => {
    for (const l of [1, 2, 3, 4] as const) {
      const e = elevationFor(l);
      expect(e.offsetY).toBeGreaterThan(0);
      expect(e.offsetX).toBeLessThanOrEqual(0);
    }
  });
  it('makes higher things cast longer, softer, darker shadows', () => {
    const lo = elevationFor(1);
    const hi = elevationFor(4);
    expect(hi.offsetY).toBeGreaterThan(lo.offsetY);
    expect(hi.radius).toBeGreaterThan(lo.radius);
    expect(hi.opacity).toBeGreaterThan(lo.opacity);
  });
  it('strengthens shadows in dark mode so they still read', () => {
    expect(elevationFor(2, true).opacity).toBeGreaterThan(elevationFor(2, false).opacity);
  });
});

describe('settled debts (a peak moment)', () => {
  it('is settled only when every balance in every currency is zero', async () => {
    const { allSettled } = await import('../balances');
    expect(allSettled(new Map())).toBe(true);
    expect(allSettled(new Map([['PKR', new Map([['a', 0], ['b', 0]])]]))).toBe(true);
    expect(allSettled(new Map([['PKR', new Map([['a', 0], ['b', 0]])], ['USD', new Map([['a', 150]])]]))).toBe(false);
  });
});
