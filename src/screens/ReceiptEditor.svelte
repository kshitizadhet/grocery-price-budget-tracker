<script lang="ts">
  import { liveQuery } from 'dexie';
  import { createStore } from '../db/catalog';
  import { findLikelyDuplicates, ReceiptInvalidError, saveReceipt, type LineDraft, type ReceiptDraft } from '../db/receipts';
  import { db, type Receipt, type StoreGroup } from '../db/schema';
  import { formatDay, today } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { reconcileDiff, receiptProblems } from '../domain/receipt';
  import { go } from '../router';
  import LineRow from '../ui/LineRow.svelte';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import LineSheet from './LineSheet.svelte';

  let { id }: { id?: string } = $props();

  const stores = liveQuery(() => db.stores.orderBy('name').toArray());
  const products = liveQuery(() => db.products.toArray());

  // Fields not edited here are carried through unchanged (source, image, extraction, …).
  let base = $state<Omit<ReceiptDraft, 'storeId' | 'date' | 'totalPaid' | 'receiptDiscount' | 'adjustment' | 'lines'>>({
    source: 'manual', imageId: null, fileHash: null, extraction: null, duplicateAck: [], notes: '',
  });
  let storeId = $state('');
  let date = $state(today());
  let totalPaid = $state<number | null>(null);
  let receiptDiscount = $state<number | null>(null);
  let adjustment = $state(0);
  let lines = $state<LineDraft[]>([]);
  // svelte-ignore state_referenced_locally
  let loaded = $state(!id); // the editor is keyed by id, so it never changes
  let snapshot = '';

  // Plain data, not reactive proxies: IndexedDB can't store proxies.
  const current = (): ReceiptDraft =>
    $state.snapshot({ ...base, id, storeId, date, totalPaid: totalPaid ?? NaN, receiptDiscount: receiptDiscount ?? 0, adjustment, lines });

  $effect(() => {
    if (!id) {
      snapshot = JSON.stringify(current());
      return;
    }
    (async () => {
      const r = await db.receipts.get(id);
      if (!r) return go('receipts');
      const ls = await db.lineItems.where('receiptId').equals(id).sortBy('position');
      const { storeId: s, date: d, totalPaid: t, receiptDiscount: rd, adjustment: a, source, imageId, fileHash, extraction, duplicateAck, notes } = r;
      base = { source, imageId, fileHash, extraction, duplicateAck, notes };
      storeId = s; date = d; totalPaid = t; receiptDiscount = rd || null; adjustment = a;
      lines = ls.map(({ id, kind, rawText, productId, quantity, measure, receiptUnitPrice, originalAmount, lineDiscount, paid }) =>
        ({ id, kind, rawText, productId, quantity, measure, receiptUnitPrice, originalAmount, lineDiscount, paid }));
      loaded = true;
      snapshot = JSON.stringify(current());
    })();
  });

  const productById = $derived(new Map(($products ?? []).map((p) => [p.id, p])));
  const unmatched = $derived(lines.filter((l) => l.kind === 'product' && !l.productId).length);
  const diff = $derived(totalPaid == null ? null : reconcileDiff({ date, totalPaid, receiptDiscount: receiptDiscount ?? 0, adjustment, lines }));
  const problems = $derived(totalPaid == null ? [] : receiptProblems(current()).filter((p) => !p.startsWith("Lines don't add up")));
  const canSave = $derived(!!storeId && totalPaid != null && diff === 0 && problems.length === 0);

  // Line editing
  let editing = $state<number | 'new' | null>(null);
  function saveLine(l: LineDraft) {
    if (editing === 'new') lines.push(l);
    else if (editing != null) lines[editing] = l;
  }

  // Store picker with inline create
  let storeSheet = $state(false);
  let newStoreName = $state('');
  let newStoreGroup = $state<StoreGroup>('supermarket');
  let prevStore = '';
  function pickStore(e: Event) {
    const select = e.target as HTMLSelectElement;
    const v = select.value;
    if (v === '__new') {
      select.value = storeId = prevStore; // the select isn't bound, so put the visible value back too
      newStoreName = '';
      storeSheet = true;
    } else prevStore = storeId = v;
  }
  async function addStore() {
    const s = await createStore(newStoreName, newStoreGroup);
    prevStore = storeId = s.id;
    storeSheet = false;
  }
  const groups: [StoreGroup, string][] = [['supermarket', 'Supermarket'], ['asian', 'Asian'], ['other', 'Other']];

  function recordAdjustment() {
    if (diff == null || diff === 0) return;
    if (confirm(`Record ${formatNOK(diff)} as an adjustment? It stays visible on the receipt. Your entered values are not changed.`))
      adjustment += diff;
  }

  // Save with likely-duplicate check
  let duplicates = $state<Receipt[]>([]);
  let dupSheet = $state(false);
  let saveError = $state('');
  async function save(ackDuplicates = false) {
    saveError = '';
    const draft = current();
    if (ackDuplicates) {
      draft.duplicateAck = [...draft.duplicateAck, ...duplicates.map((d) => d.id)];
      base.duplicateAck = draft.duplicateAck;
    } else {
      duplicates = await findLikelyDuplicates(draft);
      if (duplicates.length) return (dupSheet = true);
    }
    try {
      const savedId = await saveReceipt(draft);
      snapshot = JSON.stringify(current());
      location.replace('#/receipts/' + savedId);
    } catch (e) {
      console.error(e);
      saveError = e instanceof ReceiptInvalidError ? e.problems.join(' · ') : `Could not save (${e instanceof Error ? e.message : e}). Your entries are still here.`;
    }
  }

  function cancel() {
    if (JSON.stringify(current()) !== snapshot && !confirm('Discard your changes?')) return;
    history.length > 1 ? history.back() : go('receipts');
  }
  const storeName = (sid: string) => $stores?.find((s) => s.id === sid)?.name ?? '';
