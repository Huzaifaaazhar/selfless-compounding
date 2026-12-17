import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { formatMoney } from '@/lib/money';
import { netWorth } from '@/lib/tracking';
import { useAccounts, useData, useRates } from '@/state/derived';
import { Card, ListRow, ProgressBar, Row, Screen, SectionHeader, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function NetWorthScreen() {
  const { c } = useTheme();
  const data = useData();
  const rates = useRates();
  const { balances } = useAccounts();
  const base = data.settings.baseCurrency;
  const nw = useMemo(() => netWorth(data, balances, rates), [data, balances, rates]);
  const total = nw.totalAssets + nw.totalLiabilities;
  const positive = nw.net >= 0;

  const line = (icon: string, title: string, sub: string, amount: number, color: string, href: string) => (
    <ListRow icon={icon} iconColor={color} title={title} subtitle={sub} right={<T v="money">{formatMoney(amount, base)}</T>} onPress={() => router.push(href as never)} chevron />
  );

  return (
    <Screen title="Net worth" subtitle="Everything you have minus everything you owe">
      <Card style={{ gap: space.md }}>
        <T v="small" muted>
          Your net worth
        </T>
        <T v="h1" color={positive ? undefined : c.danger}>
          {formatMoney(nw.net, base)}
        </T>
        {total > 0 ? (
          <View style={{ gap: 6 }}>
            <ProgressBar value={nw.totalAssets / total} color={c.income} />
            <Row between>
              <T v="small" color={c.income}>
                Have {formatMoney(nw.totalAssets, base, { compact: true })}
              </T>
              <T v="small" color={nw.totalLiabilities ? c.danger : c.textMuted}>
                Owe {formatMoney(nw.totalLiabilities, base, { compact: true })}
              </T>
            </Row>
          </View>
        ) : null}
        {nw.missing.length ? (
          <T v="small" color={c.warn}>
            No exchange rate for {nw.missing.join(', ')} yet, so those amounts are left out. Set your own on the Exchange rates screen.
          </T>
        ) : null}
      </Card>

      <SectionHeader title="What you have" />
      <Card style={{ paddingVertical: space.sm }}>
        {line('wallet-outline', 'Accounts', 'Cash, banks and wallets', nw.assets.accounts, c.primary, '/accounts')}
        {line('trending-up', 'Investments', 'Funds, shares, gold and more', nw.assets.investments, c.primary, '/investments')}
        {line('hand-coin-outline', 'Lent to others', 'Still to come back to you', nw.assets.lent, c.primary, '/loans')}
        {line('account-group-outline', 'Committees', 'Paid in and not yet received', nw.assets.committees, c.primary, '/committees')}
      </Card>

      <SectionHeader title="What you owe" />
      <Card style={{ paddingVertical: space.sm }}>
        {line('credit-card-outline', 'Credit cards', 'Current balances', nw.liabilities.cards, c.warn, '/cards')}
        {line('arrow-bottom-left', 'Borrowed', 'Still to pay back', nw.liabilities.borrowed, c.warn, '/loans')}
        {nw.liabilities.committees > 0 ? line('account-group-outline', 'Committees', 'Pot received, instalments left', nw.liabilities.committees, c.warn, '/committees') : null}
        {nw.liabilities.negativeAccounts > 0 ? line('wallet-outline', 'Overdrawn accounts', 'Balance below zero', nw.liabilities.negativeAccounts, c.warn, '/accounts') : null}
      </Card>
      <T v="small" faint style={{ marginBottom: 40 }}>
        Everything is converted to {base} with the rates on this phone. Property and other assets count once you add them as an investment with a value. Pick an account when you
        lend, invest or pay a committee so your balances stay right; with no account, the money still shows in its original account.
      </T>
    </Screen>
  );
}
