import { formatNOK, type Ore } from './money';

// Quantities are stored in base units (DATA_MODEL §0).
export type BaseUnit = 'g' | 'ml' | 'item';
export type Measure = { amount: number; unit: BaseUnit };
export type InputUnit = 'kg' | 'g' | 'l' | 'dl' | 'cl' | 'ml' | 'item' | 'stk';
export type CompareBy = 'weight' | 'volume' | 'item';

const TO_BASE: Record<InputUnit, [number, BaseUnit]> = {
  kg: [1000, 'g'], g: [1, 'g'],
  l: [1000, 'ml'], dl: [100, 'ml'], cl: [10, 'ml'], ml: [1, 'ml'],
  item: [1, 'item'], stk: [1, 'item'],
};
const BASE_FOR: Record<CompareBy, BaseUnit> = { weight: 'g', volume: 'ml', item: 'item' };

export function toMeasure(amount: number, unit: InputUnit): Measure | null {
  if (!Number.isFinite(amount) || amount <= 0 || !(unit in TO_BASE)) return null;
  const [factor, base] = TO_BASE[unit];
  return { amount: Math.round(amount * factor * 1000) / 1000, unit: base }; // drop float noise (0.29 kg)
}

export function isMeasure(m: unknown): m is Measure {
  const x = m as Measure;
  return !!x && Number.isFinite(x.amount) && x.amount > 0 && ['g', 'ml', 'item'].includes(x.unit);
}

type PricedLine = { paid: Ore; quantity: number | null; measure: Measure | null };
type ProductUnits = { compareBy: CompareBy; packSize: Measure | null };

/**
 * Øre per kg, per litre or per item (DATA_MODEL §4). Measure source: line measure → quantity × pack size →
 * plain count. null when the units don't fit the product's compareBy, or paid ≤ 0 (refunds, free items):
 * never a guessed price.
 */
export function unitPrice(line: PricedLine, product: ProductUnits): Ore | null {
  if (line.paid <= 0) return null;
  const m: Measure | null =
    line.measure ??
    (line.quantity != null && product.packSize
      ? { amount: line.quantity * product.packSize.amount, unit: product.packSize.unit }
      : line.quantity != null ? { amount: line.quantity, unit: 'item' } : null);
  if (!m || m.amount <= 0 || m.unit !== BASE_FOR[product.compareBy]) return null;
  return Math.round(m.unit === 'item' ? line.paid / m.amount : (line.paid * 1000) / m.amount);
}

/** "0,512" or "1.5" → number > 0, else null. */
export function parseAmount(s: string): number | null {
  const t = s.trim().replace(',', '.');
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  return n > 0 && Number.isFinite(n) ? n : null;
}

const num = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 3 });
export function formatMeasure(m: Measure): string {
  if (m.unit === 'item') return `${num.format(m.amount)} stk`;
  const big = m.amount >= 1000;
  const unit = m.unit === 'g' ? (big ? 'kg' : 'g') : big ? 'l' : 'ml';
  return `${num.format(big ? m.amount / 1000 : m.amount)} ${unit}`;
}

export const PER: Record<CompareBy, string> = { weight: 'kg', volume: 'l', item: 'stk' };
export const formatUnitPrice = (ore: Ore, by: CompareBy) => `${formatNOK(ore)}/${PER[by]}`;
