import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

export const ROOM = 0.18;
const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop;
const UP = { x: 0, y: 1, z: 0 };

export class LensRoom {
  private body: Body;
  private ball = new RAPIER.Ball(ROOM);
  private from: V3 = { x: 0, y: 0, z: 0 };
  private dir: V3 = { x: 0, y: 0, z: 0 };
  private solid = (c: RAPIER.Collider) => !/hedge|shrub|bush|foliage|leaves|water/i.test(this.kind(c));
  private kind: (c: RAPIER.Collider) => string;

  constructor(body: Body, kind: (c: RAPIER.Collider) => string) { this.body = body; this.kind = kind; }

  keep(at: V3, low: number, p: V3) {
    const f = this.from, d = this.dir;
    f.x = at.x; f.y = at.y + Math.min(low, p.y - at.y); f.z = at.z;
    const rise = p.y - f.y;
    if (rise > 1e-3) f.y += this.body.sweep(f, UP, rise, this.ball, SOLID, undefined, this.solid);
    const dx = p.x - f.x, dz = p.z - f.z, l = Math.hypot(dx, dz);
    if (l > 1e-3) {
      d.x = dx / l; d.y = 0; d.z = dz / l;
      const go = this.body.sweep(f, d, l, this.ball, SOLID, undefined, this.solid);
      f.x += d.x * go; f.z += d.z * go;
    }
    p.x = f.x; p.y = f.y; p.z = f.z;
    return p;
  }

  share(a: V3, b: V3) {
    const d = this.dir, l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (l < 1e-3) return 1;
    d.x = (b.x - a.x) / l; d.y = (b.y - a.y) / l; d.z = (b.z - a.z) / l;
    return this.body.sweep(a, d, l, this.ball, GROUP.ground | GROUP.static, undefined, this.solid) / l;
  }
}
