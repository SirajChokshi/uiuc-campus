import { Quaternion, Vector3 } from 'three';
import { GROUP, RAPIER, type Physics } from '../../../core/physics.ts';
import { clamp } from './drift.ts';
import { Guard } from './ledge.ts';
import { wheelRay } from '../bugdrive/footing.ts';

const WALLS = GROUP.static | GROUP.prop;
const GLIDE = 0.4;

export class Contacts {
  scrape = 0;
  private normal = new Vector3();
  quiet = 0;
  since = 9;
  private wall = new Vector3(); private glide = 0;
  private p: Physics;
  private b: RAPIER.RigidBody;
  private hull: RAPIER.Collider;
  readonly pre: Vector3;
  readonly preSpin = new Vector3();
  private v = new Vector3(); private w = new Vector3(); private f = new Vector3(); private q = new Quaternion();
  private n = { x: 0, y: 0, z: 0 }; private o = { x: 0, y: 0, z: 0 }; private d = { x: 0, y: 0, z: 0 };
  private best = 0; private reach = 0; private other = false;
  private skirt: Guard | null = null;
  private from: RAPIER.Collider;

  constructor(p: Physics, b: RAPIER.RigidBody, pre: Vector3) { this.pre = pre; this.p = p; this.b = b; this.hull = this.from = b.collider(0); }

  reset() { this.scrape = 0; this.since = 9; this.skirt?.off(); }

