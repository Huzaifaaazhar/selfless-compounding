import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Share } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { live } from '@/lib/ledger';
import { formatMoney } from '@/lib/money';
import { computeSplitExpense } from '@/lib/split';
import { ME } from '@/lib/types';
import { useData, useFriendBalances, usePeople } from '@/state/derived';
import { useStore } from '@/state/store';
import { Button, Card, Empty, Field, IconButton, Input, ListRow, Row, Screen, SectionHeader, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function PersonScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useData();
  const { map, name } = usePeople();
  const balances = useFriendBalances();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const person = map.get(id);
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState(person?.name ?? '');
  const bal = balances.get(id);

  const history = useMemo(() => {
    const items: { key: string; date: string; title: string; subtitle: string; amount: number; currency: string; onPress: () => void }[] = [];
    for (const s of live(data.splits)) {
      if (!s.participantIds.includes(id) && !s.payers.some((p) => p.personId === id)) continue;
      const r = computeSplitExpense(s);
      items.push({
        key: s.id,
        date: s.date,
        title: s.title,
        subtitle: `${s.payers.map((p) => name(p.personId)).join(' & ')} paid ${formatMoney(r.total, s.currency, { compact: true })} · their share ${formatMoney(r.shares[id] ?? 0, s.currency, { compact: true })}`,
        amount: r.shares[id] ?? 0,
        currency: s.currency,
        onPress: () => router.push({ pathname: '/split-bill', params: { id: s.id } }),
      });
    }
    for (const st of live(data.settlements)) {
      if (st.fromId !== id && st.toId !== id) continue;
      items.push({
        key: st.id,
        date: st.date,
        title: `${name(st.fromId)} paid ${name(st.toId)}`,
        subtitle: st.note ?? 'Settlement',
        amount: st.amount,
        currency: st.currency,
        onPress: () => router.push({ pathname: '/settle', params: { id: st.id } }),
      });
    }
    return items.sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [data.splits, data.settlements, id, name]);

  if (!person)
    return (
      <Screen>
        <Empty icon="account-question" title="Friend not found" />
      </Screen>
    );

  const remind = () => {
    if (!bal) return;
    const owed = [...bal.entries()].filter(([, v]) => v > 0).map(([cur, v]) => formatMoney(v, cur));
    if (!owed.length) return;
    Share.share({ message: `Hi ${person.name}! Just a reminder — you owe me ${owed.join(' + ')} from our shared bills. Thanks! 🙏` }).catch(() => {});
  };

  return (
    <Screen
      title={person.name}
      right={
        <Row gap={0}>
          <IconButton icon="pencil" onPress={() => setEditing(!editing)} label="Rename" />
          <IconButton
            icon="trash-can-outline"
            color={c.danger}
            label="Delete friend"
            onPress={() =>
              confirm('Remove friend?', bal ? 'You still have an open balance. Shared bills stay in your history.' : 'Shared bills stay in your history.', () => {
                remove('people', person.id);
                goBack();
              })
            }
          />
        </Row>
      }
    >
      {editing ? (
        <Field label="Name">
          <Row>
            <Input value={newName} onChangeText={setNewName} style={{ flex: 1 }} />
            <Button
              title="Save"
              small
              onPress={() => {
                if (newName.trim()) upsert('people', { ...person, name: newName.trim() });
                setEditing(false);
              }}
            />
          </Row>
        </Field>
      ) : null}

      <Card>
        {bal && bal.size ? (
          [...bal.entries()].map(([cur, v]) => (
            <Row key={cur} between>
              <T>{v > 0 ? `${person.name} owes you` : `You owe ${person.name}`}</T>
              <T v="h2" color={v > 0 ? c.income : c.expense}>
                {formatMoney(Math.abs(v), cur)}
              </T>
            </Row>
          ))
        ) : (
          <T muted>You’re all settled up with {person.name}.</T>
        )}
        {bal && bal.size ? (
          <Row style={{ marginTop: space.sm }}>
            {[...bal.entries()].map(([cur, v]) => (
              <Button
                key={cur}
                style={{ flex: 1 }}
                small
                icon="cash-check"
                title={`Settle ${cur}`}
                onPress={() =>
                  router.push({ pathname: '/settle', params: { from: v > 0 ? person.id : ME, to: v > 0 ? ME : person.id, amount: String(Math.abs(v)), currency: cur } })
                }
              />
            ))}
            {[...bal.values()].some((v) => v > 0) ? <Button small kind="secondary" icon="bell-ring" title="Remind" onPress={remind} /> : null}
          </Row>
        ) : null}
      </Card>

      <SectionHeader title="History" />
      <Card style={{ paddingVertical: space.sm }}>
        {history.length ? (
          history.map((h) => (
            <ListRow
              key={h.key}
              icon={h.title.includes(' paid ') ? 'cash-check' : 'receipt'}
              iconColor={c.primary}
              title={h.title}
              subtitle={`${friendlyDate(h.date)} · ${h.subtitle}`}
              onPress={h.onPress}
            />
          ))
        ) : (
          <T muted center style={{ padding: space.md }}>
            No shared bills yet.
          </T>
        )}
      </Card>
      <Button title={`Split a bill with ${person.name}`} kind="secondary" icon="receipt" onPress={() => router.push('/split-bill')} />
    </Screen>
  );
}
