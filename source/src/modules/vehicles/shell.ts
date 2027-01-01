import { hullOf } from './shadowhull.ts';
import { reduce } from './simplify.ts';

export interface Hull {
  pos: Float32Array; idx: Uint32Array; target: number;
  solid?: { wheel: Uint8Array; hubs: { x: number; y: number; z: number }[]; radius: number };
}
export interface Shell { pos: Float32Array; idx: Uint16Array | Uint32Array }

export function shellOf({ pos, idx, target, solid }: Hull): Shell {
  const hull = solid ? hullOf(pos, idx, solid.wheel, solid.hubs, solid.radius, target) : null;
  if (hull) return { pos: Float32Array.from(hull.pos), idx: hull.pos.length / 3 < 65535 ? Uint16Array.from(hull.idx) : Uint32Array.from(hull.idx) };
  const out = reduce(idx, pos, target), map = new Int32Array(pos.length / 3).fill(-1), index = new Uint32Array(out.length);
  const kept = new Float32Array(Math.min(pos.length, out.length * 3));
  let n = 0;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (map[v] < 0) { map[v] = n; kept[n * 3] = pos[v * 3]; kept[n * 3 + 1] = pos[v * 3 + 1]; kept[n * 3 + 2] = pos[v * 3 + 2]; n++; }
    index[i] = map[v];
  }
  return { pos: kept.slice(0, n * 3), idx: n < 65535 ? Uint16Array.from(index) : index };
}
