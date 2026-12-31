import { expect, test } from 'vitest';
import { guessCategory, matchLine, normalise, rankProducts, similarity } from './matching';

const p = (id: string, name: string, extra: { brand?: string; archived?: boolean } = {}) => ({ id, name, brand: extra.brand ?? null, archived: extra.archived ?? false });
const products = [p('rice', 'Basmati rice'), p('rice-ig', 'Basmati rice', { brand: 'India Gate' }), p('milk', 'Lettmelk'), p('old', 'Rice cakes', { archived: true })];
const aliases = [
  { productId: 'rice', text: 'basmati ris 5kg', storeId: 'abhiramy' },
  { productId: 'rice-ig', text: 'basmati ris 5kg', storeId: 'cash' },
  { productId: 'milk', text: 'tine lettmelk 1l', storeId: null },
];

test('normalise folds case, æøå and accents, and drops sizes, prices and punctuation', () => {
  expect(normalise('  BASMATI  RIS 5KG ')).toBe('basmati ris');
  expect(normalise('Smør 500g')).toBe('smor');
  expect(normalise('Blåbær 4x125g 39,90')).toBe('blabaer');
  expect(normalise('Crème fraîche, 18%')).toBe('creme fraiche');
  expect(normalise('REMA 1000')).toBe('rema');
});

test('similarity: identical 1, typos close, unrelated low, word starts count', () => {
  expect(similarity('lettmelk', 'lettmelk')).toBe(1);
  expect(similarity('letmelk', 'lettmelk')).toBeGreaterThan(0.5);
  expect(similarity('bas ri', 'basmati rice')).toBeCloseTo(0.9);
  expect(similarity('kylling', 'basmati rice')).toBeLessThan(0.2);
});

test('search ranks by name and by known receipt texts, never archived products', () => {
  expect(rankProducts('basm', products, aliases).map((x) => x.id)).toEqual(['rice', 'rice-ig']);
  expect(rankProducts('india', products, aliases).map((x) => x.id)).toEqual(['rice-ig']);
  expect(rankProducts('tine', products, aliases).map((x) => x.id)).toEqual(['milk']); // only on the receipt text
  expect(rankProducts('rice cakes', products, aliases).map((x) => x.id)).not.toContain('old');
  expect(rankProducts('  ', products, aliases)).toEqual([]);
});

test('line matching: exact alias for this store first, any store next, else only a suggestion', () => {
  expect(matchLine('BASMATI RIS 5KG', 'cash', products, aliases)).toEqual({ productId: 'rice-ig', exact: true });
  expect(matchLine('BASMATI  RIS 5 KG', 'abhiramy', products, aliases)).toEqual({ productId: 'rice', exact: true });
  expect(matchLine('TINE LETTMELK 1L', 'kiwi', products, aliases)).toEqual({ productId: 'milk', exact: true });
  expect(matchLine('LETTMELK 1,75L', 'kiwi', products, [])).toEqual({ productId: 'milk', exact: false });
  expect(matchLine('PANT', 'kiwi', products, aliases)).toBeNull();
  // an alias of an archived product is ignored, and a half-matching name isn't strong enough to suggest
  expect(matchLine('RICE CAKES', null, products, [{ productId: 'old', text: 'rice cakes', storeId: null }])).toBeNull();
});

test('category guess from English and Norwegian names, longest keyword wins, short words whole only', () => {
  expect(guessCategory('Basmati rice')).toBe('grains');
  expect(guessCategory('Kyllingfilet')).toBe('meat');
  expect(guessCategory('Kjøttdeig')).toBe('meat');
  expect(guessCategory('Lettmelk')).toBe('dairy');
  expect(guessCategory('Vanilla ice cream')).toBe('frozen');
  expect(guessCategory('Isbergsalat')).toBe('fruit-veg');
  expect(guessCategory('Olivenolje')).toBe('other');
  expect(guessCategory('Grandiosa pizza')).toBe('frozen');
  expect(guessCategory('Toalettpapir')).toBe('household');
  expect(guessCategory('Something odd')).toBe('other');
});
