import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { isRail, kindOf } from '../njump/rails.ts';

const R = 0.27, HALF = 0.61, SKIN = 0.03, LIFT = 0.91, STEP = 0.42;
export const LOW = 1.0, LIP = 0.3;
const LOW_HALF = LOW / 2 - R;
export const UNDER = 5;

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const STILL = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop | GROUP.resting);
const BARRIER = /barrier|barricade|gate|door|seal|block|bound|invis|hedge|turnstile|boom|bollard|vehicle|car\b|bus\b|truck/i;
const ALL = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);

export interface Touch { nx: number; nz: number; into: number; collider: RAPIER.Collider | null }

export class Duck {
  low = false;
  drop = 0;
  readonly touch: Touch = { nx: 0, nz: 0, into: 0, collider: null };
  private physics: Physics;
  private self: RAPIER.Collider;
  private cc: RAPIER.KinematicCharacterController;
  private shape: RAPIER.Capsule;
  private hit = new RAPIER.CharacterCollision();
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private at: V3 = { x: 0, y: 0, z: 0 };
  private dir: V3 = { x: 0, y: 0, z: 0 };
  private head = new RAPIER.Capsule((1.76 - 0.75) / 2 - 0.25, 0.25);
  private headMid = SKIN + (1.76 + 0.75) / 2;
  private hips = new RAPIER.Capsule((LOW - LIP) / 2 - 0.25, 0.25);
  private hipsMid = SKIN + (LOW + LIP) / 2 - 0.02;
  private near = new RAPIER.Ball(0.75);
  private shut = false;
  private see = (c: RAPIER.Collider) => !(this.shut = this.barred(c));
  private toe = new RAPIER.Ball(0.14);
  private ny = 1;
  private on: RAPIER.Collider | null = null;
  roof: RAPIER.Collider | null = null;

  constructor(physics: Physics, self: RAPIER.Collider, cc: RAPIER.KinematicCharacterController, shape: RAPIER.Capsule) { this.shape = shape; this.physics = physics; this.self = self; this.cc = cc; }

  get step() { return this.low ? LIP : STEP; }

  set(low: boolean, grounded: boolean) {
    if (low === this.low) return;
    this.low = low;
    this.drop = low ? HALF - LOW_HALF : 0;
    this.shape.halfHeight = low ? LOW_HALF : HALF;
    this.self.setHalfHeight(this.shape.halfHeight);
    this.self.setTranslationWrtParent({ x: 0, y: -this.drop, z: 0 });
    if (grounded) this.cc.enableAutostep(this.step, 0.12, false);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
  }

