<script lang="ts">
  import Sheet from './Sheet.svelte';

  // The receipt photo (or PDF) in a sheet, to check the review against the original.
  let { blob, open = $bindable(false) }: { blob: Blob; open: boolean } = $props();
  const pdf = $derived(blob.type === 'application/pdf');
  let url = $state('');
  $effect(() => {
    const u = URL.createObjectURL(blob);
    url = u;
    return () => URL.revokeObjectURL(u);
  });
</script>

<Sheet bind:open title="Receipt" close="Done">
  {#if pdf}
    <div class="group"><a class="row chev" href={url} target="_blank" rel="noopener"><span class="grow">Open PDF</span></a></div>
  {:else if url}
    <img src={url} alt="Receipt" />
  {/if}
</Sheet>

<style>
  img { display: block; width: calc(100% - 32px); margin: 0 16px 24px; border-radius: var(--radius); }
</style>
