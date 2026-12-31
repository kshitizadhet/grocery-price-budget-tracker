<script lang="ts">
  import Empty from '../ui/Empty.svelte';
  let { rest: _ }: { rest: string[] } = $props();
</script>
<Empty title="More" icon="⚙️" text="Products, stores, categories and backup will live here." />
