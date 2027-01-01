
import type { AlleyFurniture } from '../../world/api.ts';
import type { Variant } from '../catalog.ts';
import { hash, onRect, random, rect, type Rng } from '../geom.ts';
import type { Item } from '../layout.ts';

type Spot = AlleyFurniture['taken'][number];
const ROOM = 1.7;

export function claimBins(set: readonly { v: Variant }[], world: { lendBins?(): void } | undefined) {
  if (set.some((s) => s.v.kind === 'cart')) world?.lendBins?.();
}

export class AlleyBins {
  private cells = new Map<number, Item[]>();

  constructor(alleys: AlleyFurniture | undefined, list: readonly Variant[], seed: number, groundY: (x: number, z: number) => number, cellOf: (x: number, z: number) => number) {
    const carts = list.flatMap((v, i) => (v.kind === 'cart' ? [i] : []));
    if (!carts.length || !alleys?.bins?.length) return;
    const choose = (R: Rng, among: number[]) => {
      let t = R() * among.reduce((s, i) => s + (list[i].weight ?? 1), 0);
      for (const i of among) if ((t -= list[i].weight ?? 1) < 0) return i;
      return among[among.length - 1];
    };
    for (const p of alleys.bins) {
      const R = random(hash(`alley:${p.x.toFixed(1)},${p.z.toFixed(1)}`) ^ seed);
      const a = choose(R, carts), b = carts.length > 1 ? choose(R, carts.filter((i) => i !== a)) : a;
      const k = cellOf(p.x, p.z), l = this.cells.get(k) ?? [];
      l.push(...this.pair(p, [a, b], list, R, groundY));
      this.cells.set(k, l);
    }
  }

  private pair(p: Spot, models: number[], list: readonly Variant[], R: Rng, groundY: (x: number, z: number) => number): Item[] {
    const r = rect(p.x, p.z, p.yaw, p.w, p.d), [wa, wb] = models.map((m) => list[m].w);
    const gap = Math.max(0, Math.min(0.12, ROOM - wa - wb));
    return models.map((model, i) => {
      const [x, z] = onRect(r, (i ? 1 : -1) * ((i ? wa : wb) + gap) / 2, -0.1 * R());
      return { kind: 'cart', model, x, y: groundY(x, z), z, yaw: p.yaw + (R() - 0.5) * 0.2, tone: 0.86 + R() * 0.24 };
    });
  }

  in(cell: number): readonly Item[] { return this.cells.get(cell) ?? []; }
}
