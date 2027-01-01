import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { deleteReceipt, findLikelyDuplicates, ReceiptInvalidError, restoreReceipt, saveReceipt, type LineDraft, type ReceiptDraft } from './receipts';
import { db, type Product } from './schema';

const now = '2026-12-30T00:00:00.000Z';
const rice: Product = {
  id: 'rice', name: 'Basmati rice', brand: null, categoryId: 'grains', compareBy: 'weight', packSize: { amount: 5000, unit: 'g' },
  prefs: { preferStoreIds: [], preferGroups: [], excludeStoreIds: [], excludeGroups: [] }, archived: false, createdAt: now, updatedAt: now,
};
const ln = (over: Partial<LineDraft>): LineDraft => ({
  kind: 'product', rawText: '', productId: null, quantity: null, measure: null, receiptUnitPrice: null,
  originalAmount: 0, lineDiscount: 0, paid: 0, ...over,
});
const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({
  storeId: 'abhiramy', date: '2026-12-30', totalPaid: 25800 + 300 + 4990 - 1000, receiptDiscount: 1000, adjustment: 0,
  source: 'manual', imageId: null, fileHash: null, extraction: null, duplicateAck: [], notes: '',
  lines: [
    ln({ rawText: 'BASMATI  RIS 5KG', productId: 'rice', quantity: 2, originalAmount: 25800, paid: 25800 }),
    ln({ kind: 'pant', rawText: 'PANT', originalAmount: 300, paid: 300 }),
    ln({ rawText: 'UKJENT VARE', originalAmount: 5490, lineDiscount: 500, paid: 4990 }),
  ],
  ...over,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.stores.add({ id: 'abhiramy', name: 'Abhiramy', group: 'asian', receiptNames: [], createdAt: now, updatedAt: now });
  await db.products.add(rice);
});

test('seeds categories on first open', async () => {
  expect(await db.categories.count()).toBe(11);
  expect((await db.categories.get('other'))?.name).toBe('Other');
});

test('saves receipt, lines, derived fields and alias in one go', async () => {
  const id = await saveReceipt(draft());
  const r = await db.receipts.get(id);
  expect(r).toMatchObject({ pantPaid: 300, pantReturned: 0, nonGrocery: 0, grocerySpend: 25800 + 4990 - 1000 });

  const lines = await db.lineItems.where('receiptId').equals(id).sortBy('position');
  expect(lines.map((l) => l.unitPrice)).toEqual([2580, null, null]); // 2 × 5 kg for 258 kr; pant and unmatched have none
  expect(lines.map((l) => l.allocatedDiscount)).toEqual([838, 0, 162]);
  expect(lines[0]).toMatchObject({ storeId: 'abhiramy', date: '2026-12-30', rawText: 'BASMATI  RIS 5KG' });

  const history = await db.lineItems.where('[productId+date]').between(['rice', ''], ['rice', '\uffff']).toArray();
  expect(history).toHaveLength(1);

  expect(await db.aliases.toArray()).toMatchObject([{ productId: 'rice', text: 'basmati ris 5kg', storeId: 'abhiramy' }]);
});

test('writes nothing when the receipt does not reconcile', async () => {
  await expect(saveReceipt(draft({ totalPaid: 1 }))).rejects.toBeInstanceOf(ReceiptInvalidError);
  expect(await db.receipts.count()).toBe(0);
  expect(await db.lineItems.count()).toBe(0);
});

test('writes nothing when a product is unknown (rolls back the transaction)', async () => {
  const bad = draft();
  bad.lines[0].productId = 'ghost';
  await expect(saveReceipt(bad)).rejects.toThrow('Unknown product ghost');
  expect(await db.receipts.count()).toBe(0);
});

test('editing replaces lines without duplicating price observations or aliases', async () => {
  const id = await saveReceipt(draft());
  const created = (await db.receipts.get(id))!.createdAt;
  await saveReceipt(draft({ id, date: '2026-12-29' }));
  expect(await db.receipts.count()).toBe(1);
  expect(await db.lineItems.count()).toBe(3);
  expect(await db.aliases.count()).toBe(1);
  expect((await db.lineItems.where('receiptId').equals(id).first())?.date).toBe('2026-12-29');
  expect((await db.receipts.get(id))!.createdAt).toBe(created);
});

