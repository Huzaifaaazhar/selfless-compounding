import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { cardStatuses, utilizationTone } from '@/lib/tracking';
import { useAccounts, useData } from '@/state/derived';
import { Button, Card, Empty, ListRow, ProgressBar, Row, Screen, SectionHeader, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function CardsScreen() {
  const { c } = useTheme();
  const data = useData();
  const { balances } = useAccounts();
  const cards = useMemo(() => cardStatuses(data, balances), [data, balances]);
  const tone = (u?: number) => {
    const t = utilizationTone(u);
    return t === 'good' ? c.income : t === 'warn' ? c.warn : t === 'bad' ? c.danger : c.primary;
  };

  return (
    <Screen title="Credit cards" subtitle="What you owe and when it is due">
      {cards.length === 0 ? (
        <Card>
          <Empty
            icon="credit-card-outline"
            title="No credit cards yet"
            body="Add an account of type Card. Give it a limit and a due day to see how much you are using and get a reminder before it is due."
            action="Add a card"
            onAction={() => router.push('/account')}
          />
        </Card>
      ) : (
        <>
          {cards.map((s) => {
            const a = s.account;
            const col = tone(s.utilization);
            const due = s.daysToDue;
            return (
              <Card key={a.id} onPress={() => router.push({ pathname: '/account', params: { id: a.id } })} style={{ gap: space.md }}>
                <Row between style={{ alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <T v="h3">{a.name}</T>
                    <T v="small" muted>
                      {s.owed > 0 ? 'You owe' : 'Nothing owed'}
                    </T>
                    <T v="h1" color={s.owed > 0 ? undefined : c.income}>
                      {formatMoney(s.owed, a.currency)}
                    </T>
                  </View>
                  {due != null && s.owed > 0 ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <T v="small" muted>
                        Payment due
                      </T>
                      <T v="h3" color={due <= 3 ? c.danger : undefined}>
                        {due === 0 ? 'Today' : due === 1 ? 'Tomorrow' : `in ${due} days`}
                      </T>
                      <T v="small" faint>
                        {friendlyDate(s.nextDueDate!)}
                      </T>
                    </View>
                  ) : null}
                </Row>
                {s.limit != null ? (
                  <View style={{ gap: 6 }}>
                    <ProgressBar value={Math.min(1, s.utilization ?? 0)} color={col} />
                    <Row between>
                      <T v="small" color={col}>
                        {Math.round((s.utilization ?? 0) * 100)}% of your limit
                      </T>
                      <T v="small" muted>
                        {formatMoney(s.available ?? 0, a.currency)} available
                      </T>
                    </Row>
                  </View>
                ) : (
                  <T v="small" faint>
                    Add a credit limit to see how much you are using.
                  </T>
                )}
                {s.nextStatementDate ? (
                  <T v="small" faint>
                    Statement closes {friendlyDate(s.nextStatementDate)}
                  </T>
                ) : null}
              </Card>
            );
          })}
          <SectionHeader title="Paying it off" />
          <Card style={{ paddingVertical: space.sm }}>
            <ListRow icon="swap-horizontal" title="Pay a card from an account" subtitle="Record a transfer from your bank to the card" onPress={() => router.push({ pathname: '/transaction', params: { kind: 'transfer' } })} chevron />
          </Card>
          <T v="small" faint>
            Under 30% of your limit is healthy; over 70% can hurt your credit score. Expenses you record on a card raise what you owe, and a transfer into it pays it down.
          </T>
          <Button title="Add another card" kind="ghost" icon="credit-card-plus" onPress={() => router.push('/account')} style={{ alignSelf: 'flex-start', marginBottom: 40 }} />
        </>
      )}
    </Screen>
  );
}
