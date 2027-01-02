import { expect, test } from 'vitest';
import { ago, daysBetween, formatDay, formatMonth, toIsoDate } from './dates';

test('local dates, no UTC shift', () => {
  expect(toIsoDate(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01');
  expect(formatMonth('2026-12-30')).toBe('December 2026');
  expect(formatDay('2025-03-01')).toBe('Sat, 1 Mar 2025');
  expect(formatDay(`${new Date().getFullYear()}-03-01`)).toMatch(/^[A-Z][a-z]{2}, 1 Mar$/); // same comma without the year
});

test('relative ages count local calendar days, across DST and months', () => {
  expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // DST change on 29 Mar
  expect(ago('2026-12-31', '2026-12-31')).toBe('today');
  expect(ago('2026-12-30', '2026-12-31')).toBe('yesterday');
  expect(ago('2026-12-26', '2026-12-31')).toBe('5 days ago');
  expect(ago('2026-09-28', '2026-12-31')).toBe('3 months ago');
  expect(ago('2025-06-01', '2026-12-31')).toBe('2 years ago');
});
