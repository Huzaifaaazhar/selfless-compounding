import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useStore } from '@/state/store';
import { closeDrawer, PillTabBar, PushDrawer, TabbedContext, useKeyboardChrome, type DrawerItem } from '@/ui/chrome';
import { MorphIcon, Press } from '@/ui/motion';
import { font, space, useTheme } from '@/ui/theme';

/** Everything that is not one of the five main places lives in the drawer. */
const DRAWER: DrawerItem[] = [
  { icon: 'wallet-outline', label: 'Accounts', href: '/accounts', section: 'Money' },
  { icon: 'scale-balance', label: 'Net worth', href: '/networth' },
  { icon: 'credit-card-outline', label: 'Credit cards', href: '/cards' },
  { icon: 'hand-coin-outline', label: 'Loans & debts', href: '/loans' },
  { icon: 'trending-up', label: 'Investments', href: '/investments' },
  { icon: 'account-group-outline', label: 'Committees', href: '/committees' },
  { icon: 'shape-outline', label: 'Categories', href: '/categories', section: 'Spending' },
  { icon: 'credit-card-clock-outline', label: 'Subscriptions', href: '/subscriptions' },
  { icon: 'repeat', label: 'Recurring', href: '/recurring' },
  { icon: 'chart-donut', label: 'Salary split', href: '/allocation', section: 'Planning' },
  { icon: 'flag-checkered', label: 'Year plan & goals', href: '/year-plan' },
  { icon: 'table-edit', label: 'Year budget grid', href: '/year-budget' },
  { icon: 'lightbulb-on-outline', label: 'Money tips', href: '/tips' },
  { icon: 'bell-outline', label: 'Reminders', href: '/reminders', section: 'App' },
  { icon: 'lock-outline', label: 'App lock', href: '/app-lock' },
  { icon: 'google-drive', label: 'Backup & sync', href: '/sync' },
  { icon: 'currency-usd', label: 'Exchange rates', href: '/rates' },
  { icon: 'shield-lock-outline', label: 'How your data is handled', href: '/privacy' },
];

function ThemeRow() {
  const { dark } = useTheme();
  const updateSettings = useStore((s) => s.updateSettings);
  const ink = dark ? '#EAF0F8' : '#FFFFFF';
  return (
    <Press
      accessibilityRole="button"
      onPress={() => updateSettings({ theme: dark ? 'light' : 'dark' })}
      scaleTo={0.97}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, marginTop: space.lg }}
    >
      <MorphIcon name={dark ? 'weather-night' : 'weather-sunny'} size={22} color={ink} />
      <Text style={{ color: ink, fontFamily: font.display, fontSize: 21, letterSpacing: -0.4 }}>{dark ? 'Dark' : 'Light'}</Text>
    </Press>
  );
}

export default function TabLayout() {
  const { c } = useTheme();
  useKeyboardChrome();
  return (
    <TabbedContext.Provider value>
      <PushDrawer items={DRAWER} footer={<ThemeRow />}>
        <Tabs
          tabBar={(props) => <PillTabBar {...props} />}
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
          screenListeners={{ tabPress: () => closeDrawer() }}
        >
          <Tabs.Screen name="index" options={{ title: 'Home' }} />
          <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
          <Tabs.Screen name="split" options={{ title: 'Split' }} />
          <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
          <Tabs.Screen name="more" options={{ title: 'Settings' }} />
        </Tabs>
      </PushDrawer>
    </TabbedContext.Provider>
  );
}
