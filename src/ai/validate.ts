// AI output is untrusted input (ARCHITECTURE §6): parse, check, convert kroner → øre, match locally. Every problem
// becomes a review warning; nothing is adjusted to force the receipt to add up. Pure: no DB, no DOM.
import type { LineDraft, NewProduct } from '../db/receipts';
import type { Alias, Category, Product, Store } from '../db/schema';
import { guessCategory, matchLine, normalise, rankProducts } from '../domain/matching';
import { parseMoney, type Ore } from '../domain/money';
import { isIsoDate, LINE_KINDS, type LineKind } from '../domain/receipt';
import { toMeasure, type CompareBy, type Measure } from '../domain/units';
import { AiError } from './provider';
import { UNITS } from './prompt';

export type Catalog = { stores: Store[]; products: Product[]; aliases: Alias[]; categories: Category[] };
/** What the line sheet pre-fills for an unmatched product line: the AI's name and category, and a fuzzy candidate to confirm. */
export type LineHint = { name: string; categoryId: string; productId: string | null };
export type AiDraft = {
  storeId: string; // '' when no known store matched
  storeText: string | null; // the store name as read, for the user and to learn a receipt-name variant
  date: string;
  totalPaid: Ore | null;
  receiptDiscount: Ore;
  lines: (LineDraft & { id: string })[];
  hints: Record<string, LineHint>;
  newProducts: Record<string, NewProduct>; // by line id: created on save where nothing similar exists (PRS §15)
  warnings: string[];
  output: unknown; // the parsed answer, kept unchanged
};

