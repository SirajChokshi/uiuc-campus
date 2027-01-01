import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { seatKeep } from '../../../core/seat-keep.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const WIDE = 0.36;
const LOW = 0.5;
const FAR = 1.3;
const OVER = 1.6;
const PACE = 0.05;
const AXES = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)]);

export interface Rail { x: number; y: number; z: number; nx: number; nz: number; a: number; b: number }

export class RailTops {
  private physics: Physics;
  private self: RAPIER.Collider;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private ball = new RAPIER.Ball(0.06);
  private foot = new RAPIER.Ball(0.27);
  private at = { x: 0, y: 0, z: 0 };
  private skip = (c: RAPIER.Collider) => c !== this.physics.ground && !c.parent()?.isDynamic() && c.collisionGroups() >>> 16 !== GROUP.ground;
  private seen = new Map<number, Rail | null>();
  private age = 0;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private below(x: number, top: number, z: number, depth: number) {
    const o = this.ray.origin, d = this.ray.dir;
    o.x = x; o.y = top; o.z = z; d.x = 0; d.y = -1; d.z = 0;
    const h = this.physics.world.castRay(this.ray, depth, true, NS, MASK, this.self, undefined, this.skip);
    return h ? top - h.timeOfImpact : -Infinity;
  }

  private face(x: number, y: number, z: number, ux: number, uz: number, len: number) {
    const o = this.ray.origin, d = this.ray.dir;
    o.x = x; o.y = y; o.z = z; d.x = ux; d.y = 0; d.z = uz;
    const h = this.physics.world.castRay(this.ray, len, true, NS, MASK, this.self, undefined, this.skip);
    return h ? h.timeOfImpact : Infinity;
  }

  private run(x: number, top: number, z: number, ux: number, uz: number, max: number, tol: number) {
    let y = top;
    for (let d = PACE; d <= max; d += PACE) {
      const g = this.below(x + ux * d, y + tol, z + uz * d, tol * 2);
      if (g === -Infinity) return d - PACE / 2;
      y = g;
    }
    return -1;
  }

  private sheet(x: number, y: number, z: number, ux: number, uz: number, len: number) {
    this.at.x = x; this.at.y = y; this.at.z = z;
    const h = this.physics.world.castShape(this.at, ID, { x: ux, y: 0, z: uz }, this.ball, 0, len, true, NS, MASK, this.self, undefined, this.skip);
    return h ? h.time_of_impact : Infinity;
  }

  private rail(x: number, top: number, z: number): Rail | null {
    if (seatKeep.get(this.physics)?.holds(x, top, z)) return null;
    let best: Rail | null = null, w = WIDE;
    for (const [ux, uz] of AXES) {
      const a = this.run(x, top, z, ux, uz, w, 0.08);
      if (a < 0) continue;
      const b = this.run(x, top, z, -ux, -uz, w - a, 0.08);
      if (b < 0) continue;
      w = a + b;
      best = { x, y: top, z, nx: ux, nz: uz, a, b };
    }
    if (!best) return null;
    const { nx, nz, a, b } = best;
    const fa = this.below(x + nx * (a + 0.15), top + 0.1, z + nz * (a + 0.15), 4), fb = this.below(x - nx * (b + 0.15), top + 0.1, z - nz * (b + 0.15), 4);
    if (top - fa < LOW || top - fb < LOW || Math.max(top - fa, top - fb) < FAR) return null;
    if (this.along(x, top, z, nx, nz) < 0.6) return null;
    return best;
  }

  private along(x: number, top: number, z: number, nx: number, nz: number) {
    let n = 0;
    for (const s of [1, -1]) for (let d = 0.1; d <= 0.5; d += 0.1) {
      const a = x - nz * d * s - nx * 0.25, b = z + nx * d * s - nz * 0.25;
      if (this.sheet(a, top - 0.08, b, nx, nz, 0.4) === Infinity && this.sheet(a, top - 0.2, b, nx, nz, 0.4) === Infinity) break;
      n += 0.1;
    }
    return n;
  }

  private find(x: number, top: number, z: number) {
    if (++this.age > 3000) { this.seen.clear(); this.age = 0; }
    const k = (Math.round(x * 10) + 20000) * 40000000 + (Math.round(z * 10) + 20000) * 1000 + (Math.round(top * 10) + 200);
    let r = this.seen.get(k);
    if (r === undefined) { r = this.rail(x, top, z); this.seen.set(k, r); }
    return r;
  }

