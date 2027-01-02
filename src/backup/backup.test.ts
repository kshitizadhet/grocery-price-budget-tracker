import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { saveReceipt } from '../db/receipts';
import { db } from '../db/schema';
import { backupDue, BackupInvalidError, createBackup, parseBackup, restoreBackup, SCHEMA_VERSION } from './backup';

const now = '2026-12-30T00:00:00.000Z';
const tables = ['stores', 'categories', 'products', 'aliases', 'receipts', 'lineItems', 'shoppingItems'] as const;

async function seed() {
  await db.stores.add({ id: 'kiwi', name: 'Kiwi', group: 'supermarket', receiptNames: ['KIWI 505'], createdAt: now, updatedAt: now });
  await db.products.add({
    id: 'milk', name: 'Milk', brand: null, categoryId: 'dairy', compareBy: 'volume', packSize: { amount: 1000, unit: 'ml' },
    prefs: { preferStoreIds: [], preferGroups: [], excludeStoreIds: [], excludeGroups: [] }, archived: false, createdAt: now, updatedAt: now,
  });
  await db.images.add({ id: 'img', blob: new Blob([new Uint8Array([0xff, 0xd8, 0, 1, 2, 250])], { type: 'image/jpeg' }), mime: 'image/jpeg', bytes: 6 });
  await saveReceipt({
    storeId: 'kiwi', date: '2026-12-29', totalPaid: 2490 + 200, receiptDiscount: 0, adjustment: 0, source: 'manual', imageId: 'img',
    fileHash: null, extraction: null, duplicateAck: [], notes: '',
    lines: [
      { kind: 'product', rawText: 'TINE LETTMELK', productId: 'milk', quantity: 1, measure: null, receiptUnitPrice: null, originalAmount: 2990, lineDiscount: 500, paid: 2490 },
      { kind: 'pant', rawText: 'PANT', productId: null, quantity: null, measure: null, receiptUnitPrice: null, originalAmount: 200, lineDiscount: 0, paid: 200 },
    ],
  });
  await db.shoppingItems.add({ id: 's1', productId: 'milk', categoryId: 'dairy', note: '2 l', done: false, doneAt: null, position: 0, createdAt: now, updatedAt: now });
  await db.settings.bulkPut([
    { key: 'budgets', value: [{ fromMonth: '2026-12', amount: 600000 }] },
    { key: 'ai', value: { providers: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite', apiKey: 'sk-secret' }] } },
  ]);
}

const snapshot = async () => ({
  ...Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await db[t].toArray()]))),
  images: await Promise.all((await db.images.toArray()).map(async (i) => ({ ...i, blob: [...new Uint8Array(await i.blob.arrayBuffer())] }))),
  budgets: await db.settings.get('budgets'),
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

