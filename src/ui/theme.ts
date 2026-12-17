import { useColorScheme } from 'react-native';
import { useStore } from '@/state/store';
import { elevationFor } from '@/lib/motion';
import { onColor } from '@/lib/palette';

export { onColor };

export interface Palette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  income: string;
  expense: string;
  warn: string;
  danger: string;
  good: string;
  info: string;
  track: string;
  overlay: string;
  /** A faint wash for chips that sit on the solid primary colour. */
  onPrimarySoft: string;
  /** The one live highlight: the "thread" in the ledger binding. Used sparingly. */
  accent: string;
  accentText: string;
  /** The hard edge under a raised button: the darker colour you see below its face. */
  primaryEdge: string;
  accentEdge: string;
  dangerEdge: string;
  /** Text on a danger-coloured button. */
  dangerText: string;
}

/**
 * Navy is the main colour, teal means money in and good news, gold is the one
 * bright highlight, and a cool grey keeps the surfaces calm. Reds are only for
 * spending that went wrong. See src/lib/palette.ts.
 */
const light: Palette = {
  bg: '#EFF2F6',
  surface: '#FFFFFF',
  surfaceAlt: '#E4E8EE',
  border: '#D1D5DB',
  text: '#0B2D5B',
  textMuted: '#4D6183',
  textFaint: '#8591A5',
  primary: '#0B2D5B',
  primaryText: '#FFFFFF',
  primarySoft: '#DCE4EF',
  income: '#0B8379',
  expense: '#C4503C',
  warn: '#8F6F0A',
  danger: '#BE4433',
  good: '#0B8379',
  info: '#4A6A94',
  track: '#DDE2EA',
  overlay: 'rgba(6,22,46,0.45)',
  onPrimarySoft: 'rgba(255,255,255,0.16)',
  accent: '#D4AF37',
  accentText: '#0B2D5B',
  primaryEdge: '#041A3A',
  accentEdge: '#9A7C1C',
  dangerEdge: '#86291D',
  dangerText: '#FFFFFF',
};

const dark: Palette = {
  bg: '#071A36',
  surface: '#0E2549',
  surfaceAlt: '#163258',
  border: '#234270',
  text: '#EAF0F8',
  textMuted: '#A3B3CB',
  textFaint: '#6F82A0',
  primary: '#2BB7A8',
  primaryText: '#04162E',
  primarySoft: '#10395A',
  income: '#3FD0BC',
  expense: '#FF8A78',
  warn: '#E6C45A',
  danger: '#FF8A78',
  good: '#3FD0BC',
  info: '#8FB0DB',
  track: '#1B3A66',
  overlay: 'rgba(0,6,18,0.66)',
  onPrimarySoft: 'rgba(4,22,46,0.14)',
  accent: '#D4AF37',
  accentText: '#0B2D5B',
  primaryEdge: '#157A70',
  accentEdge: '#8F7219',
  dangerEdge: '#B1473A',
  dangerText: '#2A0A05',
};

export function useTheme(): { c: Palette; dark: boolean } {
  const scheme = useColorScheme();
  const pref = useStore((s) => s.data.settings.theme);
  const isDark = pref === 'system' ? scheme === 'dark' : pref === 'dark';
  return { c: isDark ? dark : light, dark: isDark };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
/** Different jobs get different shapes: chrome is round, sheets are soft, the note has crisp corners. */
export const radius = { sm: 8, md: 14, lg: 20, xl: 28, note: 12, pill: 999 };

/** Bundled, so it works with no internet. Titles and figures use the display face; body text stays the system font. */
export const font = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  displayMedium: 'BricolageGrotesque_600SemiBold',
} as const;

/**
 * Solid drawing: one light for the whole app (above, a touch to the left), so
 * every raised surface casts its shadow the same way. Spread into a style.
 */
export function elevation(level: 1 | 2 | 3 | 4, dark: boolean) {
  const e = elevationFor(level, dark);
  return {
    shadowColor: '#06162E',
    shadowOpacity: e.opacity,
    shadowRadius: e.radius,
    shadowOffset: { width: e.offsetX, height: e.offsetY },
    elevation: e.elevation,
  } as const;
}
