<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db, type Receipt } from '../db/schema';
  import { formatDay, formatMonth } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import Empty from '../ui/Empty.svelte';
  import ReceiptDetail from './ReceiptDetail.svelte';

  let { rest }: { rest: string[] } = $props();
  // The editor is the heaviest screen: load it on first use to keep the app shell small.
  const editor = () => import('./ReceiptEditor.svelte');

  const receipts = liveQuery(() => db.receipts.orderBy('date').reverse().toArray());
  const stores = liveQuery(() => db.stores.toArray());
  const storeName = $derived(new Map(($stores ?? []).map((s) => [s.id, s.name])));

  const months = $derived.by(() => {
    const out = new Map<string, { receipts: Receipt[]; spend: number }>();
    for (const r of $receipts ?? []) {
      const m = out.get(r.date.slice(0, 7)) ?? { receipts: [], spend: 0 };
      m.receipts.push(r);
      m.spend += r.grocerySpend;
      out.set(r.date.slice(0, 7), m);
    }
    return [...out];
  });
</script>

{#if rest[0] === 'new' || rest[1] === 'edit'}
  {#await editor() then { default: ReceiptEditor }}
    {#key rest[0]}<ReceiptEditor id={rest[1] === 'edit' ? rest[0] : undefined} />{/key}
  {/await}
{:else if rest[0]}
  {#key rest[0]}<ReceiptDetail id={rest[0]} />{/key}
{:else if $receipts?.length === 0}
  <Empty title="Receipts" icon="🧾" text="No receipts yet. Tap + to add one." />
{:else if $receipts}
  <h1 class="title">Receipts</h1>
  {#each months as [month, m] (month)}
    <p class="group-label month"><span>{formatMonth(month)}</span><span class="num">{formatNOK(m.spend)}</span></p>
    <div class="group">
      {#each m.receipts as r (r.id)}
        <a class="row chev" href="#/receipts/{r.id}">
          <div class="grow">{storeName.get(r.storeId) ?? '…'}<div class="sub">{formatDay(r.date)}</div></div>
          <div class="end">
            {formatNOK(r.grocerySpend)}
            {#if r.grocerySpend !== r.totalPaid}<div class="sub">till {formatNOK(r.totalPaid)}</div>{/if}
          </div>
        </a>
      {/each}
    </div>
  {/each}
{/if}

<style>
  .month { display: flex; justify-content: space-between; margin-top: 20px; }
</style>
