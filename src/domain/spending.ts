import type { Ore } from './money';

type Spend = { date: string; grocerySpend: Ore };
export type MonthSpend = { month: string; spend: Ore; receipts: number };

/** Grocery spend per calendar month (YYYY-MM), newest first. Budget and analytics use grocerySpend only. */
export function byMonth(receipts: readonly Spend[]): MonthSpend[] {
  const m = new Map<string, MonthSpend>();
  for (const r of receipts) {
    const key = r.date.slice(0, 7);
    const e = m.get(key) ?? { month: key, spend: 0, receipts: 0 };
    e.spend += r.grocerySpend;
    e.receipts++;
    m.set(key, e);
  }
  return [...m.values()].sort((a, b) => b.month.localeCompare(a.month));
}

export const previousMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/**
 * Spend in the month before `today`'s month, up to and including the same day of the month: a fair
 * "am I spending more than last month?" comparison mid-month. null when that month has no receipts.
 */
export function sameDayLastMonth(receipts: readonly Spend[], today: string): Ore | null {
  const prev = previousMonth(today.slice(0, 7));
  const day = Number(today.slice(8, 10));
  const inPrev = receipts.filter((r) => r.date.startsWith(prev));
  if (!inPrev.length) return null;
  return inPrev.filter((r) => Number(r.date.slice(8, 10)) <= day).reduce((s, r) => s + r.grocerySpend, 0);
}
