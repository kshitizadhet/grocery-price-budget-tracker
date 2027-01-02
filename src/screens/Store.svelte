<script lang="ts">
  import { liveQuery } from 'dexie';
  import { CatalogError, updateStore } from '../db/catalog';
  import { db, type Store } from '../db/schema';
  import { formatNOK } from '../domain/money';
  import NavBar from '../ui/NavBar.svelte';
  import { showToast } from '../ui/toast.svelte';
  import { GROUPS } from './Stores.svelte';

  let { id }: { id: string } = $props();

  const store = liveQuery(() => db.stores.get(id));
  const receipts = liveQuery(() => db.receipts.where('[storeId+date]').between([id, ''], [id, '\uffff']).toArray());
  const s = $derived($store);
  const spent = $derived(($receipts ?? []).reduce((sum, r) => sum + r.grocerySpend, 0));

  async function save(edit: Partial<Pick<Store, 'name' | 'group' | 'receiptNames'>>, field?: HTMLInputElement, was = '') {
    try {
      await updateStore(id, edit);
      return true;
    } catch (e) {
      if (field) field.value = was;
      showToast(e instanceof CatalogError ? e.message : "Couldn't save the change");
      return false;
    }
  }

  let newName = $state('');
  async function addName() {
    if (s && newName.trim() && (await save({ receiptNames: [...s.receiptNames, newName] }))) newName = '';
  }
</script>

<NavBar title={s?.name ?? ' '} back={{ href: '#/more/stores', label: 'Stores' }} />

{#if s}
  <div class="group">
    <label class="field">
      <span>Name</span>
      <input value={s.name} autocomplete="off" onchange={(e) => save({ name: e.currentTarget.value }, e.currentTarget, s.name)} />
    </label>
  </div>

  <p class="group-label">Type of store</p>
  <div class="segmented" role="group" aria-label="Type of store">
    {#each GROUPS as [value, label]}
      <button aria-pressed={s.group === value} onclick={() => save({ group: value })}>{label}</button>
    {/each}
  </div>

  {#if $receipts?.length}
    <div class="group">
      <div class="row"><span class="grow">Receipts</span><span class="end muted">{$receipts.length}</span></div>
      <div class="row"><span class="grow">Grocery spend</span><span class="end muted">{formatNOK(spent)}</span></div>
    </div>
  {/if}

  <p class="group-label">Names on receipts</p>
  <div class="group">
    {#each s.receiptNames as n, i (n)}
      <div class="row">
        <code class="grow">{n}</code>
        <button class="link" onclick={() => save({ receiptNames: s.receiptNames.filter((_, j) => j !== i) })}>Remove</button>
      </div>
    {/each}
    <form class="field" onsubmit={(e) => { e.preventDefault(); addName(); }}>
      <input class="left" placeholder="e.g. REMA 1000 GRØNLAND" bind:value={newName} autocomplete="off" autocapitalize="characters" aria-label="Name as printed on receipts" />
      <button class="link" disabled={!newName.trim()}>Add</button>
    </form>
  </div>
  <p class="group-note">How this store's name is printed on receipts, including branches. Scanned receipts with these names are matched to {s.name}.</p>
{:else if $store === undefined && $receipts !== undefined}
  <p class="gone">This store no longer exists.</p>
{/if}

<style>
  .muted { color: var(--text-2); }
  .gone { margin: 0 32px 16px; color: var(--text-2); font-size: var(--fs-sub); }
  code { font-family: ui-monospace, Menlo, monospace; font-size: var(--fs-sub); }
  .field .left { text-align: left; }
  .field .link { min-height: 44px; }
</style>
