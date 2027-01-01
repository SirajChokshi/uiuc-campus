import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER, type Physics, type RayHit } from '../../../core/physics.ts';
import { wheelRay } from '../bugdrive/footing.ts';

const SOLID = GROUP.static | GROUP.prop;
const ONLY_SOLID = groups(GROUP.vehicle, SOLID);
const DOWN = { x: 0, y: -1, z: 0 };
const INSET = 0.03;
const DEPTH = 0.34;

const STEEP = 0.94;

const at = new Vector3(), q = new Quaternion(), n3 = { x: 0, y: 0, z: 0 }, o3 = { x: 0, y: 0, z: 0 };

const MOST = 0.4;
const clearance = (r: number) => Math.min(MOST, Math.max(0.32, r * 1.05));

function climbs(p: Physics, hit: RayHit, y: number, clear: number) {
  const n = hit.normal, over = hit.point.y - y;
  if (over < 0.03 || n.y >= STEEP || n.y < 0.55) return false;
  const l = Math.hypot(n.x, n.z), d = Math.min(1.5, ((clear - over) * n.y) / l + 0.15);
  o3.x = hit.point.x - (n.x / l) * d; o3.y = y + clear + 0.5; o3.z = hit.point.z - (n.z / l) * d;
  const up = wheelRay(p, o3, DOWN, 0.5, SOLID);
  return !!up && up.point.y - y > clear;
}

export function underLedge(p: Physics, hit: RayHit | null, o: { x: number; y: number; z: number }, y: number, reach: number, r: number): RayHit | null {
  if (!hit || !(hit.collider.collisionGroups() >>> 16 & SOLID)) return hit;
  const clear = clearance(r);
  if (hit.point.y - y <= clear && !climbs(p, hit, y, clear)) return hit;
  return p.raycast(o, DOWN, reach, GROUP.ground) ?? hit;
}

export class Guard {
  readonly col: RAPIER.Collider;
  readonly low: number;
  private p: Physics;
  private hull: RAPIER.Collider;
  private b: RAPIER.RigidBody;
  private on = false;
  private wait = 0; private reach = 0; private met = false; private into = 0;
  private pre = new Vector3(); private v = new Vector3();
  readonly face = new Vector3();
  private inner: RAPIER.Cuboid;
  private mid: Vector3;

  constructor(p: Physics, b: RAPIER.RigidBody) {
    this.p = p; this.b = b;
    const hull = (this.hull = b.collider(0)), v = (hull.shape as RAPIER.ConvexPolyhedron).vertices;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity;
    for (let i = 0; i < v.length; i += 3) {
      x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]);
      z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]);
    }
    y0 = Math.min(y0, MOST);
    this.low = y0 + 0.04;
    const c = Math.min(0.3, (z1 - z0) * 0.15), pts: number[] = [];
    for (const y of [y0, y0 + DEPTH]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = (sx < 0 ? -x0 : x1) - INSET, z = (z0 + z1) / 2, hz = (z1 - z0) / 2 - INSET;
      pts.push(sx * x, y, z + sz * (hz - c), sx * (x - c), y, z + sz * hz);
    }
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts))!.setDensity(0)
      .setFriction(0.25).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0.1)
      .setCollisionGroups(ONLY_SOLID).setSolverGroups(ONLY_SOLID).setEnabled(false)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(hull.contactForceEventThreshold());
    this.col = p.world.createCollider(desc, b);
    const tag = p.tagOf(hull);
    if (tag) p.tag(this.col, tag);
    this.inner = new RAPIER.Cuboid((x1 - x0) / 2 - 0.15, DEPTH / 2 - 0.03, (z1 - z0) / 2 - 0.2);
    this.mid = new Vector3(0, y0 + DEPTH / 2, (z0 + z1) / 2);
  }

  get active() { return this.on ? this.col : null; }

  update(dt: number, want: boolean) {
    if (!want) { this.off(); return; }
    if (this.on || (this.wait -= dt) > 0) return;
    q.copy(this.b.rotation()); at.copy(this.mid).applyQuaternion(q).add(this.b.translation());
    if (this.p.world.intersectionWithShape(at, q, this.inner, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, ONLY_SOLID)) { this.wait = 0.1; return; }
    this.on = true; this.col.setEnabled(true);
  }

  steady(v: Vector3, w: Vector3, pre: Vector3, spin: Vector3, reach: number) {
    this.face.set(0, 0, 0);
    if (!this.on) return false;
    this.reach = reach; this.met = false; this.into = 0; this.pre = pre; this.v = v;
    this.p.world.contactPairsWith(this.col, this.pair);
    if (!this.met) this.p.world.contactPairsWith(this.hull, this.hullPair);
    if (!this.met) return false;
    v.y = Math.min(v.y, pre.y);
    w.x = spin.x; w.z = spin.z;
    return true;
  }
  private hullPair = (o: RAPIER.Collider) => { if (!this.met && o.collisionGroups() >>> 16 & SOLID) this.p.world.contactPair(this.hull, o, this.hullTake); };
  private hullTake = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const n = m.normal(n3), l = Math.hypot(n.x, n.z), s = (flipped ? -1 : 1) / (l || 1), nx = n.x * s, nz = n.z * s;
    if (l < 0.3) return;
    for (let i = 0, k = m.numContacts(); i < k; i++) {
      if (m.contactDist(i) >= this.reach) continue;
      const c = flipped ? m.localContactPoint2(i, n3) : m.localContactPoint1(i, n3);
      if (!c || c.y > this.low + DEPTH + 0.1) continue;
      const t = this.b.translation();
      at.set(c.x, c.y, c.z).applyQuaternion(q.copy(this.b.rotation())).add(t);
      at.x += nx * 0.1; at.z += nz * 0.1; at.y = t.y + this.low + DEPTH + 0.2;
      const over = wheelRay(this.p, at, DOWN, DEPTH + 0.3, SOLID);
      if (over && over.dist > 0.01) { this.met = true; return; }
      return;
    }
  };
  private pair = (o: RAPIER.Collider) => this.p.world.contactPair(this.col, o, this.take);
  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    let i = 0;
    const k = m.numContacts();
    while (i < k && m.contactDist(i) >= this.reach) i++;
    if (i === k) return;
    const n = m.normal(n3), s = flipped ? 1 : -1, up = n.y * s;
    if (up < -0.6) return;
    this.met = true;
    if (up <= 0.6 || up >= STEEP) return;
    const l = Math.hypot(n.x, n.z) || 1, nx = (n.x * s) / l, nz = (n.z * s) / l, v = this.v;
    const into = -(this.pre.x * nx + this.pre.z * nz);
    if (into <= 0) return;
    const left = -(v.x * nx + v.z * nz);
    if (left > 0) { v.x += nx * left; v.z += nz * left; }
    if (into > this.into) { this.into = into; this.face.set(nx, 0, nz); }
  };

  off() { this.wait = 0; if (this.on) { this.on = false; if (this.col.isValid()) this.col.setEnabled(false); } }

  dispose() { this.on = false; this.p.remove(this.col); }
}
