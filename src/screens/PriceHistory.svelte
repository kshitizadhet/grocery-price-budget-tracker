<script lang="ts">
  import { liveQuery } from 'dexie';
  import { historyOf } from '../db/catalog';
  import { db, type LineItem } from '../db/schema';
  import { ago, formatDay } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { formatAmount, formatUnitPrice, PER } from '../domain/units';
  import PriceChart from '../ui/PriceChart.svelte';

  // A product's price observations (its saved receipt lines): latest per store, a chart, and every purchase.
  let { productId }: { productId: string } = $props();

  const lines = liveQuery(() => historyOf(productId).toArray()); // oldest first
  const product = liveQuery(() => db.products.get(productId));
  const stores = liveQuery(() => db.stores.toArray());
  const storeName = $derived(new Map(($stores ?? []).map((s) => [s.id, s.name])));

  const obs = $derived(($lines ?? []).filter((l) => l.kind === 'product'));
  const newest = $derived([...obs].reverse());
  // Cheapest first; lines without a unit price (size unknown) go last.
  const latest = $derived.by(() => {
    const byStore = new Map<string, LineItem>();
    for (const l of newest) if (!byStore.has(l.storeId)) byStore.set(l.storeId, l);
    return [...byStore.values()].sort((a, b) => (a.unitPrice ?? Infinity) - (b.unitPrice ?? Infinity));
  });
  const points = $derived(obs.filter((l) => l.unitPrice != null).map((l) => ({ date: l.date, value: l.unitPrice!, offer: l.lineDiscount > 0 })));
  const p = $derived($product);
  const per = (v: number) => (p ? formatUnitPrice(v, p.compareBy) : formatNOK(v));
  const noUnitPrice = $derived(!!p && p.compareBy !== 'item' && !p.packSize && obs.some((l) => l.unitPrice == null));
</script>

{#if $lines && !obs.length}
  <p class="empty">No prices yet. Prices are added each time this product is on a saved receipt.</p>
{:else if $lines}
  <p class="group-label"><span>Latest at each store</span></p>
  <div class="group">
    {#each latest as l (l.id)}
      <div class="row">
        <div class="grow">
          {storeName.get(l.storeId) ?? '…'}
          {#if l.lineDiscount > 0}<span class="badge offer">Offer</span>{/if}
          <div class="sub">{ago(l.date)}</div>
        </div>
        <div class="end">{l.unitPrice != null ? per(l.unitPrice) : formatNOK(l.paid)}</div>
      </div>
    {/each}
  </div>
  {#if noUnitPrice}
    <p class="group-note">Some purchases have no price per {PER[p!.compareBy]} because the size wasn't recorded. Add a pack size to the product to work it out.</p>
  {/if}

  {#if points.length > 1}
    <div class="group"><PriceChart {points} format={per} /></div>
  {/if}

  <p class="group-label"><span>All purchases</span><span>{obs.length}</span></p>
  <div class="group">
    {#each newest as l (l.id)}
      <a class="row chev" href="#/receipts/{l.receiptId}">
        <div class="grow">
          {storeName.get(l.storeId) ?? '…'}
          {#if l.lineDiscount > 0}<span class="badge offer">−{formatNOK(l.lineDiscount)}</span>{/if}
          <div class="sub">{[formatDay(l.date), formatAmount(l.quantity, l.measure)].filter(Boolean).join(' · ')}</div>
        </div>
        <div class="end">
          {formatNOK(l.paid)}
          {#if l.lineDiscount > 0}<div class="sub"><s>{formatNOK(l.originalAmount)}</s></div>
          {:else if l.unitPrice != null}<div class="sub">{per(l.unitPrice)}</div>{/if}
        </div>
      </a>
    {/each}
  </div>
{/if}

<style>
  .empty { margin: 0 32px 24px; color: var(--text-2); font-size: var(--fs-sub); }
  .badge { margin-left: 4px; }
</style>
