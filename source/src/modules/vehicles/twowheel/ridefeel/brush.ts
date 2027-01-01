import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER, type Physics } from '../../../../core/physics.ts';
import { clamp, smooth } from '../model.ts';

const WALLS = GROUP.static | GROUP.prop;
const FLOORS = GROUP.static | GROUP.prop | GROUP.ground;
export const LEDGE = 0.42;
const CARRY = 0.3;
const DOWN = { x: 0, y: -1, z: 0 };
 
const WALL_AT = [0.95, 0.7], ACROSS = [0, 0.2, -0.2];
const SLOW = [0.2, 0.4, 0.65], FAST = [0.12, 0.24, 0.36];

export const stepKeep = (h: number, v: number) => 1 - 0.16 * smooth(0.2, 0.42, h) * (0.5 + 0.5 * smooth(3, 14, v));

type Settle = (dt: number) => void;
const early = new WeakMap<Physics, Set<Settle>>();

export function beforeOthers(p: Physics, fn: Settle) {
  let set = early.get(p);
  if (!set) {
    const mine = (set = new Set<Settle>()), rest = [...p.afterStep];
    early.set(p, mine);
    p.afterStep.clear();
    p.afterStep.add((dt) => { for (const f of mine) f(dt); });
    for (const f of rest) p.afterStep.add(f);
  }
  set.add(fn);
  const s = set;
  return () => { s.delete(fn); };
}

export class Brush {
  since = 9;
  dirX = 0; dirZ = 0;
  outX = 0; outZ = 0;
  shift = 0;
  rub = 0;
  knock = 0;
  climbing = 0;
  ledgeY = 0;
  keep = 1;
  jolt = 1;
  armed = false;
  push = 0;
  steer = 0;
  spin = 0;

  private p: Physics;
  private b: RAPIER.RigidBody;
  private hull: RAPIER.Collider;
  private pre: Vector3;
  private half: number;
  private box: RAPIER.Cuboid;
  private v = new Vector3(); private w = new Vector3(); private q = new Quaternion(); private f = new Vector3();
  private n = { x: 0, y: 0, z: 0 }; private o = { x: 0, y: 0, z: 0 }; private d = { x: 0, y: 0, z: 0 };
  private rot = { x: 0, y: 0, z: 0, w: 1 };
  private nx = 0; private nz = 0; private best = 0; private reach = 0; private other = false; private touched = false; private floored = false; private rise = 0;
  kept = 0;
  spared = false;
  private slipT = 0;
  private spare = 0;

  constructor(p: Physics, b: RAPIER.RigidBody, pre: Vector3, length: number) {
    this.p = p; this.b = b; this.hull = b.collider(0); this.pre = pre; this.half = length / 2;
    this.box = new RAPIER.Cuboid(0.3, 0.25, Math.max(0.3, this.half - 0.1));
  }

  reset() { this.since = 9; this.shift = this.rub = this.knock = this.climbing = this.kept = this.slipT = 0; this.armed = this.spared = false; this.keep = 1; }
  get carrying() { return this.since < CARRY; }
  get slipping() { return this.slipT > 0; }

