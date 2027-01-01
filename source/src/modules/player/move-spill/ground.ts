import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export const FIXED = GROUP.static | GROUP.prop, FLOOR = GROUP.ground | GROUP.static;
const DOWN = { x: 0, y: -1, z: 0 };
const o = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };

interface Box { x: number; z: number; fx: number; fz: number; hw: number; hl: number; top: number }

export interface Spot { x: number; z: number }

export class Lot {
  private ctx: Ctx;
  private bike: Vehicle;
  private boxes: Box[] = [];
  constructor(ctx: Ctx, bike: Vehicle) { this.ctx = ctx; this.bike = bike; }

  private get skip(): RAPIER.RigidBody | undefined { return this.bike.body ?? undefined; }

  gather(x: number, y: number, z: number, r = 14) {
    this.boxes.length = 0;
    for (const v of this.ctx.services.vehicles?.near?.(x, z, r) ?? []) {
      if (v === this.bike || v.kind === 'bike' || v.kind === 'scooter' || !v.size || v.size.x < 1.2 || v.object?.visible === false) continue;
      if (Math.abs(v.position.y - y) > 2.5) continue;
      this.boxes.push({ x: v.position.x, z: v.position.z, fx: -Math.sin(v.yaw), fz: -Math.cos(v.yaw), hw: v.size.x / 2, hl: v.size.z / 2, top: v.position.y + v.size.y });
    }
    return this;
  }

  floor(x: number, y: number, z: number, up = 1, down = 1.2) {
    o.x = x; o.y = y + up; o.z = z;
    const h = this.ctx.physics.raycast(o, DOWN, up + down, FLOOR);
    return h ? h.point.y : NaN;
  }

  wall(x: number, y: number, z: number, dx: number, dz: number, d: number, mask: number = FIXED) {
    o.x = x; o.y = y; o.z = z; dir.x = dx; dir.y = 0; dir.z = dz;
    const h = this.ctx.physics.raycast(o, dir, d, mask, this.skip);
    return h ? h.dist : Infinity;
  }

  inCar(x: number, z: number, pad = 0) {
    for (const b of this.boxes) {
      const px = x - b.x, pz = z - b.z;
      if (Math.abs(px * b.fx + pz * b.fz) < b.hl + pad && Math.abs(pz * b.fx - px * b.fz) < b.hw + pad) return true;
    }
    return false;
  }

  crossesCar(ax: number, az: number, bx: number, bz: number, pad = 0) {
    for (const b of this.boxes) {
      const f0 = (ax - b.x) * b.fx + (az - b.z) * b.fz, s0 = (az - b.z) * b.fx - (ax - b.x) * b.fz;
      const f1 = (bx - b.x) * b.fx + (bz - b.z) * b.fz, s1 = (bz - b.z) * b.fx - (bx - b.x) * b.fz;
      const L = b.hl + pad, W = b.hw + pad;
      if (Math.abs(f0) < L && Math.abs(s0) < W) {
        const depth = (f: number, s: number) => Math.min(L - Math.abs(f), W - Math.abs(s));
        if (depth((f0 + f1) / 2, (s0 + s1) / 2) > depth(f0, s0) + 0.02 || depth(f1, s1) > depth(f0, s0) + 0.02) return true;
        continue;
      }
      let t0 = 0, t1 = 1;
      for (let i = 0; i < 2; i++) {
        const p = i ? s0 : f0, q = (i ? s1 : f1) - p, m = i ? W : L;
        if (Math.abs(q) < 1e-9) { if (Math.abs(p) >= m) { t1 = -1; break; } continue; }
        const a = (-m - p) / q, c = (m - p) / q;
        t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
        if (t0 > t1) break;
      }
      if (t0 <= t1) return true;
    }
    return false;
  }

