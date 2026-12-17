import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { confirm } from '@/ui/confirm';
import { today } from '@/lib/dates';
import { UNITS, unitLabel } from '@/lib/defaults';
import { convert, formatMoney, parseAmount } from '@/lib/money';
import { frequentCategories } from '@/lib/frequency';
import { suggestCategory } from '@/lib/receipt';
import type { Frequency, Transaction, TransactionKind, Unit } from '@/lib/types';
import { useAccounts, useCategories, useData, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconButton, Input, MoreOptions, Row, Screen, Segmented, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { closingLine } from '@/lib/motion';
import { categoryMap, ledgerEntries, live, rootCategory, summarizeMonth } from '@/lib/ledger';
import { AccountField, AmountField, CategoryField, CurrencySheet, DateField } from '@/ui/pickers';
import { ScanReceiptButton, type ReviewedReceipt } from '@/ui/ReceiptScanner';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function TransactionScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{
    id?: string;
    kind?: TransactionKind;
    categoryId?: string;
    scan?: string;
  }>();
  const data = useData();
  const rates = useRates();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const { map: catMap } = useCategories();
  const { active, map: accountMap } = useAccounts();
  const existing = params.id ? data.transactions.find((t) => t.id === params.id) : undefined;
  const lastAccount = useMemo(() => [...data.transactions].filter((t) => !t.deleted && t.accountId).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.accountId, [data.transactions]);

  const [kind, setKind] = useState<TransactionKind>(existing?.kind ?? params.kind ?? 'expense');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const initialAccount = existing?.accountId ?? lastAccount ?? active[0]?.id;
  const [currency, setCurrency] = useState(existing?.currency ?? (initialAccount ? accountMap.get(initialAccount)?.currency : undefined) ?? data.settings.baseCurrency);
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId ?? params.categoryId);
  const [accountId, setAccountId] = useState<string | undefined>(initialAccount);
  const [toAccountId, setToAccountId] = useState<string | undefined>(existing?.toAccountId);
  const [toAmount, setToAmount] = useState(existing?.toAmount != null ? String(existing.toAmount) : '');
  const [date, setDate] = useState(existing?.date ?? today());
  const [note, setNote] = useState(existing?.note ?? '');
  const [showQty, setShowQty] = useState(existing?.quantity != null);
  const [quantity, setQuantity] = useState(existing?.quantity != null ? String(existing.quantity) : '');
  const [unit, setUnit] = useState<Unit | undefined>(existing?.unit);
  const [repeat, setRepeat] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Frequency of use: the categories this person actually picks come first.
  const frequent = useMemo(
    () =>
      kind === 'transfer'
        ? []
        : frequentCategories(data, kind, 5, today())
            .map((id) => catMap.get(id))
            .filter((x) => x != null),
    [data, kind, catMap],
  );

  // Picking a sub-category suggests its unit (e.g. kg for Chicken) and shows the quantity field.
  const changeCategory = (id: string | undefined) => {
    setCategoryId(id);
    const cat = id ? catMap.get(id) : undefined;
    if (cat?.defaultUnit && !existing) {
      setUnit(cat.defaultUnit);
      setShowQty(true);
    }
  };

  // New entries default to the chosen account's currency.
  const changeAccount = (id: string | undefined) => {
    setAccountId(id);
    const a = id ? accountMap.get(id) : undefined;
    if (a && !existing) setCurrency(a.currency);
  };

  const applyReceipt = (r: ReviewedReceipt) => {
    const computed = r.items.reduce((a, i) => a + i.total, 0) - (r.discount ?? 0) + (r.tax ?? 0) + (r.service ?? 0) + (r.tip ?? 0) + (r.fees ?? 0);
    const value = r.total ?? computed;
    if (value > 0) setAmount(String(Math.round(value * 100) / 100));
    if (r.merchant && !note.trim()) setNote(r.merchant);
    if (r.date) setDate(r.date);
    const cat = suggestCategory(r.merchant);
    if (cat && !categoryId && catMap.has(cat)) changeCategory(cat);
    setError(null);
  };

  const canRepeat = !existing && kind !== 'transfer';
  const canAddQty = kind === 'expense' && !showQty;
  const parsedAmount = parseAmount(amount);
  const parsedQty = parseAmount(quantity);
  const toAccount = toAccountId ? accountMap.get(toAccountId) : undefined;
  const crossCurrency = kind === 'transfer' && toAccount && toAccount.currency !== currency;
  const suggestedTo = crossCurrency && parsedAmount ? convert(parsedAmount, currency, toAccount!.currency, rates) : null;
  const baseValue = parsedAmount && currency !== data.settings.baseCurrency ? convert(parsedAmount, currency, data.settings.baseCurrency, rates) : null;

  const save = () => {
    if (!parsedAmount || parsedAmount <= 0) return setError('Enter an amount.');
    if (kind === 'transfer' && (!accountId || !toAccountId)) return setError('Choose both accounts.');
    if (kind === 'transfer' && accountId === toAccountId) return setError('Choose two different accounts.');
    const qty = showQty && parsedQty && parsedQty > 0 ? parsedQty : undefined;
    const base: Omit<Transaction, 'createdAt' | 'updatedAt'> = {
      id: existing?.id ?? newId(),
      kind,
      amount: parsedAmount,
      currency,
      date,
      accountId,
      toAccountId: kind === 'transfer' ? toAccountId : undefined,
      toAmount: crossCurrency ? (parseAmount(toAmount) ?? suggestedTo ?? undefined) : undefined,
      categoryId: kind === 'transfer' ? undefined : categoryId,
      note: note.trim() || undefined,
      quantity: kind === 'expense' ? qty : undefined,
      unit: kind === 'expense' && qty ? unit : undefined,
      recurringId: existing?.recurringId,
    };
    if (repeat && !existing && kind !== 'transfer') {
      upsert('recurring', {
        id: newId(),
        kind,
        name: note.trim() || (categoryId ? (catMap.get(categoryId)?.name ?? 'Recurring') : 'Recurring'),
        amount: parsedAmount,
        currency,
        accountId,
        categoryId,
        frequency,
        startDate: date,
        nextDate: date,
      });
      // The recurring rule creates the first entry itself (if the date is today or earlier).
      if (date > today()) upsert('transactions', base);
    } else {
      upsert('transactions', base);
    }
    confirmed([`tx:${base.id}`, 'home:balance']);
    // Peak–end rule: the last thing you see is what you most want to know, how this left your budget.
    const after = useStore.getState();
    let line = closingLine({ kind });
    if (kind === 'expense' && categoryId) {
      const cmap = categoryMap(after.data);
      const root = rootCategory(cmap, categoryId);
      const budget = root ? live(after.data.budgets).find((b) => b.categoryId === root.id) : undefined;
      if (root && budget?.amount) {
        const spent = summarizeMonth(after.data, ledgerEntries(after.data), date.slice(0, 7), after.rates).byCategory.get(root.id) ?? 0;
        line = closingLine({ kind, budgetName: root.name, budgetUsed: spent / budget.amount });
      }
    }
    after.say(line);
    goBack();
  };

  return (
    <Screen footer={<Button title={existing ? 'Save changes' : 'Save'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit entry' : 'New entry',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete entry?', 'This cannot be undone.', () => {
                      remove('transactions', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Expense', color: c.expense },
          { value: 'income', label: 'Income', color: c.income },
          { value: 'transfer', label: 'Transfer', color: c.info },
        ]}
      />
      {!existing && kind === 'expense' ? <ScanReceiptButton small autoOpen={params.scan === '1'} currency={currency} purpose="entry" onApply={applyReceipt} /> : null}
      <AmountField
        big
        autoFocus={!existing && params.scan !== '1'}
        label="Amount"
        value={amount}
        onChange={(t) => {
          setAmount(t);
          setError(null);
        }}
        currency={currency}
        onCurrencyPress={() => setCurrencyOpen(true)}
        error={error}
        hint={baseValue != null ? `≈ ${formatMoney(baseValue, data.settings.baseCurrency)}` : 'Tip: you can type sums like 120+80'}
      />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />

      {frequent.length ? (
        <Row wrap>
          {frequent.map((cat) => (
            <Chip key={cat.id} label={cat.name} icon={cat.icon} active={categoryId === cat.id} onPress={() => changeCategory(cat.id)} />
          ))}
        </Row>
      ) : null}
      {kind !== 'transfer' ? <CategoryField kind={kind} value={categoryId} onChange={changeCategory} /> : null}

      {kind === 'expense' ? (
        showQty ? (
          <Field label="Quantity (optional)">
            <Row>
              <View style={{ flex: 1 }}>
                <Input value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="e.g. 2" />
              </View>
              <IconButton
                icon="close"
                onPress={() => {
                  setShowQty(false);
                  setQuantity('');
                }}
                label="Remove quantity"
              />
            </Row>
            <Row wrap>
              {UNITS.map((u) => (
                <Chip key={u.value} label={u.label} active={unit === u.value} onPress={() => setUnit(u.value)} />
              ))}
            </Row>
            {parsedAmount && parsedQty && unit ? (
              <T v="small" faint>
                {formatMoney(parsedAmount / parsedQty, currency)} per {unitLabel(unit)}
              </T>
            ) : null}
          </Field>
        ) : null
      ) : null}

      <AccountField
        label={kind === 'transfer' ? 'From account' : kind === 'income' ? 'Into account' : 'Paid from'}
        value={accountId}
        onChange={changeAccount}
        allowNone={kind !== 'transfer'}
      />
      {kind === 'transfer' ? <AccountField label="To account" value={toAccountId} onChange={setToAccountId} exclude={accountId} /> : null}
      {crossCurrency ? (
        <AmountField
          label={`Amount received in ${toAccount!.currency}`}
          value={toAmount}
          onChange={setToAmount}
          currency={toAccount!.currency}
          placeholder={suggestedTo != null ? String(Number(suggestedTo.toFixed(2))) : '0'}
          hint="Leave empty to use today's exchange rate."
        />
      ) : null}

      <DateField value={date} onChange={setDate} />
      <Field label="Note">
        <Input value={note} onChangeText={setNote} placeholder="e.g. Imtiaz groceries, Bykea to office" />
      </Field>

      {canRepeat || canAddQty ? (
        <MoreOptions label="More options (quantity, repeat)">
          {canAddQty ? (
            <Button title="Add quantity (g, kg, L, dozen…)" kind="ghost" icon="scale" small onPress={() => setShowQty(true)} style={{ alignSelf: 'flex-start' }} />
          ) : null}
          {canRepeat ? (
            <>
              <Toggle value={repeat} onChange={setRepeat} label="Repeat automatically" hint="For salary, rent, internet, subscriptions…" />
              {repeat ? (
                <Segmented
                  value={frequency}
                  onChange={setFrequency}
                  options={[
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'yearly', label: 'Yearly' },
                  ]}
                />
              ) : null}
            </>
          ) : null}
        </MoreOptions>
      ) : null}
      {existing?.recurringId ? (
        <T v="small" faint style={{ marginTop: space.sm }}>
          Created by a recurring rule. Edit the rule from the menu › Recurring.
        </T>
      ) : null}
    </Screen>
  );
}
