// Backup file format and full restore: docs/DATA_MODEL.md §8.
// shortcut: base64 images inside JSON rather than a zip; move to a zip (e.g. fflate) if backups pass ~100 MB.
import { isIsoDate, LINE_KINDS, reconcileDiff, type ReceiptMoney } from '../domain/receipt';
import { isMeasure } from '../domain/units';
import { PROVIDERS } from '../ai/provider';
import { db, type Setting } from '../db/schema';

export const FORMAT = 'grocery-tracker-backup';
export const SCHEMA_VERSION = 1;
const TABLES = ['stores', 'categories', 'products', 'aliases', 'receipts', 'lineItems', 'shoppingItems', 'settings'] as const;
type Table = (typeof TABLES)[number];
type Row = Record<string, any>; // checked field by field in parseBackup
type Data = { [T in Table]: Row[] };
type FileImage = { id: string; mime: string; base64: string };

export type Backup = {
  format: typeof FORMAT;
  schemaVersion: number;
  exportedAt: string;
  counts: Record<string, number>;
  data: Data;
  images: FileImage[];
};
export type Restorable = {
  exportedAt: string;
  data: Data;
  images: { id: string; blob: Blob; mime: string; bytes: number }[];
  summary: { receipts: number; products: number; stores: number; images: number; from: string | null; to: string | null };
  warnings: string[];
};

export class BackupInvalidError extends Error {}

// The AI setup travels without its keys: provider and model are backed up, API keys never leave the device (PRS §15.5).
// Used on export and again on import, so a key inside a file is never restored either. Malformed entries are dropped.
function withoutKeys(settings: Row[]): Row[] {
  return settings.flatMap((s) => {
    if (s.key !== 'ai') return [s];
    const list: unknown = s.value?.providers;
    const providers = (Array.isArray(list) ? list : [])
      .filter((p) => p && typeof p.model === 'string' && Object.hasOwn(PROVIDERS, p.provider))
      .map((p) => ({ provider: p.provider, model: p.model, apiKey: '' }));
    return providers.length ? [{ key: 'ai', value: { providers } }] : [];
  });
}

export async function createBackup(includeImages: boolean): Promise<Backup> {
  const [data, images] = await db.transaction('r', [...TABLES.map((t) => db[t]), db.images], async () => {
    const data = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db[t].toArray()]))) as Data;
    return [data, includeImages ? await db.images.toArray() : []] as const;
  });
  data.settings = withoutKeys(data.settings);
  // Without images, receipts must not point at images the file doesn't contain.
  if (!includeImages) data.receipts = data.receipts.map((r) => ({ ...r, imageId: null }));
  const fileImages = await Promise.all(
    images.map(async (i) => ({ id: i.id, mime: i.mime, base64: toBase64(new Uint8Array(await i.blob.arrayBuffer())) })),
  );
  const counts = { ...Object.fromEntries(TABLES.map((t) => [t, data[t].length])), images: fileImages.length };
  return { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), counts, data, images: fileImages };
}

export const backupFileName = (day: string) => `grocery-backup-${day}.json`;

/** Parses and validates everything before anything is written. Throws BackupInvalidError with a readable reason. */
export function parseBackup(text: string): Restorable {
  let file: Backup;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupInvalidError("This file can't be read. It may be incomplete or not a backup.");
  }
  if (!file || file.format !== FORMAT) throw new BackupInvalidError("This file isn't a Grocery Tracker backup.");
  if (!Number.isInteger(file.schemaVersion) || file.schemaVersion < 1) throw new BackupInvalidError('The backup has an unknown format version.');
  if (file.schemaVersion > SCHEMA_VERSION)
    throw new BackupInvalidError('This backup was made by a newer version of the app. Update the app (close and reopen it), then try again.');
  // Older versions would be migrated in memory here; version 1 is the first.
  if (!file.data || typeof file.data !== 'object' || !Array.isArray(file.images) || typeof file.exportedAt !== 'string')
    throw new BackupInvalidError('The backup is incomplete.');

  const problems: string[] = [];
  const ids = {} as Record<Table | 'images', Set<unknown>>;
  for (const t of [...TABLES, 'images'] as const) {
    const rows: unknown = t === 'images' ? file.images : file.data[t];
    ids[t] = new Set();
    if (!Array.isArray(rows)) {
      problems.push(`${t} is missing`);
      continue;
    }
    const key = t === 'settings' ? 'key' : 'id';
    rows.forEach((row: Row, i) => {
      const bad = row && typeof row === 'object' ? Object.keys(SHAPES[t]).filter((f) => !SHAPES[t][f](row[f])) : ['record'];
      if (bad.length) problems.push(`${t} #${i + 1} has an invalid ${bad.join(', ')}`);
      else if (ids[t].has(row[key])) problems.push(`${t} #${i + 1} is a duplicate`);
      else ids[t].add(row[key]);
    });
  }
  if (problems.length) throw invalid(problems);

  const d = file.data;
  const ref = (t: Table | 'images', from: string, id: unknown, nullable = false) => {
    if (!(nullable && id === null) && !ids[t].has(id)) problems.push(`${from} points to something missing from ${t}`);
  };
  for (const r of d.receipts) ref('stores', 'a receipt', r.storeId), ref('images', 'a receipt', r.imageId, true);
  for (const l of d.lineItems)
    ref('receipts', 'a receipt line', l.receiptId), ref('products', 'a receipt line', l.productId, true), ref('stores', 'a receipt line', l.storeId);
  for (const p of d.products) ref('categories', 'a product', p.categoryId);
  for (const a of d.aliases) ref('products', 'a product alias', a.productId), ref('stores', 'a product alias', a.storeId, true);
  for (const s of d.shoppingItems) ref('products', 'a shopping list item', s.productId), ref('categories', 'a shopping list item', s.categoryId);
  if (problems.length) throw invalid(problems);

  // Mismatches don't block: the user may have saved them with an explicit adjustment (DATA_MODEL §8).
  const warnings = d.receipts
    .filter((r) => reconcileDiff({ ...r, lines: d.lineItems.filter((l) => l.receiptId === r.id) } as unknown as ReceiptMoney) !== 0)
    .map((r) => `The receipt from ${r.date} doesn't add up to its total.`);

  const dates = d.receipts.map((r) => r.date as string).sort();
  return {
    exportedAt: file.exportedAt,
    data: { ...d, settings: withoutKeys(d.settings) },
    images: file.images.map((i) => {
      const bytes = fromBase64(i.base64);
      return { id: i.id, mime: i.mime, blob: new Blob([bytes], { type: i.mime }), bytes: bytes.length };
    }),
    summary: { receipts: d.receipts.length, products: d.products.length, stores: d.stores.length, images: file.images.length, from: dates[0] ?? null, to: dates.at(-1) ?? null },
    warnings,
  };
}

