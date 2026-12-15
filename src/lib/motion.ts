/**
 * The numbers behind the app's motion and touch design, kept free of React so
 * they can be tested. The UI (src/ui/motion.tsx) turns them into animation.
 */

/**
 * Doherty threshold: a response within ~400 ms keeps people in flow. Every
 * animation is shorter than that, and the feedback for a touch (`instant`) is
 * faster than a frame of attention.
 */
export const DOHERTY_MS = 400;
export const DURATION = { instant: 90, fast: 160, base: 240, slow: 340 } as const;

/** Fitts's law: the smallest comfortable touch target, in points. */
export const MIN_TARGET = 44;

/** How strongly unfocused things fade when something else has the focus. */
export const DIM_OPACITY = 0.5;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Rubber band: how far content follows a finger that is pulled `offset` past an
 * edge. The further you pull, the more it resists, and it never travels more
 * than `dimension` (the formula UIScrollView uses; `c` is its stiffness).
 */
export function rubberBand(offset: number, dimension: number, c = 0.55): number {
  if (offset <= 0 || dimension <= 0) return 0;
  return (1 - 1 / ((offset * c) / dimension + 1)) * dimension;
}

/** {@link rubberBand} that keeps the direction of the pull. */
export function rubberBandSigned(offset: number, dimension: number, c = 0.55): number {
  return Math.sign(offset) * rubberBand(Math.abs(offset), dimension, c);
}

/** Blur radius at `progress` (0–1) of an icon crossfade: sharp at both ends, softest in the middle. */
export function blurAt(progress: number, max: number): number {
  return Math.round(Math.sin(Math.PI * clamp(progress, 0, 1)) * max * 2) / 2;
}

/** Opacity of something while another thing has the focus (stage the focus, dim the rest). */
export function dimOpacity(isFocused: boolean, someoneFocused: boolean, dim = DIM_OPACITY): number {
  return someoneFocused && !isFocused ? dim : 1;
}

/** Should a bottom sheet that was dragged down `dy` px (released at velocity `vy`) close? */
export function shouldDismiss(dy: number, vy: number, sheetHeight: number): boolean {
  return dy > Math.max(80, sheetHeight * 0.3) || (dy > 20 && vy > 0.9);
}

/**
 * What a horizontal swipe does: go to the previous/next item, or snap back.
 * Where there is nothing further, the caller rubber-bands instead.
 */
export function swipeDecision(dx: number, vx: number, opts: { canPrev: boolean; canNext: boolean; threshold?: number }): 'prev' | 'next' | 'stay' {
  const threshold = opts.threshold ?? 80;
  const far = Math.abs(dx) > threshold || Math.abs(vx) > 0.6;
  if (!far) return 'stay';
  if (dx > 0) return opts.canPrev ? 'prev' : 'stay';
  return opts.canNext ? 'next' : 'stay';
}

/** Rows for the quick-add menu: how many to show at once (Hick's law). */
export const MAX_QUICK_ACTIONS = 5;

/* ------------------------------------------------------------------ */
/* Animation principles, as numbers                                    */
/* ------------------------------------------------------------------ */

/**
 * Slow in, slow out: things that travel between two resting places ease in and
 * out. Control points of cubic béziers (x1, y1, x2, y2), the Material set.
 *  - inOut: moving from one place on screen to another
 *  - out: arriving (decelerates, so it lands softly)
 *  - in: leaving (accelerates, so it does not hang around)
 */
export const EASE = {
  inOut: [0.4, 0, 0.2, 1],
  out: [0, 0, 0.2, 1],
  in: [0.4, 0, 1, 1],
} as const;

/**
 * Timing: how long a move takes depends on how far it goes. Short hops are
 * quick, long trips take longer, and nothing ever passes the Doherty limit.
 */
export function durationFor(distance: number, opts: { min?: number; max?: number; perPx?: number } = {}): number {
  const { min = DURATION.fast, max = DURATION.slow, perPx = 0.3 } = opts;
  return Math.round(clamp(min + Math.abs(distance) * perPx, min, max));
}

/**
 * Staggering: items of a group arrive one after another. The delay between
 * them shrinks as the group grows so the last one still starts early enough
 * for everything to be finished inside the Doherty threshold.
 */
export const STAGGER_BUDGET = 150;
export function staggerDelay(index: number, count: number, step = 40): number {
  if (index <= 0 || count <= 1) return 0;
  const perItem = Math.min(step, STAGGER_BUDGET / (count - 1));
  return Math.round(Math.min(index, count - 1) * perItem);
}

/**
 * Squash and stretch: a thing that moves quickly stretches along its path and
 * thins across it, and one that is pressed squashes. Volume stays the same
 * (scaleX × scaleY = 1), which is what makes it look solid rather than rubbery.
 * `amount` is the stretch, 0 = none.
 */
