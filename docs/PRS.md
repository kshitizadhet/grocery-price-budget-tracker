# Grocery Price & Budget Tracker
## Product Requirements Specification (PRS)

> **This document is the single source of truth.** Sections 1–14 are the owner's original requirements, unchanged.
> **Section 15 (Decisions) records later decisions and takes precedence where it is more specific or differs.**
> Supporting docs: `ARCHITECTURE.md`, `DATA_MODEL.md`, `PLAN.md`. If they conflict with this file, this file wins.

### 1. Project Overview

Build a personal grocery price tracking and budget management application, primarily intended for use in Norway.

The application should help me:

1. Track grocery prices across different stores using uploaded receipts.
2. Build and maintain a historical database of product prices.
3. Create shopping lists with automatically categorised products and estimated prices.
4. Track monthly grocery spending against a predefined budget.
5. Analyse historical spending patterns and compare spending across different periods.

The application should prioritise simplicity, accuracy, usability and excellent visual design.

This is a personal application, not a commercial multi-user product.

---

### 2. Platform and Architecture

Build the application as a **Progressive Web App (PWA)**.

Requirements:

- Primarily designed for iPhone.
- Responsive interface that also works on desktop.
- Installable on an iPhone through Safari's Add to Home Screen functionality.
- Hosted for free using GitHub Pages.
- Local-first architecture.
- Use IndexedDB for persistent application data.
- No backend server or cloud database.
- No mandatory paid services or subscriptions.
- Core functionality should work offline after the application has been loaded.
- AI-dependent functionality may require an internet connection.

The application should be designed around a single device. Cross-device synchronisation and multi-user functionality are not required.

### 3. Receipt Management

Receipt management is the foundation of the application.

#### Receipt upload

Support:

- Uploading existing receipt files.
- Taking photographs directly using the iPhone camera.
- JPEG, PNG, HEIC and PDF formats.
- Receipts from different supermarkets and independent grocery stores.
- Different receipt layouts, formats and languages where possible.

The application must accommodate receipts from:

- Rema 1000
- Kiwi
- Extra
- Meny
- Obs
- Asian grocery stores.
- Other independent grocery shops.

Do not assume that all receipts follow the same structure.

#### Receipt extraction

Extract the following information where available:

- Store name.
- Purchase date.
- Product name.
- Quantity.
- Weight or volume.
- Unit of measurement.
- Original price.
- Discount or promotional reduction.
- Actual amount paid.
- Total receipt amount.

Discounts must be handled correctly.

Distinguish between regular prices, discounted prices and the actual amount paid.

Support both product-level discounts and receipt-level discounts where possible.

Bottle deposits (pant) should be identified separately so they do not distort grocery product prices or grocery spending analytics.

#### Receipt review

Never automatically save extracted receipt data without allowing review.

Provide an editable review interface where I can:

- Correct store names.
- Correct purchase dates.
- Correct product names.
- Correct quantities and prices.
- Correct discounts.
- Map unidentified products to existing products.
- Create new products when they cannot be recognised.
- Add or correct unit information.

Allow saving only after reviewing the extracted information.

#### Manual receipt entry

Provide an alternative to AI receipt extraction.

I should be able to manually enter:

- Store.
- Purchase date.
- Product.
- Quantity.
- Unit (kg, g, litre, ml, item, etc.).
- Price per unit.
- Amount actually paid.
- Discounts, if applicable.

For example, I should be able to record that I purchased 2 kg of rice for 129 NOK, even if the receipt does not explicitly provide the price per kilogram.

#### Receipt management

- Display previously saved receipts.
- Allow editing and deleting receipts.
- Keep receipt information accessible for future verification.
- Detect potential duplicate uploads.
- Prevent the same receipt from accidentally being counted twice.
- Allow manual confirmation when duplicate detection is uncertain.

---

### 4. Product and Price Database

The application should automatically build a historical price database from saved receipts.

#### Product identity

Maintain a central product catalogue.

The same product should have one identity regardless of which store it was purchased from.

For example:

Basmati rice should remain Basmati rice whether purchased at Abhiramy, Cash, Selva or another grocery store.

Different product names on receipts should be mapped to the same product where appropriate.

However, different brands, varieties or genuinely different products should not automatically be treated as identical.

Use AI or fuzzy matching to suggest product matches, but require confirmation when a match is uncertain.

#### Data structure

Keep these concepts logically separate:

- **Product:** The canonical product identity.
- **Store:** The grocery shop.
- **Price observation:** The price of a product at a particular store on a particular purchase date.

Different stores can therefore have separate price histories for the same product.

Support product aliases so that alternative receipt descriptions can be recognised in future uploads.

#### Unit price normalisation

Calculate comparable prices where sufficient information exists.

Examples:

- NOK/kg
- NOK/100g
- NOK/litre
- NOK/100ml
- NOK/item

Support conversions between common measurement units.

Do not invent unit prices when the required quantity or unit information is missing.

#### Price history

- Retain all historical price observations.
- Display price history for individual products.
- Show prices by store.
- Display the date of each observation.
- Distinguish regular and discounted prices.
- Use the latest known information when calculating current price suggestions.

For shopping list price suggestions, use the cheapest observed unit price within the previous 60 days by default.

If no observation exists within 60 days, show the latest older observation with a clear indication that it is outdated.

Older observations must remain accessible and should not be deleted.

---

### 5. Store Preferences

Allow individual products to have store preferences.

For each product, I should be able to:

- Specify preferred stores.
- Exclude stores.
- Leave the product unrestricted.

Example:

- Basmati rice: Prefer Asian grocery stores and exclude Norwegian supermarkets.
- Milk: No restrictions.
- Chicken: Prefer a particular store but allow alternatives.

These preferences should influence shopping list price suggestions.

They must not modify or remove historical purchase records.

---

### 6. Shopping List

Create a simple, convenient shopping list inspired by the iPhone Reminders grocery list experience.

#### Functionality

- Add products quickly.
- Search existing products.
- Add custom products when necessary.
- Automatically categorise products.
- Allow manual category corrections.
- Group products by category.
- Add and remove items.
- Mark items as completed.
- Keep completed items visible, visually distinguished from incomplete items.

Possible categories:

- Fruits and vegetables.
- Meat and poultry.
- Fish and seafood.
- Dairy and eggs.
- Bakery.
- Grains and rice.
- Frozen foods.
- Drinks.
- Snacks.
- Household products.
- Other.

Categories should be editable and expandable.

#### Price display

Show the estimated cheapest unit price for each shopping list product.

For example:

Basmati rice:
- 25.80 NOK/kg
- Abhiramy
- Last observed 5 days ago.

The price should respect the product's preferred and excluded store settings.

Clicking a product or its displayed price should open its historical price information.

When a new receipt is added and the price database is updated, shopping list prices should automatically reflect the new information.

Do not show outdated prices as if they were current.

---

### 7. Monthly Grocery Budget

Provide a simple overall monthly grocery budget.

Requirements:

- Allow setting and editing a monthly budget in NOK.
- Display the total amount spent during the current month.
- Show remaining budget.
- Show percentage of budget used.
- Provide a visual progress indicator.
- Display monthly spending history.

The budget resets at the beginning of each calendar month.

Unused budget must not roll over to the next month.

Spending calculations must use actual receipt totals, not estimated product prices.

The budget should be based on saved grocery receipts.

---

### 8. Spending Analytics

Provide a dedicated analytics section.

Focus on answering practical questions rather than displaying unnecessary statistics.

Important questions include:

- How much did I spend on groceries this month?
- How much did I spend in a selected date range?
- How much did I spend at Asian grocery stores?
- How much did I spend at individual stores?
- Am I spending more than last month?
- How has my grocery spending changed over time?

Requirements:

- Monthly spending overview.
- Custom date-range analysis.
- Spending breakdown by store.
- Spending breakdown by product category.
- Month-over-month spending comparison.
- Historical spending charts.
- Total spending over selected periods.

