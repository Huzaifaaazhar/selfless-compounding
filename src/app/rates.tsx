import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { currencyInfo } from '@/lib/currencies';
import { friendlyDate } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import { STALE_AFTER_DAYS, currenciesInUse, rateToBase, snapshotAgeDays } from '@/lib/rates';
import type { CurrencyCode } from '@/lib/types';
import { useData } from '@/state/derived';
import { useStore } from '@/state/store';
import { Button, Card, Icon, IconBubble, Input, Row, Screen, SectionHeader, T } from '@/ui/components';
import { CurrencySheet } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

function RateRow({ code, base, market, custom, onChange }: { code: CurrencyCode; base: CurrencyCode; market: number | null; custom?: number; onChange: (v: number | undefined) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(custom ? String(custom) : '');
  const using = custom ? custom : market;
  return (
    <View style={{ gap: 6, paddingVertical: space.sm }}>
      <Row between>
        <View style={{ flex: 1 }}>
          <T bold>{code}</T>
          <T v="small" muted numberOfLines={1}>
            {currencyInfo(code).name}
          </T>
        </View>
        <View style={{ width: 150 }}>
          <Input
            value={text}
            onChangeText={(t) => {
              const clean = t.replace(/[^\d.,]/g, '');
              setText(clean);
              const n = parseAmount(clean);
              onChange(n && n > 0 ? n : undefined);
            }}
            keyboardType="decimal-pad"
            placeholder={market ? String(Math.round(market * 10000) / 10000) : 'Your rate'}
            style={{ paddingVertical: 8, fontSize: 15 }}
            suffix={<T v="small" muted>{base}</T>}
          />
        </View>
      </Row>
      <Row between>
        <T v="small" color={custom ? c.primary : c.textFaint}>
          {custom ? 'Using your rate' : market ? 'Using the saved market rate' : 'No rate known — enter yours'}
        </T>
        <Row gap={space.sm}>
          <T v="small" muted>
            {using ? `1 ${code} = ${formatMoney(using, base)}` : '—'}
          </T>
          {custom ? (
            <Pressable
              hitSlop={8}
              onPress={() => {
                setText('');
                onChange(undefined);
              }}
            >
              <T v="small" color={c.primary} bold>
                Reset
              </T>
            </Pressable>
          ) : null}
        </Row>
      </Row>
    </View>
  );
}

export default function RatesScreen() {
  const { c } = useTheme();
  const data = useData();
  const raw = useStore((s) => s.rates);
  const status = useStore((s) => s.ratesStatus);
  const refresh = useStore((s) => s.refreshRates);
  const updateSettings = useStore((s) => s.updateSettings);
  const base = data.settings.baseCurrency;
  const custom = data.settings.customRates ?? {};
  const [msg, setMsg] = useState<string | null>(null);
  const [extra, setExtra] = useState<CurrencyCode[]>([]);
  const [pick, setPick] = useState(false);
  const codes = useMemo(() => [...new Set([...currenciesInUse(data), ...extra])].sort(), [data, extra]);
  const age = raw ? snapshotAgeDays(raw) : 0;

  const setCustom = (code: CurrencyCode, value: number | undefined) => {
    const next = { ...custom };
    if (value) next[code] = value;
    else delete next[code];
    updateSettings({ customRates: Object.keys(next).length ? next : undefined });
  };

  const doRefresh = async () => {
    setMsg(null);
    const r = await refresh(true);
    setMsg(r.ok ? 'Rates updated.' : r.offline ? 'You’re offline, so the app keeps using the rates saved on this phone.' : 'Could not download rates right now. The saved rates are still in use.');
  };

  return (
    <Screen title="Exchange rates">
      <Card style={{ gap: space.md }}>
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <IconBubble icon={raw?.source === 'online' ? 'cloud-check' : 'cellphone-check'} color={c.primary} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{raw?.source === 'online' ? 'Downloaded rates' : 'Built-in rates'}</T>
            <T v="small" muted>
              {raw ? `Rates from ${friendlyDate(raw.date)}${age > 0 ? ` (${age} day${age === 1 ? '' : 's'} old)` : ''}` : 'Not available'}
            </T>
          </View>
        </Row>
        <T v="small" muted>
          The app works fully offline: it converts currencies with the rates saved on this phone. Download fresh ones whenever you are online, or set your own rate below.
        </T>
        {age > STALE_AFTER_DAYS ? (
          <T v="small" color={c.warn}>
            These rates are quite old. Refresh them when you have internet, or set your own for the currencies you use most.
          </T>
        ) : null}
        <Button title="Refresh now (needs internet)" icon="refresh" kind="secondary" small loading={status === 'refreshing'} onPress={doRefresh} />
        {msg ? (
          <T v="small" color={msg === 'Rates updated.' ? c.good : c.textMuted}>
            {msg}
          </T>
        ) : null}
      </Card>

      <SectionHeader title={`Your currencies · 1 unit in ${base}`} />
      <Card style={{ paddingVertical: space.sm }}>
        {codes.length ? (
          codes.map((code) => <RateRow key={code} code={code} base={base} market={raw ? rateToBase(raw, code, base) : null} custom={custom[code]} onChange={(v) => setCustom(code, v)} />)
        ) : (
          <T muted style={{ paddingVertical: space.md }}>
            You haven’t used another currency yet. Add one here to set your own rate for it.
          </T>
        )}
        <Row style={{ paddingVertical: space.sm }}>
          <Button title="Add a currency" icon="plus" kind="ghost" small onPress={() => setPick(true)} />
        </Row>
      </Card>
      <CurrencySheet
        visible={pick}
        onClose={() => setPick(false)}
        onSelect={(code) => {
          setExtra((x) => (x.includes(code) ? x : [...x, code]));
        }}
      />
      <Row gap={6} style={{ alignItems: 'flex-start' }}>
        <Icon name="information-outline" size={16} color={c.textFaint} />
        <T v="small" faint style={{ flex: 1 }}>
          Your own rates are saved with your data and follow you to another phone if you use Google Drive sync.
        </T>
      </Row>
    </Screen>
  );
}
