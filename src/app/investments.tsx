import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { convert, formatMoney } from '@/lib/money';
import { allInvestmentStatuses } from '@/lib/tracking';
import { useData, useRates } from '@/state/derived';
import { Card, Empty, Fab, ListRow, Screen, SectionHeader, T } from '@/ui/components';
import { KIND_ICON, pct } from '@/ui/tracking';
import { space, useTheme } from '@/ui/theme';

export default function InvestmentsScreen() {
  const { c } = useTheme();
  const data = useData();
  const rates = useRates();
  const base = data.settings.baseCurrency;
  const items = useMemo(() => allInvestmentStatuses(data), [data]);
  const sum = (pick: (s: (typeof items)[number]) => number) => items.reduce((a, s) => a + (convert(pick(s), s.investment.currency, base, rates) ?? 0), 0);
  const value = sum((s) => s.value);
  const gain = sum((s) => s.gain);
  const invested = sum((s) => s.invested);
  const up = gain >= 0;

  return (
    <View style={{ flex: 1 }}>
      <Screen title="Investments" subtitle="What it is worth and how it is doing">
        <Card>
          <View>
            <T v="small" muted>
              Worth now
            </T>
            <T v="h1" numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(value, base)}
            </T>
            <T v="body" color={up ? c.income : c.danger} bold>
              {up ? 'Gain ' : 'Loss '}
              {formatMoney(gain, base, { sign: true })}
            </T>
          </View>
          <T v="small" muted>
            {formatMoney(invested, base)} put in across {items.length} holding{items.length === 1 ? '' : 's'}
          </T>
        </Card>

        {items.length === 0 ? (
          <Card>
            <Empty
              icon="trending-up"
              title="No investments yet"
              body="Add a fund, shares, gold, crypto or a property. Record what you put in, then update its value now and then to see your gain."
              action="Add an investment"
              onAction={() => router.push('/investment')}
            />
          </Card>
        ) : (
          <>
            <SectionHeader title="Holdings" />
            <Card style={{ paddingVertical: space.sm }}>
              {items.map((s) => (
                <ListRow
                  key={s.investment.id}
                  icon={KIND_ICON[s.investment.kind]}
                  iconColor={c.primary}
                  title={s.investment.name}
                  subtitle={s.hasValue ? `${s.returnPct != null ? pct(s.returnPct) + ' · ' : ''}updated ${friendlyDate(s.valueDate!)}` : 'Add its current value to see the gain'}
                  right={
                    <View style={{ alignItems: 'flex-end' }}>
                      <T v="money">{formatMoney(s.value, s.investment.currency)}</T>
                      {s.hasValue ? (
                        <T v="small" color={s.gain >= 0 ? c.income : c.danger}>
                          {formatMoney(s.gain, s.investment.currency, { sign: true })}
                        </T>
                      ) : null}
                    </View>
                  }
                  onPress={() => router.push({ pathname: '/investment', params: { id: s.investment.id } })}
                />
              ))}
            </Card>
          </>
        )}
        <T v="small" faint style={{ marginBottom: 80 }}>
          Values are what you type in, so nothing is looked up online. Buying and selling move money from or to the account you choose.
        </T>
      </Screen>
      <Fab onPress={() => router.push('/investment')} label="Add" />
    </View>
  );
}
