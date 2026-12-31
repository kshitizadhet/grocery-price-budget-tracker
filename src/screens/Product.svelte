<script lang="ts">
  import { liveQuery } from 'dexie';
  import { CatalogError, deleteProduct, historyOf, restoreProduct, updateProduct, type ProductEdit } from '../db/catalog';
  import { db } from '../db/schema';
  import { formatMeasure, parseAmount, toMeasure, type CompareBy, type InputUnit, type Measure } from '../domain/units';
  import { go } from '../router';
  import NavBar from '../ui/NavBar.svelte';
  import { showToast } from '../ui/toast.svelte';
  import PriceHistory from './PriceHistory.svelte';

  let { id }: { id: string } = $props();

  const product = liveQuery(() => db.products.get(id));
  const categories = liveQuery(() => db.categories.orderBy('sortOrder').toArray());
  const aliases = liveQuery(() => db.aliases.where('productId').equals(id).toArray());
  const stores = liveQuery(() => db.stores.toArray());
  const purchases = liveQuery(() => historyOf(id).count());
  const p = $derived($product);
  const storeName = $derived(new Map(($stores ?? []).map((s) => [s.id, s.name])));

  // Each field saves when it's changed, like iOS Settings. A refused change puts the field back.
  async function save(edit: ProductEdit, field?: HTMLInputElement, was = '') {
    try {
      await updateProduct(id, edit);
    } catch (e) {
      if (field) field.value = was;
      showToast(e instanceof CatalogError ? e.message : "Couldn't save the change");
    }
  }

  const compareLabels: [CompareBy, string][] = [['weight', 'Per kg'], ['volume', 'Per litre'], ['item', 'Per item']];
  const PACK_UNITS: Record<CompareBy, InputUnit[]> = { weight: ['kg', 'g'], volume: ['l', 'dl', 'ml'], item: [] };
  // A pack size only shows in the unit family being compared; "5 kg" → ["5", "kg"].
  const packParts = (m: Measure | null, by: CompareBy): [string, InputUnit] => {
    const fallback = PACK_UNITS[by][0] ?? 'kg';
    if (!m || (by === 'weight' ? m.unit !== 'g' : m.unit !== 'ml')) return ['', fallback];
    const [n, u] = formatMeasure(m).split(' ');
    return [n, u as InputUnit];
  };
  const pack = $derived(p ? packParts(p.packSize, p.compareBy) : ['', 'kg']);
  let sizeInput = $state<HTMLInputElement>();
  let unitSelect = $state<HTMLSelectElement>();
  function savePack() {
    if (!p || !sizeInput || !unitSelect) return;
    const text = sizeInput.value.trim();
    if (!text) return save({ packSize: null });
    const n = parseAmount(text);
    const m = n == null ? null : toMeasure(n, unitSelect.value as InputUnit);
    if (!m) {
      sizeInput.value = packParts(p.packSize, p.compareBy)[0];
      return showToast('Use a number above 0, e.g. 5 or 0,5');
    }
    save({ packSize: m });
  }

  async function remove() {
    try {
      const deleted = await deleteProduct(id);
      go('more/products');
      if (deleted) showToast(`${deleted.product.name} deleted`, { label: 'Undo', run: () => restoreProduct(deleted) }, 8000);
    } catch (e) {
      showToast(e instanceof CatalogError ? e.message : "Couldn't delete the product");
    }
  }
</script>

<NavBar title={p ? (p.brand ? `${p.name}, ${p.brand}` : p.name) : ' '} back={{ href: '#/more/products', label: 'Products' }} />

{#if $product === undefined && $purchases !== undefined}
  <p class="gone">This product was deleted.</p>
{:else if p}
  {#if p.archived}<p class="archived">Archived: hidden from search, still shown on its receipts.</p>{/if}

  <PriceHistory productId={id} />

  <p class="group-label">Details</p>
  <div class="group">
    <label class="field">
      <span>Name</span>
      <input value={p.name} autocomplete="off" onchange={(e) => save({ name: e.currentTarget.value }, e.currentTarget, p.name)} />
    </label>
    <label class="field">
      <span>Brand</span>
      <input value={p.brand ?? ''} placeholder="Any" autocomplete="off" onchange={(e) => save({ brand: e.currentTarget.value }, e.currentTarget, p.brand ?? '')} />
    </label>
    <label class="field">
      <span>Category</span>
      <select value={p.categoryId} onchange={(e) => save({ categoryId: e.currentTarget.value })}>
        {#each $categories ?? [] as c (c.id)}<option value={c.id}>{c.icon} {c.name}</option>{/each}
      </select>
    </label>
  </div>

  <p class="group-label">Compare prices</p>
  <div class="segmented" role="group" aria-label="Compare prices">
    {#each compareLabels as [value, label]}
      <button aria-pressed={p.compareBy === value} onclick={() => save({ compareBy: value })}>{label}</button>
    {/each}
  </div>
  {#if p.compareBy !== 'item'}
    <div class="group">
      <div class="field">
        <label for="pack">Pack size</label>
        <input id="pack" bind:this={sizeInput} value={pack[0]} inputmode="decimal" placeholder="Optional" class="num" onchange={savePack} />
        <select bind:this={unitSelect} value={pack[1]} aria-label="Pack size unit" class="unit" onchange={savePack}>
          {#each PACK_UNITS[p.compareBy] as u}<option value={u}>{u}</option>{/each}
        </select>
      </div>
    </div>
    <p class="group-note">Turns a count like “2 bags” into a price per {p.compareBy === 'weight' ? 'kg' : 'litre'} when the receipt doesn't show the size.</p>
  {/if}

  {#if $aliases?.length}
    <p class="group-label">On receipts as</p>
    <div class="group">
      {#each $aliases as a (a.id)}
        <div class="row">
          <div class="grow"><code>{a.text}</code>{#if a.storeId}<div class="sub">{storeName.get(a.storeId) ?? ''}</div>{/if}</div>
          <button class="link" onclick={() => db.aliases.delete(a.id)}>Remove</button>
        </div>
      {/each}
    </div>
    <p class="group-note">Lines with this text are matched to {p.name} automatically. Remove one if it was matched by mistake.</p>
  {/if}

  <div class="group">
    {#if $purchases}
      <button class="row action center" onclick={() => save({ archived: !p.archived })}>{p.archived ? 'Unarchive Product' : 'Archive Product'}</button>
    {:else if $purchases === 0}
      <button class="row destructive" onclick={remove}>Delete Product</button>
    {/if}
  </div>
  {#if $purchases && !p.archived}<p class="group-note">It's on saved receipts, so it can't be deleted. Archiving hides it from search and keeps its price history.</p>{/if}
{/if}

<style>
  .gone, .archived { margin: 0 32px 16px; color: var(--text-2); font-size: var(--fs-sub); }
  .field select { color: var(--text-2); }
  .field .unit { flex: none; width: auto; direction: ltr; padding-left: 2px; color: var(--accent); }
  code { font-family: ui-monospace, Menlo, monospace; font-size: var(--fs-sub); }
  .center { justify-content: center; }
</style>
