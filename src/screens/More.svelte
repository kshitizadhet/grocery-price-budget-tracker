<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '../db/schema';
  import { ago, toIsoDate } from '../domain/dates';
  import NavBar from '../ui/NavBar.svelte';
  import AiSettings from './AiSettings.svelte';
  import Backup from './Backup.svelte';
  import Categories from './Categories.svelte';
  import Product from './Product.svelte';
  import Products from './Products.svelte';
  import Store from './Store.svelte';
  import Stores from './Stores.svelte';

  let { rest }: { rest: string[] } = $props();

  const counts = liveQuery(async () => ({
    products: await db.products.filter((p) => !p.archived).count(),
    stores: await db.stores.count(),
    categories: await db.categories.count(),
    lastBackupAt: ((await db.settings.get('lastBackupAt'))?.value as string | undefined) ?? null,
    aiProviders: (((await db.settings.get('ai'))?.value as { providers?: { apiKey: string }[] } | undefined)?.providers ?? []),
  }));
  function aiLabel(providers: { apiKey: string }[]) {
    if (!providers.length) return 'Off';
    if (!providers.some((c) => c.apiKey)) return 'Key needed'; // restored from a backup, key not re-entered yet
    return `${providers.length} ${providers.length === 1 ? 'provider' : 'providers'}`;
  }
</script>

{#if rest[0] === 'products' && rest[1]}
  {#key rest[1]}<Product id={rest[1]} />{/key}
{:else if rest[0] === 'products'}
  <Products />
{:else if rest[0] === 'stores' && rest[1]}
  {#key rest[1]}<Store id={rest[1]} />{/key}
{:else if rest[0] === 'stores'}
  <Stores />
{:else if rest[0] === 'categories'}
  <Categories />
{:else if rest[0] === 'ai'}
  <AiSettings />
{:else if rest[0] === 'backup'}
  <Backup rest={rest.slice(1)} />
{:else}
  <NavBar title="More" />
  <div class="group">
    <a class="row chev" href="#/more/products"><span class="grow">Products</span><span class="end muted">{$counts?.products ?? ''}</span></a>
    <a class="row chev" href="#/more/stores"><span class="grow">Stores</span><span class="end muted">{$counts?.stores ?? ''}</span></a>
    <a class="row chev" href="#/more/categories"><span class="grow">Categories</span><span class="end muted">{$counts?.categories ?? ''}</span></a>
  </div>
  <div class="group">
    <a class="row chev" href="#/more/ai">
      <span class="grow">AI Receipt Reading</span>
      <span class="end muted">{$counts ? aiLabel($counts.aiProviders) : ''}</span>
    </a>
    <a class="row chev" href="#/more/backup">
      <span class="grow">Backup</span>
      <span class="end muted">{$counts ? ($counts.lastBackupAt ? ago(toIsoDate(new Date($counts.lastBackupAt))) : 'Never') : ''}</span>
    </a>
  </div>
{/if}

<style>
  .muted { color: var(--text-2); }
</style>
