<script lang="ts">
  import Empty from '../ui/Empty.svelte';
  let { rest: _ }: { rest: string[] } = $props();
</script>
<Empty title="Spending" icon="📊" text="Set a monthly budget to track your grocery spending." />