/** The JSON object in a model's answer, tolerating ```json fences and text around it. */
export function parseAnswer(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  try {
    if (start < 0 || end < start) throw new Error();
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AiError('bad_output', "The AI's answer wasn't readable. Try again or use another provider.");
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ore = (kr: number) => Math.round(kr * 100);
// Models sometimes send money as text ("459,90", "kr 459,90"): parsed strictly, ambiguous text stays null.
const money = (v: unknown): Ore | null => (isNum(v) ? ore(v) : typeof v === 'string' ? parseMoney(v) : null);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function toDraft(answer: string, catalog: Catalog, todayIso: string): AiDraft {
  const raw = parseAnswer(answer) as Record<string, unknown>;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.lines)) {
    throw new AiError('bad_output', "The AI's answer had no receipt lines. Try again or use another provider.");
  }
  const warnings: string[] = [];

  const storeText = text(raw.storeName) || null;
  const store = storeText ? findStore(storeText, catalog.stores) : undefined;

  let date = text(raw.date);
  if (!isIsoDate(date) || date > todayIso || date < '2000-01-01') {
    warnings.push(date ? `The date "${date}" looks wrong. Check it.` : "The date wasn't read. Check it.");
    date = todayIso;
  }
  if (raw.currency != null && text(raw.currency).toUpperCase() !== 'NOK') warnings.push(`The receipt currency looks like ${text(raw.currency)}, not NOK.`);

  const totalPaid = money(raw.total);
  if (totalPaid == null) warnings.push("The till total wasn't read. Enter it from the receipt.");
  let receiptDiscount = money(raw.receiptDiscount) ?? 0;
  if (receiptDiscount < 0) {
    warnings.push('The receipt discount came back negative and was read as a positive discount. Check it.');
    receiptDiscount = -receiptDiscount;
  }

  const lines: AiDraft['lines'] = [];
  const hints: Record<string, LineHint> = {};
  const newProducts: Record<string, NewProduct> = {};
  raw.lines.forEach((l: Record<string, unknown>, i: number) => {
    const n = `Line ${i + 1}`;
    if (!l || typeof l !== 'object') return warnings.push(`${n} couldn't be read.`);
    const rawText = text(l.rawText);
    let kind = l.kind as LineKind;
    if (!LINE_KINDS.includes(kind)) {
      warnings.push(`${n} (${rawText || 'no text'}): unknown type, set to Other.`);
      kind = 'other';
    }

    let paid = money(l.paid);
    let original = money(l.originalAmount);
    let discount = money(l.discount);
    if (discount != null) discount = Math.abs(discount);
    if (paid == null && original == null) return warnings.push(`${n} (${rawText || 'no text'}) had no price and was left out. Add it if it's on the receipt.`);
    if (kind === 'pant_return') {
      // A returned deposit is always negative (as the line sheet stores it) and carries no discount.
      paid = -Math.abs(paid ?? original!);
      original = paid;
      discount = 0;
    } else {
      discount ??= original != null && paid != null ? original - paid : 0;
      original ??= paid! + discount;
      paid ??= original - discount;
      if (paid !== original - discount) {
        warnings.push(`${n} (${rawText}): price − discount ≠ paid. Check the amounts.`);
        original = paid + discount;
      }
      if (discount < 0) {
        warnings.push(`${n} (${rawText}): paid more than the regular price. Check the amounts.`);
        discount = 0;
        original = paid;
      }
    }

    const quantity = l.quantity == null ? null : isNum(l.quantity) && l.quantity > 0 ? l.quantity : (warnings.push(`${n}: quantity ignored, it wasn't a positive number.`), null);
    const unit = UNITS.includes(l.measureUnit as never) ? (l.measureUnit as (typeof UNITS)[number]) : null;
    let measure: Measure | null = null;
    if (l.measureAmount != null && unit) {
      measure = isNum(l.measureAmount) ? toMeasure(l.measureAmount * (quantity ?? 1), unit) : null; // stored as the line's total, like the line sheet
      if (!measure) warnings.push(`${n}: size or weight ignored, it wasn't a positive number.`);
    }

    const id = crypto.randomUUID();
    const match = kind === 'product' ? matchLine(rawText, store?.id ?? null, catalog.products, catalog.aliases) : null;
    lines.push({
      id, kind, rawText, quantity, measure,
      productId: match?.exact ? match.productId : null, // fuzzy matches are only suggestions (DATA_MODEL §7)
      receiptUnitPrice: money(l.unitPrice),
      originalAmount: original, lineDiscount: discount, paid,
    });
    if (kind === 'product' && !match?.exact) {
      const name = text(l.suggestedName) || sentenceCase(rawText);
      // A similar product by receipt text or by the AI's name stays a one-tap suggestion, so no near-duplicate is created.
      const similar = match?.productId ?? rankProducts(name, catalog.products, catalog.aliases, 1, 0.5)[0]?.id ?? null;
      const categoryId = categoryFor(text(l.suggestedCategory), name, catalog.categories);
      hints[id] = { name, categoryId, productId: similar };
      if (!similar && name) newProducts[id] = { name, categoryId, compareBy: compareFor(measure) };
    }
  });
  if (!lines.length) warnings.push('No lines were read. Add them from the receipt.');
  for (const w of Array.isArray(raw.warnings) ? raw.warnings : []) if (text(w)) warnings.push(`AI: ${text(w)}`);

  return { storeId: store?.id ?? '', storeText, date, totalPaid, receiptDiscount, lines, hints, newProducts, warnings, output: raw };
}

/** A known store whose receipt-name variant is the text, or whose name is a whole-word part of it ("REMA 1000 GRØNLAND" → Rema 1000). */
export function findStore(read: string, stores: Store[]): Store | undefined {
  const r = normalise(read);
  if (!r) return undefined;
  return (
    stores.find((s) => s.receiptNames.some((n) => normalise(n) === r)) ??
    stores
      .filter((s) => normalise(s.name) && ` ${r} `.includes(` ${normalise(s.name)} `))
      .sort((a, b) => normalise(b.name).length - normalise(a.name).length)[0] // the most specific name wins
  );
}

const sentenceCase = (s: string) => s.charAt(0).toLocaleUpperCase('nb') + s.slice(1).toLocaleLowerCase('nb');
const compareFor = (m: Measure | null): CompareBy => (m?.unit === 'g' ? 'weight' : m?.unit === 'ml' ? 'volume' : 'item');

function categoryFor(suggested: string, name: string, categories: Category[]): string {
  const byName = categories.find((c) => c.name.toLocaleLowerCase('nb') === suggested.toLocaleLowerCase('nb'));
  if (byName) return byName.id;
  const guess = guessCategory(name);
  return categories.some((c) => c.id === guess) ? guess : 'other';
}
