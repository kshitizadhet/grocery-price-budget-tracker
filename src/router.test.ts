import { expect, test } from 'vitest';
import { parse } from './router';

test('parses tab and sub-path from hash, defaults to list', () => {
  expect(parse('#/receipts')).toEqual({ tab: 'receipts', rest: [] });
  expect(parse('#/receipts/abc/edit')).toEqual({ tab: 'receipts', rest: ['abc', 'edit'] });
  expect(parse('')).toEqual({ tab: 'list', rest: [] });
  expect(parse('#/nope/x')).toEqual({ tab: 'list', rest: [] });
});
