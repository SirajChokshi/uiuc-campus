import { clamp, type Slab } from './boxes.ts';
import type { Brush } from './glance.ts';

export const CORNER = 0.45;
const LEAN = 0.4;

export const snags = (lost: number, speed: number) => lost > Math.max(1, speed * 0.1);

export type Probe = (x: number, z: number, dx: number, dz: number, far: number) => { dist: number } | null;

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);

export function corner(a: Slab, ux: number, uz: number, probe: Probe, most = CORNER): Brush | null {
  const way = a.fx * ux + a.fz * uz < 0 ? -1 : 1, hx = a.fx * way, hz = a.fz * way;
  if (hx * ux + hz * uz < 0.9) return null;
  const rx = -uz, rz = ux, wide = reach(a, rx, rz), long = reach(a, ux, uz);
  const cast = (along: number, side: number, dx: number, dz: number, far: number) => probe(a.x + ux * along + rx * side, a.z + uz * along + rz * side, dx, dz, far);
  if (cast(0, 0, ux, uz, long + 0.8)) return null;
  for (const s of [1, -1]) {
    const sx = rx * s, sz = rz * s;
    const front = cast(0, s * (wide + 0.06), ux, uz, long + 0.8) ?? cast(0, s * (wide - 0.1), ux, uz, long + 0.8);
    if (!front) continue;
    const d0 = front.dist + 0.2, near = cast(d0, 0, sx, sz, wide + 0.6);
    if (!near) continue;
    const far = cast(d0 + 1.2, 0, sx, sz, wide + 1.5);
    let lean = 0;
    if (far) {
      lean = (near.dist - far.dist) / Math.hypot(1.2, near.dist - far.dist);
      if (lean > LEAN) return null;
    }
    const behind = cast(front.dist - 0.8, 0, sx, sz, near.dist + 1);
    if (behind && behind.dist - near.dist < (far ? (near.dist - far.dist) / 1.2 : 0) + 0.4) return null;
    const follow = lean > 0.05 ? lean : 0, c = Math.sqrt(1 - follow * follow);
    const tx = ux * c - sx * follow, tz = uz * c - sz * follow, nx = -sx * c - ux * follow, nz = -sz * c - uz * follow;
    const edge = far && !follow ? Math.min(near.dist, far.dist) : near.dist;
    const ex = ux * d0 + sx * edge, ez = uz * d0 + sz * edge;
    const gap = reach(a, nx, nz) + ex * nx + ez * nz;
    if (gap > most || gap < -0.2) return null;
    const by = Math.max(0, gap) + 0.08, ox = a.x + nx * by, oz = a.z + nz * by;
    if (cast(long * 0.6, 0, -sx, -sz, wide + by + 0.2) || cast(-long * 0.6, 0, -sx, -sz, wide + by + 0.2)) return null;
    const w2 = reach(a, nx, nz) - 0.06, run = long + 3;
    for (const k of [1, 0, -1]) if (probe(ox - nx * w2 * k, oz - nz * w2 * k, tx, tz, run)) return null;
    const g = clamp(gap, 0, most);
    return { tx, tz, nx, nz, gap: g, bite: clamp(Math.max(g / CORNER, lean / LEAN), 0, 1), cocked: 0, corner: far && lean > -0.1 ? 'wall' : 'edge' };
  }
  return null;
}
