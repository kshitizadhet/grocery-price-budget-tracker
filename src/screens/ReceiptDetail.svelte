<script lang="ts">
  import { liveQuery } from 'dexie';
  import { deleteReceipt, restoreReceipt } from '../db/receipts';
  import { db } from '../db/schema';
  import { formatDay } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { go } from '../router';
  import LineRow from '../ui/LineRow.svelte';
  import { showToast } from '../ui/toast.svelte';

  let { id }: { id: string } = $props();

  const receipt = liveQuery(() => db.receipts.get(id));
  const lines = liveQuery(() => db.lineItems.where('receiptId').equals(id).sortBy('position'));
  const stores = liveQuery(() => db.stores.toArray());
  const products = liveQuery(() => db.products.toArray());

  const r = $derived($receipt);
  const store = $derived($stores?.find((s) => s.id === $receipt?.storeId));
  const productById = $derived(new Map(($products ?? []).map((p) => [p.id, p])));
  const unmatched = $derived(($lines ?? []).filter((l) => l.kind === 'product' && !l.productId).length);

  async function remove() {
    if (!confirm('Delete this receipt? Its prices are removed from price history.')) return;
    const deleted = await deleteReceipt(id);
    go('receipts');
    if (deleted) showToast('Receipt deleted', { label: 'Undo', run: () => restoreReceipt(deleted) });
  }
</script>

<a class="back" href="#/receipts">‹ Receipts</a>

{#if $receipt === undefined && $lines !== undefined}
  <h1 class="title">Not found</h1>
  <p class="note">This receipt no longer exists.</p>
{:else if r}
  <h1 class="title">{store?.name ?? '…'}</h1>
  <p class="date">{formatDay(r.date)}</p>

  <div class="group">
    <div class="row"><span class="grow">Till total</span><span class="end">{formatNOK(r.totalPaid)}</span></div>
    {#if r.pantPaid}<div class="row"><span class="grow">Pant paid</span><span class="end">−{formatNOK(r.pantPaid)}</span></div>{/if}
    {#if r.pantReturned}<div class="row"><span class="grow">Pant returned</span><span class="end">+{formatNOK(r.pantReturned)}</span></div>{/if}
    {#if r.nonGrocery}<div class="row"><span class="grow">Not groceries</span><span class="end">−{formatNOK(r.nonGrocery)}</span></div>{/if}
    <div class="row total"><span class="grow">Grocery spend</span><span class="end">{formatNOK(r.grocerySpend)}</span></div>
  </div>
  {#if r.receiptDiscount || r.adjustment}
    <p class="note">
      {#if r.receiptDiscount}Includes a receipt discount of {formatNOK(r.receiptDiscount)}.{/if}
      {#if r.adjustment}Includes a recorded adjustment of {formatNOK(r.adjustment)}.{/if}
    </p>
  {/if}

  <p class="group-label">
    {$lines?.length ?? 0} lines {#if unmatched}<span class="badge warn">{unmatched} unmatched</span>{/if}
  </p>
  <div class="group">
    {#each $lines ?? [] as line (line.id)}
      <LineRow {line} product={line.productId ? productById.get(line.productId) : undefined} />
    {/each}
  </div>
  {#if unmatched}<p class="note">Tap Edit to match unmatched lines to products. The total stays the same.</p>{/if}

  <div class="actions">
    <a class="btn secondary" href="#/receipts/{id}/edit">Edit</a>
    <button class="btn danger" onclick={remove}>Delete</button>
  </div>
{/if}

<style>
  .back { display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px; color: var(--accent); text-decoration: none; }
  .date { margin: 2px 16px 20px; color: var(--text-2); }
  .total { font-weight: 600; }
  .note { margin: -12px 32px 20px; font-size: 13px; color: var(--text-2); }
  .group-label .badge { margin-left: 6px; text-transform: none; letter-spacing: 0; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0 16px; }
</style>
