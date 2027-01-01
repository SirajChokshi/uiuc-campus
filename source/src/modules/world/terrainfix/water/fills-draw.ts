import type { Bounds, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import { B_HARD, type Out } from '../../build-roads.ts';
import type { Model } from '../../model.ts';
import { fillOf, onFill } from './fills.ts';

export function grime(o: Out, M: Model, z: Zone, b: Bounds) {
  const f = o.lod === 0 ? fillOf(M, z) : undefined;
  if (!f?.foot) return;
  const [p, q] = f.foot, l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(l / 4)), g = o.g, tol = g.tol;
  const at = (t: number, d: number): XZ => [p[0] + (q[0] - p[0]) * t + f.nx * d, p[1] + (q[1] - p[1]) * t + f.nz * d];
  const w = Math.min(0.45, f.deep);
  g.tol = 0;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, [x, y] = at((t0 + t1) / 2, 0.2);
    if (x < b.minX || x >= b.maxX || y < b.minZ || y >= b.maxZ) continue;
    g.use(z.s.layer, z.s.tint, 0.62, B_HARD + 1);
    g.quad(at(t0, -0.1), at(t1, -0.1), at(t1, w * 0.5), at(t0, w * 0.5), z.lift + 0.003);
    g.use(z.s.layer, z.s.tint, 0.82, B_HARD + 1);
    g.quad(at(t0, w * 0.5), at(t1, w * 0.5), at(t1, w), at(t0, w), z.lift + 0.003);
  }
  g.tol = tol;
}

export function filled(M: Model, p: XZ, q: XZ, n: XZ) {
  let hits = 0;
  for (const t of [0.2, 0.5, 0.8]) if (onFill(M, p[0] + (q[0] - p[0]) * t - n[0] * 0.3, p[1] + (q[1] - p[1]) * t - n[1] * 0.3)) hits++;
  return hits >= 2;
}
