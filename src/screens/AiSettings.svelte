<script lang="ts">
  import { loadAiSettings, PROVIDERS, saveAiSettings, testConnection, type ProviderConfig, type ProviderId } from '../ai/provider';
  import NavBar from '../ui/NavBar.svelte';
  import Sheet from '../ui/Sheet.svelte';

  // Providers in priority order: the first reads every receipt, the others are offered when it fails (PRS §15.5).
  let providers = $state<ProviderConfig[]>([]);
  $effect(() => {
    loadAiSettings().then((s) => (providers = s.providers));
  });
  const persist = () => saveAiSettings({ providers });

  let editing = $state<number | 'new' | null>(null);
  let sheetOpen = $state(false);
  let provider = $state<ProviderId>('gemini');
  let model = $state('');
  let apiKey = $state('');
  let test = $state<{ state: 'idle' | 'testing' | 'ok' } | { state: 'failed'; message: string }>({ state: 'idle' });

  const ids = Object.keys(PROVIDERS) as ProviderId[];
  const unused = $derived(ids.filter((p) => !providers.some((c) => c.provider === p)));
  const canSave = $derived(!!model.trim() && !!apiKey.trim());

  function open(i: number | 'new') {
    editing = i;
    const c = i === 'new' ? { provider: unused[0], model: PROVIDERS[unused[0]].model, apiKey: '' } : providers[i];
    ({ provider, model, apiKey } = c);
    test = { state: 'idle' };
    sheetOpen = true;
  }
  function pick(p: ProviderId) {
    provider = p;
    model = PROVIDERS[p].model;
    test = { state: 'idle' };
  }
  async function save() {
    const c = { provider, model: model.trim(), apiKey: apiKey.trim() };
    if (editing === 'new') providers.push(c);
    else if (editing != null) providers[editing] = c;
    await persist();
    sheetOpen = false;
  }
  async function remove() {
    if (typeof editing === 'number') providers.splice(editing, 1);
    await persist();
    sheetOpen = false;
  }
  async function moveUp(i: number) {
    [providers[i - 1], providers[i]] = [providers[i], providers[i - 1]];
    await persist();
  }
  async function runTest() {
    test = { state: 'testing' };
    try {
      await testConnection({ provider, model: model.trim(), apiKey: apiKey.trim() });
      test = { state: 'ok' };
    } catch (e) {
      test = { state: 'failed', message: e instanceof Error ? e.message : String(e) };
    }
  }
</script>

<NavBar title="AI" back={{ href: '#/more', label: 'More' }} />

<p class="group-label"><span>Providers</span></p>
<div class="group">
  {#each providers as c, i (c.provider)}
    <div class="row">
      <button class="grow plain" onclick={() => open(i)}>
        {PROVIDERS[c.provider].label}
        <div class="sub">{#if !c.apiKey}<span class="need">Key needed</span>{' · '}{/if}{c.model}{i === 0 ? ' · reads every receipt' : ' · fallback'}</div>
      </button>
      {#if i > 0}<button class="link" onclick={() => moveUp(i)} aria-label="Move {PROVIDERS[c.provider].label} up">Move Up</button>{/if}
    </div>
  {/each}
  {#if unused.length}<button class="row action" onclick={() => open('new')}>Add Provider</button>{/if}
</div>
<p class="group-note">
  The first provider reads every receipt. If it fails, for example when a free limit is reached, you can retry with the next one.
  It never switches on its own, so a paid key is only used when you tap it.
</p>

<p class="group-label"><span>About your keys</span></p>
<p class="group-note solo">
  Keys are stored only on this device and are never included in backups; the provider and model are. Scripts on this page could read a key, and so could
  someone with your unlocked phone. Use a key made just for this app, with a spending limit where the provider offers one,
  and replace it if in doubt. Free tiers may use your receipts to train their models.
</p>

{#if editing != null}
  <Sheet bind:open={sheetOpen} title={editing === 'new' ? 'Add Provider' : PROVIDERS[provider].label} onclosed={() => (editing = null)} action={{ label: 'Save', disabled: !canSave, run: save }}>
    {#if editing === 'new'}
      <div class="segmented" role="group" aria-label="Provider">
        {#each unused as p}<button aria-pressed={provider === p} onclick={() => pick(p)}>{PROVIDERS[p].label}</button>{/each}
      </div>
    {/if}
    <div class="group">
      <label class="field" for="ai-model">
        <span>Model</span>
        <input id="ai-model" bind:value={model} placeholder={provider === 'openrouter' ? 'e.g. a :free vision model' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" oninput={() => (test = { state: 'idle' })} />
      </label>
      <label class="field" for="ai-key">
        <span>Key</span>
        <input id="ai-key" type="password" bind:value={apiKey} placeholder="Paste your API key" autocomplete="off" oninput={() => (test = { state: 'idle' })} />
      </label>
    </div>
    <p class="group-note"><a href={PROVIDERS[provider].keyUrl} target="_blank" rel="noopener">Get a {PROVIDERS[provider].label} key</a>. The model must read images.</p>

    <div class="group">
      <button class="row action" disabled={!canSave || test.state === 'testing'} onclick={runTest}>
        <span class="grow">{test.state === 'testing' ? 'Testing…' : 'Test Connection'}</span>
        {#if test.state === 'ok'}<span class="end ok">Works</span>{/if}
      </button>
    </div>
    {#if test.state === 'failed'}<p class="error" role="alert">{test.message}</p>{/if}

    {#if editing !== 'new'}
      <div class="group"><button class="row destructive" onclick={remove}>Remove Provider</button></div>
    {/if}
  </Sheet>
{/if}

<style>
  .plain { border: 0; background: none; padding: 0; text-align: left; color: inherit; font: inherit; }
  .ok { color: var(--ok); font-weight: 600; }
  .need { color: var(--warn); font-weight: 500; }
  .solo { margin-top: 0; } /* .group-note tucks under a group; this one follows a label */
  .group-note a { color: var(--accent); }
</style>
