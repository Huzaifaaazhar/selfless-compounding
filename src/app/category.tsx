import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { UNITS } from '@/lib/defaults';
import type { BudgetGroup, CategoryKind, Unit } from '@/lib/types';
import { useCategories, useData } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { Button, Chip, Field, IconBubble, IconButton, Input, Row, Screen, Segmented, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

const ICONS = [
  'food-apple',
  'food',
  'silverware-fork-knife',
  'coffee',
  'cart',
  'car',
  'bus',
  'train',
  'airplane',
  'motorbike',
  'gas-station',
  'dumbbell',
  'run',
  'wifi',
  'cellphone',
  'apps',
  'netflix',
  'spotify',
  'youtube',
  'flash',
  'water',
  'fire',
  'home',
  'sofa',
  'medical-bag',
  'pill',
  'hospital-box',
  'shopping',
  'tshirt-crew',
  'shoe-sneaker',
  'laptop',
  'gamepad-variant',
  'movie-open',
  'school',
  'book-open-variant',
  'gift',
  'hand-heart',
  'mosque',
  'baby-face-outline',
  'paw',
  'face-man-shimmer',
  'content-cut',
  'credit-card-clock',
  'bank',
  'piggy-bank',
  'chart-line',
  'briefcase',
  'store',
  'cash-plus',
  'cash-refund',
  'tools',
  'shape',
];
const COLORS = ['#E8833A', '#3A86E8', '#D64545', '#2BA89A', '#8E5BE8', '#E8C13A', '#8A6E4B', '#5B6C8A', '#E85A8B', '#C25BE8', '#2E9E5B', '#9A9A9A'];

export default function CategoryScreen() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ id?: string; parentId?: string; kind?: CategoryKind }>();
  const data = useData();
  const { map, children } = useCategories();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const existing = params.id ? data.categories.find((x) => x.id === params.id) : undefined;
  const parentId = existing?.parentId ?? params.parentId;
  const parent = parentId ? map.get(parentId) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<CategoryKind>(existing?.kind ?? parent?.kind ?? params.kind ?? 'expense');
  const [icon, setIcon] = useState(existing?.icon ?? parent?.icon ?? 'shape');
  const [color, setColor] = useState(existing?.color ?? parent?.color ?? COLORS[0]);
  const [group, setGroup] = useState<BudgetGroup>(existing?.group ?? parent?.group ?? 'want');
  const [unit, setUnit] = useState<Unit | undefined>(existing?.defaultUnit);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) return setError('Give it a name.');
    const id = existing?.id ?? newId();
    upsert('categories', {
      id,
      name: name.trim(),
      kind,
      icon,
      color,
      group,
      parentId,
      defaultUnit: parentId ? unit : undefined,
      sort: existing?.sort ?? 999,
    });
    // Keep sub-categories visually consistent with their parent.
    if (!parentId && existing) {
      for (const ch of children(existing.id)) if (ch.color !== color || ch.group !== group || ch.kind !== kind) upsert('categories', { ...ch, color, group, kind });
    }
    goBack();
  };

  return (
    <Screen footer={<Button title="Save" onPress={save} />}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit category' : parent ? `New in ${parent.name}` : 'New category',
          headerRight: existing
            ? () => (
                <IconButton
                  icon="trash-can-outline"
                  color={c.danger}
                  onPress={() =>
                    confirm('Delete category?', 'Past entries keep their amounts but will show as uncategorised.' + (!parentId ? ' Sub-categories are deleted too.' : ''), () => {
                      remove('categories', existing.id);
                      if (!parentId) for (const ch of children(existing.id)) remove('categories', ch.id);
                      goBack();
                    })
                  }
                />
              )
            : undefined,
        }}
      />
      <Row>
        <IconBubble icon={icon} color={color} size={52} />
        <T muted style={{ flex: 1 }}>
          {parent ? `Sub-category of ${parent.name}` : 'Top-level category'}
        </T>
      </Row>
      <Field label="Name" error={error}>
        <Input value={name} onChangeText={setName} placeholder={parent ? 'e.g. Almonds, Careem Bike, HBO Max' : 'e.g. Pets, Kids, Hobbies'} autoFocus={!existing} />
      </Field>
      {!parent ? (
        <>
          <Field label="Type">
            <Segmented
              value={kind}
              onChange={setKind}
              options={[
                { value: 'expense', label: 'Expense' },
                { value: 'income', label: 'Income' },
              ]}
            />
          </Field>
          {kind === 'expense' ? (
            <Field label="50/30/20 bucket" hint="Used for the 50/30/20 breakdown on the Plan tab.">
              <Segmented
                value={group}
                onChange={setGroup}
                options={[
                  { value: 'need', label: 'Need' },
                  { value: 'want', label: 'Want' },
                  { value: 'savings', label: 'Savings' },
                ]}
              />
            </Field>
          ) : null}
          <Field label="Colour">
            <Row wrap>
              {COLORS.map((col) => (
                <Chip key={col} label="●" color={col} active={color === col} onPress={() => setColor(col)} />
              ))}
            </Row>
          </Field>
        </>
      ) : (
        <Field label="Default unit (optional)" hint="Pre-selects the unit when you record a quantity, e.g. kg for chicken.">
          <Row wrap>
            <Chip label="None" active={!unit} onPress={() => setUnit(undefined)} />
            {UNITS.map((u) => (
              <Chip key={u.value} label={u.label} active={unit === u.value} onPress={() => setUnit(u.value)} />
            ))}
          </Row>
        </Field>
      )}
      <Field label="Icon">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ICONS.map((i) => (
            <Chip key={i} label="" icon={i} active={icon === i} color={color} onPress={() => setIcon(i)} />
          ))}
        </ScrollView>
      </Field>
    </Screen>
  );
}
