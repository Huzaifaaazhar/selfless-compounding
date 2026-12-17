import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { netBalances, simplifyDebts } from '@/lib/balances';
import { friendlyDate } from '@/lib/dates';
import { live } from '@/lib/ledger';
import { formatMoney, fromMinor } from '@/lib/money';
import { computeSplitExpense } from '@/lib/split';
import { ME } from '@/lib/types';
import { useData, usePeople } from '@/state/derived';
import { useStore } from '@/state/store';
import { Button, Card, Chip, Empty, Field, IconButton, Input, ListRow, Row, Screen, SectionHeader, T } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { CurrencyField } from '@/ui/pickers';
import { space, useTheme } from '@/ui/theme';
import { goBack } from '@/ui/nav';

export default function GroupScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useData();
  const { list, name } = usePeople();
  const upsert = useStore((s) => s.upsert);
  const remove = useStore((s) => s.remove);
  const group = data.groups.find((g) => g.id === id && !g.deleted);
  const [editing, setEditing] = useState(false);
  const [groupName, setGroupName] = useState(group?.name ?? '');

  const { splits, transfers, balances } = useMemo(() => {
    const splits = live(data.splits)
      .filter((s) => s.groupId === id)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const nb = netBalances(data.splits, data.settlements, { groupId: id });
    return { splits, transfers: simplifyDebts(nb), balances: nb };
  }, [data.splits, data.settlements, id]);

  if (!group)
    return (
      <Screen>
        <Empty icon="account-multiple-remove" title="Group not found" />
      </Screen>
    );

  const toggleMember = (pid: string) => {
    const memberIds = group.memberIds.includes(pid) ? group.memberIds.filter((x) => x !== pid) : [...group.memberIds, pid];
    upsert('groups', { ...group, memberIds });
  };

  const total = splits.reduce((a, s) => a + (s.currency === group.currency ? computeSplitExpense(s).total : 0), 0);

  return (
    <Screen
      title={group.name}
      right={
        <Row gap={0}>
          <IconButton icon="pencil" onPress={() => setEditing(!editing)} />
          <IconButton
            icon="trash-can-outline"
            color={c.danger}
            onPress={() =>
              confirm('Delete group?', 'Bills in this group are kept, just ungrouped.', () => {
                remove('groups', group.id);
                goBack();
              })
            }
          />
        </Row>
      }
      footer={<Button title="Split a bill in this group" icon="receipt" onPress={() => router.push({ pathname: '/split-bill', params: { groupId: group.id } })} />}
    >
      {editing ? (
        <Card>
          <Field label="Group name">
            <Input value={groupName} onChangeText={setGroupName} onEndEditing={() => groupName.trim() && upsert('groups', { ...group, name: groupName.trim() })} />
          </Field>
          <CurrencyField label="Default currency" value={group.currency} onChange={(cur) => upsert('groups', { ...group, currency: cur })} />
        </Card>
      ) : null}

      <SectionHeader title="Members" />
      <Row wrap>
        {[ME, ...list.map((p) => p.id)].map((pid) => (
          <Chip key={pid} label={name(pid)} active={group.memberIds.includes(pid)} icon={group.memberIds.includes(pid) ? 'check' : 'plus'} onPress={() => toggleMember(pid)} />
        ))}
      </Row>
      {list.length === 0 ? (
        <T v="small" faint>
          Add friends on the Split tab first, then tap them here to add them to the group.
        </T>
      ) : null}

      <SectionHeader title="Settle up (fewest payments)" />
      <Card style={{ paddingVertical: space.sm }}>
        {transfers.length ? (
          transfers.map((t, i) => (
            <ListRow
              key={i}
              icon="arrow-right-bold-circle"
              iconColor={t.toId === ME ? c.income : t.fromId === ME ? c.expense : c.info}
              title={`${name(t.fromId)} → ${name(t.toId)}`}
              subtitle={formatMoney(t.amount, t.currency)}
              right={
                <Button
                  title="Record"
                  small
                  kind="secondary"
                  onPress={() => router.push({ pathname: '/settle', params: { from: t.fromId, to: t.toId, amount: String(t.amount), currency: t.currency, groupId: group.id } })}
                />
              }
            />
          ))
        ) : (
          <T muted center style={{ padding: space.md }}>
            {splits.length ? 'Everyone is settled up 🎉' : 'No bills yet.'}
          </T>
        )}
      </Card>
      {balances.size ? (
        <Card>
          {[...balances.entries()].flatMap(([cur, m]) =>
            [...m.entries()]
              .filter(([, v]) => v !== 0)
              .map(([pid, v]) => (
                <Row key={cur + pid} between>
                  <T v="small">{name(pid)}</T>
                  <T v="small" color={v > 0 ? c.income : c.expense}>
                    {v > 0 ? 'gets back ' : 'owes '}
                    {formatMoney(Math.abs(fromMinor(v, cur)), cur)}
                  </T>
                </Row>
              )),
          )}
        </Card>
      ) : null}

      <SectionHeader title={`Bills · ${formatMoney(total, group.currency, { compact: true })} total`} />
      <Card style={{ paddingVertical: space.sm }}>
        {splits.length ? (
          splits.map((s) => {
            const r = computeSplitExpense(s);
            return (
              <ListRow
                key={s.id}
                icon="receipt"
                iconColor={c.primary}
                title={s.title}
                subtitle={`${friendlyDate(s.date)} · ${s.payers.map((p) => name(p.personId)).join(' & ')} paid`}
                right={<T v="money">{formatMoney(r.total, s.currency, { compact: true })}</T>}
                onPress={() => router.push({ pathname: '/split-bill', params: { id: s.id } })}
              />
            );
          })
        ) : (
          <T muted center style={{ padding: space.md }}>
            No bills in this group yet.
          </T>
        )}
      </Card>
    </Screen>
  );
}
