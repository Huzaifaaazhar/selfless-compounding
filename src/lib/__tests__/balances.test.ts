import { describe, expect, it } from 'vitest';
import { netBalances, pairwiseWithMe, simplifyDebts } from '../balances';
import type { Settlement, SplitExpense } from '../types';

const base = { createdAt: 0, updatedAt: 0 };

function equalSplit(id: string, payer: string, amount: number, people: string[], currency = 'USD'): SplitExpense {
  return { ...base, id, title: id, date: '2026-11-01', currency, mode: 'equal', participantIds: people, baseAmount: amount, payers: [{ personId: payer, amount }] };
}

describe('netBalances + simplifyDebts', () => {
  it('chain A→B→C collapses to one payment', () => {
    // A owes B 20 (B paid 40 for A,B), B owes C 20 (C paid 40 for B,C)
    const splits = [equalSplit('s1', 'B', 40, ['A', 'B']), equalSplit('s2', 'C', 40, ['B', 'C'])];
    const t = simplifyDebts(netBalances(splits, []));
    expect(t).toEqual([{ fromId: 'A', toId: 'C', amount: 20, currency: 'USD' }]);
  });

  it('balances sum to zero and produce at most n-1 transfers', () => {
    const splits = [
      equalSplit('s1', 'me', 300, ['me', 'ali', 'sara']),
      equalSplit('s2', 'ali', 90, ['me', 'ali', 'sara']),
      equalSplit('s3', 'sara', 60, ['ali', 'sara']),
    ];
    const nb = netBalances(splits, []);
    const usd = nb.get('USD')!;
    expect([...usd.values()].reduce((a, b) => a + b, 0)).toBe(0);
    const t = simplifyDebts(nb);
    expect(t.length).toBeLessThanOrEqual(2);
    // Applying the transfers zeroes everyone out.
    const after = new Map(usd);
    for (const x of t) {
      after.set(x.fromId, (after.get(x.fromId) ?? 0) + x.amount * 100);
      after.set(x.toId, (after.get(x.toId) ?? 0) - x.amount * 100);
    }
    for (const v of after.values()) expect(Math.round(v)).toBe(0);
  });

  it('settlements reduce balances', () => {
    const splits = [equalSplit('s1', 'me', 100, ['me', 'ali'])];
    const st: Settlement[] = [{ ...base, id: 'p', fromId: 'ali', toId: 'me', amount: 50, currency: 'USD', date: '2026-11-02' }];
    expect(simplifyDebts(netBalances(splits, st))).toEqual([]);
  });

  it('keeps currencies separate', () => {
    const splits = [equalSplit('s1', 'me', 100, ['me', 'ali'], 'EUR'), equalSplit('s2', 'ali', 100, ['me', 'ali'], 'USD')];
    const t = simplifyDebts(netBalances(splits, []));
    expect(t).toHaveLength(2);
    expect(t.find((x) => x.currency === 'EUR')).toMatchObject({ fromId: 'ali', toId: 'me', amount: 50 });
    expect(t.find((x) => x.currency === 'USD')).toMatchObject({ fromId: 'me', toId: 'ali', amount: 50 });
  });

  it('ignores deleted splits', () => {
    const s = { ...equalSplit('s1', 'me', 100, ['me', 'ali']), deleted: true };
    expect(simplifyDebts(netBalances([s], []))).toEqual([]);
  });
});

describe('pairwiseWithMe', () => {
  it('shows what each friend owes me directly', () => {
    const splits = [equalSplit('s1', 'me', 300, ['me', 'ali', 'sara']), equalSplit('s2', 'ali', 60, ['me', 'ali'])];
    const p = pairwiseWithMe(splits, [], 'me');
    expect(p.get('ali')!.get('USD')).toBe(100 - 30);
    expect(p.get('sara')!.get('USD')).toBe(100);
  });
  it('accounts for settlements', () => {
    const splits = [equalSplit('s1', 'me', 300, ['me', 'ali', 'sara'])];
    const st: Settlement[] = [{ ...base, id: 'x', fromId: 'sara', toId: 'me', amount: 100, currency: 'USD', date: '2026-11-03' }];
    const p = pairwiseWithMe(splits, st, 'me');
    expect(p.has('sara')).toBe(false);
    expect(p.get('ali')!.get('USD')).toBe(100);
  });
});
