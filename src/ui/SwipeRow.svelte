<script lang="ts">
  import type { Snippet } from 'svelte';
  import { project, spring, velocityOf, type Spring } from './spring';

  // Swipe left to delete, as in Reminders. Tracks the finger 1:1, keeps the flick's velocity, springs back if not far enough.
  // A shortcut only: every caller must also offer delete some other way (VoiceOver, keyboard).
  let { ondelete, children }: { ondelete: () => void; children: Snippet } = $props();

  let el: HTMLElement;
  let behind: HTMLElement;
  let x = 0;
  let anim: Spring | null = null;
  let start: { x: number; y: number; offset: number } | null = null;
  let horizontal: boolean | null = null; // decided after the first few px, so vertical scrolling is left alone
  let dragged = false;
  let samples: { y: number; t: number }[] = [];

  function set(v: number) {
    x = v;
    el.style.transform = v ? `translateX(${v}px)` : '';
    behind.style.visibility = v ? 'visible' : 'hidden'; // else it bleeds at rounded corners
  }
  function animateTo(to: number, velocity = 0) {
    anim?.stop();
    anim = spring(x, to, velocity, set, { response: 0.3, damping: 1 });
    return anim.done;
  }
  $effect(() => () => anim?.stop());

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    anim?.stop();
    start = { x: e.clientX, y: e.clientY, offset: x };
    horizontal = null;
    dragged = false;
    samples = [{ y: e.clientX, t: e.timeStamp }];
  }
  function move(e: PointerEvent) {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (horizontal === null && Math.hypot(dx, dy) > 8) {
      horizontal = Math.abs(dx) > Math.abs(dy);
      if (horizontal) try { el.setPointerCapture(e.pointerId); } catch { /* works without capture */ }
    }
    if (!horizontal) return;
    dragged = true;
    set(Math.min(0, start.offset + dx));
    samples.push({ y: e.clientX, t: e.timeStamp });
    if (samples.length > 8) samples.shift();
  }
  async function up() {
    if (!start) return;
    start = null;
    if (!horizontal) return;
    const v = velocityOf(samples);
    const width = el.offsetWidth;
    if (x + project(v) < -width * 0.5) {
      await animateTo(-width, v);
      ondelete();
    } else animateTo(0, v);
  }
</script>

<div class="swipe">
  <div class="behind" bind:this={behind} aria-hidden="true">Delete</div>
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (the click handler only swallows the click a swipe ends with; swipe is a shortcut; each caller offers delete another way) -->
  <div
    class="front"
    bind:this={el}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onclickcapture={(e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }}
  >
    {@render children()}
  </div>
</div>

<style>
  .swipe { position: relative; overflow: hidden; }
  .behind {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; padding: 0 20px;
    background: var(--over); color: #fff; font-weight: 600; visibility: hidden;
  }
  .front { position: relative; background: var(--surface); touch-action: pan-y; will-change: transform; }
</style>
