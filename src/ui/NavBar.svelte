<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  // iOS navigation bar: the large title scrolls away and reappears small in the bar, with a hairline
  // only once content is underneath it.
  let { title, large = true, back, left, right }: {
    title: string;
    large?: boolean;
    back?: { href: string; label: string };
    left?: Snippet;
    right?: Snippet;
  } = $props();

  let bar: HTMLElement;
  let heading = $state<HTMLElement>();
  let scrolled = $state(false);

  $effect(() => {
    if (!heading) return;
    const io = new IntersectionObserver(([e]) => (scrolled = !e.isIntersecting), { rootMargin: `-${bar.offsetHeight}px 0px 0px 0px` });
    io.observe(heading);
    return () => io.disconnect();
  });
</script>

<header bind:this={bar} class={['bar', (scrolled || !large) && 'edge']}>
  <div class="side">
    {#if back}
      <a class="back" href={back.href}><Icon name="chevron-left" size={26} stroke={2.2} />{back.label}</a>
    {:else if left}{@render left()}{/if}
  </div>
  {#if large}
    <div class={['inline', scrolled && 'show']} aria-hidden="true">{title}</div>
  {:else}
    <h1 class="inline show">{title}</h1>
  {/if}
  <div class="side end">{#if right}{@render right()}{/if}</div>
</header>
{#if large}<h1 class="large" bind:this={heading}>{title}</h1>{/if}

<style>
  .bar {
    position: sticky; top: 0; z-index: 5;
    display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
    min-height: calc(44px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 8px 0;
    background: transparent; transition: background-color 0.2s, box-shadow 0.2s;
  }
  .bar.edge {
    background: var(--bar);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    box-shadow: 0 0.5px 0 var(--separator);
  }
  .side { display: flex; align-items: center; min-width: 0; }
  .end { justify-content: flex-end; }
  .inline { margin: 0; font-size: 1rem; font-weight: 600; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 60vw; opacity: 0; transition: opacity 0.2s; }
  .inline.show { opacity: 1; }
  .back { display: inline-flex; align-items: center; min-height: 44px; padding-right: 8px; margin-left: -6px; color: var(--accent); text-decoration: none; }
  .back:active { opacity: 0.4; }
  .large { margin: 0; padding: 2px 16px 12px; font-size: var(--fs-large); font-weight: 700; line-height: 1.1; letter-spacing: -0.01em; overflow-wrap: anywhere; }
</style>
