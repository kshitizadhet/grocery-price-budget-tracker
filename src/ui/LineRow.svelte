<script lang="ts" module>
  import type { LineKind } from '../domain/receipt';
  export const KIND_LABEL: Record<LineKind, string> = {
    product: 'Product', pant: 'Pant', pant_return: 'Pant return', non_grocery: 'Not groceries', other: 'Other (bag, fee…)',
  };
</script>

<script lang="ts">
  import { formatNOK } from '../domain/money';
  import { formatAmount, formatUnitPrice, unitPrice } from '../domain/units';
  import type { LineDraft } from '../db/receipts';
  import type { Product } from '../db/schema';

  // newName: a product that will be created when the receipt is saved.
  let { line, product, newName, onclick }: { line: LineDraft; product?: Product; newName?: string; onclick?: () => void } = $props();

  const name = $derived(line.kind !== 'product' ? KIND_LABEL[line.kind] : (product?.name ?? newName ?? null));
  const amount = $derived(formatAmount(line.quantity, line.measure));
  const perUnit = $derived(product && line.kind === 'product' ? unitPrice(line, product) : null);
  const sub = $derived([amount, perUnit != null && product ? formatUnitPrice(perUnit, product.compareBy) : ''].filter(Boolean).join(' · '));
</script>

{#snippet content()}
  <div class="grow">
    {#if line.rawText}<div class="raw">{line.rawText}</div>{/if}
    <div class="name">
      {#if name}{name}{#if !product && newName && line.kind === 'product'} <span class="badge">New</span>{/if}{:else}<span class="badge warn">Unmatched</span>{/if}
    </div>
    {#if sub}<div class="sub num">{sub}</div>{/if}
  </div>
  <div class="end">
    <div>{formatNOK(line.paid)}</div>
    {#if line.lineDiscount > 0}
      <div class="sub"><s>{formatNOK(line.originalAmount)}</s> <span class="badge offer">−{formatNOK(line.lineDiscount)}</span></div>
    {/if}
  </div>
{/snippet}

{#if onclick}
  <button type="button" class="row line chev" {onclick}>{@render content()}</button>
{:else}
  <div class="row line">{@render content()}</div>
{/if}

<style>
  .line { align-items: flex-start; }
  .raw { font-size: var(--fs-cap); color: var(--text-2); font-family: ui-monospace, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .name { overflow: hidden; text-overflow: ellipsis; }
  .end { flex: none; }
</style>
