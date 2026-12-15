import { useStore } from '@/state/store';
import { IconButton } from './components';
import * as feedback from './haptics';
import { useTheme } from './theme';

/** Sun ⇄ moon. The icon crossfades with a blur; light is the default. */
export function ThemeToggle() {
  const { dark } = useTheme();
  const updateSettings = useStore((s) => s.updateSettings);
  return (
    <IconButton
      icon={dark ? 'weather-night' : 'weather-sunny'}
      label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onPress={() => {
        feedback.tap();
        updateSettings({ theme: dark ? 'light' : 'dark' });
      }}
    />
  );
}
