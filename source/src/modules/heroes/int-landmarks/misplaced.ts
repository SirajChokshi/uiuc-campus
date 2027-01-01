import type { Soup } from '../shape.ts';

type XZ = readonly [number, number];
interface Misplaced { corners: readonly XZ[]; by: XZ }

const MISPLACED: Record<string, Misplaced> = {
  hero_arc: { corners: [[1.826, -57.673], [6.976, -57.729], [7.003, -55.179], [1.854, -55.123]], by: [0.0276, 2.5498] },
};
const NEAR = 0.03;

export function reseat(id: string, authored: Soup, world: Soup, origin: readonly number[]): Soup {
  if (!Object.hasOwn(MISPLACED, id)) return world;
  const { corners, by } = MISPLACED[id], { pos, idx } = authored, seen = new Set<number>();
  const on = new Uint8Array(pos.length / 3);
  for (let v = 0; v < on.length; v++) {
    const k = corners.findIndex(([x, z]) => Math.abs(pos[v * 3] - x) < NEAR && Math.abs(pos[v * 3 + 2] - z) < NEAR);
    if (k >= 0) { on[v] = 1; seen.add(k); }
  }
  if (seen.size < corners.length || world.pos.length < pos.length) return world;
  for (let t = 0; t < idx.length; t += 3) {
    const n = on[idx[t]] + on[idx[t + 1]] + on[idx[t + 2]];
    if (n && n < 3) return world;
  }
  const out = world.pos.slice();
  for (let v = 0; v < on.length; v++) if (on[v]) {
    out[v * 3] = origin[0] + pos[v * 3] + by[0];
    out[v * 3 + 2] = origin[2] + pos[v * 3 + 2] + by[1];
  }
  return { pos: out, idx: world.idx };
}
