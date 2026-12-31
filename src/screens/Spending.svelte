<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '../db/schema';
  import { formatMonth, today } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { byMonth, previousMonth, sameDayLastMonth } from '../domain/spending';
  import { go } from '../router';
  import NavBar from '../ui/NavBar.svelte';

  let { rest: _ }: { rest: string[] } = $props();

  const receipts = liveQuery(() => db.receipts.toArray());
  const now = today();
  const thisMonth = now.slice(0, 7);
  const months = $derived(byMonth($receipts ?? []));
  const current = $derived(months.find((m) => m.month === thisMonth) ?? { month: thisMonth, spend: 0, receipts: 0 });
  const earlier = $derived(months.filter((m) => m.month < thisMonth));
  const last = $derived($receipts ? sameDayLastMonth($receipts, now) : null);
  const diff = $derived(last == null ? null : current.spend - last);
  const lastMonthName = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(previousMonth(thisMonth) + '-15'));
</script>

<NavBar title="Spending" />

{#if $receipts?.length === 0}
  <div class="empty">
    <p class="lead">Nothing spent yet</p>
    <p>Grocery spending is worked out from your receipts, without pant or non-grocery items.</p>
    <button class="btn" onclick={() => go('receipts/new')}>Add a receipt</button>
  </div>
{:else if $receipts}
  <section class="summary">
    <p class="label">{formatMonth(thisMonth)}</p>
    <div class="hero">{formatNOK(current.spend)}</div>
    <p class="meta">
      {current.receipts} {current.receipts === 1 ? 'receipt' : 'receipts'}
      {#if diff != null}
        · <span class={diff > 0 ? 'up' : 'down'}>{formatNOK(Math.abs(diff))} {diff > 0 ? 'more' : 'less'}</span> than by this day in {lastMonthName}
      {/if}
    </p>
  </section>

  {#if earlier.length}
    <p class="group-label"><span>Earlier months</span></p>
    <div class="group">
      {#each earlier as m (m.month)}
        <div class="row">
          <div class="grow">{formatMonth(m.month)}<div class="sub">{m.receipts} {m.receipts === 1 ? 'receipt' : 'receipts'}</div></div>
          <div class="end num">{formatNOK(m.spend)}</div>
        </div>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .summary { padding: 0 16px 28px; }
  .label { margin: 0 0 4px; color: var(--text-2); font-size: var(--fs-sub); font-weight: 500; }
  .meta { margin: 8px 0 0; color: var(--text-2); font-size: var(--fs-sub); }
  .up { color: var(--warn); font-weight: 500; }
  .down { color: var(--ok); font-weight: 500; }
  .empty { padding: 18vh 40px 0; text-align: center; color: var(--text-2); font-size: var(--fs-sub); }
  .empty p { margin: 0 auto 8px; max-width: 30ch; }
  .lead { color: var(--text); font-size: var(--fs-title3); font-weight: 600; }
  .empty .btn { margin-top: 20px; }
</style>
