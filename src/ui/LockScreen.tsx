/**
 * The app lock screen and the PIN pad it is built from. The pad is also used
 * when choosing a PIN in settings, so the two always look the same.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { secondsLeft, triesBeforeWait } from '@/lib/applock';
import { DURATION, SPRING } from '@/lib/motion';
import { useDevice } from '@/state/device';
import { useLock } from '@/state/lock';
import { useStore } from '@/state/store';
import { useAnimatedValue } from './anim';
import { Icon } from './components';
import { confirm } from './confirm';
import * as feedback from './haptics';
import { Keycap, Press, ease, useReduceMotion } from './motion';
import { font, radius, space, useTheme } from './theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Dots, keys and a shake for a wrong PIN. `onComplete` runs as soon as the last digit is typed. */
export function PinPad({
  length,
  onComplete,
  title,
  message,
  messageIsError,
  disabled,
  onBiometric,
  shakeKey = 0,
  resetKey = 0,
  tone = 'light',
}: {
  length: number;
  onComplete: (pin: string) => void;
  title: string;
  message?: string;
  messageIsError?: boolean;
  disabled?: boolean;
  /** Shows a fingerprint key beside 0. */
  onBiometric?: () => void;
  /** Change this to shake the dots (a wrong PIN). */
  shakeKey?: number;
  /** Change this to clear the digits typed so far. */
  resetKey?: number;
  /** `light` = white on the blue lock screen; `dark` = ink on the normal background. */
  tone?: 'light' | 'dark';
}) {
  const { c } = useTheme();
  const reduce = useReduceMotion();
  const [pin, setPin] = useState('');
  const shake = useAnimatedValue(0);
  const ink = tone === 'light' ? '#FFFFFF' : c.text;
  const soft = tone === 'light' ? 'rgba(255,255,255,0.7)' : c.textMuted;
  const keyBg = tone === 'light' ? 'rgba(255,255,255,0.16)' : c.surface;
  const keyEdge = tone === 'light' ? 'rgba(0,0,0,0.32)' : c.border;

  // Clearing the digits when a parent asks (a new step, a wrong PIN) is done while rendering, not in an effect.
  const [seen, setSeen] = useState({ resetKey, shakeKey });
  if (seen.resetKey !== resetKey || seen.shakeKey !== shakeKey) {
    setSeen({ resetKey, shakeKey });
    setPin('');
  }

  useEffect(() => {
    if (!shakeKey || reduce) return;
    // Follow through: it throws to one side, then settles with a wobble.
    shake.setValue(14);
    Animated.spring(shake, { toValue: 0, ...SPRING.follow, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [shakeKey, reduce, shake]);

  const press = (d: string) => {
    if (disabled || pin.length >= length) return;
    feedback.tap();
    const next = pin + d;
    setPin(next);
    if (next.length === length) setTimeout(() => onComplete(next), 90);
  };
  const back = () => {
    if (disabled) return;
    feedback.tap();
    setPin((p) => p.slice(0, -1));
  };

  const key = (label: ReactNode, onPress: () => void, a11y: string) => (
    <Keycap
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      face={keyBg}
      edge={keyEdge}
      radius={18}
      depth={5}
      minHeight={62}
      style={{ width: 82 }}
      faceStyle={{ alignItems: 'center', justifyContent: 'center' }}
    >
      {label}
    </Keycap>
  );
  const blank = <View style={{ width: 82, height: 67 }} />;

  return (
    <View style={{ alignItems: 'center', gap: space.xl }}>
      <View style={{ alignItems: 'center', gap: space.sm, minHeight: 74 }}>
        <Text style={{ color: ink, fontFamily: font.display, fontSize: 22, letterSpacing: -0.4 }}>{title}</Text>
        <Animated.View
          style={{ flexDirection: 'row', gap: 14, height: 18, alignItems: 'center', transform: [{ translateX: shake }] }}
          accessibilityLabel={`${pin.length} of ${length} digits entered`}
        >
          {Array.from({ length }, (_, i) => (
            <View key={i} style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: ink, backgroundColor: i < pin.length ? ink : 'transparent' }} />
          ))}
        </Animated.View>
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: messageIsError ? (tone === 'light' ? '#F2D98A' : c.danger) : soft, fontSize: 14, textAlign: 'center', minHeight: 20 }}
        >
          {message ?? ' '}
        </Text>
      </View>
      <View style={{ gap: 14 }}>
        {[0, 1, 2].map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 18 }}>
            {KEYS.slice(r * 3, r * 3 + 3).map((k) => (
              <View key={k}>{key(<Text style={{ color: ink, fontFamily: font.display, fontSize: 30 }}>{k}</Text>, () => press(k), k)}</View>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 18 }}>
          {onBiometric ? key(<Icon name="fingerprint" size={32} color={ink} />, onBiometric, 'Unlock with fingerprint or face') : blank}
          {key(<Text style={{ color: ink, fontFamily: font.display, fontSize: 30 }}>0</Text>, () => press('0'), '0')}
          {key(<Icon name="backspace-outline" size={28} color={ink} />, back, 'Delete last digit')}
        </View>
      </View>
    </View>
  );
}

