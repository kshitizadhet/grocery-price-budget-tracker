<script lang="ts">
  import { liveQuery } from 'dexie';
  import type { Component } from 'svelte';
  import { backupDue } from '../backup/backup';
  import { db } from '../db/schema';
  import { formatDay, formatMonth } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { go } from '../router';
  import NavBar from '../ui/NavBar.svelte';
  import ReceiptDetail from './ReceiptDetail.svelte';
  import { loadEditor } from './lazy';

  let { rest }: { rest: string[] } = $props();

  const receipts = liveQuery(() => db.receipts.orderBy('date').reverse().toArray());
  const stores = liveQuery(() => db.stores.toArray());
  const lastBackupAt = liveQuery(() => db.settings.get('lastBackupAt').then((s) => (s?.value as string | undefined) ?? null));
  const newSinceBackup = $derived(($receipts ?? []).filter((r) => !$lastBackupAt || r.createdAt > $lastBackupAt).length);
  const remind = $derived($receipts !== undefined && $lastBackupAt !== undefined && backupDue($lastBackupAt, $receipts.map((r) => r.createdAt), new Date()));
  const storeName = $derived(new Map(($stores ?? []).map((s) => [s.id, s.name])));

  // Rendered synchronously once loaded, so the screen transition captures it.
  let Editor = $state<Component<{ id?: string }>>();
  $effect(() => {
    loadEditor().then((m) => (Editor = m.default));
  });
  const editing = $derived(rest[0] === 'new' || rest[1] === 'edit');

  const months = $derived.by(() => {
    const out = new Map<string, { list: NonNullable<typeof $receipts>; spend: number }>();
    for (const r of $receipts ?? []) {
      const m = out.get(r.date.slice(0, 7)) ?? { list: [], spend: 0 };
      m.list.push(r);
      m.spend += r.grocerySpend;
      out.set(r.date.slice(0, 7), m);
    }
    return [...out];
  });
</script>

{#if editing}
  {#if Editor}{#key rest[0]}<Editor id={rest[1] === 'edit' ? rest[0] : undefined} />{/key}{/if}
{:else if rest[0]}
  {#key rest[0]}<ReceiptDetail id={rest[0]} />{/key}
{:else}
  <NavBar title="Receipts">
    {#snippet right()}<a class="link nav" href="#/backup">Backup</a>{/snippet}
  </NavBar>
  {#if remind}
    <div class="group">
      <a class="row chev" href="#/backup">
        <div class="grow">
          Back up your receipts
          <div class="sub">
            {#if $lastBackupAt}{newSinceBackup} new {newSinceBackup === 1 ? 'receipt' : 'receipts'} since your last backup{:else}They're only stored on this phone{/if}
          </div>
        </div>
      </a>
    </div>
  {/if}
  {#if $receipts?.length === 0}
    <div class="empty">
      <p class="lead">No receipts yet</p>
      <p>Each receipt you add builds your price history and counts toward this month's spending.</p>
      <button class="btn" onclick={() => go('receipts/new')}>Add a receipt</button>
    </div>
  {:else if $receipts}
    {#each months as [month, m] (month)}
      <p class="group-label"><span>{formatMonth(month)}</span><span class="num">{formatNOK(m.spend)}</span></p>
      <div class="group">
        {#each m.list as r (r.id)}
          <a class="row chev" href="#/receipts/{r.id}">
            <div class="grow">{storeName.get(r.storeId) ?? '…'}<div class="sub">{formatDay(r.date)}</div></div>
            <div class="end num">{formatNOK(r.grocerySpend)}</div>
          </a>
        {/each}
      </div>
    {/each}
  {/if}
{/if}

<style>
  .empty { padding: 18vh 40px 0; text-align: center; color: var(--text-2); font-size: var(--fs-sub); }
  .empty p { margin: 0 auto 8px; max-width: 30ch; }
  .lead { color: var(--text); font-size: var(--fs-title3); font-weight: 600; }
  .empty .btn { margin-top: 20px; }
  .nav { display: inline-flex; align-items: center; text-decoration: none; }
</style>
