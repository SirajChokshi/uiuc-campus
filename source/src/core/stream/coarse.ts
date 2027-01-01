

import type { Memory } from './memory.ts';
import type { ChainSpec } from './plan.ts';

export const GEOMETRY = 4 << 20;
export const LOUD = 0.011;

export interface Refused { readonly spec: ChainSpec<any>; readonly live: ReadonlyMap<number, unknown> }

export function coarsest(spec: ChainSpec<any>) {
  const L = spec.levels, k = L.length - 2, r = L[k]?.resource;
  return r && !L[k + 1].resource && r.group === 'props' && r.key.startsWith('world:') && spec.required !== false ? k : -1;
}

export class CoarseProps {
  readonly stats = { held: 0, geometry: 0 };
  private mem: Memory;
  constructor(mem: Memory) { this.mem = mem; }

  fill<T extends Refused>(list: readonly T[], pick: Map<T, number>, sight: (it: T) => number) {
    const S = this.stats, mem = this.mem;
    S.held = S.geometry = 0;
    let back: [T, number, number][] | null = null;
    const take = (it: T, k: number, bytes: number) => {
      if (S.geometry + bytes > GEOMETRY) return;
      S.held++; S.geometry += bytes; pick.set(it, k);
    };
    for (const it of list) {
      const t = pick.get(it)!;
      if (t < 0 || it.spec.levels[t].resource || !it.spec.at) continue;
      const k = coarsest(it.spec);
      if (k < 0) continue;
      const r = it.spec.levels[k].resource!;
      if (!mem.resident(r.key)) continue;
      const c = mem.cost(r);
      if (c.texture > 0) continue;
      if (it.live.size) take(it, k, c.geometry);
      else (back ??= []).push([it, k, c.geometry]);
    }
    if (back) for (const [it, k, bytes] of back) if (sight(it) < LOUD) take(it, k, bytes);
  }
}