</script>

<div class="editor">
  <header>
    <button class="btn plain" onclick={cancel}>Cancel</button>
    <h1>{id ? 'Edit receipt' : 'New receipt'}</h1>
    <span class="spacer"></span>
  </header>

  {#if loaded}
    <div class="scroll">
      <div class="group">
        <label class="field" for="store">
          <span>Store</span>
          <select id="store" value={storeId} onchange={pickStore}>
            <option value="" disabled>Choose…</option>
            {#each $stores ?? [] as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
            <option value="__new">＋ New store…</option>
          </select>
        </label>
        <label class="field" for="date">
          <span>Date</span>
          <input id="date" type="date" bind:value={date} max={today()} required />
        </label>
        <MoneyInput id="total" label="Till total" bind:value={totalPaid} />
        <MoneyInput id="rdiscount" label="Receipt discount" placeholder="none" bind:value={receiptDiscount} />
      </div>
      <p class="hint">Receipt discount: bonus or a discount on the whole receipt, already included in the till total.</p>

      <p class="group-label">
        Lines {#if unmatched}<span class="badge warn">{unmatched} unmatched</span>{/if}
      </p>
      <div class="group">
        {#each lines as line, i (line.id ?? i)}
          <LineRow {line} product={line.productId ? productById.get(line.productId) : undefined} onclick={() => (editing = i)} />
        {/each}
        <button class="row add" onclick={() => (editing = 'new')}>＋ Add line</button>
      </div>
      {#if adjustment !== 0}
        <div class="group">
          <div class="row">
            <div class="grow">Adjustment<div class="sub">Recorded difference, shown on the receipt</div></div>
            <span class="end">{formatNOK(adjustment)}</span>
            <button class="btn plain" onclick={() => (adjustment = 0)}>Remove</button>
          </div>
        </div>
      {/if}
    </div>

    <footer>
      {#if totalPaid == null}
        <p class="status">Enter the till total from the receipt.</p>
      {:else if diff === 0}
        <p class="status ok">✓ Lines match the till total</p>
      {:else if diff != null}
        <div class="status off">
          <span>Lines are <strong class="num">{formatNOK(diff)}</strong> {diff > 0 ? 'short of' : 'over'} the total</span>
          <button class="btn plain" onclick={recordAdjustment}>Record as adjustment</button>
        </div>
      {/if}
      {#each problems as p}<p class="error">{p}</p>{/each}
      {#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
      <button class="btn block" disabled={!canSave} onclick={() => save()}>Save receipt</button>
      {#if !storeId}<p class="sub center">Choose a store to save.</p>{/if}
    </footer>
  {/if}
</div>

{#if editing != null}
  <LineSheet
    line={editing === 'new' ? null : lines[editing]}
    products={$products ?? []}
    onsave={saveLine}
    ondelete={editing === 'new' ? undefined : () => typeof editing === 'number' && lines.splice(editing, 1)}
    onclose={() => (editing = null)}
  />
{/if}

<Sheet bind:open={storeSheet} title="New store">
  <div class="group">
    <label class="field" for="store-name">
      <span>Name</span>
      <input id="store-name" placeholder="e.g. Rema 1000" bind:value={newStoreName} />
    </label>
  </div>
  <p class="hint">One store per chain: “Rema 1000”, not the branch.</p>
  <div class="segmented" role="group" aria-label="Store group">
    {#each groups as [value, label]}
      <button aria-pressed={newStoreGroup === value} onclick={() => (newStoreGroup = value)}>{label}</button>
    {/each}
  </div>
  <button class="btn block create" disabled={!newStoreName.trim()} onclick={addStore}>Add store</button>
</Sheet>

<Sheet bind:open={dupSheet} title="Already saved?">
  <p class="hint">A receipt with the same store, date and total is already saved:</p>
  <div class="group">
    {#each duplicates as d (d.id)}
      <a class="row chev" href="#/receipts/{d.id}">
        <div class="grow">{storeName(d.storeId)}<div class="sub">{formatDay(d.date)}</div></div>
        <span class="end">{formatNOK(d.totalPaid)}</span>
      </a>
    {/each}
  </div>
  <button class="btn block" onclick={() => { dupSheet = false; save(true); }}>It's a different receipt, save it</button>
</Sheet>

<style>
  .editor { position: fixed; inset: 0; z-index: 30; background: var(--bg); display: flex; flex-direction: column; }
  header { display: flex; align-items: center; padding: calc(env(safe-area-inset-top) + 6px) 8px 6px; border-bottom: 0.5px solid var(--separator); background: var(--bar); }
  header h1 { flex: 1; text-align: center; font-size: 17px; font-weight: 600; margin: 0; }
  .spacer { width: 72px; }
  .scroll { flex: 1; overflow-y: auto; padding: 20px 0; max-width: 680px; width: 100%; margin: 0 auto; }
  .hint { margin: -14px 32px 20px; font-size: 13px; color: var(--text-2); }
  .group-label .badge { margin-left: 6px; text-transform: none; letter-spacing: 0; }
  .add { width: calc(100% - 16px); border: 0; background: none; font: inherit; color: var(--accent); text-align: left; }
  footer { padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 0.5px solid var(--separator); background: var(--bar); max-width: 680px; width: 100%; margin: 0 auto; }
  .status { margin: 0 0 8px; font-size: 15px; color: var(--text-2); display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .status.ok { color: var(--ok); font-weight: 600; }
  .status.off { color: var(--over); }
  footer .error { margin: 0 0 8px; }
  .center { text-align: center; margin: 6px 0 0; font-size: 13px; color: var(--text-2); }
  .segmented { margin: 0 16px; }
  .create { margin: 20px 16px 0; width: calc(100% - 32px); }
  #date { text-align: right; }
</style>
