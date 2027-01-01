import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { SeatKeep } from '../../../core/seat-keep.ts';

const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const ID = { x: 0, y: 0, z: 0, w: 1 };
const PACE = 2.5, STUCK = 0.5, LOOK = 0.4;

export class Sidle {
  on = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private core = new RAPIER.Capsule(0.5, 0.15);
  private way: { path: [number, number, number][]; k: number; over: boolean } | null = null;
  private held = 0;
  private looked = false;
  private left = 0;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  reset() { this.on = false; this.way = null; this.held = 0; this.looked = false; this.left = 0; }

  private clear(f: V3, x: number, y: number, z: number) {
    const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    const hit = this.physics.world.castShape({ x: f.x, y: Math.max(f.y, y) + 1.1, z: f.z }, ID, { x: dx / d, y: 0, z: dz / d }, this.core, 0, d, true, NS, MASK, this.self);
    return !hit;
  }

  private bend(keep: SeatKeep, f: V3, vx: number, vz: number, pace: number) {
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) {
      const ux = vx * Math.cos(turn) - vz * Math.sin(turn), uz = vz * Math.cos(turn) + vx * Math.sin(turn);
      const x = f.x + ux * pace, z = f.z + uz * pace, y = keep.floor?.(x, f.y, z), Y = keep.floor?.(f.x + ux * 0.25, f.y, f.z + uz * 0.25);
      if (y === null || y === undefined || Y === null || Y === undefined || keep.gap?.(x, y, z)?.tight || !this.clear(f, f.x + ux * 0.25, Y, f.z + uz * 0.25)) continue;
      f.x = x; f.y = y; f.z = z;
      return true;
    }
    return false;
  }

  step(keep: SeatKeep, f: V3, vx: number, vz: number, dt: number) {
    const speed = Math.hypot(vx, vz), pace = Math.min(speed, PACE) * dt;
    if (this.way) {
      const w = this.way;
      if (speed < 0.1 && !w.over) return this.on = true;
      let left = w.over ? PACE * dt : pace;
      while (left > 0 && w.k < w.path.length) {
        const [x, y, z] = w.path[w.k], d = Math.hypot(x - f.x, z - f.z);
        if (d <= left) { f.x = x; f.y = y; f.z = z; left -= d; w.k++; continue; }
        f.x += ((x - f.x) / d) * left; f.z += ((z - f.z) / d) * left;
        f.y = Math.max(f.y, y);
        left = 0;
      }
      if (w.k >= w.path.length) this.reset();
      return true;
    }
    const g = keep.gap?.(f.x, f.y, f.z);
    if (!g) {
      if (this.left > 0) {
        if (speed < 0.1) return this.on = true;
        const x = f.x + (vx / speed) * pace, z = f.z + (vz / speed) * pace, y = keep.floor?.(x, f.y, z);
        this.left -= pace;
        if (y !== null && y !== undefined && this.clear(f, x, y, z)) { f.x = x; f.y = y; f.z = z; return this.on = true; }
      }
      this.left = 0;
      this.looked = false;
      if (speed < 0.1) return this.on = false;
      for (const turn of [0, 0.35, -0.35]) for (const l of [LOOK, LOOK * 1.5]) {
        const ux = (vx * Math.cos(turn) - vz * Math.sin(turn)) / speed, uz = (vz * Math.cos(turn) + vx * Math.sin(turn)) / speed;
        const ahead = keep.floor?.(f.x + ux * l, f.y, f.z + uz * l);
        const e = ahead === null || ahead === undefined ? null : keep.gap?.(f.x + ux * l, ahead, f.z + uz * l);
        if (!e || e.tight || Math.abs(e.ux * ux + e.uz * uz) < 0.5) continue;
        const d = Math.hypot(e.x - f.x, e.z - f.z), k = Math.min(1, pace / d), x = f.x + (e.x - f.x) * k, z = f.z + (e.z - f.z) * k;
        const y = keep.floor?.(x, f.y, z);
        if (y === null || y === undefined || !this.clear(f, e.x, ahead!, e.z)) continue;
        f.x = x; f.y = y; f.z = z;
        return this.on = true;
      }
      return this.on = false;
    }
    const down = keep.floor?.(g.x, f.y, g.z);
    if (down !== null && down !== undefined && f.y - down > 0.02) { f.x = g.x; f.z = g.z; f.y = Math.max(down, f.y - 4 * dt); return this.on = true; }
    if (!this.looked || this.held > STUCK) {
      this.looked = true;
      const w = keep.way?.(f.x, f.y, f.z);
      if (w && (w.over || g.tight || this.held > STUCK)) { this.way = { path: w.path, k: 1, over: w.over || g.tight }; this.held = 0; return this.on = true; }
      this.held = 0;
    }
    this.on = true;
    this.left = 0.3;
    if (speed < 0.1) return true;
    const along = (vx * g.ux + vz * g.uz) / speed;
    if (Math.abs(along) < 0.3) {
      const x = f.x + (vx / speed) * pace, z = f.z + (vz / speed) * pace, y = keep.floor?.(x, f.y, z);
      const X = f.x + (vx / speed) * LOOK, Z = f.z + (vz / speed) * LOOK, Y = keep.floor?.(X, f.y, Z);
      if (y !== null && y !== undefined && Y !== null && Y !== undefined && this.clear(f, X, Y, Z)) { f.x = x; f.y = y; f.z = z; return true; }
      if (this.bend(keep, f, vx / speed, vz / speed, pace)) return true;
      return true;
    }
    const s = Math.sign(along) * pace, x0 = f.x + g.ux * s, z0 = f.z + g.uz * s;
    const y0 = keep.floor?.(x0, f.y, z0);
    let moved = false;
    if (y0 !== null && y0 !== undefined) {
      const n = keep.gap?.(x0, y0, z0);
      if (!n || !n.tight) {
        const c = n ?? g, ox = c.x - x0, oz = c.z - z0, side = -ox * c.uz + oz * c.ux, k = Math.max(-0.05, Math.min(0.05, side));
        const x = n ? x0 - c.uz * k : x0, z = n ? z0 + c.ux * k : z0, y = keep.floor?.(x, f.y, z);
        if (y !== null && y !== undefined && this.clear(f, x, y, z)) { f.x = x; f.y = y; f.z = z; moved = true; }
      }
    }
    if (!moved) moved = this.bend(keep, f, vx / speed, vz / speed, pace);
    this.held = moved ? 0 : this.held + dt;
    return true;
  }
}
