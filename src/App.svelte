<script lang="ts">
  import { flushSync, type Component } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import { handoff } from './ai/handoff';
  import { go, isEditor, parse, transition, type Tab } from './router';
  import Receipts from './screens/Receipts.svelte';
  import ShoppingList from './screens/ShoppingList.svelte';
  import Spending from './screens/Spending.svelte';
  import { loadEditor, loadMore } from './screens/lazy';
  import Icon, { type IconName } from './ui/Icon.svelte';
  import Sheet from './ui/Sheet.svelte';
  import { reducedMotion } from './ui/spring';
  import { toast } from './ui/toast.svelte';

  let route = $state(parse(location.hash));
  const editing = $derived(isEditor(route));
  // More is a lazy chunk, loaded on idle so it's ready before it's opened.
  let More = $state<Component<{ rest: string[] }>>();
  const screens = { list: ShoppingList, receipts: Receipts, spending: Spending };
  const Screen = $derived(route.tab === 'more' ? More : screens[route.tab]);
  const items: { tab: Tab; label: string; icon: IconName }[] = [
    { tab: 'list', label: 'List', icon: 'list' },
    { tab: 'receipts', label: 'Receipts', icon: 'receipt' },
    { tab: 'spending', label: 'Spending', icon: 'chart' },
    { tab: 'more', label: 'More', icon: 'more' },
  ];

  // Spatial transitions between screens where the browser supports them (Safari 18+).
  function navigate() {
    const next = parse(location.hash);
    const kind = transition(route, next);
    if (kind === 'none' || !document.startViewTransition || reducedMotion()) {
      route = next;
      return;
    }
    document.documentElement.dataset.nav = kind;
    document.startViewTransition(() => {
      route = next;
      flushSync();
    }).finished.finally(() => delete document.documentElement.dataset.nav);
  }

  let moreFailed = $state(false);
  const preload = () => {
    loadEditor().catch(() => {}); // retried when the editor is opened
    moreFailed = false;
    loadMore().then((m) => (More = m.default), () => (moreFailed = true));
  };
  $effect(() => {
    const t = setTimeout(preload, 800);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (route.tab === 'more') preload();
  });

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

  // Add: photo or file goes to the editor, which reads it with AI first (ARCHITECTURE §3, §6).
  let addOpen = $state(false);
  function picked(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    handoff.file = file;
    addOpen = false;
    go('receipts/new');
  }
</script>

<svelte:window onhashchange={navigate} />

