import { db, type Image } from '../db/schema';
import { today } from '../domain/dates';
import { toBase64 } from './image';
import { receiptPrompt, RECEIPT_SCHEMA } from './prompt';
import { ask, type ProviderConfig } from './provider';
import { toDraft, type AiDraft } from './validate';

/** Sends the receipt file to one provider and returns a draft for review. Saves nothing. Throws AiError. */
export async function readReceipt(cfg: ProviderConfig, image: Image): Promise<AiDraft> {
  const [stores, products, aliases, categories] = await Promise.all([
    db.stores.toArray(), db.products.toArray(), db.aliases.toArray(), db.categories.orderBy('sortOrder').toArray(),
  ]);
  const answer = await ask(cfg, {
    prompt: receiptPrompt(stores.map((s) => s.name), categories.map((c) => c.name)),
    file: { base64: await toBase64(image.blob), mime: image.mime },
    schema: RECEIPT_SCHEMA,
  });
  return toDraft(answer, { stores, products, aliases, categories }, today());
}

/** A saved receipt made from exactly this file, if any (DATA_MODEL §6, exact duplicate). */
export const findSameFile = (fileHash: string) => db.receipts.where('fileHash').equals(fileHash).first();
