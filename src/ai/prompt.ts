// The extraction contract (DATA_MODEL §9): one prompt and one JSON schema for every provider.
import { LINE_KINDS } from '../domain/receipt';

export const UNITS = ['kg', 'g', 'l', 'dl', 'cl', 'ml', 'item'] as const;

const num = { type: ['number', 'null'] };
const str = { type: ['string', 'null'] };
// Strict-mode friendly (OpenAI / Claude structured output): every property required, no extras, null for unknown.
export const RECEIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['storeName', 'date', 'currency', 'total', 'receiptDiscount', 'lines', 'warnings'],
  properties: {
    storeName: str,
    date: str,
    currency: str,
    total: num,
    receiptDiscount: num,
    lines: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rawText', 'kind', 'suggestedName', 'suggestedCategory', 'quantity', 'measureAmount', 'measureUnit', 'unitPrice', 'originalAmount', 'discount', 'paid'],
        properties: {
          rawText: { type: 'string' },
          kind: { type: 'string', enum: [...LINE_KINDS] },
          suggestedName: str,
          suggestedCategory: str,
          quantity: num,
          measureAmount: num,
          measureUnit: { type: ['string', 'null'], enum: [...UNITS, null] },
          unitPrice: num,
          originalAmount: num,
          discount: num,
          paid: num,
        },
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
} as const;

export function receiptPrompt(knownStores: string[], categories: string[]): string {
  return `Read this grocery receipt (usually Norwegian) and return ONLY a JSON object matching this schema:
${JSON.stringify(RECEIPT_SCHEMA)}

Rules:
- Never guess. If a value is not printed or you can't read it, use null and add a short note to "warnings".
- Money is in kroner as JSON numbers with a dot: "29,90" on the receipt becomes 29.9. Receipts use a comma as the decimal separator.
- "total": the amount actually charged at the till, after all discounts and bonus. It is printed next to TOTALT, Totalt NOK, Å BETALE, SUM, "Sum 9 varer", BETALT or NOK=, and usually again on the payment line (BANK, Bankkort, Visa, Kort, Kontant, Vipps). Always fill it in when any of these is printed.
- "date": the purchase date as YYYY-MM-DD.
- "storeName": the store or chain exactly as printed at the top.${knownStores.length ? ` Known stores: ${knownStores.join(', ')}. Use one of these names if it is clearly the same chain.` : ''}
- One entry in "lines" per purchased item, in receipt order. "rawText" is only the item name exactly as printed, e.g. "MORELLER" or "BASMATI RIS 5KG": without the VAT rate (15%), the price, or the weight/quantity line printed under it (those go in the number fields).
- "kind": "product" for groceries and household goods; "pant" for bottle deposit lines (PANT); "pant_return" for a redeemed deposit voucher (Pant retur / panteautomat), with a negative "paid"; "non_grocery" for things that are not groceries (e.g. cash withdrawal / kontantuttak, gift cards, lottery); "other" for bags, fees and anything else.
- "originalAmount": the line's regular price. "discount": a discount printed for that line (RABATT, Tilbud, a multi-buy or member discount under the item) as a positive number, else 0. "paid" = originalAmount − discount. Attach a discount line to the item it belongs to instead of listing it as its own line.
- A discount or redeemed bonus on the whole receipt goes in "receiptDiscount" (positive), not in the lines. Earned bonus or cashback for later is ignored.
- Weighed items ("0,512 kg x 39,90 kr/kg"): quantity null, measureAmount 0.512, measureUnit "kg", unitPrice 39.9.
- Counted items ("2 x 24,90"): quantity 2, unitPrice 24.9. Pack size from the name ("RIS 5KG"): measureAmount 5, measureUnit "kg" for one pack.
- "suggestedName": a short clean product name in English, e.g. "Basmati rice", "Whole milk". "suggestedCategory": one of: ${categories.join(', ')}.
- Do not invent lines. Do not skip lines. Don't change numbers to make them add up: if the lines don't match the total, say so in "warnings".`;
}
