import { expect, test } from 'vitest';
import type { Alias, Category, Product, Store } from '../db/schema';
import { AiError } from './provider';
import { findStore, parseAnswer, toDraft, type Catalog } from './validate';

// Hand-written fake extraction outputs only (PLAN Phase 5): no real receipts in the repo.
const now = '2026-12-30T00:00:00.000Z';
const store = (id: string, name: string, receiptNames: string[] = []): Store => ({ id, name, group: 'supermarket', receiptNames, createdAt: now, updatedAt: now });
const product = (id: string, name: string): Product => ({
  id, name, brand: null, categoryId: 'other', compareBy: 'item', packSize: null,
  prefs: { preferStoreIds: [], preferGroups: [], excludeStoreIds: [], excludeGroups: [] }, archived: false, createdAt: now, updatedAt: now,
});
const cat = (id: string, name: string): Category => ({ id, name, sortOrder: 0, icon: '', createdAt: now, updatedAt: now });
const alias = (productId: string, text: string, storeId: string | null): Alias => ({ id: text, productId, text, storeId, createdAt: now, updatedAt: now });

const catalog: Catalog = {
  stores: [store('rema', 'Rema 1000'), store('kiwi', 'Kiwi', ['KIWI 505 STORO'])],
  products: [product('milk', 'Lettmelk'), product('rice', 'Basmati rice')],
  aliases: [alias('milk', 'tine lettmelk 1l', 'rema')],
  categories: [cat('dairy', 'Dairy and eggs'), cat('grains', 'Grains and rice'), cat('other', 'Other')],
};
const line = (over: object) => ({
  rawText: 'X', kind: 'product', suggestedName: null, suggestedCategory: null, quantity: null, measureAmount: null, measureUnit: null,
  unitPrice: null, originalAmount: null, discount: null, paid: null, ...over,
});
const answer = (over: object = {}) =>
  JSON.stringify({ storeName: 'REMA 1000 GRØNLAND', date: '2026-12-29', currency: 'NOK', total: 64.8, receiptDiscount: null, lines: [], warnings: [], ...over });

