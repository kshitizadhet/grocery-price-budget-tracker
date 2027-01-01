<script lang="ts">
  import { liveQuery } from 'dexie';
  import type { Component } from 'svelte';
  import { historyOf } from '../db/catalog';
  import { db, type Product, type ShoppingItem } from '../db/schema';
  import { addNewToList, addToList, clearCompleted, removeItems, restoreItems, setDone, updateItem } from '../db/shopping';
  import { ago, today } from '../domain/dates';
  import { rankProducts } from '../domain/matching';
  import { formatNOK } from '../domain/money';
  import { expectedTotal, lastPaid, suggestPrice } from '../domain/pricing';
  import { formatUnitPrice } from '../domain/units';
  import Icon from '../ui/Icon.svelte';
  import NavBar from '../ui/NavBar.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import SwipeRow from '../ui/SwipeRow.svelte';
  import { showToast } from '../ui/toast.svelte';

  let { rest: _ }: { rest: string[] } = $props();

  // Each list product's saved lines, so prices update by themselves when a receipt is saved (DATA_MODEL §5).
  const list = liveQuery(async () => {
    const items = await db.shoppingItems.toArray();
    const ids = [...new Set(items.map((i) => i.productId))];
    const lines = await Promise.all(ids.map((id) => historyOf(id).toArray()));
    return { items, lines: new Map(ids.map((id, k) => [id, lines[k]])) };
  });
  const products = liveQuery(() => db.products.toArray());
  const categories = liveQuery(() => db.categories.orderBy('sortOrder').toArray());
  const stores = liveQuery(() => db.stores.toArray());
  const aliases = liveQuery(() => db.aliases.toArray());

  const productById = $derived(new Map(($products ?? []).map((p) => [p.id, p])));
  const storeName = $derived(new Map(($stores ?? []).map((s) => [s.id, s.name])));
  const todayIso = today();
  const price = (productId: string) => suggestPrice($list?.lines.get(productId) ?? [], todayIso);
  // No unit price (e.g. no weight on the receipt) but a price paid: show it, as it counts toward the expected expense.
  function noUnitPrice(productId: string) {
    const paid = lastPaid($list?.lines.get(productId) ?? []);
    return paid != null ? `Last paid ${formatNOK(paid)}` : 'No price yet';
  }

  // Grouped by category in the user's order; done items stay in their category, dimmed, at the bottom of it.
  const groups = $derived.by(() => {
    const items = $list?.items ?? [];
    const order = (a: ShoppingItem, b: ShoppingItem) => Number(a.done) - Number(b.done) || a.position - b.position;
    return ($categories ?? [])
      .map((c) => ({
        c,
        rows: items
          .filter((i) => i.categoryId === c.id)
          .sort(order)
          .flatMap((item) => (productById.has(item.productId) ? [{ item, p: productById.get(item.productId)! }] : [])),
      }))
      .filter((g) => g.rows.length);
  });
  // Whole trip, ticked items included: each product's last paid price (PRS §15, shopping list).
  const expected = $derived.by(() => {
    const ids = groups.flatMap((g) => g.rows.map((r) => r.p.id));
    return { ...expectedTotal(ids, (id) => $list?.lines.get(id) ?? []), count: ids.length };
  });
  const doneCount = $derived(($list?.items ?? []).filter((i) => i.done).length);
  const openIds = $derived(new Set(($list?.items ?? []).filter((i) => !i.done).map((i) => i.productId)));

  // Quick add: search as you type; Return adds exactly what was typed.
  let input: HTMLInputElement;
  let query = $state('');
  const q = $derived(query.trim());
  const candidates = $derived(($products ?? []).filter((p) => !p.archived));
  const matches = $derived(q ? rankProducts(q, candidates, $aliases ?? []) : []);
  const exact = $derived(candidates.find((p) => !p.brand && p.name.toLocaleLowerCase('nb') === q.toLocaleLowerCase('nb')));
  function after() {
    query = '';
    input.focus(); // keep the keyboard up for the next item
  }
  function add(p: Product) {
    after();
    addToList(p.id);
  }
  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!q) return input.blur();
    const name = q;
    after();
    if (exact) addToList(exact.id);
    else addNewToList(name);
  }

  async function remove(item: ShoppingItem) {
    const gone = await removeItems([item.id]);
    showToast(`${productById.get(item.productId)?.name ?? 'Item'} removed`, { label: 'Undo', run: () => restoreItems(gone) }, 8000);
  }
  async function clear() {
    const gone = await clearCompleted();
    showToast(`${gone.length} ${gone.length === 1 ? 'item' : 'items'} cleared`, { label: 'Undo', run: () => restoreItems(gone) }, 8000);
  }

  // One sheet per item: note, category, and the product's price history. Loaded on first tap: not part of the shell.
  let History = $state<Component<{ productId: string }>>();
  let editing = $state<ShoppingItem | null>(null);
  const editingProduct = $derived(editing && productById.get(editing.productId));
  let sheetOpen = $state(false);
  let note = $state('');
  let categoryId = $state('');
  async function openItem(item: ShoppingItem) {
    History ??= (await import('./PriceHistory.svelte')).default;
    editing = item;
    note = item.note;
    categoryId = item.categoryId;
    sheetOpen = true;
  }
  function saveItem() {
    if (editing) updateItem(editing.id, { note, categoryId });
    sheetOpen = false;
  }
  function removeEditing() {
    const item = editing!;
    sheetOpen = false;
    remove(item);
  }
</script>

