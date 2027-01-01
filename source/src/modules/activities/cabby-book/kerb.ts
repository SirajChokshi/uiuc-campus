import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Carriageways } from '../../world/api.ts';

export type Paved = (x: number, z: number) => boolean;

const street = (r: Road) => isDrivable(r) && r.kind !== 'service';
const drawn = new WeakMap<object, Carriageways | null>();

export function pavedAround(ctx: Ctx, x: number, z: number, r = 30): Paved {
  const W = ctx.services.world;
  let c = W ? drawn.get(W) : null;
  if (W && c === undefined) { try { c = W.carriageways?.() ?? null; } catch { c = null; } drawn.set(W, c); }
  if (!c) return (px, pz) => !!ctx.geo.roadsNear?.(px, pz, 20, street).some((h) => h.dist < (h.road.width || 6) / 2);
  const segs: number[] = [];
  for (const w of c.ways) {
    if (w.minor) continue;
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1], b = w.points[i], m = r + w.half;
      if (Math.min(a[0], b[0]) > x + m || Math.max(a[0], b[0]) < x - m || Math.min(a[1], b[1]) > z + m || Math.max(a[1], b[1]) < z - m) continue;
      segs.push(a[0], a[1], b[0] - a[0], b[1] - a[1], w.half);
    }
  }
  const rings = c.junctions.filter((j) => !j.minor && Math.abs(j.ring[0][0] - x) < r + 40 && Math.abs(j.ring[0][1] - z) < r + 40).map((j) => [j.ring as XZ[]]);
  return (px, pz) => {
    for (let i = 0; i < segs.length; i += 5) {
      const dx = segs[i + 2], dz = segs[i + 3], ex = px - segs[i], ez = pz - segs[i + 1];
      const t = Math.min(1, Math.max(0, (ex * dx + ez * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(ex - dx * t, ez - dz * t) < segs[i + 4]) return true;
    }
    return rings.some((q) => inPolygon(q, px, pz));
  };
}

export function toEdge(paved: Paved, x: number, z: number, dx: number, dz: number, most = 14) {
  for (let d = 0; d <= most; d += 0.25) if (!paved(x + dx * d, z + dz * d)) return d;
  return Infinity;
}

export function kerbSide(paved: Paved, x: number, z: number, yaw: number): 1 | -1 {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return toEdge(paved, x, z, -rx, -rz) + 1 < toEdge(paved, x, z, rx, rz) ? -1 : 1;
}
