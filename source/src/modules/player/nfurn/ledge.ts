import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Shove } from '../carnudge/shove.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.prop);
const R = 0.27;
const HIGHEST = 0.44;
const NUDGE = 0.04;
const NARROW = 1.6;
const PACE = 0.2;

export class Ledges {
  on = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private ball = new RAPIER.Ball(R);
  private p = { x: 0, y: 0, z: 0 };
  private ny = 1;
  private base = NaN;
  private dropped = false;
  private seen = { x: 0, y: NaN, z: 0, narrow: false };

  private m = { x: 0, y: 0, z: 0 };

  constructor(physics: Physics, self: RAPIER.Collider, feet: V3, cc: RAPIER.KinematicCharacterController, shove: Shove, step: number) {
    this.physics = physics; this.self = self;
    const compute = shove.compute.bind(shove);
    shove.compute = (dx, dy, dz, filter, pred) => {
      compute(dx, dy, dz, filter, pred);
      if (!this.on || dy !== 0) return;
      const m = cc.computedMovement(this.m);
      if (m.y < 0.01 || !this.refuses(feet, m.x, m.y, m.z)) return;
      const high = cc.autostepMaxHeight() ?? step;
      cc.disableAutostep(); compute(dx, dy, dz, filter, pred); cc.enableAutostep(high, 0.12, false);
      if (cc.computedMovement(this.m).y > 0.02) compute(0, 0, 0, filter, pred);
    };
  }

  private under(x: number, top: number, z: number, depth: number) {
    const o = this.ray.origin; o.x = x; o.y = top; o.z = z;
    const h = this.physics.world.castRayAndGetNormal(this.ray, depth, true, NS, MASK, this.self);
    if (!h || h.timeOfImpact <= 0) return NaN;
    this.ny = Math.abs(h.normal.y);
    return top - h.timeOfImpact;
  }

  refuses(f: V3, mx: number, my: number, mz: number) {
    if (!this.on || my < 0.01) return false;
    const g0 = this.under(f.x, f.y + 0.1, f.z, 0.6);
    if (Math.abs(f.y - g0) <= 0.05) this.base = g0;
    const base = f.y - g0 > 0.05 && Math.abs(g0 - this.base) < 0.06 ? this.base : f.y;
    if (my < NUDGE && f.y - base < NUDGE) return false;
    const x = f.x + mx, z = f.z + mz, y = f.y + my, len = Math.hypot(mx, mz);
    let wx = 0, wz = 0, tx = 0, tz = 0, ix = 0, iz = 0, top = NaN;
    for (let k = 0; k < 2; k++) {
      if (k && len < 1e-4) return false;
      const ax = k ? x + (mx / len) * 0.15 : x, az = k ? z + (mz / len) * 0.15 : z;
      this.p.x = ax; this.p.y = y + R + 0.35; this.p.z = az;
      const hit = this.physics.world.castShape(this.p, ID, DOWN, this.ball, 0, 0.5, true, NS, MASK, this.self);
      if (!hit || hit.time_of_impact <= 0 || hit.collider.parent()?.isDynamic()) return false;
      wx = hit.witness1.x; wz = hit.witness1.z;
      const d = Math.hypot(wx - ax, wz - az);
      if (d > 0.02) { ix = (wx - ax) / d; iz = (wz - az) / d; } else if (len > 1e-4) { ix = mx / len; iz = mz / len; } else return false;
      tx = wx + ix * 0.06; tz = wz + iz * 0.06;
      top = this.under(tx, y + 0.4, tz, 0.6);
      if (top - base > HIGHEST) break;
    }
    if (!(top - base > HIGHEST) || top - base > 0.75 || this.ny < 0.95) return false;
    for (const k of [0.35, 0.7, 1]) {
      const g = this.under(f.x + (wx - ix * 0.05 - f.x) * k, top - 0.03, f.z + (wz - iz * 0.05 - f.z) * k, top - base);
      if (g - base > 0.06 && top - g <= HIGHEST) return false;
    }
    const c = this.seen;
    if (Math.abs(c.y - top) < 0.03 && Math.hypot(c.x - tx, c.z - tz) < 0.3) return c.narrow;
    c.x = tx; c.y = top; c.z = tz;
    return (c.narrow = this.narrow(tx, top, tz, ix, iz, base));
  }

  private run(x: number, top: number, z: number, ux: number, uz: number, base: number, max: number) {
    this.dropped = false;
    for (let d = PACE; d <= max; d += PACE) {
      const g = this.under(x + ux * d, top + 0.15, z + uz * d, top - base + 0.5);
      if (Math.abs(g - top) < 0.1) continue;
      this.dropped = g < base + 0.15;
      return d - PACE / 2;
    }
    return Infinity;
  }

  private narrow(x: number, top: number, z: number, ix: number, iz: number, base: number) {
    const back = this.run(x, top, z, -ix, -iz, base, NARROW), open = this.dropped;
    const deep = back + this.run(x, top, z, ix, iz, base, NARROW - back);
    if (deep < NARROW && (open || this.dropped)) return true;
    const inset = Math.min(0.5, deep / 2), cx = x + ix * inset, cz = z + iz * inset;
    const left = this.run(cx, top, cz, -iz, ix, base, NARROW), side = this.dropped;
    return left + this.run(cx, top, cz, iz, -ix, base, NARROW - left) < NARROW && (side || this.dropped);
  }
}
