import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { convert, formatMoney } from '@/lib/money';
import { CYCLE_SHORT, SUBSCRIPTION_PRESETS, dueText, presetIcon, subscriptionMonths, subscriptionsOf, summarizeSubscriptions } from '@/lib/subscriptions';
import type { Recurring } from '@/lib/types';
import { useAccounts, useCategories, useData, useRates } from '@/state/derived';
import { useStore } from '@/state/store';
import { Button, Card, Chip, Empty, Fab, IconBubble, ListRow, Row, Screen, SectionHeader, T } from '@/ui/components';
import { Pulse } from '@/ui/motion';
import { accountIcon } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

export default function SubscriptionsScreen() {
  const { c } = useTheme();
  const data = useData();
  const rates = useRates();
  const base = data.settings.baseCurrency;
  const { map: catMap } = useCategories();
  const { map: accountMap } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const [addedYear, setAddedYear] = useState<number | null>(null);
  const thisYear = new Date().getFullYear();

  const subs = useMemo(() => subscriptionsOf(data), [data]);
  const active = useMemo(() => subs.filter((s) => !s.paused).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), [subs]);
  const paused = subs.filter((s) => s.paused);
  const summary = useMemo(() => summarizeSubscriptions(subs, base, rates), [subs, base, rates]);
  const accounts = [...summary.byAccount.entries()].sort((a, b) => b[1].monthly - a[1].monthly);

  const row = (s: Recurring) => {
    const cat = catMap.get(s.categoryId ?? '');
    const acct = s.accountId ? accountMap.get(s.accountId) : undefined;
    const inBase = s.currency !== base ? convert(s.amount, s.currency, base, rates) : null;
    return (
      <Pulse key={s.id} id={`sub:${s.id}`}>
        <ListRow
          icon={presetIcon(s.categoryId) ?? cat?.icon ?? 'repeat'}
          iconColor={s.paused ? c.textFaint : (cat?.color ?? c.primary)}
          title={s.name}
          subtitle={s.paused ? `Paused · ${acct?.name ?? 'no account'}` : `${dueText(s.nextDate)} · ${friendlyDate(s.nextDate)} · ${acct?.name ?? 'no account'}`}
          right={
            <View style={{ alignItems: 'flex-end' }}>
              <T v="money">
                {formatMoney(s.amount, s.currency)}
                <T v="small" muted>
                  {CYCLE_SHORT[s.frequency]}
                </T>
              </T>
              {inBase != null ? (
                <T v="small" faint>
                  ≈ {formatMoney(inBase, base)}
                </T>
              ) : null}
            </View>
          }
          onPress={() => router.push({ pathname: '/subscription', params: { id: s.id } })}
        />
      </Pulse>
    );
  };

  const addToGrid = (year: number) => {
    upsert('planLines', {
      id: `subs:${year}`,
      year,
      name: 'Subscriptions',
      categoryId: 'cat:apps',
      months: subscriptionMonths(subs, year, base, rates),
      sort: 998,
    });
    setAddedYear(year);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen title="Subscriptions">
        <Card>
          <Row between style={{ alignItems: 'flex-start' }}>
            <View>
              <T v="small" muted>
                Every month
              </T>
              <T v="h1">{formatMoney(summary.monthly, base)}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T v="small" muted>
                Every year
              </T>
              <T v="h2">{formatMoney(summary.yearly, base, { compact: true })}</T>
            </View>
          </Row>
          <T v="small" muted>
            {summary.count} active subscription{summary.count === 1 ? '' : 's'}
          </T>
          {summary.missingRates.length ? (
            <T v="small" color={c.warn}>
              No exchange rate for {summary.missingRates.join(', ')} yet, so {summary.missingRates.length === 1 ? 'that subscription is' : 'those are'} left out of the totals.
            </T>
          ) : null}
        </Card>

        {accounts.length ? (
          <>
            <SectionHeader title="Charged to" />
            <Card style={{ paddingVertical: space.sm }}>
              {accounts.map(([id, v]) => {
                const a = id === 'none' ? undefined : accountMap.get(id);
                return (
                  <ListRow
                    key={id}
                    icon={a ? accountIcon(a.type) : 'help-circle-outline'}
                    iconColor={a?.color ?? c.textFaint}
                    title={a?.name ?? 'No account chosen'}
                    subtitle={`${v.count} subscription${v.count === 1 ? '' : 's'}`}
                    right={<T v="money">{formatMoney(v.monthly, base)} / mo</T>}
                  />
                );
              })}
            </Card>
          </>
        ) : null}

        {subs.length === 0 ? (
          <Card>
            <Empty
              icon="repeat"
              title="No subscriptions yet"
              body="Add Netflix, Spotify, your gym, internet… with the amount, the day it is charged and the card or account it comes from. The charge is recorded for you on the day."
              action="Add a subscription"
              onAction={() => router.push('/subscription')}
            />
            <Row wrap>
              {SUBSCRIPTION_PRESETS.slice(0, 8).map((p) => (
                <Chip key={p.name} label={p.name} icon={p.icon} onPress={() => router.push({ pathname: '/subscription', params: { preset: p.name } })} />
              ))}
            </Row>
          </Card>
        ) : null}

        {active.length ? (
          <>
            <SectionHeader title="Next charges" />
            <Card style={{ paddingVertical: space.sm }}>{active.map(row)}</Card>
          </>
        ) : null}

        {paused.length ? (
          <>
            <SectionHeader title="Paused" />
            <Card style={{ paddingVertical: space.sm }}>{paused.map(row)}</Card>
          </>
        ) : null}

        {active.length ? (
          <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconBubble icon="table-edit" color={c.primary} size={34} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="h3">Include them in your year plan</T>
                <T v="small" muted>
                  Adds one “Subscriptions” row to the year expense grid with what is charged in each month (a yearly one lands in its own month).
                </T>
              </View>
            </Row>
            <Row wrap>
              {[thisYear, thisYear + 1].map((y) => (
                <Button
                  key={y}
                  title={addedYear === y ? `Updated ${y}` : `Add to ${y}`}
                  kind="secondary"
                  small
                  icon={addedYear === y ? 'check' : 'plus'}
                  onPress={() => addToGrid(y)}
                />
              ))}
            </Row>
          </Card>
        ) : null}
        <T v="small" faint style={{ marginBottom: 80 }}>
          Each subscription is a recurring expense: on its date the app records the charge against the account or card you chose, in the subscription’s own currency.
        </T>
      </Screen>
      <Fab onPress={() => router.push('/subscription')} label="Add" />
    </View>
  );
}