All spending analytics must be based on actual receipt totals, with appropriate handling of discounts, refunds and bottle deposits.

---

### 9. Backup, Export and Import

This is a core requirement because the application uses local storage without a central database.

#### Export

Allow exporting the entire application database into a downloadable backup file.

The backup should include:

- Products.
- Stores.
- Product aliases.
- Receipt records.
- Receipt line items.
- Historical price observations.
- Shopping lists.
- Categories.
- Budget settings.
- Product store preferences.
- Retained original receipt images, where possible.

#### Import

Allow importing a previously exported backup.

Support two modes:

1. **Full restore:** Replace existing application data with the backup.
2. **Merge:** Import records while detecting duplicates and preserving existing records where appropriate.

Additional requirements:

- Validate backup files before importing.
- Check backup format/version compatibility.
- Warn before destructive operations.
- Prevent accidental duplicate records.
- Provide clear success and error messages.
- Ensure imports do not leave the database in a partially corrupted state.

The backup should be portable and not depend on a specific device.

---

### 10. User Interface and Design

Visual quality and usability are extremely important.

I do not want a generic-looking dashboard or a basic CRUD application.

The application should feel like a polished, modern iPhone application.

Design priorities:

- Clean and minimal interface.
- Excellent typography.
- Thoughtful spacing and visual hierarchy.
- Consistent colours and components.
- Smooth transitions and interactions.
- Clear feedback for user actions.
- Intuitive navigation.
- Mobile-first design.
- Touch-friendly controls.
- Responsive layouts.
- Well-designed charts and data visualisations.
- Good loading, empty and error states.

Avoid unnecessary complexity, excessive information on individual screens and decorative elements that interfere with usability.

The most frequently used actions, particularly adding receipts and managing the shopping list, should be easy to access.

Pay particular attention to the receipt review experience on a mobile screen.

---

### 11. Data Integrity and Reliability

The application must prioritise accurate financial and price information.

Important requirements:

- Prevent duplicate receipts.
- Avoid duplicate price observations caused by repeated imports.
- Preserve historical records.
- Allow corrections without corrupting historical data.
- Keep actual spending separate from estimated product prices.
- Maintain correct discount calculations.
- Handle missing or uncertain product information explicitly.
- Never silently invent product quantities or unit prices.
- Ensure receipt totals and saved spending figures reconcile correctly.

The original receipt information should remain distinguishable from corrected or normalised product information.

---

### 12. AI Integration

Do not commit to a specific AI provider yet.

Evaluate possible providers for receipt extraction and product recognition.

Potential options include DeepSeek and other suitable vision-capable models.

Requirements:

- AI should assist with receipt interpretation and product matching.
- AI output must be validated before being saved.
- The application must support manual corrections.
- AI API keys must never be exposed in publicly accessible frontend code.
- Do not introduce a mandatory paid AI subscription.
- Keep the AI integration modular so the provider can be changed later.

Since GitHub Pages does not support backend processing, investigate safe options for AI integration without introducing unnecessary infrastructure or exposing API credentials.

---

### 13. Features Explicitly Out of Scope

Do not implement these unless requested in the future:

- Recipe generation.
- AI meal planning.
- Multi-store shopping route optimisation.
- Automatic supermarket price scraping or integrations.
- Multi-user accounts.
- Cloud synchronisation.
- Social or sharing functionality.
- Complicated recommendation systems.

Keep the initial application focused on grocery prices, receipts, shopping lists and spending.

---

### 14. Development Approach

Before implementation:

1. Analyse the requirements.
2. Propose a suitable technology stack.
3. Design the database schema.
4. Define the PWA architecture and offline behaviour.
5. Identify limitations of GitHub Pages and local browser storage.
6. Propose a secure and practical receipt-processing approach.
7. Create an implementation plan.

Do not introduce unnecessary infrastructure or dependencies.

Prioritise a working, reliable application over excessive abstraction.

Build incrementally, testing receipt extraction, price calculations, database persistence, backup/restore and mobile usability.

