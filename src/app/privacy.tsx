import { View } from 'react-native';
import { Card, IconBubble, Row, Screen, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const POINTS: [string, string, string][] = [
  ['cellphone-lock', 'Stored on your phone', "All entries, budgets, friends and bills are saved in the app's private storage on this device. Other apps can't read it."],
  ['server-off', 'No servers, no accounts', 'There is no Compounding server and no sign-up. The developer never receives, stores or sees your data.'],
  ['google-drive', 'Optional Google Drive backup', "If you turn on sync, the app uploads one backup file straight from your phone to a hidden, app-only folder in your own Google Drive (the drive.appdata permission). It can't see your other Drive files."],
  ['lock', 'Optional end-to-end encryption', 'With a backup passphrase, the file is encrypted with AES-256-GCM on your phone before upload. Google only ever stores unreadable ciphertext.'],
  ['receipt-text-check', 'Receipt scanning on your phone', 'Receipt photos are read by the phone itself (Apple Vision on iPhone, Google ML Kit built into the app on Android), so scanning works with no internet. The photo is deleted right after reading and never uploaded.'],
  ['currency-usd', 'Exchange rates', 'The app ships with a built-in set of exchange rates, so it works with no internet at all, and you can set your own rates. When you are online it may refresh them from a free public feed (jsDelivr / Cloudflare), at most twice a day. The request contains no personal data.'],
  ['chart-bar', 'No analytics or ads', 'No tracking SDKs, no ads, no crash reporting that sends data anywhere.'],
  ['delete', 'You are in control', 'Export to CSV/JSON any time. Uninstalling removes local data; you can remove the Drive backup from Google Drive › Settings › Manage apps.'],
];

export default function Privacy() {
  const { c } = useTheme();
  return (
    <Screen title="Privacy">
      <T muted>Short version: your money data never leaves your control.</T>
      {POINTS.map(([icon, title, body]) => (
        <Card key={title}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <IconBubble icon={icon} color={c.primary} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h3">{title}</T>
              <T v="small" muted>
                {body}
              </T>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
