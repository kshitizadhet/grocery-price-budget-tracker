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

/** A budget applies from its month until a later entry replaces it. amount null = no budget from then on. */
export type BudgetEntry = { fromMonth: string; amount: Ore | null };

/** The budget in force for `month` (YYYY-MM), or null when none was set yet. */
export function budgetFor(budgets: readonly BudgetEntry[], month: string): Ore | null {
  let best: BudgetEntry | null = null;
  for (const b of budgets) if (b.fromMonth <= month && (!best || b.fromMonth > best.fromMonth)) best = b;
  return best?.amount ?? null;
}

/** Sets the budget from `month` on. Earlier months keep theirs; a same-month entry is replaced. */
export const setBudget = (budgets: readonly BudgetEntry[], month: string, amount: Ore | null): BudgetEntry[] =>
  [...budgets.filter((b) => b.fromMonth < month), { fromMonth: month, amount }];

/** One month against its own budget: nothing carries over, so unspent money never rolls into the next month. */
export function budgetStatus(budget: Ore, spend: Ore) {
  return { remaining: budget - spend, used: budget > 0 ? spend / budget : 0, over: spend > budget };
}
