import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { MorphIcon } from '@/ui/motion';
import { ThemeToggle } from '@/ui/ThemeToggle';
import { useTheme } from '@/ui/theme';

/** Filled when selected, outline when not: the icon crossfades (with a little blur) instead of snapping. */
const tabIcon = (on: string, off: string) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <MorphIcon name={focused ? on : off} size={26} color={String(color)} />;
  };

export default function TabLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textFaint,
        // Fitts: a taller bar gives every tab a thumb-sized target.
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, height: 66, paddingTop: 6, paddingBottom: 8 },
        tabBarItemStyle: { minHeight: 52 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        headerRight: () => <ThemeToggle />,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: tabIcon('view-dashboard', 'view-dashboard-outline') }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: tabIcon('text-box', 'text-box-outline') }} />
      <Tabs.Screen name="split" options={{ title: 'Split', tabBarIcon: tabIcon('account-group', 'account-group-outline') }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: tabIcon('bullseye-arrow', 'bullseye') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('dots-horizontal-circle', 'dots-horizontal-circle-outline') }} />
    </Tabs>
  );
}
