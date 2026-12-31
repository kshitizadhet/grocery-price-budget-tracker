import { expect, test } from 'vitest';
import { formatMeasure, formatUnitPrice, parseAmount, toMeasure, unitPrice } from './units';

const weight = { compareBy: 'weight', packSize: null } as const;

test('converts input units to base units', () => {
  expect(toMeasure(2, 'kg')).toEqual({ amount: 2000, unit: 'g' });
  expect(toMeasure(1.5, 'l')).toEqual({ amount: 1500, unit: 'ml' });
  expect(toMeasure(3, 'dl')).toEqual({ amount: 300, unit: 'ml' });
  expect(toMeasure(33, 'cl')).toEqual({ amount: 330, unit: 'ml' });
  expect(toMeasure(6, 'stk')).toEqual({ amount: 6, unit: 'item' });
  expect(toMeasure(0, 'kg')).toBeNull();
  expect(toMeasure(-1, 'g')).toBeNull();
});

test('2 kg rice for 129 kr is 64,50 kr/kg', () => {
  expect(unitPrice({ paid: 12900, quantity: null, measure: toMeasure(2, 'kg') }, weight)).toBe(6450);
});

test('weighed line: 0,512 kg at 46,03 kr', () => {
  expect(unitPrice({ paid: 4603, quantity: null, measure: { amount: 512, unit: 'g' } }, weight)).toBe(8990);
});

test('count-only line uses the user-entered pack size', () => {
  const p = { compareBy: 'weight', packSize: { amount: 5000, unit: 'g' } } as const;
  expect(unitPrice({ paid: 25800, quantity: 2, measure: null }, p)).toBe(2580); // 10 kg → 25,80 kr/kg
});

test('per item and per litre', () => {
  expect(unitPrice({ paid: 1000, quantity: 3, measure: null }, { compareBy: 'item', packSize: null })).toBe(333);
  expect(unitPrice({ paid: 2500, quantity: 1, measure: { amount: 1500, unit: 'ml' } }, { compareBy: 'volume', packSize: null })).toBe(1667);
  // per item still uses the count when the line or pack size is a weight: 2 bags of 5 kg for 258 kr = 129 kr each
  expect(unitPrice({ paid: 25800, quantity: 2, measure: { amount: 10000, unit: 'g' } }, { compareBy: 'item', packSize: { amount: 5000, unit: 'g' } })).toBe(12900);
});

test('never invents a unit price', () => {
  expect(unitPrice({ paid: 12900, quantity: 2, measure: null }, weight)).toBeNull(); // weight product, count only, no pack size
  expect(unitPrice({ paid: 12900, quantity: null, measure: null }, weight)).toBeNull();
  expect(unitPrice({ paid: -12900, quantity: null, measure: toMeasure(2, 'kg') }, weight)).toBeNull();
  expect(unitPrice({ paid: 0, quantity: 1, measure: null }, { compareBy: 'item', packSize: null })).toBeNull();
});

test('parses and formats amounts', () => {
  expect(parseAmount('0,512')).toBe(0.512);
  expect(parseAmount('1.5')).toBe(1.5);
  for (const s of ['', '0', '-1', 'abc', '1,2,3']) expect(parseAmount(s), s).toBeNull();
  expect(toMeasure(0.29, 'kg')).toEqual({ amount: 290, unit: 'g' });
  expect(formatMeasure({ amount: 512, unit: 'g' })).toBe('512 g');
  expect(formatMeasure({ amount: 1500, unit: 'ml' })).toBe('1,5 l');
  expect(formatMeasure({ amount: 6, unit: 'item' })).toBe('6 stk');
  expect(formatUnitPrice(6450, 'weight').replace(/\s/g, ' ')).toBe('64,50 kr/kg');
});
