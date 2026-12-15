import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform } from 'react-native';
import { parseBackup, openBackup, PassphraseRequiredError } from '@/lib/backup';
import { entriesToCsv } from '@/lib/csv';
import { today } from '@/lib/dates';
import { mergeData } from '@/lib/merge';
import { parseAmount } from '@/lib/money';
import type { BudgetMethod, ThemePref } from '@/lib/types';
import { getPassphrase } from '@/services/secrets';
import { readPickedFile, writeCacheFile } from '@/services/storage';
import { exportBackupJson } from '@/services/sync';
import { useData, useLedger } from '@/state/derived';
import { useStore } from '@/state/store';
import { Card, Field, Input, ListRow, MoreOptions, Screen, SectionHeader, Segmented, T, Button } from '@/ui/components';
import { notify } from '@/ui/confirm';
import { CurrencyField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';

async function shareFile(name: string, text: string, mimeType: string) {
  const uri = await writeCacheFile(name, text);
  if (Platform.OS !== 'web' && (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(uri, { mimeType, dialogTitle: name });
  }
}

export default function More() {
  const { c } = useTheme();
  const data = useData();
  const entries = useLedger();
  const sync = useStore((s) => s.sync);
  const updateSettings = useStore((s) => s.updateSettings);
  const replaceData = useStore((s) => s.replaceData);
  const s = data.settings;
  const [name, setName] = useState(s.myName);
  const [importPass, setImportPass] = useState<{ json: string } | null>(null);
  const [pass, setPass] = useState('');

  const doImport = async (json: string, passphrase?: string) => {
    try {
      const file = parseBackup(json);
      const incoming = await openBackup(file, passphrase);
      replaceData(mergeData(useStore.getState().data, incoming));
      setImportPass(null);
      setPass('');
      notify('Imported', 'The backup was merged with the data on this phone.');
    } catch (e) {
      if (e instanceof PassphraseRequiredError) return setImportPass({ json });
      notify('Import failed', e instanceof Error ? e.message : String(e));
    }
  };

  const pickImport = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    await doImport(await readPickedFile(res.assets[0].uri));
  };

  return (
    <Screen>
      <SectionHeader title="Sync & privacy" />
      <Card style={{ paddingVertical: space.sm }}>
        <ListRow
          icon="google-drive"
          iconColor={sync.user ? c.primary : c.textMuted}
          title="Backup & sync"
          subtitle={sync.user ? `Google Drive · ${sync.user.email}` : 'Off — data is only on this phone'}
          chevron
          onPress={() => router.push('/sync')}
        />
        <ListRow icon="shield-lock" iconColor={c.primary} title="How your data is handled" subtitle="No servers, no tracking" chevron onPress={() => router.push('/privacy')} />
      </Card>

      <SectionHeader title="Money" />
      <Card style={{ paddingVertical: space.sm }}>
        <ListRow icon="chart-donut" title="Salary split" subtitle="Divide your salary into percentage buckets" chevron onPress={() => router.push('/allocation')} />
        <ListRow icon="flag-checkered" title="Year plan & goals" subtitle="What you need to survive, plus your goals" chevron onPress={() => router.push('/year-plan')} />
        <ListRow icon="table-edit" title="Year budget grid" subtitle="Plan every expense for all 12 months" chevron onPress={() => router.push('/year-budget')} />
        <ListRow icon="currency-usd" title="Exchange rates" subtitle="Built in, so it works offline · set your own" chevron onPress={() => router.push('/rates')} />
        <ListRow icon="wallet" title="Accounts" subtitle="Cash, bank, cards, wallets" chevron onPress={() => router.push('/accounts')} />
        <ListRow icon="shape" title="Categories" subtitle="Add or edit categories & sub-categories" chevron onPress={() => router.push('/categories')} />
        <ListRow icon="credit-card-clock" title="Subscriptions" subtitle="Netflix, Spotify, gym… what, when and which card" chevron onPress={() => router.push('/subscriptions')} />
        <ListRow icon="repeat" title="Recurring" subtitle="Salary, rent, internet, subscriptions" chevron onPress={() => router.push('/recurring')} />
        <ListRow icon="lightbulb-on" title="Money tips" chevron onPress={() => router.push('/tips')} />
      </Card>

      <SectionHeader title="Preferences" />
      <Card style={{ gap: space.md }}>
        <Field label="Your name">
          <Input
            value={name}
            onChangeText={setName}
            onEndEditing={() => updateSettings({ myName: name.trim() || 'Me' })}
            onBlur={() => updateSettings({ myName: name.trim() || 'Me' })}
          />
        </Field>
        <CurrencyField label="Main currency" value={s.baseCurrency} onChange={(cur) => updateSettings({ baseCurrency: cur })} />
        <Field label="Monthly salary" hint="Used by the salary split and the year plan.">
          <Input
            value={s.monthlyIncome ? String(s.monthlyIncome) : ''}
            keyboardType="decimal-pad"
            placeholder="e.g. 166993"
            onChangeText={(v) => updateSettings({ monthlyIncome: parseAmount(v) || undefined })}
          />
        </Field>
        <Field label="Theme">
          <Segmented<ThemePref>
            value={s.theme}
            onChange={(v) => updateSettings({ theme: v })}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'system', label: 'System' },
            ]}
          />
        </Field>
        <MoreOptions label="Budgeting style & bill defaults">
          <Field label="Budgeting style">
            <Segmented<BudgetMethod>
              value={s.budgetMethod}
              onChange={(v) => updateSettings({ budgetMethod: v })}
              options={[
                { value: '50-30-20', label: '50/30/20' },
                { value: 'zero-based', label: 'Zero' },
                { value: 'envelope', label: 'Envelope' },
                { value: 'pay-yourself-first', label: 'Save 1st' },
              ]}
            />
          </Field>
          <Field label="Savings target" hint="% of income — used for tips and pay-yourself-first.">
            <Segmented
              value={String(s.savingsTargetPct)}
              onChange={(v) => updateSettings({ savingsTargetPct: Number(v) })}
              options={['10', '15', '20', '30', '40'].map((v) => ({ value: v, label: `${v}%` }))}
            />
          </Field>
          <Field label="Default tax on bills (%)" hint="Pre-filled when you split a restaurant bill.">
            <Input value={String(s.defaultTaxPct || '')} keyboardType="decimal-pad" placeholder="e.g. 16" onChangeText={(v) => updateSettings({ defaultTaxPct: Number(v) || 0 })} />
          </Field>
          <Field label="Default service charge (%)">
            <Input
              value={String(s.defaultServicePct || '')}
              keyboardType="decimal-pad"
              placeholder="e.g. 10"
              onChangeText={(v) => updateSettings({ defaultServicePct: Number(v) || 0 })}
            />
          </Field>
        </MoreOptions>
      </Card>

      <SectionHeader title="Your data" />
      <Card style={{ paddingVertical: space.sm }}>
        <ListRow
          icon="file-delimited"
          title="Export to CSV"
          subtitle="Open in Excel or Google Sheets"
          onPress={() => shareFile(`compounding-${today()}.csv`, entriesToCsv(data, entries), 'text/csv')}
        />
        <ListRow
          icon="code-json"
          title="Export full backup (JSON)"
          subtitle="Uses your backup passphrase if set"
          onPress={async () => shareFile(`compounding-backup-${today()}.json`, await exportBackupJson(data, (await getPassphrase()) ?? undefined), 'application/json')}
        />
        <ListRow icon="file-import" title="Import backup" subtitle="Merges with what's on this phone" onPress={pickImport} />
      </Card>
      {importPass ? (
        <Card>
          <T v="h3">Encrypted backup</T>
          <Input value={pass} onChangeText={setPass} secureTextEntry placeholder="Backup passphrase" autoCapitalize="none" />
          <Button title="Unlock & import" onPress={() => doImport(importPass.json, pass)} disabled={!pass} />
        </Card>
      ) : null}

      <T v="small" faint center style={{ marginTop: space.lg }}>
        Compounding 1.0 · {data.transactions.filter((t) => !t.deleted).length} entries · {data.splits.filter((x) => !x.deleted).length} shared bills
      </T>
    </Screen>
  );
}
