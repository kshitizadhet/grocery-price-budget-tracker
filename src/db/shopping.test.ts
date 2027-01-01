import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { createProduct, deleteCategory } from './catalog';
import { db } from './schema';
import { addNewToList, addToList, clearCompleted, removeItems, restoreItems, setDone, updateItem } from './shopping';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

test('an unknown name creates a lightweight product with a guessed category; the same name reuses it', async () => {
  const item = await addNewToList('Basmati ris');
  const p = await db.products.get(item.productId);
  expect(p).toMatchObject({ name: 'Basmati ris', categoryId: 'grains', packSize: null });
  expect(item.categoryId).toBe('grains');

  await addNewToList('basmati RIS');
  expect(await db.products.count()).toBe(1);
  expect(await db.shoppingItems.count()).toBe(1);
});

test('adding a product already on the list un-ticks it instead of duplicating', async () => {
  const p = await createProduct('Milk', 'dairy', 'volume');
  const a = await addToList(p.id);
  await setDone(a.id, true);
  expect(await db.shoppingItems.get(a.id)).toMatchObject({ done: true });
  const b = await addToList(p.id);
  expect(b.id).toBe(a.id);
  expect(await db.shoppingItems.get(a.id)).toMatchObject({ done: false, doneAt: null });
});

test('items go to the end of their category', async () => {
  const a = await createProduct('Milk', 'dairy', 'item');
  const b = await createProduct('Cheese', 'dairy', 'item');
  const c = await createProduct('Bread', 'bakery', 'item');
  expect((await addToList(a.id)).position).toBe(0);
  expect((await addToList(b.id)).position).toBe(1);
  expect((await addToList(c.id)).position).toBe(0);
});

test('a category correction sticks to the product; the note is trimmed', async () => {
  const item = await addNewToList('Paneer');
  await updateItem(item.id, { categoryId: 'dairy', note: '  2 packs ' });
  expect(await db.shoppingItems.get(item.id)).toMatchObject({ categoryId: 'dairy', note: '2 packs' });
  expect((await db.products.get(item.productId))?.categoryId).toBe('dairy');
});

test('if the guessed category was deleted, a new product goes to Other', async () => {
  await deleteCategory('grains');
  expect((await addNewToList('Basmati ris')).categoryId).toBe('other');
});

test('clear completed removes only done items, and undo puts them back exactly', async () => {
  const a = await addNewToList('Milk');
  const b = await addNewToList('Bread');
  await setDone(a.id, true);
  const cleared = await clearCompleted();
  expect(cleared.map((i) => i.id)).toEqual([a.id]);
  expect((await db.shoppingItems.toArray()).map((i) => i.id)).toEqual([b.id]);
  await restoreItems(cleared);
  expect(await db.shoppingItems.get(a.id)).toEqual(cleared[0]);

  const removed = await removeItems([b.id, 'gone']);
  expect(removed.map((i) => i.id)).toEqual([b.id]);
});