{#snippet priceLine(p: Product, s: ReturnType<typeof price>)}
  {#if !s}
    <span class="price none">{noUnitPrice(p.id)}</span>
  {:else if s.stale}
    <span class="price stale">Last seen {ago(s.date, todayIso)} · {formatUnitPrice(s.unitPrice, p.compareBy)} · {storeName.get(s.storeId) ?? '…'}</span>
  {:else}
    <span class="price">
      <strong>{formatUnitPrice(s.unitPrice, p.compareBy)}</strong>{#if s.isDiscounted}<span class="badge offer">Offer</span>{/if}
      · {storeName.get(s.storeId) ?? '…'} · {ago(s.date, todayIso)}
    </span>
  {/if}
{/snippet}

<NavBar title="List">
  {#snippet right()}
    {#if doneCount}<button class="link" onclick={clear}>Clear Completed</button>{/if}
  {/snippet}
</NavBar>

<form class="group" onsubmit={submit}>
  <label class="field add">
    <span class="plus" aria-hidden="true"><Icon name="plus" size={20} stroke={2.2} /></span>
    <span class="sr">Add an item</span>
    <input bind:this={input} bind:value={query} placeholder="Add item" autocomplete="off" autocorrect="off" enterkeyhint="done" />
  </label>
  {#each matches as p (p.id)}
    <button type="button" class="row action" onclick={() => add(p)}>
      <span class="grow">{p.brand ? `${p.name}, ${p.brand}` : p.name}</span>
      {#if openIds.has(p.id)}<span class="end sub">On list</span>{/if}
    </button>
  {/each}
  {#if q && !exact}
    <button type="submit" class="row action">Add “{q}” as a new product</button>
  {/if}
</form>

{#if $list && !$list.items.length && !q}
  <p class="empty">Your list is empty. Type above to add what you need; prices come from your saved receipts.</p>
{/if}

{#each groups as g (g.c.id)}
  <p class="group-label"><span>{g.c.icon} {g.c.name}</span></p>
  <div class="group">
    {#each g.rows as { item, p } (item.id)}
        <SwipeRow ondelete={() => remove(item)}>
          <div class={['row', 'item', item.done && 'done']}>
            <button class="check" role="checkbox" aria-checked={item.done} aria-label={p.name} onclick={() => setDone(item.id, !item.done)}>
              <span class="ring">{#if item.done}<Icon name="check" size={14} stroke={3} />{/if}</span>
            </button>
            <button class="grow open" onclick={() => openItem(item)}>
              <span class="name">{p.brand ? `${p.name}, ${p.brand}` : p.name}</span>
              {#if item.note}<span class="note">{item.note}</span>{/if}
              {@render priceLine(p, price(p.id))}
            </button>
          </div>
        </SwipeRow>
    {/each}
  </div>
{/each}

{#if expected.count}
  <div class="group">
    <div class="row"><span class="grow">Expected expense</span><strong class="end num total">{expected.priced ? formatNOK(expected.total) : '–'}</strong></div>
  </div>
  <p class="group-note">
    {#if !expected.priced}No prices yet: they come from your saved receipts.
    {:else}Based on the last price paid for {expected.priced === expected.count ? (expected.count === 1 ? 'the item' : `all ${expected.count} items`) : `${expected.priced} of ${expected.count} items`}.{/if}
  </p>
{/if}

{#if editing && History}
  <Sheet bind:open={sheetOpen} title={editingProduct?.name ?? 'Item'} action={{ label: 'Done', run: saveItem }} onclosed={() => (editing = null)}>
    <div class="group">
      <label class="field"><span>Note</span><input bind:value={note} placeholder="e.g. 2 kg" autocomplete="off" /></label>
      <label class="field">
        <span>Category</span>
        <select bind:value={categoryId}>
          {#each $categories ?? [] as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
        </select>
      </label>
    </div>
    <History productId={editing.productId} />
    <div class="group">
      <a class="row chev" href="#/more/products/{editing.productId}"><span class="grow">Product Details</span></a>
    </div>
    <div class="group"><button class="row destructive" onclick={removeEditing}>Remove from List</button></div>
  </Sheet>
{/if}

<style>
  .add { gap: 8px; }
  .add input { text-align: left; }
  .plus { display: grid; place-items: center; color: var(--accent); }
  .empty { margin: 0 32px 24px; color: var(--text-2); font-size: var(--fs-sub); }

  /* Separators start at the item text, as in Reminders, instead of on the swipe wrapper. */
  .group > :global(.swipe + .swipe) { margin-left: 0; border-top: 0 !important; }
  :global(.swipe + .swipe) .open { border-top: 0.5px solid var(--separator); }

  /* The row itself is the layout; its two buttons are the tap targets. */
  .item { margin-left: 0; width: 100%; padding: 0 16px 0 0; gap: 0; }
  .check { flex: none; display: grid; place-items: center; width: 52px; align-self: stretch; min-height: 44px; border: 0; background: none; padding: 0; }
  .ring {
    display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%;
    border: 1.5px solid var(--text-3); color: #fff; transition: background-color 0.15s, border-color 0.15s;
  }
  .done .ring { background: var(--accent); border-color: var(--accent); }
  .check:active .ring { transform: scale(0.9); }
  .open { display: flex; flex-direction: column; gap: 2px; padding: 10px 0; border: 0; background: none; text-align: left; }
  .name { overflow-wrap: anywhere; }
  .note { font-size: var(--fs-sub); color: var(--text-2); }
  .price { font-size: var(--fs-sub); color: var(--text-2); font-variant-numeric: tabular-nums; }
  .price strong { color: var(--text); font-weight: 600; }
  .price.none, .price.stale { color: var(--text-3); }
  .done .name, .done .note, .done .price, .done .price strong { color: var(--text-3); }
  .badge { margin-left: 4px; }
  .total { color: var(--text); font-weight: 600; }
</style>
