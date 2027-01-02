import { expect, test } from 'vitest';
import { budgetFor, budgetStatus, byMonth, previousMonth, sameDayLastMonth, setBudget } from './spending';

const r = (date: string, grocerySpend: number) => ({ date, grocerySpend });
const data = [r('2026-12-03', 10000), r('2026-11-02', 5000), r('2026-11-20', 7000), r('2026-12-20', -1000), r('2026-11-30', 2000)];

test('sums grocery spend per month, refunds included, newest first', () => {
  expect(byMonth(data)).toEqual([
    { month: '2026-12', spend: 9000, receipts: 2 },
    { month: '2026-11', spend: 14000, receipts: 3 },
  ]);
});

test('compares with last month up to the same day', () => {
  expect(sameDayLastMonth(data, '2026-12-15')).toBe(5000);
  expect(sameDayLastMonth(data, '2026-12-31')).toBe(14000); // November has 30 days: all of it
  expect(sameDayLastMonth(data, '2027-02-10')).toBeNull(); // no receipts in January
  expect(previousMonth('2027-01')).toBe('2026-12');
});

test('a budget applies from its month on, and editing it leaves past months alone', () => {
  let b = setBudget([], '2026-11', 500000);
  b = setBudget(b, '2027-01', 600000);
  expect(budgetFor(b, '2026-10')).toBeNull(); // before any budget
  expect(budgetFor(b, '2026-11')).toBe(500000);
  expect(budgetFor(b, '2026-12')).toBe(500000); // carried forward across the year boundary
  expect(budgetFor(b, '2027-01')).toBe(600000);
  b = setBudget(b, '2027-01', 650000); // edited again in the same month: replaced, not stacked
  expect(b).toEqual([{ fromMonth: '2026-11', amount: 500000 }, { fromMonth: '2027-01', amount: 650000 }]);
  expect(budgetFor(setBudget(b, '2027-02', null), '2027-03')).toBeNull(); // turned off
});

test('month boundaries: receipts on the last and first day fall in their own month', () => {
  const m = byMonth([r('2026-11-30', 4000), r('2026-12-01', 3000), r('2026-12-31', 1000), r('2027-01-01', 500)]);
  expect(m.map((x) => [x.month, x.spend])).toEqual([['2027-01', 500], ['2026-12', 4000], ['2026-11', 4000]]);
});

test('refunds lower spend, and unspent budget does not roll over', () => {
  const [dec, nov] = byMonth([r('2026-11-10', 200000), r('2026-12-05', 450000), r('2026-12-06', -50000)]);
  expect(budgetStatus(500000, nov.spend)).toEqual({ remaining: 300000, used: 0.4, over: false });
  // November's 3 000 kr left over is not added to December
  expect(budgetStatus(500000, dec.spend)).toEqual({ remaining: 100000, used: 0.8, over: false });
  expect(budgetStatus(500000, 520000)).toMatchObject({ remaining: -20000, over: true });
});
