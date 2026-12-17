import { router } from 'expo-router';
import { View } from 'react-native';
import { friendlyDate } from '@/lib/dates';
import { unitLabel } from '@/lib/defaults';
import { categoryLabel, type LedgerEntry } from '@/lib/ledger';
import { formatMoney } from '@/lib/money';
import { useAccounts, useCategories } from '@/state/derived';
import { useStore } from '@/state/store';
import { Button, ExpandRow, IconBubble, Money, Row, T } from './components';
import { confirm } from './confirm';
import { space, useTheme } from './theme';

/**
 * One ledger entry. Tapping it expands the row in place to show the details and
 * what you can do with it, rather than jumping to another screen.
 */
export function EntryRow({ e }: { e: LedgerEntry }) {
  const { c } = useTheme();
  const { map: catMap } = useCategories();
  const { map: accountMap } = useAccounts();
  const remove = useStore((s) => s.remove);
  const cat = catMap.get(e.categoryId ?? '');
  const isSplit = e.source === 'split';
  const icon = e.kind === 'transfer' ? 'swap-horizontal' : isSplit ? 'account-group' : (cat?.icon ?? 'shape');
  const tint = e.kind === 'transfer' ? c.info : (cat?.color ?? c.textMuted);
  const account = e.accountId ? accountMap.get(e.accountId)?.name : undefined;
  const toAccount = e.toAccountId ? accountMap.get(e.toAccountId)?.name : undefined;

  const details: [string, string][] = [];
  if (e.kind === 'transfer') details.push(['Moved', `${account ?? '?'} → ${toAccount ?? '?'}`]);
  else {
    details.push(['Category', categoryLabel(catMap, e.categoryId)]);
    if (account) details.push([e.kind === 'income' ? 'Into' : 'Paid from', account]);
  }
  details.push(['Date', friendlyDate(e.date)]);
  if (e.quantity) {
    details.push(['Quantity', `${e.quantity} ${unitLabel(e.unit)}`]);
    if (e.kind === 'expense' && e.amount > 0) details.push(['Price per unit', `${formatMoney(e.amount / e.quantity, e.currency)} / ${unitLabel(e.unit)}`]);
  }
  if (isSplit && e.billTotal != null) {
    details.push(['Whole bill', formatMoney(e.billTotal, e.currency)]);
    if (e.paidByMe) details.push(['You paid', formatMoney(e.paidByMe, e.currency)]);
  }
  if (e.note && e.note !== e.title) details.push(['Note', e.note]);

  const edit = () => router.push(isSplit ? { pathname: '/split-bill', params: { id: e.sourceId } } : { pathname: '/transaction', params: { id: e.sourceId } });
  const del = () =>
    confirm(isSplit ? 'Delete this bill?' : 'Delete this entry?', isSplit ? 'Balances with friends will be recalculated.' : 'This cannot be undone.', () =>
      remove(isSplit ? 'splits' : 'transactions', e.sourceId),
    );

  return (
    <ExpandRow
      id={e.id}
      pulseId={`${isSplit ? 'split' : 'tx'}:${e.sourceId}`}
      header={
        <Row gap={space.md}>
          <IconBubble icon={icon} color={tint} />
          <View style={{ flex: 1, gap: 2 }}>
            <T numberOfLines={1}>{e.title}</T>
            <T v="small" muted numberOfLines={1}>
              {friendlyDate(e.date)}
              {isSplit ? ' · your share' : ''}
            </T>
          </View>
          <Money amount={e.amount} currency={e.currency} kind={e.kind} />
        </Row>
      }
    >
      {details.map(([label, value]) => (
        <Row key={label} between style={{ alignItems: 'flex-start' }}>
          <T v="small" muted>
            {label}
          </T>
          <T v="small" style={{ flex: 1, textAlign: 'right', marginLeft: space.lg }}>
            {value}
          </T>
        </Row>
      ))}
      <Row style={{ marginTop: space.xs }}>
        <Button style={{ flex: 1 }} title="Edit" icon="pencil" kind="secondary" small onPress={edit} />
        <Button style={{ flex: 1 }} title="Delete" icon="trash-can-outline" kind="secondary" small onPress={del} />
      </Row>
    </ExpandRow>
  );
}
