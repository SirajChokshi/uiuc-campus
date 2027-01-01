import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

export const DEEP = 1.8, SHALLOW = 0.8;
const AHEAD = 0.3, UP = 0.5;
const SEAM = 0.5;
const LIP = 0.3;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop), ALL = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SIDES = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];
const AXES = [[1, 0], [0, 1], [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]];
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export interface Ledges {
  own(c: RAPIER.Collider): boolean;
  out(x: number, y: number, z: number): boolean;
}
export const ledges = new WeakMap<object, Ledges>();
export const waits = new WeakMap<object, (a: V3, b: V3) => boolean>();

export class LedgeStop {
  dx = 0; dz = 0;
  private under = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private side = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  private on: Ledges | null = null;
  private y = 0;
  private free = false;
  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private down(x: number, y: number, z: number, depth: number, mask: number) {
    const o = this.ray.origin; o.x = x; o.y = y + UP; o.z = z;
    return this.physics.world.castRay(this.ray, UP + depth, true, NS, mask, this.self);
  }
  private wall(x: number, y: number, z: number, ux: number, uz: number, len: number) {
    const o = this.side.origin, d = this.side.dir; o.x = x; o.y = y; o.z = z; d.x = ux; d.z = uz;
    return this.physics.world.castRay(this.side, len, true, NS, MASK, this.self)?.timeOfImpact ?? Infinity;
  }

  drops(L: Ledges, x: number, y: number, z: number) {
    const near = this.down(x, y, z, SHALLOW, this.under ? MASK : ALL);
    if (near) return false;
    const deep = this.down(x, y, z, DEEP, MASK);
    if (deep && L.own(deep.collider)) return false;
    return !L.out(x, y, z);
  }

  private reach(L: Ledges, x: number, y: number, z: number, ux: number, uz: number, max: number) {
    if (max <= 0 || this.drops(L, x + ux * max, y, z + uz * max)) return Infinity;
    let lo = 0, hi = max;
    for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (this.drops(L, x + ux * m, y, z + uz * m)) lo = m; else hi = m; }
    return hi;
  }

  private hole(L: Ledges, x: number, y: number, z: number) {
    if (!this.drops(L, x, y, z)) return false;
    for (const [ax, az] of AXES) {
      const a = this.reach(L, x, y, z, ax, az, SEAM);
      if (a === Infinity) continue;
      const b = this.reach(L, x, y, z, -ax, -az, SEAM - a + 0.03);
      if (b === Infinity) continue;
      if (this.wall(x - ax * (b + 0.05), y + 1, z - az * (b + 0.05), ax, az, a + b + 0.1) === Infinity) return false;
    }
    return true;
  }

  private blocked(L: Ledges, f: V3, y: number, dx: number, dz: number) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return false;
    const ux = dx / len, uz = dz / len, reach = len + AHEAD;
    if (!this.hole(L, f.x + ux * reach, y, f.z + uz * reach)) return false;
    const back = this.wall(f.x, f.y + 1, f.z, ux, uz, reach) - LIP;
    return back === Infinity || (back > 0 && this.hole(L, f.x + ux * back, y, f.z + uz * back));
  }

  private base(L: Ledges, f: V3, y: number) {
    if (f.y > y - 0.05) return y;
    const near = this.down(f.x, y, f.z, SHALLOW, this.under ? MASK : ALL);
    if (near) return Math.min(y, y + UP - near.timeOfImpact);
    const deep = this.down(f.x, y, f.z, DEEP, MASK);
    return deep && L.own(deep.collider) ? y + UP - deep.timeOfImpact : y;
  }

  step(L: Ledges, f: V3, y: number, dx: number, dz: number, under = false) {
    this.dx = dx; this.dz = dz; this.under = under; this.on = L; this.free = false;
    this.y = y = this.base(L, f, y);
    if (this.waits(f, dx, dz)) { this.dx = this.dz = 0; return; }
    if (!this.blocked(L, f, y, dx, dz)) return;
    if (this.drops(L, f.x, y, f.z) && SIDES.every(([a, b]) => this.drops(L, f.x + a, y, f.z + b))) { this.free = true; return; }
    const first = Math.abs(dx) >= Math.abs(dz);
    this.dx = this.dz = 0;
    for (let i = 0; i < 2; i++) {
      const ax = (i === 0) === first ? dx : 0, az = (i === 0) === first ? 0 : dz;
      if (!(ax || az) || this.blocked(L, f, y, ax, az) || this.waits(f, ax, az)) continue;
      const open = this.wall(f.x, f.y + 1, f.z, Math.sign(ax), Math.sign(az), AHEAD + 0.1) === Infinity;
      if (open || i === 0) { this.dx = ax; this.dz = az; }
      if (open) return;
    }
  }

  private waits(f: V3, dx: number, dz: number) {
    const wait = waits.get(this.physics), len = Math.hypot(dx, dz);
    if (!wait || len < 1e-6) return false;
    const k = (len + AHEAD) / len, x = f.x + dx * k, z = f.z + dz * k, y = this.y;
    const floor = this.down(x, y, z, SHALLOW, MASK);
    return wait({ x: f.x, y, z: f.z }, { x, y: floor ? y + UP - floor.timeOfImpact : y, z });
  }

  strays(f: V3, mx: number, mz: number) {
    const L = this.on;
    if (L && this.waits(f, mx, mz)) return true;
    if (!L || this.free || (Math.abs(mx - this.dx) < 2e-3 && Math.abs(mz - this.dz) < 2e-3)) return false;
    return this.hole(L, f.x + mx, this.y, f.z + mz) && !this.hole(L, f.x, this.y, f.z);
  }
}
