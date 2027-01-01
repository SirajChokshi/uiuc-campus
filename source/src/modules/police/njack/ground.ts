import type { XZ } from '../../../core/data.ts';
import { dist } from '../nav.ts';

export interface V3 { x: number; y: number; z: number }
export interface Hull { position: V3; yaw: number; size: V3 }
export interface Ground {
  can(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  sees(a: V3, b: V3): boolean;
  height(x: number, z: number, y: number): number;
  hulls(x: number, z: number, r: number): readonly Hull[];
}

export function toWorld(v: Hull, x: number, z: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return [v.position.x + x * c + z * s, v.position.z - x * s + z * c];
}
export function toLocal(v: Hull, x: number, z: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export function within(v: Hull, x: number, z: number, pad: number) {
  const [lx, lz] = toLocal(v, x, z);
  return Math.abs(lx) < v.size.x / 2 + pad && Math.abs(lz) < v.size.z / 2 + pad;
}
export function hullAcross(hulls: readonly Hull[], ax: number, az: number, bx: number, bz: number, pad = 0.15): Hull | null {
  const n = Math.max(1, Math.ceil(dist(ax, az, bx, bz) / 0.3));
  for (const v of hulls) {
    if (v.size.x < 1) continue;
    const k = within(v, ax, az, pad) ? -0.1 : pad;
    for (let i = 1; i <= n; i++) if (within(v, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, k)) return v;
  }
  return null;
}

export function lengthOf(a: XZ, way: readonly XZ[]) {
  let l = 0, p = a;
  for (const q of way) { l += dist(p[0], p[1], q[0], q[1]); p = q; }
  return l;
}

export function wayTo(g: Ground, a: XZ, b: XZ, y: number): XZ[] | null {
  if (g.can(a[0], a[1], b[0], b[1], y)) return [[b[0], b[1]]];
  const v = hullAcross(g.hulls((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist(a[0], a[1], b[0], b[1]) / 2 + 8), a[0], a[1], b[0], b[1], 0.2);
  if (!v) return null;
  const W = v.size.x / 2 + 0.6, L = v.size.z / 2 + 0.6;
  const ring = [[-W, -L], [W, -L], [W, L], [-W, L]].map(([x, z]) => toWorld(v, x, z));
  let best: XZ[] | null = null, top = Infinity;
  const open = (way: XZ[]) => way.every((q, i) => { const p = i ? way[i - 1] : a; return g.can(p[0], p[1], q[0], q[1], y); });
  for (let i = 0; i < 4; i++) for (const dir of [1, -1]) for (let n = 1; n <= 3; n++) {
    if (n === 1 && dir < 0) continue;
    const way: XZ[] = [];
    for (let k = 0; k < n; k++) way.push(ring[(i + dir * k + 8) % 4]);
    way.push([b[0], b[1]]);
    const l = lengthOf(a, way);
    if (l < top && open(way)) { top = l; best = way; }
  }
  return best;
}

export function openBearing(g: Ground, x: number, z: number, y: number, yaw: number, r: number, turns = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]): number | null {
  for (const t of turns) {
    const a = yaw + t;
    if (g.can(x, z, x - Math.sin(a) * r, z - Math.cos(a) * r, y)) return a;
  }
  return null;
}

export const ahead = (x: number, z: number, yaw: number, r: number): XZ => [x - Math.sin(yaw) * r, z - Math.cos(yaw) * r];

export function wayRound(g: Ground, a: XZ, b: XZ, y: number, c: XZ, r = 0.75): XZ[] | null {
  const way = wayTo(g, a, b, y);
  if (!way) return null;
  const out: XZ[] = [];
  let p = a;
  for (const q of way) {
    const dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dz) / l2));
    const nx = p[0] + dx * t - c[0], nz = p[1] + dz * t - c[1], d = Math.hypot(nx, nz);
    const room = Math.min(r, dist(p[0], p[1], c[0], c[1]), dist(q[0], q[1], c[0], c[1])) - 0.05;
    if (d < room && t > 0 && t < 1) {
      const l = Math.sqrt(l2), sx = d > 0.05 ? nx / d : -dz / l, sz = d > 0.05 ? nz / d : dx / l;
      for (const k of [1, -1]) {
        const m: XZ = [c[0] + sx * k * (r + 0.25), c[1] + sz * k * (r + 0.25)];
        if (g.can(p[0], p[1], m[0], m[1], y) && g.can(m[0], m[1], q[0], q[1], y)) { out.push(m); break; }
      }
    }
    out.push(q); p = q;
  }
  return out;
}
