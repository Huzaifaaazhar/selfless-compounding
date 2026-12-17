import { useState } from 'react';
import { View } from 'react-native';
import { GRACE_OPTIONS, isWeakPin, type GraceMs } from '@/lib/applock';
import { useDevice } from '@/state/device';
import { useLock } from '@/state/lock';
import { Button, Card, Icon, Row, Screen, Segmented, T, Toggle } from '@/ui/components';
import { PinPad } from '@/ui/LockScreen';
import { confirmed } from '@/ui/motion';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

type Mode = 'home' | 'verify-change' | 'verify-off' | 'new' | 'again';

export default function AppLockScreen() {
  const { c } = useTheme();
  const lock = useDevice((s) => s.prefs.lock);
  const setLock = useDevice((s) => s.setLock);
  const { hasPin, biometricAvailable, setPin, checkPin, clearPin, lockNow } = useLock();
  const [mode, setMode] = useState<Mode>('home');
  const [len, setLen] = useState<'4' | '6'>('4');
  const [first, setFirst] = useState('');
  const [msg, setMsg] = useState<string | undefined>();
  const [shake, setShake] = useState(0);
  const [reset, setReset] = useState(0);
  const on = lock.enabled && hasPin;

  const back = () => {
    setMode('home');
    setMsg(undefined);
    setFirst('');
  };
  const miss = (text: string) => {
    setMsg(text);
    setShake((k) => k + 1);
  };

  const verified = async (pin: string, next: Mode | 'off') => {
    const r = await checkPin(pin);
    if (r === 'ok') {
      setMsg(undefined);
      if (next === 'off') {
        await clearPin();
        confirmed(['lock']);
        useDevice.getState().setLock({ enabled: false });
        back();
      } else {
        setMode(next);
        setReset((k) => k + 1);
      }
    } else miss(r === 'wait' ? 'Too many tries. Wait a little, then try again.' : 'Wrong PIN.');
  };

  const choose = (pin: string) => {
    if (isWeakPin(pin)) return miss('That one is easy to guess. Try another.');
    setFirst(pin);
    setMsg(undefined);
    setMode('again');
    setReset((k) => k + 1);
  };

  const again = async (pin: string) => {
    if (pin !== first) {
      setFirst('');
      setMode('new');
      return miss('Those did not match. Start again.');
    }
    await setPin(pin);
    confirmed(['lock']);
    back();
  };

  if (mode !== 'home') {
    const titles: Record<Exclude<Mode, 'home'>, string> = {
      'verify-change': 'Enter your current PIN',
      'verify-off': 'Enter your PIN to turn the lock off',
      new: 'Choose a new PIN',
      again: 'Enter it again',
    };
    return (
      <Screen title="App lock" scroll={false}>
        <View style={{ alignItems: 'center', paddingTop: space.xl, gap: space.xl }}>
          <PinPad
            tone="dark"
            // The new PIN keeps its chosen length; checking an old one uses the length it was saved with.
            length={mode === 'verify-change' || mode === 'verify-off' ? useLock.getState().pinLength : Number(len)}
            title={titles[mode]}
            message={msg}
            messageIsError={!!msg}
            shakeKey={shake}
            resetKey={reset}
            onComplete={(pin) => (mode === 'verify-change' ? verified(pin, 'new') : mode === 'verify-off' ? verified(pin, 'off') : mode === 'new' ? choose(pin) : again(pin))}
          />
          <Button title="Cancel" kind="ghost" onPress={back} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="App lock" subtitle="Keep your money private on this phone">
      <Card>
        <Row gap={space.md}>
          <Icon name={on ? 'lock-check-outline' : 'lock-open-variant-outline'} size={28} color={on ? c.good : c.textMuted} />
          <View style={{ flex: 1 }}>
            <T v="h3">{on ? 'The app is locked with a PIN' : 'No lock yet'}</T>
            <T v="small" muted>
              {on ? 'It asks for your PIN when you open it and when you come back to it.' : 'Anyone who picks up your phone can open the app. A PIN stops that.'}
            </T>
          </View>
        </Row>
      </Card>

      {on ? (
        <>
          <Card>
            <T v="h3">Ask for the PIN</T>
            <Segmented<string>
              value={String(lock.grace)}
              onChange={(v) => setLock({ grace: Number(v) as GraceMs })}
              options={GRACE_OPTIONS.map((o) => ({
                value: String(o.value),
                label: o.value === 0 ? 'Always' : o.value === 30_000 ? '30 s' : o.value === 60_000 ? '1 min' : '5 min',
              }))}
            />
            <T v="small" faint>
              {GRACE_OPTIONS.find((o) => o.value === lock.grace)?.label}. This is how long the app can be out of sight before it locks.
            </T>
            {biometricAvailable ? (
              <Toggle label="Unlock with fingerprint or face" hint="Your PIN always works too." value={lock.biometric} onChange={(v) => setLock({ biometric: v })} />
            ) : null}
          </Card>
          <Button title="Lock now" icon="lock" kind="secondary" onPress={lockNow} />
          <Button
            title="Change PIN"
            kind="secondary"
            onPress={() => {
              setMsg(undefined);
              setReset((k) => k + 1);
              setMode('verify-change');
            }}
          />
          <Button
            title="Turn off app lock"
            kind="ghost"
            onPress={() => {
              setMsg(undefined);
              setReset((k) => k + 1);
              setMode('verify-off');
            }}
          />
        </>
      ) : (
        <>
          <Card>
            <T v="h3">How long should the PIN be?</T>
            <Segmented<'4' | '6'>
              value={len}
              onChange={setLen}
              options={[
                { value: '4', label: '4 digits' },
                { value: '6', label: '6 digits' },
              ]}
            />
          </Card>
          <Button
            title="Set a PIN"
            icon="lock"
            onPress={() => {
              setMsg(undefined);
              setFirst('');
              setReset((k) => k + 1);
              setMode('new');
            }}
          />
        </>
      )}

      <T v="small" faint>
        The lock belongs to this phone only. It is never saved to Google Drive, and the PIN is kept as a scrambled value in the secure storage of this phone. If you forget it, the
        only way back in is to erase the copy on this phone and restore from your Drive backup, so keep Drive sync on.
      </T>
      <Button title="Done" kind="ghost" onPress={() => goBack()} />
    </Screen>
  );
}