export function squashStretch(amount: number, max = 0.3): { x: number; y: number } {
  const k = clamp(amount, -max, max);
  return { x: 1 + k, y: 1 / (1 + k) };
}

/** Exaggeration: push a scale further from 1 than physics would, because small motion goes unnoticed on a phone. */
export function exaggerate(scale: number, factor = 1.4): number {
  return 1 + (scale - 1) * factor;
}

/**
 * Arcs: living things do not move in straight lines. A point `t` (0–1) along a
 * curved path from `from` to `to`; `bulge` pushes the middle sideways (negative = up).
 */
export function arcPoint(t: number, from: { x: number; y: number }, to: { x: number; y: number }, bulge: number): { x: number; y: number } {
  const u = clamp(t, 0, 1);
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  // The control point sits off the midpoint, perpendicular to the straight line.
  const cx = mx + (-dy / len) * bulge * 2;
  const cy = my + (dx / len) * bulge * 2;
  const a = (1 - u) * (1 - u);
  const b = 2 * (1 - u) * u;
  const c = u * u;
  return { x: a * from.x + b * cx + c * to.x, y: a * from.y + b * cy + c * to.y };
}

/** Sample an arc at evenly spaced stops, for turning into an interpolation. */
export function arcSamples(from: { x: number; y: number }, to: { x: number; y: number }, bulge: number, steps = 6): { t: number; x: number; y: number }[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return { t, ...arcPoint(t, from, to, bulge) };
  });
}

/** Spring settings. Follow through: the thing overshoots and then settles instead of stopping dead. */
export const SPRING = {
  /** Lively, visibly overshoots once. */ follow: { friction: 5, tension: 190 },
  /** Settles with a small bounce. */ settle: { friction: 7, tension: 160 },
  /** Barely overshoots; for large things. */ heavy: { friction: 9, tension: 130 },
} as const;

/** Anticipation: the small wind-up opposite to the move, as a scale (pressing in before springing out). */
export const ANTICIPATE_SCALE = 0.93;

/**
 * Peak–end rule: people remember the high point and the last moment of an
 * experience. The high points (a goal reached, every debt paid, every rupee
 * given a job) get a celebration; the last moment of an ordinary action gets a
 * short, kind closing line.
 */
export type PeakKind = 'goal-reached' | 'debts-cleared' | 'fully-planned';

export function goalReached(before: { saved: number; target: number }, after: { saved: number; target: number }): boolean {
  return after.target > 0 && after.saved >= after.target && !(before.saved >= before.target && before.target > 0);
}

export function fullyPlanned(unassignedBefore: number, unassignedAfter: number, income: number): boolean {
  return income > 0 && Math.abs(unassignedAfter) < 0.5 && Math.abs(unassignedBefore) >= 0.5;
}

/** The closing line after saving an entry: what the person most wants to know next. */
export function closingLine(input: { kind: 'income' | 'expense' | 'transfer'; budgetUsed?: number; budgetName?: string }): string {
  if (input.kind === 'income') return 'Added to your balance.';
  if (input.kind === 'transfer') return 'Moved between your accounts.';
  const u = input.budgetUsed;
  if (u === undefined || !input.budgetName) return 'Saved.';
  const pct = Math.round(u * 100);
  if (u >= 1) return `Saved. ${input.budgetName} is over its budget (${pct}%).`;
  if (u >= 0.85) return `Saved. ${input.budgetName} is at ${pct}% of its budget.`;
  return `Saved. ${input.budgetName} is at ${pct}% of its budget, on track.`;
}

/**
 * Von Restorff effect: the one thing that differs from the rest is the one
 * remembered, so only one item per list gets the standout treatment. Returns
 * the index of the item that deserves it (highest score above `threshold`), or -1.
 */
export function pickStandout(scores: number[], threshold = 0): number {
  let best = -1;
  let top = threshold;
  scores.forEach((s, i) => {
    if (s > top) {
      top = s;
      best = i;
    }
  });
  return best;
}

/**
 * Solid drawing: every shadow in the app comes from one light, above and slightly
 * to the left, so surfaces look like real objects at real heights.
 * Level 1 sits just above the page, 4 floats well above it.
 */
export function elevationFor(level: 1 | 2 | 3 | 4, dark = false): { offsetX: number; offsetY: number; radius: number; opacity: number; elevation: number } {
  const l = level;
  return {
    offsetX: -l * 0.5,
    offsetY: l * 2.5,
    radius: l * 4 + 2,
    opacity: (0.08 + l * 0.04) * (dark ? 2 : 1),
    elevation: l * 3,
  };
}
