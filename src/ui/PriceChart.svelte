<script lang="ts">
  import { daysBetween, formatDay } from '../domain/dates';

  // Unit price over time: one line through every observation, offer prices as pink dots. Only the highest and
  // lowest prices are labelled, so the shape stays readable on a phone.
  let { points, format }: { points: { date: string; value: number; offer: boolean }[]; format: (v: number) => string } = $props();

  const chart = $derived.by(() => {
    const first = points[0].date;
    const span = Math.max(1, daysBetween(first, points.at(-1)!.date));
    const vals = points.map((p) => p.value);
    const min = Math.min(...vals), max = Math.max(...vals);
    const [lo, hi] = min === max ? [min * 0.9, max * 1.1] : [min, max];
    // percentages of the plot box, shared by the SVG line and the HTML dots
    const dots = points.map((p) => ({ x: (daysBetween(first, p.date) / span) * 100, y: (1 - (p.value - lo) / (hi - lo)) * 100, offer: p.offer }));
    return { dots, line: dots.map((d) => `${d.x},${d.y}`).join(' '), min, max };
  });
  const label = $derived(`Unit price from ${formatDay(points[0].date)} to ${formatDay(points.at(-1)!.date)}, between ${format(chart.min)} and ${format(chart.max)}`);
</script>

<figure role="img" aria-label={label}>
  <div class="y num" aria-hidden="true">{format(chart.max)}</div>
  <div class="plot" aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <polyline points={chart.line} fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    </svg>
    <!-- dots in HTML so they stay round while the SVG stretches -->
    {#each chart.dots as d, i (i)}
      <span class={['dot', d.offer && 'offer']} style:left="{d.x}%" style:top="{d.y}%"></span>
    {/each}
  </div>
  <div class="y num" aria-hidden="true">{format(chart.min)}</div>
  <div class="x num" aria-hidden="true"><span>{formatDay(points[0].date)}</span><span>{formatDay(points.at(-1)!.date)}</span></div>
</figure>

<style>
  figure { margin: 0; padding: 12px 20px; }
  .plot { position: relative; height: 110px; margin: 8px 0; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .dot { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--surface); }
  .dot.offer { background: var(--offer); }
  .y, .x { font-size: var(--fs-cap); color: var(--text-2); }
  .x { display: flex; justify-content: space-between; margin-top: 6px; }
</style>
