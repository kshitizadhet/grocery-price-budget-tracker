# Architecture

Personal, single-device, local-first grocery tracker. PWA on GitHub Pages. No backend.
Source of truth: `docs/PRS.md` (§15 Decisions wins on conflict). Data model: `docs/DATA_MODEL.md`. Build order: `docs/PLAN.md`.

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript | Money/unit logic benefits from types. |
| UI | **Svelte 5** + Vite | Small runtime, built-in transitions/animations (needed for the "feels like iOS" goal) without extra libraries. |
| Storage | IndexedDB via **Dexie** | Versioned schema migrations, indexes, multi-table transactions (needed for atomic import and receipt save). Raw IndexedDB is too error-prone for this. |
| PWA | **vite-plugin-pwa** (Workbox `generateSW`) | Precaches hashed build assets; offline after first load. |
| Routing | Hash router (~30 lines, own code) | GitHub Pages has no SPA fallback; `#/receipts/123` always works. |
| Charts | Hand-written SVG components | Only 3 chart shapes needed (bar, segmented bar, line). A chart library would cost more than it saves and look generic. |
| Fuzzy matching | Own code (normalise + token/trigram similarity) | ~50 lines; no dependency. |
| Dates | `Intl` + plain functions | No date library. Purchase dates stored as `YYYY-MM-DD` strings. |
| Tests | Vitest + `fake-indexeddb` | Unit-test money, units, discounts, price suggestion, backup round-trip. |

Runtime dependencies: `svelte`, `dexie`, and `@anthropic-ai/sdk` for the Claude adapter only. It's a lazy chunk (~100 KB gz) loaded the first time Claude is used, and it isn't precached. Gemini and OpenAI/OpenRouter are plain `fetch`.

**Size budget:** ≤ 100 KB gzipped for the initial app shell, checked in CI. It applies to the shell only. Heavier screens (review, price-history chart, backup) are lazy-loaded route chunks, and no functionality is cut to meet it.

HEIC: iPhone Safari decodes it natively, so there's no conversion library. Desktop isn't a data device (PRS §15.2).