test('round trip through the file restores an identical database on a fresh install', async () => {
  await seed();
  const before = await snapshot();
  const text = JSON.stringify(await createBackup(true));
  expect(text).not.toContain('sk-secret');

  await db.delete(); // fresh install: only the seeded categories
  await db.open();
  const parsed = parseBackup(text);
  expect(parsed.summary).toMatchObject({ receipts: 1, products: 1, stores: 1, images: 1, from: '2026-12-29', to: '2026-12-29' });
  expect(parsed.warnings).toEqual([]);
  await restoreBackup(parsed);

  expect(await snapshot()).toEqual(before);
  expect((await db.settings.get('lastBackupAt'))?.value).toBe(JSON.parse(text).exportedAt);
  // The provider and model come back; the key has to be entered again.
  expect((await db.settings.get('ai'))?.value).toEqual({ providers: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite', apiKey: '' }] });
});

test('a key inside a backup file is never restored, and unknown providers are dropped', async () => {
  const b = await createBackup(false);
  b.data.settings.push({ key: 'ai', value: { providers: [{ provider: 'gemini', model: 'm', apiKey: 'sk-planted' }, { provider: 'evil', model: 'm', apiKey: 'x' }] } });
  await restoreBackup(parseBackup(JSON.stringify(b)));
  expect((await db.settings.get('ai'))?.value).toEqual({ providers: [{ provider: 'gemini', model: 'm', apiKey: '' }] });
});

test('restore keeps the device API key and never takes one from the file', async () => {
  await seed();
  const parsed = parseBackup(JSON.stringify(await createBackup(true)));
  const device = { providers: [{ provider: 'anthropic', model: 'claude-haiku-5-5', apiKey: 'sk-device' }] };
  await db.settings.put({ key: 'ai', value: device });
  await restoreBackup(parsed);
  expect((await db.settings.get('ai'))?.value).toEqual(device);
});

test('without images, receipts no longer point at an image', async () => {
  await seed();
  const b = await createBackup(false);
  expect(b.images).toEqual([]);
  expect(b.data.receipts[0].imageId).toBeNull();
  expect(() => parseBackup(JSON.stringify(b))).not.toThrow();
});

test('a corrupt, partial, foreign, newer or inconsistent file is refused and the database is untouched', async () => {
  await seed();
  const good = await createBackup(true);
  const before = await snapshot();
  const text = JSON.stringify(good);
  const edit = (f: (b: typeof good) => void) => {
    const b = structuredClone(good);
    f(b);
    return JSON.stringify(b);
  };
  const bad = {
    corrupt: '{"format": "grocery-tra',
    partial: text.slice(0, text.length / 2),
    foreign: '{"hello": 1}',
    newer: edit((b) => (b.schemaVersion = SCHEMA_VERSION + 1)),
    missingTable: edit((b) => delete (b.data as Partial<typeof b.data>).lineItems),
    floatMoney: edit((b) => (b.data.lineItems[0].paid = 24.9)),
    badDate: edit((b) => (b.data.receipts[0].date = '2026-02-30')),
    badKind: edit((b) => (b.data.lineItems[0].kind = 'coupon')),
    orphanLine: edit((b) => (b.data.lineItems[0].receiptId = 'nope')),
    missingImage: edit((b) => (b.images = [])),
    duplicateId: edit((b) => b.data.stores.push(b.data.stores[0])),
  };
  for (const [name, file] of Object.entries(bad)) {
    expect(() => parseBackup(file), name).toThrow(BackupInvalidError);
  }
  expect(() => parseBackup(bad.newer)).toThrow(/newer version/);
  expect(await snapshot()).toEqual(before);
});

test('a write that fails halfway rolls back the whole restore', async () => {
  await seed();
  const parsed = parseBackup(JSON.stringify(await createBackup(true)));
  const before = await snapshot();
  parsed.data.lineItems.push(parsed.data.lineItems[0]); // duplicate key: fails after earlier tables were cleared and written
  await expect(restoreBackup(parsed)).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
});

test('a receipt that does not reconcile is a warning, not a refusal', async () => {
  await seed();
  const b = await createBackup(true);
  b.data.receipts[0].totalPaid += 100;
  expect(parseBackup(JSON.stringify(b)).warnings).toHaveLength(1);
});

test('backup reminder: after a week or 10 new receipts, never with nothing new', () => {
  const day = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString();
  const at = new Date(Date.UTC(2026, 11, 31));
  expect(backupDue(null, [], at)).toBe(false);
  expect(backupDue(null, [day(30)], at)).toBe(true);
  expect(backupDue(day(1), [], at)).toBe(false);
  expect(backupDue(day(1), [day(1)], at)).toBe(false); // created before the backup was taken
  expect(backupDue(day(25), [day(26)], at)).toBe(false); // 6 days
  expect(backupDue(day(23), [day(26)], at)).toBe(true); // 8 days
  expect(backupDue(day(30), Array.from({ length: 10 }, () => day(31)), at)).toBe(true);
});
