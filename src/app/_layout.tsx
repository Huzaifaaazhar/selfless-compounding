import { BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold, useFonts } from '@expo-google-fonts/bricolage-grotesque';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useBackgroundSync } from '@/state/background';
import { useDevice } from '@/state/device';
import { useLock } from '@/state/lock';
import { useReminderScheduler } from '@/state/reminders';
import { useStore } from '@/state/store';
import { LockGate } from '@/ui/LockScreen';
import { Celebration, Toast } from '@/ui/motion';
import { useTheme } from '@/ui/theme';

export default function RootLayout() {
  const ready = useStore((s) => s.ready);
  const init = useStore((s) => s.init);
  const onboarded = useStore((s) => s.data.settings.onboarded);
  const { c, dark } = useTheme();
  // The display font ships inside the app, so this never waits on the network.
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });

  useEffect(() => {
    // The lock is read first, so nothing of the app shows before it has decided whether to ask for a PIN.
    useLock.getState().init().catch(() => {});
    useDevice.getState().load().catch(() => {});
    init();
  }, [init]);
  useReminderScheduler();
  useBackgroundSync();

  if (!ready || (!fontsLoaded && !fontError)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator color={c.primary} />
        <LockGate />
      </View>
    );
  }

  const modal = { presentation: 'modal' as const, animation: 'slide_from_bottom' as const };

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
          // Swipe back from anywhere on iOS; other platforms use the same gesture drawn in `Screen`.
          fullScreenGestureEnabled: true,
          animation: 'slide_from_right',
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
          <Stack.Screen name="person" options={{ headerShown: false }} />
          <Stack.Screen name="group" options={{ headerShown: false }} />
          <Stack.Screen name="accounts" options={{ headerShown: false }} />
          <Stack.Screen name="account" options={{ ...modal, title: 'Account' }} />
          <Stack.Screen name="categories" options={{ headerShown: false }} />
          <Stack.Screen name="category" options={{ ...modal, title: 'Category' }} />
          <Stack.Screen name="budget" options={{ ...modal, title: 'Budget' }} />
          <Stack.Screen name="goal" options={{ ...modal, title: 'Goal' }} />
          <Stack.Screen name="recurring" options={{ headerShown: false }} />
          <Stack.Screen name="recurring-edit" options={{ ...modal, title: 'Recurring entry' }} />
          <Stack.Screen name="sync" options={{ headerShown: false }} />
          <Stack.Screen name="privacy" options={{ headerShown: false }} />
          <Stack.Screen name="app-lock" options={{ headerShown: false }} />
          <Stack.Screen name="tips" options={{ headerShown: false }} />
          <Stack.Screen name="allocation" options={{ headerShown: false }} />
          <Stack.Screen name="bucket" options={{ ...modal, title: 'Bucket' }} />
          <Stack.Screen name="year-plan" options={{ headerShown: false }} />
          <Stack.Screen name="year-budget" options={{ headerShown: false }} />
          <Stack.Screen name="plan-line" options={{ ...modal, title: 'Expense' }} />
          <Stack.Screen name="rates" options={{ headerShown: false }} />
          <Stack.Screen name="subscriptions" options={{ headerShown: false }} />
          <Stack.Screen name="subscription" options={{ ...modal, title: 'Subscription' }} />
          <Stack.Screen name="networth" options={{ headerShown: false }} />
          <Stack.Screen name="cards" options={{ headerShown: false }} />
          <Stack.Screen name="loans" options={{ headerShown: false }} />
          <Stack.Screen name="loan" options={{ ...modal, title: 'Loan' }} />
          <Stack.Screen name="investments" options={{ headerShown: false }} />
          <Stack.Screen name="investment" options={{ ...modal, title: 'Investment' }} />
          <Stack.Screen name="committees" options={{ headerShown: false }} />
          <Stack.Screen name="committee" options={{ ...modal, title: 'Committee' }} />
          <Stack.Screen name="reminders" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {/* Peak–end rule: the confetti for a high point and the closing line after an action. */}
      <Celebration />
      <Toast />
      {/* The app lock sits above everything, including sheets and the confetti. */}
      <LockGate />
    </SafeAreaProvider>
  );
}
