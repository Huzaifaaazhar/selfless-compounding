import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parseAmount } from '@/lib/money';
import type { BudgetMethod } from '@/lib/types';
import { driveSupported } from '@/services/drive';
import { setPassphrase } from '@/services/secrets';
import { useStore } from '@/state/store';
import { Button, Card, Field, IconBubble, Input, Row, Screen, T } from '@/ui/components';
import { CurrencyField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

const METHODS: { value: BudgetMethod; title: string; body: string }[] = [
  { value: '50-30-20', title: '50 / 30 / 20', body: '50% needs, 30% wants, 20% savings. Simple and flexible.' },
  { value: 'zero-based', title: 'Zero-based', body: 'Give every unit of income a job. Most control.' },
  { value: 'envelope', title: 'Envelopes', body: 'Fixed limit per category; stop when it is empty.' },
  { value: 'pay-yourself-first', title: 'Pay yourself first', body: 'Save a fixed % on payday, spend the rest freely.' },
];

export default function Onboarding() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useStore((s) => s.data.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const connectDrive = useStore((s) => s.connectDrive);
  const syncNow = useStore((s) => s.syncNow);
  const sync = useStore((s) => s.sync);
  const [step, setStep] = useState<'welcome' | 'setup' | 'passphrase'>('welcome');
  const [name, setName] = useState(settings.myName === 'Me' ? '' : settings.myName);
  const [currency, setCurrency] = useState(settings.baseCurrency);
  const [salary, setSalary] = useState('');
  const [method, setMethod] = useState<BudgetMethod>(settings.budgetMethod);
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    setBusy(true);
    setError(null);
    const ok = await connectDrive();
    setBusy(false);
    const st = useStore.getState().sync;
    if (st.status === 'needs-passphrase') return setStep('passphrase');
    if (!ok) return setError(st.error ?? 'Sign-in was cancelled.');
    finishAfterRestore();
  };

  const finishAfterRestore = () => {
    const s = useStore.getState().data.settings;
    // If the Drive backup came from a phone that finished setup, we're done.
    if (s.onboarded) return;
    setName(s.myName === 'Me' ? '' : s.myName);
    setCurrency(s.baseCurrency);
    setStep('setup');
  };

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      await setPassphrase(pass);
      await syncNow({ passphrase: pass });
      finishAfterRestore();
    } catch (e) {
      await setPassphrase(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (step === 'welcome') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl, justifyContent: 'space-between' }}>
        <View style={{ gap: space.lg }}>
          <IconBubble icon="sprout" color={c.primary} size={72} />
          <T v="h1">Compounding</T>
          <T muted>Track every rupee, dollar or dirham. Budgets, charts, tips, and bill-splitting with friends — all on your phone.</T>
          <Card style={{ gap: space.md }}>
            {[
              ['shield-lock', 'Your data stays yours', 'No accounts, no servers, no tracking. Data lives on this phone.'],
              ['google-drive', 'Optional Google Drive sync', 'Backed up to a private folder in your own Drive — switch phones and it all comes back.'],
              ['lock', 'Optional encryption', 'Lock backups with a passphrase so even Google cannot read them.'],
              ['wifi-off', 'Works without internet', 'Everything runs on the phone, including receipt scanning and currency conversion. Internet is only used to refresh exchange rates and sync with Google Drive.'],
            ].map(([icon, title, body]) => (
              <Row key={title} gap={space.md} style={{ alignItems: 'flex-start' }}>
                <IconBubble icon={icon} color={c.primary} size={34} />
                <View style={{ flex: 1 }}>
                  <T v="h3">{title}</T>
                  <T v="small" muted>
                    {body}
                  </T>
                </View>
              </Row>
            ))}
          </Card>
        </View>
        <View style={{ gap: space.sm }}>
          {error ? (
            <T v="small" color={c.danger} center>
              {error}
            </T>
          ) : null}
          <Button title="Start fresh" onPress={() => setStep('setup')} />
          {driveSupported ? <Button title="Restore from Google Drive" kind="secondary" icon="google-drive" loading={busy} onPress={restore} /> : null}
        </View>
      </View>
    );
  }

  if (step === 'passphrase') {
    return (
      <Screen
        footer={<Button title="Unlock backup" loading={busy} disabled={!pass} onPress={unlock} />}
        contentStyle={{ paddingTop: insets.top + space.xl }}
      >
        <T v="h1">Backup is encrypted</T>
        <T muted>Enter the passphrase you set on your other phone. It never leaves this device.</T>
        <Field label="Passphrase" error={error ?? (sync.status === 'needs-passphrase' && sync.error?.includes('does not') ? sync.error : null)}>
          <Input value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoFocus placeholder="Backup passphrase" />
        </Field>
        <Button title="Start fresh instead" kind="ghost" onPress={() => setStep('setup')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          title="Let's go"
          onPress={() => updateSettings({ myName: name.trim() || 'Me', baseCurrency: currency, budgetMethod: method, monthlyIncome: parseAmount(salary) || undefined, onboarded: true })}
        />
      }
      contentStyle={{ paddingTop: insets.top + space.lg }}
    >
      <T v="h1">Set up</T>
      <Field label="Your name" hint="Shown to you in split bills.">
        <Input value={name} onChangeText={setName} placeholder="e.g. Ali" />
      </Field>
      <CurrencyField label="Main currency" value={currency} onChange={setCurrency} />
      <Field label="Monthly salary (optional)" hint="Lets you split your salary into buckets and plan your year. You can add it later.">
        <Input value={salary} onChangeText={setSalary} keyboardType="decimal-pad" placeholder="e.g. 150000" />
      </Field>
      <T v="small" faint>
        You can record entries in any currency — everything is converted to your main currency on the dashboard.
      </T>
      <T v="h3" style={{ marginTop: space.md }}>
        Budgeting style
      </T>
      {METHODS.map((m) => (
        <Card key={m.value} onPress={() => setMethod(m.value)} style={method === m.value ? { borderColor: c.primary, borderWidth: 2 } : undefined}>
          <Row between>
            <T v="h3">{m.title}</T>
            {method === m.value ? <IconBubble icon="check" color={c.primary} size={26} /> : null}
          </Row>
          <T v="small" muted>
            {m.body}
          </T>
        </Card>
      ))}
    </Screen>
  );
}
