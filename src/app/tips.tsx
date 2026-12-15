import { useMemo } from 'react';
import { View } from 'react-native';
import { addMonths, currentMonth } from '@/lib/dates';
import { GENERAL_TIPS, personalTips } from '@/lib/insights';
import { summarizeMonth } from '@/lib/ledger';
import { useData, useLedger, useRates } from '@/state/derived';
import { Card, IconBubble, Row, Screen, SectionHeader, T } from '@/ui/components';
import { TipCard } from '@/ui/TipCard';
import { space, useTheme } from '@/ui/theme';

export default function Tips() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const rates = useRates();
  const month = currentMonth();
  const tips = useMemo(
    () =>
      personalTips({
        data,
        entries,
        month,
        thisMonth: summarizeMonth(data, entries, month, rates),
        lastMonth: summarizeMonth(data, entries, addMonths(month, -1), rates),
        rates,
      }),
    [data, entries, month, rates],
  );
  return (
    <Screen title="Money tips">
      <SectionHeader title="Based on your numbers" />
      {tips.length ? (
        tips.map((t) => <TipCard key={t.id} tip={t} />)
      ) : (
        <Card>
          <T muted>Record a few entries and budgets — personalised insights will appear here.</T>
        </Card>
      )}
      <SectionHeader title="Good money habits" />
      {GENERAL_TIPS.map((t) => (
        <Card key={t.title}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <IconBubble icon={t.icon} color={c.primary} size={34} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h3">{t.title}</T>
              <T v="small" muted>
                {t.body}
              </T>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
