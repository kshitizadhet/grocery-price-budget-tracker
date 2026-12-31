import { expect, test } from 'vitest';
import { formatDay, formatMonth, toIsoDate } from './dates';

test('local dates, no UTC shift', () => {
  expect(toIsoDate(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01');
  expect(formatMonth('2026-12-30')).toBe('December 2026');
  expect(formatDay('2025-03-01')).toBe('Sat, 1 Mar 2025');
});
