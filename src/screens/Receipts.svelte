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

  // Search by store, date, amount, or any item on the receipt (printed text or product name).
  // shortcut: loads every line into memory; fine for one household's receipts, index lines if it gets slow.
  let query = $state('');
  const lines = liveQuery(() => db.lineItems.toArray());
  const products = liveQuery(() => db.products.toArray());
  const kr = (ore: number) => (ore / 100).toFixed(2).replace('.', ',');
  const haystack = $derived.by(() => {
    const productName = new Map(($products ?? []).map((p) => [p.id, p.name]));
    const text = new Map<string, string[]>();
    for (const l of $lines ?? []) {
      const t = text.get(l.receiptId) ?? [];
      t.push(l.rawText, l.productId ? (productName.get(l.productId) ?? '') : '');
      text.set(l.receiptId, t);
    }
    return new Map(($receipts ?? []).map((r) => [
      r.id,
      [storeName.get(r.storeId) ?? '', formatDay(r.date), formatMonth(r.date), kr(r.totalPaid), kr(r.grocerySpend), r.notes, ...(text.get(r.id) ?? [])]
        .join(' ')
        .toLocaleLowerCase('nb'),
    ]));
  });
  const words = $derived(query.toLocaleLowerCase('nb').split(/\s+/).filter(Boolean));
  const shown = $derived(words.length ? ($receipts ?? []).filter((r) => words.every((w) => haystack.get(r.id)?.includes(w))) : ($receipts ?? []));

  // Rendered synchronously once loaded, so the screen transition captures it.
  let Editor = $state<Component<{ id?: string }>>();
  $effect(() => {
    loadEditor().then((m) => (Editor = m.default));
  });
  const editing = $derived(rest[0] === 'new' || rest[1] === 'edit');

  const months = $derived.by(() => {
    const out = new Map<string, { list: typeof shown; spend: number }>();
    for (const r of shown) {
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
  <NavBar title="Receipts" />
  {#if remind}
    <div class="group">
      <a class="row chev" href="#/more/backup">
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
    <div class="group">
      <label class="field search">
        <span class="sr">Search receipts</span>
        <input type="search" placeholder="Search store, item or amount" bind:value={query} autocomplete="off" />
      </label>
    </div>
    {#if words.length && !shown.length}<p class="none">No receipts match “{query.trim()}”.</p>{/if}
    {#each months as [month, m] (month)}
      <p class="group-label"><span>{formatMonth(month)}</span><span class="num">{formatNOK(m.spend)}</span></p>
      <div class="group">
        {#each m.list as r (r.id)}
          <a class="row chev" href="#/receipts/{r.id}">
            <div class="grow">{storeName.get(r.storeId) ?? '…'}<div class="sub">{formatDay(r.date)}</div></div>
            <div class="end num">
              {formatNOK(r.grocerySpend)}
              <!-- The list shows grocery spend; the till amount differs when there's pant or non-grocery items. -->
              {#if r.totalPaid !== r.grocerySpend}<div class="sub">Paid {formatNOK(r.totalPaid)}</div>{/if}
            </div>
          </a>
        {/each}
      </div>
    {/each}
  {/if}
{/if}

<style>
  .search > input { text-align: left; }
  .none { margin: 0 32px 24px; color: var(--text-2); font-size: var(--fs-sub); }
  .empty { padding: 18vh 40px 0; text-align: center; color: var(--text-2); font-size: var(--fs-sub); }
  .empty p { margin: 0 auto 8px; max-width: 30ch; }
  .lead { color: var(--text); font-size: var(--fs-title3); font-weight: 600; }
  .empty .btn { margin-top: 20px; }
</style>
