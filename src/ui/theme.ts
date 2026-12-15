import { useColorScheme } from 'react-native';
import { useStore } from '@/state/store';
import { elevationFor } from '@/lib/motion';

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
}

const light: Palette = {
  bg: '#EEF1F7',
  surface: '#FFFFFF',
  surfaceAlt: '#E2E7F3',
  border: '#D8DEEC',
  text: '#0F1430',
  textMuted: '#566079',
  textFaint: '#8790A8',
  primary: '#2236C4',
  primaryText: '#FFFFFF',
  primarySoft: '#DFE4FB',
  income: '#0E8F57',
  expense: '#D8432F',
  warn: '#B97A00',
  danger: '#C73A2A',
  good: '#0E8F57',
  info: '#2F6FBF',
  track: '#DCE1EE',
  overlay: 'rgba(8,10,30,0.42)',
  onPrimarySoft: 'rgba(255,255,255,0.18)',
  accent: '#F5B800',
  accentText: '#2A1F00',
};

const dark: Palette = {
  bg: '#0B0E1E',
  surface: '#141934',
  surfaceAlt: '#1D2347',
  border: '#272E58',
  text: '#EDF0FF',
  textMuted: '#A3ABCB',
  textFaint: '#6F78A0',
  primary: '#8796FF',
  primaryText: '#0B0E1E',
  primarySoft: '#1E2657',
  income: '#3DD598',
  expense: '#FF7A66',
  warn: '#E8B34A',
  danger: '#FF7A66',
  good: '#3DD598',
  info: '#7DB0FF',
  track: '#262D57',
  overlay: 'rgba(0,0,0,0.62)',
  onPrimarySoft: 'rgba(11,14,30,0.16)',
  accent: '#F5B800',
  accentText: '#2A1F00',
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
    shadowColor: '#0F1430',
    shadowOpacity: e.opacity,
    shadowRadius: e.radius,
    shadowOffset: { width: e.offsetX, height: e.offsetY },
    elevation: e.elevation,
  } as const;
}
