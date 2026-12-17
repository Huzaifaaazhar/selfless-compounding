import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { currentMonth, friendlyDate, monthLabel, today } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import { committeeMonths, committeeStatus } from '@/lib/tracking';
import { useAccounts, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Chip, Field, IconButton, Input, Row, Screen, SectionHeader, T, Toggle } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { confirmed } from '@/ui/motion';
import { AccountField, AmountField, CurrencySheet } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const int = (v: string, lo: number, hi: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
};

export default function CommitteeScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const { active } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.committees.find((x) => x.id === id) : undefined;
  const base = data.settings.baseCurrency;

  const [name, setName] = useState(existing?.name ?? '');
  const [installment, setInstallment] = useState(existing ? String(existing.installment) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? base);
  const [members, setMembers] = useState(existing ? String(existing.members) : '');
  const [turn, setTurn] = useState(existing ? String(existing.myTurn) : '');
  const [startMonth, setStartMonth] = useState(existing?.startMonth ?? currentMonth());
  const [dueDay, setDueDay] = useState(existing ? String(existing.dueDay) : '5');
  const [accountId, setAccountId] = useState<string | undefined>(existing ? existing.accountId : active[0]?.id);
  const [closed, setClosed] = useState(!!existing?.closed);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = existing ? committeeStatus(existing, data.committeePayments) : undefined;
  const monthList = existing ? committeeMonths(existing) : [];
  const paidMonths = new Set(status?.payments.filter((p) => p.kind === 'paid').map((p) => p.month));

  const save = () => {
    const amt = parseAmount(installment);
    const n = int(members, 2, 120, 0);
    if (!name.trim()) return setError('Name the committee, e.g. Office BC.');
    if (!amt || amt <= 0) return setError('Enter the monthly amount you pay.');
    if (!n) return setError('Enter how many members (and months) it has.');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) return setError('Write the first month like 2027-01 (year, then month).');
    const rid = existing?.id ?? newId();
    upsert('committees', {
      id: rid,
      name: name.trim(),
      currency,
      installment: amt,
      members: n,
      startMonth,
      myTurn: int(turn, 1, n, 1),
      dueDay: int(dueDay, 1, 28, 5),
      accountId,
      closed,
      payout: existing?.payout,
    });
    confirmed([`committee:${rid}`]);
    goBack();
  };

  const toggleMonth = (month: string) => {
    if (!existing) return;
    const found = status?.payments.find((p) => p.kind === 'paid' && p.month === month);
    if (found) remove('committeePayments', found.id);
    else upsert('committeePayments', { id: newId(), committeeId: existing.id, kind: 'paid', month, date: today(), amount: existing.installment, accountId: existing.accountId });
  };

  const receive = () => {
    if (!existing || !status) return;
    upsert('committeePayments', {
      id: newId(),
      committeeId: existing.id,
      kind: 'received',
      month: status.payoutMonth,
      date: today(),
      amount: status.payout,
      accountId: existing.accountId,
    });
  };
  const received = status?.payments.find((p) => p.kind === 'received');

  return (
    <Screen footer={<Button title={existing ? 'Save' : 'Add committee'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? existing.name : 'New committee',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this committee?', 'Its payments are deleted too. Account balances go back as if they never happened.', () => {
                      for (const p of data.committeePayments.filter((p) => p.committeeId === existing.id && !p.deleted)) remove('committeePayments', p.id);
                      remove('committees', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      {status && existing ? (
        <Card style={{ gap: space.md }}>
          <View>
            <T v="small" muted>
              Paid so far · {status.paidMonths} of {existing.members} months
            </T>
            <T v="h1" numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(status.paidTotal, existing.currency)}
            </T>
          </View>
          <Row between>
            <T v="body" muted>
              Still to pay
            </T>
            <T v="h3">{formatMoney(status.remainingTotal, existing.currency)}</T>
          </Row>
          <Row between>
            <T v="body" muted>
              The pot
            </T>
            <T v="h3">{formatMoney(status.payout, existing.currency)}</T>
          </Row>
          <Row between>
            <T v="body">
              You get the pot in{' '}
              <T v="body" bold>
                {monthLabel(status.payoutMonth, true)}
              </T>
            </T>
            {received ? (
              <Chip label={`Received ${friendlyDate(received.date)}`} icon="check" active />
            ) : (
              <Button
                title="I got the pot"
                kind="secondary"
                small
                icon="cash-plus"
                onPress={() =>
                  confirm(
                    'Record the pot as received?',
                    `${formatMoney(status.payout, existing.currency)} is added to ${existing.accountId ? 'the linked account' : 'your records'}.`,
                    receive,
                    'Record',
                  )
                }
              />
            )}
          </Row>
        </Card>
      ) : null}

      <Field label="Name" error={error}>
        <Input
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          placeholder="e.g. Office BC, Family kameti"
        />
      </Field>
      <AmountField
        label="You pay each month"
        value={installment}
        onChange={(t) => {
          setInstallment(t);
          setError(null);
        }}
        currency={currency}
        onCurrencyPress={() => setCurrencyOpen(true)}
      />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />
      <Row>
        <View style={{ flex: 1 }}>
          <Field label="Members" hint="Also the number of months">
            <Input value={members} onChangeText={setMembers} keyboardType="number-pad" maxLength={3} placeholder="e.g. 10" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Your turn" hint="Which month you get the pot">
            <Input value={turn} onChangeText={setTurn} keyboardType="number-pad" maxLength={3} placeholder="e.g. 4" />
          </Field>
        </View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Field label="First month" hint="YYYY-MM">
            <Input value={startMonth} onChangeText={(t) => (/^\d{4}-\d{2}$/.test(t) || t.length < 7 ? setStartMonth(t) : undefined)} placeholder="2027-01" maxLength={7} />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Due day" hint="Day of the month (1-28)">
            <Input value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" maxLength={2} placeholder="5" />
          </Field>
        </View>
      </Row>
      <AccountField label="Paid from (optional)" value={accountId} onChange={setAccountId} allowNone />
      {existing ? <Toggle value={closed} onChange={setClosed} label="Finished" hint="Hides it from reminders and the running list." /> : null}

      {existing ? (
        <>
          <SectionHeader title="Tap a month when you pay it" />
          <Card>
            <Row wrap>
              {monthList.map((m) => (
                <Chip
                  key={m}
                  label={monthLabel(m, true)}
                  icon={paidMonths.has(m) ? 'check' : m === status?.payoutMonth ? 'star-outline' : undefined}
                  active={paidMonths.has(m)}
                  onPress={() => toggleMonth(m)}
                />
              ))}
            </Row>
            <T v="small" faint>
              The star marks the month you get the pot.
            </T>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
