/** Compact, symbol-free numbers for tight tables: 45,000 · 1.2M · – for zero. */
export function grouped(n: number): string {
  const r = Math.round(n);
  return (r < 0 ? '-' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function cell(n: number | null | undefined): string {
  if (n == null) return '·';
  if (n === 0) return '–';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  return grouped(n);
}