Not used: pdf.js (PDFs go to the AI provider as-is and display in the browser's own viewer), Tesseract/local OCR (weak on thermal Norwegian receipts; manual entry is the offline fallback), state-management libs, CSS frameworks, date libs.

## 2. App structure

```
src/
  main.ts, App.svelte, router.ts
  db/          schema.ts (Dexie + migrations), repo functions (one file per aggregate)
  domain/      money.ts, units.ts, receipt.ts (reconcile, discounts, pant),
               pricing.ts (suggestions), matching.ts, duplicates.ts, analytics.ts
  ai/          provider.ts (interface), gemini.ts, openai.ts, anthropic.ts, prompt.ts, validate.ts
  backup/      export.ts, import.ts, validate.ts
  ui/          components (Sheet, List, Row, Stepper, MoneyInput, Chart*), theme.css
  screens/     ShoppingList, Receipts, ReceiptReview, Product, Spending, Settings
```

`domain/` is pure functions with no DB or DOM access. Most tests go there.

## 3. Navigation (mobile-first)

Bottom tab bar:

1. **List** (shopping list): the default tab and the most used one.
2. **Receipts**: history, search, edit.
3. **[+] Add receipt**: a prominent centre button that opens a sheet with *Take photo* / *Choose file* / *Enter manually*.
4. **Spending**: in the MVP, the budget ring for the current month plus a list of past months. The analytics section (later, PRS §15.1) goes below it on the same screen.
5. **More**: products catalogue, stores, categories, backup, AI settings.

Product price history opens as a sheet from anywhere (list item, receipt line, catalogue).
On desktop (≥ 900px) the tab bar becomes a sidebar and screens use a centred max-width column. No separate desktop layouts.

## 4. PWA and offline behaviour

- `manifest.webmanifest`: `display: standalone`, theme colours, 180px `apple-touch-icon`, `start_url`/`scope` set to the Pages sub-path (`/<repo>/`).
- iOS meta tags and safe-area insets (`env(safe-area-inset-*)`) for the notch and home indicator.
- The service worker precaches all build assets. When an update arrives, show a "New version available, reload" toast. Never reload on its own while the user is mid-review.
- **Everything works offline except AI extraction.** Offline, receipts are entered manually. Offline receipt drafts are a later feature (PRS §15.1), not MVP.
- Call `navigator.storage.persist()` on first launch.

## 5. Platform limitations (and mitigations)

| Limitation | Impact | Mitigation |
|---|---|---|
| Safari evicts storage for sites **not** added to the Home Screen after ~7 days without use | Could lose all data | Show "Add to Home Screen" onboarding when not running standalone. Installed PWAs are exempt. Plus backups. |
| IndexedDB can still be lost (deleting the app icon, "clear website data", phone reset) | Total data loss | Backup is a core feature. Settings shows "last backup N days ago", and a gentle banner appears after 14 days or 10 new receipts. |
| Storage quota | Images take most of the space | Downscale photos to ~1600px on the long edge at JPEG q≈0.8 (~200–400 KB). Show usage via `navigator.storage.estimate()`. |
| GitHub Pages is static only: no secrets, no custom headers, and the repo must be public on the free plan | No server-side AI proxy; source code is public | BYOK (below). No key is ever in the repo. Personal data only ever lives in the device's IndexedDB, never in the repo. |
| Sub-path hosting | Broken asset paths | Vite `base: '/<repo>/'` and hash routing. |
| iOS camera | none | `<input type="file" accept="image/*,application/pdf" capture="environment">`. No `getUserMedia`. |
| Downloads from an iOS PWA | Backup export UX | Web Share (`navigator.share({ files })`) then "Save to Files", with `<a download>` as the fallback. |
| Single device | No sync | Accepted in the PRS. The backup file is how data moves between devices. |
| On iOS, the installed Home Screen app and a Safari tab have **separate storage** | Data entered in a Safari tab is invisible to the installed app | Real use happens only in the installed app. When not running standalone, show an install prompt and a "data here is separate" warning. |

## 6. AI receipt processing

### Constraint
No backend, no keys in public code, no mandatory subscription.

### Options considered

| Option | Verdict |
|---|---|
| **A. Bring-your-own-key (BYOK)**: you paste your own API key in Settings. It is stored only in this device's IndexedDB, and the browser calls the provider directly. | **Chosen.** No infrastructure, and the key is never in source. In a single-user app on your own phone, the key is as safe as the rest of the data on that device. |
| B. Cloudflare Worker or serverless proxy that holds the key | Not for v1. It adds infrastructure and needs its own auth so others can't use your key. Possible later if you want the key off the device. |
| C. Local OCR (Tesseract.js) plus a text LLM | Rejected: weak on thermal receipts, a large download, and it still needs an LLM to structure the result. |
| D. On-device vision models (WebGPU) | Not viable on iPhone Safari at this quality today. |

### Provider evaluation (check pricing and limits again at implementation time, since they change)

| Provider | Vision | PDF input | Browser CORS | Cost | Notes |
|---|---|---|---|---|---|
| Google Gemini (Flash tier) | Yes | Yes | Yes (API key) | Free tier (key from AI Studio, no card) + paid | **First candidate.** The free tier may use your requests for training, which is accepted (PRS §15.5). |
| OpenAI (small vision model) | Yes | Yes | Yes | Pay-as-you-go, well under 1 kr per receipt | Strict JSON-schema output. |
| Anthropic Claude (Haiku/Sonnet) | Yes | Yes | Yes, with the `anthropic-dangerous-direct-browser-access` header | Pay-as-you-go | Strong on messy layouts. |
| OpenRouter | Depends on model | Depends | Yes | Free models (`:free`, daily cap) | **Second candidate / fallback** when Gemini's free limit is hit. One key for many models; quality varies by model. |
| DeepSeek | **No image input on the official API** (as far as known; re-check) | No | n/a | Cheap | Can't read receipt images. Its only possible use is text-only matching, which doesn't need an LLM. Not recommended. |

**Selection happens in Phase 5** against the minimum conditions and the financially weighted ranking in PRS §15.5. Free tiers are tried first; a paid provider is chosen only if no free one reads receipts well enough. No provider is chosen yet.

### Pipeline

```
file/photo ─► normalise (HEIC→JPEG, downscale; PDF passed through)
          ─► SHA-256 of original bytes ─► exact-duplicate check
          ─► provider.extractReceipt(blob, hints)  ──(JSON per schema)──►
          ─► validate.ts (shape, numbers, dates, reconcile sums)
          ─► matching.ts (alias exact → fuzzy) per line, local only
          ─► fuzzy-duplicate check (store + date + total)
          ─► Review screen (always) ─► user saves ─► single DB transaction
```

- **Provider interface** (the only part the rest of the app sees):
  `extractReceipt(file: Blob, mime: string, hints: { knownStores: string[] }) → Promise<ExtractedReceipt>`.
  Adding a provider means adding one file. Several providers can be set up at once (provider, model and key each, in `settings`), in priority order.
- **Which provider is used:** always the first in the list. If it fails (rate/daily limit, network, provider error, or output that fails validation), the error screen offers one tap to retry with the next provider, then manual entry. The app never switches on its own, so a paid fallback key is never charged without you choosing it. The review screen shows which provider read the receipt.
- The prompt asks for a strict JSON schema (see `ExtractedReceipt` in DATA_MODEL) and explains Norwegian receipt conventions: `,` decimals, weighed `kr/kg` lines, `RABATT`/`Tilbud`/loyalty discount lines, `PANT` lines and `Pant retur`. It tells the model **never to guess** quantities or units: missing values come back as `null`.
- AI output is treated as untrusted input. It is validated, converted to integer øre, and shown with reconciliation warnings. Nothing is saved until the user presses Save in review.
- Product matching uses local aliases and fuzzy matching. The extraction call also returns a suggested normalised name per line, which is enough, so v1 makes no separate AI matching calls.

## 7. Security and privacy

- The API key is entered by the user and stored only in IndexedDB. It's never hardcoded, never committed and **never exported in backups**. Settings shows the risk note from PRS §15.5.
- Repo hygiene: `.gitignore` plus a guard script (pre-commit hook and CI) that blocks images, PDFs and backup files outside `public/` (PRS §15.6).
- A strict CSP in a `<meta>` tag limits `connect-src` to self plus the configured provider endpoints.
- No analytics, no third-party scripts, no CDN fonts (system font stack, so SF Pro on iPhone).
- All user-entered and AI text renders as text (Svelte escapes by default; no `{@html}`).

## 8. Design direction

- Should feel native on iOS: SF system font, large titles that collapse on scroll, inset grouped lists, bottom sheets with drag-to-dismiss, crisp press states, light/dark via `prefers-color-scheme`, and `prefers-reduced-motion` respected.
- One accent colour plus semantic colours: under budget, warning, over budget, and a discount badge. Tokens are CSS custom properties in `theme.css`.
- Numbers use tabular figures and Norwegian formatting (`1 234,50 kr`) via `Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK' })`.
- Receipt review on mobile: one row per line item, with the original receipt text in small grey above the editable fields. Tapping a row opens an edit sheet. A sticky footer shows *sum of lines vs receipt total* with a green tick or the red difference. The photo opens in a pinch-zoom sheet on mobile and sits side by side on desktop.
