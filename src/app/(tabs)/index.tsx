import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Animated, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, currentMonth, friendlyDate, monthLabel } from '@/lib/dates';
import { personalTips, tipOfTheDay, topCategories } from '@/lib/insights';
import { dueText, presetIcon, upcomingCharges } from '@/lib/subscriptions';
import { categoryMap, dailySpend, live, monthlyTrend, summarizeMonth, totalInBase } from '@/lib/ledger';
import { convert, formatMoney } from '@/lib/money';
import { useAccounts, useData, useFriendBalances, useLedger, useRates } from '@/state/derived';
import { useStore } from '@/state/store';
import { Donut, Legend, PaceLine, PairedBars } from '@/ui/charts';
import { ThemeToggle } from '@/ui/ThemeToggle';
import { Card, Empty, ExpandGroup, Icon, IconBubble, IconButton, ListRow, Money, ProgressBar, Row, SectionHeader, T } from '@/ui/components';
import { EntryRow } from '@/ui/EntryRow';
import { ExpandingFab } from '@/ui/ExpandingFab';
import { Pulse, confirmed, useSwipeNav } from '@/ui/motion';
import { useQuickActions } from '@/ui/useQuickActions';
import { TipCard } from '@/ui/TipCard';
import { radius, space, useTheme } from '@/ui/theme';

