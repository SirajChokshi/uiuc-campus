import { clamp, type BodyPatch } from './kit.ts';

const LICK_MOST = 0.3;

const CAR = [[0, 0.2], [2.5, 0.3], [4, 0.32], [5, 0.37], [7.5, 0.66], [14.5, 0.8], [20, 1]];
export const CABIN = 0.32, REAR = 0.8;
const BUS = [[0, 0.15], [5, 0.36], [30, 1]];

function along(K: number[][], t: number) {
  for (let i = 1; i < K.length; i++) {
    const [a, x] = K[i - 1], [b, y] = K[i];
    if (t <= b) return x + ((y - x) * (t - a)) / (b - a);
  }
  return 1;
}

export function spreadOf(damage: number, heat: number, age: number, full: number, wrecked: boolean, licked = 0, body: 'car' | 'bus' | 'truck' = 'truck') {
  if (wrecked || (damage >= 0.98 && age > 0)) return body === 'car' ? along(CAR, age) : body === 'bus' ? along(BUS, age) : 0.2 + 0.8 * clamp(age / full) * (1.3 - 0.3 * clamp(age / full));
  if (heat <= 0.01) return 0.1;
  const reach = 0.55 + 0.45 * clamp((damage - 0.85) / 0.12);
  return 0.05 + (LICK_MOST - 0.05) * reach * (0.3 + 0.7 * (1 - (1 - clamp(licked / 3)) ** 2));
}

export function heatOf(damage: number, heat: number) {
  return clamp(heat) * (0.6 + 0.4 * clamp(damage));
}

 
function held(spread: number, most: number) {
  const c = spread - most * 0.2;
  return c <= 0.8 ? c : Math.min((spread - most) / (1 - most), spread - most * 0.05);
}

export function lightUp(list: readonly BodyPatch[], lick: boolean, time: number, seed: number, spread: number) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!lick) {
      p.catches = p.licksOnly ? 1.5 : p.most < 1 ? Math.max(p.lights, held(spread, p.most)) : p.lights;
      p.height = p.tall * (p.shape === 'jet' ? 1 + 0.3 * Math.sin(time * 2.7 + i * 2.1 + seed * 6) * Math.sin(time * 1.1 + i) : 1);
      continue;
    }
    if (p.lick < 0) { p.catches = p.vent > 0 ? 0 : 1.5; p.height = 0; continue; }
    p.catches = p.lick * (LICK_MOST - 0.08);
    const run = Math.sin(time * 3.1 - p.lick * 9 + seed * 6.3), own = Math.sin(time * (2.3 + (i % 5) * 0.7) + i * 2.4);
    const flare = Math.max(0, Math.sin(time * 1.3 + i * 1.7 + seed * 4));
    p.height = p.tall * (1.3 + 0.25 * run + 0.2 * own + 0.35 * flare * flare * flare);
  }
}
