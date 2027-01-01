import { GROUP, RAPIER, type Physics, type RayHit } from '../../../core/physics.ts';
import type { Chassis } from '../chassis.ts';
import { clamp, mix, ramp } from './tune.ts';
import { wheelRay } from '../bugdrive/footing.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const FLOOR = GROUP.ground | GROUP.static | GROUP.prop;
const REACH = 2.5;
const o = { x: 0, y: 0, z: 0 };
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);

const gradeOf = (n: { x: number; y: number; z: number }, dx: number, dz: number) => -(n.x * dx + n.z * dz) / n.y;

function heightAt(p: Physics, at: { x: number; y: number; z: number }, dx: number, dz: number, d: number) {
  o.x = at.x + dx * d; o.y = at.y + 1.2; o.z = at.z + dz * d;
  const h = wheelRay(p, o, DOWN, 2.4, FLOOR);
  return h && h.dist > 0.001 ? h.point.y : NaN;
}

export function pace(p: Physics, hit: RayHit, vx: number, vz: number) {
  const local = -(hit.normal.x * vx + hit.normal.z * vz) / hit.normal.y;
  const speed = Math.hypot(vx, vz);
  if (speed < 1 || !p.ground || hit.collider.handle === p.ground.handle) return local;
  const dx = vx / speed, dz = vz / speed, g = local / speed, at = hit.point;

  ray.origin.x = at.x; ray.origin.y = at.y + 0.05; ray.origin.z = at.z;
  const t = p.ground.castRayAndGetNormal(ray, 0.7, true);
  let ref = t && t.normal.y > 0.9 ? gradeOf(t.normal, dx, dz) : NaN;
  if (Math.abs(g - ref) < 0.015) return local;

  const ahead = heightAt(p, at, dx, dz, REACH), behind = heightAt(p, at, dx, dz, -REACH);
  const fore = Number.isNaN(ahead) ? g : (ahead - at.y) / REACH, back = Number.isNaN(behind) ? g : (at.y - behind) / REACH;
  const near = !Number.isNaN(ref);
  if (!near) ref = (fore + back) / 2;
  const off = g - ref, s = Math.sign(off);
  if (Math.abs(off) < 0.015) return local;
  const up = s * (fore - ref), down = s * (back - ref), gain = Math.max(up, down) * REACH;
  let keep = ramp(gain / (Math.abs(off) * REACH), 0.6, 0.85);
  if (near) {
    keep = Math.max(keep, ramp(gain, 0.26, 0.4));
    if (keep > 0 && gain < 0.26) {
      const d = (up > down ? 1 : -1) * 2 * REACH, far = heightAt(p, at, dx, dz, d);
      if (!Number.isNaN(far)) keep *= ramp(s * Math.sign(d) * (far - at.y - ref * d), 0.2, 0.26);
    }
  }
  return (ref + off * keep) * speed;
}

export class Soft {
  k = 0;

  feel(dt: number, jump: number, speed: number, p: Physics, hit: RayHit) {
    this.k = Math.max(0, this.k - dt * 0.6);
    if (speed > 1 && Math.abs(jump) > 0.004 && Math.abs(jump) < 0.3 && hit.collider.handle !== p.ground?.handle) this.k = 1;
  }

  private give(deep: number, landing: number) { return landing ? 0 : this.k * (1 - ramp(deep, 0.12, 0.24)); }

  ease(rel: number, next: number, deep: number, landing: number, dt: number) {
    const w = this.give(deep, landing);
    if (w <= 0) return next;
    const most = mix(60, 9, w) * dt;
    return rel + clamp(next - rel, -most, most);
  }

  tilt(deep: number, landing: number) { return mix(3, 0.45, this.give(deep, landing)); }
}

export class Crossing {
  private since = 9; private gone = 99; private quiet = 9; private x = 0; private z = 0;
  feel: ((speed: number) => number) | null = null;

  pass(bump: number, speed: number, span: number, dt: number, x = 0, z = 0) {
    if (Math.hypot(x - this.x, z - this.z) > 5 + speed * dt) { this.since = this.quiet = 9; this.gone = 99; }
    this.x = x; this.z = z;
    this.since += dt; this.quiet += dt; this.gone += speed * dt;
    if (bump <= 0.08) return 0;
    const same = this.since < 2.5 && (this.since < 0.45 || this.gone < span + 4 || this.quiet < 0.3);
    this.quiet = 0;
    if (same) return 0;
    this.since = this.gone = 0;
    const dip = clamp(0.2 + bump * 0.35, 0.25, 0.42);
    return this.feel ? clamp(dip * this.feel(speed), 0.16, 0.45) : dip;
  }
}

export function crossing(c: Chassis, dt: number, body?: { heaveV: number }) {
  const A = c.arcade;
  if (!A?.active) return;
  const a = c.spec.axles, at = c.body.translation(o), lands = c.bump > 0 && c.state.sinceLanding < 0.3 && !c.bumpFront && !c.bumpSide;
  const dip = A.ride.crossing.pass(lands ? 0 : c.bump, Math.abs(c.speed), a[a.length - 1] - a[0], dt, at.x, at.z);
  if (lands) return;
  c.bump = dip;
  if (dip && body) body.heaveV -= dip * 0.35;
}
