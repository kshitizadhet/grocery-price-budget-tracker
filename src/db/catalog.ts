import Dexie from 'dexie';
import { unitPrice, type CompareBy } from '../domain/units';
import { db, type Alias, type Category, type Product, type ShoppingItem, type Store, type StoreGroup } from './schema';

const same = (a: string, b: string) => a.trim().toLocaleLowerCase('nb') === b.trim().toLocaleLowerCase('nb');
const stamp = () => new Date().toISOString();

/** A user-facing refusal (name taken, has history, …): safe to show as is. */
export class CatalogError extends Error {}

/** Returns the existing store with that name (case-insensitive) or creates it. Stores are one per chain. */
export async function createStore(name: string, group: StoreGroup): Promise<Store> {
  return db.transaction('rw', db.stores, async () => {
    const existing = (await db.stores.toArray()).find((s) => same(s.name, name));
    if (existing) return existing;
    const now = stamp();
    const store: Store = { id: crypto.randomUUID(), name: name.trim(), group, receiptNames: [], createdAt: now, updatedAt: now };
    await db.stores.add(store);
    return store;
  });
}

/** Renames, regroups or sets the receipt-name variants of a store. Names stay unique; variants are trimmed and de-duplicated. */
export async function updateStore(id: string, edit: Partial<Pick<Store, 'name' | 'group' | 'receiptNames'>>): Promise<void> {
  await db.transaction('rw', db.stores, async () => {
    const s = await db.stores.get(id);
    if (!s) throw new CatalogError('This store no longer exists.');
    const name = (edit.name ?? s.name).trim();
    if (!name) throw new CatalogError('A store needs a name.');
    if ((await db.stores.toArray()).some((o) => o.id !== id && same(o.name, name))) throw new CatalogError(`There's already a store called ${name}.`);
    const receiptNames = (edit.receiptNames ?? s.receiptNames).map((n) => n.trim()).filter((n, i, all) => n && all.findIndex((m) => same(m, n)) === i);
    await db.stores.put({ ...s, ...edit, name, receiptNames, updatedAt: stamp() });
  });
}

/** Returns the existing unbranded product with that name (case-insensitive) or creates a lightweight one. */
export async function createProduct(name: string, categoryId: string, compareBy: CompareBy): Promise<Product> {
  return db.transaction('rw', db.products, async () => {
    const existing = (await db.products.toArray()).find((p) => !p.brand && same(p.name, name));
    if (existing) return existing;
    const now = stamp();
    const product: Product = {
      id: crypto.randomUUID(), name: name.trim(), brand: null, categoryId, compareBy, packSize: null,
      prefs: { preferStoreIds: [], preferGroups: [], excludeStoreIds: [], excludeGroups: [] },
      archived: false, createdAt: now, updatedAt: now,
    };
    await db.products.add(product);
    return product;
  });
}

/** A product's price observations: its saved receipt lines (DATA_MODEL §1). */
export const historyOf = (productId: string) => db.lineItems.where('[productId+date]').between([productId, Dexie.minKey], [productId, Dexie.maxKey]);

export type ProductEdit = Partial<Pick<Product, 'name' | 'brand' | 'categoryId' | 'compareBy' | 'packSize' | 'archived'>>;

/**
 * Edits a product. Line unit prices are derived from compareBy and pack size, so changing either recomputes them
 * on every saved line of the product in the same transaction. Paid amounts and receipt texts are never touched.
 */
export async function updateProduct(id: string, edit: ProductEdit): Promise<void> {
  await db.transaction('rw', db.products, db.lineItems, async () => {
    const p = await db.products.get(id);
    if (!p) throw new CatalogError('This product no longer exists.');
    const name = (edit.name ?? p.name).trim();
    const brand = (edit.brand === undefined ? p.brand : edit.brand)?.trim() || null;
    if (!name) throw new CatalogError('A product needs a name.');
    const taken = (await db.products.toArray()).some((o) => o.id !== id && same(o.name, name) && same(o.brand ?? '', brand ?? ''));
    if (taken) throw new CatalogError(`There's already a product called ${brand ? `${name}, ${brand}` : name}.`);
    const next: Product = { ...p, ...edit, name, brand, updatedAt: stamp() };
    await db.products.put(next);
    if (edit.compareBy !== undefined || edit.packSize !== undefined) {
      await historyOf(id).modify((l) => {
        if (l.kind === 'product') l.unitPrice = unitPrice(l, next);
      });
    }
  });
}

