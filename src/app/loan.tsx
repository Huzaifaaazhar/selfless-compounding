import { Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { friendlyDate, today } from '@/lib/dates';
import { formatMoney, parseAmount } from '@/lib/money';
import { loanStatus } from '@/lib/tracking';
import type { ISODate } from '@/lib/types';
import { useAccounts, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Card, Field, IconButton, Input, ListRow, ProgressBar, Row, Screen, SectionHeader, Segmented, T, Toggle } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { confirmed } from '@/ui/motion';
import { AccountField, AmountField, CurrencySheet, DateField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function LoanScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const data = useData();
  const { active } = useAccounts();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = id ? data.loans.find((l) => l.id === id) : undefined;
  const base = data.settings.baseCurrency;

  const [direction, setDirection] = useState<'lent' | 'borrowed'>(existing?.direction ?? 'lent');
  const [who, setWho] = useState(existing?.who ?? '');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.principal) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? base);
  const [date, setDate] = useState<ISODate>(existing?.date ?? today());
  const [due, setDue] = useState<ISODate | undefined>(existing?.dueDate);
  // New loans start on your main account so balances stay right; choose "No account" to just track it.
  const [accountId, setAccountId] = useState<string | undefined>(existing ? existing.accountId : active[0]?.id);
  const [note, setNote] = useState(existing?.note ?? '');
  const [closed, setClosed] = useState(!!existing?.closed);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Repayment form
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState<ISODate>(today());
  const [payAccount, setPayAccount] = useState<string | undefined>(existing ? existing.accountId : active[0]?.id);
  const [payError, setPayError] = useState<string | null>(null);

  const status = existing ? loanStatus(existing, data.loanPayments) : undefined;
  const lent = direction === 'lent';

  const save = () => {
    const principal = parseAmount(amount);
    if (!who.trim()) return setError(lent ? 'Who did you lend to?' : 'Who did you borrow from?');
    if (!principal || principal <= 0) return setError('Enter the amount.');
    const rid = existing?.id ?? newId();
    upsert('loans', {
      id: rid,
      direction,
      who: who.trim(),
      name: name.trim() || undefined,
      currency,
      principal,
      date,
      dueDate: due,
      accountId,
      note: note.trim() || undefined,
      closed,
    });
    confirmed([`loan:${rid}`]);
    goBack();
  };

  const addPayment = () => {
    if (!existing) return;
    const v = parseAmount(payAmount);
    if (!v || v <= 0) return setPayError('Enter the amount paid.');
    upsert('loanPayments', { id: newId(), loanId: existing.id, date: payDate, amount: v, accountId: payAccount });
    setPayAmount('');
    setPayError(null);
  };

  return (
    <Screen footer={<Button title={existing ? 'Save' : 'Add loan'} onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Loan' : 'New loan',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  label="Delete"
                  onPress={() =>
                    confirm('Delete this loan?', 'Its repayments are deleted too. Account balances go back as if it never happened.', () => {
                      for (const p of data.loanPayments.filter((p) => p.loanId === existing.id && !p.deleted)) remove('loanPayments', p.id);
                      remove('loans', existing.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      {status ? (
        <Card>
          <Stat
            label={status.settled ? 'Repaid' : lent ? 'Still owed to you' : 'You still owe'}
            value={formatMoney(status.settled ? existing!.principal : status.outstanding, existing!.currency)}
          />
          <T v="small" muted>
            {formatMoney(status.paid, existing!.currency)} of {formatMoney(existing!.principal, existing!.currency)} repaid
          </T>
          <ProgressBar value={status.progress} color={lent ? c.income : c.warn} />
        </Card>
      ) : null}

      <Field label="Type">
        <Segmented<'lent' | 'borrowed'>
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'lent', label: 'I lent' },
            { value: 'borrowed', label: 'I borrowed' },
          ]}
        />
      </Field>
      <Field label={lent ? 'Lent to' : 'Borrowed from'} error={error}>
        <Input
          value={who}
          onChangeText={(t) => {
            setWho(t);
            setError(null);
          }}
          placeholder={lent ? 'e.g. Ali' : 'e.g. HBL, Dad'}
        />
      </Field>
      <AmountField
        big
        label="Amount"
        value={amount}
        onChange={(t) => {
          setAmount(t);
          setError(null);
        }}
        currency={currency}
        onCurrencyPress={() => setCurrencyOpen(true)}
      />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} value={currency} onSelect={setCurrency} />
      <DateField label="Date" value={date} onChange={setDate} />
      <Field label="Due date (optional)" hint="You get a reminder before it if reminders are on.">
        {due ? (
          <Row>
            <Grow>
              <DateField label="" value={due} onChange={setDue} future />
            </Grow>
            <Button title="Clear" kind="ghost" small onPress={() => setDue(undefined)} />
          </Row>
        ) : (
          <Button title="Set a due date" kind="secondary" small icon="calendar-plus" onPress={() => setDue(today())} style={{ alignSelf: 'flex-start' }} />
        )}
      </Field>
      <AccountField label={lent ? 'Paid from (optional)' : 'Received in (optional)'} value={accountId} onChange={setAccountId} allowNone />
      <Field label="Note (optional)">
        <Input value={note} onChangeText={setNote} placeholder="e.g. For the car repair" />
      </Field>
      <Field label="Name (optional)">
        <Input value={name} onChangeText={setName} placeholder="e.g. Car loan" />
      </Field>
      {existing ? <Toggle value={closed} onChange={setClosed} label="Mark as settled" hint="Use this if it was forgiven or settled some other way." /> : null}

      {existing ? (
        <>
          <SectionHeader title={lent ? 'Repayments received' : 'Payments made'} />
          <Card style={{ gap: space.md }}>
            <AmountField
              label="Amount"
              value={payAmount}
              onChange={(t) => {
                setPayAmount(t);
                setPayError(null);
              }}
              currency={existing.currency}
              error={payError}
            />
            <DateField label="Date" value={payDate} onChange={setPayDate} />
            <AccountField label={lent ? 'Received in (optional)' : 'Paid from (optional)'} value={payAccount} onChange={setPayAccount} allowNone />
            <Button title={lent ? 'Record repayment' : 'Record payment'} kind="secondary" icon="plus" onPress={addPayment} />
          </Card>
          {status && status.payments.length ? (
            <Card style={{ paddingVertical: space.sm }}>
              {status.payments.map((p) => (
                <ListRow
                  key={p.id}
                  icon="cash-check"
                  iconColor={c.income}
                  title={formatMoney(p.amount, existing.currency)}
                  subtitle={friendlyDate(p.date)}
                  right={
                    <IconButton
                      icon="close"
                      label="Remove payment"
                      color={c.textFaint}
                      onPress={() => confirm('Remove this payment?', 'The balance goes back.', () => remove('loanPayments', p.id), 'Remove')}
                    />
                  }
                />
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <T v="small" muted>
        {label}
      </T>
      <T v="h1" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
    </View>
  );
}
function Grow({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
}
