import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { convert, formatMoney } from '@/lib/money';
import { allLoanStatuses } from '@/lib/tracking';
import { useData, useRates } from '@/state/derived';
import { Card, Empty, Fab, ListRow, ProgressBar, Row, Screen, SectionHeader, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function LoansScreen() {
  const { c } = useTheme();
  const data = useData();
  const rates = useRates();
  const base = data.settings.baseCurrency;
  const all = useMemo(() => allLoanStatuses(data), [data]);
  const open = all.filter((s) => !s.settled);
  const done = all.filter((s) => s.settled);

  const total = (dir: 'lent' | 'borrowed') => open.filter((s) => s.loan.direction === dir).reduce((a, s) => a + (convert(s.outstanding, s.loan.currency, base, rates) ?? 0), 0);
  const owedToMe = total('lent');
  const iOwe = total('borrowed');

  const row = (s: (typeof all)[number]) => {
    const l = s.loan;
    const lent = l.direction === 'lent';
    const due = s.daysToDue;
    const dueText = s.settled
      ? 'Settled'
      : due == null
        ? `Since ${friendlyDate(l.date)}`
        : due < 0
          ? `Overdue by ${-due} day${-due === 1 ? '' : 's'}`
          : due === 0
            ? 'Due today'
            : `Due ${friendlyDate(l.dueDate!)}`;
    return (
      <View key={l.id}>
        <ListRow
          icon={lent ? 'arrow-top-right' : 'arrow-bottom-left'}
          iconColor={s.settled ? c.textFaint : lent ? c.income : c.warn}
          title={l.name ? `${l.name} · ${l.who}` : l.who}
          subtitle={dueText}
          right={
            <View style={{ alignItems: 'flex-end' }}>
              <T v="money" color={s.settled ? c.textFaint : due != null && due < 0 ? c.danger : undefined}>
                {formatMoney(s.settled ? l.principal : s.outstanding, l.currency)}
              </T>
              <T v="small" faint>
                {s.settled ? 'repaid' : lent ? 'owed to you' : 'you owe'}
              </T>
            </View>
          }
          onPress={() => router.push({ pathname: '/loan', params: { id: l.id } })}
        />
        {!s.settled && s.paid > 0 ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            <ProgressBar value={s.progress} color={lent ? c.income : c.warn} height={6} />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen title="Loans & debts" subtitle="Money you lent and money you owe">
        <Card>
          <View>
            <T v="small" muted>
              Owed to you
            </T>
            <T v="h1" color={c.income} numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(owedToMe, base)}
            </T>
          </View>
          <Row between>
            <T v="body" muted>
              You owe
            </T>
            <T v="h3" color={iOwe ? c.warn : undefined}>
              {formatMoney(iOwe, base)}
            </T>
          </Row>
        </Card>

        {all.length === 0 ? (
          <Card>
            <Empty
              icon="hand-coin-outline"
              title="No loans yet"
              body="Record money you lent to a friend or borrowed from a bank. Add each repayment as it happens and see what is left."
              action="Add a loan"
              onAction={() => router.push('/loan')}
            />
          </Card>
        ) : null}
        {open.length ? (
          <>
            <SectionHeader title="Open" />
            <Card style={{ paddingVertical: space.sm }}>{open.map(row)}</Card>
          </>
        ) : null}
        {done.length ? (
          <>
            <SectionHeader title="Settled" />
            <Card style={{ paddingVertical: space.sm }}>{done.map(row)}</Card>
          </>
        ) : null}
        <T v="small" faint style={{ marginBottom: 80 }}>
          Lending or borrowing is not income or spending. If you pick an account, its balance moves, and nothing else changes.
        </T>
      </Screen>
      <Fab onPress={() => router.push('/loan')} label="Add" />
    </View>
  );
}
