import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { CategoryKind } from '@/lib/types';
import { useCategories } from '@/state/derived';
import { Button, Card, Chip, Icon, IconBubble, Row, Screen, Segmented, T } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const GROUP_LABEL = { need: 'Need', want: 'Want', savings: 'Savings' };

export default function CategoriesScreen() {
  const { c } = useTheme();
  const { parents, children } = useCategories();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [open, setOpen] = useState<string | null>(null);
  const list = parents.filter((p) => p.kind === kind);

  return (
    <Screen title="Categories" footer={<Button title={`New ${kind} category`} icon="plus" onPress={() => router.push({ pathname: '/category', params: { kind } })} />}>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
      />
      {list.map((p) => {
        const subs = children(p.id);
        const expanded = open === p.id;
        return (
          <Card key={p.id}>
            <Pressable onPress={() => setOpen(expanded ? null : p.id)}>
              <Row between>
                <Row gap={space.md} style={{ flex: 1 }}>
                  <IconBubble icon={p.icon} color={p.color} size={36} />
                  <View style={{ flex: 1 }}>
                    <T v="h3">{p.name}</T>
                    <T v="small" muted>
                      {subs.length} sub-categories{kind === 'expense' ? ` · ${GROUP_LABEL[p.group]}` : ''}
                    </T>
                  </View>
                </Row>
                <Pressable hitSlop={10} onPress={() => router.push({ pathname: '/category', params: { id: p.id } })}>
                  <Icon name="pencil" size={18} color={c.textMuted} />
                </Pressable>
                <Icon name={expanded ? 'chevron-up' : 'chevron-down'} color={c.textFaint} />
              </Row>
            </Pressable>
            {expanded ? (
              <Row wrap style={{ marginTop: space.sm }}>
                {subs.map((s) => (
                  <Chip key={s.id} label={s.name + (s.defaultUnit ? ` · ${s.defaultUnit}` : '')} color={p.color} onPress={() => router.push({ pathname: '/category', params: { id: s.id } })} />
                ))}
                <Chip label="Add" icon="plus" active color={p.color} onPress={() => router.push({ pathname: '/category', params: { parentId: p.id } })} />
              </Row>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