export default function Home() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const data = useData();
  const rates = useRates();
  const entries = useLedger();
  const { balances } = useAccounts();
  const friendBalances = useFriendBalances();
  const sync = useStore((s) => s.sync);
  const base = data.settings.baseCurrency;
  const [month, setMonth] = useState(currentMonth());
  const isCurrent = month === currentMonth();

  const view = useMemo(() => {
    const thisMonth = summarizeMonth(data, entries, month, rates);
    const lastMonth = summarizeMonth(data, entries, addMonths(month, -1), rates);
    const trend = monthlyTrend(data, entries, month, 6, rates);
    const daily = dailySpend(data, entries, month, rates);
    const tips = personalTips({ data, entries, month, thisMonth, lastMonth, rates });
    const net = totalInBase(balances, data, rates);
    const top = topCategories(thisMonth, data, 5);
    const rest = thisMonth.expense - top.reduce((a, x) => a + x.value, 0);
    const cats = rest > 0.5 ? [...top, { id: 'other-rest', name: 'Everything else', color: '#9AA5A0', icon: 'dots-horizontal', value: rest }] : top;
    const budgets = live(data.budgets);
    const budgetTotal = budgets.reduce((a, b) => a + b.amount, 0);
    const budgetSpent = budgets.reduce((a, b) => a + (thisMonth.byCategory.get(b.categoryId) ?? 0), 0);
    let owedToMe = 0;
    let iOwe = 0;
    for (const byCur of friendBalances.values()) {
      for (const [cur, amt] of byCur) {
        const v = convert(amt, cur, base, rates) ?? 0;
        if (v > 0) owedToMe += v;
        else iOwe -= v;
      }
    }
    return { thisMonth, lastMonth, trend, daily, tips, net, cats, budgets, budgetTotal, budgetSpent, owedToMe, iOwe };
  }, [data, entries, month, rates, balances, friendBalances, base]);

  const catMap = useMemo(() => categoryMap(data), [data]);
  const recent = entries.slice(0, 6);
  const upcoming = useMemo(() => upcomingCharges(data, 10), [data]);
  const daily = isCurrent ? view.daily.slice(0, new Date().getDate()) : view.daily;
  const general = tipOfTheDay();
  const empty = entries.length === 0;
  const actions = useQuickActions();
  const [rowOpen, setRowOpen] = useState(false);
  const syncNow = useStore((s) => s.syncNow);
  const refreshRates = useStore((s) => s.refreshRates);
  const [refreshing, setRefreshing] = useState(false);

  // Swipe between months; at the current month there is nothing newer, so it rubber-bands back.
  const swipe = useSwipeNav({ canPrev: true, canNext: !isCurrent, onPrev: () => setMonth(addMonths(month, -1)), onNext: () => setMonth(addMonths(month, 1)) });

  // Pull down past the top to back up and refresh rates. Offline, it simply springs back.
  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([sync.user ? syncNow() : Promise.resolve(), refreshRates(true)]);
    setRefreshing(false);
    if (useStore.getState().sync.status === 'idle' && sync.user) confirmed('sync');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.View style={[{ flex: 1 }, swipe.style]} {...swipe.panHandlers}>
        <ScrollView
          bounces
          alwaysBounceVertical
          overScrollMode="always"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} colors={[c.primary]} />}
          contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.md, paddingBottom: 110, gap: space.md }}
        >
          <Row between>
            <View>
              <T v="small" muted>
                Hi {data.settings.myName || 'there'} 👋
              </T>
              <Row gap={2}>
                <IconButton icon="chevron-left" onPress={() => setMonth(addMonths(month, -1))} label="Previous month" />
                <T v="h2">{monthLabel(month, true)}</T>
                <IconButton icon="chevron-right" onPress={() => !isCurrent && setMonth(addMonths(month, 1))} color={isCurrent ? c.textFaint : c.text} label="Next month" />
              </Row>
            </View>
            <ThemeToggle />
            <Pulse id="sync" radius={22}>
              <IconButton
                label="Backup and sync status"
                onPress={() => router.push('/sync')}
                icon={
                  sync.status === 'syncing'
                    ? 'cloud-sync'
                    : sync.status === 'error' || sync.status === 'needs-passphrase'
                      ? 'cloud-alert'
                      : sync.status === 'offline'
                        ? 'cloud-clock-outline'
                        : sync.user
                          ? 'cloud-check'
                          : 'cloud-off-outline'
                }
                color={sync.status === 'error' || sync.status === 'needs-passphrase' ? c.warn : sync.user ? c.primary : c.textFaint}
              />
            </Pulse>
          </Row>

          {/* Net worth + month summary */}
          <Pulse id="home:balance" radius={radius.lg}>
            <Card style={{ backgroundColor: c.primary, borderColor: c.primary }}>
              <T v="small" color={c.primaryText} style={{ opacity: 0.85 }}>
                Total balance
              </T>
              <T v="h1" color={c.primaryText}>
                {formatMoney(view.net.total, base)}
              </T>
              {view.net.missing.length ? (
                <T v="small" color={c.primaryText} style={{ opacity: 0.8 }}>
                  Excludes {view.net.missing.join(', ')} (no exchange rate yet)
                </T>
              ) : null}
              <Row style={{ marginTop: space.sm }} gap={space.md}>
                {[
                  ['Income', view.thisMonth.income, 'arrow-down-circle'],
                  ['Spent', view.thisMonth.expense, 'arrow-up-circle'],
                  ['Saved', view.thisMonth.net, 'piggy-bank'],
                ].map(([label, value, icon]) => (
                  <View key={label as string} style={{ flex: 1, backgroundColor: c.onPrimarySoft, borderRadius: radius.md, padding: space.sm, gap: 2 }}>
                    <Row gap={4}>
                      <Icon name={icon as string} size={14} color={c.primaryText} />
                      <T v="small" color={c.primaryText} style={{ opacity: 0.85 }}>
                        {label}
                      </T>
                    </Row>
                    <T v="h3" color={c.primaryText} numberOfLines={1}>
                      {formatMoney(value as number, base, { compact: true })}
                    </T>
                  </View>
                ))}
              </Row>
            </Card>
          </Pulse>

          {/* Budget + split balances */}
          <Row gap={space.md} style={{ alignItems: 'stretch' }}>
            <Card style={{ flex: 1 }} onPress={() => router.push('/plan')}>
              <T v="small" muted>
                Budget left
              </T>
              {view.budgetTotal > 0 ? (
                <>
                  <T v="h3" color={view.budgetSpent > view.budgetTotal ? c.danger : c.text}>
                    {formatMoney(view.budgetTotal - view.budgetSpent, base, { compact: true })}
                  </T>
                  <ProgressBar value={view.budgetSpent / view.budgetTotal} />
                </>
              ) : (
                <T v="small" color={c.primary} bold>
                  Set budgets →
                </T>
              )}
            </Card>
            <Card style={{ flex: 1 }} onPress={() => router.push('/split')}>
              <T v="small" muted>
                Split balance
              </T>
              <T v="small" color={c.income} bold>
                Owed to you {formatMoney(view.owedToMe, base, { compact: true })}
              </T>
              <T v="small" color={c.expense} bold>
                You owe {formatMoney(view.iOwe, base, { compact: true })}
              </T>
            </Card>
          </Row>

          {empty ? (
            <Card>
              <Empty
                icon="notebook-edit"
                title="Record your first entry"
                body="Tap + to add an expense or income. Use the Split tab when you share a bill with friends."
                action="Add entry"
                onAction={() => router.push('/transaction')}
              />
            </Card>
          ) : null}

          {/* Coming up: subscriptions and bills charged in the next 10 days */}
          {upcoming.length ? (
            <>
              <SectionHeader title="Coming up" action="Subscriptions" onAction={() => router.push('/subscriptions')} />
              <Card style={{ paddingVertical: space.sm }}>
                {upcoming.slice(0, 4).map((r) => {
                  const cat = catMap.get(r.categoryId ?? '');
                  return (
                    <ListRow
                      key={r.id}
                      icon={presetIcon(r.categoryId) ?? cat?.icon ?? 'repeat'}
                      iconColor={cat?.color ?? c.textMuted}
                      title={r.name}
                      subtitle={`${dueText(r.nextDate)} · ${friendlyDate(r.nextDate)}`}
                      right={<Money amount={r.amount} currency={r.currency} kind="expense" />}
                      onPress={() => router.push({ pathname: r.subscription ? '/subscription' : '/recurring-edit', params: { id: r.id } })}
                    />
                  );
                })}
              </Card>
            </>
          ) : null}

          {/* Tips */}
          {view.tips.length ? (
            <>
              <SectionHeader title="Insights for you" action="All tips" onAction={() => router.push('/tips')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
                {view.tips.slice(0, 6).map((t) => (
                  <TipCard key={t.id} tip={t} width={270} />
                ))}
              </ScrollView>
            </>
          ) : null}

          {/* Category donut */}
          {view.thisMonth.expense > 0 ? (
            <>
              <SectionHeader title="Where your money went" />
              <Card>
                <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
                  <Donut slices={view.cats.map((x) => ({ id: x.id, label: x.name, value: x.value, color: x.color }))} currency={base} size={180} />
                </View>
                <Legend items={view.cats.map((x) => ({ id: x.id, label: x.name, value: x.value, color: x.color }))} currency={base} total={view.thisMonth.expense} />
              </Card>

              <SectionHeader title="Spending pace" />
              <Card>
                <Row between>
                  <T v="small" muted>
                    {isCurrent ? `Day ${new Date().getDate()} of ${view.daily.length}` : 'Whole month'}
                  </T>
                  {view.budgetTotal > 0 ? (
                    <Row gap={4}>
                      <View style={{ width: 12, height: 2, backgroundColor: c.warn }} />
                      <T v="small" muted>
                        Budget {formatMoney(view.budgetTotal, base, { compact: true })}
                      </T>
                    </Row>
                  ) : null}
                </Row>
                <PaceLine daily={daily} budget={view.budgetTotal || undefined} color={c.expense} />
              </Card>
            </>
          ) : null}

          {/* 6-month trend */}
          {!empty ? (
            <>
              <SectionHeader title="Last 6 months" />
              <Card>
                <Row gap={space.md}>
                  <Row gap={4}>
                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.income }} />
                    <T v="small" muted>
                      Income
                    </T>
                  </Row>
                  <Row gap={4}>
                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.expense }} />
                    <T v="small" muted>
                      Spent
                    </T>
                  </Row>
                </Row>
                <PairedBars data={view.trend.map((m) => ({ label: monthLabel(m.month), a: m.income, b: m.expense }))} currency={base} colorA={c.income} colorB={c.expense} />
              </Card>
            </>
          ) : null}

          {/* Budgets */}
          {view.budgets.length ? (
            <>
              <SectionHeader title="Budgets" action="Manage" onAction={() => router.push('/plan')} />
              <Card>
                {view.budgets.slice(0, 5).map((b) => {
                  const cat = catMap.get(b.categoryId);
                  const spent = view.thisMonth.byCategory.get(b.categoryId) ?? 0;
                  return (
                    <View key={b.id} style={{ gap: 6, paddingVertical: 4 }}>
                      <Row between>
                        <Row gap={8}>
                          <Icon name={cat?.icon ?? 'shape'} size={16} color={cat?.color} />
                          <T v="small">{cat?.name ?? 'Category'}</T>
                        </Row>
                        <T v="small" muted>
                          {formatMoney(spent, base, { compact: true })} / {formatMoney(b.amount, base, { compact: true })}
                        </T>
                      </Row>
                      <ProgressBar value={b.amount ? spent / b.amount : 0} />
                    </View>
                  );
                })}
              </Card>
            </>
          ) : null}

          {/* Recent */}
          {recent.length ? (
            <>
              <SectionHeader title="Recent" action="See all" onAction={() => router.push('/activity')} />
              <Card style={{ paddingVertical: space.sm }}>
                <ExpandGroup onExpandedChange={setRowOpen}>
                  {recent.map((e) => (
                    <EntryRow key={e.id} e={e} />
                  ))}
                </ExpandGroup>
              </Card>
            </>
          ) : null}

          {/* General tip */}
          <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconBubble icon={general.icon} color={c.primary} size={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <T v="label" color={c.primary}>
                  Tip of the day
                </T>
                <T v="h3">{general.title}</T>
                <T v="small" muted>
                  {general.body}
                </T>
              </View>
            </Row>
          </Card>
        </ScrollView>
      </Animated.View>
      <ExpandingFab actions={actions} hidden={rowOpen} />
    </View>
  );
}
