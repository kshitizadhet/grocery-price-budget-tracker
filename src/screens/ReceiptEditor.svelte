<script lang="ts">
  import { liveQuery } from 'dexie';
  import { handoff } from '../ai/handoff';
  import type { Prepared } from '../ai/image';
  import { PROVIDERS, type ProviderConfig } from '../ai/provider';
  import { findStore, type AiDraft, type LineHint } from '../ai/validate';
  import { createStore, updateStore } from '../db/catalog';
  import { findLikelyDuplicates, ReceiptInvalidError, saveReceipt, type LineDraft, type NewProduct, type ReceiptDraft } from '../db/receipts';
  import { db, type Image, type Receipt, type StoreGroup } from '../db/schema';
  import { formatDay, today } from '../domain/dates';
  import { formatNOK } from '../domain/money';
  import { reconcileDiff, receiptProblems } from '../domain/receipt';
  import { go } from '../router';
  import LineRow from '../ui/LineRow.svelte';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import NavBar from '../ui/NavBar.svelte';
  import Photo from '../ui/Photo.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import LineSheet from './LineSheet.svelte';
  import Scan from './Scan.svelte';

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
  let showDiscount = $state(false);
  let adjustment = $state(0);
  let lines = $state<LineDraft[]>([]);
  // svelte-ignore state_referenced_locally
  let loaded = $state(!id); // the editor is keyed by id, so it never changes
  let snapshot = '';

  // A photo or file from the Add sheet is read by AI first; the result fills this editor for review (ARCHITECTURE §6).
  // svelte-ignore state_referenced_locally
  const scanFile = id ? null : handoff.file;
  handoff.file = null;
  let scanning = $state(!!scanFile);
  let image = $state.raw<Image | null>(null); // saved with the receipt, in the same transaction
  let hints = $state.raw<Record<string, LineHint>>({});
  let newProducts = $state<Record<string, NewProduct>>({}); // by line id, created on save
  let warnings = $state<string[]>([]);
  let storeText = $state<string | null>(null);
  let readBy = $state('');
  let photoOpen = $state(false);

  function attach(p: Prepared) {
    image = p.image;
    base.imageId = p.image.id;
    base.fileHash = p.fileHash;
  }
  function applyScan(d: AiDraft, p: Prepared, cfg: ProviderConfig) {
    attach(p);
    base.source = 'ai';
    base.extraction = { provider: cfg.provider, model: cfg.model, output: d.output };
    prevStore = storeId = d.storeId;
    date = d.date;
    totalPaid = d.totalPaid;
    receiptDiscount = d.receiptDiscount || null;
    showDiscount = d.receiptDiscount > 0;
    lines = d.lines;
    hints = d.hints;
    newProducts = d.newProducts;
    warnings = d.warnings;
    storeText = d.storeText;
    readBy = `${PROVIDERS[cfg.provider].label} (${cfg.model})`;
    scanning = false;
  }
  function manual(p: Prepared | null) {
    if (p) attach(p);
    scanning = false;
  }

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
      storeId = s; date = d; totalPaid = t; receiptDiscount = rd || null; showDiscount = rd > 0; adjustment = a;
      lines = ls.map(({ id, kind, rawText, productId, quantity, measure, receiptUnitPrice, originalAmount, lineDiscount, paid }) =>
        ({ id, kind, rawText, productId, quantity, measure, receiptUnitPrice, originalAmount, lineDiscount, paid }));
      loaded = true;
      snapshot = JSON.stringify(current());
    })();
  });

  const productById = $derived(new Map(($products ?? []).map((p) => [p.id, p])));
  const isNew = (l: LineDraft) => l.kind === 'product' && !l.productId && !!l.id && !!newProducts[l.id];
  const unmatched = $derived(lines.filter((l) => l.kind === 'product' && !l.productId && !isNew(l)).length);
  const linesSum = $derived(lines.reduce((s, l) => s + l.paid, 0));
  const diff = $derived(totalPaid == null ? null : reconcileDiff({ date, totalPaid, receiptDiscount: receiptDiscount ?? 0, adjustment, lines }));
  const problems = $derived(totalPaid == null || !lines.length ? [] : receiptProblems(current()).filter((p) => !p.startsWith("Lines don't add up")));
  const canSave = $derived(!!storeId && totalPaid != null && lines.length > 0 && diff === 0 && problems.length === 0);

  // Line editing
  let editing = $state<number | 'new' | null>(null);
  function saveLine(l: LineDraft, keepNew: boolean) {
    if (editing === 'new') lines.push(l);
    else if (editing != null) lines[editing] = l;
    if (!keepNew && l.id) delete newProducts[l.id];
  }

  // Store picker with inline create
  let storeSheet = $state(false);
  let newStoreName = $state('');
  let newStoreGroup = $state<StoreGroup>('supermarket');
  let prevStore = '';
  function pickStore(e: Event) {
    const select = e.target as HTMLSelectElement;
    if (select.value === '__new') {
      select.value = storeId = prevStore; // the select isn't bound, so put the visible value back too
      newStoreName = '';
      storeSheet = true;
    } else prevStore = storeId = select.value;
  }
  async function addStore() {
    if (!newStoreName.trim()) return;
    const s = await createStore(newStoreName, newStoreGroup);
    prevStore = storeId = s.id;
    storeSheet = false;
  }
  const groups: [StoreGroup, string][] = [['supermarket', 'Supermarket'], ['asian', 'Asian'], ['other', 'Other']];

  // Recording the difference is explicit and reversible (Remove), so it needs no confirmation.
  const recordAdjustment = () => diff && (adjustment += diff);

  // Save with likely-duplicate check
  let duplicates = $state<Receipt[]>([]);
  let dupSheet = $state(false);
  let saveError = $state('');
  async function save(ackDuplicates = false) {
    if (!canSave) return;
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
      const savedId = await saveReceipt(draft, image ?? undefined, $state.snapshot(newProducts));
      snapshot = JSON.stringify(current());
      await learnStoreName();
      location.replace('#/receipts/' + savedId);
    } catch (e) {
      console.error(e);
      saveError = e instanceof ReceiptInvalidError ? e.problems.join(' · ') : `Couldn't save (${e instanceof Error ? e.message : e}). Your entries are still here.`;
    }
  }

  // The store picked for a receipt whose printed name didn't match: remember that name, so the next scan matches.
  async function learnStoreName() {
    const s = $stores?.find((x) => x.id === storeId);
    if (!s || !storeText || findStore(storeText, [s])) return;
    try {
      await updateStore(s.id, { receiptNames: [...s.receiptNames, storeText] });
    } catch (e) {
      console.error(e); // the receipt is saved; only the shortcut for next time is lost
    }
  }

  let discardSheet = $state(false);
  const leave = () => (history.length > 1 ? history.back() : go('receipts'));
  function cancel() {
    if (JSON.stringify(current()) !== snapshot) discardSheet = true;
    else leave();
  }
  const storeName = (sid: string) => $stores?.find((s) => s.id === sid)?.name ?? '';