  guard(dt: number, on: boolean) { if (on || this.skirt) (this.skirt ??= new Guard(this.p, this.b)).update(dt, on); }
  get skirtCollider() { return this.skirt?.active ?? null; }
  dispose() { this.skirt?.dispose(); this.skirt = null; }

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    let i = 0;
    const count = m.numContacts();
    while (i < count && m.contactDist(i) >= this.reach) i++;
    if (i === count) return;
    const n = m.normal(this.n), s = (flipped ? 1 : -1) / (Math.hypot(n.x, n.z) || 1);
    if (Math.abs(n.y) > 0.6) return;
    const score = 1 - (this.pre.x * n.x + this.pre.z * n.z) * s;
    if (score <= this.best) return;
    this.best = score;
    this.normal.set(n.x * s, 0, n.z * s);
  };
  private meet = (m: RAPIER.TempContactManifold) => { if (m.numContacts()) this.other = true; };
  private pair = (o: RAPIER.Collider) => {
    if (o.collisionGroups() >>> 16 & WALLS) this.p.world.contactPair(this.from, o, this.take);
    else if (this.p.tagOf(o)?.kind === 'vehicle') this.p.world.contactPair(this.hull, o, this.meet);
  };

  carrying(fwd: Vector3, vel: Vector3, ask: number) {
    if (this.since > GLIDE || Math.hypot(vel.x, vel.z) < 3) return 0;
    const hs = Math.hypot(vel.x, vel.z), away = (vel.x * this.wall.x + vel.z * this.wall.z) / hs;
    const s = fwd.x * vel.x + fwd.z * vel.z > 0 ? 1 : -1, off = (fwd.x * this.wall.x + fwd.z * this.wall.z) * s;
    const left = vel.z * this.wall.x - vel.x * this.wall.z > 0 ? 1 : -1;
    if (away > 0.2 || (s > 0 && off > 0.06 && ask * left > 0.15)) return 0;
    return this.glide * clamp((GLIDE - this.since) * 8, 0, 1);
  }

  align(fwd: Vector3, vel: { x: number; z: number }, ask: number) {
    const n = this.wall, s = fwd.x * vel.x + fwd.z * vel.z > 0 ? 1 : -1;
    let tx = -n.z, tz = n.x;
    if (tx * vel.x + tz * vel.z < 0) { tx = -tx; tz = -tz; }
    const hx = fwd.x * s, hz = fwd.z * s, rate = clamp(Math.atan2(hz * tx - hx * tz, hx * tx + hz * tz) * 8, -2.2, 2.2);
    const left = tz * n.x - tx * n.z > 0 ? 1 : -1;
    return s > 0 && ask * left > Math.max(0, rate * left) ? ask : rate;
  }

  adopt(nx: number, nz: number) { this.wall.set(nx, 0, nz); this.since = 0; this.glide = 1; }
  pass = false;

  private continues(tx: number, tz: number) {
    const t = this.b.translation(), n = this.normal, o = this.o, d = this.d;
    o.x = t.x + tx * 3; o.y = t.y + 0.8; o.z = t.z + tz * 3;
    d.x = -n.x; d.y = 0; d.z = -n.z;
    let hit = wheelRay(this.p, o, d, 4.5, WALLS);
    if (!hit && this.skirt?.active) { o.y = t.y + this.skirt.low; hit = wheelRay(this.p, o, d, 4.5, WALLS); }
    if (!hit) return false;
    const l = Math.hypot(hit.normal.x, hit.normal.z) || 1;
    return Math.abs((hit.normal.x * n.x + hit.normal.z * n.z) / l) > 0.85;
  }

  carry(vel: Vector3, ask: number, share: number, dt: number) {
    const n = this.wall, into = vel.x * n.x + vel.z * n.z;
    if (into < 0) { vel.x -= n.x * into * share; vel.z -= n.z * into * share; }
    if ((vel.z * n.x - vel.x * n.z) * ask > 0) { const a = ask * dt, x = vel.x; vel.x += vel.z * a; vel.z -= x * a; }
    const rub = 1 - 0.06 * share * dt; vel.x *= rub; vel.z *= rub;
  }

  settle(dt: number, live: boolean, grounded: boolean) {
    const { b, pre, v, w, normal: n } = this;
    this.since += dt;
    if (this.pass) { this.pass = false; return; }
    this.scrape = Math.max(0, this.scrape - dt * 6);
    if (b.isSleeping()) return;
    let t = b.linvel(); v.set(t.x, t.y, t.z);
    t = b.angvel(); w.set(t.x, t.y, t.z);
    const dvx = v.x - pre.x, dvz = v.z - pre.z, dvy = v.y - (pre.y - 9.81 * dt);
    const changed = dvx * dvx + dvz * dvz > 1e-4 || dvy > 0.05 || Math.abs(w.y - this.preSpin.y) > 0.02;
    if (!changed) return;
    this.reach = Math.hypot(pre.x, pre.z) * dt + 0.1;
    this.best = -Infinity; this.other = false;
    this.q.copy(b.rotation());
    this.p.world.contactPairsWith((this.from = this.hull), this.pair);
    const skirt = this.skirt?.active;
    if (skirt) this.p.world.contactPairsWith((this.from = skirt), this.pair);
    const upY = 1 - 2 * (this.q.x * this.q.x + this.q.z * this.q.z);
    let dirty = false;
    if (upY > 0.7 && dvy > 0.5) { v.y = pre.y + 0.3; dirty = true; }
    if (skirt && upY > 0.8 && this.skirt!.steady(v, w, pre, this.preSpin, this.reach)) {
      dirty = true; b.setAngvel(w, false);
      if (this.best === -Infinity && this.skirt!.face.lengthSq()) { n.copy(this.skirt!.face); this.best = 1; }
    }
    if (!live || this.best === -Infinity || this.other || !grounded || upY < 0.8) { if (dirty) b.setLinvel(v, false); return; }

    const hs = Math.hypot(pre.x, pre.z);
    if (hs < 2) { if (dirty) b.setLinvel(v, false); return; }
    const into = -(pre.x * n.x + pre.z * n.z), share = into / hs;
    this.f.set(0, 0, -1).applyQuaternion(this.q);
    const facing = this.f.x * pre.x + this.f.z * pre.z > 0 ? 1 : -1;
    const nose = -(this.f.x * n.x + this.f.z * n.z) * facing;
    let tx = -n.z, tz = n.x;
    if (tx * pre.x + tz * pre.z < 0) { tx = -tx; tz = -tz; }
    let glide = clamp((0.85 - Math.max(share, nose * 0.9)) / 0.2, 0, 1) * clamp((hs - 2) / 3, 0, 1);
    if (glide > 0 && !this.continues(tx, tz)) glide = 0;
    const spinCap = clamp(hs * 0.06, 0.8, 2.2);
    w.y = this.preSpin.y + clamp(w.y - this.preSpin.y, -spinCap, spinCap);
    if (glide > 0) {
      const along = pre.x * tx + pre.z * tz, got = v.x * tx + v.z * tz, out = v.x * n.x + v.z * n.z;
      const first = this.since > GLIDE;
      const kept = first ? hs - Math.max(0, into) * (0.2 + 0.5 * Math.max(0, share)) : along;
      const sp = got + (Math.max(0, kept) - got) * glide, leave = clamp(out, 0, 0.4) * glide + out * (1 - glide);
      this.since = 0; this.glide = glide;
      v.x = tx * sp + n.x * leave; v.z = tz * sp + n.z * leave;
      this.wall.copy(n);
      w.y += (this.align(this.f, v, 0) - w.y) * glide;
      w.x *= 0.5; w.z *= 0.5;
      this.scrape = Math.max(this.scrape, clamp(Math.abs(along) / 25, 0.1, 1) * glide);
    }
    b.setLinvel(v, false); b.setAngvel(w, false);
  }
}
