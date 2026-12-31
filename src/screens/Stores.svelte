<script lang="ts" module>
  import type { StoreGroup } from '../db/schema';
  export const GROUPS: [StoreGroup, string][] = [['supermarket', 'Supermarket'], ['asian', 'Asian'], ['other', 'Other']];
</script>

<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '../db/schema';
  import NavBar from '../ui/NavBar.svelte';

  const stores = liveQuery(() => db.stores.orderBy('name').toArray());
  const receipts = liveQuery(() => db.receipts.toArray());
  const visits = $derived.by(() => {
    const n = new Map<string, number>();
    for (const r of $receipts ?? []) n.set(r.storeId, (n.get(r.storeId) ?? 0) + 1);
    return n;
  });
</script>

<NavBar title="Stores" back={{ href: '#/more', label: 'More' }} />

{#if $stores?.length === 0}
  <p class="empty">No stores yet. They're added when you enter a receipt.</p>
{:else if $stores}
  {#each GROUPS as [group, label] (group)}
    {@render list(label, $stores.filter((s) => s.group === group))}
  {/each}
{/if}

{#snippet list(label: string, items: NonNullable<typeof $stores>)}
  {#if items.length}
    <p class="group-label"><span>{label}</span></p>
    <div class="group">
      {#each items as s (s.id)}
        <a class="row chev" href="#/more/stores/{s.id}">
          <span class="grow">{s.name}</span>
          <span class="end muted">{visits.get(s.id) ?? 0} {visits.get(s.id) === 1 ? 'receipt' : 'receipts'}</span>
        </a>
      {/each}
    </div>
  {/if}
{/snippet}

<style>
  .empty { margin: 0 32px 24px; color: var(--text-2); font-size: var(--fs-sub); }
  .muted { color: var(--text-2); }
</style>
