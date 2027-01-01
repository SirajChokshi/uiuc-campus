import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FIXED = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);
const R = 0.27, HALF = 0.61, SKIN = 0.03, LIFT = 0.91, STEP = 0.42;
const INTO = 0.4;
const KEPT = 0.92;

const WALKED = new Set(['ground', 'building', 'landmark', 'home', 'stairs', 'ramp', 'static']);

const loose = (c: RAPIER.Collider) => { const m = c.collisionGroups() >>> 16; return !!c.parent() || (m !== GROUP.all && (m & (GROUP.vehicle | GROUP.ped)) !== 0); };

class Slant {
  private physics: Physics;
  private self: RAPIER.Collider;
  private cc: RAPIER.KinematicCharacterController;
  private hit = new RAPIER.CharacterCollision();
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private capsule = new RAPIER.Capsule(HALF, R);
  private out: V3 = { x: 0, y: 0, z: 0 };

  constructor(physics: Physics, self: RAPIER.Collider, cc: RAPIER.KinematicCharacterController) { this.physics = physics; this.self = self; this.cc = cc; }

  private sweep(o: V3, d: V3, max: number, mask: number) {
    return this.physics.world.castShape(o, ID, d, this.capsule, 0, max, false, NO_SENSORS, mask, this.self)?.time_of_impact ?? max;
  }
  private floor(x: number, top: number, z: number, depth: number) {
    this.ray.origin = { x, y: top, z };
    const h = this.physics.world.castRayAndGetNormal(this.ray, depth, true, NO_SENSORS, FIXED, this.self);
    return h && h.timeOfImpact > 0 && Math.abs(h.normal.y) > 0.7 && !loose(h.collider) && this.walked(h.collider) ? top - h.timeOfImpact : null;
  }
  private walked(c: RAPIER.Collider) { return c.collisionGroups() >>> 16 === GROUP.ground || WALKED.has(this.physics.tagOf(c)?.kind ?? ''); }

  step(f: V3, dx: number, dz: number): V3 | null {
    const len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    let ix = 0, iz = 0, best = 0;
    for (let i = 0, n = this.cc.numComputedCollisions(); i < n; i++) {
      const k = this.cc.computedCollision(i, this.hit);
      if (!k?.collider || k.normal1.y > 0.75) continue;
      if (k.witness1.y - f.y > STEP + 0.05 || loose(k.collider)) return null;
      const l = Math.hypot(k.normal1.x, k.normal1.z);
      if (l < 1e-3) continue;
      let nx = -k.normal1.x / l, nz = -k.normal1.z / l;
      if (nx * ux + nz * uz < 0) { nx = -nx; nz = -nz; }
      const into = nx * ux + nz * uz;
      if (into > best) { best = into; ix = nx; iz = nz; }
    }
    if (best < INTO) return null;

    const sky = f.y + STEP + 0.02;
    const near = this.floor(f.x + ix * (R + 0.1), sky, f.z + iz * (R + 0.1), STEP);
    if (near === null || near - f.y < 0.04) return null;
    const deep = this.floor(f.x + ix * (R + 0.24), sky, f.z + iz * (R + 0.24), STEP);
    if (deep === null || deep < near - 0.05) return null;

    const rise = this.sweep({ x: f.x, y: f.y + LIFT, z: f.z }, UP, STEP, FIXED);
    if (rise < near - f.y - 0.05) return null;
    const raised = { x: f.x, y: f.y + LIFT + rise, z: f.z }, ahead = Math.max(len, 0.12);
    if (this.sweep(raised, { x: ux, y: 0, z: uz }, ahead, SOLID) < ahead - 1e-3) return null;
    const drop = this.sweep({ x: f.x + dx, y: raised.y, z: f.z + dz }, DOWN, rise, FIXED);
    const o = this.out;
    o.x = dx; o.z = dz;
    o.y = Math.min(Math.max(rise - drop + SKIN, 0), rise);
    return o;
  }
}

const helpers = new WeakMap<RAPIER.Collider, Slant>();

export function stepOver(physics: Physics, self: RAPIER.Collider, cc: RAPIER.KinematicCharacterController, f: V3, dx: number, dz: number, m: V3): V3 | null {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4 || (m.x * dx + m.z * dz) / len >= len * KEPT) return null;
  let s = helpers.get(self);
  if (!s) helpers.set(self, s = new Slant(physics, self, cc));
  return s.step(f, dx, dz);
}
