import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import type { ReminderPrefs } from '@/lib/devicePrefs';
import { permissionState, requestPermission, sendTest, type NotifyPermission } from '@/services/notifications';
import { useDevice } from '@/state/device';
import { rescheduleReminders } from '@/state/reminders';
import { Button, Card, Chip, Field, Row, Screen, SectionHeader, T, Toggle } from '@/ui/components';
import { notify } from '@/ui/confirm';
import { space, useTheme } from '@/ui/theme';

const DAYS = [0, 1, 2, 3, 7];
const HOURS = [7, 8, 9, 12, 18];
const NIGHT = [19, 20, 21, 22];

const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? ' am' : ' pm'}`;
const dayLabel = (d: number) => (d === 0 ? 'On the day' : d === 1 ? '1 day before' : `${d} days before`);

function Dimmed({ off, children }: { off: boolean; children: ReactNode }) {
  return (
    <View pointerEvents={off ? 'none' : 'auto'} style={{ opacity: off ? 0.5 : 1 }}>
      {children}
    </View>
  );
}

export default function RemindersScreen() {
  const { c } = useTheme();
  const prefs = useDevice((s) => s.prefs.reminders);
  const lockOn = useDevice((s) => s.prefs.lock.enabled);
  const setReminders = useDevice((s) => s.setReminders);
  const [perm, setPerm] = useState<NotifyPermission>('granted');

  useEffect(() => {
    permissionState().then(setPerm);
  }, [prefs.enabled]);

  const turnOn = async (on: boolean) => {
    if (!on) return setReminders({ enabled: false });
    const p = await requestPermission();
    setPerm(p);
    if (p === 'granted') return setReminders({ enabled: true });
    notify(
      p === 'unavailable' ? 'Not available here' : 'Notifications are blocked',
      p === 'unavailable'
        ? 'Reminders work in the phone app. They are not available in a web browser.'
        : 'Allow notifications for Compounding in your phone settings, then turn reminders on again.',
    );
  };

  const set = (patch: Partial<ReminderPrefs>) => setReminders(patch);
  const off = !prefs.enabled;

  const test = async () => {
    await rescheduleReminders();
    const ok = await sendTest();
    notify(
      ok ? 'Test sent' : 'Could not send a test',
      ok ? 'It arrives in about five seconds. Lock the phone to see how it looks.' : 'Check that notifications are allowed for Compounding.',
    );
  };

  return (
    <Screen title="Reminders" subtitle="Nudges before money leaves your account">
      <Card>
        <Toggle value={prefs.enabled} onChange={turnOn} label="Remind me" hint="Reminders are made on this phone and work without internet. Nothing is sent to a server." />
        {perm === 'denied' && prefs.enabled ? (
          <T v="small" color={c.warn}>
            Notifications are blocked in your phone settings, so nothing will arrive. Allow them for Compounding.
          </T>
        ) : null}
      </Card>

      <SectionHeader title="What to remind me about" />
      <Dimmed off={off}>
        <Card style={{ gap: space.md }}>
          <Toggle value={prefs.charges} onChange={(v) => set({ charges: v })} label="Subscriptions and bills" hint="Netflix, internet, gym and anything recurring" />
          <Toggle value={prefs.cards} onChange={(v) => set({ cards: v })} label="Credit card payments" hint="Only while you owe something" />
          <Toggle value={prefs.loans} onChange={(v) => set({ loans: v })} label="Loans" hint="When money you lent or borrowed is due" />
          <Toggle value={prefs.committees} onChange={(v) => set({ committees: v })} label="Committee instalments" hint="And the month you get the pot" />
        </Card>
      </Dimmed>

      <SectionHeader title="When" />
      <Dimmed off={off}>
        <Card style={{ gap: space.md }}>
          <Field label="How early">
            <Row wrap>
              {DAYS.map((d) => (
                <Chip key={d} label={dayLabel(d)} active={prefs.daysBefore === d} onPress={() => set({ daysBefore: d })} />
              ))}
            </Row>
          </Field>
          <Field label="Time of day">
            <Row wrap>
              {HOURS.map((h) => (
                <Chip key={h} label={hourLabel(h)} active={prefs.hour === h} onPress={() => set({ hour: h })} />
              ))}
            </Row>
          </Field>
        </Card>
      </Dimmed>

      <SectionHeader title="Habits" />
      <Dimmed off={off}>
        <Card style={{ gap: space.md }}>
          <Toggle value={prefs.daily} onChange={(v) => set({ daily: v })} label="Log your day" hint="A nightly nudge to record what you spent" />
          {prefs.daily ? (
            <Row wrap>
              {NIGHT.map((h) => (
                <Chip key={h} label={hourLabel(h)} active={prefs.dailyHour === h} onPress={() => set({ dailyHour: h, dailyMinute: 0 })} />
              ))}
            </Row>
          ) : null}
          <Toggle value={prefs.weekly} onChange={(v) => set({ weekly: v })} label="Weekly look-back" hint="Sunday at 6 pm" />
        </Card>
      </Dimmed>

      {lockOn ? (
        <T v="small" faint>
          App lock is on, so reminders leave out amounts. Anyone who sees your lock screen cannot read your numbers.
        </T>
      ) : null}
      {Platform.OS !== 'web' && prefs.enabled ? (
        <Button title="Send a test reminder" kind="secondary" icon="bell-ring-outline" onPress={test} style={{ alignSelf: 'flex-start', marginBottom: 40 }} />
      ) : null}
    </Screen>
  );
}
