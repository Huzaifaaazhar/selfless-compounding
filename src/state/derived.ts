import { useMemo } from 'react';
import { pairwiseWithMe } from '@/lib/balances';
import { applyCustomRates } from '@/lib/rates';
import { accountBalances, ledgerEntries, live } from '@/lib/ledger';
import { ME, type ID, type Person } from '@/lib/types';
import { useStore } from './store';

export function useData() {
  return useStore((s) => s.data);
}

/** Exchange rates with the user's own overrides applied; always available, even offline. */
export function useRates() {
  const raw = useStore((s) => s.rates);
  const base = useStore((s) => s.data.settings.baseCurrency);
  const custom = useStore((s) => s.data.settings.customRates);
  return useMemo(() => applyCustomRates(raw, base, custom), [raw, base, custom]);
}

export function useBase() {
  return useStore((s) => s.data.settings.baseCurrency);
}

export function useLedger() {
  const data = useData();
  return useMemo(() => ledgerEntries(data), [data]);
}

export function useCategories() {
  const cats = useStore((s) => s.data.categories);
  return useMemo(() => {
    const liveCats = live(cats);
    const map = new Map(liveCats.map((c) => [c.id, c]));
    const sort = (a: { sort?: number; name: string }, b: { sort?: number; name: string }) => (a.sort ?? 999) - (b.sort ?? 999) || a.name.localeCompare(b.name);
    const parents = liveCats.filter((c) => !c.parentId).sort(sort);
    const children = (id: ID) => liveCats.filter((c) => c.parentId === id).sort(sort);
    return { all: liveCats, map, parents, children };
  }, [cats]);
}

export function useAccounts() {
  const data = useData();
  const rates = useRates();
  return useMemo(() => {
    const balances = accountBalances(data, rates);
    const accounts = live(data.accounts);
    return { accounts, active: accounts.filter((a) => !a.archived), balances, map: new Map(data.accounts.map((a) => [a.id, a])) };
  }, [data, rates]);
}

export function usePeople() {
  const people = useStore((s) => s.data.people);
  const myName = useStore((s) => s.data.settings.myName);
  return useMemo(() => {
    const list = live(people).sort((a, b) => a.name.localeCompare(b.name));
    const map = new Map<ID, Person>(people.map((p) => [p.id, p]));
    const name = (id: ID) => (id === ME ? myName || 'You' : map.get(id)?.name ?? 'Someone');
    return { list, map, name };
  }, [people, myName]);
}

export function useFriendBalances() {
  const splits = useStore((s) => s.data.splits);
  const settlements = useStore((s) => s.data.settlements);
  return useMemo(() => pairwiseWithMe(live(splits), live(settlements), ME), [splits, settlements]);
}
