# Data Model and Domain Rules

IndexedDB (Dexie). Linked from `docs/ARCHITECTURE.md` and `docs/PLAN.md`. Source of truth: `docs/PRS.md` §15.

## 0. Conventions

- **Money is integer øre** everywhere (`12950` = 129,50 kr). Never floats. Formatting happens only at display time.
- **Quantities are stored in base units**: `g`, `ml`, `item`. Input accepts kg, g, l, dl, cl, ml, item/stk and converts. `measure = { amount: number, unit: 'g'|'ml'|'item' }`.
- **Purchase dates** are `YYYY-MM-DD` strings (local date as printed on the receipt; no time zones). Timestamps (`createdAt`, `updatedAt`) are ISO strings.
- **IDs** are `crypto.randomUUID()`, which keeps backups mergeable across devices.
- Every record has `createdAt` and `updatedAt`.
- `null` means unknown. Never substitute a guessed value.

## 1. Key decision: price observations are derived from line items

The PRS keeps *Product*, *Store* and *Price observation* logically separate. The design does that without a separate `priceObservations` table that has to stay in sync:

> A **price observation is a receipt line item that has a `productId`**. Store and date are copied onto the line (`storeId`, `date`) and indexed, so a product's price history is one indexed query.

Why: editing or deleting a receipt then updates or removes its observations automatically, inside the same transaction. No orphaned or duplicated observations, re-importing a receipt can't double-count prices, and corrections can't leave the two copies disagreeing. The PRS calls these out (§4, §11). The backup still contains every observation because it contains every line item.

## 2. Tables

### `stores`
| field | type | notes |
|---|---|---|
| id | string | |
| name | string | Display name, one per **chain** (e.g. "Rema 1000", "Abhiramy"). Price history is chain-level by design. |
| group | `'supermarket' \| 'asian' \| 'other'` | Editable. Drives "prefer Asian stores" and "spent at Asian stores". Labels are editable; keys are fixed. |
| receiptNames | string[] | Normalised variants seen on receipts, including branch names ("REMA 1000 GRØNLAND"), used to auto-match the store. Unknown names are suggested as a new store and only created once confirmed in review. |

Index: `name`.

### `categories`
| id | name | sortOrder | icon (emoji/SF-style glyph) |

Seeded with the PRS list (Fruits and vegetables … Other). The user can add, rename and reorder. Deleting a category moves its products to *Other*.

### `products` (the canonical catalogue)
| field | type | notes |
|---|---|---|
| id | string | |
| name | string | Canonical, e.g. "Basmati rice" |
| brand | string \| null | Different brands are different products unless the user merges them. |
| categoryId | string | |
| compareBy | `'weight' \| 'volume' \| 'item'` | Which unit price to show: NOK/kg, NOK/l or NOK/item. |
| packSize | measure \| null | Optional, user-entered (e.g. 5 kg bag). Lets a count-only line ("2 × Basmati") become 10 kg. Only ever user-provided, never guessed. |
| prefs | `{ preferStoreIds: string[], preferGroups: string[], excludeStoreIds: string[], excludeGroups: string[] }` | Empty arrays = unrestricted. Affects suggestions only. Field exists from v1; the UI and its effect on suggestions come **later**. |
| archived | boolean | Hidden from search and list suggestions; still shown and linked from historical receipts and price history. Products with history can only be archived; products with none can be deleted. |

Index: `name`, `categoryId`.

### `aliases`
| id | productId | text (normalised receipt text) | storeId \| null |

