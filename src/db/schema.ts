import Dexie, { type EntityTable } from 'dexie';
import type { Ore } from '../domain/money';
import type { LineKind } from '../domain/receipt';
import type { CompareBy, Measure } from '../domain/units';

// Field meanings: docs/DATA_MODEL.md §2. null always means "unknown", never a guessed value.
type Stamped = { createdAt: string; updatedAt: string };

export type StoreGroup = 'supermarket' | 'asian' | 'other';
export type Store = Stamped & { id: string; name: string; group: StoreGroup; receiptNames: string[] };

export type Category = Stamped & { id: string; name: string; sortOrder: number; icon: string };

export type ProductPrefs = { preferStoreIds: string[]; preferGroups: StoreGroup[]; excludeStoreIds: string[]; excludeGroups: StoreGroup[] };
export type Product = Stamped & {
  id: string;
  name: string;
  brand: string | null;
  categoryId: string;
  compareBy: CompareBy;
  packSize: Measure | null;
  prefs: ProductPrefs; // empty until store preferences ship (PRS §15.1)
  archived: boolean;
};

export type Alias = Stamped & { id: string; productId: string; text: string; storeId: string | null };

export type Receipt = Stamped & {
  id: string;
  storeId: string;
  date: string; // YYYY-MM-DD as printed
  totalPaid: Ore;
  receiptDiscount: Ore;
  adjustment: Ore;
  pantPaid: Ore;
  pantReturned: Ore;
  nonGrocery: Ore;
  grocerySpend: Ore;
  source: 'ai' | 'manual';
  imageId: string | null;
  fileHash: string | null;
  extraction: unknown | null; // raw validated AI output, never edited
  duplicateAck: string[];
  notes: string;
};

export type LineItem = Stamped & {
  id: string;
  receiptId: string;
  position: number;
  kind: LineKind;
  rawText: string; // permanent original receipt text
  productId: string | null; // null = unmatched; such lines have no price history
  quantity: number | null;
  measure: Measure | null;
  receiptUnitPrice: Ore | null;
  originalAmount: Ore;
  lineDiscount: Ore;
  paid: Ore;
  allocatedDiscount: Ore;
  unitPrice: Ore | null; // øre per kg / l / item
  storeId: string;
  date: string;
};

export type Image = { id: string; blob: Blob; mime: string; bytes: number };

export type ShoppingItem = Stamped & {
  id: string;
  productId: string;
  categoryId: string;
  note: string;
  done: boolean;
  doneAt: string | null;
  position: number;
};

export type Setting = { key: string; value: unknown };

export const SEED_CATEGORIES: [id: string, name: string, icon: string][] = [
  ['fruit-veg', 'Fruits and vegetables', '🥦'],
  ['meat', 'Meat and poultry', '🍗'],
  ['fish', 'Fish and seafood', '🐟'],
  ['dairy', 'Dairy and eggs', '🥛'],
  ['bakery', 'Bakery', '🍞'],
  ['grains', 'Grains and rice', '🍚'],
  ['frozen', 'Frozen foods', '🧊'],
  ['drinks', 'Drinks', '🧃'],
  ['snacks', 'Snacks', '🍫'],
  ['household', 'Household products', '🧻'],
  ['other', 'Other', '🛍️'],
];

export const db = new Dexie('grocery-tracker') as Dexie & {
  stores: EntityTable<Store, 'id'>;
  categories: EntityTable<Category, 'id'>;
  products: EntityTable<Product, 'id'>;
  aliases: EntityTable<Alias, 'id'>;
  receipts: EntityTable<Receipt, 'id'>;
  lineItems: EntityTable<LineItem, 'id'>;
  images: EntityTable<Image, 'id'>;
  shoppingItems: EntityTable<ShoppingItem, 'id'>;
  settings: EntityTable<Setting, 'key'>;
};

// Null values are left out of IndexedDB indexes, so unmatched lines never appear in [productId+date] queries.
db.version(1).stores({
  stores: 'id, name',
  categories: 'id, sortOrder',
  products: 'id, name, categoryId',
  aliases: 'id, text, productId', // [text+storeId] uniqueness enforced in code: storeId may be null
  receipts: 'id, date, [storeId+date], fileHash',
  lineItems: 'id, receiptId, [productId+date]',
  images: 'id',
  shoppingItems: 'id, categoryId',
  settings: 'key',
});

db.on('populate', (tx) => {
  const now = new Date().toISOString();
  tx.table('categories').bulkAdd(
    SEED_CATEGORIES.map(([id, name, icon], sortOrder) => ({ id, name, icon, sortOrder, createdAt: now, updatedAt: now })),
  );
});
