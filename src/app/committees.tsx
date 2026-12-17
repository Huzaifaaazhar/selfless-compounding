import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { friendlyDate, monthLabel } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { allCommitteeStatuses } from '@/lib/tracking';
import { useData } from '@/state/derived';
import { Card, Empty, Fab, ListRow, ProgressBar, Screen, SectionHeader, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const label = (m: string) => monthLabel(m, true);

export default function CommitteesScreen() {
  const { c } = useTheme();
  const data = useData();
  const items = useMemo(() => allCommitteeStatuses(data), [data]);
  const open = items.filter((s) => !s.finished);
  const done = items.filter((s) => s.finished);

  const row = (s: (typeof items)[number]) => {
    const cm = s.committee;
    const next = s.nextDue;
    return (
      <View key={cm.id}>
        <ListRow
          icon="account-group-outline"
          iconColor={s.finished ? c.textFaint : c.primary}
          title={cm.name}
          subtitle={
            s.finished
              ? 'Finished'
              : next
                ? `Next ${formatMoney(cm.installment, cm.currency)} ${next.daysAway < 0 ? `was due ${friendlyDate(next.date)}` : next.daysAway === 0 ? 'is due today' : `due ${friendlyDate(next.date)}`} · you get the pot in ${label(s.payoutMonth)}`
                : `You get the pot in ${label(s.payoutMonth)}`
          }
          right={
            <View style={{ alignItems: 'flex-end' }}>
              <T v="money">{formatMoney(s.payout, cm.currency, { compact: true })}</T>
              <T v="small" faint>
                {s.paidMonths}/{cm.members} paid
              </T>
            </View>
          }
          onPress={() => router.push({ pathname: '/committee', params: { id: cm.id } })}
        />
        {!s.finished ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            <ProgressBar value={s.paidMonths / Math.max(1, cm.members)} color={next && next.daysAway < 0 ? c.danger : c.primary} height={6} />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen title="Committees" subtitle="Your BC / kameti, month by month">
        {items.length === 0 ? (
          <Card>
            <Empty
              icon="account-group-outline"
              title="No committees yet"
              body="Add a committee with its monthly amount, how many members it has and the month you get the pot. Tick off each month as you pay."
              action="Add a committee"
              onAction={() => router.push('/committee')}
            />
          </Card>
        ) : null}
        {open.length ? (
          <>
            <SectionHeader title="Running" />
            <Card style={{ paddingVertical: space.sm }}>{open.map(row)}</Card>
          </>
        ) : null}
        {done.length ? (
          <>
            <SectionHeader title="Finished" />
            <Card style={{ paddingVertical: space.sm }}>{done.map(row)}</Card>
          </>
        ) : null}
        <T v="small" faint style={{ marginBottom: 80 }}>
          Paying into a committee is saving, not spending, so it stays out of your monthly expenses.
        </T>
      </Screen>
      <Fab onPress={() => router.push('/committee')} label="Add" />
    </View>
  );
}
