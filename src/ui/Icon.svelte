<script lang="ts" module>
  // One stroke-icon family (24px grid, round caps) so every glyph reads as the same set.
  const PATHS = {
    list: 'M9.75 6.5h9.5 M9.75 12h9.5 M9.75 17.5h9.5 M4.75 6.5h.5 M4.75 12h.5 M4.75 17.5h.5',
    check: 'M5.5 12.5l4 4 9-9',
    receipt: 'M6 2.75h12v18.5l-3-2-3 2-3-2-3 2z M9.25 7.5h5.5 M9.25 11.25h5.5 M9.25 15h3',
    chart: 'M4.75 19.25h14.5 M7.25 15.5v-4 M12 15.5V5.75 M16.75 15.5V9',
    plus: 'M12 5.5v13 M5.5 12h13',
    more: 'M5.1 12a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0 M11.1 12a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0 M17.1 12a.9.9 0 1 0 1.8 0a.9.9 0 1 0-1.8 0',
    'chevron-left': 'M14.5 5.5 8 12l6.5 6.5',
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 24, stroke = 1.8 }: { name: IconName; size?: number; stroke?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={PATHS[name]} />
</svg>
