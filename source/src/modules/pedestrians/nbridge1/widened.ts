import type { WEdge } from '../network.ts';
import type { Sample } from '../util.ts';

type Ground = (x: number, z: number, nearY: number) => number;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const OUT = [1.5, 3, -1.5, -3];
const wide = new WeakSet<WEdge>();
export const isWidened = (e: WEdge) => wide.has(e);

export function widened(e: WEdge, p: Float32Array, ground: Ground, lowest: number) {
  if (!e.bridge || p.length < 3) return false;
  const n = p.length - 1;
  for (let i = 1; i < n; i += 2) {
    e.line.sample((e.len * i) / n, q);
    for (const o of OUT) {
      const x = q.x - q.dz * o, z = q.z + q.dx * o;
      if (p[i] - ground(x, z, lowest) > 0.5 && Math.abs(ground(x, z, p[i]) - p[i]) < 0.5) { wide.add(e); return true; }
    }
  }
  return false;
}
