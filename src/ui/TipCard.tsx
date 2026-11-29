import { View } from 'react-native';
import type { Tip } from '@/lib/insights';
import { Card, IconBubble, Row, T } from './components';
import { space, useTheme } from './theme';

export function TipCard({ tip, width }: { tip: Tip; width?: number }) {
  const { c } = useTheme();
  const color = { good: c.good, warn: c.warn, alert: c.danger, info: c.info }[tip.tone];
  return (
    <Card style={[{ borderLeftWidth: 4, borderLeftColor: color }, width ? { width } : null]}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <IconBubble icon={tip.icon} color={color} size={34} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="h3">{tip.title}</T>
          <T v="small" muted>
            {tip.body}
          </T>
        </View>
      </Row>
    </Card>
  );
}
