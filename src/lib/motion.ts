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
