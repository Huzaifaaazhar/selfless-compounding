import { router } from 'expo-router';
import { friendlyDate } from '@/lib/dates';
import { live, monthlyEquivalent } from '@/lib/ledger';
import { convert, formatMoney } from '@/lib/money';
import { useCategories, useData, useRates } from '@/state/derived';
import { Button, Card, Empty, ListRow, Money, Row, Screen, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

export default function RecurringScreen() {
  const { c } = useTheme();
  const data = useData();
  const rates = useRates();
  const { map } = useCategories();
  const rules = live(data.recurring).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const base = data.settings.baseCurrency;
  const monthlyOut = rules.filter((r) => r.kind === 'expense' && !r.paused).reduce((a, r) => a + (convert(monthlyEquivalent(r), r.currency, base, rates) ?? 0), 0);
  const monthlyIn = rules.filter((r) => r.kind === 'income' && !r.paused).reduce((a, r) => a + (convert(monthlyEquivalent(r), r.currency, base, rates) ?? 0), 0);

  return (
    <Screen title="Recurring" footer={<Button title="Add recurring entry" icon="plus" onPress={() => router.push('/recurring-edit')} />}>
      <Row gap={space.md}>
        <Card style={{ flex: 1 }}>
          <T v="small" muted>
            Fixed costs / month
          </T>
          <T v="h2" color={c.expense}>
            {formatMoney(monthlyOut, base, { compact: true })}
          </T>
          <T v="small" faint>
            {formatMoney(monthlyOut * 12, base, { compact: true })} a year
          </T>
        </Card>
        <Card style={{ flex: 1 }}>
          <T v="small" muted>
            Regular income / month
          </T>
          <T v="h2" color={c.income}>
            {formatMoney(monthlyIn, base, { compact: true })}
          </T>
        </Card>
      </Row>
      {rules.length === 0 ? (
        <Card>
          <Empty icon="repeat" title="Nothing recurring yet" body="Add salary, rent, internet, gym fees, Netflix or Spotify once — they'll be recorded automatically each period." />
        </Card>
      ) : (
        <Card style={{ paddingVertical: space.sm }}>
          {rules.map((r) => {
            const cat = r.categoryId ? map.get(r.categoryId) : undefined;
            return (
              <ListRow
                key={r.id}
                icon={cat?.icon ?? 'repeat'}
                iconColor={r.paused ? c.textFaint : cat?.color ?? c.primary}
                title={r.name + (r.paused ? ' (paused)' : '')}
                subtitle={`${r.frequency} · next ${friendlyDate(r.nextDate)}`}
                right={<Money amount={r.amount} currency={r.currency} kind={r.kind} />}
                onPress={() => router.push({ pathname: r.subscription ? '/subscription' : '/recurring-edit', params: { id: r.id } })}
              />
            );
          })}
        </Card>
      )}
      <T v="small" faint>
        Entries are created automatically when you open the app on or after their date.
      </T>
    </Screen>
  );
}
