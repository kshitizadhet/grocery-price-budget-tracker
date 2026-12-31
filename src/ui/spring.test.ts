import { expect, test } from 'vitest';
import { project, rubberband, step, velocityOf } from './spring';

test('critically damped spring settles on target without overshoot', () => {
  let s = { x: 0, v: 0 }, max = 0;
  for (let i = 0; i < 500; i++) { s = step(s.x, s.v, 100, 0.004, { response: 0.35, damping: 1 }); max = Math.max(max, s.x); }
  expect(s.x).toBeCloseTo(100, 1);
  expect(max).toBeLessThanOrEqual(100.5);
});

test('underdamped spring overshoots', () => {
  let s = { x: 0, v: 0 }, max = 0;
  for (let i = 0; i < 500; i++) { s = step(s.x, s.v, 100, 0.004, { response: 0.3, damping: 0.6 }); max = Math.max(max, s.x); }
  expect(max).toBeGreaterThan(105);
});

test('flick projection, rubber band and velocity', () => {
  expect(project(1000)).toBeCloseTo(499, 0);
  expect(project(0)).toBe(0);
  expect(rubberband(100, 600)).toBeLessThan(100);
  expect(rubberband(100, 600)).toBeGreaterThan(0);
  expect(velocityOf([{ y: 0, t: 0 }, { y: 50, t: 50 }, { y: 100, t: 100 }])).toBe(1000);
  expect(velocityOf([{ y: 0, t: 0 }, { y: 500, t: 400 }, { y: 510, t: 450 }])).toBe(200); // old samples ignored
});
