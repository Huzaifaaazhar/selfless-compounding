/**
 * Bill-splitting engine.
 *
 * Every split mode is reduced to "how much of the pre-charge subtotal belongs
 * to each person". Discounts, tax, service, tip and fees are then shared in
 * proportion to those subtotals (fees optionally equally). All arithmetic is
 * done in integer minor units with largest-remainder rounding, so the
 * per-person amounts always add up to the bill total exactly.
 */
import { allocate, fromMinor, toMinor } from './money';
import type { Charge, CurrencyCode, ID, SplitCharges, SplitExpense, SplitItem, SplitMode } from './types';

export interface PersonBreakdown {
  personId: ID;
  subtotal: number;
  discount: number;
  tax: number;
  service: number;
  tip: number;
  fee: number;
  adjustment: number;
  total: number;
}

export interface SplitResult {
  currency: CurrencyCode;
  subtotal: number;
  discount: number;
  tax: number;
  service: number;
  tip: number;
  fee: number;
  adjustment: number;
  total: number;
  people: PersonBreakdown[];
  /** person id → amount owed (total share). */
  shares: Record<ID, number>;
  errors: string[];
}

export interface SplitInput {
  currency: CurrencyCode;
  mode: SplitMode;
  participantIds: ID[];
  baseAmount?: number;
  values?: Record<ID, number>;
  items?: SplitItem[];
  charges?: SplitCharges;
}

function chargeMinor(charge: Charge | undefined, baseMinor: number, currency: CurrencyCode): number {
  if (!charge || !charge.value) return 0;
  if (charge.type === 'percent') return Math.round((baseMinor * charge.value) / 100);
  return toMinor(charge.value, currency);
}

/** Per-person pre-charge subtotals in minor units, in `participantIds` order. */
function subtotalsMinor(input: SplitInput, errors: string[]): Map<ID, number> {
  const { currency, mode, participantIds } = input;
  const result = new Map<ID, number>(participantIds.map((id) => [id, 0]));
  if (participantIds.length === 0) {
    errors.push('Add at least one person to the split.');
    return result;
  }

  if (mode === 'itemized') {
    // Accumulate each person's *exact* (fractional) share across all items and
    // round once at the end, so leftover cents don't pile up on one person.
    const exact = new Map<ID, number>(participantIds.map((id) => [id, 0]));
    let totalCost = 0;
    for (const item of input.items ?? []) {
      const cost = toMinor(item.price * (item.quantity || 1), currency);
      const sharers = item.sharedBy.filter((s) => s.weight > 0 && exact.has(s.personId));
      if (sharers.length === 0) {
        if (cost !== 0) errors.push(`"${item.name || 'Item'}" isn't assigned to anyone.`);
        continue;
      }
      const sumW = sharers.reduce((a, s) => a + s.weight, 0);
      for (const s of sharers) exact.set(s.personId, (exact.get(s.personId) ?? 0) + (cost * s.weight) / sumW);
      totalCost += cost;
    }
    const parts = allocate(totalCost, participantIds.map((id) => exact.get(id) ?? 0));
    participantIds.forEach((id, i) => result.set(id, parts[i]));
    return result;
  }

  const base = toMinor(input.baseAmount ?? 0, currency);
  const values = input.values ?? {};

  if (mode === 'equal') {
    const parts = allocate(base, participantIds.map(() => 1));
    participantIds.forEach((id, i) => result.set(id, parts[i]));
    return result;
  }

  if (mode === 'exact') {
    let sum = 0;
    for (const id of participantIds) {
      const v = toMinor(values[id] ?? 0, currency);
      result.set(id, v);
      sum += v;
    }
    if (base && sum !== base) {
      errors.push(`Amounts add up to ${fromMinor(sum, currency)} but the bill is ${fromMinor(base, currency)}.`);
    }
    return result;
  }

  if (mode === 'percent') {
    const pcts = participantIds.map((id) => values[id] ?? 0);
    const totalPct = pcts.reduce((a, b) => a + b, 0);
    if (Math.abs(totalPct - 100) > 0.001) errors.push(`Percentages add up to ${round2(totalPct)}%, not 100%.`);
    const parts = allocate(base, pcts);
    participantIds.forEach((id, i) => result.set(id, parts[i]));
    return result;
  }

  // shares
  const weights = participantIds.map((id) => values[id] ?? 0);
  if (weights.every((w) => w <= 0)) errors.push('Give at least one person a share.');
  const parts = allocate(base, weights);
  participantIds.forEach((id, i) => result.set(id, parts[i]));
  return result;
}

