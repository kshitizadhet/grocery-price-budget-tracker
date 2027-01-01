import { daysBetween } from './dates';
import type { Ore } from './money';

// Shopping-list price suggestion, DATA_MODEL §5.
// shortcut: no store preferences yet (steps 1, 2 and 4 and fromPreferred); add them with the preferences UI (Phase 8).
export const WINDOW_DAYS = 60;

export type Observation = { kind: string; unitPrice: Ore | null; lineDiscount: Ore; storeId: string; date: string };
export type Suggestion = { unitPrice: Ore; storeId: string; date: string; isDiscounted: boolean; stale: boolean };

/**
 * The cheapest unit price actually paid in the last 60 days, offers included; ties go to the more recent date.
 * With nothing in the window, the most recent older price, marked stale. null when there's no price at all.
 */
export function suggestPrice(lines: Observation[], todayIso: string): Suggestion | null {
  const priced = lines.filter((l): l is Observation & { unitPrice: Ore } => l.kind === 'product' && l.unitPrice != null);
  const recent = priced.filter((l) => daysBetween(l.date, todayIso) <= WINDOW_DAYS);
  const pick = recent.length
    ? recent.reduce((a, b) => (b.unitPrice < a.unitPrice || (b.unitPrice === a.unitPrice && b.date > a.date) ? b : a))
    : priced.reduce<(typeof priced)[number] | null>((a, b) => (!a || b.date > a.date ? b : a), null);
  if (!pick) return null;
  return { unitPrice: pick.unitPrice, storeId: pick.storeId, date: pick.date, isDiscounted: pick.lineDiscount > 0, stale: !recent.length };
}
