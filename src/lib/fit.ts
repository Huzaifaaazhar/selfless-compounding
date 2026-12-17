/**
 * Step a font size down for long text, so a figure fits its box on every platform.
 * `adjustsFontSizeToFit` does nothing on web and is unreliable on some Android phones, so the
 * size is worked out from how many characters there are instead of waiting to measure them.
 *
 * Text up to `comfortable` characters keeps the full size; each extra character shrinks it in
 * proportion, never below `floor` of the full size.
 */
export function fitFontSize(base: number, length: number, comfortable: number, floor = 0.6): number {
  if (length <= comfortable || comfortable <= 0) return base;
  return Math.round(base * Math.max(floor, comfortable / length) * 2) / 2;
}

/**
 * The largest font size (up to `base`, down to `min`) at which `chars` characters fit in `width`
 * points, given that an average character is about `em` of the font size wide. Use it once the
 * box has been measured. A width of 0 (not measured yet) gives a safe middle size.
 */
export function fitToWidth(base: number, chars: number, width: number, em = 0.64, min = 10): number {
  if (chars <= 0) return base;
  if (width <= 0) return Math.max(min, Math.round(base * 0.85 * 2) / 2);
  const size = width / (chars * em);
  return Math.round(Math.min(base, Math.max(min, size)) * 2) / 2;
}
