import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { addCategory, CatalogError, createProduct, createStore, deleteCategory, deleteProduct, historyOf, restoreProduct, moveCategory, updateCategory, updateProduct, updateStore } from './catalog';
import { saveReceipt } from './receipts';
import { db } from './schema';

const now = '2026-12-30T00:00:00.000Z';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

test('creating a store or product with an existing name returns the existing one', async () => {
  const a = await createStore('Rema 1000', 'supermarket');
  expect((await createStore(' rema 1000 ', 'other')).id).toBe(a.id);
  expect(await db.stores.count()).toBe(1);

  const p = await createProduct('Basmati rice', 'grains', 'weight');
  expect((await createProduct('basmati RICE', 'other', 'item')).id).toBe(p.id);
  expect(await db.products.count()).toBe(1);
});

const ln = (paid: number, quantity: number | null) => ({
  kind: 'product' as const, rawText: 'RIS', productId: 'p', quantity, measure: null, receiptUnitPrice: null, originalAmount: paid, lineDiscount: 0, paid,
});

async function riceWithHistory() {
  const s = await createStore('Abhiramy', 'asian');
  const p = await createProduct('Basmati rice', 'grains', 'weight');
  const line = { ...ln(25800, 2), productId: p.id };
  const receiptId = await saveReceipt({
    storeId: s.id, date: '2026-12-30', totalPaid: 25800, receiptDiscount: 0, adjustment: 0, source: 'manual', imageId: null,
    fileHash: null, extraction: null, duplicateAck: [], notes: '', lines: [line],
  });
  return { s, p, receiptId };
}

test('a new pack size recomputes the unit price of saved lines; paid amounts stay as they were', async () => {
  const { p } = await riceWithHistory();
  expect((await historyOf(p.id).first())?.unitPrice).toBeNull(); // 2 bags, size unknown: no guessed price
  await updateProduct(p.id, { packSize: { amount: 5000, unit: 'g' } });
  expect(await historyOf(p.id).first()).toMatchObject({ unitPrice: 2580, paid: 25800, rawText: 'RIS' }); // 258 kr / 10 kg
  await updateProduct(p.id, { compareBy: 'item' });
  expect((await historyOf(p.id).first())?.unitPrice).toBe(12900);
});

test('product names stay unique per brand; a brand makes a separate product', async () => {
  await createProduct('Basmati rice', 'grains', 'weight');
  const other = await createProduct('Jasmine rice', 'grains', 'weight');
  await expect(updateProduct(other.id, { name: ' basmati RICE ' })).rejects.toBeInstanceOf(CatalogError);
  await updateProduct(other.id, { name: 'Basmati rice', brand: 'India Gate' });
  expect(await db.products.get(other.id)).toMatchObject({ name: 'Basmati rice', brand: 'India Gate' });
});

test('a product with history can only be archived; one without is deleted with its aliases', async () => {
  const { p } = await riceWithHistory();
  await expect(deleteProduct(p.id)).rejects.toBeInstanceOf(CatalogError);
  await updateProduct(p.id, { archived: true });
  expect((await db.products.get(p.id))?.archived).toBe(true);

  const q = await createProduct('Milk', 'dairy', 'volume');
  await db.aliases.add({ id: 'a', productId: q.id, text: 'melk', storeId: null, createdAt: now, updatedAt: now });
  const deleted = await deleteProduct(q.id);
  expect(await db.products.get(q.id)).toBeUndefined();
  expect(await db.aliases.count()).toBe(1); // only the rice alias saved with the receipt
  await restoreProduct(deleted!);
  expect(await db.products.get(q.id)).toEqual(q);
  expect(await db.aliases.count()).toBe(2);
});

test('stores: unique names, receipt-name variants trimmed and de-duplicated', async () => {
  const a = await createStore('Rema 1000', 'supermarket');
  const b = await createStore('Kiwi', 'supermarket');
  await expect(updateStore(b.id, { name: 'rema 1000' })).rejects.toBeInstanceOf(CatalogError);
  await updateStore(a.id, { group: 'other', receiptNames: [' REMA 1000 GRØNLAND ', 'rema 1000 grønland', '', 'REMA TØYEN'] });
  expect(await db.stores.get(a.id)).toMatchObject({ group: 'other', receiptNames: ['REMA 1000 GRØNLAND', 'REMA TØYEN'] });
});

test('categories: add at the end, reorder, rename, delete moves products to Other', async () => {
  const c = await addCategory('Spices', '🌶️');
  expect((await db.categories.orderBy('sortOrder').last())?.id).toBe(c.id);
  await moveCategory(c.id, -1);
  const order = (await db.categories.orderBy('sortOrder').toArray()).map((x) => x.id);
  expect(order.slice(-2)).toEqual([c.id, 'other']);
  await expect(updateCategory(c.id, { name: 'dairy and eggs' })).rejects.toBeInstanceOf(CatalogError);
  await updateCategory(c.id, { name: 'Spices and herbs' });

  const p = await createProduct('Garam masala', c.id, 'weight');
  await deleteCategory(c.id);
  expect((await db.products.get(p.id))?.categoryId).toBe('other');
  await expect(deleteCategory('other')).rejects.toBeInstanceOf(CatalogError);
});
