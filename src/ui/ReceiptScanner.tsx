import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import { parseReceipt, type ParsedReceipt, type ReceiptItem } from '@/lib/receipt';
import { scanReceipt, scanSupported, type ScanSource } from '@/services/scan';
import { Button, Card, Divider, Field, Icon, Input, ListRow, Row, Sheet, T, Toggle } from './components';
import { radius, space, useTheme } from './theme';

export interface ReviewedReceipt {
  merchant?: string;
  date?: string;
  items: ReceiptItem[];
  discount?: number;
  tax?: number;
  service?: number;
  tip?: number;
  fees?: number;
  total?: number;
}

type Purpose = 'split' | 'entry';

/**
 * "Scan receipt" button → choose camera / gallery / paste text → on-device OCR
 * → review & edit sheet → onApply.
 */
export function ScanReceiptButton({
  currency,
  purpose,
  onApply,
  small,
  hint,
  autoOpen,
}: {
  currency: string;
  purpose: Purpose;
  onApply: (r: ReviewedReceipt) => void;
  small?: boolean;
  hint?: string;
  /** Open the photo chooser straight away (used by the quick "Scan" action). */
  autoOpen?: boolean;
}) {
  const { c } = useTheme();
  const [chooser, setChooser] = useState(!!autoOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedReceipt | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const run = async (source: ScanSource) => {
    setChooser(false);
    setError(null);
    setBusy(true);
    try {
      const r = await scanReceipt(source);
      if (r) setParsed(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => setChooser(true)}
        disabled={busy}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: small ? space.sm : space.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: c.primary,
          backgroundColor: c.primarySoft,
          opacity: pressed ? 0.8 : 1,
        })}
      >
        {busy ? <ActivityIndicator color={c.primary} /> : <Icon name="receipt-text-check" size={small ? 20 : 24} color={c.primary} />}
        <View style={{ flex: 1 }}>
          <T v={small ? 'small' : 'h3'} color={c.primary} bold>
            {busy ? 'Reading receipt…' : 'Scan receipt'}
          </T>
          {!small ? (
            <T v="small" muted>
              {hint ?? 'Read items, tax and total from a photo — on your phone, nothing is uploaded.'}
            </T>
          ) : null}
        </View>
      </Pressable>
      {error ? (
        <T v="small" color={c.danger}>
          {error}
        </T>
      ) : null}

      <Sheet visible={chooser} onClose={() => setChooser(false)} title="Scan receipt">
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
          {scanSupported ? (
            <>
              <ListRow icon="camera" title="Take a photo" subtitle="Lay the receipt flat, fill the frame, avoid shadows" onPress={() => run('camera')} />
              <ListRow icon="image" title="Choose from gallery" subtitle="Screenshots of e-receipts work too" onPress={() => run('library')} />
            </>
          ) : (
            <T v="small" muted style={{ paddingVertical: space.sm }}>
              Photo scanning works in the Android and iOS app. You can paste receipt text here.
            </T>
          )}
          <ListRow
            icon="clipboard-text"
            title="Paste receipt text"
            subtitle="From an email or e-receipt"
            onPress={() => {
              setChooser(false);
              setPasting(true);
            }}
          />
          <T v="small" faint style={{ marginTop: space.sm }}>
            Receipts are read on this phone and the photo is deleted right after. Nothing is sent anywhere.
          </T>
        </View>
      </Sheet>

      <Sheet visible={pasting} onClose={() => setPasting(false)} title="Paste receipt text">
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
          <Input
            value={pasteText}
            onChangeText={setPasteText}
            multiline
            placeholder={'Chicken Karahi   1,800\nNaan x4   240\nGST 16%   326\nTotal   2,366'}
            style={{ minHeight: 160, textAlignVertical: 'top' }}
          />
          <Button
            title="Read text"
            disabled={!pasteText.trim()}
            onPress={() => {
              setParsed(parseReceipt(pasteText.split(/\r?\n/)));
              setPasting(false);
              setPasteText('');
            }}
          />
        </View>
      </Sheet>

      {parsed ? (
        <ReceiptReview
          receipt={parsed}
          currency={currency}
          purpose={purpose}
          onClose={() => setParsed(null)}
          onApply={(r) => {
            setParsed(null);
            onApply(r);
          }}
        />
      ) : null}
    </>
  );
}

interface DraftLine {
  on: boolean;
  name: string;
  qty: string;
  price: string;
}

