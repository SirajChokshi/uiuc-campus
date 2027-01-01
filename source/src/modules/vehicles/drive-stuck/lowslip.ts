import { Quaternion, Vector3 } from 'three';
import { GROUP, RAPIER, type Physics, type RayHit } from '../../../core/physics.ts';
import { deepCorner } from '../bugdrive/deep.ts';
import { roundPost } from '../bugdrive/post.ts';
import { clamp, type Slab } from '../impact/boxes.ts';
import { snags, type Probe } from '../impact/corner.ts';
import { brush, stuffOf, type Brush } from '../impact/glance.ts';
import type { Car } from '../vehicle.ts';

const FIXED = GROUP.static | GROUP.prop, SOLID = FIXED | GROUP.vehicle;
const DOWN = { x: 0, y: -1, z: 0 };
const HIGH = 0.85;
const UNDER = 0.08;

const q = new Quaternion(), up = new Vector3(), at = new Vector3(), o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 }, nrm = { x: 0, y: 0, z: 0 }, spot = { x: 0, y: 0, z: 0 };

function roundOf(c: RAPIER.Collider) {
  const t = c.shapeType(), S = RAPIER.ShapeType;
  return (t === S.Cylinder || t === S.Capsule) && c.radius() < 0.8 ? c.radius() : 0;
}

export class LowSlip {
  private p: Physics;
  private from!: RAPIER.Collider;
  private reach = 0;
  private y = 0; private x = 0; private z = 0; private met = false;
  private touches = new Map<number, { x: number; y: number; z: number }>();
  private add: (c: RAPIER.Collider) => void = () => {};
  private known: (c: RAPIER.Collider) => boolean = () => false;
  private x0 = 0; private y0 = 0; private z0 = 0; private gx = 0; private gz = 0; private level = 0.4;
  private body: RAPIER.RigidBody | undefined;
  private floor = 0.36;
  private line: Brush | null = null;

  constructor(p: Physics) { this.p = p; }

  forget() { this.body = undefined; this.line = null; this.touches.clear(); }

  gather(v: Car, reach: number, known: (c: RAPIER.Collider) => boolean, add: (c: RAPIER.Collider) => void) {
    this.touches.clear();
    const g = v.chassis?.touch?.skirtCollider;
    if (!g) return;
    this.floor = Math.min(0.4, Math.max(0.32, v.spec.r * 1.05));
    this.from = g; this.reach = reach; this.known = known; this.add = add;
    this.p.world.contactPairsWith(g, this.pair);
  }

  private pair = (c: RAPIER.Collider) => {
    if (c.parent()?.isDynamic() || this.known(c) || !this.find(this.from, c)) return;
    this.add(c);
  };

