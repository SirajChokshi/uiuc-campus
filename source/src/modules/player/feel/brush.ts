import { girth } from '../nfence/slender.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const POSTS = /tree|lamp|pole|post|bollard|sign|hydrant|signal/i;
const OFFSETS = [0.15, 0.3, 0.45];
const TRUNK = 0.7;
const FROM = 2.6;

export class Brush {
  private physics: Physics;
  private self: RAPIER.Collider;
  private shape = new RAPIER.Capsule(0.35, 0.29);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private side = 1;
  private bend = 0;
  private wait = 0;
  private goal = 0;

  constructor(physics: Physics, self: RAPIER.Collider) { this.physics = physics; this.self = self; }
  reset() { this.bend = this.goal = this.wait = 0; }

  private sweep(o: V3, x: number, z: number, max: number) {
    return this.physics.world.castShape(o, ID, { x, y: 0, z }, this.shape, 0, max, true, NO_SENSORS, MASK, this.self);
  }

  step(f: V3, dx: number, dz: number, dt: number, on: boolean) {
    const len = Math.hypot(dx, dz), speed = len / dt;
    if (!on || speed < FROM) { this.goal = 0; this.wait = 0; }
    else if ((this.wait -= dt) <= 0) { this.wait = 0.05; this.goal = this.look(f, dx / len, dz / len, Math.min(1.6, 0.35 + speed * 0.18)); }
    this.bend += Math.max(-8 * dt, Math.min(8 * dt, this.goal - this.bend));
    if (!on) this.bend = 0;
    return this.bend;
  }

  private look(f: V3, ux: number, uz: number, reach: number) {
    const o = { x: f.x, y: f.y + 1.15, z: f.z };
    const hit = this.sweep(o, ux, uz, reach);
    if (!hit) return 0;
    const c = hit.collider;
    if (c === this.physics.ground || c.parent()) return 0;
    const bits = c.collisionGroups() >>> 16;
    if (bits !== GROUP.all && bits & (GROUP.vehicle | GROUP.ped)) return 0;
    const ahead = hit.time_of_impact, lx = -uz, lz = ux;
    const open = (s: number) => {
      const room = this.sweep(o, lx * s, lz * s, OFFSETS[2])?.time_of_impact ?? 1;
      for (const off of OFFSETS) {
        if (off > room) break;
        if (!this.sweep({ x: o.x + lx * s * off, y: o.y, z: o.z + lz * s * off }, ux, uz, ahead + 1)) return off;
      }
      return 0;
    };
    const kind = this.physics.tagOf(c)?.kind ?? '';
    const trunk = kind === 'tree' && c.shapeType() === RAPIER.ShapeType.Cylinder, r = trunk ? c.radius() : girth(c, this.physics.tagOf(c), lx, lz);
    if (r) {
      const t = c.translation(), tx = t.x - f.x, tz = t.z - f.z, off = tx * lx + tz * lz, need = r + 0.33 - Math.abs(off);
      if (need > (trunk ? OFFSETS[2] : OFFSETS[1])) {
        if (need > TRUNK) return 0;
        let s = this.goal ? this.side : off > 0 ? -1 : 1;
        if (!trunk && !this.goal && this.sweep(o, lx * s, lz * s, r + 0.33 + s * off)) s = -s;
        const way = r + 0.33 + s * off;
        if (way > TRUNK || this.sweep(o, lx * s, lz * s, way)) return 0;
        const beside = { x: o.x + lx * s * way, y: o.y, z: o.z + lz * s * way };
        if (this.sweep(beside, ux, uz, ahead + 1) || !this.floored(beside.x + ux * (ahead + 0.4), f.y, beside.z + uz * (ahead + 0.4))) return 0;
        this.side = s;
        return s * Math.min(0.9, way / Math.max(0.4, ahead + 0.15));
      }
    }
    const a = open(this.side), b = open(-this.side);
    if (!a && !b) return 0;
    const s = this.goal && a ? this.side : !a || (b && b < a) ? -this.side : this.side, off = s === this.side ? a : b;
    if (off > OFFSETS[1] && !POSTS.test(kind)) return 0;
    const ex = f.x + lx * s * off + ux * (ahead + 0.4), ez = f.z + lz * s * off + uz * (ahead + 0.4);
    if (!this.floored(ex, f.y, ez)) return 0;
    this.side = s;
    return s * Math.min(0.8, off / Math.max(0.4, ahead));
  }

  private floored(x: number, y: number, z: number) {
    this.ray.origin = { x, y: y + 0.5, z };
    return !!this.physics.world.castRay(this.ray, 1, true, NO_SENSORS, MASK, this.self);
  }
}