The final application should be deployable through GitHub Pages and usable as an installable iPhone PWA without recurring hosting costs.

**Most importantly: keep the application simple. Every feature should directly support grocery price tracking, grocery budgeting, receipt management or shopping list management.**

---

### 15. Decisions (2026-12-30)

These decisions were agreed after the planning review. They take precedence over sections 1–14 where they are more specific or differ.

#### 15.1 Scope: MVP vs later

**MVP (non-negotiable):**
- Receipt capture (camera / file), AI extraction, mandatory review, manual entry, receipt list / edit / delete.
- Reconciliation, discount handling, pant handling, non-grocery line handling.
- Duplicate detection: exact file match, and the likely match on same store + date + total.
- Product catalogue with aliases, local fuzzy matching, create-product-in-review, archive.
- Unit-price normalisation; per-product price history (by store, dated, offer badge, regular price kept).
- Shopping list: quick add, auto-categories, completed items stay visible, explicit "clear completed", 60-day cheapest-price suggestion with outdated prices marked as outdated.
- Monthly budget: spent / remaining / % used / progress indicator / list of past months.
- Backup export and **full restore** (validated, atomic, version-checked).
- Installable, offline-capable PWA on GitHub Pages.

**Later (optional; the data model supports them without redesign):**
- Store preferences (§5). Until they exist, suggestions consider all stores.
- Merge import (§9, mode 2).
- Analytics section (§8): custom date range, by store / store group / category, month-over-month, charts.
- Merging two products; offline receipt drafts; storage-usage display; "possible duplicate" soft warning (±1 day).

#### 15.2 Platform
- The iPhone is the only device holding real data. Desktop only needs a responsive, phone-style centred layout. No desktop HEIC conversion library.
- Real use happens in the **installed Home Screen app**. On iOS it has storage separate from a Safari tab.
- UI language: **English**. Currency: **NOK only**. Validation warns when a receipt shows another currency.
- Stack: Svelte 5 + TypeScript + Vite + Dexie + vite-plugin-pwa. Target: **≤ 100 KB gzipped for the initial app shell**, checked in CI. This is a budget for the shell, not a reason to cut functionality. Heavier features are lazy-loaded.

#### 15.3 Receipts and money
- **Till total** (`totalPaid`) is the amount charged as printed. It already reflects receipt-level discounts and redeemed loyalty bonus.
- **Grocery spend = till total − pant paid + pant returned − non-grocery lines.** Receipt-level discounts and redeemed bonus are already inside the till total and are **never subtracted again**. Grocery spend drives the budget and all analytics. Each receipt also shows the till total and its pant lines.
- **Pant:** both deposits paid and pant-return vouchers are excluded from grocery spend and from product prices. They are shown on the receipt.
- **Non-grocery lines** (cash withdrawal/kontantuttak, Norsk Tipping, gift cards, phone top-ups, postal services) are line type `non_grocery`. They stay in the till total, are excluded from grocery spend, and have no price history. Household products remain groceries.
- **Loyalty:** discounts printed on the receipt are line discounts. Cashback earned for later is ignored. **Bonus redeemed at the till is a receipt-level discount.**
- **Reconciliation:** never change extracted or entered values to make totals match. A mismatch is a flagged discrepancy in review. Saving anyway records an explicit, visible adjustment; the extracted values stay as they were.
- **Prices preserved per line:** regular price (before discount), discount, and actual amount paid.
- **Unmatched lines** are allowed. They count toward totals and spend but not toward price history. Mapping a line later only adds a price observation for that product. It doesn't change the receipt total and doesn't create a duplicate receipt.
- **Original receipt text** is stored permanently on every line and never overwritten by mapping, renaming or correction. The raw AI extraction is stored with the receipt.
- **Images:** a downscaled copy is kept for every receipt, with a per-receipt "Delete image" action. Backups include images by default, with an option to leave them out.
- **PDF:** in the MVP only if the chosen AI provider accepts PDFs directly. Otherwise PDF support moves to later; no PDF rendering library is added for the MVP.