  private find(from: RAPIER.Collider, c: RAPIER.Collider) {
    this.met = false;
    this.p.world.contactPair(from, c, this.take);
    if (this.met) this.touches.set(c.handle, { x: this.x, y: this.y, z: this.z });
    return this.met;
  }

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    if (Math.abs(m.normal(nrm).y) > 0.6) return;
    for (let i = 0, n = m.numContacts(); i < n; i++) {
      if (m.contactDist(i) > this.reach) continue;
      const s = flipped ? m.localContactPoint2(i, spot) : m.localContactPoint1(i, spot);
      if (!s || (this.met && s.y >= this.y)) continue;
      this.met = true; this.x = s.x; this.y = s.y; this.z = s.z;
    }
  };

  chamfered(v: Car, c: RAPIER.Collider, y: number, rvx: number, rvz: number, rel: number) {
    if (!v.chassis?.touch?.skirtCollider || c.parent()?.isDynamic()) return false;
    const chamfer = Math.max(0.32, v.spec.r * 1.05) + 0.28;
    if (y > chamfer + 0.05 || !this.find(v.body!.collider(0), c)) return false;
    return this.top(v, c, rvx / rel, rvz / rel) < chamfer + 0.1;
  }

  private lay(v: Car) {
    up.set(0, 1, 0).applyQuaternion(q.copy(v.curQ));
    this.x0 = v.cur.x; this.y0 = v.cur.y + this.level; this.z0 = v.cur.z;
    this.gx = -up.x / up.y; this.gz = -up.z / up.y;
    this.body = v.body!;
  }

  private top(v: Car, c: RAPIER.Collider, ux: number, uz: number) {
    const t = this.touches.get(c.handle)!;
    let top = Infinity;
    const S = RAPIER.ShapeType, kind = c.shapeType();
    at.set(t.x, t.y, t.z).applyQuaternion(q.copy(v.curQ)).add(v.cur);
    if (kind === S.Cuboid || kind === S.Cylinder) {
      const half = kind === S.Cuboid ? c.halfExtents()!.y : c.halfHeight();
      top = t.y + (c.translation().y + half - at.y);
    } else {
      let most = -Infinity;
      const out = (at.z - v.cur.z) * ux - (at.x - v.cur.x) * uz < 0 ? -1 : 1;
      for (let w = v.spec.w / 2 + 0.05; w > 0.2; w -= 0.2) {
        const x = v.cur.x - uz * w * out, z = v.cur.z + ux * w * out;
        o.x = x; o.y = v.cur.y + this.floor + 0.01; o.z = z; d.x = ux; d.y = 0; d.z = uz;
        const face = this.p.raycast(o, d, v.spec.l / 2 + 1, FIXED);
        if (!face) continue;
        o.x = x + ux * (face.dist + 0.1); o.y = v.cur.y + 1.6; o.z = z + uz * (face.dist + 0.1);
        const h = this.p.raycast(o, DOWN, 1.6, FIXED);
        if (h) { most = h.point.y - v.cur.y; break; }
      }
      if (most > -Infinity) top = most;
    }
    return top;
  }

  private cast(x: number, z: number, dx: number, dz: number, far: number, lift: number): RayHit | null {
    const rise = this.gx * dx + this.gz * dz, l = Math.hypot(1, rise);
    o.x = x; o.z = z; o.y = this.y0 + this.gx * (x - this.x0) + this.gz * (z - this.z0) + lift;
    d.x = dx / l; d.y = rise / l; d.z = dz / l;
    return this.p.raycast(o, d, far * l, SOLID, this.body);
  }

  private probe: Probe = (x, z, dx, dz, far) => {
    const a = this.cast(x, z, dx, dz, far, 0), b = this.cast(x, z, dx, dz, far, Math.max(0.15, HIGH - this.level));
    return a && (!b || a.dist <= b.dist) ? a : b;
  };
  private keep = () => {};

  edge(v: Car, a: Slab, c: RAPIER.Collider, rvx: number, rvz: number, rel: number, going: Brush | null): Brush | null {
    const ux = rvx / rel, uz = rvz / rel;
    if (going?.corner && going === this.line) { this.lay(v); return this.probe(a.x, a.z, going.tx, going.tz, a.hl + 0.6) ? null : going; }
    const T = v.chassis!.touch;
    if ((T && T.since < 0.4) || v.trailer || stuffOf(this.p.tagOf(c)?.kind) === 'hedge') return null;
    const l = v.body!.linvel();
    if (!snags(rel - (l.x * ux + l.z * uz), rel)) return null;
    const y = Math.max(this.touches.get(c.handle)!.y, this.floor + 0.02);
    this.level = clamp(Math.min(y, this.top(v, c, ux, uz) - UNDER), this.floor - 0.04, 0.8);
    this.lay(v);
    const r = roundOf(c);
    if (r) {
      const p = c.translation();
      const light = brush(a, { x: p.x, z: p.z, fx: 0, fz: -1, hw: r, hl: r }, ux, uz, r);
      const G = roundPost(v, c, a, ux, uz, this.level, light, rel, this.probe, this.keep);
      return (this.line = G?.corner ? G : null);
    }
    return (this.line = deepCorner(a, ux, uz, this.probe));
  }
}
