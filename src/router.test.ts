import { expect, test } from 'vitest';
import { parse, transition } from './router';

test('parses tab and sub-path from hash, defaults to the list', () => {
  expect(parse('#/receipts/abc/edit')).toEqual({ tab: 'receipts', rest: ['abc', 'edit'] });
  expect(parse('#/spending')).toEqual({ tab: 'spending', rest: [] });
  expect(parse('')).toEqual({ tab: 'list', rest: [] });
  expect(parse('#/list')).toEqual({ tab: 'list', rest: [] });
  expect(parse('#/nope')).toEqual({ tab: 'list', rest: [] });
});

test('picks a spatial transition', () => {
  const p = (h: string) => parse(h);
  expect(transition(p('#/receipts'), p('#/receipts/a'))).toBe('push');
  expect(transition(p('#/receipts/a'), p('#/receipts'))).toBe('pop');
  expect(transition(p('#/receipts/a'), p('#/receipts/a/edit'))).toBe('modal-in');
  expect(transition(p('#/receipts/new'), p('#/receipts/b'))).toBe('modal-out');
  expect(transition(p('#/receipts'), p('#/spending'))).toBe('none');
  expect(transition(p('#/more'), p('#/more/products'))).toBe('push');
  expect(transition(p('#/more/products/a'), p('#/more/products'))).toBe('pop');
  expect(transition(p('#/more/backup'), p('#/spending'))).toBe('none');
});
