import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useStore } from '@/state/store';
import { useTheme } from '@/ui/theme';

export default function RootLayout() {
  const ready = useStore((s) => s.ready);
  const init = useStore((s) => s.init);
  const onboarded = useStore((s) => s.data.settings.onboarded);
  const { c, dark } = useTheme();

  useEffect(() => {
    init();
  }, [init]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  const modal = { presentation: 'modal' as const };

  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="transaction" options={{ ...modal, title: 'Entry' }} />
          <Stack.Screen name="split-bill" options={{ ...modal, title: 'Split a bill' }} />
          <Stack.Screen name="settle" options={{ ...modal, title: 'Settle up' }} />
          <Stack.Screen name="person" options={{ title: 'Friend' }} />
          <Stack.Screen name="group" options={{ title: 'Group' }} />
          <Stack.Screen name="accounts" options={{ title: 'Accounts' }} />
          <Stack.Screen name="account" options={{ ...modal, title: 'Account' }} />
          <Stack.Screen name="categories" options={{ title: 'Categories' }} />
          <Stack.Screen name="category" options={{ ...modal, title: 'Category' }} />
          <Stack.Screen name="budget" options={{ ...modal, title: 'Budget' }} />
          <Stack.Screen name="goal" options={{ ...modal, title: 'Goal' }} />
          <Stack.Screen name="recurring" options={{ title: 'Recurring' }} />
          <Stack.Screen name="recurring-edit" options={{ ...modal, title: 'Recurring entry' }} />
          <Stack.Screen name="sync" options={{ title: 'Backup & sync' }} />
          <Stack.Screen name="privacy" options={{ title: 'Privacy' }} />
          <Stack.Screen name="tips" options={{ title: 'Money tips' }} />
          <Stack.Screen name="allocation" options={{ title: 'Salary split' }} />
          <Stack.Screen name="bucket" options={{ ...modal, title: 'Bucket' }} />
          <Stack.Screen name="year-plan" options={{ title: 'Year plan' }} />
          <Stack.Screen name="year-budget" options={{ title: 'Year budget' }} />
          <Stack.Screen name="plan-line" options={{ ...modal, title: 'Expense' }} />
          <Stack.Screen name="rates" options={{ title: 'Exchange rates' }} />
          <Stack.Screen name="subscriptions" options={{ title: 'Subscriptions' }} />
          <Stack.Screen name="subscription" options={{ ...modal, title: 'Subscription' }} />
        </Stack.Protected>
      </Stack>
    </SafeAreaProvider>
  );
}
