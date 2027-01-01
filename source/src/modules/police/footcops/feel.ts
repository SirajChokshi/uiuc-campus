import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Feel, Point } from './mesh.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const BODY = GROUP.static | GROUP.prop;
const RISE = 0.45, R = 0.2, MID = 1.08;
const torso = new RAPIER.Capsule(0.4, R), roomy = new RAPIER.Capsule(0.4, 0.3);
const rooted = (c: RAPIER.Collider) => { const b = c.parent(); return !b || b.isFixed(); };

export class Probe implements Feel {
  private ph: Physics;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private o = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private walls = groups(GROUP.all, BODY);
  private floors: number;

  constructor(ph: Physics, at: Point) {
    this.ph = ph;
    this.floors = this.walls;
    const own = this.floor(at.x, at.y + 0.5, at.z, 1.2);
    if (Number.isNaN(own)) this.floors = groups(GROUP.all, BODY | GROUP.ground);
  }

  floor(x: number, top: number, z: number, depth: number) {
    const r = this.ray;
    r.origin.x = x; r.origin.y = top; r.origin.z = z;
    const h = this.ph.world.castRayAndGetNormal(r, depth, true, FLAGS, this.floors, undefined, undefined, rooted);
    return !h || h.timeOfImpact <= 0 || Math.abs(h.normal.y) < 0.6 ? NaN : top - h.timeOfImpact;
  }

  passes(a: Point, b: Point) {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
    if (l < 1e-3) return true;
    const o = this.o, d = this.d;
    o.x = a.x; o.y = Math.max(a.y, b.y) + MID; o.z = a.z; d.x = dx / l; d.z = dz / l;
    return !this.ph.world.castShape(o, ID, d, torso, 0, l, true, FLAGS, this.walls, undefined, undefined, rooted);
  }

  step(a: Point, x: number, z: number) {
    const o = this.o;
    o.x = x; o.y = a.y; o.z = z;
    if (!this.passes(a, o)) return NaN;
    const y = this.floor(x, a.y + RISE, z, RISE * 2);
    if (Number.isNaN(y)) return NaN;
    if (Math.abs(y - a.y) > 0.04) {
      o.x = x; o.y = y + MID; o.z = z;
      if (this.ph.world.intersectionWithShape(o, ID, torso, FLAGS, this.walls, undefined, undefined, rooted)) return NaN;
    }
    return y;
  }

  stands(p: Point) {
    const o = this.o;
    o.x = p.x; o.y = p.y + MID; o.z = p.z;
    return !this.ph.world.intersectionWithShape(o, ID, roomy, FLAGS, this.walls, undefined, undefined, rooted);
  }
}
