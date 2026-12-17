import { memo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fitFontSize, fitToWidth } from '@/lib/fit';
import { useCountUp } from './motion';
import { elevation, font, radius, space, useTheme } from './theme';

/**
 * Guilloche: the interlaced rosette lines printed on banknotes. A family of closed curves whose
 * radius wobbles at a fixed frequency; nudging the phase per curve makes the moiré.
 */
function rosette(cx: number, cy: number, base: number, step: number, amp: number, lobes: number, curves: number): string[] {
  const paths: string[] = [];
  for (let k = 0; k < curves; k++) {
    const r0 = base + k * step;
    const phase = (k * Math.PI) / (curves * 0.9);
    let d = '';
    const n = 180;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const r = r0 + amp * Math.sin(lobes * t + phase);
      const x = cx + r * Math.cos(t);
      const y = cy + r * Math.sin(t);
      d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    paths.push(d + 'Z');
  }
  return paths;
}

const ROSETTE_BIG = rosette(150, 120, 26, 4.2, 5.5, 14, 14);
const ROSETTE_SMALL = rosette(40, 130, 10, 3.2, 3, 9, 7);

/**
 * The balance drawn as a banknote: engraved lines, a border inset from the edge, and a gold
 * security thread. It is the one decorative thing in the app, so everything near it stays plain.
 */
export const Banknote = memo(function Banknote({ children }: { children: ReactNode }) {
  const { dark } = useTheme();
  const paper = dark ? '#124079' : '#0B2D5B';
  const line = 'rgba(255,255,255,0.13)';
  return (
    // Solid drawing: the note is a physical object lying on the page. It casts the app's one shadow, and catches light on its top edge.
    <View style={{ borderRadius: radius.note, ...elevation(2, dark) }}>
      <View style={{ backgroundColor: paper, borderRadius: radius.note, overflow: 'hidden', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.22)' }}>
        <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 340 220" preserveAspectRatio="xMaxYMid slice" style={StyleSheet.absoluteFill}>
          {ROSETTE_BIG.map((d, i) => (
            <Path key={`b${i}`} d={d} stroke={line} strokeWidth={0.8} fill="none" transform="translate(150 -10)" />
          ))}
          {ROSETTE_SMALL.map((d, i) => (
            <Path key={`s${i}`} d={d} stroke={line} strokeWidth={0.7} fill="none" />
          ))}
        </Svg>
        {/* The border, like the printed frame on a note. */}
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 7, left: 7, right: 7, bottom: 7, borderRadius: radius.note - 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' }}
        />
        {/* The security thread. */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: '77%', width: 3, backgroundColor: 'rgba(212,175,55,0.95)' }} />
        <View style={{ padding: space.xl, paddingVertical: space.xl, gap: space.xs }}>{children}</View>
      </View>
    </View>
  );
});

export function NoteLabel({ children }: { children: ReactNode }) {
  return <Text style={{ color: 'rgba(255,255,255,0.78)', fontFamily: font.displayMedium, fontSize: 14 }}>{children}</Text>;
}

/** The whole part is large; cents are small, so a long balance still fits. */
export function NoteAmount({ value, format }: { value: number; format: (n: number) => string }) {
  // Secondary action: the figure rolls to its new value while the note pulses.
  const text = format(useCountUp(value));
  const m = /^(.*\d)(\.\d{1,3})(.*)$/.exec(text);
  const whole = m ? m[1] + m[3] : text;
  const cents = m ? m[2] : '';
  const size = fitFontSize(40, whole.length, 12, 0.6);
  return (
    <Text numberOfLines={1} style={{ color: '#FFFFFF', fontFamily: font.displayHeavy, fontSize: size, lineHeight: Math.round(size * 1.15), letterSpacing: -1.5 }}>
      {whole}
      {cents ? <Text style={{ fontSize: size / 2, letterSpacing: 0, opacity: 0.8 }}>{cents}</Text> : null}
    </Text>
  );
}

/**
 * In / Out / Kept under the balance. Each column is as wide as its figure (so a long "Out" gets
 * more room than a short "In"), and the whole row steps its size down if the figures are long.
 * It stays left of the gold thread.
 */
export function NoteStats({ stats }: { stats: [string, string][] }) {
  const [width, setWidth] = useState(0);
  const gap = space.sm;
  const total = stats.reduce((n, [, v]) => n + v.length, 0);
  // Fit the figures to the row that was actually measured, not to a guess about the screen.
  const size = fitToWidth(16, total, width - gap * (stats.length - 1));
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', marginTop: space.md, maxWidth: '72%', gap }}>
      {stats.map(([label, value]) => (
        <View key={label} style={{ flexGrow: value.length, flexShrink: 1, flexBasis: 0, gap: 1 }}>
          <NoteLabel>{label}</NoteLabel>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: '#FFFFFF', fontFamily: font.display, fontSize: size }}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}
