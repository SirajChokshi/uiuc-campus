import { GROUP, RAPIER, groups, type Physics, type RayHit, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const BITE = 0.08, PUSH = 0.025;
const BURST = 4, CLEAR = 0.3;

interface Open { c: RAPIER.Collider; was: number; v: Vehicle; box: RAPIER.Cuboid; wide: RAPIER.Cuboid; clear: number; run: number; x: number; z: number }

const at = { x: 0, y: 0, z: 0 };

export class Thickets {
  private ph: Physics;
  private open: Open[] = [];
  private burst: (x: number, y: number, z: number, dx: number, dz: number, speed: number) => void;
  private tallest: number;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private cast: Physics['raycast'] | null = null;

  constructor(ph: Physics, tallest: number, burst: Thickets['burst']) { this.ph = ph; this.tallest = tallest; this.burst = burst; }

  has(c: RAPIER.Collider) { return this.open.some((o) => o.c === c); }

  private height(c: RAPIER.Collider, x: number, y: number, z: number) {
    const t = c.translation(), type = c.shape.type;
    if (type === RAPIER.ShapeType.Cuboid) return t.y + c.halfExtents()!.y - y;
    if (type === RAPIER.ShapeType.Cylinder) return t.y + c.halfHeight() - y;
    if (type !== RAPIER.ShapeType.TriMesh) return 1;
    const P = c.vertices(), I = c.indices();
    if (!I) return 1;
    let top = 0;
    for (let i = 0; i < I.length; i += 3) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let k = i; k < i + 3; k++) {
        const v = I[k] * 3, px = P[v] + t.x, py = P[v + 1] + t.y, pz = P[v + 2] + t.z;
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
        if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
      }
      if (x1 < x - 0.6 || x0 > x + 0.6 || z1 < z - 0.6 || z0 > z + 0.6 || y0 > y + 1.5) continue;
      if (y1 - y > top) top = y1 - y;
    }
    return top;
  }

  enter(c: RAPIER.Collider, v: Vehicle, b: RAPIER.RigidBody, box: RAPIER.Cuboid, dx: number, dz: number, speed: number) {
    const t = b.translation(), q = c.projectPoint({ x: t.x, y: t.y + 0.6, z: t.z }, true)?.point ?? t;
    if (this.height(c, q.x, t.y, q.z) > this.tallest) return -1;
    const was = c.collisionGroups(), e = box.halfExtents, wide = new RAPIER.Cuboid(e.x + 1, e.y, e.z + 1.5);
    c.setCollisionGroups((was & ~GROUP.vehicle) >>> 0);
    this.open.push({ c, was, v, box, wide, clear: 0, run: 0, x: t.x, z: t.z });
    this.hide();
    this.burst(q.x, t.y, q.z, dx, dz, speed);
    return BITE;
  }

  private hide() {
    if (this.cast) return;
    const ph = this.ph, cast = (this.cast = ph.raycast), ray = this.ray;
    const keep = (c: RAPIER.Collider) => !this.has(c);
    ph.raycast = (o: V3, d: V3, far: number, mask: number = GROUP.all & ~GROUP.sensor, skip?: RAPIER.RigidBody): RayHit | null => {
      const hit = cast.call(ph, o, d, far, mask, skip);
      if (!hit || d.y > -0.9 || !this.has(hit.collider)) return hit;
      ray.origin.x = o.x; ray.origin.y = o.y; ray.origin.z = o.z; ray.dir.x = d.x; ray.dir.y = d.y; ray.dir.z = d.z;
      const h = ph.world.castRayAndGetNormal(ray, far, true, undefined, groups(GROUP.all, mask), undefined, skip, keep);
      if (!h) return null;
      const s = h.timeOfImpact;
      return { dist: s, point: { x: o.x + d.x * s, y: o.y + d.y * s, z: o.z + d.z * s }, normal: h.normal, collider: h.collider, tag: ph.tagOf(h.collider) };
    };
  }

  step(dt: number, b: RAPIER.RigidBody | null) {
    if (!this.open.length) return 1;
    let keep = 1;
    for (let i = this.open.length - 1; i >= 0; i--) {
      const o = this.open[i];
      if (!o.c.isValid()) { this.open.splice(i, 1); continue; }
      const body = o.v.body?.isValid() ? o.v.body : null, t = body ? body.translation() : o.v.position, moved = Math.hypot(t.x - o.x, t.z - o.z);
      o.x = t.x; o.z = t.z;
      at.x = t.x; at.y = t.y + 0.7; at.z = t.z;
      let turn: RAPIER.Rotation;
      if ((o.v as { alive?: boolean }).alive !== false && o.c.intersectsShape(o.wide, at, (turn = body ? body.rotation() : { x: 0, y: Math.sin(o.v.yaw / 2), z: 0, w: Math.cos(o.v.yaw / 2) }))) {
        o.clear = 0;
        if (body && body === b && moved < 3 && o.c.intersectsShape(o.box, at, turn)) {
          keep *= Math.exp(-PUSH * moved);
          if ((o.run += moved) > BURST) {
            o.run = 0;
            const l = body.linvel(), sp = Math.hypot(l.x, l.z);
            if (sp > 2) this.burst(t.x + (l.x / sp) * 2, t.y, t.z + (l.z / sp) * 2, l.x / sp, l.z / sp, sp);
          }
        }
        continue;
      }
      if ((o.clear += dt) < CLEAR) continue;
      o.c.setCollisionGroups(o.was);
      this.open.splice(i, 1);
    }
    if (!this.open.length && this.cast) { this.ph.raycast = this.cast; this.cast = null; }
    return keep;
  }
}
