/** Lightweight SVG charts (no charting dependency). */
import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { formatMoney } from '@/lib/money';
import { Row, T } from './components';
import { MaskReveal } from './motion';
import { space, useTheme } from './theme';

export interface Slice {
  id: string;
  label: string;
  value: number;
  color: string;
}

function arc(cx: number, cy: number, r: number, start: number, end: number): string {
  const large = end - start > Math.PI ? 1 : 0;
  const x1 = cx + r * Math.cos(start);
  const y1 = cy + r * Math.sin(start);
  const x2 = cx + r * Math.cos(end);
  const y2 = cy + r * Math.sin(end);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

function DonutInner({ slices, size = 168, thickness = 22, currency, centerLabel }: { slices: Slice[]; size?: number; thickness?: number; currency: string; centerLabel?: string }) {
  const { c } = useTheme();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const r = (size - thickness) / 2;
  const cx = size / 2;
  const gap = slices.length > 1 ? 0.025 : 0;
  let angle = -Math.PI / 2;
  const sel = slices.find((s) => s.id === active);

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={cx} cy={cx} r={r} stroke={c.track} strokeWidth={thickness} fill="none" />
        {total > 0 &&
          slices.map((s) => {
            const sweep = (s.value / total) * Math.PI * 2;
            const start = angle + gap / 2;
            const end = angle + sweep - gap / 2;
            angle += sweep;
            if (sweep >= Math.PI * 2 - 0.001) {
              return (
                <Circle
                  key={s.id}
                  cx={cx}
                  cy={cx}
                  r={r}
                  stroke={s.color}
                  strokeWidth={thickness}
                  fill="none"
                  opacity={active && active !== s.id ? 0.35 : 1}
                  onPress={() => setActive(s.id)}
                />
              );
            }
            if (end <= start) return null;
            return (
              <Path
                key={s.id}
                d={arc(cx, cx, r, start, end)}
                stroke={s.color}
                strokeWidth={active === s.id ? thickness + 6 : thickness}
                strokeLinecap="butt"
                fill="none"
                opacity={active && active !== s.id ? 0.35 : 1}
                onPress={() => setActive(active === s.id ? null : s.id)}
              />
            );
          })}
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center', maxWidth: size - thickness * 2 - 8 }} pointerEvents="none">
        <T v="small" muted numberOfLines={1}>
          {sel ? sel.label : (centerLabel ?? 'Spent')}
        </T>
        <T v="h3" numberOfLines={1}>
          {formatMoney(sel ? sel.value : total, currency, { compact: true })}
        </T>
        {sel && total > 0 ? (
          <T v="small" faint>
            {Math.round((sel.value / total) * 100)}%
          </T>
        ) : null}
      </View>
    </View>
  );
}

export interface BarGroup {
  label: string;
  a: number;
  b: number;
}

