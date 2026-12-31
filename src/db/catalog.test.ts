import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { createProduct, createStore } from './catalog';
import { db } from './schema';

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
