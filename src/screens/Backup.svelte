<script lang="ts">
  import { liveQuery } from 'dexie';
  import { backupFileName, BackupInvalidError, createBackup, parseBackup, restoreBackup, type Restorable } from '../backup/backup';
  import { loadAiSettings } from '../ai/provider';
  import { db } from '../db/schema';
  import { ago, formatDay, toIsoDate, today } from '../domain/dates';
  import NavBar from '../ui/NavBar.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { showToast } from '../ui/toast.svelte';

  let { rest: _ }: { rest: string[] } = $props();

  const lastBackupAt = liveQuery(() => db.settings.get('lastBackupAt').then((s) => (s?.value as string | undefined) ?? null));
  const receiptCount = liveQuery(() => db.receipts.count());
  const imageCount = liveQuery(() => db.images.count());

  let includeImages = $state(true);
  let busy = $state(false);
  let ready = $state<File | null>(null); // built, waiting for a tap Safari accepts as permission to share
  let error = $state('');
  let pending = $state.raw<Restorable | null>(null); // raw: IndexedDB can't store $state proxies
  let sheetOpen = $state(false);
  // Set after a restore: backups carry the AI provider and model, never the key (PRS §15.5).
  let needsAiKey = $state<'setup' | 'key' | null>(null);
  let input: HTMLInputElement;

  function lastText(at: string | null | undefined) {
    if (at === undefined) return ' ';
    if (at === null) return 'Never';
    const text = ago(toIsoDate(new Date(at)));
    return text[0].toUpperCase() + text.slice(1);
  }
  const s = $derived(pending?.summary);
  const iosSwitch = { switch: '' }; // native iOS switch (Safari 17.4+); a checkbox elsewhere
  const day = (iso: string | null) => (iso ? formatDay(iso) : '');

  async function exportData() {
    busy = true;
    try {
      const file = ready ?? new File([JSON.stringify(await createBackup(includeImages))], backupFileName(today()), { type: 'application/json' });
      ready = null;
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (e) {
          const name = (e as Error).name;
          // Building a large backup can outlast the tap, and then Safari refuses to share: keep it for one more tap.
          if (name === 'NotAllowedError') ready = file;
          if (name === 'NotAllowedError' || name === 'AbortError') return;
          throw e;
        }
      } else {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      }
      await db.settings.put({ key: 'lastBackupAt', value: new Date().toISOString() });
      showToast('Backup saved');
    } catch {
      showToast("Couldn't create the backup");
    } finally {
      busy = false;
    }
  }

  async function pick() {
    const file = input.files?.[0];
    input.value = ''; // picking the same file again still fires change
    if (!file) return;
    error = '';
    try {
      pending = parseBackup(await file.text());
      sheetOpen = true;
    } catch (e) {
      error = e instanceof BackupInvalidError ? e.message : "This file can't be read.";
    }
  }

  async function restore() {
    if (!pending) return;
    busy = true;
    try {
      await restoreBackup(pending);
      const { providers } = await loadAiSettings();
      needsAiKey = !providers.length ? 'setup' : providers.some((c) => c.apiKey) ? null : 'key';
      showToast(`Restored ${pending.summary.receipts} ${pending.summary.receipts === 1 ? 'receipt' : 'receipts'}`);
    } catch {
      error = 'Restoring failed, so nothing was changed. Your data is as it was.';
    } finally {
      busy = false;
      sheetOpen = false;
    }
  }
</script>

<NavBar title="Backup" back={{ href: '#/more', label: 'More' }} />

<div class="group">
  <div class="row"><span class="grow">Last backup</span><span class="end muted">{lastText($lastBackupAt)}</span></div>
</div>

<p class="group-label">Export</p>
<div class="group">
  {#if $imageCount}
    <label class="row">
      <span class="grow">Include receipt photos</span>
      <input type="checkbox" {...iosSwitch} bind:checked={includeImages} disabled={!!ready} />
    </label>
  {/if}
  <button class="row action" onclick={exportData} disabled={busy}>{ready ? 'Share Backup File' : busy && !sheetOpen ? 'Preparing…' : 'Export Backup'}</button>
</div>
<p class="group-note">
  {#if ready}Your backup is ready. Tap again to save it.{:else}Saves all your receipts, products, stores and settings to one file. Keep it in Files or iCloud Drive. Your AI key is never included.{/if}
</p>

<p class="group-label">Restore</p>
<div class="group">
  <button class="row action" onclick={() => input.click()} disabled={busy}>Restore from Backup…</button>
</div>
<input bind:this={input} class="sr" type="file" accept=".json,application/json" onchange={pick} tabindex="-1" aria-hidden="true" />
{#if needsAiKey}
  <div class="group">
    <a class="row chev" href="#/more/ai"><span class="grow">{needsAiKey === 'key' ? 'Add Your AI Key' : 'Set Up AI Receipt Reading'}</span></a>
  </div>
  <p class="group-note">
    {#if needsAiKey === 'key'}Restored, including your AI provider. Keys are never part of backups, so add yours again to scan receipts.
    {:else}Restored. This backup has no AI provider. Add one with its key to scan receipts.{/if}
  </p>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{:else if !needsAiKey}
  <p class="group-note">Replaces everything in the app with the backup. You'll see what's in it before anything changes.</p>
{/if}

<Sheet bind:open={sheetOpen} title="Restore Backup" onclosed={() => (pending = null)}>
  {#if pending && s}
    <p class="group-label">Backup from {day(toIsoDate(new Date(pending.exportedAt)))}</p>
    <div class="group">
      <div class="row">
        <span class="grow">Receipts{#if s.from}<div class="sub">{s.from === s.to ? day(s.from) : `${day(s.from)} – ${day(s.to)}`}</div>{/if}</span>
        <span class="end">{s.receipts}</span>
      </div>
      <div class="row"><span class="grow">Products</span><span class="end">{s.products}</span></div>
      <div class="row"><span class="grow">Stores</span><span class="end">{s.stores}</span></div>
      <div class="row"><span class="grow">Receipt photos</span><span class="end">{s.images}</span></div>
    </div>
    {#if pending.warnings.length}
      <p class="group-note warn">{pending.warnings.length === 1 ? pending.warnings[0] : `${pending.warnings.length} receipts don't add up to their totals.`} They'll be restored as they are.</p>
    {/if}

    <p class="note">
      {#if $receiptCount}This replaces the {$receiptCount} {$receiptCount === 1 ? 'receipt' : 'receipts'} and everything else on this device. It can't be undone.
      {:else}This replaces everything on this device.{/if}
    </p>
    <div class="group">
      {#if $receiptCount}
        <button class="row action" onclick={exportData} disabled={busy}>{ready ? 'Share Backup File' : 'Back Up Current Data First'}</button>
      {/if}
      <button class="row destructive" onclick={restore} disabled={busy}>Replace All Data</button>
    </div>
  {/if}
</Sheet>

<style>
  .muted { color: var(--text-2); }
  .row:disabled { color: var(--text-3); }
  label.row { cursor: pointer; }
  input[type='checkbox'] { flex: none; margin: 0; accent-color: var(--accent); }
  .warn { color: var(--warn); margin-top: -16px; }
  .note { margin: 0 32px 12px; font-size: var(--fs-foot); color: var(--text-2); }
</style>
