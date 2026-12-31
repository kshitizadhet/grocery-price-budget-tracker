<script lang="ts">
  import type { Snippet } from 'svelte';
  // Bottom sheet on a native <dialog>: focus trap, Esc to close and an inert background for free.
  let { open = $bindable(false), title, children, footer }: { open: boolean; title: string; children: Snippet; footer?: Snippet } = $props();
  let dialog: HTMLDialogElement;

  // Close only for taps outside the sheet's box (the backdrop), not taps on the sheet itself.
  function closeOnBackdrop(e: MouseEvent) {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) open = false;
  }

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} onclick={closeOnBackdrop} aria-label={title}>
  {#if open}
    <header>
      <h2>{title}</h2>
      <button class="close" onclick={() => (open = false)} aria-label="Close">✕</button>
    </header>
    <div class="body">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  {/if}
</dialog>

<style>
  dialog {
    position: fixed;
    inset: auto 0 0 0;
    margin: 0 auto;
    width: 100%;
    max-width: 680px;
    max-height: 92dvh;
    padding: 0;
    border: 0;
    border-radius: 14px 14px 0 0;
    background: var(--bg);
    color: var(--text);
    display: flex;
    flex-direction: column;
    transition: transform 0.3s cubic-bezier(0.32, 0.72, 0, 1), overlay 0.3s allow-discrete, display 0.3s allow-discrete;
    transform: translateY(100%);
  }
  dialog:not([open]) { display: none; }
  dialog[open] { transform: none; }
  @starting-style { dialog[open] { transform: translateY(100%); } }
  dialog::backdrop { background: #0006; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 6px; }
  h2 { margin: 0; font-size: 20px; font-weight: 700; }
  .close { border: 0; width: 30px; height: 30px; border-radius: 50%; background: var(--fill); color: var(--text-2); font-size: 14px; }
  .body { overflow-y: auto; padding: 8px 0 16px; flex: 1; } /* groups bring their own 16px inset */
  footer { padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 0.5px solid var(--separator); }
  .body:last-child { padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
</style>
