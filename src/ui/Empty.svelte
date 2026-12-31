<script lang="ts">
  let { title, icon, text }: { title: string; icon: string; text: string } = $props();
</script>

<h1 class="title">{title}</h1>
<div class="empty">
  <div class="icon" aria-hidden="true">{icon}</div>
  <p>{text}</p>
</div>

<style>
  .empty { display: grid; place-items: center; text-align: center; padding: 25vh 32px 0; color: var(--text-2); }
  .icon { font-size: 48px; margin-bottom: 12px; filter: grayscale(0.3); }
  p { margin: 0; max-width: 28ch; }
</style>