/** Paired bars (income vs expense) per month. */
function PairedBarsInner({ data, currency, height = 150, colorA, colorB }: { data: BarGroup[]; currency: string; height?: number; colorA: string; colorB: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.a, d.b)));
  const labelH = 18;
  const chartH = height - labelH;
  const groupW = data.length ? w / data.length : 0;
  const barW = Math.max(4, Math.min(16, groupW / 3.2));

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ gap: space.sm }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <Line key={f} x1={0} x2={w} y1={chartH - chartH * f} y2={chartH - chartH * f} stroke={c.border} strokeWidth={1} strokeDasharray="3,4" />
          ))}
          {data.map((d, i) => {
            const cx = groupW * i + groupW / 2;
            const ha = (d.a / max) * (chartH - 4);
            const hb = (d.b / max) * (chartH - 4);
            const dim = sel != null && sel !== i;
            return (
              <G key={i} onPress={() => setSel(sel === i ? null : i)} opacity={dim ? 0.35 : 1}>
                <Rect x={cx - groupW / 2} y={0} width={groupW} height={height} fill="transparent" />
                <Rect x={cx - barW - 1.5} y={chartH - ha} width={barW} height={Math.max(ha, d.a > 0 ? 2 : 0)} rx={3} fill={colorA} />
                <Rect x={cx + 1.5} y={chartH - hb} width={barW} height={Math.max(hb, d.b > 0 ? 2 : 0)} rx={3} fill={colorB} />
                <SvgText x={cx} y={height - 4} fontSize={11} fill={c.textMuted} textAnchor="middle">
                  {d.label}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
      {sel != null && data[sel] ? (
        <Row between>
          <T v="small" muted>
            {data[sel].label}
          </T>
          <T v="small" color={colorA}>
            In {formatMoney(data[sel].a, currency, { compact: true })}
          </T>
          <T v="small" color={colorB}>
            Out {formatMoney(data[sel].b, currency, { compact: true })}
          </T>
          <T v="small" bold>
            Net {formatMoney(data[sel].a - data[sel].b, currency, { compact: true })}
          </T>
        </Row>
      ) : null}
    </View>
  );
}

/** Cumulative spending line for the month, with an optional budget line. */
function PaceLineInner({ daily, budget, height = 110, color }: { daily: number[]; budget?: number; height?: number; color: string }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const cum: number[] = [];
  daily.reduce((acc, v, i) => (cum[i] = acc + v), 0);
  const max = Math.max(1, budget ?? 0, ...cum);
  const n = daily.length;
  const todayIdx = cum.length - 1;
  const pts = cum.map((v, i) => [(i / Math.max(1, n - 1)) * w, height - 4 - (v / max) * (height - 8)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
  const area = pts.length ? `${d} L ${pts[pts.length - 1][0]} ${height} L 0 ${height} Z` : '';
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          {budget ? (
            <Line
              x1={0}
              x2={w}
              y1={height - 4 - (budget / max) * (height - 8)}
              y2={height - 4 - (budget / max) * (height - 8)}
              stroke={c.warn}
              strokeWidth={1.5}
              strokeDasharray="5,4"
            />
          ) : null}
          <Path d={area} fill={color} opacity={0.12} />
          <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
          {todayIdx >= 0 && pts[todayIdx] ? <Circle cx={pts[todayIdx][0]} cy={pts[todayIdx][1]} r={4} fill={color} /> : null}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
    </View>
  );
}

/** A value over time: one point per recorded date, spaced evenly. */
function ValueLineInner({ values, height = 120, color, baseline }: { values: number[]; height?: number; color: string; baseline?: number }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const pad = 6;
  const lo = Math.min(...values, baseline ?? Infinity);
  const hi = Math.max(...values, baseline ?? -Infinity);
  const span = hi - lo || 1;
  const y = (v: number) => pad + (1 - (v - lo) / span) * (height - pad * 2);
  const pts = values.map((v, i) => [values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - pad * 2) + pad, y(v)] as const);
  const d = pts.map(([px, py], i) => `${i ? 'L' : 'M'} ${px} ${py}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && pts.length ? (
        <Svg width={w} height={height}>
          {baseline != null ? <Line x1={0} x2={w} y1={y(baseline)} y2={y(baseline)} stroke={c.textFaint} strokeWidth={1.2} strokeDasharray="5,4" /> : null}
          {pts.length > 1 ? <Path d={`${d} L ${last[0]} ${height} L ${pts[0][0]} ${height} Z`} fill={color} opacity={0.12} /> : null}
          {pts.length > 1 ? <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
          {pts.map(([px, py], i) => (
            <Circle key={i} cx={px} cy={py} r={i === pts.length - 1 ? 5 : 3} fill={i === pts.length - 1 ? color : c.surface} stroke={color} strokeWidth={2} />
          ))}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
    </View>
  );
}

export function ValueLine(props: ComponentProps<typeof ValueLineInner>) {
  return (
    <MaskReveal>
      <ValueLineInner {...props} />
    </MaskReveal>
  );
}

export function Legend({ items, currency, total }: { items: Slice[]; currency: string; total: number }) {
  return (
    <View style={{ gap: 8 }}>
      {items.map((s) => (
        <Row key={s.id} between>
          <Row gap={8} style={{ flex: 1 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
            <T v="small" numberOfLines={1} style={{ flex: 1 }}>
              {s.label}
            </T>
          </Row>
          <T v="small" muted>
            {total > 0 ? Math.round((s.value / total) * 100) : 0}%
          </T>
          <T v="small" bold style={{ minWidth: 80, textAlign: 'right' }}>
            {formatMoney(s.value, currency, { compact: true })}
          </T>
        </Row>
      ))}
    </View>
  );
}

/** One horizontal bar split into coloured segments, with an optional marker line (e.g. expected income). */
function StackedBarInner({ segments, height = 14, marker }: { segments: { id: string; value: number; color: string }[]; height?: number; marker?: { at: number; color: string } }) {
  const { c } = useTheme();
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  const scale = Math.max(total, marker?.at ?? 0, 1);
  return (
    <View style={{ height: height + 8, justifyContent: 'flex-end' }}>
      <View style={{ height, borderRadius: height / 2, backgroundColor: c.track, overflow: 'hidden', flexDirection: 'row' }}>
        {segments.map((s) => (s.value > 0 ? <View key={s.id} style={{ width: `${(s.value / scale) * 100}%`, height: '100%', backgroundColor: s.color }} /> : null))}
      </View>
      {marker ? (
        <View
          style={{ position: 'absolute', left: `${Math.min(99.5, (marker.at / scale) * 100)}%`, top: 0, bottom: 0, width: 3, borderRadius: 2, backgroundColor: marker.color }}
        />
      ) : null}
    </View>
  );
}

/* Every chart is drawn in through a mask rather than switched on. */

export function Donut(props: ComponentProps<typeof DonutInner>) {
  const size = props.size ?? 168;
  return (
    <MaskReveal width={size} style={{ width: size, alignSelf: 'center' }}>
      <DonutInner {...props} />
    </MaskReveal>
  );
}

export function PairedBars(props: ComponentProps<typeof PairedBarsInner>) {
  return (
    <MaskReveal>
      <PairedBarsInner {...props} />
    </MaskReveal>
  );
}

export function PaceLine(props: ComponentProps<typeof PaceLineInner>) {
  return (
    <MaskReveal>
      <PaceLineInner {...props} />
    </MaskReveal>
  );
}

export function StackedBar(props: ComponentProps<typeof StackedBarInner>) {
  return (
    <MaskReveal>
      <StackedBarInner {...props} />
    </MaskReveal>
  );
}
