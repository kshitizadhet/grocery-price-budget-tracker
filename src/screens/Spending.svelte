<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from '../db/schema';
  import { formatMonth, today } from '../domain/dates';
  import { formatNOK, type Ore } from '../domain/money';
  import { budgetFor, budgetStatus, byMonth, previousMonth, sameDayLastMonth, setBudget, type BudgetEntry } from '../domain/spending';
  import { go } from '../router';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import NavBar from '../ui/NavBar.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { showToast } from '../ui/toast.svelte';

  let { rest: _ }: { rest: string[] } = $props();

  const receipts = liveQuery(() => db.receipts.toArray());
  const budgetsQ = liveQuery(() => db.settings.get('budgets').then((s) => (s?.value as BudgetEntry[] | undefined) ?? []));
  const budgets = $derived($budgetsQ ?? []);
  const now = today();
  const thisMonth = now.slice(0, 7);
  const months = $derived(byMonth($receipts ?? []));
  const current = $derived(months.find((m) => m.month === thisMonth) ?? { month: thisMonth, spend: 0, receipts: 0 });
  const earlier = $derived(
    months.filter((m) => m.month < thisMonth).map((m) => {
      const b = budgetFor(budgets, m.month);
      return { ...m, b, s: b == null ? null : budgetStatus(b, m.spend) };
    }),
  );
  // Skipped in the first week: a day or two of receipts against last month's first days says nothing.
  const last = $derived($receipts && Number(now.slice(8, 10)) >= 7 ? sameDayLastMonth($receipts, now) : null);
  const diff = $derived(last == null ? null : current.spend - last);
  const lastMonthName = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(previousMonth(thisMonth) + '-15'));

  const budget = $derived(budgetFor(budgets, thisMonth));
  const status = $derived(budget == null ? null : budgetStatus(budget, current.spend));
  const pct = (used: number) => Math.round(used * 100);
  // --ok until 90 % used, then --warn, --over once past the budget
  const tone = (s: { used: number; over: boolean }) => (s.over ? 'over' : s.used >= 0.9 ? 'warn' : 'ok');

  let sheetOpen = $state(false);
  let sheetMounted = $state(false); // MoneyInput reads its starting value once, so remount per opening
  let amount = $state<Ore | null>(null);
  function edit() {
    amount = budget;
    sheetMounted = sheetOpen = true;
  }
  async function saveBudget(value: Ore | null) {
    try {
      await db.settings.put({ key: 'budgets', value: setBudget(budgets, thisMonth, value) });
      sheetOpen = false;
    } catch {
      showToast("Couldn't save the budget");
    }
  }
</script>

<NavBar title="Spending" />

{#if $receipts && $budgetsQ}
  <section class="summary">
    {#if status && budget != null}
      <div class="ring-row">
        <svg class="ring {tone(status)}" viewBox="0 0 36 36" aria-hidden="true">
          <circle class="track" cx="18" cy="18" r="15.5" pathLength="100" />
          <circle class="bar" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="{Math.min(100, Math.max(0, pct(status.used)))} 100" />
          <text x="18" y="18">{pct(status.used)}%</text>
        </svg>
        <div>
          <p class="label">{formatMonth(thisMonth)}</p>
          <div class="hero">{formatNOK(current.spend)}</div>
          <p class="meta">
            of {formatNOK(budget)} ·
            <span class={status.over ? 'over' : ''}>{formatNOK(Math.abs(status.remaining))} {status.over ? 'over' : 'left'}</span>
            <span class="sr">, {pct(status.used)} percent used</span>
          </p>
        </div>
      </div>
    {:else}
      <p class="label">{formatMonth(thisMonth)}</p>
      <div class="hero">{formatNOK(current.spend)}</div>
    {/if}
    <p class="meta">
      {current.receipts} {current.receipts === 1 ? 'receipt' : 'receipts'}
      {#if diff != null}
        · <span class={diff > 0 ? 'up' : 'down'}>{formatNOK(Math.abs(diff))} {diff > 0 ? 'more' : 'less'}</span> than by this day in {lastMonthName}
      {/if}
    </p>
  </section>

  <div class="group">
    <button class="row action" onclick={edit}>{budget == null ? 'Set Monthly Budget' : 'Edit Budget'}</button>
  </div>

  {#if $receipts.length === 0}
    <div class="empty">
      <p>Grocery spending is worked out from your receipts, without pant or non-grocery items.</p>
      <button class="btn" onclick={() => go('receipts/new')}>Add a receipt</button>
    </div>
  {/if}

  {#if earlier.length}
    <p class="group-label"><span>Earlier months</span></p>
    <div class="group">
      {#each earlier as { month, receipts: n, spend, b, s } (month)}
        <div class="row">
          <div class="grow">
            {formatMonth(month)}
            <div class="sub">
              {n} {n === 1 ? 'receipt' : 'receipts'}
              {#if s}· <span class={s.over ? 'over' : ''}>{formatNOK(Math.abs(s.remaining))} {s.over ? 'over' : 'under'}</span>{/if}
            </div>
          </div>
          <div class="end num">{formatNOK(spend)}{#if b != null}<div class="sub">of {formatNOK(b)}</div>{/if}</div>
        </div>
      {/each}
    </div>
  {/if}
{/if}

{#if sheetMounted}
  <Sheet bind:open={sheetOpen} title="Monthly Budget" onclosed={() => (sheetMounted = false)}
    action={{ label: 'Save', disabled: amount == null || amount <= 0, run: () => saveBudget(amount) }}>
    <div class="group">
      <MoneyInput id="budget" label="Per month" placeholder="e.g. 6 000" bind:value={amount} />
    </div>
    <p class="group-note">Applies from {formatMonth(thisMonth)} on. Earlier months keep the budget they had, and unspent money doesn't carry over.</p>
    {#if budget != null}
      <div class="group"><button class="row destructive" onclick={() => saveBudget(null)}>Remove Budget</button></div>
    {/if}
  </Sheet>
{/if}

<style>
  .summary { padding: 0 16px 20px; }
  .label { margin: 0 0 4px; color: var(--text-2); font-size: var(--fs-sub); font-weight: 500; }
  .meta { margin: 8px 0 0; color: var(--text-2); font-size: var(--fs-sub); }
  .up { color: var(--warn); font-weight: 500; }
  .down { color: var(--ok); font-weight: 500; }
  .over { color: var(--over); font-weight: 500; }
  .ring-row { display: flex; align-items: center; gap: 18px; }
  .ring { width: 96px; height: 96px; flex: none; transform: rotate(-90deg); }
  .ring circle { fill: none; stroke-width: 3.5; }
  .track { stroke: var(--fill); }
  .bar { stroke-linecap: round; transition: stroke-dasharray 0.6s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .ring.ok .bar { stroke: var(--ok); }
  .ring.warn .bar { stroke: var(--warn); }
  .ring.over .bar { stroke: var(--over); }
  .ring text { transform: rotate(90deg); transform-origin: 18px 18px; fill: var(--text); font-size: 7.5px; font-weight: 600; text-anchor: middle; dominant-baseline: central; font-variant-numeric: tabular-nums; }
  @media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
  .empty { padding: 8px 40px 24px; text-align: center; color: var(--text-2); font-size: var(--fs-sub); }
  .empty p { margin: 0 auto 8px; max-width: 30ch; }
  .empty .btn { margin-top: 12px; }
</style>
