<script lang="ts">
  import { prepareFile, type Prepared } from '../ai/image';
  import { AiError, loadAiSettings, PROVIDERS, type ProviderConfig } from '../ai/provider';
  import { findSameFile, readReceipt } from '../ai/scan';
  import type { AiDraft } from '../ai/validate';
  import type { Receipt } from '../db/schema';
  import { formatDay } from '../domain/dates';

  // Reads a receipt file with the first AI provider. On failure it offers the next provider, a retry or manual entry,
  // and never switches provider on its own, so a paid key is only used when you choose it (PRS §15.5).
  let { file, onresult, onmanual, oncancel }: {
    file: File;
    onresult: (d: AiDraft, p: Prepared, cfg: ProviderConfig) => void;
    onmanual: (p: Prepared | null) => void;
    oncancel: () => void;
  } = $props();

  type Step = { kind: 'preparing' } | { kind: 'reading'; label: string } | { kind: 'error'; message: string } | { kind: 'duplicate'; receipt: Receipt } | { kind: 'nokey'; keyMissing: boolean };
  let step = $state<Step>({ kind: 'preparing' });
  let prepared = $state.raw<Prepared | null>(null);
  let providers = $state.raw<ProviderConfig[]>([]);
  let index = $state(0);
  let preview = $state('');
  let cancelled = false;

  $effect(() => {
    start();
    return () => {
      cancelled = true;
      if (preview) URL.revokeObjectURL(preview);
    };
  });

  async function start() {
    try {
      prepared = await prepareFile(file);
    } catch (e) {
      return (step = { kind: 'error', message: e instanceof Error ? e.message : "This file couldn't be opened." });
    }
    if (prepared.image.mime.startsWith('image/')) preview = URL.createObjectURL(prepared.image.blob);
    const same = await findSameFile(prepared.fileHash);
    if (same) return (step = { kind: 'duplicate', receipt: same });
    const all = (await loadAiSettings()).providers;
    providers = all.filter((c) => c.apiKey); // restored from a backup without its key: skipped until the key is added
    if (!providers.length) return (step = { kind: 'nokey', keyMissing: all.length > 0 });
    run(0);
  }

  async function run(i: number) {
    if (!prepared) return;
    index = i;
    const cfg = providers[i];
    step = { kind: 'reading', label: PROVIDERS[cfg.provider].label };
    try {
      const draft = await readReceipt(cfg, prepared.image);
      if (!cancelled) onresult(draft, prepared, cfg);
    } catch (e) {
      console.error(e);
      step = { kind: 'error', message: e instanceof AiError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : e}` };
    }
  }
  const next = $derived(providers[index + 1]);
</script>

<div class="scan" aria-live="polite">
  {#if preview}<img src={preview} alt="" />{/if}
  <div class="panel">
    {#if step.kind === 'preparing' || step.kind === 'reading'}
      <p class="title"><span class="spinner" aria-hidden="true"></span>{step.kind === 'reading' ? `Reading with ${step.label}…` : 'Preparing…'}</p>
      <p class="note">This usually takes a few seconds. Nothing is saved until you review it.</p>
      <div class="group"><button class="row action center" onclick={oncancel}>Cancel</button></div>
    {:else if step.kind === 'error'}
      <p class="title">Couldn't read the receipt</p>
      <p class="note">{step.message}</p>
      <div class="group">
        {#if prepared && next}<button class="row action center" onclick={() => run(index + 1)}>Try with {PROVIDERS[next.provider].label}</button>{/if}
        {#if prepared && providers.length}<button class="row action center" onclick={() => run(index)}>Try Again</button>{/if}
        <button class="row action center" onclick={() => onmanual(prepared)}>Enter Manually</button>
        <button class="row action center" onclick={oncancel}>Cancel</button>
      </div>
    {:else if step.kind === 'duplicate'}
      <p class="title">Already saved</p>
      <p class="note">This file was already saved as a receipt from {formatDay(step.receipt.date)}.</p>
      <div class="group">
        <button class="row action center" onclick={() => location.replace(`#/receipts/${step.kind === 'duplicate' ? step.receipt.id : ''}`)}>Open Saved Receipt</button>
        <button class="row action center" onclick={oncancel}>Cancel</button>
      </div>
    {:else}
      {#if step.kind === 'nokey' && step.keyMissing}
        <p class="title">AI key needed</p>
        <p class="note">Your AI provider came back from a backup, but keys are never included. Add the key again in More → AI. You can still enter this receipt by hand.</p>
      {:else}
        <p class="title">No AI provider set up</p>
        <p class="note">To read receipts automatically, add a provider and its key in More → AI. You can still enter this receipt by hand.</p>
      {/if}
      <div class="group">
        <button class="row action center" onclick={() => location.replace('#/more/ai')}>{step.kind === 'nokey' && step.keyMissing ? 'Add Key' : 'Set Up AI'}</button>
        <button class="row action center" onclick={() => onmanual(prepared)}>Enter Manually</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .scan { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; justify-content: flex-end; background: var(--bg); overflow: hidden; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.25; filter: blur(2px); }
  .panel { position: relative; max-width: 680px; width: 100%; margin: 0 auto; padding: 64px 0 calc(16px + env(safe-area-inset-bottom)); background: linear-gradient(transparent, var(--bg) 48px); }
  .title { display: flex; align-items: center; gap: 10px; margin: 0 20px 6px; font-size: var(--fs-title3); font-weight: 600; }
  .note { margin: 0 20px 20px; color: var(--text-2); font-size: var(--fs-sub); }
  .center { justify-content: center; }
  .spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--separator); border-top-color: var(--accent); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
</style>
