import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { friendlyDate, today } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import { investmentStatus } from '@/lib/tracking';
import type { InvestmentKind, ISODate } from '@/lib/types';
import { useAccounts, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Chip, Field, IconButton, Input, ListRow, Row, Screen, SectionHeader, Segmented, T } from '@/ui/components';
import { ValueLine } from '@/ui/charts';
import { confirm } from '@/ui/confirm';
import { confirmed } from '@/ui/motion';
import { AccountField, AmountField, CurrencySheet, DateField } from '@/ui/pickers';
import { KIND_ICON, KIND_LABEL, pct } from '@/ui/tracking';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

type LogKind = 'buy' | 'sell' | 'value';
const LOG_LABEL: Record<LogKind, string> = { buy: 'Bought', sell: 'Sold', value: 'Value' };

export default function InvestmentScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const { active } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.investments.find((i) => i.id === id) : undefined;
  const base = data.settings.baseCurrency;

  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<InvestmentKind>(existing?.kind ?? 'fund');
  const [currency, setCurrency] = useState(existing?.currency ?? base);
  const [note, setNote] = useState(existing?.note ?? '');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [logKind, setLogKind] = useState<LogKind>('buy');
  const [logAmount, setLogAmount] = useState('');
  const [logDate, setLogDate] = useState<ISODate>(today());
  const [logAccount, setLogAccount] = useState<string | undefined>(active[0]?.id);
  const [logError, setLogError] = useState<string | null>(null);

  const status = existing ? investmentStatus(existing, data.investmentLogs) : undefined;

  const save = () => {
    if (!name.trim()) return setError('Name it, e.g. Meezan Islamic Fund.');
    const rid = existing?.id ?? newId();
    upsert('investments', { id: rid, name: name.trim(), kind, currency, note: note.trim() || undefined, archived: existing?.archived });
    confirmed([`inv:${rid}`]);
    // A new holding goes straight to its page so the first purchase can be recorded.
    if (existing) goBack();
    else router.replace({ pathname: '/investment', params: { id: rid } });
  };

  const addLog = () => {
    if (!existing) return;
    const v = parseAmount(logAmount);
    if (v == null || v < 0 || (logKind !== 'value' && v <= 0)) return setLogError(logKind === 'value' ? 'Enter what it is worth now.' : 'Enter the amount.');
    upsert('investmentLogs', { id: newId(), investmentId: existing.id, date: logDate, kind: logKind, amount: v, accountId: logKind === 'value' ? undefined : logAccount });
    setLogAmount('');
    setLogError(null);
  };

  const up = (status?.gain ?? 0) >= 0;

  return (
    <Screen footer={<Button title={existing ? 'Save' : 'Add investment'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? existing.name : 'New investment',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this investment?', 'Its history is deleted too. Account balances go back as if the purchases never happened.', () => {
                      for (const l of data.investmentLogs.filter((l) => l.investmentId === existing.id && !l.deleted)) remove('investmentLogs', l.id);
                      remove('investments', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      {status ? (
        <Card style={{ gap: space.md }}>
          <View>
            <T v="small" muted>
              Worth now
            </T>
            <T v="h1" numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(status.value, existing!.currency)}
            </T>
            <T v="body" color={up ? c.income : c.danger} bold>
              {up ? 'Gain ' : 'Loss '}
              {formatMoney(status.gain, existing!.currency, { sign: true })}
              {status.returnPct != null ? `  (${pct(status.returnPct)})` : ''}
            </T>
          </View>
          {status.series.length > 1 ? <ValueLine values={status.series.map((p) => p.value)} color={up ? c.income : c.danger} /> : null}
          <T v="small" muted>
            {formatMoney(status.invested, existing!.currency)} put in{status.valueDate ? ` · value updated ${friendlyDate(status.valueDate)}` : ' · no value recorded yet'}
          </T>
        </Card>
      ) : null}

      <Field label="Name" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Meezan fund, HBL shares, Gold 10 tola"
        />
      </Field>
      <Field label="Type">
        <Row wrap>
          {(Object.keys(KIND_LABEL) as InvestmentKind[]).map((k) => (
            <Chip key={k} label={KIND_LABEL[k]} icon={KIND_ICON[k]} active={kind === k} onPress={() => setKind(k)} />
          ))}
        </Row>
      </Field>
      {!existing ? (
        <>
          <Field label="Currency">
            <Button title={currency} kind="secondary" small icon="currency-usd" onPress={() => setCurrencyOpen(true)} style={{ alignSelf: 'flex-start' }} />
          </Field>
          <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />
        </>
      ) : null}
      <Field label="Note (optional)">
        <Input value={note} onChangeText={setNote} placeholder="e.g. Monthly SIP" />
      </Field>

      {existing ? (
        <>
          <SectionHeader title="Add to its history" />
          <Card style={{ gap: space.md }}>
            <Segmented<LogKind>
              value={logKind}
              onChange={setLogKind}
              options={[
                { value: 'buy', label: 'Bought' },
                { value: 'sell', label: 'Sold' },
                { value: 'value', label: 'New value' },
              ]}
            />
            <AmountField
              label={logKind === 'value' ? 'Worth today (the whole holding)' : logKind === 'buy' ? 'Amount put in' : 'Amount taken out'}
              value={logAmount}
              onChange={(t) => {
                setLogAmount(t);
                setLogError(null);
              }}
              currency={existing.currency}
              error={logError}
            />
            <DateField label="Date" value={logDate} onChange={setLogDate} />
            {logKind !== 'value' ? (
              <AccountField label={logKind === 'buy' ? 'Paid from (optional)' : 'Paid into (optional)'} value={logAccount} onChange={setLogAccount} allowNone />
            ) : null}
            <Button title="Add" kind="secondary" icon="plus" onPress={addLog} />
          </Card>
          {status && status.logs.length ? (
            <Card style={{ paddingVertical: space.sm }}>
              {[...status.logs].reverse().map((l) => (
                <ListRow
                  key={l.id}
                  icon={l.kind === 'buy' ? 'arrow-down-bold-circle-outline' : l.kind === 'sell' ? 'arrow-up-bold-circle-outline' : 'tag-outline'}
                  iconColor={l.kind === 'buy' ? c.primary : l.kind === 'sell' ? c.warn : c.textMuted}
                  title={`${LOG_LABEL[l.kind]} ${formatMoney(l.amount, existing.currency)}`}
                  subtitle={friendlyDate(l.date)}
                  right={
                    <IconButton
                      icon="close"
                      label="Remove"
                      color={c.textFaint}
                      onPress={() => confirm('Remove this line?', 'The totals update.', () => remove('investmentLogs', l.id), 'Remove')}
                    />
                  }
                />
              ))}
            </Card>
          ) : null}
        </>
      ) : (
        <T v="small" faint>
          Save it first, then record what you put in and what it is worth.
        </T>
      )}
    </Screen>
  );
}
