# Implementation Plan

Source of truth: `docs/PRS.md` (§15 Decisions wins on conflict). Design: `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`.

Ordering principle: get **trustworthy data in and safely backed up** before AI. Each phase ends with something usable on the iPhone. Phases 0–7 are the **MVP** (PRS §15.1). Phase 8 holds the optional features.

## Phase 0: Skeleton, repo hygiene, deploy (½ day)
- Vite + Svelte 5 + TS, Dexie, vite-plugin-pwa. `base` set to the repo sub-path.
- **Before any receipt exists:** `.gitignore` (`private-fixtures/`, `.env*`, `grocery-backup-*.json`, `*.heic`, …) and a guard script that rejects images, PDFs and backup files outside `public/`. The same script runs as a pre-commit hook (`core.hooksPath`) and as a CI step over all tracked files.
- GitHub Actions: guard → test → build → bundle-size check (shell ≤ 100 KB gz) → deploy to Pages.
- Manifest, icons, iOS meta, safe areas, theme tokens (light/dark), tab bar, hash router, empty screens. A "not installed / storage is separate" prompt when not running standalone.
- **Done when:** the app installs from Safari, opens standalone, works in airplane mode, and CI rejects a test commit that contains a `.jpg`.

## Phase 1: Domain core and database (1–2 days)
- `money.ts`, `units.ts`, `receipt.ts`: reconcile, discount allocation (largest remainder), pant / non-grocery split, `grocerySpend`.
- Dexie schema v1 (all tables, including `prefs` on products, which stays empty for now), seed categories, repo functions. Saving a receipt is one transaction (receipt, lines, derived fields, aliases).
- **Tests:**
  - Money parsing ("129,50" / "129.50").
  - Unit conversion: 2 kg rice at 129 kr → 64,50 kr/kg.
  - Discount allocation sums exactly.
  - `grocerySpend` with pant + pant return + kontantuttak + redeemed bonus (bonus not subtracted twice).
  - The reconciliation invariant; extracted values never get modified.

## Phase 2: Manual receipts and receipt management (2–3 days)
- Store picker (chain-level, create inline with group), date, line editor (product search/create, quantity, unit, paid, optional regular price and discount, line type).
- **The review screen is built here** and reused for AI: rows showing the permanent original text, edit sheet, sticky reconciliation footer, explicit adjustment flow, "N unmatched" indicator.
- Receipt list (by month), detail (till total, pant, non-grocery, grocery spend), edit, delete (confirm + undo), map unmatched lines later, delete image.
- Duplicate checks: exact (hash) and likely (store + date + total).
- **Done when:** a real receipt can be entered by hand on the phone in about 2 minutes and reconciles.

## Phase 3: Backup and full restore (1–2 days), deliberately early
- Export (Web Share / download) with an include-images toggle. The API key is never included.
- Full restore: validation pipeline, summary, an offer to export current data first, one atomic transaction.
- "Last backup" indicator and reminder banner. `navigator.storage.persist()`.
- **Tests:** round-trip gives an identical DB. A corrupt, partial or newer-version file leaves the DB untouched.
- **Manual test across fresh installs (PRS §15.7):** export → delete the Home Screen app → reinstall → restore → verify counts, the month's grocery spend, a product's price history and images.

## Phase 4: Products, stores and price history (2 days)
- Catalogue (search, edit, pack size, compareBy, archive / delete-if-no-history). Archived products are still reachable from receipts.
- Stores (group: Supermarket / Asian / Other, receipt-name variants). Categories (add, rename, reorder).
- Price-history sheet: latest price per store, timeline with regular price / discount / paid, offer badges, age. A small SVG chart in a lazy-loaded chunk.
- `matching.ts`: normalise, exact alias, fuzzy suggestion (local only). Category from the keyword table (EN + NO).

## Phase 5: AI extraction and provider evaluation (3–4 days)
- Image pipeline: native decode, downscale, SHA-256, store image.
- `ai/provider.ts` interface. Settings: a list of providers (provider / model / key each), reorderable (first = default), a "Test connection" button per provider, and the key-risk note. Fallback = one-tap "Try with <next provider>" on failure.
- **Evaluation first:** collect ~10 real receipts into `private-fixtures/` (Rema, Kiwi, Extra, Meny, Obs, 2–3 Asian stores, pant, discounts, a weighed item, kontantuttak if possible, a PDF). Write ground truth by hand. A small local script scores each candidate on the PRS §15.5 ranking (money error first, then quantities, line types, descriptions), with speed as a tie-breaker. Ship adapters for Gemini and Anthropic (Claude) at least; the evaluation sets the recommended default order (more later as one file each). PDF support depends on the winner (PRS §15.3).
- Prompt + JSON schema, `validate.ts`, matching, duplicate checks → existing review screen.
- **Committed tests** use hand-written fake extraction outputs only.

## Phase 6: Shopping list (1–2 days)
- Quick-add with search as you type; an unknown name creates a lightweight product. Auto-category, editable.
- Grouped by category. Tap to complete (stays visible, dimmed). Swipe to delete. Explicit "Clear completed". Free-text note.
- Price line from `suggestPrice` (cheapest paid in 60 days, offer badge, outdated greyed with age, "No price yet"). Tapping it opens price history. Live updates via `liveQuery`.
- **Tests:** `suggestPrice` covering the 60-day window, offers, stale, no data, ties, and archived products.

## Phase 7: Budget (1 day)
- Set or edit the budget (applies from the current month). Current month: spent, remaining, % used, progress ring, over-budget state.
- Past months list: grocery spend vs that month's budget.
- **Tests:** month boundaries, refunds, no rollover.

Then polish across the MVP: empty, loading and error states, transitions and sheet gestures, reduced motion, VoiceOver labels, 44pt targets, a real-iPhone pass (camera, keyboard over review inputs), CSP.

**MVP estimate: ~14–18 focused days.**

## Phase 8: Optional (later, in suggested order)
1. Store preferences UI and preferred / excluded logic in `suggestPrice` (PRS §5).
2. Analytics screen (PRS §8): date range, by store / group / category, month-over-month, 12-month chart. Lazy-loaded.
3. Merge import with natural-key remapping (PRS §9).
4. Merge two products; offline receipt drafts; storage-usage display; "possible duplicate" soft warning.

**Status (2027-01-02):** MVP done. Phase 8 reviewed and deferred; none of it is needed yet. Also parked:
- Phase 5 provider evaluation: skipped because Gemini reads real receipts well. Run it if a receipt comes out wrong.
- PDF receipts: only if the chosen AI provider accepts PDFs directly (PRS §15.3).
- Server proxy to keep the API key off the device (ARCHITECTURE.md, option B).

## Testing strategy
- Vitest for `domain/`, `backup/`, `ai/validate.ts`. This is where financial correctness lives.
- `fake-indexeddb` for the save-receipt transaction and restore.
- No E2E framework. A manual iPhone checklist per phase, including the fresh-install restore test.

## Out of scope
PRS §13, plus: multiple shopping lists, local OCR, a server proxy, a chart library, AI calls for matching or categorising, currencies other than NOK.
