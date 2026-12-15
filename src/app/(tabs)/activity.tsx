import { useMemo, useState } from 'react';
import { Animated, FlatList, View } from 'react-native';
import { addMonths, currentMonth, friendlyDate, monthKey, monthLabel } from '@/lib/dates';
import { categoryLabel, rootCategory, type LedgerEntry } from '@/lib/ledger';
import { convert, formatMoney } from '@/lib/money';
import { useAccounts, useBase, useCategories, useLedger, useRates } from '@/state/derived';
import { Chip, Empty, ExpandGroup, IconButton, Row, SelectSheet, T } from '@/ui/components';
import { BottomSearch, HeaderBar, LargeTitle, MenuButton, TabPage, useHeaderInset, useScrollHeader, useTabSpace } from '@/ui/chrome';
import { EntryRow } from '@/ui/EntryRow';
import { Stagger } from '@/ui/motion';
import { ExpandingFab } from '@/ui/ExpandingFab';
import { useQuickActions } from '@/ui/useQuickActions';
import { space, useTheme } from '@/ui/theme';

type KindFilter = 'all' | 'expense' | 'income' | 'transfer' | 'split';

export default function Activity() {
  const { c } = useTheme();
  const entries = useLedger();
  const rates = useRates();
  const base = useBase();
  const { map: catMap, parents } = useCategories();
  const { accounts, map: accountMap } = useAccounts();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [month, setMonth] = useState<string | 'all'>(currentMonth());
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [accountId, setAccountId] = useState<string | undefined>();
  const [sheet, setSheet] = useState<'category' | 'account' | null>(null);
  const actions = useQuickActions();
  const [rowOpen, setRowOpen] = useState(false);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (month !== 'all' && monthKey(e.date) !== month) return false;
      if (kind === 'split' ? e.source !== 'split' : kind !== 'all' && e.kind !== kind) return false;
      if (categoryId && rootCategory(catMap, e.categoryId)?.id !== categoryId && e.categoryId !== categoryId) return false;
      if (accountId && e.accountId !== accountId && e.toAccountId !== accountId) return false;
      if (query) {
        const hay = `${e.title} ${e.note ?? ''} ${categoryLabel(catMap, e.categoryId)} ${e.amount}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [entries, q, kind, month, categoryId, accountId, catMap]);

  const totals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const e of filtered) {
      const v = convert(e.amount, e.currency, base, rates);
      if (v == null) continue;
      if (e.kind === 'income') inc += v;
      else if (e.kind === 'expense') exp += v;
    }
    return { inc, exp };
  }, [filtered, base, rates]);

  // Flatten into rows with date headers.
  type RowItem = { type: 'header'; date: string; total: number } | { type: 'entry'; e: LedgerEntry };
  const rows = useMemo(() => {
    const out: RowItem[] = [];
    let header: Extract<RowItem, { type: 'header' }> | null = null;
    for (const e of filtered) {
      if (!header || e.date !== header.date) {
        header = { type: 'header', date: e.date, total: 0 };
        out.push(header);
      }
      if (e.kind === 'expense') header.total += convert(e.amount, e.currency, base, rates) ?? 0;
      out.push({ type: 'entry', e });
    }
    return out;
  }, [filtered, base, rates]);

  const cat = categoryId ? catMap.get(categoryId) : undefined;
  const acct = accountId ? accountMap.get(accountId) : undefined;

  const header = useScrollHeader();
  const headerInset = useHeaderInset();
  const tabSpace = useTabSpace();

  // Everything above the list scrolls away with the title; the search stays under the thumb.
  const listHeader = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <LargeTitle y={header.y} title="Activity" subtitle={`${rows.filter((r) => r.type === 'entry').length} entries`} />
      <Row between>
        <Row gap={0}>
          <IconButton icon="chevron-left" label="Previous month" onPress={() => setMonth(month === 'all' ? currentMonth() : addMonths(month, -1))} />
          <Chip label={month === 'all' ? 'All time' : monthLabel(month, true)} active onPress={() => setMonth(month === 'all' ? currentMonth() : 'all')} />
          <IconButton icon="chevron-right" label="Next month" onPress={() => month !== 'all' && month < currentMonth() && setMonth(addMonths(month, 1))} />
        </Row>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="small" color={c.income}>
            +{formatMoney(totals.inc, base, { compact: true })}
          </T>
          <T v="small" color={c.expense}>
            −{formatMoney(totals.exp, base, { compact: true })}
          </T>
        </View>
      </Row>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={[
          { key: 'all', label: 'All' },
          { key: 'expense', label: 'Expenses' },
          { key: 'income', label: 'Income' },
          { key: 'transfer', label: 'Transfers' },
          { key: 'split', label: 'Split shares' },
          { key: 'category', label: cat ? cat.name : 'Category' },
          { key: 'account', label: acct ? acct.name : 'Account' },
        ]}
        contentContainerStyle={{ gap: space.sm }}
        renderItem={({ item }) => {
          if (item.key === 'category') return <Chip label={item.label} icon="shape" active={!!cat} onPress={() => (cat ? setCategoryId(undefined) : setSheet('category'))} />;
          if (item.key === 'account') return <Chip label={item.label} icon="wallet" active={!!acct} onPress={() => (acct ? setAccountId(undefined) : setSheet('account'))} />;
          return <Chip label={item.label} active={kind === item.key} onPress={() => setKind(item.key as KindFilter)} />;
        }}
      />
    </View>
  );

  return (
    <TabPage index={1}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <ExpandGroup onExpandedChange={setRowOpen}>
          <Animated.FlatList
            data={rows}
            onScroll={header.onScroll}
            scrollEventThrottle={16}
            ListHeaderComponent={listHeader}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(r) => (r.type === 'header' ? `h:${r.date}` : r.e.id)}
            contentContainerStyle={{
              paddingHorizontal: space.lg,
              paddingTop: headerInset + space.sm,
              paddingBottom: tabSpace + 72,
            }}
            ListEmptyComponent={
              <Empty
                icon="text-search"
                title={entries.length ? 'No matching entries' : 'Nothing recorded yet'}
                body={entries.length ? 'Try another month or clear filters.' : 'Tap + to add your first entry.'}
              />
            }
            renderItem={({ item, index }) => {
              if (item.type === 'header') {
                return (
                  <Row between style={{ paddingTop: space.md, paddingBottom: 4 }}>
                    <T v="label" muted>
                      {friendlyDate(item.date)}
                    </T>
                    {item.total > 0 ? (
                      <T v="small" faint>
                        −{formatMoney(item.total, base, { compact: true })}
                      </T>
                    ) : null}
                  </Row>
                );
              }
              // Staggering: the first screenful of rows arrives one after another (once per row, so scrolling stays calm).
              return index < 9 ? (
                <Stagger index={index} count={9} seenKey={`act:${item.e.id}`}>
                  <EntryRow e={item.e} />
                </Stagger>
              ) : (
                <EntryRow e={item.e} />
              );
            }}
          />
        </ExpandGroup>

        <SelectSheet
          visible={sheet === 'category'}
          onClose={() => setSheet(null)}
          title="Filter by category"
          searchable
          options={parents.map((p) => ({
            value: p.id,
            label: p.name,
            icon: p.icon,
            color: p.color,
            subtitle: p.kind === 'income' ? 'Income' : undefined,
          }))}
          value={categoryId}
          onSelect={setCategoryId}
        />
        <SelectSheet
          visible={sheet === 'account'}
          onClose={() => setSheet(null)}
          title="Filter by account"
          options={accounts.map((a) => ({
            value: a.id,
            label: a.name,
            subtitle: a.currency,
            color: a.color,
            icon: 'wallet',
          }))}
          value={accountId}
          onSelect={setAccountId}
        />
        <HeaderBar y={header.y} title="Activity" left={<MenuButton />} />
        <BottomSearch value={q} onChangeText={setQ} placeholder="Search entries" rightInset={64} />
        <ExpandingFab actions={actions} hidden={rowOpen} iconOnly />
      </View>
    </TabPage>
  );
}
