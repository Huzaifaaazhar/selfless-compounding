import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { live } from '@/lib/ledger';
import { convert, formatMoney } from '@/lib/money';
import { computeSplitExpense } from '@/lib/split';
import { ME } from '@/lib/types';
import { useBase, useData, useFriendBalances, usePeople, useRates } from '@/state/derived';
import { newId, useStore } from '@/state/store';
import { ExpandingFab } from '@/ui/ExpandingFab';
import { TabPage } from '@/ui/chrome';
import { Button, Card, Empty, IconBubble, Input, ListRow, Row, Screen, SectionHeader, T } from '@/ui/components';
import { Pulse } from '@/ui/motion';
import { space, useTheme } from '@/ui/theme';

export default function SplitTab() {
  const { c } = useTheme();
  const data = useData();
  const base = useBase();
  const rates = useRates();
  const balances = useFriendBalances();
  const { list: people, name } = usePeople();
  const upsert = useStore((s) => s.upsert);
  const [newFriend, setNewFriend] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const groups = live(data.groups);
  const splits = useMemo(() => live(data.splits).sort((a, b) => (a.date < b.date ? 1 : -1)), [data.splits]);

  const totals = useMemo(() => {
    let owed = 0;
    let owe = 0;
    for (const m of balances.values())
      for (const [cur, v] of m) {
        const b = convert(v, cur, base, rates) ?? 0;
        if (b > 0) owed += b;
        else owe -= b;
      }
    return { owed, owe };
  }, [balances, base, rates]);

  const balanceText = (id: string) => {
    const m = balances.get(id);
    if (!m || m.size === 0) return { text: 'Settled up', color: c.textFaint };
    const parts = [...m.entries()].map(([cur, v]) => `${v > 0 ? 'owes you' : 'you owe'} ${formatMoney(Math.abs(v), cur)}`);
    const first = [...m.values()][0];
    return { text: parts.join(', '), color: first > 0 ? c.income : c.expense };
  };

  return (
    <TabPage index={2}>
      <View style={{ flex: 1 }}>
        <Screen title="Split" subtitle="Who owes whom">
          <Row gap={space.md}>
            <Card style={{ flex: 1 }}>
              <T v="small" muted>
                Owed to you
              </T>
              <T v="h2" color={c.income}>
                {formatMoney(totals.owed, base, { compact: true })}
              </T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T v="small" muted>
                You owe
              </T>
              <T v="h2" color={c.expense}>
                {formatMoney(totals.owe, base, { compact: true })}
              </T>
            </Card>
          </Row>

          <SectionHeader title="Friends" />
          <Card style={{ paddingVertical: space.sm }}>
            {people.map((p) => {
              const b = balanceText(p.id);
              return (
                <ListRow
                  key={p.id}
                  icon="account"
                  iconColor={b.color === c.textFaint ? c.textMuted : b.color}
                  title={p.name}
                  subtitle={b.text}
                  chevron
                  onPress={() => router.push({ pathname: '/person', params: { id: p.id } })}
                />
              );
            })}
            <Row style={{ paddingVertical: space.sm }}>
              <View style={{ flex: 1 }}>
                <Input placeholder="Add a friend's name" value={newFriend} onChangeText={setNewFriend} onSubmitEditing={() => addFriend()} returnKeyType="done" />
              </View>
              <Button title="Add" small disabled={!newFriend.trim()} onPress={() => addFriend()} />
            </Row>
          </Card>

          <SectionHeader title="Groups" />
          <Card style={{ paddingVertical: space.sm }}>
            {groups.map((g) => (
              <ListRow
                key={g.id}
                icon="account-multiple"
                iconColor={c.info}
                title={g.name}
                subtitle={g.memberIds.map(name).join(', ')}
                chevron
                onPress={() => router.push({ pathname: '/group', params: { id: g.id } })}
              />
            ))}
            <Row style={{ paddingVertical: space.sm }}>
              <View style={{ flex: 1 }}>
                <Input placeholder="New group e.g. Murree trip, Flatmates" value={newGroup} onChangeText={setNewGroup} />
              </View>
              <Button
                title="Create"
                small
                disabled={!newGroup.trim()}
                onPress={() => {
                  const id = newId();
                  upsert('groups', { id, name: newGroup.trim(), memberIds: [ME], currency: base });
                  setNewGroup('');
                  router.push({ pathname: '/group', params: { id } });
                }}
              />
            </Row>
          </Card>

          <SectionHeader title="Shared bills" />
          {splits.length === 0 ? (
            <Card>
              <Empty
                icon="receipt"
                title="No shared bills yet"
                body="Went out to eat and one person paid? Split it item by item — tax, service and tip are shared fairly."
                action="Split a bill"
                onAction={() => router.push('/split-bill')}
              />
            </Card>
          ) : (
            <Card style={{ paddingVertical: space.sm }}>
              {splits.slice(0, 30).map((s) => {
                const r = computeSplitExpense(s);
                const mine = r.shares[ME] ?? 0;
                const paidByMe = s.payers.filter((p) => p.personId === ME).reduce((a, p) => a + p.amount, 0);
                const net = paidByMe - mine;
                const payerNames = s.payers.map((p) => name(p.personId)).join(' & ');
                return (
                  <Pulse key={s.id} id={`split:${s.id}`}>
                    <ListRow
                      icon="receipt"
                      iconColor={c.primary}
                      title={s.title || 'Bill'}
                      subtitle={`${friendlyDate(s.date)} · ${payerNames} paid ${formatMoney(r.total, s.currency, { compact: true })}`}
                      right={
                        <View style={{ alignItems: 'flex-end' }}>
                          <T v="small" color={net > 0 ? c.income : net < 0 ? c.expense : c.textFaint}>
                            {net > 0 ? 'you lent' : net < 0 ? 'you borrowed' : 'no balance'}
                          </T>
                          {net !== 0 ? (
                            <T v="money" color={net > 0 ? c.income : c.expense}>
                              {formatMoney(Math.abs(net), s.currency, { compact: true })}
                            </T>
                          ) : null}
                        </View>
                      }
                      onPress={() => router.push({ pathname: '/split-bill', params: { id: s.id } })}
                    />
                  </Pulse>
                );
              })}
            </Card>
          )}

          <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <IconBubble icon="information" color={c.primary} size={32} />
              <T v="small" muted style={{ flex: 1 }}>
                Only your share of a bill counts as your spending. Money you paid for friends shows here as owed to you until they settle up.
              </T>
            </Row>
          </Card>
        </Screen>
        <ExpandingFab
          actions={[
            { id: 'bill', icon: 'receipt', label: 'Split a bill', onPress: () => router.push('/split-bill') },
            { id: 'settle', icon: 'handshake-outline', label: 'Settle up', onPress: () => router.push('/settle') },
          ]}
        />
      </View>
    </TabPage>
  );

  function addFriend() {
    const n = newFriend.trim();
    if (!n) return;
    upsert('people', { id: newId(), name: n });
    setNewFriend('');
  }
}
