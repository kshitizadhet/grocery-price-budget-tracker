import type { CompareBy } from '../domain/units';
import { db, type Product, type Store, type StoreGroup } from './schema';

const same = (a: string, b: string) => a.trim().toLocaleLowerCase('nb') === b.trim().toLocaleLowerCase('nb');

/** Returns the existing store with that name (case-insensitive) or creates it. Stores are one per chain. */
export async function createStore(name: string, group: StoreGroup): Promise<Store> {
  return db.transaction('rw', db.stores, async () => {
    const existing = (await db.stores.toArray()).find((s) => same(s.name, name));
    if (existing) return existing;
    const now = new Date().toISOString();
    const store: Store = { id: crypto.randomUUID(), name: name.trim(), group, receiptNames: [], createdAt: now, updatedAt: now };
    await db.stores.add(store);
    return store;
  });
}

/** Returns the existing unbranded product with that name (case-insensitive) or creates a lightweight one. */
export async function createProduct(name: string, categoryId: string, compareBy: CompareBy): Promise<Product> {
  return db.transaction('rw', db.products, async () => {
    const existing = (await db.products.toArray()).find((p) => !p.brand && same(p.name, name));
    if (existing) return existing;
    const now = new Date().toISOString();
    const product: Product = {
      id: crypto.randomUUID(), name: name.trim(), brand: null, categoryId, compareBy, packSize: null,
      prefs: { preferStoreIds: [], preferGroups: [], excludeStoreIds: [], excludeGroups: [] },
      archived: false, createdAt: now, updatedAt: now,
    };
    await db.products.add(product);
    return product;
  });
}
