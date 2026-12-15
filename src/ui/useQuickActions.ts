import { router } from 'expo-router';
import { useMemo } from 'react';
import { quickActionOrder, type QuickActionId } from '@/lib/frequency';
import { useData } from '@/state/derived';
import type { FabAction } from './ExpandingFab';

/** The add-menu: five actions, the one this person uses most closest to the thumb. */
export function useQuickActions(): FabAction[] {
  const data = useData();
  return useMemo(() => {
    const defs: Record<QuickActionId, FabAction> = {
      expense: { id: 'expense', icon: 'cash-minus', label: 'Add expense', onPress: () => router.push('/transaction') },
      income: { id: 'income', icon: 'cash-plus', label: 'Add income', onPress: () => router.push({ pathname: '/transaction', params: { kind: 'income' } }) },
      split: { id: 'split', icon: 'account-group', label: 'Split a bill', onPress: () => router.push('/split-bill') },
      scan: { id: 'scan', icon: 'receipt-text-check', label: 'Scan a receipt', onPress: () => router.push({ pathname: '/transaction', params: { scan: '1' } }) },
      transfer: { id: 'transfer', icon: 'swap-horizontal', label: 'Transfer', onPress: () => router.push({ pathname: '/transaction', params: { kind: 'transfer' } }) },
    };
    return quickActionOrder(data).map((id) => defs[id]);
  }, [data]);
}
