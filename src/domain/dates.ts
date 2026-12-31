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
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year }).format(d);
}

/** "December 2026" from "2026-12" or "2026-12-30". */
export const formatMonth = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(local(iso.slice(0, 7)));
