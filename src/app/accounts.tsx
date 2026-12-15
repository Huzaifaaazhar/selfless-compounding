import { router } from 'expo-router';
import { totalInBase } from '@/lib/ledger';
import { formatMoney } from '@/lib/money';
import { useAccounts, useData, useRates } from '@/state/derived';
import { Button, Card, ListRow, Money, Row, Screen, T } from '@/ui/components';
import { Pulse } from '@/ui/motion';
import { accountIcon } from '@/ui/pickers';
import { space } from '@/ui/theme';

export default function AccountsScreen() {
  const data = useData();
  const rates = useRates();
  const { accounts, balances } = useAccounts();
  const total = totalInBase(balances, data, rates);
  return (
    <Screen title="Accounts" footer={<Button title="Add account" icon="plus" onPress={() => router.push('/account')} />}>
      <Card>
        <T v="small" muted>
          Total across accounts
        </T>
        <T v="h1">{formatMoney(total.total, data.settings.baseCurrency)}</T>
      </Card>
      <Card style={{ paddingVertical: space.sm }}>
        {accounts.map((a) => (
          <Pulse key={a.id} id={`account:${a.id}`}>
            <ListRow
              icon={accountIcon(a.type)}
              iconColor={a.color}
              title={a.name + (a.archived ? ' (archived)' : '')}
              subtitle={`${a.type} · ${a.currency}`}
              right={
                <Row>
                  <Money amount={balances.get(a.id) ?? 0} currency={a.currency} kind="auto" />
                </Row>
              }
              chevron
              onPress={() => router.push({ pathname: '/account', params: { id: a.id } })}
            />
          </Pulse>
        ))}
      </Card>
      <T v="small" faint>
        Balances = opening balance + income − expenses ± transfers, split payments and settlements.
      </T>
    </Screen>
  );
}