/** Replaces all data with the backup in one transaction: any error rolls back and leaves the current data untouched. */
export async function restoreBackup(b: Restorable): Promise<void> {
  await db.transaction('rw', [...TABLES.map((t) => db[t]), db.images], async () => {
    // A device that already has AI set up keeps it, keys included; otherwise the file's providers arrive without keys.
    const device = await db.settings.get('ai');
    const kept: Setting[] = (device?.value as { providers?: unknown[] } | undefined)?.providers?.length ? [device!] : [];
    for (const t of TABLES) await db[t].clear();
    await db.images.clear();
    for (const t of TABLES) await db.table(t).bulkAdd(b.data[t]);
    await db.images.bulkAdd(b.images);
    // The restored data is exactly what the file holds, so it counts as backed up as of the file's date.
    await db.settings.bulkPut([...kept, { key: 'lastBackupAt', value: b.exportedAt }]);
  });
}

/** Nudge after a week or 10 new receipts without a backup (ARCHITECTURE §5). Nothing new to back up: no nudge. */
export function backupDue(lastBackupAt: string | null, receiptCreatedAts: string[], now: Date): boolean {
  const since = receiptCreatedAts.filter((c) => !lastBackupAt || c > lastBackupAt).length;
  if (!since) return false;
  return !lastBackupAt || since >= 10 || now.getTime() - Date.parse(lastBackupAt) > 7 * 86_400_000;
}

function invalid(problems: string[]) {
  const more = problems.length > 3 ? `, and ${problems.length - 3} more problems` : '';
  return new BackupInvalidError(`The backup is damaged, so nothing was restored: ${problems.slice(0, 3).join('; ')}${more}.`);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Field checks per table (DATA_MODEL §2). Extra fields are kept as they are.
type Check = (v: unknown) => boolean;
const str: Check = (v) => typeof v === 'string';
const nstr: Check = (v) => v === null || str(v);
const ore: Check = (v) => Number.isSafeInteger(v);
const nore: Check = (v) => v === null || ore(v);
const pos: Check = (v) => ore(v) && (v as number) >= 0;
const num: Check = (v) => Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const date: Check = (v) => str(v) && isIsoDate(v as string);
const strs: Check = (v) => Array.isArray(v) && v.every(str);
const oneOf = (...xs: readonly unknown[]): Check => (v) => xs.includes(v);
const nmeasure: Check = (v) => v === null || isMeasure(v);
const any: Check = () => true;
const base64: Check = (v) => str(v) && /^[A-Za-z0-9+/]*={0,2}$/.test(v as string);
const stamped = { id: str, createdAt: str, updatedAt: str };

const SHAPES: Record<Table | 'images', Record<string, Check>> = {
  stores: { ...stamped, name: str, group: oneOf('supermarket', 'asian', 'other'), receiptNames: strs },
  categories: { ...stamped, name: str, sortOrder: num, icon: str },
  products: {
    ...stamped, name: str, brand: nstr, categoryId: str, compareBy: oneOf('weight', 'volume', 'item'), packSize: nmeasure, archived: bool,
    prefs: (v) => !!v && ['preferStoreIds', 'preferGroups', 'excludeStoreIds', 'excludeGroups'].every((k) => strs((v as Row)[k])),
  },
  aliases: { ...stamped, productId: str, text: str, storeId: nstr },
  receipts: {
    ...stamped, storeId: str, date, totalPaid: ore, receiptDiscount: pos, adjustment: ore, pantPaid: ore, pantReturned: ore, nonGrocery: ore,
    grocerySpend: ore, source: oneOf('ai', 'manual'), imageId: nstr, fileHash: nstr, extraction: any, duplicateAck: strs, notes: str,
  },
  lineItems: {
    ...stamped, receiptId: str, position: pos, kind: oneOf(...LINE_KINDS), rawText: str, productId: nstr,
    quantity: (v) => v === null || (num(v) && (v as number) > 0), measure: nmeasure, receiptUnitPrice: nore,
    originalAmount: ore, lineDiscount: pos, paid: ore, allocatedDiscount: ore, unitPrice: nore, storeId: str, date,
  },
  shoppingItems: { ...stamped, productId: str, categoryId: str, note: str, done: bool, doneAt: nstr, position: num },
  settings: { key: str, value: any },
  images: { id: str, mime: str, base64 },
};
