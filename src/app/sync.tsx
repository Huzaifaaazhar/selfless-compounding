import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { clearKeyCache } from '@/lib/backup';
import { syncStatusText } from '@/lib/autosync';
import { driveSupported } from '@/services/drive';
import { getPassphrase, setPassphrase } from '@/services/secrets';
import { useDevice } from '@/state/device';
import { useStore } from '@/state/store';
import { Button, Card, Field, Icon, IconBubble, Input, Row, Screen, SectionHeader, T, Toggle } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { space, useTheme } from '@/ui/theme';

function ago(ts: number | null): string {
  if (!ts) return 'never';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

export default function SyncScreen() {
  const { c } = useTheme();
  const sync = useStore((s) => s.sync);
  const connectDrive = useStore((s) => s.connectDrive);
  const disconnectDrive = useStore((s) => s.disconnectDrive);
  const syncNow = useStore((s) => s.syncNow);
  const autoSync = useDevice((s) => s.prefs.autoSync);
  const setDevice = useDevice((s) => s.set);
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [hasPass, setHasPass] = useState<boolean | null>(null);
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [unlock, setUnlock] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    getPassphrase().then((p) => setHasPass(!!p));
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const enableEncryption = () =>
    run(async () => {
      if (pass1.length < 8) throw new Error('Use at least 8 characters.');
      if (pass1 !== pass2) throw new Error('Passphrases do not match.');
      await setPassphrase(pass1);
      clearKeyCache();
      setHasPass(true);
      setPass1('');
      setPass2('');
      if (sync.user) await syncNow({ forceUpload: true, passphrase: pass1 });
      setMsg('Encryption is on. Keep your passphrase somewhere safe — it cannot be recovered.');
    });

  const disableEncryption = () =>
    confirm(
      'Turn off encryption?',
      'Your Drive backup will be stored without a passphrase (still private to this app in your Drive).',
      () =>
        run(async () => {
          await setPassphrase(null);
          clearKeyCache();
          setHasPass(false);
          if (sync.user) await syncNow({ forceUpload: true, passphrase: null });
        }),
      'Turn off',
    );

  const unlockWith = () =>
    run(async () => {
      await setPassphrase(unlock);
      try {
        await syncNow({ passphrase: unlock });
        setHasPass(true);
        setUnlock('');
      } catch (e) {
        await setPassphrase(null);
        throw e;
      }
    });

  const statusColor = sync.status === 'error' || sync.status === 'needs-passphrase' ? c.warn : sync.user ? c.primary : c.textFaint;

  return (
    <Screen title="Backup & sync">
      <Card>
        <Row gap={space.md}>
          <IconBubble icon={sync.user ? 'cloud-check' : 'cloud-off-outline'} color={statusColor} size={44} />
          <View style={{ flex: 1 }}>
            <T v="h3">{sync.user ? 'Google Drive sync is on' : 'Sync is off'}</T>
            <T v="small" muted>
              {sync.user ? `${sync.user.email} · last synced ${ago(sync.lastSyncAt)}` : 'Your data is only on this phone.'}
            </T>
          </View>
        </Row>
        {sync.status === 'syncing' ? (
          <T v="small" color={c.primary}>
            Syncing…
          </T>
        ) : null}
        {sync.status === 'offline' ? (
          <T v="small" muted>
            You’re offline. Everything is safe on this phone and will go to Google Drive by itself once you have a connection.
          </T>
        ) : null}
        {sync.error && sync.status !== 'needs-passphrase' ? (
          <T v="small" color={c.danger}>
            {sync.error}
          </T>
        ) : null}
        {!driveSupported ? (
          <T v="small" muted>
            Google Drive sync is available in the Android and iOS app.
          </T>
        ) : sync.user ? (
          <Row>
            <Button style={{ flex: 1 }} title="Sync now" icon="sync" small loading={busy || sync.status === 'syncing'} onPress={() => run(() => syncNow())} />
            <Button
              style={{ flex: 1 }}
              title="Disconnect"
              kind="secondary"
              small
              onPress={() => confirm('Disconnect Google Drive?', 'Your data stays on this phone, and the backup stays in your Drive.', () => disconnectDrive(), 'Disconnect')}
            />
          </Row>
        ) : (
          <Button title="Connect Google Drive" icon="google-drive" loading={busy} onPress={() => run(() => connectDrive())} />
        )}
      </Card>

      {sync.user ? (
        <Card style={{ gap: space.sm }}>
          <Toggle
            value={autoSync}
            onChange={(v) => setDevice({ autoSync: v })}
            label="Keep Drive up to date by itself"
            hint="Syncs a few seconds after every change, when you open the app, every few minutes while it is open, and now and then in the background."
          />
          <T v="small" muted>
            {syncStatusText({ connected: true, enabled: autoSync, status: sync.status, lastSyncAt: sync.lastSyncAt, now })}
          </T>
          <T v="small" faint>
            This switch belongs to this phone only. “Sync now” always works.
          </T>
        </Card>
      ) : null}

      {sync.status === 'needs-passphrase' ? (
        <Card style={{ borderColor: c.warn }}>
          <T v="h3">Enter your backup passphrase</T>
          <T v="small" muted>
            The backup in your Drive is encrypted. Enter the passphrase you set on your other phone.
          </T>
          <Input value={unlock} onChangeText={setUnlock} secureTextEntry autoCapitalize="none" placeholder="Passphrase" />
          {sync.error?.includes('does not') ? (
            <T v="small" color={c.danger}>
              {sync.error}
            </T>
          ) : null}
          <Button title="Unlock" loading={busy} disabled={!unlock} onPress={unlockWith} />
        </Card>
      ) : null}

      <SectionHeader title="Encryption" />
      <Card>
        <Row gap={space.sm}>
          <Icon name={hasPass ? 'lock' : 'lock-open-variant'} color={hasPass ? c.primary : c.textMuted} />
          <T v="h3">{hasPass ? 'Backups are encrypted' : 'Encrypt backups with a passphrase'}</T>
        </Row>
        <T v="small" muted>
          Your backup is sealed on this phone (AES-256-GCM) before upload, so only someone with the passphrase can read it — not Google, and not the app’s developer. If you forget
          it, the backup cannot be recovered.
        </T>
        {hasPass ? (
          <Button title="Turn off encryption" kind="secondary" small onPress={disableEncryption} />
        ) : (
          <>
            <Field label="Passphrase">
              <Input value={pass1} onChangeText={setPass1} secureTextEntry autoCapitalize="none" placeholder="At least 8 characters" />
            </Field>
            <Field label="Repeat passphrase">
              <Input value={pass2} onChangeText={setPass2} secureTextEntry autoCapitalize="none" />
            </Field>
            <Button title="Turn on encryption" icon="lock" loading={busy} disabled={!pass1 || !pass2} onPress={enableEncryption} />
          </>
        )}
        {msg ? (
          <T v="small" color={msg.startsWith('Encryption is on') ? c.good : c.danger}>
            {msg}
          </T>
        ) : null}
      </Card>

      <SectionHeader title="How it works" />
      <Card style={{ gap: space.md }}>
        {[
          ['cellphone', 'Your phone is the source of truth', 'Everything is saved on this device first, so the app works fully offline.'],
          [
            'google-drive',
            'A hidden, app-only folder in your Drive',
            'The app asks only for permission to its own folder (drive.appdata). It cannot see any of your other Drive files, and nothing shows up in your Drive file list.',
          ],
          [
            'swap-horizontal',
            'Switch or add phones',
            'Sign in with the same Google account on another phone and your data comes back. Edits from both phones are merged entry-by-entry.',
          ],
          ['server-off', 'No app server', 'Your phone talks directly to Google. The developer never receives your data.'],
        ].map(([icon, title, body]) => (
          <Row key={title} gap={space.md} style={{ alignItems: 'flex-start' }}>
            <IconBubble icon={icon} color={c.primary} size={32} />
            <View style={{ flex: 1 }}>
              <T bold>{title}</T>
              <T v="small" muted>
                {body}
              </T>
            </View>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