  open(ax: number, ya: number, az: number, bx: number, yb: number, bz: number, pad = 0.15, h = 0.7) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 1e-3) return true;
    if (this.crossesCar(ax, az, bx, bz, pad)) return false;
    const l = Math.hypot(d, yb - ya);
    o.x = ax; o.y = ya + h; o.z = az; dir.x = dx / l; dir.y = (yb - ya) / l; dir.z = dz / l;
    return !this.ctx.physics.raycast(o, dir, l, FIXED, this.skip);
  }

  corners(a: Spot, b: Spot, pad = 0.5): Spot[] {
    const out: Spot[] = [], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, r = Math.hypot(b.x - a.x, b.z - a.z) / 2 + 2;
    for (const c of this.boxes) {
      if (Math.hypot(c.x - mx, c.z - mz) > r + c.hl) continue;
      for (const f of [-1, 1]) for (const s of [-1, 1]) {
        const l = (c.hl + pad) * f, w = (c.hw + pad) * s;
        out.push({ x: c.x + c.fx * l - c.fz * w, z: c.z + c.fz * l + c.fx * w });
      }
    }
    return out;
  }

  top(a: V3, b: V3, most = 1.8) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), g = Math.max(a.y, b.y);
    if (d < 1e-3) return g;
    if (this.wall(a.x, g + most + 0.3, a.z, dx / d, dz / d, d, FIXED | GROUP.vehicle) < d) return Infinity;
    let top = g;
    for (const c of this.boxes) if (c.top > top && this.crossesCar(a.x, a.z, b.x, b.z, 0.1) && Math.hypot(c.x - (a.x + b.x) / 2, c.z - (a.z + b.z) / 2) < d / 2 + c.hl) top = Math.max(top, c.top);
    for (let s = 0; s <= d; s += 0.25) {
      o.x = a.x + (dx / d) * s; o.y = g + most + 0.3; o.z = a.z + (dz / d) * s;
      const h = this.ctx.physics.raycast(o, DOWN, most + 0.3, FIXED | GROUP.vehicle, this.skip);
      if (h) top = Math.max(top, h.point.y);
    }
    return top > g + most ? Infinity : Math.max(top, g + 0.8);
  }
}

type Safe = (x: number, y: number, z: number) => boolean;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function roomToLie(lot: Lot, safe: Safe, x: number, y: number, z: number, from?: V3) {
  let g = y;
  if (from) {
    const g0 = lot.floor(from.x, from.y, from.z, 0.6, 1.5);
    g = Number.isNaN(g0) ? from.y : g0;
    const dx = x - from.x, dz = z - from.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const ux = dx / d, uz = dz / d, n = Math.ceil(d / 1.5), step = d / n;
      let px = from.x, pz = from.z;
      for (let i = 0; i < n; i++) {
        const hit = lot.wall(px, g + 0.6, pz, ux, uz, step + 0.3);
        const go = Math.max(0, Math.min(step, hit - 0.5));
        const ny = lot.floor(px + ux * go, g, pz + uz * go, 1, 1.2);
        if (!(Math.abs(ny - g) <= 0.6 + go * 0.2)) return false;
        px += ux * go; pz += uz * go; g = ny;
        if (hit < Infinity) break;
      }
      x = px; z = pz;
    }
  } else {
    g = lot.floor(x, y, z);
    if (!(Math.abs(g - y) <= 0.6)) return false;
  }
  if (!safe(x, g, z)) return false;
  for (const [ax, az] of SIDES) {
    if (lot.wall(x, g + 0.45, z, ax, az, 1.05) < Infinity) continue;
    const sx = x + ax, sz = z + az, sy = lot.floor(sx, g, sz, 0.6, 1.6);
    if (!(Math.abs(sy - g) <= 1) || !safe(sx, sy, sz)) return false;
  }
  return true;
}

export function standClear(lot: Lot, safe: Safe, c: V3, r: V3, toward: V3): V3 | null {
  lot.gather(c.x, c.y, c.z, 10);
  const fits = (x: number, y: number, z: number) => !lot.inCar(x, z, 0.2) && safe(x, y, z) && lot.open(c.x, y, c.z, x, y, z, -0.1, 0.6);
  if (fits(r.x, r.y, r.z)) return null;
  const base = lot.floor(c.x, Math.min(c.y, r.y + 0.3), c.z, 0.5, 1.5), g = Number.isNaN(base) ? r.y : base;
  const a0 = Math.atan2(toward.x - c.x, toward.z - c.z);
  let best: V3 | null = null, low = Infinity;
  for (const d of [0, 0.4, 0.8, 1.3, 1.9]) {
    for (let i = 0; i < (d ? 12 : 1); i++) {
      const a = a0 + (i * Math.PI) / 6, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
      const y = lot.floor(x, g, z, 0.6, 0.8);
      if (!(Math.abs(y - g) < 0.5) || !fits(x, y, z)) continue;
      const cost = d + Math.hypot(x - r.x, z - r.z) * 0.5;
      if (cost < low) { low = cost; best = { x, y, z }; }
    }
    if (best && d > 0) break;
  }
  return best;
}