</script>

<div class="editor">
  <NavBar title={id ? 'Edit Receipt' : 'New Receipt'} large={false}>
    {#snippet left()}<button class="link" onclick={cancel}>Cancel</button>{/snippet}
    {#snippet right()}<button class="link strong" disabled={!canSave} onclick={() => save()}>Save</button>{/snippet}
  </NavBar>

  {#if loaded}
    <div class="scroll" inert={scanning}>
      <div class="group">
        <label class="field" for="store">
          <span>Store</span>
          <select id="store" value={storeId} onchange={pickStore} class={[!storeId && 'placeholder']}>
            <option value="" disabled>Choose</option>
            {#each $stores ?? [] as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
            <option value="__new">New store…</option>
          </select>
        </label>
        <label class="field" for="date">
          <span>Date</span>
          <input id="date" type="date" bind:value={date} max={today()} required />
        </label>
      </div>
      {#if storeText && !storeId}<p class="group-note">The receipt says “{storeText}”. Choose the store, and it will be recognised next time.</p>{/if}

      {#if image}
        <div class="group">
          <button class="row chev" onclick={() => (photoOpen = true)}>
            <span class="grow">Receipt {image.mime === 'application/pdf' ? 'PDF' : 'Photo'}</span>
            {#if readBy}<span class="end muted">Read by {readBy}</span>{/if}
          </button>
        </div>
      {/if}
      {#if warnings.length}
        <p class="group-label"><span>Check these</span></p>
        <ul class="warnings">{#each warnings as w}<li>{w}</li>{/each}</ul>
      {/if}

      <p class="group-label">
        <span>Lines</span>
        {#if unmatched}<span class="badge warn">{unmatched} not matched</span>{/if}
      </p>
      <div class="group">
        {#each lines as line, i (line.id ?? i)}
          <LineRow {line} product={line.productId ? productById.get(line.productId) : undefined} newName={isNew(line) ? newProducts[line.id!].name : undefined} onclick={() => (editing = i)} />
        {/each}
        <button class="row action" onclick={() => (editing = 'new')}>Add Line</button>
      </div>

      <div class="group">
        {#if showDiscount}
          <MoneyInput id="rdiscount" label="Receipt discount" placeholder="0,00" bind:value={receiptDiscount} />
        {/if}
        <MoneyInput id="total" label="Till total" bind:value={totalPaid} />
        {#if adjustment !== 0}
          <div class="row">
            <span class="grow">Adjustment</span>
            <span class="end">{formatNOK(adjustment)}</span>
            <button class="link" onclick={() => (adjustment = 0)}>Remove</button>
          </div>
        {/if}
      </div>
      {#if !showDiscount}
        <button class="link more" onclick={() => (showDiscount = true)}>Add receipt discount or bonus</button>
      {:else}
        <p class="group-note">A discount on the whole receipt, such as redeemed bonus. It's already included in the till total.</p>
      {/if}
      {#each problems as p}<p class="error">{p}</p>{/each}
    </div>

    <footer aria-live="polite" inert={scanning}>
      {#if saveError}
        <p class="status off">{saveError}</p>
      {:else if !lines.length}
        <p class="status">Add the lines from your receipt.</p>
      {:else if totalPaid == null}
        <p class="status"><span>Lines add up to <strong class="num">{formatNOK(linesSum)}</strong></span><span>Enter the till total</span></p>
      {:else if diff === 0}
        <p class="status ok"><span>Matches the till total</span>{#if !storeId}<span class="hint">Choose a store to save</span>{/if}</p>
      {:else if diff != null}
        <p class="status off">
          <span><strong class="num">{formatNOK(Math.abs(diff))}</strong> {diff > 0 ? 'missing from the lines' : 'more than the till total'}</span>
          <button class="link" onclick={recordAdjustment}>Record as adjustment</button>
        </p>
      {/if}
    </footer>
  {/if}
  {#if scanning && scanFile}
    <Scan file={scanFile} onresult={applyScan} onmanual={manual} oncancel={leave} />
  {/if}
</div>

{#if editing != null}
  <LineSheet
    line={editing === 'new' ? null : lines[editing]}
    products={$products ?? []}
    hint={editing === 'new' ? undefined : hints[lines[editing].id ?? '']}
    pendingNew={editing === 'new' || !isNew(lines[editing]) ? undefined : newProducts[lines[editing].id!]}
    onsave={saveLine}
    ondelete={editing === 'new' ? undefined : () => typeof editing === 'number' && lines.splice(editing, 1)}
    onclose={() => (editing = null)}
  />
{/if}

{#if image}<Photo blob={image.blob} bind:open={photoOpen} />{/if}

<Sheet bind:open={storeSheet} title="New Store" action={{ label: 'Add', disabled: !newStoreName.trim(), run: addStore }}>
  <div class="group">
    <label class="field" for="store-name">
      <span class="sr">Name</span>
      <input id="store-name" class="left" placeholder="Store name, e.g. Rema 1000" bind:value={newStoreName} autocomplete="off" />
    </label>
  </div>
  <p class="group-note">Use the chain name, not the branch. Prices are compared per chain.</p>
  <p class="group-label"><span>Kind of store</span></p>
  <div class="segmented" role="group" aria-label="Kind of store">
    {#each groups as [value, label]}
      <button aria-pressed={newStoreGroup === value} onclick={() => (newStoreGroup = value)}>{label}</button>
    {/each}
  </div>
</Sheet>

<Sheet bind:open={dupSheet} title="Already Saved?">
  <p class="group-note top">You already saved a receipt from this store, on this date, with this total.</p>
  <div class="group">
    {#each duplicates as d (d.id)}
      <a class="row chev" href="#/receipts/{d.id}">
        <div class="grow">{storeName(d.storeId)}<div class="sub">{formatDay(d.date)}</div></div>
        <span class="end">{formatNOK(d.totalPaid)}</span>
      </a>
    {/each}
  </div>
  <div class="group">
    <button class="row action center" onclick={() => { dupSheet = false; save(true); }}>Save Anyway, It's a Different Receipt</button>
  </div>
</Sheet>

<Sheet bind:open={discardSheet} title="Discard Changes?">
  <p class="group-note top">What you entered on this receipt will be lost.</p>
  <div class="group">
    <button class="row destructive" onclick={() => { discardSheet = false; leave(); }}>Discard Changes</button>
    <button class="row action center" onclick={() => (discardSheet = false)}>Keep Editing</button>
  </div>
</Sheet>

<style>
  .editor { position: fixed; inset: 0; z-index: 30; background: var(--bg); display: flex; flex-direction: column; }
  .scroll { flex: 1; overflow-y: auto; padding: 16px 0 8px; max-width: 680px; width: 100%; margin: 0 auto; }
  select.placeholder { color: var(--text-3); }
  #date { text-align: right; }
  .left { text-align: left !important; }
  .more { margin: -16px 20px 24px; font-size: var(--fs-sub); }
  .center { justify-content: center; }
  .muted { color: var(--text-2); font-size: var(--fs-foot); }
  .warnings { margin: 0 16px 24px; padding: 12px 16px 12px 32px; border-radius: var(--radius); background: color-mix(in srgb, var(--warn) 14%, var(--surface)); font-size: var(--fs-sub); }
  .warnings li + li { margin-top: 6px; }
  .top { margin-top: 0; }
  footer { max-width: 680px; width: 100%; margin: 0 auto; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); background: var(--bar); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); box-shadow: 0 -0.5px 0 var(--separator); }
  .status { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; margin: 0; font-size: var(--fs-sub); color: var(--text-2); }
  .status.ok { color: var(--ok); font-weight: 600; }
  .status.off { color: var(--over); }
  .status .link { flex: none; padding-right: 0; }
  .hint { color: var(--text-2); font-weight: 400; }
  @media (min-width: 900px) { .editor { left: 220px; } }
</style>
