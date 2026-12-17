import type { InvestmentKind } from '@/lib/types';

export const KIND_ICON: Record<InvestmentKind, string> = {
  stocks: 'chart-line',
  fund: 'chart-areaspline',
  crypto: 'bitcoin',
  gold: 'gold',
  property: 'home-city-outline',
  savings: 'piggy-bank-outline',
  other: 'trending-up',
};

export const KIND_LABEL: Record<InvestmentKind, string> = {
  stocks: 'Shares',
  fund: 'Mutual fund',
  crypto: 'Crypto',
  gold: 'Gold',
  property: 'Property',
  savings: 'Savings certificate',
  other: 'Other',
};

/** +12.3% / -4.0% */
export function pct(n: number): string {
  const v = Math.round(n * 1000) / 10;
  return `${v > 0 ? '+' : ''}${v}%`;
}
