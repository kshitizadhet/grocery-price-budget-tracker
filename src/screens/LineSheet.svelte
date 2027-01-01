<script lang="ts">
  import { liveQuery } from 'dexie';
  import type { LineHint } from '../ai/validate';
  import type { NewProduct } from '../db/receipts';
  import { createProduct } from '../db/catalog';
  import type { LineDraft } from '../db/receipts';
  import { db, type Product } from '../db/schema';
  import { guessCategory, rankProducts } from '../domain/matching';
  import { formatNOK } from '../domain/money';
  import { LINE_KINDS, type LineKind } from '../domain/receipt';
  import { formatUnitPrice, parseAmount, toMeasure, unitPrice, type CompareBy, type InputUnit, type Measure } from '../domain/units';
  import { KIND_LABEL } from '../ui/LineRow.svelte';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import Sheet from '../ui/Sheet.svelte';

  let { line, products, hint, pendingNew, onsave, ondelete, onclose }: {
    line: LineDraft | null;
    products: Product[];
    hint?: LineHint; // from an AI-read line: pre-fills the search and the new product's category
    pendingNew?: NewProduct; // a product to be created on save for this line
    onsave: (l: LineDraft, keepNew: boolean) => void;
    ondelete?: () => void;
    onclose: () => void;
  } = $props();

  let open = $state(true);

  const num = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 3, useGrouping: false });
  const UNITS: InputUnit[] = ['kg', 'g', 'l', 'dl', 'ml', 'stk'];

  // Show a stored total measure as "quantity × size" again.
  function splitMeasure(m: Measure | null, q: number | null): { text: string; unit: InputUnit } {
    if (!m) return { text: '', unit: 'kg' };
    const per = m.amount / (q ?? 1);
    if (m.unit === 'item') return { text: num.format(per), unit: 'stk' };
    const big = per >= 1000;
    return { text: num.format(big ? per / 1000 : per), unit: m.unit === 'g' ? (big ? 'kg' : 'g') : big ? 'l' : 'ml' };
  }

  // svelte-ignore state_referenced_locally
  const init = line;
  const initSize = splitMeasure(init?.measure ?? null, init?.quantity ?? null);
  let kind = $state<LineKind>(init?.kind ?? 'product');
  // svelte-ignore state_referenced_locally
  let keepNew = $state(!!pendingNew);
  let productId = $state<string | null>(init?.productId ?? null);
  let price = $state<number | null>(init ? (init.kind === 'pant_return' ? -init.originalAmount : init.originalAmount) : null);
  let discount = $state<number | null>(init?.lineDiscount || null);
  let qtyText = $state(init?.quantity != null ? num.format(init.quantity) : '');
  let sizeText = $state(initSize.text);
  let unit = $state<InputUnit>(initSize.unit);

  const qty = $derived(qtyText.trim() ? parseAmount(qtyText) : null);
  const size = $derived(sizeText.trim() ? parseAmount(sizeText) : null);
  const qtyBad = $derived(qtyText.trim() !== '' && qty == null);
  const sizeBad = $derived(sizeText.trim() !== '' && size == null);
  const discountBad = $derived(discount != null && (discount < 0 || (price != null && price >= 0 && discount > price)));

  const built = $derived.by((): LineDraft | null => {
    if (price == null || qtyBad || sizeBad || discountBad) return null;
    const originalAmount = kind === 'pant_return' ? -Math.abs(price) : price;
    const lineDiscount = kind === 'pant_return' ? 0 : (discount ?? 0);
    return {
      id: init?.id,
      kind,
      rawText: init?.rawText ?? '',
      productId: kind === 'product' ? productId : null,
      quantity: qty,
      measure: size != null ? toMeasure(size * (qty ?? 1), unit) : null,
      receiptUnitPrice: init?.receiptUnitPrice ?? null,
      originalAmount,
      lineDiscount,
      paid: originalAmount - lineDiscount,
    };
  });

  const product = $derived(products.find((p) => p.id === productId));
  const preview = $derived.by(() => {
    if (!built || !product || kind !== 'product') return '';
    const p = unitPrice(built, product);
    if (p != null) return `= ${formatUnitPrice(p, product.compareBy)}`;
    return product.compareBy === 'item' ? 'Add a quantity to see the price per item' : 'Add the size or weight to see a unit price';
  });

  // Product search / create
  // svelte-ignore state_referenced_locally
  let query = $state(!productId && hint ? hint.name : '');
  let creating = $state(false);
  let newCategory = $state('other');
  let newCompare = $state<CompareBy>('item');
  const categories = liveQuery(() => db.categories.orderBy('sortOrder').toArray());
  const aliases = liveQuery(() => db.aliases.toArray());
  const q = $derived(query.trim().toLocaleLowerCase('nb'));
  // Fuzzy, and also by the receipt texts each product is known by: "letmelk" or "TINE LETT" find Lettmelk.
  const ranked = $derived(rankProducts(query, products, $aliases ?? []));
  // The fuzzy candidate for the receipt text comes first, for one-tap confirmation (DATA_MODEL §7).
  const suggested = $derived(products.find((p) => p.id === hint?.productId && !p.archived));
  const matches = $derived(suggested && !ranked.includes(suggested) ? [suggested, ...ranked.slice(0, 5)] : ranked);
  const exactMatch = $derived(matches.some((p) => p.name.toLocaleLowerCase('nb') === q));

  function startCreate() {
    creating = true;
    // a suggestion: the picker below can change it
    newCategory = hint && query.trim() === hint.name ? hint.categoryId : guessCategory(query);
    newCompare = ['kg', 'g'].includes(unit) && size ? 'weight' : ['l', 'dl', 'ml'].includes(unit) && size ? 'volume' : 'item';
  }
  async function create() {
    // The guess is a built-in category id; if that category was deleted, fall back to Other.
    const category = ($categories ?? []).some((c) => c.id === newCategory) ? newCategory : 'other';
    const p = await createProduct(query, category, newCompare);
    productId = p.id;
    creating = false;
    query = '';
  }
  function done() {
    if (!built) return;
    onsave(built, keepNew && kind === 'product' && !built.productId);
    open = false;
  }
  const compareLabels: [CompareBy, string][] = [['weight', 'Per kg'], ['volume', 'Per litre'], ['item', 'Per item']];