#### 15.4 Products, stores, shopping list
- A **product** is the level you'd write on a shopping list ("Basmati rice"). You decide how fine-grained each product is (e.g. a separate "Basmati rice, India Gate"). Nothing is merged automatically. When an AI-read line has nothing similar in the catalogue, a product is created for it on save (AI name and category, shown as **New** in review and changeable). When something similar exists, AI and fuzzy matching only suggest.
- Product matching is **local**: exact alias, then fuzzy suggestion, then user confirmation. No separate AI calls for matching or categorising.
- **Auto-category order:** the AI-suggested category from the extraction call → a built-in English + Norwegian keyword table → *Other*. Your corrections stick to the product.
- Products with history can only be **archived**. Archived products disappear from search and list suggestions but stay visible and linked from historical receipts and price history. Products with no history can be deleted.
- **Stores:** one store per chain (branch names are receipt-name variants). Price history is therefore **chain-level**, a deliberate trade-off. Independent shops are each their own store. Store groups: **Supermarket, Asian, Other**, assignable per store. New stores are suggested from the receipt and only created once you confirm.
- **Shopping list:** every item is a product. Adding an unknown name creates a lightweight product (name + category, no price yet). Items have a free-text note. At the end, the list shows an **expected expense**: the sum of each item's last paid price (ticked items included); items with no price are left out, and it says how many were counted. Completed items stay visible until you explicitly clear them.
- **Price suggestion:** the cheapest **actual paid** unit price, offers included, among saved receipts in the last 60 days, shown with an **offer badge** when discounted. If there's nothing in the window, the most recent older price is shown and clearly marked outdated.

#### 15.5 AI
- **No provider is chosen in advance.** It is picked in Phase 5, behind a modular provider interface.
- **Key handling:** bring your own key, entered in Settings and stored only in on-device IndexedDB. It's never hardcoded, never committed and **never included in backups**. Settings shows a short note on the risks: page scripts could read it (mitigated by minimal dependencies, no third-party scripts, a strict CSP, no raw HTML rendering); someone with your unlocked device could read it; use a dedicated key with a spending cap and website-address restrictions where the provider supports them, and replace it if in doubt.
- **Cost first, privacy not required:** the goal is 0 kr. Free tiers and free accounts are preferred even if the provider may use requests for training; you've accepted that for receipt data. Volume is up to ~2–3 receipts/day.
- **Minimum conditions** (a provider failing any of them is ruled out):
  - Free tier, or failing that about ≤ 20 kr/month pay-as-you-go with a spending cap. No subscription.
  - Reads images, works directly from the browser, returns strict JSON.
- **Ranking** (on private real receipts across chains and Asian stores), weighted by financial impact, not just the share of corrected lines:
  1. Receipt total and date read exactly (near-mandatory).
  2. Money error: sum of absolute kroner errors in paid / discount / regular-price fields, plus missed or invented lines weighted by amount.
  3. Quantity and unit errors (they corrupt unit prices).
  4. Line-type errors (pant / non_grocery / product).
  5. Description and category quality (lowest weight).
  6. Speed as a tie-breaker. PDF support is a bonus.
- **Several providers:** you can set up more than one (e.g. Gemini and Claude), in priority order. The first is always used. If it fails (e.g. free-tier limit), the app offers one tap to retry with the next, then manual entry. It never falls back automatically, so a paid key is only charged when you choose.

#### 15.6 Repository and privacy
- Public GitHub repository. **Never commit** API keys, real receipt images or PDFs, backups, database files, or any other private user data.
- Real receipts for testing live in a git-ignored local folder (`private-fixtures/`). Committed tests use only hand-written fake data.
- `.gitignore` is set up in Phase 0. **A guard script also blocks** images, PDFs and `grocery-backup-*.json` outside `public/`. It runs as a pre-commit hook and as a CI check over all tracked files, which also catches files that were tracked earlier.

#### 15.7 Testing
- Backup and restore are tested **across fresh PWA installs**: export → delete the app → reinstall → restore → verify counts, totals and images. Not only inside an existing database.