function ReceiptReview({
  receipt,
  currency,
  purpose,
  onClose,
  onApply,
}: {
  receipt: ParsedReceipt;
  currency: string;
  purpose: Purpose;
  onClose: () => void;
  onApply: (r: ReviewedReceipt) => void;
}) {
  const { c } = useTheme();
  const [merchant, setMerchant] = useState(receipt.merchant ?? '');
  const [useDate, setUseDate] = useState(!!receipt.date);
  const [lines, setLines] = useState<DraftLine[]>(receipt.items.map((i) => ({ on: true, name: i.name, qty: String(i.quantity), price: String(i.price) })));
  const charges = (
    [
      ['discount', 'Discount', receipt.discount, undefined],
      ['tax', 'Tax', receipt.tax, receipt.taxPct],
      ['service', 'Service charge', receipt.service, receipt.servicePct],
      ['tip', 'Tip', receipt.tip, undefined],
      ['fees', 'Delivery / fees', receipt.fees, undefined],
    ] as const
  ).filter(([, , v]) => v != null && v > 0);
  const [chargeOn, setChargeOn] = useState<Record<string, boolean>>(Object.fromEntries(charges.map(([k]) => [k, true])));
  const [total, setTotal] = useState(receipt.total != null ? String(receipt.total) : '');
  const [showText, setShowText] = useState(false);

  const items: ReceiptItem[] = lines
    .filter((l) => l.on && l.name.trim())
    .map((l) => {
      const quantity = parseAmount(l.qty) || 1;
      const price = parseAmount(l.price) ?? 0;
      return { name: l.name.trim(), quantity, price, total: Math.round(quantity * price * 100) / 100 };
    });
  const itemsSum = items.reduce((a, i) => a + i.total, 0);
  const totalNum = parseAmount(total) ?? undefined;
  const v = (k: string, val?: number) => (chargeOn[k] ? val : undefined);

  const apply = () =>
    onApply({
      merchant: merchant.trim() || undefined,
      date: useDate ? receipt.date : undefined,
      items,
      discount: v('discount', receipt.discount),
      tax: v('tax', receipt.tax),
      service: v('service', receipt.service),
      tip: v('tip', receipt.tip),
      fees: v('fees', receipt.fees),
      total: totalNum,
    });

  const patch = (i: number, p: Partial<DraftLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  return (
    <Sheet visible onClose={onClose} title="Check the receipt">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
        <Field label="Place">
          <Input value={merchant} onChangeText={setMerchant} placeholder="Shop or restaurant" />
        </Field>
        {receipt.date ? <Toggle value={useDate} onChange={setUseDate} label={`Use receipt date (${friendlyDate(receipt.date)})`} /> : null}

        {receipt.warnings.length ? (
          <View style={{ gap: 4, backgroundColor: c.warn + '1A', padding: space.sm, borderRadius: radius.sm }}>
            {receipt.warnings.map((w) => (
              <Row key={w} gap={6} style={{ alignItems: 'flex-start' }}>
                <Icon name="alert" size={16} color={c.warn} />
                <T v="small" style={{ flex: 1 }}>
                  {w}
                </T>
              </Row>
            ))}
          </View>
        ) : null}

        <Card style={{ gap: space.sm, padding: space.md }}>
          <Row between>
            <T v="label" muted>
              Items ({items.length})
            </T>
            <T v="small" muted>
              qty × price
            </T>
          </Row>
          {lines.map((l, i) => (
            <Row key={i} gap={6}>
              <Pressable onPress={() => patch(i, { on: !l.on })} hitSlop={8} accessibilityLabel={l.on ? 'Exclude item' : 'Include item'}>
                <Icon name={l.on ? 'checkbox-marked' : 'checkbox-blank-outline'} color={l.on ? c.primary : c.textFaint} />
              </Pressable>
              <View style={{ flex: 1, opacity: l.on ? 1 : 0.45 }}>
                <Input value={l.name} onChangeText={(t) => patch(i, { name: t })} style={{ paddingVertical: 8, fontSize: 14 }} />
              </View>
              <View style={{ width: 46, opacity: l.on ? 1 : 0.45 }}>
                <Input value={l.qty} onChangeText={(t) => patch(i, { qty: t })} keyboardType="decimal-pad" style={{ paddingVertical: 8, fontSize: 14 }} />
              </View>
              <View style={{ width: 86, opacity: l.on ? 1 : 0.45 }}>
                <Input value={l.price} onChangeText={(t) => patch(i, { price: t })} keyboardType="decimal-pad" style={{ paddingVertical: 8, fontSize: 14 }} />
              </View>
            </Row>
          ))}
          <Button title="Add a line" kind="ghost" small icon="plus" onPress={() => setLines((ls) => [...ls, { on: true, name: '', qty: '1', price: '' }])} />
          <Divider />
          <Row between>
            <T v="small" muted>
              Items total
            </T>
            <T v="small" bold>
              {formatMoney(itemsSum, currency)}
            </T>
          </Row>
          {charges.map(([k, label, val, pct]) => (
            <Pressable key={k} onPress={() => setChargeOn((s) => ({ ...s, [k]: !s[k] }))}>
              <Row between>
                <Row gap={6}>
                  <Icon name={chargeOn[k] ? 'checkbox-marked' : 'checkbox-blank-outline'} size={18} color={chargeOn[k] ? c.primary : c.textFaint} />
                  <T v="small">
                    {label}
                    {pct ? ` (${pct}%)` : ''}
                  </T>
                </Row>
                <T v="small" bold color={chargeOn[k] ? c.text : c.textFaint}>
                  {k === 'discount' ? '−' : ''}
                  {formatMoney(val ?? 0, currency)}
                </T>
              </Row>
            </Pressable>
          ))}
        </Card>

        <Field label="Total on receipt" hint={purpose === 'split' ? 'Used to check the split adds up exactly.' : 'This becomes the amount of the entry.'}>
          <Input value={total} onChangeText={setTotal} keyboardType="decimal-pad" placeholder={String(itemsSum)} prefix={currency} />
        </Field>

        <Pressable onPress={() => setShowText(!showText)}>
          <Row gap={4}>
            <Icon name={showText ? 'chevron-up' : 'chevron-down'} size={16} color={c.textMuted} />
            <T v="small" muted>
              {showText ? 'Hide' : 'Show'} scanned text
            </T>
          </Row>
        </Pressable>
        {showText ? (
          <View style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.sm, padding: space.sm }}>
            {receipt.rows.map((r, i) => (
              <T key={i} v="small" muted style={{ fontFamily: 'monospace' }}>
                {r}
              </T>
            ))}
          </View>
        ) : null}

        <Button
          title={purpose === 'split' ? `Add ${items.length} item${items.length === 1 ? '' : 's'} to bill` : `Use ${formatMoney(totalNum ?? itemsSum, currency)}`}
          icon="check"
          disabled={purpose === 'split' ? items.length === 0 && !totalNum : !(totalNum ?? itemsSum)}
          onPress={apply}
        />
      </ScrollView>
    </Sheet>
  );
}
