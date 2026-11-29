import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Icon } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function TabLayout() {
  const { c } = useTheme();
  const icon = (name: string) =>
    function TabIcon({ color }: { color: ColorValue }) {
      return <Icon name={name} size={24} color={String(color)} />;
    };
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textFaint,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('view-dashboard') }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: icon('format-list-bulleted') }} />
      <Tabs.Screen name="split" options={{ title: 'Split', tabBarIcon: icon('account-group') }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: icon('target') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('dots-horizontal') }} />
    </Tabs>
  );
}
