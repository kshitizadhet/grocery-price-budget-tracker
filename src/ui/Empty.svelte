<script lang="ts">
  let { title, icon, text }: { title: string; icon: string; text: string } = $props();
</script>

<header><h1>{title}</h1></header>
<div class="empty">
  <div class="icon" aria-hidden="true">{icon}</div>
  <p>{text}</p>
</div>

<style>
  header { padding: 8px 16px 0; }
  h1 { font-size: 34px; font-weight: 700; letter-spacing: 0.01em; margin: 0; }
  .empty { display: grid; place-items: center; text-align: center; padding: 25vh 32px 0; color: var(--text-2); }
  .icon { font-size: 48px; margin-bottom: 12px; filter: grayscale(0.3); }
  p { margin: 0; max-width: 28ch; }
</style>