export type DeletedProduct = { product: Product; aliases: Alias[]; items: ShoppingItem[] };

/**
 * Deletes a product that has no price history, with its aliases and list items, and returns them for undo.
 * One with history can only be archived.
 */
export async function deleteProduct(id: string): Promise<DeletedProduct | null> {
  return db.transaction('rw', [db.products, db.lineItems, db.aliases, db.shoppingItems], async () => {
    if (await historyOf(id).count()) throw new CatalogError('This product is on saved receipts, so it can only be archived.');
    const product = await db.products.get(id);
    if (!product) return null;
    const aliases = await db.aliases.where('productId').equals(id).toArray();
    const items = await db.shoppingItems.filter((i) => i.productId === id).toArray();
    await db.aliases.bulkDelete(aliases.map((a) => a.id));
    await db.shoppingItems.bulkDelete(items.map((i) => i.id));
    await db.products.delete(id);
    return { product, aliases, items };
  });
}

/** Undo for deleteProduct: puts the exact records back. */
export async function restoreProduct({ product, aliases, items }: DeletedProduct): Promise<void> {
  await db.transaction('rw', [db.products, db.aliases, db.shoppingItems], async () => {
    await db.products.put(product);
    await db.aliases.bulkPut(aliases);
    await db.shoppingItems.bulkPut(items);
  });
}

// Categories. 'other' is where products go when their category is deleted, so it can't be deleted itself.
export const FALLBACK_CATEGORY = 'other';

async function assertFreeName(name: string, exceptId?: string) {
  if (!name) throw new CatalogError('A category needs a name.');
  if ((await db.categories.toArray()).some((c) => c.id !== exceptId && same(c.name, name))) throw new CatalogError(`There's already a category called ${name}.`);
}

export async function addCategory(name: string, icon: string): Promise<Category> {
  return db.transaction('rw', db.categories, async () => {
    await assertFreeName(name.trim());
    const last = await db.categories.orderBy('sortOrder').last();
    const now = stamp();
    const c: Category = { id: crypto.randomUUID(), name: name.trim(), icon: icon.trim() || '🛒', sortOrder: (last?.sortOrder ?? -1) + 1, createdAt: now, updatedAt: now };
    await db.categories.add(c);
    return c;
  });
}

export async function updateCategory(id: string, edit: Partial<Pick<Category, 'name' | 'icon'>>): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    const c = await db.categories.get(id);
    if (!c) throw new CatalogError('This category no longer exists.');
    const name = (edit.name ?? c.name).trim();
    await assertFreeName(name, id);
    await db.categories.put({ ...c, name, icon: edit.icon?.trim() || c.icon, updatedAt: stamp() });
  });
}

/** Moves a category one place up (-1) or down (+1) by swapping it with its neighbour. */
export async function moveCategory(id: string, by: -1 | 1): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    const all = await db.categories.orderBy('sortOrder').toArray();
    const i = all.findIndex((c) => c.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= all.length) return;
    const now = stamp();
    await db.categories.bulkPut([
      { ...all[i], sortOrder: all[j].sortOrder, updatedAt: now },
      { ...all[j], sortOrder: all[i].sortOrder, updatedAt: now },
    ]);
  });
}

/** Deletes a category; its products and list items move to Other (DATA_MODEL §2). */
export async function deleteCategory(id: string): Promise<void> {
  if (id === FALLBACK_CATEGORY) throw new CatalogError('Other is where uncategorised products go, so it can’t be deleted.');
  await db.transaction('rw', [db.categories, db.products, db.shoppingItems], async () => {
    const now = stamp();
    await db.products.where('categoryId').equals(id).modify({ categoryId: FALLBACK_CATEGORY, updatedAt: now });
    await db.shoppingItems.where('categoryId').equals(id).modify({ categoryId: FALLBACK_CATEGORY, updatedAt: now });
    await db.categories.delete(id);
  });
}
