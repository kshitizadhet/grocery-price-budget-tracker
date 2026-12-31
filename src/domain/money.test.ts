import { expect, test } from 'vitest';
import { formatNOK, parseMoney } from './money';

test('parses Norwegian and English decimals to øre', () => {
  expect(parseMoney('129,50')).toBe(12950);
  expect(parseMoney('129.50')).toBe(12950);
  expect(parseMoney('129,5')).toBe(12950);
  expect(parseMoney('129')).toBe(12900);
  expect(parseMoney(' 129,50 kr')).toBe(12950);
  expect(parseMoney('-12,00')).toBe(-1200);
  expect(parseMoney('0,07')).toBe(7);
});

test('parses thousands separators', () => {
  expect(parseMoney('1 234,50')).toBe(123450);
  expect(parseMoney('1\u00a0234,50')).toBe(123450);
  expect(parseMoney('1.234,50')).toBe(123450);
  expect(parseMoney('1,234.50')).toBe(123450);
  expect(parseMoney('1.234.567')).toBe(123456700);
});

test('rejects ambiguous or invalid input instead of guessing', () => {
  for (const s of ['1.234', '1,234', '12,345,6', '1.2.3', 'abc', '', '12,345.678', '1,23,45', '--5'])
    expect(parseMoney(s), s).toBeNull();
});

test('formats øre as NOK', () => {
  expect(formatNOK(123450).replace(/\s/g, ' ')).toBe('1 234,50 kr');
});
