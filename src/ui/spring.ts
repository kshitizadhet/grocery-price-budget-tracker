// Interruptible springs for gesture-driven UI (Apple, "Designing Fluid Interfaces").
// response = seconds to reach target (not a duration); damping 1 = no overshoot, < 1 = bounce.
export type SpringOptions = { response?: number; damping?: number };
export type Spring = { stop: () => void; done: Promise<void> };

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One integration step (semi-implicit Euler, mass 1). Exported for tests. */
export function step(x: number, v: number, to: number, dt: number, { response = 0.35, damping = 1 }: SpringOptions) {
  const k = (2 * Math.PI / response) ** 2;
  const c = (4 * Math.PI * damping) / response;
  const nv = v + (-k * (x - to) - c * v) * dt;
  return { x: x + nv * dt, v: nv };
}

/** Animates from the current value, starting at `velocity` (px/s). Call stop() to interrupt and read the live value. */
export function spring(from: number, to: number, velocity: number, onUpdate: (x: number) => void, opts: SpringOptions = {}): Spring {
  let x = from, v = velocity, raf = 0, last = performance.now(), resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  if (reducedMotion()) {
    onUpdate(to);
    resolve();
    return { stop() {}, done };
  }
  const frame = (now: number) => {
    let dt = Math.min((now - last) / 1000, 0.064);
    last = now;
    for (; dt > 0; dt -= 0.004) ({ x, v } = step(x, v, to, Math.min(dt, 0.004), opts)); // small substeps stay stable
    if (Math.abs(x - to) < 0.5 && Math.abs(v) < 10) {
      onUpdate(to);
      return resolve();
    }
    onUpdate(x);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { stop: () => { cancelAnimationFrame(raf); resolve(); }, done };
}

/** Where a flick would come to rest, like scroll deceleration (Apple's projection). */
export const project = (velocity: number, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate);

/** Progressive resistance past a boundary instead of a hard stop. */
export const rubberband = (overshoot: number, dimension: number, c = 0.55) =>
  (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));

/** Velocity (px/s) from recent pointer samples; only the last ~100 ms count. */
export function velocityOf(samples: { y: number; t: number }[]): number {
  const last = samples.at(-1);
  const first = samples.find((s) => last && last.t - s.t <= 100);
  if (!last || !first || last.t === first.t) return 0;
  return ((last.y - first.y) / (last.t - first.t)) * 1000;
}
