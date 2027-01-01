import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { shaftOf } from '../climb/beside-plan.ts';
import type { PLink, Plan } from '../plan.ts';

const SHAFT = 2.5;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const known = new WeakMap<PLink, Set<number>>();

export function liftStops(L: InteriorLayout, plan: Plan, k: PLink, whole = false): Set<number> {
  const hit = known.get(k);
  if (hit) return hit;
  const stops = new Set([plan.index]);
  known.set(k, stops);
  if (whole) { L.floors.forEach((_, i) => stops.add(i)); return stops; }
  const from = shaftOf(plan.floor, plan.frame.toWorld(k.at[0], k.at[1]));
  for (const d of [1, -1]) {
    if (!(d > 0 ? k.up : k.down)) continue;
    let at = from;
    for (let i = plan.index + d; i >= 0 && i < L.floors.length; i += d) {
      stops.add(i);
      const on = (L.floors[d > 0 ? i : i - 1]?.links ?? []).filter((l) => l?.kind === 'elevator' && l.at && gap(l.at, at) < SHAFT).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
      if (!on) break;
      at = on.at;
    }
  }
  return stops;
}

export const servedOnly = <T>(items: T[], stops: Set<number>) => items.filter((_, i) => stops.has(i));

const noted = new WeakMap<PLink, number[]>();
export const noteStops = (k: PLink, stops: number[]) => { noted.set(k, stops); };

export const stopsOf = (L: InteriorLayout, plan: Plan, k: PLink): { stops?: number[] } =>
  k.kind === 'elevator' ? { stops: noted.get(k) ?? [...liftStops(L, plan, k)].filter((i) => i !== plan.index).map((i) => L.floors[i].level) } : {};
