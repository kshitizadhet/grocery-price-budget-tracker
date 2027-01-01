import { receiptDiscountShares, receiptProblems, spendSplit } from '../domain/receipt';
import type { CompareBy } from '../domain/units';
import { createProduct } from './catalog';
import { unitPrice } from '../domain/units';
import { db, type Image, type LineItem, type Product, type Receipt } from './schema';

type Derived = 'pantPaid' | 'pantReturned' | 'nonGrocery' | 'grocerySpend' | 'createdAt' | 'updatedAt';
export type LineDraft = Omit<LineItem, 'id' | 'receiptId' | 'position' | 'allocatedDiscount' | 'unitPrice' | 'storeId' | 'date' | 'createdAt' | 'updatedAt'> & { id?: string };
export type ReceiptDraft = Omit<Receipt, 'id' | Derived> & { id?: string; lines: LineDraft[] };

export class ReceiptInvalidError extends Error {
  constructor(public problems: string[]) {
    super(problems.join('\n'));
  }
}

// shortcut: plain lowercase/whitespace normalisation; matching.ts (Phase 4) re-normalises on compare.
export const aliasText = (raw: string) => raw.trim().toLowerCase().replace(/\s+/g, ' ');

export type NewProduct = { name: string; categoryId: string; compareBy: CompareBy };

/**
 * Creates or replaces a receipt with its lines, derived money fields, confirmed aliases and (for a new scan) its
 * receipt image and the products to create for unmatched lines (by line id), in one transaction.
 * Throws ReceiptInvalidError (writing nothing) if the receipt doesn't validate or reconcile.
 */
export async function saveReceipt(draft: ReceiptDraft, image?: Image, newProducts: Record<string, NewProduct> = {}): Promise<string> {
  const problems = receiptProblems(draft);
  if (image && draft.imageId !== image.id) problems.push('Image does not belong to this receipt');
  if (problems.length) throw new ReceiptInvalidError(problems);

  return db.transaction('rw', [db.receipts, db.lineItems, db.products, db.stores, db.aliases, db.images], async () => {
    if (!(await db.stores.get(draft.storeId))) throw new ReceiptInvalidError([`Unknown store ${draft.storeId}`]);
    // createProduct reuses a same-name product, so two lines of one new product share it.
    const lines: LineDraft[] = [];
    for (const l of draft.lines) {
      const np = l.id && !l.productId && l.kind === 'product' ? newProducts[l.id] : undefined;
      lines.push(np ? { ...l, productId: (await createProduct(np.name, np.categoryId, np.compareBy)).id } : l);
    }
    const productIds = [...new Set(lines.flatMap((l) => (l.productId ? [l.productId] : [])))];
    const products = new Map<string, Product>();
    (await db.products.bulkGet(productIds)).forEach((p, i) => {
      if (!p) throw new ReceiptInvalidError([`Unknown product ${productIds[i]}`]);
      products.set(p.id, p);
    });

    const now = new Date().toISOString();
    const id = draft.id ?? crypto.randomUUID();
    const existing = await db.receipts.get(id);
    const oldLines = new Map((await db.lineItems.where('receiptId').equals(id).toArray()).map((l) => [l.id, l]));
    const { lines: _, ...fields } = draft;
    const shares = receiptDiscountShares(lines, draft.receiptDiscount);

    if (image) await db.images.put(image);
    await db.receipts.put({ ...fields, id, ...spendSplit(draft), createdAt: existing?.createdAt ?? now, updatedAt: now });
    await db.lineItems.where('receiptId').equals(id).delete();
    await db.lineItems.bulkAdd(
      lines.map((l, position) => {
        const product = l.productId ? products.get(l.productId) : undefined;
        const lineId = l.id ?? crypto.randomUUID();
        return {
          ...l,
          id: lineId,
          receiptId: id,
          position,
          allocatedDiscount: shares[position],
          // Derived from the product's compareBy/packSize; must be recomputed if those change.
          unitPrice: product && l.kind === 'product' ? unitPrice(l, product) : null,
          storeId: draft.storeId,
          date: draft.date,
          createdAt: oldLines.get(lineId)?.createdAt ?? now,
          updatedAt: now,
        };
      }),
    );

    // Saving a mapped line confirms its mapping: remember the receipt text for next time (DATA_MODEL §7).
    for (const l of lines) {
      if (l.kind !== 'product' || !l.productId || !l.rawText.trim()) continue;
      const text = aliasText(l.rawText);
      const same = (await db.aliases.where('text').equals(text).toArray()).find((a) => a.storeId === draft.storeId);
      if (!same) await db.aliases.add({ id: crypto.randomUUID(), productId: l.productId, text, storeId: draft.storeId, createdAt: now, updatedAt: now });
      else if (same.productId !== l.productId) await db.aliases.update(same.id, { productId: l.productId, updatedAt: now });
    }
    return id;
  });
}

/** Same store + same date + same till total, excluding receipts already confirmed as different (DATA_MODEL §6). */
export function findLikelyDuplicates(d: Pick<ReceiptDraft, 'id' | 'storeId' | 'date' | 'totalPaid' | 'duplicateAck'>): Promise<Receipt[]> {
  return db.receipts
    .where('[storeId+date]')
    .equals([d.storeId, d.date])
    .filter((r) => r.id !== d.id && r.totalPaid === d.totalPaid && !d.duplicateAck.includes(r.id))
    .toArray();
}

export type DeletedReceipt = { receipt: Receipt; lines: LineItem[]; image: Image | undefined };

/** Deletes a receipt, its lines (and with them its price observations) and its image. Aliases are kept. Returns what was deleted, for undo. */
export async function deleteReceipt(id: string): Promise<DeletedReceipt | null> {
  return db.transaction('rw', [db.receipts, db.lineItems, db.images], async () => {
    const receipt = await db.receipts.get(id);
    if (!receipt) return null;
    const lines = await db.lineItems.where('receiptId').equals(id).toArray();
    const image = receipt.imageId ? await db.images.get(receipt.imageId) : undefined;
    await db.lineItems.where('receiptId').equals(id).delete();
    if (receipt.imageId) await db.images.delete(receipt.imageId);
    await db.receipts.delete(id);
    return { receipt, lines, image };
  });
}

/** Undo for deleteReceipt: puts the exact records back. */
export async function restoreReceipt({ receipt, lines, image }: DeletedReceipt): Promise<void> {
  await db.transaction('rw', [db.receipts, db.lineItems, db.images], async () => {
    await db.receipts.put(receipt);
    await db.lineItems.bulkPut(lines);
    if (image) await db.images.put(image);
  });
}
