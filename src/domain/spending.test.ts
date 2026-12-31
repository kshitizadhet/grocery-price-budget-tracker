import { expect, test } from 'vitest';
import { byMonth, previousMonth, sameDayLastMonth } from './spending';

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
