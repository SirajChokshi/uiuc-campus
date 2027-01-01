import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FIXED = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);
const R = 0.27, HALF = 0.61, SKIN = 0.03, LIFT = 0.91;
const HANG = 0.1;
const DROP = 0.7;

const WALKED = new Set(['ground', 'building', 'landmark', 'home', 'stairs', 'ramp', 'static']);

class Perch {
  private physics: Physics;
  private self: RAPIER.Collider;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private capsule = new RAPIER.Capsule(HALF, R);
  readonly out: V3 = { x: 0, y: 0, z: 0 };

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }

  private floor(x: number, top: number, z: number, depth: number) {
    const o = this.ray.origin; o.x = x; o.y = top; o.z = z;
    const h = this.physics.world.castRayAndGetNormal(this.ray, depth, true, NO_SENSORS, FIXED, this.self);
    return h && h.timeOfImpact > 0 && Math.abs(h.normal.y) > 0.7 && !h.collider.parent() && this.walked(h.collider) ? top - h.timeOfImpact : NaN;
  }
  private walked(c: RAPIER.Collider) { return c.collisionGroups() >>> 16 === GROUP.ground || WALKED.has(this.physics.tagOf(c)?.kind ?? ''); }
  private sweep(x: number, y: number, z: number, d: V3, max: number) {
    return this.physics.world.castShape({ x, y: y + LIFT, z }, ID, d, this.capsule, 0, max, false, NO_SENSORS, SOLID, this.self)?.time_of_impact ?? max;
  }

  ease(f: V3, dx: number, dz: number, m: V3) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-3 || m.y > 0.01) return;
    const x = f.x + m.x, y = f.y + m.y, z = f.z + m.z, ux = dx / len, uz = dz / len;
    const look = Math.max(0.25, len * 5), ax = x + ux * look, az = z + uz * look;
    const ahead = this.floor(ax, y + 0.2, az, 0.2 + DROP);
    if (!(y - ahead > HANG)) return;
    const under = this.floor(x, y + 0.2, z, 0.2 + DROP);
    if (!(under > ahead - 0.05)) return;
    let ix = 0, iz = 0, d = 0;
    for (const s of [1, -1]) {
      const lx = -uz * s, lz = ux * s;
      const top = this.floor(ax + lx * (R + 0.05), y + 0.4, az + lz * (R + 0.05), 0.4 + 0.1);
      if (!(top > ahead + 0.2 && top > y - 0.1)) continue;
      let lo = 0, hi = R + 0.05;
      for (let n = 0; n < 5; n++) { const mid = (lo + hi) / 2; if (this.floor(ax + lx * mid, y + 0.4, az + lz * mid, 0.4 + (y - ahead) * 0.5) > ahead) hi = mid; else lo = mid; }
      if (ix || iz) return;
      ix = lx; iz = lz; d = hi;
    }
    if (!ix && !iz) return;
    const on = this.floor(ax + ux * 0.4 + ix * (d + 0.1), y + 0.4, az + uz * 0.4 + iz * (d + 0.1), 0.4 + 0.15);
    if (!(on > y - 0.15)) return;
    const away = R + SKIN + 0.02 - d;
    if (away <= 0.005) return;
    const far = this.floor(ax - ix * (away + 0.2), y + 0.3, az - iz * (away + 0.2), 0.3 + DROP + 0.1);
    if (!(Math.abs(far - ahead) < 0.15)) return;
    const o = away + 0.2;
    const behind = this.floor(x - ux * 0.8 - ix * o, y + 0.3, z - uz * 0.8 - iz * o, 0.3 + DROP + 0.1);
    if (!(behind > far + 0.1)) return;
    const side = { x: -ix, y: 0, z: -iz };
    if (this.sweep(x, y + 0.02, z, side, away) < away - 1e-3) return;
    const k = Math.min(away, Math.max(0.04, len * 1.2));
    const nx = x - ix * k, nz = z - iz * k;
    const drop = this.sweep(nx, y + 0.02, nz, DOWN, 0.4) - 0.02 - SKIN;
    m.x = nx - f.x; m.z = nz - f.z; m.y = y - Math.max(0, Math.min(drop, 0.15)) - f.y;
  }
}

const helpers = new WeakMap<RAPIER.Collider, Perch>();

export function unperch(physics: Physics, self: RAPIER.Collider, f: V3, dx: number, dz: number, mx: number, my: number, mz: number): V3 {
  let s = helpers.get(self);
  if (!s) helpers.set(self, s = new Perch(physics, self));
  const m = s.out; m.x = mx; m.y = my; m.z = mz;
  s.ease(f, dx, dz, m);
  return m;
}
