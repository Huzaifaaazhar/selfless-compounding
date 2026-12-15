import { useColorScheme } from 'react-native';
import { useStore } from '@/state/store';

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
}

const light: Palette = {
  bg: '#F4F6F5',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2F0',
  border: '#E1E6E3',
  text: '#121815',
  textMuted: '#5A6660',
  textFaint: '#8A958F',
  primary: '#1F7A4D',
  primaryText: '#FFFFFF',
  primarySoft: '#DDEFE5',
  income: '#1F8F55',
  expense: '#D2473B',
  warn: '#C98712',
  danger: '#C8372D',
  good: '#1F8F55',
  info: '#2F6FBF',
  track: '#E4E9E6',
  overlay: 'rgba(0,0,0,0.4)',
  onPrimarySoft: 'rgba(255,255,255,0.16)',
};

const dark: Palette = {
  bg: '#0E1311',
  surface: '#171E1B',
  surfaceAlt: '#1F2824',
  border: '#2A3430',
  text: '#EEF3F0',
  textMuted: '#A4B0AA',
  textFaint: '#76827C',
  primary: '#3DBA7A',
  primaryText: '#06140D',
  primarySoft: '#173728',
  income: '#4CC98A',
  expense: '#F07468',
  warn: '#E8B34A',
  danger: '#F07468',
  good: '#4CC98A',
  info: '#6EA8F0',
  track: '#26302C',
  overlay: 'rgba(0,0,0,0.6)',
  onPrimarySoft: 'rgba(0,0,0,0.14)',
};

export function useTheme(): { c: Palette; dark: boolean } {
  const scheme = useColorScheme();
  const pref = useStore((s) => s.data.settings.theme);
  const isDark = pref === 'system' ? scheme === 'dark' : pref === 'dark';
  return { c: isDark ? dark : light, dark: isDark };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };
