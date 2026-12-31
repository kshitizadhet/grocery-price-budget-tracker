<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, type LineItem, type Product } from '../db/schema';
  import { ago } from '../domain/dates';
  import { rankProducts } from '../domain/matching';
  import { formatNOK } from '../domain/money';
  import { formatUnitPrice } from '../domain/units';
  import NavBar from '../ui/NavBar.svelte';

  const products = liveQuery(() => db.products.toArray());
  const categories = liveQuery(() => db.categories.orderBy('sortOrder').toArray());
  const aliases = liveQuery(() => db.aliases.toArray());
  // Every product line, oldest first, so the last one seen per product is its latest price.
  const lines = liveQuery(() => db.lineItems.orderBy('[productId+date]').toArray());

  let query = $state('');
  const latest = $derived.by(() => {
    const out = new Map<string, LineItem>();
    for (const l of $lines ?? []) if (l.kind === 'product' && l.productId) out.set(l.productId, l);
    return out;
  });
  const all = $derived([...($products ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'nb')));
  const found = $derived(query.trim() ? rankProducts(query, all, $aliases ?? [], 30) : null);
  const groups = $derived(
    ($categories ?? [])
      .map((c) => ({ c, list: all.filter((p) => !p.archived && p.categoryId === c.id) }))
      .filter((g) => g.list.length),
  );
  const archived = $derived(all.filter((p) => p.archived));
</script>

{#snippet item(p: Product, l: LineItem | undefined)}
  <a class={['row chev', p.archived && 'dim']} href="#/more/products/{p.id}">
    <div class="grow">
      {p.name}
      <div class="sub">{[p.brand, l && ago(l.date)].filter(Boolean).join(' · ') || 'No price yet'}</div>
    </div>
    {#if l}<div class="end">{l.unitPrice != null ? formatUnitPrice(l.unitPrice, p.compareBy) : formatNOK(l.paid)}</div>{/if}
  </a>
{/snippet}

<NavBar title="Products" back={{ href: '#/more', label: 'More' }} />

{#if $products?.length === 0}
  <p class="empty">No products yet. They're created when you match a receipt line to a product.</p>
{:else if $products}
  <div class="group">
    <label class="field search">
      <span class="sr">Search products</span>
      <input type="search" placeholder="Search" bind:value={query} autocomplete="off" />
    </label>
  </div>

  {#if found}
    {#if found.length}
      <div class="group">{#each found as p (p.id)}{@render item(p, latest.get(p.id))}{/each}</div>
    {:else}
      <p class="empty">No products match “{query.trim()}”.</p>
    {/if}
  {:else}
    {#each groups as g (g.c.id)}
      <p class="group-label"><span>{g.c.icon} {g.c.name}</span></p>
      <div class="group">{#each g.list as p (p.id)}{@render item(p, latest.get(p.id))}{/each}</div>
    {/each}
    {#if archived.length}
      <p class="group-label"><span>Archived</span></p>
      <div class="group">{#each archived as p (p.id)}{@render item(p, latest.get(p.id))}{/each}</div>
    {/if}
  {/if}
{/if}

<style>
  .search > input { text-align: left; }
  .empty { margin: 0 32px 24px; color: var(--text-2); font-size: var(--fs-sub); }
  .dim { color: var(--text-2); }
</style>
