<script lang="ts">
  import { liveQuery } from 'dexie';
  import { addCategory, CatalogError, deleteCategory, FALLBACK_CATEGORY, moveCategory, updateCategory } from '../db/catalog';
  import { db, type Category } from '../db/schema';
  import NavBar from '../ui/NavBar.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { showToast } from '../ui/toast.svelte';

  const categories = liveQuery(() => db.categories.orderBy('sortOrder').toArray());
  const products = liveQuery(() => db.products.filter((p) => !p.archived).toArray());
  const used = $derived.by(() => {
    const n = new Map<string, number>();
    for (const p of $products ?? []) n.set(p.categoryId, (n.get(p.categoryId) ?? 0) + 1);
    return n;
  });

  let reordering = $state(false);

  // One sheet for adding and editing
  let sheet = $state(false);
  let editing = $state<Category | null>(null);
  let name = $state('');
  let icon = $state('');
  let error = $state('');
  function open(c: Category | null) {
    editing = c;
    name = c?.name ?? '';
    icon = c?.icon ?? '';
    error = '';
    sheet = true;
  }
  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      sheet = false;
      return true;
    } catch (e) {
      error = e instanceof CatalogError ? e.message : "Couldn't save the change";
      return false;
    }
  }
  const save = () => run(() => (editing ? updateCategory(editing.id, { name, icon }) : addCategory(name, icon)));
  function remove() {
    const c = editing!;
    const n = used.get(c.id) ?? 0;
    run(() => deleteCategory(c.id)).then((ok) => ok && n && showToast(`${n} ${n === 1 ? 'product' : 'products'} moved to Other`));
  }
</script>

<NavBar title="Categories" back={{ href: '#/more', label: 'More' }}>
  {#snippet right()}<button class={['link', reordering && 'strong']} onclick={() => (reordering = !reordering)}>{reordering ? 'Done' : 'Reorder'}</button>{/snippet}
</NavBar>

<div class="group">
  {#each $categories ?? [] as c, i (c.id)}
    {#if reordering}
      <div class="row">
        <span class="icon" aria-hidden="true">{c.icon}</span>
        <span class="grow">{c.name}</span>
        <button class="move" aria-label="Move {c.name} up" disabled={i === 0} onclick={() => moveCategory(c.id, -1)}>↑</button>
        <button class="move" aria-label="Move {c.name} down" disabled={i === ($categories?.length ?? 0) - 1} onclick={() => moveCategory(c.id, 1)}>↓</button>
      </div>
    {:else}
      <button class="row chev" onclick={() => open(c)}>
        <span class="icon" aria-hidden="true">{c.icon}</span>
        <span class="grow">{c.name}</span>
        <span class="end muted">{used.get(c.id) || ''}</span>
      </button>
    {/if}
  {/each}
  {#if !reordering}<button class="row action" onclick={() => open(null)}>Add Category</button>{/if}
</div>
<p class="group-note">Products are grouped in this order, and so will the shopping list be. Put it in the order you walk through the shop.</p>

<Sheet bind:open={sheet} title={editing ? 'Edit Category' : 'New Category'} action={{ label: editing ? 'Done' : 'Add', disabled: !name.trim(), run: save }}>
  <div class="group">
    <label class="field"><span>Name</span><input bind:value={name} autocomplete="off" placeholder="e.g. Spices" /></label>
    <label class="field"><span>Icon</span><input bind:value={icon} autocomplete="off" placeholder="An emoji, e.g. 🌶️" /></label>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if editing && editing.id !== FALLBACK_CATEGORY}
    <div class="group"><button class="row destructive" onclick={remove}>Delete Category</button></div>
    <p class="group-note">Its products move to Other. Nothing else changes.</p>
  {/if}
</Sheet>

<style>
  .icon { width: 1.5em; text-align: center; flex: none; }
  .muted { color: var(--text-2); }
  .move { position: relative; flex: none; width: 44px; height: 36px; margin: -6px 0; border: 0; border-radius: 8px; background: var(--fill); color: var(--accent); font-size: 1.05rem; }
  .move::after { content: ''; position: absolute; inset: -4px 0; } /* 44pt tap target */
  .move:disabled { color: var(--text-3); }
  .move:active { opacity: 0.5; }
</style>
