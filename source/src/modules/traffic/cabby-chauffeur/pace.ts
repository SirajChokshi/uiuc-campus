import type { Handling } from '../fleet.ts';
import type { Edge, Move } from '../graph.ts';
import { clamp } from '../path.ts';

export const HANDLING: Handling = { acc: 4.2, dec: 4.2, gap: 1.8, headway: 0.55, top: 40 };
export const GRIP = 1.6;
export const TURN_SECS = 9;

export function cruise(e: Edge) {
  if (e.rank < 2) return clamp(e.speed * 1.5, 8, 11);
  return clamp(e.speed * 1.5 + 1, 16, 26);
}

export function delay(e: Edge, m: Move) {
  const g = e.to.group;
  let t = 0;
  if (g && !e.internal && !e.to.minor) t = e.control === 'signal' ? COST.signal : e.control === 'stop' ? COST.stop : e.control === 'yield' ? COST.yield : COST.free;
  return t + (m.turn === 'left' ? COST.left : m.turn === 'right' ? COST.right : m.turn === 'uturn' ? COST.uturn : 0);
}

export const COST = {
  keep: 0.97,
  crowd: 0.012,
  signal: 3, stop: 1.3, yield: 1, free: 0.4,
  left: 3, right: 2.6, uturn: 10,
  ends: 5,
};

export const load = (cars: number) => clamp(0.94 + (0.06 * (cars - 40)) / 70, 0.93, 1.03);

export const span = (e: Edge, d: number) => (d / (cruise(e) * COST.keep)) * (1 + COST.crowd * Math.min(e.density, 20));
