/**
 * Who-owes-whom. Balances are kept per currency (a trip can have EUR and USD
 * bills) and computed from split expenses + settlements. A positive balance
 * means the person is owed money; negative means they owe.
 */
import { fromMinor, toMinor } from './money';
import { computeSplitExpense } from './split';
import type { CurrencyCode, ID, Settlement, SplitExpense } from './types';

/** currency → person → net balance in minor units */
export type NetBalances = Map<CurrencyCode, Map<ID, number>>;

function bump(map: NetBalances, currency: CurrencyCode, person: ID, delta: number) {
  let m = map.get(currency);
  if (!m) map.set(currency, (m = new Map()));
  m.set(person, (m.get(person) ?? 0) + delta);
}

export function netBalances(
  splits: SplitExpense[],
  settlements: Settlement[],
  filter?: { groupId?: ID },
): NetBalances {
  const out: NetBalances = new Map();
  for (const s of splits) {
    if (s.deleted) continue;
    if (filter?.groupId && s.groupId !== filter.groupId) continue;
    const r = computeSplitExpense(s);
    for (const p of s.payers) bump(out, s.currency, p.personId, toMinor(p.amount, s.currency));
    for (const person of r.people) bump(out, s.currency, person.personId, -toMinor(person.total, s.currency));
  }
  for (const st of settlements) {
    if (st.deleted) continue;
    if (filter?.groupId && st.groupId !== filter.groupId) continue;
    const m = toMinor(st.amount, st.currency);
    // Payer reduces their debt (balance goes up), receiver's credit goes down.
    bump(out, st.currency, st.fromId, m);
    bump(out, st.currency, st.toId, -m);
  }
  return out;
}

export interface Transfer {
  fromId: ID;
  toId: ID;
  amount: number;
  currency: CurrencyCode;
}

/**
 * Turn net balances into a short list of payments. Greedy: repeatedly match
 * the biggest debtor with the biggest creditor. Produces at most n-1
 * payments; finding the true minimum is NP-hard, and this is what Splitwise-
 * style apps do in practice.
 */
export function simplifyDebts(balances: NetBalances): Transfer[] {
  const transfers: Transfer[] = [];
  for (const [currency, m] of balances) {
    const debtors: { id: ID; amt: number }[] = [];
    const creditors: { id: ID; amt: number }[] = [];
    for (const [id, v] of m) {
      if (v < 0) debtors.push({ id, amt: -v });
      else if (v > 0) creditors.push({ id, amt: v });
    }
    const byAmt = (a: { id: ID; amt: number }, b: { id: ID; amt: number }) => b.amt - a.amt || a.id.localeCompare(b.id);
    debtors.sort(byAmt);
    creditors.sort(byAmt);
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amt, creditors[j].amt);
      if (pay > 0) transfers.push({ fromId: debtors[i].id, toId: creditors[j].id, amount: fromMinor(pay, currency), currency });
      debtors[i].amt -= pay;
      creditors[j].amt -= pay;
      if (debtors[i].amt === 0) i++;
      if (creditors[j].amt === 0) j++;
    }
  }
  return transfers;
}

/**
 * What each friend owes me (positive) or I owe them (negative), per currency,
 * without simplification across third parties — i.e. the direct pairwise
 * relationship, which is what people expect to see on a friend's page.
 */
export function pairwiseWithMe(splits: SplitExpense[], settlements: Settlement[], me: ID): Map<ID, Map<CurrencyCode, number>> {
  const out = new Map<ID, Map<CurrencyCode, number>>();
  const add = (friend: ID, currency: CurrencyCode, minor: number) => {
    if (friend === me || minor === 0) return;
    let m = out.get(friend);
    if (!m) out.set(friend, (m = new Map()));
    m.set(currency, (m.get(currency) ?? 0) + minor);
  };

  for (const s of splits) {
    if (s.deleted) continue;
    const r = computeSplitExpense(s);
    const totalPaid = s.payers.reduce((a, p) => a + toMinor(p.amount, s.currency), 0);
    if (totalPaid <= 0) continue;
    // Each person's share is funded by payers in proportion to what they paid.
    for (const person of r.people) {
      const shareMinor = toMinor(person.total, s.currency);
      for (const payer of s.payers) {
        const paidMinor = toMinor(payer.amount, s.currency);
        const portion = Math.round((shareMinor * paidMinor) / totalPaid);
        if (payer.personId === me && person.personId !== me) add(person.personId, s.currency, portion);
        else if (person.personId === me && payer.personId !== me) add(payer.personId, s.currency, -portion);
      }
    }
  }
  for (const st of settlements) {
    if (st.deleted) continue;
    const m = toMinor(st.amount, st.currency);
    if (st.fromId === me) add(st.toId, st.currency, m); // I paid them: they owe me more / I owe less
    else if (st.toId === me) add(st.fromId, st.currency, -m);
  }
  // Convert back to major units and drop zeros.
  const result = new Map<ID, Map<CurrencyCode, number>>();
  for (const [friend, m] of out) {
    const mm = new Map<CurrencyCode, number>();
    for (const [cur, minor] of m) if (minor !== 0) mm.set(cur, fromMinor(minor, cur));
    if (mm.size) result.set(friend, mm);
  }
  return result;
}

/** True when nobody owes anybody anything, in any currency. */
export function allSettled(balances: NetBalances): boolean {
  for (const people of balances.values()) for (const v of people.values()) if (v !== 0) return false;
  return true;
}