function round2(x: number) {
  return Math.round(x * 100) / 100;
}

export function computeSplit(input: SplitInput): SplitResult {
  const errors: string[] = [];
  const { currency, participantIds } = input;
  const c = input.charges ?? {};
  const subs = subtotalsMinor(input, errors);
  const ids = participantIds;
  const subArr = ids.map((id) => subs.get(id) ?? 0);
  const subtotal = subArr.reduce((a, b) => a + b, 0);

  // Weights for proportional charges. If nothing was ordered, fall back to equal.
  const weights = subtotal > 0 ? subArr : ids.map(() => 1);

  const discount = Math.min(chargeMinor(c.discount, subtotal, currency), subtotal);
  const afterDiscount = subtotal - discount;
  const tax = chargeMinor(c.tax, afterDiscount, currency);
  const tipBase = c.tipAfterTax ? afterDiscount + tax : afterDiscount;
  const service = chargeMinor(c.service, tipBase, currency);
  const tip = chargeMinor(c.tip, tipBase, currency);
  const fee = toMinor(c.fee ?? 0, currency);

  const discountParts = allocate(discount, weights);
  const afterDiscountArr = subArr.map((s, i) => s - discountParts[i]);
  const propWeights = afterDiscount > 0 ? afterDiscountArr : weights;
  const taxParts = allocate(tax, propWeights);
  const serviceParts = allocate(service, propWeights);
  const tipParts = allocate(tip, propWeights);
  const feeParts = allocate(fee, c.feeSplitEqually ? ids.map(() => 1) : propWeights);

  const computedTotal = afterDiscount + tax + service + tip + fee;
  let adjustment = 0;
  let adjParts = ids.map(() => 0);
  if (c.billTotal != null && c.billTotal > 0) {
    const billMinor = toMinor(c.billTotal, currency);
    adjustment = billMinor - computedTotal;
    if (adjustment !== 0) {
      const preAdj = ids.map((_, i) => afterDiscountArr[i] + taxParts[i] + serviceParts[i] + tipParts[i] + feeParts[i]);
      adjParts = allocate(adjustment, preAdj.some((x) => x > 0) ? preAdj : ids.map(() => 1));
    }
  }

  const people: PersonBreakdown[] = ids.map((personId, i) => {
    const totalMinor = afterDiscountArr[i] + taxParts[i] + serviceParts[i] + tipParts[i] + feeParts[i] + adjParts[i];
    return {
      personId,
      subtotal: fromMinor(subArr[i], currency),
      discount: fromMinor(discountParts[i], currency),
      tax: fromMinor(taxParts[i], currency),
      service: fromMinor(serviceParts[i], currency),
      tip: fromMinor(tipParts[i], currency),
      fee: fromMinor(feeParts[i], currency),
      adjustment: fromMinor(adjParts[i], currency),
      total: fromMinor(totalMinor, currency),
    };
  });

  const totalMinor = computedTotal + adjustment;
  return {
    currency,
    subtotal: fromMinor(subtotal, currency),
    discount: fromMinor(discount, currency),
    tax: fromMinor(tax, currency),
    service: fromMinor(service, currency),
    tip: fromMinor(tip, currency),
    fee: fromMinor(fee, currency),
    adjustment: fromMinor(adjustment, currency),
    total: fromMinor(totalMinor, currency),
    people,
    shares: Object.fromEntries(people.map((p) => [p.personId, p.total])),
    errors,
  };
}

export function computeSplitExpense(s: SplitExpense): SplitResult {
  return computeSplit({
    currency: s.currency,
    mode: s.mode,
    participantIds: s.participantIds,
    baseAmount: s.baseAmount,
    values: s.values,
    items: s.items,
    charges: s.charges,
  });
}

/** Checks the payers add up to the bill total. Returns an error string or null. */
export function payerError(s: Pick<SplitExpense, 'payers' | 'currency'>, total: number): string | null {
  const paid = s.payers.reduce((a, p) => a + toMinor(p.amount, s.currency), 0);
  const t = toMinor(total, s.currency);
  if (paid === t) return null;
  return `Paid amounts add up to ${fromMinor(paid, s.currency)} but the bill total is ${fromMinor(t, s.currency)}.`;
}
