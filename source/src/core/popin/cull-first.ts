


import { coarsest } from '../stream/coarse.ts';
import type { Memory, Resource } from '../stream/memory.ts';
import type { ChainSpec } from '../stream/plan.ts';

export const SIZE = 0.005;
export const NEAR = 100, FAR = 300;
export const STAY = 1.3;
export const SHARE = 0.03, GEOMETRY = 0.04;
const FILL = 0.9, KEPT = 0.94;

export const rangeOf = (radius = 0) => Math.min(FAR, Math.max(NEAR, radius / SIZE));

export interface Planned { readonly spec: ChainSpec<any>; readonly manual: boolean; readonly target: number; readonly goal: number }
export interface Book { apply(r: Resource, d: 1 | -1): void; fits(g: string, fill?: number): boolean }

export class PresenceFirst {
  readonly stats = { claimed: 0, texture: 0, geometry: 0 };
  private mem: Memory;
  constructor(mem: Memory) { this.mem = mem; }

  claim<T extends Planned>(list: readonly T[], pick: Map<T, number>, book: Book, dist: (it: T) => number, chose: (it: T, k: number) => void) {
    const S = this.stats, mem = this.mem;
    S.claimed = S.texture = S.geometry = 0;
    const lim = mem.limitOf('props'), cap = (lim?.texture ?? mem.budget.texture) * SHARE, most = (lim?.geometry ?? mem.budget.geometry) * GEOMETRY;
    const dear: { it: T; k: number; r: Resource; t: number; g: number; u: number; kept: boolean }[] = [];
    const take = (it: T, k: number, t: number, g: number) => { S.claimed++; S.texture += t; S.geometry += g; pick.set(it, k); chose(it, k); };
    for (const it of list) {
      if (it.manual) continue;
      const k = coarsest(it.spec);
      if (k < 0 || pick.get(it) !== k + 1 || it.goal > k) continue;
      const r = it.spec.levels[k].resource!, kept = it.target >= 0 && it.target <= k;
      const range = rangeOf(it.spec.radius), d = dist(it);
      if (d > range * (kept ? STAY : 1) || mem.broken(r.key)) continue;
      const c = mem.cost(r);
      if (c.texture > 0) { dear.push({ it, k, r, t: c.texture, g: c.geometry, u: (range / Math.max(d, 1)) * (kept ? 2 : 1), kept }); continue; }
      if (S.geometry + c.geometry > most) continue;
      book.apply(r, 1);
      take(it, k, 0, c.geometry);
    }
    dear.sort((a, b) => b.u - a.u);
    for (const q of dear) {
      if (S.texture + q.t > cap || S.geometry + q.g > most) continue;
      book.apply(q.r, 1);
      if (book.fits('props', q.kept ? KEPT : FILL)) take(q.it, q.k, q.t, q.g);
      else book.apply(q.r, -1);
    }
  }
}
