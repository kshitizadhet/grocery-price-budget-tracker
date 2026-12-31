<script lang="ts">
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import { go, parse, type Tab } from './router';
  import { toast } from './ui/toast.svelte';
  import ShoppingList from './screens/ShoppingList.svelte';
  import Receipts from './screens/Receipts.svelte';
  import Spending from './screens/Spending.svelte';
  import More from './screens/More.svelte';

  let route = $state(parse(location.hash));
  const tab = $derived(route.tab);
  // The receipt editor covers the screen: keep VoiceOver and keyboard out of what's behind it.
  const editing = $derived(tab === 'receipts' && (route.rest[0] === 'new' || route.rest[1] === 'edit'));

  const screens = { list: ShoppingList, receipts: Receipts, spending: Spending, more: More };
  const Screen = $derived(screens[tab]);

  const items: { tab: Tab; label: string; icon: string }[] = [
    { tab: 'list', label: 'List', icon: '☑︎' },
    { tab: 'receipts', label: 'Receipts', icon: '🧾' },
    { tab: 'spending', label: 'Spending', icon: '◔' },
    { tab: 'more', label: 'More', icon: '•••' },
  ];

  // On iOS the installed app and a Safari tab have separate storage (ARCHITECTURE §5).
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let showInstall = $state(!standalone && sessionStorage.getItem('installDismissed') !== '1');
  function dismissInstall() {
    sessionStorage.setItem('installDismissed', '1');
    showInstall = false;
  }

  const { needRefresh, updateServiceWorker } = useRegisterSW();
</script>

<svelte:window onhashchange={() => (route = parse(location.hash))} />

<div class="shell">
  <nav aria-label="Main" inert={editing}>
    {#each items.slice(0, 2) as item}
      <a href="#/{item.tab}" aria-current={tab === item.tab ? 'page' : undefined}>
        <span class="icon" aria-hidden="true">{item.icon}</span>{item.label}
      </a>
    {/each}
    <!-- Manual entry only for now; photo capture arrives with AI extraction. -->
    <button class="add" onclick={() => go('receipts/new')} aria-label="Add receipt">+</button>
    {#each items.slice(2) as item}
      <a href="#/{item.tab}" aria-current={tab === item.tab ? 'page' : undefined}>
        <span class="icon" aria-hidden="true">{item.icon}</span>{item.label}
      </a>
    {/each}
  </nav>

  <main>
    {#if showInstall}
      <div class="banner" role="note" inert={editing}>
        <div>
          <strong>Add to Home Screen</strong>
          <p>Tap Share, then “Add to Home Screen”. Data entered in this browser tab is kept separately from the installed app.</p>
        </div>
        <button onclick={dismissInstall} aria-label="Dismiss">✕</button>
      </div>
    {/if}
    <Screen rest={route.rest} />
  </main>

  {#if toast.current}
    <div class="toast" role="status">
      {toast.current.text}
      {#if toast.current.action}
        <button onclick={() => { toast.current?.action?.run(); toast.current = null; }}>{toast.current.action.label}</button>
      {/if}
    </div>
  {:else if $needRefresh}
    <div class="toast" role="status">
      New version available
      <button onclick={() => updateServiceWorker(true)}>Reload</button>
    </div>
  {/if}
</div>

<style>
  main {
    padding-top: env(safe-area-inset-top);
    padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 16px);
    max-width: 680px;
    margin: 0 auto;
  }
  nav {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 10;
    display: flex;
    justify-content: space-around;
    align-items: center;
    height: calc(var(--tabbar-h) + env(safe-area-inset-bottom));
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    background: var(--bar);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    border-top: 0.5px solid var(--separator);
  }
  nav a {
    flex: 1;
    min-height: 44px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 10px;
    font-weight: 500;
    color: var(--text-2);
    text-decoration: none;
  }
  nav a[aria-current='page'] { color: var(--accent); }
  .icon { font-size: 22px; line-height: 1; }
  .add {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 0;
    background: var(--accent);
    color: #fff;
    font-size: 30px;
    line-height: 1;
    box-shadow: 0 2px 8px #0003;
    flex: none;
  }

  .banner {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin: 12px 16px 4px;
    padding: 12px 14px;
    background: var(--surface);
    border-radius: var(--radius);
    font-size: 15px;
  }
  .banner p { margin: 2px 0 0; color: var(--text-2); }
  .banner button { border: 0; background: none; color: var(--text-2); min-width: 44px; min-height: 44px; margin: -12px -14px 0 0; }

  .toast {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 12px);
    z-index: 20;
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 10px 10px 16px;
    border-radius: 999px;
    background: var(--text);
    color: var(--bg);
    font-size: 15px;
  }
  .toast button { border: 0; border-radius: 999px; padding: 6px 14px; background: var(--accent); color: #fff; font-weight: 600; }

  /* Desktop: tab bar becomes a sidebar (ARCHITECTURE §3). */
  @media (min-width: 900px) {
    nav {
      inset: 0 auto 0 0;
      width: 200px;
      height: auto;
      flex-direction: column;
      justify-content: flex-start;
      align-items: stretch;
      gap: 4px;
      padding: 24px 12px;
      border-top: 0;
      border-right: 0.5px solid var(--separator);
    }
    nav a { flex: none; flex-direction: row; justify-content: flex-start; gap: 10px; padding: 0 12px; border-radius: 10px; font-size: 15px; }
    nav a[aria-current='page'] { background: var(--surface); }
    .icon { font-size: 18px; width: 22px; text-align: center; }
    .add { order: -1; width: auto; height: 40px; border-radius: 10px; font-size: 22px; margin-bottom: 12px; }
    /* centre the phone-width column in the space right of the sidebar */
    main { margin-left: calc(200px + max(0px, (100vw - 880px) / 2)); padding-bottom: 24px; }
    .toast { bottom: 24px; }
  }
</style>