  top(x: number, y: number, z: number, depth = 0.3) {
    this.at.x = x; this.at.y = y + 0.25; this.at.z = z;
    const h = this.physics.world.castShape(this.at, ID, DOWN, this.ball, 0, 0.25 + depth, true, NS, MASK, this.self, undefined, this.skip);
    if (!h || h.time_of_impact <= 0) return null;
    const w = h.witness1, t = this.below(w.x, w.y + 0.1, w.z, 0.2);
    return this.find(w.x, t === -Infinity ? w.y : t, w.z);
  }

  private sheetTop(x: number, top: number, z: number, ux: number, uz: number) {
    const r = this.find(x, top, z);
    if (r) return r;
    if (seatKeep.get(this.physics)?.holds(x, top, z)) return null;
    const fa = this.below(x + ux * 0.2, top + 0.1, z + uz * 0.2, 4), fb = this.below(x - ux * 0.2, top + 0.1, z - uz * 0.2, 4);
    if (top - fa < LOW || top - fb < LOW || Math.max(top - fa, top - fb) < FAR) return null;
    if (this.along(x, top, z, ux, uz) < 0.6) return null;
    return { x, y: top, z, nx: ux, nz: uz, a: 0.03, b: 0.03 };
  }

  under(x: number, y: number, z: number) {
    this.at.x = x; this.at.y = y + 0.5; this.at.z = z;
    const h = this.physics.world.castShape(this.at, ID, DOWN, this.foot, 0, 0.35, false, NS, MASK, this.self, undefined, this.skip);
    if (!h) return null;
    const w = h.witness1;
    const c = this.below(x, y + 0.1, z, 0.15);
    if (c > w.y - 0.1) return this.top(x, y, z, 0.15);
    const d = Math.hypot(w.x - x, w.z - z);
    return d > 0.01 ? this.sheetTop(w.x, w.y, w.z, (w.x - x) / d, (w.z - z) / d) : this.top(w.x, w.y, w.z, 0.15);
  }

  ahead(f: V3, dx: number, dz: number, stood: number) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return null;
    const ux = dx / len, uz = dz / len, reach = len + 0.3;
    let hit = Infinity;
    for (const h of [0.6, 0.8, 0.95, 1.1, 1.3]) hit = Math.min(hit, this.face(f.x, stood + h, f.z, ux, uz, reach));
    if (hit === Infinity) return null;
    for (const d of [0.02, 0.06, 0.12]) {
      const x = f.x + ux * (hit + d), z = f.z + uz * (hit + d), t = this.below(x, stood + 1.6, z, 1.2);
      if (t === -Infinity || t >= stood + 1.59 || f.y > t + OVER) continue;
      const r = this.find(x, t, z);
      if (r) return r;
    }
    const x = f.x + ux * hit, z = f.z + uz * hit;
    this.at.x = x; this.at.y = stood + 1.6; this.at.z = z;
    const h = this.physics.world.castShape(this.at, ID, DOWN, this.ball, 0, 1.2, true, NS, MASK, this.self, undefined, this.skip);
    if (!h || h.time_of_impact <= 0 || f.y > h.witness1.y + OVER) return null;
    const w = h.witness1;
    if (this.run(w.x, w.y, w.z, ux, uz, WIDE, 0.08) < 0) return null;
    return this.sheetTop(w.x, w.y, w.z, ux, uz);
  }

  off(r: Rail, from: V3 | null) {
    const fa = this.below(r.x + r.nx * (r.a + 0.35), r.y + 0.1, r.z + r.nz * (r.a + 0.35), 4), fb = this.below(r.x - r.nx * (r.b + 0.35), r.y + 0.1, r.z - r.nz * (r.b + 0.35), 4);
    let s = fa >= fb ? 1 : -1;
    if (from) {
      const t = (from.x - r.x) * r.nx + (from.z - r.z) * r.nz > 0 ? 1 : -1;
      if (r.y - (t > 0 ? fa : fb) < 2) s = t;
    }
    return { x: r.nx * s, z: r.nz * s };
  }
}
