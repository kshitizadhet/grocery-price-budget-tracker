import { expect, test } from 'vitest';
import { allocate, isIsoDate, reconcileDiff, receiptDiscountShares, receiptProblems, spendSplit, type MoneyLine, type ReceiptMoney } from './receipt';

const line = (kind: MoneyLine['kind'], paid: number, lineDiscount = 0): MoneyLine => ({
  kind, paid, lineDiscount, originalAmount: paid + lineDiscount,
});

// Milk on offer, rice, pant, a pant-return voucher, a cash withdrawal and 10 kr bonus redeemed at the till.
const mixed: ReceiptMoney = {
  date: '2026-12-30',
  totalPaid: 2000 + 12900 + 300 - 500 + 50000 - 1000,
  receiptDiscount: 1000,
  adjustment: 0,
  lines: [line('product', 2000, 490), line('product', 12900), line('pant', 300), line('pant_return', -500), line('non_grocery', 50000)],
};

test('grocery spend excludes pant and kontantuttak, and does not subtract the bonus twice', () => {
  expect(spendSplit(mixed)).toEqual({ pantPaid: 300, pantReturned: 500, nonGrocery: 50000, grocerySpend: 2000 + 12900 - 1000 });
});

test('reconciles; a mismatch is reported, never fixed', () => {
  expect(reconcileDiff(mixed)).toBe(0);
  expect(receiptProblems(mixed)).toEqual([]);
  const off = { ...mixed, totalPaid: mixed.totalPaid + 100 };
  expect(reconcileDiff(off)).toBe(100);
  expect(receiptProblems(off)).toHaveLength(1);
  expect(receiptProblems({ ...off, adjustment: 100 })).toEqual([]); // explicit adjustment
});

test('domain functions never modify their input', () => {
  const frozen = structuredClone(mixed);
  Object.freeze(frozen); frozen.lines.forEach(Object.freeze); Object.freeze(frozen.lines);
  expect(() => { reconcileDiff(frozen); spendSplit(frozen); receiptProblems(frozen); receiptDiscountShares(frozen.lines, 1000); }).not.toThrow();
  expect(frozen).toEqual(mixed);
});

test('discount allocation sums exactly', () => {
  expect(allocate([1, 1, 1], 100)).toEqual([34, 33, 33]);
  expect(allocate([2000, 12900, 0], 1000)).toEqual([134, 866, 0]);
  expect(allocate([0, 0], 500)).toEqual([0, 0]);
  for (let n = 0; n < 200; n++) {
    const w = Array.from({ length: 1 + (n % 9) }, (_, i) => ((n * 7919 + i * 104729) % 50000) + 1);
    const amount = (n * 1237) % 20000;
    const shares = allocate(w, amount);
    expect(shares.reduce((s, x) => s + x, 0)).toBe(amount);
    expect(shares.every((x) => x >= 0)).toBe(true);
  }
});

test('receipt discount goes only to positive product lines', () => {
  expect(receiptDiscountShares(mixed.lines, 1000)).toEqual([134, 866, 0, 0, 0]);
});

test('refund receipt: negative lines and total reduce spend', () => {
  const refund: ReceiptMoney = { date: '2026-12-31', totalPaid: -4990, receiptDiscount: 0, adjustment: 0, lines: [line('product', -4990)] };
  expect(receiptProblems(refund)).toEqual([]);
  expect(spendSplit(refund).grocerySpend).toBe(-4990);
});

test('reports invalid lines', () => {
  const bad: ReceiptMoney = {
    ...mixed, date: '2026-02-30',
    lines: [{ kind: 'product', originalAmount: 1000, lineDiscount: 100, paid: 1000 }, { kind: 'product', originalAmount: 10.5, lineDiscount: 0, paid: 10.5 }, { ...line('product', 100), quantity: 0 }],
  };
  expect(receiptProblems(bad)).toEqual([
    'Invalid date "2026-02-30"',
    expect.stringMatching(/^Line 1: paid/),
    'Line 2: amounts must be whole øre',
    'Line 3: quantity must be > 0',
  ]);
});

test('needs at least one line', () => {
  expect(receiptProblems({ ...mixed, totalPaid: 0, receiptDiscount: 0, lines: [] })).toEqual(['Add at least one line']);
});

test('iso dates', () => {
  expect(isIsoDate('2026-12-31')).toBe(true);
  expect(isIsoDate('2026-13-01')).toBe(false);
  expect(isIsoDate('31.12.2026')).toBe(false);
});