  private cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, shape: RAPIER.Shape, max: number, mask = STILL) {
    const a = this.at, d = this.dir;
    a.x = x; a.y = y; a.z = z; d.x = dx; d.y = dy; d.z = dz;
    return this.physics.world.castShape(a, ID, d, shape, 0, max, false, NS, mask, this.self);
  }

  room(x: number, y: number, z: number) {
    const a = this.at; a.x = x; a.y = y + this.headMid; a.z = z;
    return !this.physics.world.intersectionWithShape(a, ID, this.head, NS, STILL, this.self);
  }

  floor(x: number, y: number, z: number, up = 0.5, down = 0.6) {
    const o = this.ray.origin; o.x = x; o.y = y + up; o.z = z;
    const h = this.physics.world.castRayAndGetNormal(this.ray, up + down, true, NS, STILL, this.self);
    if (!h || h.timeOfImpact <= 0) { this.on = null; return NaN; }
    this.ny = Math.abs(h.normal.y); this.on = h.collider;
    return y + up - h.timeOfImpact;
  }

  grade(f: V3, dx: number, dz: number) {
    const o = this.ray.origin; o.x = f.x; o.y = f.y + 0.4; o.z = f.z;
    const h = this.physics.world.castRayAndGetNormal(this.ray, 0.9, true, NS, STILL, this.self);
    if (!h || h.timeOfImpact <= 0) return 0;
    const n = h.normal, s = n.y < 0 ? -1 : 1, ny = n.y * s;
    if (ny < 0.6) return 0;
    const own = (-(n.x * dx + n.z * dz) * s) / ny, y = f.y + 0.4 - h.timeOfImpact;
    const a = this.floor(f.x + dx * 0.7, y + own * 0.7, f.z + dz * 0.7, 0.5, 0.6);
    const b = this.floor(f.x - dx * 0.7, y - own * 0.7, f.z - dz * 0.7, 0.5, 0.6);
    if (Number.isNaN(a) || Number.isNaN(b)) return own;
    const span = (a - b) / 1.4;
    return Math.abs(own) < 0.03 && Math.abs(span) < 0.3 ? 0 : span;
  }

  ahead(f: V3, dx: number, dz: number, max: number, grade = 0, people = true) {
    const k = 1 / Math.hypot(1, grade);
    const h = this.cast(f.x, f.y + this.hipsMid + 0.04, f.z, dx * k, grade * k, dz * k, this.hips, max / k, people ? ALL : STILL);
    return h ? h.time_of_impact * k : max;
  }

  walled(f: V3, dx: number, dz: number, max: number, grade = 0) {
    const k = 1 / Math.hypot(1, grade);
    const h = this.cast(f.x, f.y + this.hipsMid + 0.04, f.z, dx * k, grade * k, dz * k, this.hips, max / k, ALL);
    if (!h) return false;
    const l = Math.hypot(h.normal1.x, h.normal1.z);
    return l > 0.3 && Math.abs(h.normal1.x * dx + h.normal1.z * dz) / l > 0.7;
  }

  cover(f: V3, dx: number, dz: number, max: number, grade = 0) {
    const k = 1 / Math.hypot(1, grade);
    const h = this.cast(f.x, f.y + this.headMid, f.z, dx * k, grade * k, dz * k, this.head, max / k);
    this.roof = h?.collider ?? null;
    return h ? h.time_of_impact * k : max;
  }

  barred(c: RAPIER.Collider | null) {
    if (!c) return false;
    const m = c.collisionGroups() >>> 16;
    if (c.parent() || (m !== GROUP.all && (m & (GROUP.vehicle | GROUP.resting)))) return true;
    const t = this.physics.tagOf(c), k = kindOf(t);
    if (k === 'building' || k === 'landmark' || k === 'home') return false;
    return isRail(k) || BARRIER.test(k) || (k === 'prop' && /fenc|rail|barrier|gate/i.test(t?.id ?? ''));
  }

  guarded(f: V3, dx: number, dz: number) {
    const a = this.at; a.x = f.x + dx * 0.5; a.y = f.y + 1.45; a.z = f.z + dz * 0.5;
    this.shut = false;
    this.physics.world.intersectionsWithShape(a, ID, this.near, this.see, NS, STILL, this.self);
    return this.shut;
  }

  feel(f: V3, dx: number, dz: number, reach: number): Touch | null {
    const T = this.touch;
    T.into = 0; T.collider = null;
    const take = (nx: number, nz: number, c: RAPIER.Collider | null) => {
      const l = Math.hypot(nx, nz);
      if (l < 0.3) return;
      nx /= l; nz /= l;
      let into = -(nx * dx + nz * dz);
      if (into < 0) { nx = -nx; nz = -nz; into = -into; }
      if (into > T.into) { T.nx = nx; T.nz = nz; T.into = into; T.collider = c; }
    };
    for (let i = 0, n = this.cc.numComputedCollisions(); i < n; i++) {
      const k = this.cc.computedCollision(i, this.hit);
      if (k && Math.abs(k.normal1.y) < 0.6) take(k.normal1.x, k.normal1.z, k.collider);
    }
    if (T.into > 0.05) return T;
    const h = this.cast(f.x, f.y + this.hipsMid, f.z, dx, 0, dz, this.hips, reach + 0.15, ALL)
      ?? this.cast(f.x, f.y + this.headMid, f.z, dx, 0, dz, this.head, reach + 0.15);
    if (h) take(h.normal1.x, h.normal1.z, h.collider);
    return T.into > 0.05 ? T : null;
  }

  past(f: V3, dx: number, dz: number, far = 0.5) {
    for (const off of [0.12, 0.22]) for (const s of [1, -1]) {
      const lx = dz * s, lz = -dx * s, o = { x: f.x + lx * off, y: f.y, z: f.z + lz * off };
      if (this.ahead(f, lx, lz, off) < off || this.ahead(o, dx, dz, far + 0.4) < far + 0.4 || this.cover(o, dx, dz, far + 0.4) < far + 0.4) continue;
      return s;
    }
    return 0;
  }

  strike(f: V3, dx: number, dz: number, reach: number, grade: number, square: number): Touch | null {
    const g = Math.max(grade, -0.1), k = 1 / Math.hypot(1, g), max = (reach - 0.14) / k;
    const h = this.cast(f.x, f.y + LIP + 0.2, f.z, dx * k, g * k, dz * k, this.toe, max);
    if (!h || Math.abs(h.normal1.y) > 0.5) return null;
    const c = h.collider, p = c.parent();
    if (p?.isDynamic() && p.mass() < 60) return null;
    const l = Math.hypot(h.normal1.x, h.normal1.z) || 1;
    let nx = h.normal1.x / l, nz = h.normal1.z / l;
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
    const into = -(nx * dx + nz * dz);
    if (into < square) return null;
    const T = this.touch; T.nx = nx; T.nz = nz; T.into = into; T.collider = c;
    return T;
  }

  lip(f: V3, dx: number, dz: number) {
    const g = this.floor(f.x + dx * (R + 0.15), f.y, f.z + dz * (R + 0.15), LIP + 0.05, 0.05);
    if (!(g - f.y > 0.03 && g - f.y <= LIP) || this.ny < 0.7 || this.on?.parent()) return false;
    return this.ahead({ x: f.x, y: g - LIP + 0.12, z: f.z }, dx, dz, 0.4) >= 0.4;
  }

  through(f: V3, dx: number, dz: number, from: number, open: (x: number, y: number, z: number) => boolean): V3 | null {
    if (this.barred(this.roof)) return null;
    let y = f.y;
    for (let d = 0.25; d <= from + UNDER; d += 0.25) {
      const x = f.x + dx * d, z = f.z + dz * d, g = this.floor(x, y, z, 0.4, 0.45);
      if (Number.isNaN(g) || this.ny < 0.75 || g - y > LIP || this.on?.parent()) return null;
      y = g;
      const a = this.at; a.x = x; a.y = y + this.hipsMid; a.z = z;
      if (this.physics.world.intersectionWithShape(a, ID, this.hips, NS, STILL, this.self)) return null;
      if (d > from + 0.1 && this.room(x, y, z)) {
        const ex = x + dx * 0.3, ez = z + dz * 0.3, e = this.floor(ex, y, ez, 0.4, 0.45);
        if (Number.isNaN(e) || !this.room(ex, e, ez)) return null;
        return open(ex, e, ez) ? { x: ex, y: e, z: ez } : null;
      }
    }
    return null;
  }
}