  pass(want: number, dt: number) {
    this.kept = Math.max(0, want);
    const t = this.b.translation(), look = Math.max(0.5, this.kept * 0.1), free = this.room(t.x, t.y + 0.85, t.z, this.dirX, this.dirZ, look);
    this.spare -= dt;
    if (free >= look) { this.slipT = Math.min(this.slipT, 0.06); return this.kept; }
    if (this.spare > this.slipT) this.slipT = this.spare;
    if (this.slipT < 0.1) this.kept = Math.min(this.kept, Math.max(0, free) * 10);
    this.shift = Math.max(this.shift, 2.5);
    return Math.min(this.kept, Math.max(0.3, (free - 0.05) / (dt * 3)));
  }

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const count = m.numContacts();
    let i = 0;
    while (i < count && m.contactDist(i) >= this.reach) i++;
    if (i === count) return;
    this.touched = true;
    const n = m.normal(this.n), l = Math.hypot(n.x, n.z);
    if (l < 0.3) return;
    const s = (flipped ? 1 : -1) / l, score = -(this.pre.x * n.x + this.pre.z * n.z) * s;
    if (score > this.best) { this.best = score; this.nx = n.x * s; this.nz = n.z * s; }
  };
  private meet = (m: RAPIER.TempContactManifold) => { if (m.numContacts()) this.other = true; };
  private pair = (o: RAPIER.Collider) => {
    const g = o.collisionGroups() >>> 16;
    if (g & WALLS) this.p.world.contactPair(this.hull, o, this.take);
    else if (g & GROUP.vehicle) this.p.world.contactPair(this.hull, o, this.meet);
    else if (g & GROUP.ground && this.climbing > 0) this.p.world.contactPair(this.hull, o, this.tread);
  };
  private tread = (m: RAPIER.TempContactManifold) => {
    for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < this.reach) { this.floored = true; return; }
  };

  private climb(top: number, speed: number) {
    this.ledgeY = top; this.climbing = 0.45;
    this.keep = 1 - (1 - stepKeep(this.rise, speed)) * this.jolt;
  }

  walled(dx: number, dz: number) {
    if (this.climbing > 0 || this.carrying) return false;
    const t = this.b.translation(), reach = this.half + 0.5;
    for (const up of WALL_AT) for (const off of ACROSS) {
      this.o.x = t.x - dz * off; this.o.y = t.y + up; this.o.z = t.z + dx * off; this.d.x = dx; this.d.y = 0; this.d.z = dz;
      const hit = this.p.raycast(this.o, this.d, reach, WALLS);
      if (!hit || hit.collider.parent()?.isDynamic()) continue;
      const n = hit.normal, l = Math.hypot(n.x, n.z);
      if (l > 0.8 && Math.abs(n.x * dx + n.z * dz) / l > 0.8) return true;
    }
    return false;
  }

  private room(x: number, y: number, z: number, dx: number, dz: number, dist: number) {
    const yaw = Math.atan2(-dx, -dz);
    this.rot.y = Math.sin(yaw / 2); this.rot.w = Math.cos(yaw / 2);
    this.o.x = x; this.o.y = y; this.o.z = z; this.d.x = dx; this.d.y = 0; this.d.z = dz;
    const hit = this.p.world.castShape(this.o, this.rot, this.d, this.box, 0, dist, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, WALLS | GROUP.vehicle), undefined, this.b);
    return hit ? hit.time_of_impact : dist;
  }

  private floor(x: number, y: number, z: number, drop: number) {
    this.o.x = x; this.o.y = y; this.o.z = z;
    const hit = this.p.raycast(this.o, DOWN, drop, FLOORS);
    return hit && hit.dist > 0 ? hit.point.y : NaN;
  }

  ledge(y: number, dx: number, dz: number, ahead: number) {
    const t = this.b.translation(), d = this.half + ahead, x = t.x + dx * d, z = t.z + dz * d;
    const top = this.floor(x, y + LEDGE + 0.12, z, LEDGE + 0.3);
    if (!(top - y > 0.08 && top - y <= LEDGE)) return NaN;
    this.rise = top - y;
    const far = this.floor(x + dx * 0.7, y + LEDGE + 0.12, z + dz * 0.7, LEDGE + 0.3);
    if (!(Math.abs(far - top) < 0.2)) return NaN;
    return this.room(t.x, Math.max(top, far) + 0.2 + 0.45, t.z, dx, dz, ahead + 1.2) >= ahead + 1.2 ? Math.max(top, far) : NaN;
  }

  scout(y: number, dx: number, dz: number, speed: number) {
    if (this.climbing > 0 || speed < 0.5) return;
    const t = this.b.translation(), reach = this.half + 0.25 + speed * 0.08;
    this.o.x = t.x; this.o.y = y + 0.26; this.o.z = t.z; this.d.x = dx; this.d.y = 0; this.d.z = dz;
    const hit = this.p.raycast(this.o, this.d, reach, FLOORS);
    if (!hit || Math.abs(hit.normal.y) > 0.7) return;
    const top = this.ledge(y, dx, dz, Math.max(0, hit.dist - this.half) + 0.25);
    if (top === top) this.climb(top, speed);
  }

  settle(dt: number) {
    this.spared = false;
    if (!this.armed) return;
    this.armed = false;
    this.since += dt;
    this.rub = Math.max(0, this.rub - dt * 4);
    this.climbing = Math.max(0, this.climbing - dt);
    if (this.slipT > 0) { this.slipT -= dt; this.since = 0; }
    const { b, pre, v, w } = this;
    if (!b.isValid()) return;
    v.copy(b.linvel()); w.copy(b.angvel());
    const cx = v.x - pre.x, cz = v.z - pre.z;
    if (cx * cx + cz * cz < 0.0025 && Math.abs(w.y - this.spin) < 0.05) return;
    const hs = Math.hypot(pre.x, pre.z);
    this.reach = hs * dt + 0.08; this.best = -Infinity; this.other = this.touched = this.floored = false;
    this.p.world.contactPairsWith(this.hull, this.pair);
    if (!this.touched || this.other) {
      if (this.touched) this.climbing = 0;
      else if (this.floored && !this.other) {
        this.spared = true;
        v.x = pre.x; v.z = pre.z; v.y = clamp(Math.max(pre.y, v.y), 0, 2);
        w.set(0, this.spin, 0);
        b.setLinvel(v, false); b.setAngvel(w, false);
      }
      return;
    }
    this.q.copy(b.rotation());
    this.f.set(0, 0, -1).applyQuaternion(this.q);
    const fl = Math.hypot(this.f.x, this.f.z) || 1, fx = this.f.x / fl, fz = this.f.z / fl, t = b.translation();
    if (hs > 1 && pre.x * fx + pre.z * fz < 0) return;
    const ux = hs > 0.5 ? pre.x / hs : fx, uz = hs > 0.5 ? pre.z / hs : fz;

    if (this.climbing <= 0 && (hs > 0.5 || this.push > 0.2)) {
      const top = this.ledge(t.y, ux, uz, 0.3);
      if (top === top) this.climb(top, hs);
    }
    if (this.climbing > 0) {
      const gap = this.ledgeY - 0.14 - t.y;
      if (gap > 0) b.setTranslation({ x: t.x, y: t.y + Math.min(0.05, gap), z: t.z }, false);
      this.spared = true;
      v.x = pre.x; v.z = pre.z; v.y = clamp(Math.max(pre.y, v.y), 0, 2);
      w.set(0, this.spin, 0);
      b.setLinvel(v, false); b.setAngvel(w, false);
      return;
    }
    if (this.slipping) {

      this.spared = true; w.y = this.spin;
      v.x = pre.x; v.z = pre.z;
      b.setLinvel(v, false); b.setAngvel(w, false);
      return;
    }
    if (this.best === -Infinity) return;
    const first = !this.carrying;

    w.y = this.spin + clamp(w.y - this.spin, -1, 1); w.x *= 0.3; w.z *= 0.3;
    v.y = Math.min(v.y, pre.y + 0.3);

    const into = -(ux * this.nx + uz * this.nz), y = t.y + 0.85, look = 1.2 + hs * 0.12;
    let tx = -this.nz, tz = this.nx;
    if (tx * ux + tz * uz < 0) { tx = -tx; tz = -tz; }
    const moving = hs > 0.8 || this.push > 0.3;
    const limit = !first ? 0.9 : this.push > 0.3 && hs < 4 ? 0.9 : 0.8;
    const wall = moving && into < limit && this.runsOn(t.x, y, t.z, tx, tz);

    if (!wall && moving && this.push > -0.1 && into > 0.2) {
      const rx = -fz, rz = fx, prefer = rx * this.nx + rz * this.nz >= 0 ? 1 : -1;
      search: for (const off of hs < 3 ? SLOW : FAST) for (const s of [prefer, -prefer]) {
        if (hs < 3 && this.steer * -s < -0.5) continue;
        this.o.x = t.x; this.o.y = y; this.o.z = t.z; this.d.x = rx * s; this.d.y = 0; this.d.z = rz * s;
        if (this.p.raycast(this.o, this.d, off + 0.4, WALLS | GROUP.vehicle, this.b)) continue;
        if (this.room(t.x + rx * s * off - fx * 0.15, y, t.z + rz * s * off - fz * 0.15, fx, fz, look) < look) continue;
        this.dirX = fx; this.dirZ = fz; this.outX = rx * s; this.outZ = rz * s;
        this.shift = clamp(off * 12, 2.5, 4.5); this.slipT = this.spare = 0.35 + (hs < 3 ? 0.2 : 0);
        this.kept = hs * (1 - off * 0.4); this.knock = Math.max(this.knock, hs - this.kept, 0.5);
        break search;
      }
      if (this.slipping) {
        this.since = 0; this.rub = Math.max(this.rub, clamp(hs / 12, 0.2, 1));
        this.spared = true; w.y = 0;
        v.x = pre.x; v.z = pre.z;
        b.setLinvel(v, false); b.setAngvel(w, false);
        return;
      }
    }

    if (wall) {
      const bite = clamp(into, 0, 1);
      const keep = first ? hs - hs * bite * (0.15 + 0.45 * bite) : hs * (1 - (0.1 + bite) * dt);
      if (first) this.knock = Math.max(this.knock, hs - keep);
      this.since = 0; this.dirX = tx; this.dirZ = tz; this.outX = this.nx; this.outZ = this.nz; this.shift = 0.4;
      this.rub = Math.max(this.rub, clamp(hs / 12, 0.2, 1)); this.spared = true;
      v.x = tx * keep + this.nx * 0.25; v.z = tz * keep + this.nz * 0.25;
      w.y = this.align(fx, fz);
    }
    b.setLinvel(v, false); b.setAngvel(w, false);
  }

  private runsOn(x: number, y: number, z: number, tx: number, tz: number) {
    this.o.x = x + tx * (this.half + 0.8); this.o.y = y; this.o.z = z + tz * (this.half + 0.8);
    this.d.x = -this.nx; this.d.y = 0; this.d.z = -this.nz;
    const hit = this.p.raycast(this.o, this.d, 1.5, WALLS);
    return !!hit && Math.abs(hit.normal.x * this.nx + hit.normal.z * this.nz) > 0.85;
  }

  align(fx: number, fz: number, gain = 12) {
    return clamp(Math.atan2(fz * this.dirX - fx * this.dirZ, fx * this.dirX + fz * this.dirZ) * gain, -5, 5);
  }
}