<nav class="tabbar" aria-label="Main" inert={editing}>
  {#each items.slice(0, 2) as it (it.tab)}
    <a href="#/{it.tab}" aria-current={route.tab === it.tab ? 'page' : undefined}><Icon name={it.icon} />{it.label}</a>
  {/each}
  <button class="add" onclick={() => (addOpen = true)}>
    <span class="disc"><Icon name="plus" size={20} stroke={2.4} /></span>Add
  </button>
  {#each items.slice(2) as it (it.tab)}
    <a href="#/{it.tab}" aria-current={route.tab === it.tab ? 'page' : undefined}><Icon name={it.icon} />{it.label}</a>
  {/each}
</nav>

<main>
  {#if Screen}<Screen rest={route.rest} />
  {:else if route.tab === 'more' && moreFailed}
    <div class="failed"><p>This screen couldn't load. Check your connection.</p><button class="btn" onclick={preload}>Try Again</button></div>
  {/if}
  {#if showInstall}
    <aside class="install" inert={editing}>
      <p><strong>Install this app</strong> from Safari: Share, then Add to Home Screen. Data in this tab stays separate from the installed app.</p>
      <button class="link" onclick={dismissInstall}>Hide</button>
    </aside>
  {/if}
</main>

<Sheet bind:open={addOpen} title="Add Receipt">
  <div class="group">
    <label class="row action">Take Photo<input type="file" accept="image/*" capture="environment" hidden onchange={picked} /></label>
    <label class="row action">Choose Photo or PDF<input type="file" accept="image/*,application/pdf" hidden onchange={picked} /></label>
    <button class="row action" onclick={() => { addOpen = false; go('receipts/new'); }}>Enter Manually</button>
  </div>
</Sheet>

{#if toast.current}
  <div class="toast" role="status">
    <span>{toast.current.text}</span>
    {#if toast.current.action}
      <button onclick={() => { toast.current?.action?.run(); toast.current = null; }}>{toast.current.action.label}</button>
    {/if}
  </div>
{:else if $needRefresh}
  <div class="toast" role="status">
    <span>A new version is ready</span>
    <button onclick={() => updateServiceWorker(true)}>Reload</button>
  </div>
{/if}

<style>
  main { padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 24px); max-width: 680px; margin: 0 auto; }

  .tabbar {
    position: fixed; inset: auto 0 0 0; z-index: 10;
    display: grid; grid-template-columns: repeat(5, 1fr);
    height: calc(var(--tabbar-h) + env(safe-area-inset-bottom));
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    background: var(--bar);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    box-shadow: 0 -0.5px 0 var(--separator);
    view-transition-name: tabbar;
  }
  .tabbar a, .add {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
    font-size: var(--fs-cap); font-weight: 500; color: var(--text-2); text-decoration: none;
    border: 0; background: none; padding: 0;
  }
  .tabbar a[aria-current='page'] { color: var(--accent); }
  .tabbar a:active, .add:active { opacity: 0.5; }
  .disc { display: grid; place-items: center; width: 26px; height: 24px; border-radius: 8px; background: var(--accent); color: #fff; }

  .failed { padding: 18vh 40px 0; text-align: center; color: var(--text-2); font-size: var(--fs-sub); }
  .failed .btn { margin-top: 12px; }

  .install { display: flex; align-items: flex-start; gap: 8px; margin: 40px 16px 0; padding: 12px 8px 12px 16px; border-radius: var(--radius); background: var(--fill); font-size: var(--fs-foot); color: var(--text-2); }
  .install p { margin: 0; flex: 1; padding-top: 1px; }
  .install strong { color: var(--text); font-weight: 600; }
  .install .link { min-height: 0; font-size: var(--fs-foot); }

  .toast {
    position: fixed; z-index: 20; left: 50%; transform: translateX(-50%);
    bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 12px);
    display: flex; align-items: center; gap: 4px; padding: 6px 6px 6px 18px; border-radius: 999px;
    background: color-mix(in srgb, var(--text) 88%, transparent); color: var(--bg);
    backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
    font-size: var(--fs-sub); white-space: nowrap; box-shadow: 0 8px 24px #0003;
    animation: toast-in 0.35s cubic-bezier(0.32, 0.72, 0, 1);
  }
  .toast button { border: 0; border-radius: 999px; padding: 8px 14px; background: none; color: var(--accent); font-weight: 600; filter: brightness(1.15); }
  @keyframes toast-in { from { transform: translate(-50%, 16px); opacity: 0; } }

  /* Desktop: the tab bar becomes a sidebar; the phone-width column is centred in the remaining space. */
  @media (min-width: 900px) {
    .tabbar {
      inset: 0 auto 0 0; width: 220px; height: auto;
      display: flex; flex-direction: column; gap: 2px; padding: 20px 12px;
      box-shadow: 0.5px 0 0 var(--separator);
    }
    .tabbar a, .add { flex-direction: row; justify-content: flex-start; gap: 10px; min-height: 40px; padding: 0 10px; border-radius: 10px; font-size: var(--fs-sub); }
    .tabbar a[aria-current='page'] { background: var(--fill); }
    .add { order: -1; margin-bottom: 14px; color: var(--accent); font-weight: 600; }
    main { margin-left: calc(220px + max(0px, (100vw - 900px) / 2)); padding-bottom: 32px; }
    .toast { bottom: 24px; left: calc(50% + 110px); }
  }
</style>
