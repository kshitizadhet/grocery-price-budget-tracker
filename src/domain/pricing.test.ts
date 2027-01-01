import { expect, test } from 'vitest';
import { suggestPrice, type Observation } from './pricing';

const today = '2026-12-31';
const obs = (date: string, unitPrice: number | null, storeId = 'rema', lineDiscount = 0, kind = 'product'): Observation => ({ kind, unitPrice, lineDiscount, storeId, date });

test('no observations, or none with a unit price: no price yet', () => {
  expect(suggestPrice([], today)).toBeNull();
  expect(suggestPrice([obs('2026-12-30', null)], today)).toBeNull();
  expect(suggestPrice([obs('2026-12-30', 300, 'rema', 0, 'pant')], today)).toBeNull();
});

test('cheapest paid unit price within 60 days wins, even if older than a dearer one', () => {
  const s = suggestPrice([obs('2026-12-30', 2990, 'kiwi'), obs('2026-11-15', 2580, 'abhiramy'), obs('2026-12-01', 2700)], today);
  expect(s).toEqual({ unitPrice: 2580, storeId: 'abhiramy', date: '2026-11-15', isDiscounted: false, stale: false });
});

test('the 60-day window is inclusive; day 61 falls out', () => {
  // 2026-11-01 is 60 days before 2026-12-31; 2026-10-31 is 61.
  expect(suggestPrice([obs('2026-11-01', 1000), obs('2026-12-30', 2000)], today)?.unitPrice).toBe(1000);
  expect(suggestPrice([obs('2026-10-31', 1000), obs('2026-12-30', 2000)], today)?.unitPrice).toBe(2000);
});

test('an offer price counts and carries the offer badge', () => {
  const s = suggestPrice([obs('2026-12-20', 2000), obs('2026-12-10', 1500, 'meny', 500)], today);
  expect(s).toMatchObject({ unitPrice: 1500, storeId: 'meny', isDiscounted: true, stale: false });
});

test('ties go to the more recent date', () => {
  expect(suggestPrice([obs('2026-12-01', 1000, 'a'), obs('2026-12-20', 1000, 'b'), obs('2026-12-10', 1000, 'c')], today)?.storeId).toBe('b');
});

test('nothing in the window: the most recent older price, marked stale (not the cheapest)', () => {
  const s = suggestPrice([obs('2026-06-01', 900, 'a'), obs('2026-09-01', 1200, 'b', 100)], today);
  expect(s).toEqual({ unitPrice: 1200, storeId: 'b', date: '2026-09-01', isDiscounted: true, stale: true });
});