test('parses answers wrapped in fences or text, rejects unreadable ones', () => {
  expect(parseAnswer('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  expect(parseAnswer('Here you go: {"a":1} thanks')).toEqual({ a: 1 });
  expect(() => parseAnswer('sorry, no')).toThrow(AiError);
  expect(() => toDraft('{"storeName":"x"}', catalog, '2026-12-30')).toThrow(/no receipt lines/);
});

test('converts kroner to øre and keeps what was printed', () => {
  const d = toDraft(answer({
    lines: [
      line({ rawText: 'TINE LETTMELK 1L', originalAmount: 24.9, discount: 0, paid: 24.9 }),
      line({ rawText: 'BASMATI RIS 5KG', suggestedName: 'Basmati rice', suggestedCategory: 'Grains and rice', quantity: 1, measureAmount: 5, measureUnit: 'kg', originalAmount: 44.9, discount: 5, paid: 39.9 }),
    ],
  }), catalog, '2026-12-30');
  expect(d).toMatchObject({ storeId: 'rema', storeText: 'REMA 1000 GRØNLAND', date: '2026-12-29', totalPaid: 6480, receiptDiscount: 0 });
  expect(d.lines[0]).toMatchObject({ productId: 'milk', paid: 2490, originalAmount: 2490, lineDiscount: 0 }); // exact alias at this store
  expect(d.lines[1]).toMatchObject({ productId: null, paid: 3990, originalAmount: 4490, lineDiscount: 500, measure: { amount: 5000, unit: 'g' } });
  expect(d.hints[d.lines[1].id]).toEqual({ name: 'Basmati rice', categoryId: 'grains', productId: 'rice' }); // fuzzy: suggested, not accepted
  expect(d.warnings).toEqual([]);
});

test('accepts money sent as text, and refuses ambiguous text', () => {
  const d = toDraft(answer({ total: 'kr 1 234,50', receiptDiscount: '10,00', lines: [line({ paid: '29,90' }), line({ paid: '1.234' })] }), catalog, '2026-12-30');
  expect(d.totalPaid).toBe(123450);
  expect(d.receiptDiscount).toBe(1000);
  expect(d.lines.map((l) => l.paid)).toEqual([2990]); // "1.234" could be 1234 or 1,234 kr: left out and reported
  expect(d.warnings.join()).toMatch(/no price/);
});

test('fills a missing amount from the other two, and flags amounts that disagree', () => {
  const d = toDraft(answer({
    lines: [
      line({ paid: 10, discount: 2 }),
      line({ originalAmount: 10, discount: 2 }),
      line({ rawText: 'BAD', originalAmount: 10, discount: 2, paid: 9 }),
      line({ rawText: 'MORE', originalAmount: 10, paid: 12 }),
    ],
  }), catalog, '2026-12-30');
  expect(d.lines.map((l) => [l.originalAmount, l.lineDiscount, l.paid])).toEqual([[1200, 200, 1000], [1000, 200, 800], [1100, 200, 900], [1200, 0, 1200]]);
  expect(d.warnings).toHaveLength(2);
});

test('pant return is negative, weighed items keep their weight, odd values become warnings', () => {
  const d = toDraft(answer({
    date: '2027-05-01', currency: 'SEK', total: null, receiptDiscount: -10, warnings: ['Line 3 is blurry'],
    lines: [
      line({ kind: 'pant_return', rawText: 'PANT RETUR', paid: 6 }),
      line({ rawText: 'BANANER', measureAmount: 0.512, measureUnit: 'kg', unitPrice: 39.9, paid: 20.43 }),
      line({ kind: 'bogus', rawText: 'POSE', paid: 2, quantity: -1 }),
      line({ rawText: 'NOTHING' }),
    ],
  }), catalog, '2026-12-30');
  expect(d.date).toBe('2026-12-30'); // future date replaced by today, with a warning
  expect(d.totalPaid).toBeNull();
  expect(d.receiptDiscount).toBe(1000);
  expect(d.lines[0]).toMatchObject({ kind: 'pant_return', paid: -600, originalAmount: -600, lineDiscount: 0 });
  expect(d.lines[1]).toMatchObject({ quantity: null, measure: { amount: 512, unit: 'g' }, receiptUnitPrice: 3990 });
  expect(d.lines[2]).toMatchObject({ kind: 'other', quantity: null });
  expect(d.lines).toHaveLength(3); // a line with no price is left out and reported
  expect(d.warnings.join('\n')).toMatch(/date.*looks wrong[\s\S]*SEK[\s\S]*till total[\s\S]*negative[\s\S]*unknown type[\s\S]*quantity[\s\S]*no price[\s\S]*AI: Line 3 is blurry/);
});

test('a product line with nothing similar gets a product to create; a similar one stays a suggestion', () => {
  const d = toDraft(answer({
    lines: [
      line({ rawText: 'MORELLER', measureAmount: 0.202, measureUnit: 'kg', unitPrice: 99, paid: 20 }), // no AI name: from the receipt text
      line({ rawText: 'JUICE', suggestedName: 'Orange juice', suggestedCategory: 'Drinks', measureAmount: 1, measureUnit: 'l', paid: 30 }),
      line({ rawText: 'RIS JASMIN', suggestedName: 'Basmati rice', paid: 40 }), // AI name close to an existing product
      line({ kind: 'pant', rawText: 'PANT', paid: 3 }),
    ],
  }), catalog, '2026-12-30');
  const [cherries, juice, rice, pant] = d.lines;
  expect(d.newProducts[cherries.id]).toEqual({ name: 'Moreller', categoryId: 'other', compareBy: 'weight' });
  expect(d.newProducts[juice.id]).toMatchObject({ name: 'Orange juice', compareBy: 'volume' });
  expect(d.newProducts[rice.id]).toBeUndefined();
  expect(d.hints[rice.id].productId).toBe('rice');
  expect(d.newProducts[pant.id]).toBeUndefined();
  expect(Object.keys(d.newProducts)).toHaveLength(2);
});

test('matches stores by receipt-name variant or by chain name inside the printed name', () => {
  expect(findStore('KIWI 505 STORO', catalog.stores)?.id).toBe('kiwi');
  expect(findStore('Rema 1000 Grønland', catalog.stores)?.id).toBe('rema');
  expect(findStore('Meny Storo', catalog.stores)).toBeUndefined();
  expect(findStore('Kiwi-butikken', catalog.stores)?.id).toBe('kiwi'); // punctuation is ignored
});