Unique per `text + storeId`, enforced in `saveReceipt` (IndexedDB can't index a null `storeId`). Created whenever the user confirms a mapping in review, and used for exact matching on the next upload.

### `receipts`
| field | type | notes |
|---|---|---|
| id | string | |
| storeId | string | |
| date | string | YYYY-MM-DD |
| totalPaid | øre | **Till total: the amount charged, as printed on the receipt.** Already reflects receipt-level discounts and redeemed bonus. Negative for a pure refund receipt. |
| receiptDiscount | øre ≥ 0 | Receipt-level discount not tied to a line (total discount, **bonus redeemed at the till**). Used only for reconciliation and category allocation. It's already inside `totalPaid` and is never subtracted from spend again. |
| adjustment | øre | Explicit, user-acknowledged difference (cash rounding, an unreadable line). Default 0. |
| pantPaid, pantReturned, nonGrocery | øre ≥ 0 | Derived from lines on save; stored for fast analytics. |
| grocerySpend | øre | Derived on save: `totalPaid − pantPaid + pantReturned − nonGrocery`. Used for budget and analytics. |
| source | `'ai' \| 'manual'` | |
| imageId | string \| null | |
| fileHash | string \| null | SHA-256 of the original uploaded bytes, used for exact duplicate detection. |
| extraction | object \| null | Raw validated AI output plus the `provider` and `model` that produced it, kept unchanged so the original stays separate from corrections (PRS §11). |
| duplicateAck | string[] | IDs of receipts the user confirmed this is *not* a duplicate of. |
| notes | string | |

Indexes: `date`, `[storeId+date]`, `fileHash`. Every stored receipt is saved; receipt drafts are a later feature (PRS §15.1) and would add a `status` field then.

### `lineItems`
| field | type | notes |
|---|---|---|
| id, receiptId, position | | |
| kind | `'product' \| 'pant' \| 'pant_return' \| 'non_grocery' \| 'other'` | `non_grocery` = kontantuttak, Norsk Tipping, gift cards, top-ups, postal services: kept in the till total, excluded from grocery spend. `other` = bags or unidentified paid lines: counted as grocery spend. Neither has price history. |
| rawText | string | Exactly as on the receipt or extraction. **Permanent**: never overwritten by mapping, renaming or correction. Empty for manual entries. |
| productId | string \| null | null = unmapped ("Unmatched"). Allowed on save. Mapping it later only adds a price observation; the receipt total is unchanged. |
| quantity | number \| null | Count of units (e.g. 2). |
| measure | measure \| null | Total amount bought (0.512 kg → `{512,'g'}`; 2 × 1 l → `{2000,'ml'}`). |
| receiptUnitPrice | øre \| null | As printed (e.g. 8990 per kg). Informational. |
| originalAmount | øre | Before line discount. |
| lineDiscount | øre ≥ 0 | |
| paid | øre | `originalAmount − lineDiscount`. Negative for `pant_return`. |
| allocatedDiscount | øre | Derived on save: this line's share of `receiptDiscount`. |
| unitPrice | øre per kg / l / item \| null | Derived on save from `paid` and the measure (see §4). null if it can't be computed. |
| storeId, date | | Copied from the receipt and kept in sync on save. |

Indexes: `receiptId`, `[productId+date]`.

### `images`
| id | blob | mime | bytes |

A separate table so that listing receipts doesn't load image blobs.

### `shoppingItems`
| field | notes |
|---|---|
| id | |
| productId | always set. Adding an unknown name creates a lightweight product (name + category, no price yet). |
| categoryId | from the product; the user can override |
| note | free text, e.g. "2 kg" |
| done, doneAt | done items stay visible, dimmed, in their category, and sort to the bottom of it. They are removed only by the explicit "Clear completed" action. |
| position | manual order within a category |

A single list, with a free-text note per item. Expected expense = Σ over list products of `lastPaid` (the `paid` of the product's most recent product line); products with no line are left out and reported as "N of M items".

### `settings` (key/value)
- `budgets`: `[{ fromMonth: 'YYYY-MM', amount: øre }]`. Editing the budget applies from the current month on, so past months keep the budget they had.
- `ai`: `{ providers: [{ provider, model, apiKey }] }`, in priority order: the first is the default, the rest are fallbacks. At most one entry per provider. `apiKey` is **never** exported: backups carry provider and model with `apiKey: ''`, and a restore keeps the device's own AI settings when it has any.
- `lastBackupAt`, `staleDays` (default 60), `schemaVersion`. Receipts since the last backup are counted from `receipts.createdAt`, not stored.

## 3. Receipt rules

### Reconciliation invariant (enforced on save)
```
Σ lines.paid (all kinds; pant_return negative) − receiptDiscount + adjustment == totalPaid
```
The review footer shows the live difference. Save is disabled while the difference is ≠ 0. To save anyway, the user chooses **"Record difference as adjustment"**, which makes it explicit and visible on the receipt. **Extracted or entered values are never changed automatically to force a match.**

### Discounts
- **Line discount** (a `RABATT`/offer line printed under an item): attached to that item's `lineDiscount`. The line then shows both the regular price (`originalAmount`) and what was paid.
- **Multi-buy discounts** ("3 for 2"): attached to the line(s) they reference. If the extraction can't tell which line, it becomes a receipt-level discount and the review flags it.
- **Receipt-level discount**: stored on the receipt and allocated across `product` lines in proportion to `paid`. A largest-remainder split keeps the øre sum exact. Category analytics uses `paid − allocatedDiscount`. **Price history uses `paid`** (the shelf/offer price), because a total-basket discount says nothing about that product's price.
- `isDiscounted` = `lineDiscount > 0`. Price history shows an "offer" badge.

### Pant (bottle deposit)
- `pant` lines are their own kind: no price history, and they are excluded from the product's unit price. (A 1,5 l soda for 25 kr + 3 kr pant has a price of 25 kr.)
- `pant_return` (the panteautomat voucher redeemed at the till) is a negative line.
- **Spending figures use `grocerySpend = totalPaid − pantPaid + pantReturned − nonGrocery`** (PRS §15.3). The receipt view also shows the till total and its pant lines.

### Loyalty
Discounts printed on the receipt → `lineDiscount`. Cashback earned for later → ignored. Bonus redeemed at the till → `receiptDiscount`.

### Refunds
A refund receipt has negative lines and a negative `totalPaid`. It reduces spending in the month of the refund date. Linking it to the original receipt is optional.

## 4. Unit price normalisation

```
weight: øre per kg  = paid / (measure.g  / 1000)
volume: øre per l   = paid / (measure.ml / 1000)
item:   øre per item = paid / quantity
```
- Measure source, in order: the line's `measure` → `quantity × product.packSize` → none.
- If the product's `compareBy` doesn't match the available measure (a weight product with only a count and no pack size), `unitPrice = null`. The UI says "no unit price — add pack size" rather than guessing.
- Displayed as NOK/kg, NOK/l or NOK/item. NOK/100 g and NOK/100 ml are display-only toggles derived from the same value.
- Results are rounded to the nearest øre only at the end of the calculation.

## 5. Shopping-list price suggestion

`suggestPrice(product, today)` is a pure function over the product's lines (`kind='product'`, `unitPrice != null`, saved receipts):

*(Steps 1, 2 and 4 come with store preferences, **later**. The MVP considers all stores.)*

1. Drop lines from excluded stores or groups.
2. If the product has preferences, look at preferred stores and groups first.
3. Among candidates with `date ≥ today − 60 days`, pick the **lowest `unitPrice`** (actual paid, offers included). Ties go to the more recent date. Discounted results show an offer badge.
4. If preferred stores have nothing in the window, repeat step 3 on the remaining allowed stores and label it "Not seen at preferred stores recently".
5. If nothing is in the window at all, return the **most recent** allowed observation with `stale: true`. The UI greys it out and shows "Last seen 94 days ago". It never looks current.
6. Return `{ unitPrice, compareBy, storeId, date, isDiscounted, stale, fromPreferred }`, or `null` → "No price yet".

Live updates: the list queries through Dexie's `liveQuery`, so saving a receipt updates the shopping list automatically.

## 6. Duplicate detection

Runs during review, before save.

| Level | Rule | Behaviour |
|---|---|---|
| Exact | Same `fileHash` | Blocked: "This file was already saved on 12 Mar". Opens the existing receipt. |
| Likely | Same store + same date + same `totalPaid` | Warning sheet: *Open existing* / *It's a different receipt* (adds to `duplicateAck`). |
| Possible *(later)* | Same `totalPaid` and date ±1 day, any store | Inline soft warning, no blocking. |

Manual entries get the same likely/possible checks.

## 7. Product matching (per extracted line)

1. Normalise the text: lowercase, strip æøå diacritics only for comparison, collapse whitespace, remove pack-size tokens such as "5KG" and prices.
2. Exact alias match (store-specific first, then global) → auto-mapped, marked ✓.
3. Fuzzy match against non-archived product names and aliases (token overlap + trigram similarity). The best candidate is shown as a **suggestion** that needs one tap to confirm. Never auto-accepted below the exact-alias level.
4. No candidate (neither by receipt text nor by the AI's suggested name) → the line is shown as a **New** product with the AI's name, category and a compareBy from its measure (weight / volume / item). The product is created in the save transaction; "Change" in the line sheet cancels it. Two lines with the same new name share one product.
5. Confirming a mapping writes an alias, so next time it is an exact match.

## 8. Backup format

One JSON file: `grocery-backup-YYYY-MM-DD.json`.

```jsonc
{
  "format": "grocery-tracker-backup",
  "schemaVersion": 1,
  "exportedAt": "2026-12-30T21:00:00Z",
  "counts": { "receipts": 120, "lineItems": 2400, ... },
  "data": { "stores": [...], "categories": [...], "products": [...], "aliases": [...],
            "receipts": [...], "lineItems": [...], "shoppingItems": [...], "settings": [...] },
  "images": [ { "id": "...", "mime": "image/jpeg", "base64": "..." } ]
}
```
- Images are base64 (+33% size). Export offers "Include receipt images" (default on). The API key is **never** exported.
- shortcut: base64 JSON rather than zip. Upgrade to zip (e.g. `fflate`) if backups exceed ~100 MB.

### Import validation (all of it before writing anything)
1. Parse the JSON and check `format`.
2. `schemaVersion` > current → refuse ("made by a newer app version"). Lower → run migration functions in memory.
3. Validate record shapes and types (money values are integers, dates match the pattern, kinds are in their enums).
4. Referential integrity: every `lineItem.receiptId` exists, every `productId`/`storeId`/`categoryId` exists or is null.
5. Check reconciliation per receipt. Mismatches are reported but don't block, since the user may have saved adjustments.
6. Show a summary (*N receipts, M products, date range*) before confirming.

### Full restore
Warning dialog, then an offer to download a backup of the current data first, then **one Dexie `rw` transaction** that clears every table and bulk-adds. Any error aborts the transaction and leaves existing data untouched.

### Merge *(later)*
One transaction:
- Same `id` exists → keep the record with the newer `updatedAt`.
- Different id but same natural key → treat it as the same entity and **remap references** in incoming records:
  - stores: normalised name · categories: name · products: normalised name + brand · aliases: text + storeId
  - receipts: `fileHash`, otherwise store + date + `totalPaid`. Matched receipts are skipped along with their line items, so the price history doesn't get duplicate observations.
- The result report shows *added / updated / skipped as duplicate* per table.

## 9. AI extraction contract (`ExtractedReceipt`)

```ts
{
  storeName: string | null,
  date: string | null,              // YYYY-MM-DD
  currency: string | null,          // expect "NOK"
  total: number | null,             // kroner, decimal
  receiptDiscount: number | null,
  lines: Array<{
    rawText: string,
    kind: 'product' | 'pant' | 'pant_return' | 'non_grocery' | 'other',
    suggestedName: string | null,   // clean canonical-ish name, e.g. "Basmati rice"
    suggestedCategory: string | null,
    quantity: number | null,
    measureAmount: number | null,
    measureUnit: 'kg'|'g'|'l'|'dl'|'cl'|'ml'|'item' | null,
    unitPrice: number | null,       // as printed
    originalAmount: number | null,
    discount: number | null,
    paid: number | null
  }>,
  warnings: string[]                // model-reported uncertainty
}
```
`validate.ts` converts kroner → øre (`Math.round(x * 100)`), checks `paid ≈ originalAmount − discount`, rejects impossible values (negative weights, dates in the future or before 2000), warns when the currency isn't NOK, and turns every problem into a review warning rather than a silent fix.
