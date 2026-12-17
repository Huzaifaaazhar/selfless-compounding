/**
 * The app's colours. The brand is four colours: navy, teal, gold and a soft
 * grey. Category and bucket colours are muted companions chosen to sit with
 * them, so charts read as one family instead of a rainbow. No bright blue.
 */
import type { AppData } from './types';

export const BRAND = {
  navy: '#0B2D5B',
  teal: '#0D9488',
  gold: '#D4AF37',
  grey: '#D1D5DB',
} as const;

/** Muted companions for categories, accounts and buckets. */
export const TONE = {
  teal: '#0D9488',
  gold: '#D4AF37',
  steel: '#3C6595',
  coral: '#D2654A',
  brick: '#B94A3B',
  sage: '#5E9B6B',
  slate: '#6E7F96',
  sand: '#A9854F',
  jade: '#2E9C85',
  plum: '#7D5E8C',
  orchid: '#97699F',
  clay: '#C27C5B',
  sky: '#4DA6B8',
  rose: '#B8657F',
  mauve: '#C75D6F',
  peach: '#D9805A',
  stone: '#9AA3AF',
  graphite: '#7B8794',
  dusk: '#6F7794',
  bronze: '#B8923A',
} as const;

/** The colours offered when you pick one for a category, account or bucket. */
export const PICKER_COLORS: string[] = [TONE.teal, TONE.steel, TONE.gold, TONE.coral, TONE.sage, TONE.plum, TONE.sky, TONE.rose, TONE.sand, TONE.slate, TONE.brick, TONE.stone];

/** Earlier versions used a brighter set. Anything still wearing one of those is moved to its new companion. */
const LEGACY: Record<string, string> = {
  '#e8833a': TONE.coral,
  '#3a86e8': TONE.steel,
  '#d64545': TONE.brick,
  '#2ba89a': TONE.teal,
  '#8e5be8': TONE.plum,
  '#e8c13a': TONE.gold,
  '#8a6e4b': TONE.sand,
  '#5b6c8a': TONE.slate,
  '#e85a8b': TONE.rose,
  '#c25be8': TONE.orchid,
  '#e89a5b': TONE.clay,
  '#4b8a5b': TONE.sage,
  '#e84a5f': TONE.mauve,
  '#e86a3a': TONE.peach,
  '#3ab0e8': TONE.sky,
  '#7a7a7a': TONE.graphite,
  '#2e9e5b': TONE.jade,
  '#6a6a9a': TONE.dusk,
  '#9a9a9a': TONE.stone,
  '#9aa5a0': TONE.stone,
  '#2f6fbf': TONE.steel,
  '#c98712': TONE.bronze,
};

export function modernColor(color: string): string {
  return LEGACY[color.toLowerCase()] ?? color;
}

/** Re-colour old default colours. Returns the same object when nothing needs changing. */
export function recolorLegacy(data: AppData): AppData {
  let changed = false;
  const fix = <T extends { color?: string }>(items: T[] | undefined): T[] | undefined => {
    if (!items) return items;
    let any = false;
    const out = items.map((x) => {
      if (!x.color) return x;
      const next = modernColor(x.color);
      if (next === x.color) return x;
      any = true;
      return { ...x, color: next };
    });
    if (any) changed = true;
    return any ? out : items;
  };
  const categories = fix(data.categories) ?? data.categories;
  const accounts = fix(data.accounts) ?? data.accounts;
  const buckets = data.allocation ? fix(data.allocation.buckets) : undefined;
  if (!changed) return data;
  return { ...data, categories, accounts, allocation: data.allocation && buckets ? { ...data.allocation, buckets } : data.allocation };
}

/** Dark ink on a light colour and white on a dark one, so a label is always readable on a swatch. */
export function onColor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#FFFFFF';
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return lum > 0.3 ? '#0B2D5B' : '#FFFFFF';
}