</script>

<Sheet bind:open onclosed={onclose} title={init ? 'Edit Line' : 'Add Line'} action={{ label: 'Done', disabled: !built, run: done }}>
  {#if init?.rawText}
    <p class="raw">On receipt: <code>{init.rawText}</code></p>
  {/if}

  <div class="group">
    <label class="field" for="kind">
      <span>Type</span>
      <select id="kind" bind:value={kind}>
        {#each LINE_KINDS as k}<option value={k}>{KIND_LABEL[k]}</option>{/each}
      </select>
    </label>
  </div>

  {#if kind === 'product'}
    <p class="group-label">Product</p>
    <div class="group">
      {#if product}
        <div class="row">
          <div class="grow">{product.name}</div>
          <button class="link" onclick={() => (productId = null)}>Change</button>
        </div>
      {:else if keepNew && pendingNew}
        <div class="row">
          <div class="grow">{pendingNew.name} <span class="badge">New</span></div>
          <button class="link" onclick={() => (keepNew = false)}>Change</button>
        </div>
      {:else}
        <label class="field search" for="product-search">
          <span class="sr">Search products</span>
          <input id="product-search" placeholder="Search or create a product" bind:value={query} autocomplete="off" oninput={() => (creating = false)} />
        </label>
        {#each matches as p (p.id)}
          <button class="row" onclick={() => { productId = p.id; query = ''; }}>{p.name}</button>
        {/each}
        {#if q && !exactMatch && !creating}
          <button class="row action" onclick={startCreate}>Create “{query.trim()}”</button>
        {/if}
        {#if creating}
          <label class="field" for="new-cat">
            <span>Category</span>
            <select id="new-cat" bind:value={newCategory}>
              {#each $categories ?? [] as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
            </select>
          </label>
          <div class="row">
            <span class="grow">Compare</span>
            <div class="segmented compact" role="group" aria-label="Compare price">
              {#each compareLabels as [value, label]}
                <button aria-pressed={newCompare === value} onclick={() => (newCompare = value)}>{label}</button>
              {/each}
            </div>
          </div>
          <button class="row action" onclick={create}>Create Product</button>
        {/if}
      {/if}
    </div>
    {#if keepNew && pendingNew && !product}<p class="group-note">This product is added to your catalogue when you save the receipt.</p>
    {:else if !product && !q}<p class="group-note">Optional. You can leave it unmatched and match it later.</p>{/if}
  {/if}

  {#if kind === 'product' || kind === 'other'}
    <p class="group-label">Amount</p>
    <div class="group">
      <!-- size first: the unit picker belongs to it, so "300 g" isn't typed into the count by mistake -->
      <div class="field">
        <label for="size">{qty != null && qty > 1 ? 'Size each' : 'Size / weight'}</label>
        <input id="size" inputmode="decimal" placeholder="e.g. 0,512" bind:value={sizeText} aria-invalid={sizeBad} class="num" />
        <select bind:value={unit} aria-label="Unit" class="unit">
          {#each UNITS as u}<option value={u}>{u}</option>{/each}
        </select>
      </div>
      <label class="field" for="qty">
        <span>Number of packs</span>
        <input id="qty" inputmode="decimal" placeholder="1" bind:value={qtyText} aria-invalid={qtyBad} class="num" />
      </label>
    </div>
    {#if qtyBad || sizeBad}<p class="error" role="alert">Use a number above 0, e.g. 2 or 0,512</p>{/if}
  {/if}

  <p class="group-label">Price</p>
  <div class="group">
    <MoneyInput id="price" label={kind === 'pant_return' ? 'Returned' : 'Price'} bind:value={price} />
    {#if kind !== 'pant_return'}
      <MoneyInput id="discount" label="Discount" placeholder="0,00" bind:value={discount} />
      {#if discount}<div class="field paid"><span>Paid</span><output class="num">{built ? formatNOK(built.paid) : '–'}</output></div>{/if}
    {/if}
  </div>
  {#if discountBad}<p class="error" role="alert">The discount is larger than the price.</p>{/if}
  {#if preview}<p class="preview num">{preview}</p>{/if}

  {#if ondelete}
    <div class="group">
      <button class="row destructive" onclick={() => { ondelete?.(); open = false; }}>Delete Line</button>
    </div>
  {/if}
</Sheet>

<style>
  .raw { margin: 0 32px 12px; font-size: var(--fs-foot); color: var(--text-2); }
  code { font-family: ui-monospace, Menlo, monospace; color: var(--text); }
  .search > input { text-align: left; }
  .field .unit { flex: none; width: auto; direction: ltr; padding-left: 2px; color: var(--accent); }
  .paid output { flex: 1; text-align: right; font-weight: 600; }
  .preview { margin: -16px 32px 24px; color: var(--accent); font-size: var(--fs-sub); font-weight: 500; }
  .compact { margin: 0; flex: none; }
  .compact button { padding: 4px 10px; }
</style>
