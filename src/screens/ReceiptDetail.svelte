<script lang="ts">
  import { liveQuery } from 'dexie';
  import type { Component } from 'svelte';
  import { deleteReceipt, restoreReceipt } from '../db/receipts';
  import { db, type Product } from '../db/schema';
  import { formatDay } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { go } from '../router';
  import LineRow from '../ui/LineRow.svelte';
  import NavBar from '../ui/NavBar.svelte';
  import Photo from '../ui/Photo.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { showToast } from '../ui/toast.svelte';

  let { id }: { id: string } = $props();

  const receipt = liveQuery(() => db.receipts.get(id));
  const lines = liveQuery(() => db.lineItems.where('receiptId').equals(id).sortBy('position'));
  const stores = liveQuery(() => db.stores.toArray());
  const products = liveQuery(() => db.products.toArray());
  const image = liveQuery(async () => {
    const imageId = (await db.receipts.get(id))?.imageId;
    return imageId ? db.images.get(imageId) : undefined;
  });
  let photoOpen = $state(false);

  const r = $derived($receipt);
  const store = $derived($stores?.find((s) => s.id === r?.storeId));
  const productById = $derived(new Map(($products ?? []).map((p) => [p.id, p])));
  const unmatched = $derived(($lines ?? []).filter((l) => l.kind === 'product' && !l.productId).length);
  // Only explain the grocery spend when it differs from what was charged.
  const breakdown = $derived(!!r && r.grocerySpend !== r.totalPaid);

  // A product's price history, from any of its lines. Loaded on first tap: it isn't part of the app shell.
  let History = $state<Component<{ productId: string }>>();
  let historyOf = $state<Product | null>(null);
  let historyOpen = $state(false);
  async function showHistory(productId: string) {
    const p = productById.get(productId);
    if (!p) return;
    History ??= (await import('./PriceHistory.svelte')).default;
    historyOf = p;
    historyOpen = true;
  }

  // Undo instead of "are you sure?": deleting is reversible for a while.
  async function remove() {
    const deleted = await deleteReceipt(id);
    go('receipts');
    if (deleted) showToast('Receipt deleted', { label: 'Undo', run: () => restoreReceipt(deleted) }, 8000);
  }
</script>

<NavBar title={store?.name ?? ' '} back={{ href: '#/receipts', label: 'Receipts' }}>
  {#snippet right()}<a class="link edit" href="#/receipts/{id}/edit">Edit</a>{/snippet}
</NavBar>

{#if r === undefined && $lines !== undefined}
  <p class="gone">This receipt was deleted.</p>
{:else if r}
  <section class="summary">
    <div class="hero">{formatNOK(r.grocerySpend)}</div>
    <p>Grocery spend · {formatDay(r.date)}</p>
  </section>

  {#if breakdown}
    <div class="group">
      <div class="row"><span class="grow">Charged at the till</span><span class="end">{formatNOK(r.totalPaid)}</span></div>
      {#if r.pantPaid}<div class="row"><span class="grow">Pant paid</span><span class="end">−{formatNOK(r.pantPaid)}</span></div>{/if}
      {#if r.pantReturned}<div class="row"><span class="grow">Pant returned</span><span class="end">+{formatNOK(r.pantReturned)}</span></div>{/if}
      {#if r.nonGrocery}<div class="row"><span class="grow">Not groceries</span><span class="end">−{formatNOK(r.nonGrocery)}</span></div>{/if}
    </div>
  {/if}

  <p class="group-label">
    <span>{$lines?.length ?? 0} {$lines?.length === 1 ? 'line' : 'lines'}</span>
    {#if unmatched}<span class="badge warn">{unmatched} not matched to a product</span>{/if}
  </p>
  <div class="group">
    {#each $lines ?? [] as line (line.id)}
      <LineRow {line} product={line.productId ? productById.get(line.productId) : undefined} onclick={line.productId ? () => showHistory(line.productId!) : undefined} />
    {/each}
  </div>
  {#if r.receiptDiscount || r.adjustment || unmatched}
    <p class="group-note">
      {#if r.receiptDiscount}Includes a receipt discount of {formatNOK(r.receiptDiscount)}.{/if}
      {#if r.adjustment}Includes an adjustment of {formatNOK(r.adjustment)} you recorded.{/if}
      {#if unmatched}Unmatched lines count toward spending but not price history. Tap Edit to match them.{/if}
    </p>
  {/if}

  {#if $image}
    <div class="group">
      <button class="row chev" onclick={() => (photoOpen = true)}><span class="grow">Receipt {$image.mime === 'application/pdf' ? 'PDF' : 'Photo'}</span></button>
    </div>
  {/if}

  <div class="group">
    <button class="row destructive" onclick={remove}>Delete Receipt</button>
  </div>
{/if}

{#if $image}<Photo blob={$image.blob} bind:open={photoOpen} />{/if}

{#if historyOf && History}
  <Sheet bind:open={historyOpen} title={historyOf.name} close="Done" onclosed={() => (historyOf = null)}>
    <History productId={historyOf.id} />
    <div class="group"><a class="row chev" href="#/more/products/{historyOf.id}"><span class="grow">Product Details</span></a></div>
  </Sheet>
{/if}

<style>
  .edit { display: inline-flex; align-items: center; text-decoration: none; }
  .summary { padding: 0 16px 24px; }
  .summary p { margin: 6px 0 0; color: var(--text-2); font-size: var(--fs-sub); }
  .gone { padding: 0 16px; color: var(--text-2); }
</style>
