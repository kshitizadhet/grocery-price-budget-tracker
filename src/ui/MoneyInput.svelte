<script lang="ts">
  import { parseMoney, type Ore } from '../domain/money';
  // Text input that holds øre. Shows an error instead of guessing when the text can't be read.
  let { value = $bindable(null), label, placeholder = '0,00', id }: { value: Ore | null; label: string; placeholder?: string; id: string } = $props();
  let text = $state(value == null ? '' : (value / 100).toFixed(2).replace('.', ','));
  const invalid = $derived(text.trim() !== '' && parseMoney(text) == null);
  $effect(() => {
    value = text.trim() === '' ? null : parseMoney(text);
  });
</script>

<label class="field" for={id}>
  <span>{label}</span>
  <input {id} inputmode="decimal" autocomplete="off" {placeholder} bind:value={text} aria-invalid={invalid} class="num" />
  <em>kr</em>
</label>
{#if invalid}<p class="error" role="alert">Can't read “{text}”. Use e.g. 129,50</p>{/if}
