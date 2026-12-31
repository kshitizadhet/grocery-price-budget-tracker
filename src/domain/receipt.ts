import { formatNOK, type Ore } from './money';
import { isMeasure, type Measure } from './units';

export type LineKind = 'product' | 'pant' | 'pant_return' | 'non_grocery' | 'other';
export const LINE_KINDS: readonly LineKind[] = ['product', 'pant', 'pant_return', 'non_grocery', 'other'];

export type MoneyLine = {
  kind: LineKind;
  originalAmount: Ore;
  lineDiscount: Ore;
  paid: Ore;
  quantity?: number | null;
  measure?: Measure | null;
};
export type ReceiptMoney = {
  date: string;
  totalPaid: Ore; // till total as printed; already includes receipt-level discounts and redeemed bonus
  receiptDiscount: Ore;
  adjustment: Ore;
  lines: readonly MoneyLine[];
};

/** totalPaid − (Σ paid − receiptDiscount + adjustment). 0 means the receipt reconciles (DATA_MODEL §3). */
export function reconcileDiff(r: ReceiptMoney): Ore {
  const sum = r.lines.reduce((s, l) => s + l.paid, 0);
  return r.totalPaid - (sum - r.receiptDiscount + r.adjustment);
}

/**
 * Splits `amount` proportionally to `weights` with the largest-remainder method, so shares sum exactly.
 * All-zero weights get nothing.
 */
export function allocate(weights: readonly number[], amount: Ore): Ore[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return weights.map(() => 0);
  const parts = weights.map((w, i) => ({ i, q: Math.floor((amount * w) / total), r: (amount * w) % total }));
  let left = amount - parts.reduce((s, p) => s + p.q, 0);
  for (const p of [...parts].sort((a, b) => b.r - a.r || a.i - b.i)) {
    if (left <= 0) break;
    p.q++;
    left--;
  }
  return parts.map((p) => p.q);
}

/** Each line's share of the receipt-level discount: product lines with positive paid, in proportion to paid. */
export const receiptDiscountShares = (lines: readonly MoneyLine[], receiptDiscount: Ore): Ore[] =>
  allocate(lines.map((l) => (l.kind === 'product' && l.paid > 0 ? l.paid : 0)), receiptDiscount);

/** grocerySpend = totalPaid − pantPaid + pantReturned − nonGrocery (PRS §15.3). Bonus is never subtracted again. */
export function spendSplit(r: Pick<ReceiptMoney, 'totalPaid' | 'lines'>) {
  const sum = (kind: LineKind) => r.lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.paid, 0);
  const pantPaid = sum('pant');
  const pantReturned = 0 - sum('pant_return'); // not -sum(): avoids -0
  const nonGrocery = sum('non_grocery');
  return { pantPaid, pantReturned, nonGrocery, grocerySpend: r.totalPaid - pantPaid + pantReturned - nonGrocery };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDate(s: string): boolean {
  const t = Date.parse(s + 'T00:00:00Z');
  return ISO_DATE.test(s) && !Number.isNaN(t) && new Date(t).toISOString().startsWith(s); // rejects 2026-02-30
}

/** Everything that blocks saving. Never fixes values: each problem is reported for the user to correct. */
export function receiptProblems(r: ReceiptMoney): string[] {
  const out: string[] = [];
  const int = (v: unknown) => Number.isSafeInteger(v);
  if (!isIsoDate(r.date)) out.push(`Invalid date "${r.date}"`);
  if (!int(r.totalPaid)) out.push('Total must be a whole number of øre');
  if (!int(r.receiptDiscount) || r.receiptDiscount < 0) out.push('Receipt discount must be ≥ 0');
  if (!int(r.adjustment)) out.push('Adjustment must be a whole number of øre');
  if (!r.lines.length) out.push('Add at least one line');
  r.lines.forEach((l, i) => {
    const n = `Line ${i + 1}`;
    if (!LINE_KINDS.includes(l.kind)) out.push(`${n}: unknown kind "${l.kind}"`);
    if (![l.originalAmount, l.lineDiscount, l.paid].every(int)) out.push(`${n}: amounts must be whole øre`);
    else if (l.lineDiscount < 0) out.push(`${n}: discount must be ≥ 0`);
    else if (l.paid !== l.originalAmount - l.lineDiscount)
      out.push(`${n}: paid ${formatNOK(l.paid)} ≠ price ${formatNOK(l.originalAmount)} − discount ${formatNOK(l.lineDiscount)}`);
    if (l.quantity != null && !(Number.isFinite(l.quantity) && l.quantity > 0)) out.push(`${n}: quantity must be > 0`);
    if (l.measure != null && !isMeasure(l.measure)) out.push(`${n}: invalid amount/unit`);
  });
  if (!out.length) {
    const diff = reconcileDiff(r);
    if (diff !== 0) out.push(`Lines don't add up to the total: off by ${formatNOK(diff)}`);
  }
  return out;
}
