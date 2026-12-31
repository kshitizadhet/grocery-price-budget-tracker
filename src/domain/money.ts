// Money is integer øre everywhere (12950 = 129,50 kr). Never floats.
export type Ore = number;

/**
 * Parses user-typed kroner: "129,50", "129.50", "1 234,50", "1.234,50", "-12", "129,50 kr".
 * Returns null when the input is invalid or ambiguous ("1.234": thousands or decimals?), never a guess.
 */
export function parseMoney(input: string): Ore | null {
  const s = input.replace(/kr|nok/gi, '').replace(/[\s\u00a0\u202f]/g, '');
  const m = /^(-?)(\d{1,3}(?:([.,])\d{3})*|\d+)(?:([.,])(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const [, sign, int, group, dec, frac = ''] = m;
  if (group && group === dec) return null;
  if (group && !dec && int.split(group).length === 2) return null;
  const ore = Number(group ? int.replaceAll(group, '') : int) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(ore)) return null;
  return sign ? -ore : ore;
}

const nok = new Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK' });
export const formatNOK = (ore: Ore): string => nok.format(ore / 100);
