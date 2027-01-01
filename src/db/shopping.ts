import { guessCategory } from '../domain/matching';
import { createProduct } from './catalog';
import { db, type ShoppingItem } from './schema';

const stamp = () => new Date().toISOString();

/**
 * Puts a product on the list, at the end of its category. If it's already there, it's un-ticked instead of added twice.
 */
export async function addToList(productId: string): Promise<ShoppingItem> {
  return db.transaction('rw', db.products, db.shoppingItems, async () => {
    const product = await db.products.get(productId);
    if (!product) throw new Error('No such product');
    const existing = await db.shoppingItems.filter((i) => i.productId === productId).first();
    const now = stamp();
    if (existing) {
      const item = { ...existing, done: false, doneAt: null, updatedAt: now };
      await db.shoppingItems.put(item);
      return item;
    }
    const inCategory = await db.shoppingItems.where('categoryId').equals(product.categoryId).toArray();
    const item: ShoppingItem = {
      id: crypto.randomUUID(), productId, categoryId: product.categoryId, note: '', done: false, doneAt: null,
      position: Math.max(-1, ...inCategory.map((i) => i.position)) + 1, createdAt: now, updatedAt: now,
    };
    await db.shoppingItems.add(item);
    return item;
  });
}

/** An unknown name becomes a lightweight product (name + guessed category, no price yet), then goes on the list. */
export async function addNewToList(name: string): Promise<ShoppingItem> {
  const guess = guessCategory(name);
  // The guess is a built-in category id; if the user deleted that category, use Other.
  const categoryId = (await db.categories.get(guess)) ? guess : 'other';
  const product = await createProduct(name, categoryId, 'item');
  return addToList(product.id);
}

export async function setDone(id: string, done: boolean): Promise<void> {
  const now = stamp();
  await db.shoppingItems.update(id, { done, doneAt: done ? now : null, updatedAt: now });
}

/** Edits an item's note or category. A category change sticks to the product too (PRS §15.4). */
export async function updateItem(id: string, edit: Partial<Pick<ShoppingItem, 'note' | 'categoryId'>>): Promise<void> {
  await db.transaction('rw', db.products, db.shoppingItems, async () => {
    const item = await db.shoppingItems.get(id);
    if (!item) return;
    const now = stamp();
    await db.shoppingItems.put({ ...item, ...edit, note: (edit.note ?? item.note).trim(), updatedAt: now });
    if (edit.categoryId && edit.categoryId !== item.categoryId) await db.products.update(item.productId, { categoryId: edit.categoryId, updatedAt: now });
  });
}

/** Removes items and returns them for undo. */
export async function removeItems(ids: string[]): Promise<ShoppingItem[]> {
  return db.transaction('rw', db.shoppingItems, async () => {
    const items = (await db.shoppingItems.bulkGet(ids)).filter((i): i is ShoppingItem => !!i);
    await db.shoppingItems.bulkDelete(items.map((i) => i.id));
    return items;
  });
}

/** The explicit "Clear completed": done items are never removed any other way. */
export async function clearCompleted(): Promise<ShoppingItem[]> {
  return removeItems((await db.shoppingItems.filter((i) => i.done).toArray()).map((i) => i.id));
}

/** Undo for removeItems / clearCompleted: puts the exact records back. */
export const restoreItems = (items: ShoppingItem[]) => db.shoppingItems.bulkPut(items);
