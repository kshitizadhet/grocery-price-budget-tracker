<script lang="ts">
  import Empty from '../ui/Empty.svelte';
  let { rest: _ }: { rest: string[] } = $props();
</script>
<Empty title="List" icon="🛒" text="Your shopping list is empty." />
