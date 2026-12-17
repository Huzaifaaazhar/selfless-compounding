import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { today } from '@/lib/dates';
import { formatMoney, parseAmount, toMinor } from '@/lib/money';
import { suggestCategory } from '@/lib/receipt';
import { computeSplit, payerError } from '@/lib/split';
import { ME, type ChargeType, type ID, type SplitCharges, type SplitItem, type SplitMode } from '@/lib/types';
import { peopleByUse } from '@/lib/frequency';
import { useData, usePeople } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Chip, Divider, Field, Icon, IconButton, Input, Row, Screen, SectionHeader, Segmented, SelectSheet, T, Toggle } from '@/ui/components';
import { confirmed } from '@/ui/motion';
import { confirm } from '@/ui/confirm';
import { AccountField, AmountField, CategoryField, CurrencySheet, DateField } from '@/ui/pickers';
import { ScanReceiptButton, type ReviewedReceipt } from '@/ui/ReceiptScanner';
import { radius, space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

interface DraftItem {
  id: string;
  name: string;
  price: string;
  quantity: string;
  sharedBy: ID[];
  custom: boolean;
  weights: Record<ID, string>;
}

interface DraftCharge {
  type: ChargeType;
  value: string;
}

const num = (s: string) => parseAmount(s) ?? 0;

export default function SplitBillScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id?: string; groupId?: string }>();
  const data = useData();
  const { list: people, name } = usePeople();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = params.id ? data.splits.find((s) => s.id === params.id) : undefined;
  const group = data.groups.find((g) => g.id === (existing?.groupId ?? params.groupId));

  const [title, setTitle] = useState(existing?.title ?? '');
  const [date, setDate] = useState(existing?.date ?? today());
  const [currency, setCurrency] = useState(existing?.currency ?? group?.currency ?? data.settings.baseCurrency);
  const [groupId, setGroupId] = useState<ID | undefined>(existing?.groupId ?? group?.id);
  const [participants, setParticipants] = useState<ID[]>(existing?.participantIds ?? group?.memberIds ?? [ME]);
  const [mode, setMode] = useState<SplitMode>(existing?.mode ?? 'itemized');
  const [baseAmount, setBaseAmount] = useState(existing?.baseAmount != null ? String(existing.baseAmount) : '');
  const [values, setValues] = useState<Record<ID, string>>(Object.fromEntries(Object.entries(existing?.values ?? {}).map(([k, v]) => [k, String(v)])));
  const [items, setItems] = useState<DraftItem[]>(
    existing?.items?.map((it) => ({
      id: it.id,
      name: it.name,
      price: String(it.price),
      quantity: String(it.quantity),
      sharedBy: it.sharedBy.map((s) => s.personId),
      custom: new Set(it.sharedBy.map((s) => s.weight)).size > 1,
      weights: Object.fromEntries(it.sharedBy.map((s) => [s.personId, String(s.weight)])),
    })) ?? [],
  );
  const ch = existing?.charges ?? {};
  const toDraft = (x?: { type: ChargeType; value: number }, fallbackPct?: number): DraftCharge =>
    x ? { type: x.type, value: String(x.value) } : { type: 'percent', value: fallbackPct ? String(fallbackPct) : '' };
  const [discount, setDiscount] = useState<DraftCharge>(toDraft(ch.discount));
  const [tax, setTax] = useState<DraftCharge>(toDraft(ch.tax, existing ? undefined : data.settings.defaultTaxPct));
  const [service, setService] = useState<DraftCharge>(toDraft(ch.service, existing ? undefined : data.settings.defaultServicePct));
  const [tip, setTip] = useState<DraftCharge>(toDraft(ch.tip));
  const [tipAfterTax, setTipAfterTax] = useState(!!ch.tipAfterTax);
  const [fee, setFee] = useState(ch.fee ? String(ch.fee) : '');
  const [feeEqual, setFeeEqual] = useState(ch.feeSplitEqually ?? true);
  const [billTotal, setBillTotal] = useState(ch.billTotal ? String(ch.billTotal) : '');
  const [showCharges, setShowCharges] = useState(
    !!(ch.discount || ch.tax || ch.service || ch.tip || ch.fee || ch.billTotal) || !!data.settings.defaultTaxPct || !!data.settings.defaultServicePct,
  );
  const [multiPay, setMultiPay] = useState((existing?.payers.length ?? 1) > 1);
  const [payer, setPayer] = useState<ID>(existing?.payers[0]?.personId ?? ME);
  const [payAmounts, setPayAmounts] = useState<Record<ID, string>>(Object.fromEntries((existing?.payers ?? []).map((p) => [p.personId, String(p.amount)])));
  const [categoryId, setCategoryId] = useState<ID | undefined>(existing?.categoryId ?? 'cat:food:restaurant');
  const [accountId, setAccountId] = useState<ID | undefined>(existing?.accountId ?? data.accounts.find((a) => !a.deleted)?.id);
  const [note, setNote] = useState(existing?.note ?? '');
  const [newPerson, setNewPerson] = useState('');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Frequency of use: the friends you split with most come first.
  const byUse = peopleByUse(data);
  const everyone: ID[] = [ME, ...people.map((p) => p.id)].sort((x, y) => (x === ME ? -1 : y === ME ? 1 : (byUse.indexOf(x) + 1 || 999) - (byUse.indexOf(y) + 1 || 999)));

  const charges: SplitCharges = useMemo(() => {
    const mk = (d: DraftCharge) => (num(d.value) ? { type: d.type, value: num(d.value) } : undefined);
    return {
      discount: mk(discount),
      tax: mk(tax),
      service: mk(service),
      tip: mk(tip),
      tipAfterTax,
      fee: num(fee) || undefined,
      feeSplitEqually: feeEqual,
      billTotal: num(billTotal) || undefined,
    };
  }, [discount, tax, service, tip, tipAfterTax, fee, feeEqual, billTotal]);

  const builtItems: SplitItem[] = useMemo(
    () =>
      items.map((it) => ({
        id: it.id,
        name: it.name.trim(),
        price: num(it.price),
        quantity: num(it.quantity) || 1,
        sharedBy: it.sharedBy.filter((p) => participants.includes(p)).map((p) => ({ personId: p, weight: it.custom ? num(it.weights[p] ?? '0') : 1 })),
      })),
    [items, participants],
  );

  const numericValues = useMemo(() => Object.fromEntries(participants.map((p) => [p, num(values[p] ?? '')])), [values, participants]);

  const result = useMemo(
    () =>
      computeSplit({ currency, mode, participantIds: participants, baseAmount: num(baseAmount), values: numericValues, items: builtItems, charges: showCharges ? charges : {} }),
    [currency, mode, participants, baseAmount, numericValues, builtItems, charges, showCharges],
  );

  const payers = multiPay
    ? participants.filter((p) => num(payAmounts[p] ?? '') > 0).map((p) => ({ personId: p, amount: num(payAmounts[p]) }))
    : [{ personId: payer, amount: result.total }];
  const payErr = multiPay ? payerError({ currency, payers }, result.total) : null;
  const iPaid = payers.some((p) => p.personId === ME);
  const errors = [...result.errors, ...(payErr ? [payErr] : [])];
  if (result.total <= 0) errors.unshift(mode === 'itemized' ? 'Add at least one item with a price.' : 'Enter the bill amount.');

  const toggleParticipant = (id: ID) => {
    setParticipants((ps) => (ps.includes(id) ? ps.filter((x) => x !== id) : [...ps, id]));
  };

  const addItem = () => setItems((xs) => [...xs, { id: newId(), name: '', price: '', quantity: '1', sharedBy: [...participants], custom: false, weights: {} }]);
  const patchItem = (id: string, patch: Partial<DraftItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const addPerson = () => {
    const n = newPerson.trim();
    if (!n) return;
    const id = newId();
    upsert('people', { id, name: n });
    setParticipants((ps) => [...ps, id]);
    setItems((xs) => xs.map((x) => ({ ...x, sharedBy: x.custom ? x.sharedBy : [...x.sharedBy, id] })));
    setNewPerson('');
  };

  const applyReceipt = (r: ReviewedReceipt) => {
    if (!title.trim() && r.merchant) setTitle(r.merchant);
    if (r.date) setDate(r.date);
    const fixed = (v?: number): DraftCharge => ({ type: 'fixed', value: v ? String(v) : '' });
    if (r.items.length) {
      setMode('itemized');
      setItems((xs) => [
        ...xs.filter((x) => x.name.trim() || num(x.price)),
        ...r.items.map((i) => ({ id: newId(), name: i.name, price: String(i.price), quantity: String(i.quantity), sharedBy: [...participants], custom: false, weights: {} })),
      ]);
      // Amounts printed on the receipt are exact, so use them as fixed charges.
      setDiscount(fixed(r.discount));
      setTax(fixed(r.tax));
      setService(fixed(r.service));
      setTip(fixed(r.tip));
      setFee(r.fees ? String(r.fees) : '');
      setBillTotal(r.total ? String(r.total) : '');
      setShowCharges(true);
    } else if (r.total) {
      // Only a total was readable: split it, charges are already included.
      setMode('equal');
      setBaseAmount(String(r.total));
      setShowCharges(false);
    }
    const cat = suggestCategory(r.merchant);
    if (cat && data.categories.some((x) => x.id === cat && !x.deleted)) setCategoryId(cat);
  };

  const save = () => {
    setSubmitted(true);
    if (errors.length) return;
    const rid = existing?.id ?? newId();
    upsert('splits', {
      id: rid,
      title: title.trim() || 'Shared bill',
      date,
      currency,
      groupId,
      mode,
      participantIds: participants,
      baseAmount: mode === 'itemized' ? undefined : num(baseAmount),
      values: mode === 'exact' || mode === 'percent' || mode === 'shares' ? numericValues : undefined,
      items: mode === 'itemized' ? builtItems : undefined,
      charges: showCharges ? charges : undefined,
      payers,
      categoryId,
      accountId: iPaid ? accountId : undefined,
      note: note.trim() || undefined,
    });
    confirmed([`split:${rid}`]);
    goBack();
  };

  const shareText = () => {
    const lines = [`🧾 ${title.trim() || 'Shared bill'} — ${formatMoney(result.total, currency)}`];
    const charged = [
      result.tax && `tax ${formatMoney(result.tax, currency)}`,
      result.service && `service ${formatMoney(result.service, currency)}`,
      result.tip && `tip ${formatMoney(result.tip, currency)}`,
      result.fee && `fees ${formatMoney(result.fee, currency)}`,
      result.discount && `discount −${formatMoney(result.discount, currency)}`,
    ].filter(Boolean);
    if (charged.length) lines.push(`Includes ${charged.join(', ')}`);
    lines.push('');
    for (const p of result.people) lines.push(`• ${name(p.personId)}: ${formatMoney(p.total, currency)}`);
    lines.push('');
    lines.push(`Paid by ${payers.map((p) => name(p.personId)).join(' & ')}`);
    Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  const charge = (label: string, d: DraftCharge, set: (d: DraftCharge) => void) => (
    <Field label={label}>
      <Row>
        <View style={{ flex: 1 }}>
          <Input value={d.value} onChangeText={(v) => set({ ...d, value: v })} keyboardType="decimal-pad" placeholder="0" />
        </View>
        <Segmented
          style={{ width: 120 }}
          value={d.type}
          onChange={(t) => set({ ...d, type: t })}
          options={[
            { value: 'percent', label: '%' },
            { value: 'fixed', label: currency },
          ]}
        />
      </Row>
    </Field>
  );

  return (
    <Screen footer={<Button title={existing ? 'Save changes' : 'Save bill'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit bill' : 'Split a bill',
          headerRight: () => (
            <Row gap={0}>
              <IconButton icon="share-variant" label="Share breakdown" onPress={shareText} />
              {existing ? (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete bill?', 'Balances with friends will be recalculated.', () => {
                      remove('splits', existing.id);
                      goBack();
                    })
                  }
                />
              ) : null}
            </Row>
          ),
        }}
      />

      <Field label="What was it?">
        <Input value={title} onChangeText={setTitle} placeholder="e.g. Dinner at Monal, Groceries, Trip fuel" />
      </Field>
      <Row gap={space.md}>
        <View style={{ flex: 1 }}>
          <Button title={currency} kind="secondary" icon="currency-usd" small onPress={() => setCurrencyOpen(true)} />
        </View>
        <View style={{ flex: 2 }}>
          <Button
            title={groupId ? (data.groups.find((g) => g.id === groupId)?.name ?? 'Group') : 'No group'}
            kind="secondary"
            icon="account-multiple"
            small
            onPress={() => setGroupOpen(true)}
          />
        </View>
      </Row>
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />
      <SelectSheet
        visible={groupOpen}
        onClose={() => setGroupOpen(false)}
        title="Group"
        options={[
          { value: '__none', label: 'No group', icon: 'minus-circle-outline' },
          ...data.groups.filter((g) => !g.deleted).map((g) => ({ value: g.id, label: g.name, icon: 'account-multiple', subtitle: g.memberIds.map(name).join(', ') })),
        ]}
        value={groupId ?? '__none'}
        onSelect={(v) => {
          if (v === '__none') return setGroupId(undefined);
          const g = data.groups.find((x) => x.id === v);
          setGroupId(v);
          if (g) {
            setParticipants(g.memberIds);
            setCurrency(g.currency);
          }
        }}
      />

      <SectionHeader title="Who's splitting?" />
      <Row wrap>
        {everyone.map((id) => (
          <Chip
            key={id}
            label={id === ME ? `${name(ME)} (you)` : name(id)}
            icon={participants.includes(id) ? 'check' : 'account-outline'}
            active={participants.includes(id)}
            onPress={() => toggleParticipant(id)}
          />
        ))}
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Input placeholder="Add someone new" value={newPerson} onChangeText={setNewPerson} onSubmitEditing={addPerson} returnKeyType="done" />
        </View>
        <Button title="Add" small disabled={!newPerson.trim()} onPress={addPerson} />
      </Row>

      <ScanReceiptButton currency={currency} purpose="split" onApply={applyReceipt} hint="Pick who's splitting first, then scan — tap names under each item to say who had it." />

      <SectionHeader title="How to split" />
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'itemized', label: 'Items' },
          { value: 'equal', label: 'Equal' },
          { value: 'exact', label: 'Exact' },
          { value: 'percent', label: '%' },
          { value: 'shares', label: 'Shares' },
        ]}
      />

      {mode === 'itemized' ? (
        <>
          {items.map((it, idx) => (
            <Card key={it.id} style={{ gap: space.sm }}>
              <Row>
                <View style={{ flex: 3 }}>
                  <Input value={it.name} onChangeText={(v) => patchItem(it.id, { name: v })} placeholder={`Item ${idx + 1} e.g. Chicken karahi`} />
                </View>
                <IconButton icon="close" label="Remove item" onPress={() => setItems((xs) => xs.filter((x) => x.id !== it.id))} />
              </Row>
              <Row>
                <View style={{ flex: 2 }}>
                  <Input value={it.price} onChangeText={(v) => patchItem(it.id, { price: v })} keyboardType="decimal-pad" placeholder="Price" prefix={currency} />
                </View>
                <View style={{ flex: 1 }}>
                  <Input value={it.quantity} onChangeText={(v) => patchItem(it.id, { quantity: v })} keyboardType="decimal-pad" placeholder="Qty" prefix="×" />
                </View>
              </Row>
              <Row between>
                <T v="small" muted>
                  Shared by
                </T>
                <Pressable onPress={() => patchItem(it.id, { custom: !it.custom })} hitSlop={8}>
                  <T v="small" color={c.primary} bold>
                    {it.custom ? 'Split equally' : 'Custom %'}
                  </T>
                </Pressable>
              </Row>
              <Row wrap>
                {participants.map((p) => {
                  const on = it.sharedBy.includes(p);
                  return <Chip key={p} label={name(p)} active={on} onPress={() => patchItem(it.id, { sharedBy: on ? it.sharedBy.filter((x) => x !== p) : [...it.sharedBy, p] })} />;
                })}
                <Chip label="All" icon="account-group" onPress={() => patchItem(it.id, { sharedBy: [...participants] })} />
              </Row>
              {it.custom ? (
                <View style={{ gap: 6 }}>
                  {it.sharedBy
                    .filter((p) => participants.includes(p))
                    .map((p) => (
                      <Row key={p}>
                        <T style={{ flex: 1 }}>{name(p)}</T>
                        <View style={{ width: 110 }}>
                          <Input
                            value={it.weights[p] ?? ''}
                            onChangeText={(v) => patchItem(it.id, { weights: { ...it.weights, [p]: v } })}
                            keyboardType="decimal-pad"
                            placeholder="%"
                            suffix={<T muted>%</T>}
                          />
                        </View>
                      </Row>
                    ))}
                  <T v="small" faint>
                    Percentages are relative — 70/30 and 7/3 give the same split.
                  </T>
                </View>
              ) : null}
            </Card>
          ))}
          <Button title="Add item" icon="plus" kind="secondary" onPress={addItem} />
        </>
      ) : (
        <>
          <AmountField label={showCharges ? 'Bill amount (before tax & charges)' : 'Bill amount'} value={baseAmount} onChange={setBaseAmount} currency={currency} />
          {mode !== 'equal' ? (
            <Card style={{ gap: space.sm }}>
              {participants.map((p) => (
                <Row key={p}>
                  <T style={{ flex: 1 }}>{name(p)}</T>
                  <View style={{ width: 140 }}>
                    <Input
                      value={values[p] ?? ''}
                      onChangeText={(v) => setValues((vs) => ({ ...vs, [p]: v }))}
                      keyboardType="decimal-pad"
                      placeholder={mode === 'exact' ? '0' : mode === 'percent' ? '%' : 'shares'}
                      suffix={<T muted>{mode === 'exact' ? currency : mode === 'percent' ? '%' : '×'}</T>}
                    />
                  </View>
                </Row>
              ))}
              {mode === 'shares' ? (
                <T v="small" faint>
                  E.g. 2 for someone who ate double, 1 for everyone else.
                </T>
              ) : null}
            </Card>
          ) : null}
        </>
      )}

      <SectionHeader title="Tax, service & tip" action={showCharges ? 'Hide' : 'Add'} onAction={() => setShowCharges(!showCharges)} />
      {showCharges ? (
        <Card style={{ gap: space.md }}>
          {charge('Discount', discount, setDiscount)}
          {charge('Tax (GST / sales tax)', tax, setTax)}
          {charge('Service charge', service, setService)}
          {charge('Tip', tip, setTip)}
          <Toggle value={tipAfterTax} onChange={setTipAfterTax} label="Service & tip on amount after tax" hint="Off = calculated on food total only (most common)." />
          <AmountField label="Delivery / other fees" value={fee} onChange={setFee} currency={currency} />
          <Toggle value={feeEqual} onChange={setFeeEqual} label="Split fees equally" hint="Off = in proportion to what each person ordered." />
          <AmountField
            label="Total on the receipt (optional)"
            value={billTotal}
            onChange={setBillTotal}
            currency={currency}
            hint="If it differs from the calculated total (rounding, unlisted charges), the difference is shared proportionally."
          />
        </Card>
      ) : null}

      <SectionHeader title="Who paid?" />
      <Row wrap>
        {!multiPay
          ? participants.map((p) => <Chip key={p} label={name(p)} active={payer === p} icon={payer === p ? 'cash-check' : undefined} onPress={() => setPayer(p)} />)
          : null}
      </Row>
      <Toggle value={multiPay} onChange={setMultiPay} label="More than one person paid" />
      {multiPay ? (
        <Card style={{ gap: space.sm }}>
          {participants.map((p) => (
            <Row key={p}>
              <T style={{ flex: 1 }}>{name(p)}</T>
              <View style={{ width: 150 }}>
                <Input
                  value={payAmounts[p] ?? ''}
                  onChangeText={(v) => setPayAmounts((x) => ({ ...x, [p]: v }))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  suffix={<T muted>{currency}</T>}
                />
              </View>
            </Row>
          ))}
        </Card>
      ) : null}
      {iPaid ? <AccountField label="You paid from" value={accountId} onChange={setAccountId} allowNone /> : null}
      {participants.includes(ME) ? <CategoryField kind="expense" label="Category for your share" value={categoryId} onChange={setCategoryId} /> : null}
      <DateField value={date} onChange={setDate} />
      <Field label="Note">
        <Input value={note} onChangeText={setNote} placeholder="Optional" />
      </Field>

      {/* Live breakdown */}
      <SectionHeader title="Breakdown" />
      <Card style={{ gap: space.sm }}>
        {result.people.map((p) => (
          <View key={p.personId} style={{ gap: 2 }}>
            <Row between>
              <T bold>{name(p.personId)}</T>
              <T v="money">{formatMoney(p.total, currency)}</T>
            </Row>
            {showCharges && toMinor(p.total, currency) !== toMinor(p.subtotal, currency) ? (
              <T v="small" faint>
                {formatMoney(p.subtotal, currency)} items
                {p.discount ? ` − ${formatMoney(p.discount, currency)} disc.` : ''}
                {p.tax ? ` + ${formatMoney(p.tax, currency)} tax` : ''}
                {p.service ? ` + ${formatMoney(p.service, currency)} service` : ''}
                {p.tip ? ` + ${formatMoney(p.tip, currency)} tip` : ''}
                {p.fee ? ` + ${formatMoney(p.fee, currency)} fees` : ''}
                {p.adjustment ? ` ${p.adjustment > 0 ? '+' : '−'} ${formatMoney(Math.abs(p.adjustment), currency)} adj.` : ''}
              </T>
            ) : null}
          </View>
        ))}
        <Divider />
        <Row between>
          <T v="h3">Total</T>
          <T v="h3">{formatMoney(result.total, currency)}</T>
        </Row>
        {result.tax || result.service || result.tip || result.fee || result.discount ? (
          <T v="small" faint>
            Items {formatMoney(result.subtotal, currency)}
            {result.discount ? ` · Discount −${formatMoney(result.discount, currency)}` : ''}
            {result.tax ? ` · Tax ${formatMoney(result.tax, currency)}` : ''}
            {result.service ? ` · Service ${formatMoney(result.service, currency)}` : ''}
            {result.tip ? ` · Tip ${formatMoney(result.tip, currency)}` : ''}
            {result.fee ? ` · Fees ${formatMoney(result.fee, currency)}` : ''}
          </T>
        ) : null}
        {(submitted || result.total > 0) && errors.length ? (
          <View style={{ gap: 4, backgroundColor: c.danger + '14', padding: space.sm, borderRadius: radius.sm }}>
            {errors.map((e) => (
              <Row key={e} gap={6} style={{ alignItems: 'flex-start' }}>
                <Icon name="alert-circle" size={16} color={c.danger} />
                <T v="small" color={c.danger} style={{ flex: 1 }}>
                  {e}
                </T>
              </Row>
            ))}
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}
