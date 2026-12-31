<script lang="ts">
  import type { Snippet } from 'svelte';
  import { project, rubberband, spring, velocityOf, type Spring } from './spring';

  // Bottom sheet on a native <dialog> (focus trap, Esc, inert background). Drag the top area to dismiss:
  // tracks the finger 1:1, keeps the flick's velocity, and can be grabbed again mid-animation.
  let { open = $bindable(false), title, close = 'Cancel', action, onclosed, children }: {
    open: boolean;
    title: string;
    close?: string; // 'Done' for a sheet with nothing to cancel
    action?: { label: string; disabled?: boolean; run: () => void };
    onclosed?: () => void; // after the close animation: safe to unmount the sheet
    children: Snippet;
  } = $props();

  let dialog: HTMLDialogElement;
  let y = 0;
  let height = 1;
  let anim: Spring | null = null;
  let closing = false;

  function set(v: number) {
    y = v;
    dialog.style.transform = `translateY(${v}px)`;
    dialog.style.setProperty('--sheet-progress', String(Math.max(0, Math.min(1, 1 - v / height))));
  }
  function animateTo(to: number, velocity = 0, opts = { response: 0.35, damping: 1 }) {
    anim?.stop();
    anim = spring(y, to, velocity, set, opts);
    return anim.done;
  }
  async function dismiss(velocity = 0) {
    if (closing) return;
    closing = true;
    await animateTo(height, velocity);
    if (closing) dialog.close();
  }

  $effect(() => () => anim?.stop()); // never animate a removed element

  $effect(() => {
    if (open && !dialog.open) {
      closing = false;
      dialog.showModal();
      dialog.focus(); // not the Cancel button: no focus ring, no keyboard pop
      height = dialog.offsetHeight;
      set(height);
      animateTo(0);
    } else if (!open && dialog.open) dismiss();
  });

  // Drag to dismiss
  let samples: { y: number; t: number }[] = [];
  let startY = 0, startOffset = 0, dragging = false;
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    anim?.stop(); // grab it mid-flight: continue from where it is on screen
    closing = false;
    dragging = true;
    startY = e.clientY;
    startOffset = y;
    samples = [{ y: e.clientY, t: e.timeStamp }];
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* keeps working without capture */ }
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const raw = startOffset + e.clientY - startY;
    set(raw < 0 ? rubberband(raw, height) : raw);
    samples.push({ y: e.clientY, t: e.timeStamp });
    if (samples.length > 8) samples.shift();
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    const v = velocityOf(samples);
    if (y + project(v) > height * 0.4) dismiss(v);
    else animateTo(0, v, { response: 0.3, damping: 0.8 });
  }
</script>

<dialog
  bind:this={dialog}
  tabindex="-1"
  aria-label={title}
  onclose={() => { closing = false; open = false; onclosed?.(); }}
  oncancel={(e) => { e.preventDefault(); dismiss(); }}
  onclick={(e) => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)) dismiss();
  }}
>
  {#if open}
    <!-- svelte-ignore a11y_no_static_element_interactions (drag is a shortcut; Cancel is the accessible way out) -->
    <header onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
      <div class="grabber" aria-hidden="true"></div>
      <button class="link" onclick={() => dismiss()}>{close}</button>
      <h2>{title}</h2>
      <div class="end">
        {#if action}<button class="link strong" disabled={action.disabled} onclick={action.run}>{action.label}</button>{/if}
      </div>
    </header>
    <div class="body">{@render children()}</div>
  {/if}
</dialog>

<style>
  dialog {
    /* top-anchored, full height (iOS large detent): the on-screen keyboard covers the bottom, never the fields */
    position: fixed; inset: calc(env(safe-area-inset-top) + 12px) 0 0 0; margin: 0 auto;
    width: 100%; max-width: 680px; height: auto; max-height: none;
    padding: 0; border: 0; border-radius: 14px 14px 0 0;
    background: var(--bg); color: var(--text);
    flex-direction: column; will-change: transform;
    box-shadow: 0 -1px 0 #ffffff1a;
  }
  dialog[open] { display: flex; }
  dialog:focus { outline: none; }
  dialog::backdrop { background: rgb(0 0 0 / calc(0.4 * var(--sheet-progress, 1))); }
  header {
    position: relative; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
    padding: 14px 8px 4px; touch-action: none; cursor: grab; user-select: none;
  }
  .grabber { position: absolute; top: 6px; left: 50%; translate: -50% 0; width: 36px; height: 5px; border-radius: 3px; background: var(--text-3); }
  header > .link { justify-self: start; }
  .end { justify-self: end; }
  h2 { margin: 0; font-size: 1rem; font-weight: 600; text-align: center; }
  .body { overflow-y: auto; overscroll-behavior: contain; padding: 12px 0 calc(16px + env(safe-area-inset-bottom)); flex: 1; }
  @media (prefers-reduced-motion: reduce) {
    dialog { transform: none !important; }
  }
</style>
