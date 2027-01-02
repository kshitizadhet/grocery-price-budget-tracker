// Purchase dates are local YYYY-MM-DD strings (DATA_MODEL §0); never pass them through UTC.
const pad = (n: number) => String(n).padStart(2, '0');
const local = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d ?? 1);
};

export const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toIsoDate(new Date());

/** "Wed, 30 Dec", with the year added when it isn't the current one. */
export function formatDay(iso: string): string {
  const d = local(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  // Two parts: en-GB puts a comma after the weekday only when the year is shown.
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(d);
  return `${weekday}, ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year }).format(d)}`;
}

/** "December 2026" from "2026-12" or "2026-12-30". */
export const formatMonth = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(local(iso.slice(0, 7)));

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** Whole local days from `iso` to `todayIso` (both YYYY-MM-DD). */
export const daysBetween = (iso: string, todayIso: string) => Math.round((local(todayIso).getTime() - local(iso).getTime()) / 86_400_000);
/** "today", "yesterday", "5 days ago"; older than 4 weeks: "3 months ago" etc. */
export function ago(iso: string, todayIso = today()): string {
  const d = daysBetween(iso, todayIso);
  if (d < 28) return relative.format(-d, 'day');
  if (d < 365) return relative.format(-Math.round(d / 30.4), 'month');
  return relative.format(-Math.round(d / 365), 'year');
}
