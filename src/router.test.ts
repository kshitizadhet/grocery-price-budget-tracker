import { expect, test } from 'vitest';
import { parse } from './router';

test('parses tab from hash, defaults to list', () => {
  expect(parse('#/receipts')).toBe('receipts');
  expect(parse('#/receipts/abc')).toBe('receipts');
  expect(parse('')).toBe('list');
  expect(parse('#/nope')).toBe('list');
});
