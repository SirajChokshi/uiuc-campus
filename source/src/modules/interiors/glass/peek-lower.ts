import type { Polygon, XZ } from '../../../core/data.ts';
import { split } from '../fix/foyers-geom.ts';
import { inRing, polyArea, segDist } from '../geom.ts';

const SAME = 0.02;
const SLIVER = 0.05;

export function within(a: XZ, b: XZ, ring: XZ[], shared: boolean): [number, number][] {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), cuts = [0, 1], n = ring.length;
  if (len < 1e-3) return [];
  for (let i = 0; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n], ex = q[0] - p[0], ez = q[1] - p[1], d = dx * ez - dz * ex;
    if (Math.abs(d) > 1e-9) {
      const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / d, s = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / d;
      if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
    }
    if (segDist(p[0], p[1], a, b).d < SAME) {
      const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (len * len);
      if (t > 0 && t < 1) cuts.push(t);
    }
  }
  cuts.sort((u, v) => u - v);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const s0 = cuts[i], s1 = cuts[i + 1];
    if (s1 - s0 < 1e-6) continue;
    const x = a[0] + dx * (s0 + s1) / 2, z = a[1] + dz * (s0 + s1) / 2;
    const border = ring.some((p, k) => segDist(x, z, p, ring[(k + 1) % n]).d < SAME);
    if (border ? !shared : !inRing(ring, x, z)) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - s0 * len) < 1e-4) last[1] = s1 * len; else out.push([s0 * len, s1 * len]);
  }
  return out;
}

export const beyond = (a: XZ[], b: XZ[]): Polygon[] => split([a], [[b]]).outside.filter((p) => polyArea(p) > SLIVER);