test('mapping a line later adds a price observation but leaves the total alone', async () => {
  const d = draft();
  const id = await saveReceipt(d);
  d.lines[2].productId = 'rice';
  await saveReceipt({ ...d, id });
  expect((await db.receipts.get(id))!.totalPaid).toBe(d.totalPaid);
  expect(await db.lineItems.where('[productId+date]').between(['rice', ''], ['rice', '\uffff']).count()).toBe(2);
});

test('delete removes receipt, lines and image, keeps aliases; undo restores them', async () => {
  await db.images.add({ id: 'img', blob: new Blob(['x']), mime: 'image/jpeg', bytes: 1 });
  const id = await saveReceipt(draft({ imageId: 'img' }));
  const before = { r: await db.receipts.get(id), lines: await db.lineItems.toArray() };
  const deleted = await deleteReceipt(id);
  expect(await db.receipts.count()).toBe(0);
  expect(await db.lineItems.count()).toBe(0);
  expect(await db.images.count()).toBe(0);
  expect(await db.aliases.count()).toBe(1);

  await restoreReceipt(deleted!);
  expect(await db.receipts.get(id)).toEqual(before.r);
  expect(await db.lineItems.toArray()).toEqual(before.lines);
  expect(await db.images.count()).toBe(1);
});

test('likely duplicate: same store, date and total, unless acknowledged', async () => {
  const id = await saveReceipt(draft());
  const again = draft();
  expect((await findLikelyDuplicates(again)).map((r) => r.id)).toEqual([id]);
  expect(await findLikelyDuplicates({ ...again, totalPaid: again.totalPaid + 1 })).toEqual([]);
  expect(await findLikelyDuplicates({ ...again, date: '2026-12-29' })).toEqual([]);
  expect(await findLikelyDuplicates({ ...again, duplicateAck: [id] })).toEqual([]);
  expect(await findLikelyDuplicates({ ...again, id })).toEqual([]); // editing itself
});

test('saves a scanned receipt image in the same transaction, and nothing when the receipt is invalid', async () => {
  const image = { id: 'img1', blob: new Blob(['x'], { type: 'image/jpeg' }), mime: 'image/jpeg', bytes: 1 };
  await expect(saveReceipt(draft({ imageId: 'img1', totalPaid: 1 }), image)).rejects.toBeInstanceOf(ReceiptInvalidError);
  expect(await db.images.count()).toBe(0);
  await expect(saveReceipt(draft({ imageId: 'other' }), image)).rejects.toBeInstanceOf(ReceiptInvalidError);
  const id = await saveReceipt(draft({ imageId: 'img1', fileHash: 'abc' }), image);
  expect((await db.receipts.get(id))?.imageId).toBe('img1');
  expect((await db.images.get('img1'))?.mime).toBe('image/jpeg');
});

test('creates the new products of a scanned receipt in the same save, once per name, and learns their receipt text', async () => {
  const d = draft({
    totalPaid: 2000 + 1000,
    receiptDiscount: 0,
    lines: [
      ln({ id: 'a', rawText: 'MORELLER', originalAmount: 2000, paid: 2000 }),
      ln({ id: 'b', rawText: 'MORELLER', originalAmount: 1000, paid: 1000 }),
    ],
  });
  const np = { name: 'Moreller', categoryId: 'fruit-veg', compareBy: 'weight' as const };
  await expect(saveReceipt({ ...d, totalPaid: 1 }, undefined, { a: np, b: np })).rejects.toBeInstanceOf(ReceiptInvalidError);
  expect(await db.products.count()).toBe(1); // nothing created for a receipt that doesn't save
  const id = await saveReceipt(d, undefined, { a: np, b: np });
  const created = (await db.products.toArray()).filter((p) => p.name === 'Moreller');
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ categoryId: 'fruit-veg', compareBy: 'weight' });
  const lines = await db.lineItems.where('receiptId').equals(id).toArray();
  expect(lines.every((l) => l.productId === created[0].id)).toBe(true);
  expect((await db.aliases.where('text').equals('moreller').first())?.productId).toBe(created[0].id);
  expect(d.lines[0].productId).toBeNull(); // the caller's draft isn't changed
});