/** Covers the whole app until the right PIN (or a fingerprint) is given. Mount once, above everything. */
export function LockGate() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { ready, locked, covered, hasPin, pinLength, attempts, biometricAvailable, unlockWithPin, unlockWithBiometric } = useLock();
  const lockPrefs = useDevice((s) => s.prefs.lock);
  const resetAll = useStore((s) => s.resetEverything);
  const [shakeKey, setShakeKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<string | undefined>();
  const fade = useAnimatedValue(1);
  const triedBio = useRef(false);

  const showing = !ready || locked || covered;
  const waiting = secondsLeft(attempts, now);

  // Fade in at once, fade out gently: leaving the lock should feel like the app opening.
  useEffect(() => {
    if (showing) fade.setValue(1);
    else if (reduce) fade.setValue(0);
    else Animated.timing(fade, { toValue: 0, duration: DURATION.base, easing: ease.in, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [showing, reduce, fade]);

  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [waiting]);

  const tryBio = async () => {
    const ok = await unlockWithBiometric();
    if (!ok) setNote(undefined);
  };

  // Offer the fingerprint prompt straight away when the lock screen appears.
  useEffect(() => {
    if (locked && !covered && biometricAvailable && lockPrefs.biometric) {
      if (!triedBio.current) {
        triedBio.current = true;
        tryBio();
      }
    } else if (!locked) triedBio.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked, covered, biometricAvailable, lockPrefs.biometric]);

  // The cover shown while the app is in the switcher is just the blue panel, with nothing on it.
  const bare = !locked && (covered || !ready);

  const submit = async (pin: string) => {
    const r = await unlockWithPin(pin);
    setNow(Date.now());
    if (r === 'ok') {
      feedback.success();
      setNote(undefined);
    } else {
      setShakeKey((k) => k + 1);
      const left = triesBeforeWait(useLock.getState().attempts.failed);
      setNote(r === 'wait' ? undefined : `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left before a short wait.`);
    }
  };

  const forgot = () =>
    confirm(
      'Forgot your PIN?',
      'The PIN cannot be recovered. To get back in, this phone erases its copy of your data and the lock. If you backed up to Google Drive, sign in again to restore everything. Without a backup the data on this phone is lost.',
      async () => {
        await resetAll();
      },
      'Erase and reset',
    );

  return (
    <Animated.View
      accessibilityViewIsModal={showing}
      accessibilityElementsHidden={!showing}
      importantForAccessibility={showing ? 'yes' : 'no-hide-descendants'}
      pointerEvents={showing ? 'auto' : 'none'}
      style={{
        ...StyleSheet.absoluteFill,
        zIndex: 100,
        backgroundColor: c.primary,
        opacity: fade,
        paddingTop: insets.top + space.xxl,
        paddingBottom: insets.bottom + space.xl,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      {bare ? null : (
        <>
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Icon name="lock-outline" size={26} color="#FFFFFF" />
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontFamily: font.displayMedium, fontSize: 14 }}>Compounding</Text>
          </View>
          {hasPin ? (
            <PinPad
              length={pinLength}
              title="Enter your PIN"
              message={waiting ? `Too many tries. Try again in ${waiting >= 60 ? `${Math.ceil(waiting / 60)} min` : `${waiting} s`}.` : note}
              messageIsError={!!waiting || !!note}
              disabled={waiting > 0}
              shakeKey={shakeKey}
              onComplete={submit}
              onBiometric={biometricAvailable && lockPrefs.biometric ? tryBio : undefined}
            />
          ) : null}
          <Press accessibilityRole="button" onPress={forgot} style={{ minHeight: 44, paddingHorizontal: space.lg, justifyContent: 'center', borderRadius: radius.pill }}>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14 }}>Forgot PIN?</Text>
          </Press>
        </>
      )}
    </Animated.View>
  );
}
