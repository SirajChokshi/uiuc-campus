import { Quaternion, Vector3 } from 'three';
import { GROUP, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { creep, deepCorner, hurts, stride, toll } from '../bugdrive/deep.ts';
import { roundPost } from '../bugdrive/post.ts';
import { clipToll, scuff } from '../bugdrive/scuff.ts';
import { LowSlip } from '../drive-stuck/lowslip.ts';
import type { Car } from '../vehicle.ts';
import { isLight } from './anchor.ts';
import { clamp, type Slab } from './boxes.ts';
import { snags, type Probe } from './corner.ts';
import { brush, isRace, part, rub, stuffOf, type Brush } from './glance.ts';

const GUIDE = 0.35;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const spot = { x: 0, y: 0, z: 0 };
const vel = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 }, nrm = { x: 0, y: 0, z: 0 };
const rot = new Quaternion(), fwd = new Vector3();

function slimOf(c: RAPIER.Collider, wide = 0) {
  const t = c.shapeType(), S = RAPIER.ShapeType;
  if (t === S.Cylinder || t === S.Capsule) return c.radius() < 0.6 + wide && c.halfHeight() > 0.5;
  if (t === S.Cuboid) { const h = c.halfExtents(); return !!h && Math.max(h.x, h.z) < 0.4 + wide / 2 && h.y > 0.8; }
  return false;
}

export function wallHit(p: Physics, v: Car, c: RAPIER.Collider, dv: number, pvx: number, pvz: number) {
  const n = normalTo(p, v, c, pvx / dv, pvz / dv) ?? { nx: pvx / dv, nz: pvz / dv }, pre = v.chassis!.preVel;
  const kind = p.tagOf(c)?.kind ?? 'static', slide = Math.abs(pre.z * n.nx - pre.x * n.nz);
  return { jolt: dv, nx: n.nx, nz: n.nz, kind, stuff: stuffOf(kind, slimOf(c, 0.2)), glancing: slide > 4 && slide > dv * 2 };
}

function normalTo(p: Physics, v: Car, c: RAPIER.Collider, px: number, pz: number) {
  const b = v.body;
  if (!b?.isValid() || !c.isValid()) return null;
  let best = 0.5, found: { nx: number; nz: number } | null = null;
  const l = Math.hypot(px, pz) || 1;
  for (let i = 0; i < b.numColliders(); i++) p.world.contactPair(b.collider(i), c, (m, flipped) => {
    if (!m.numContacts()) return;
    const n = m.normal(nrm), len = Math.hypot(n.x, n.z);
    if (Math.abs(n.y) > 0.6 || len < 0.5) return;
    const s = (flipped ? 1 : -1) / len, nx = n.x * s, nz = n.z * s, agree = (nx * px + nz * pz) / l;
    if (agree > best) { best = agree; found = { nx, nz }; }
  });
  return found as { nx: number; nz: number } | null;
}

export function slabOf(v: Car): Slab {
  const p = v.chassis ? v.cur : v.position;
  fwd.set(0, 0, -1).applyQuaternion(v.chassis ? v.curQ : v.object.quaternion);
  const l = Math.hypot(fwd.x, fwd.z) || 1;
  return { x: p.x, z: p.z, fx: fwd.x / l, fz: fwd.z / l, hw: v.spec.w / 2, hl: v.spec.l / 2 };
}

function motion(o: Car | null | undefined, out: { x: number; z: number }) {
  if (!o) out.x = out.z = 0;
  else if (o.chassis) { out.x = o.chassis.preVel.x; out.z = o.chassis.preVel.z; }
  else { out.x = -Math.sin(o.yaw) * o.speed; out.z = -Math.cos(o.yaw) * o.speed; }
  return out;
}

const rival = (ctx: Ctx, o: Car) => o.owner === 'activities' && o.driver === 'ai' && isRace(ctx.services.activities?.active?.kind);

interface Touch { c: RAPIER.Collider; o: Car | null; rvx: number; rvz: number; key: number; y: number; low?: boolean }

export class Touches {
  private ctx: Ctx;
  private rng: () => number;
  private leaves: (o: Car) => boolean;
  private nudge: (o: Car, vx: number, vz: number) => void;
  private car: Car | null = null;
  private hull!: RAPIER.Collider;
  private low: LowSlip;
  private other!: RAPIER.Collider;
  private found: Touch[] = [];
  private n = 0;
  private reach = 0.05;
  private pre = { x: 0, y: 0, z: 0, w: 0 };
  private theirs = { x: 0, z: 0 };
  private clock = 0; private felt = -9;
  private yaw = 0;
  private guide: Brush | null = null; private guided = 9; private against = { x: 0, z: 0 };
  private from = { x: 0, y: 0, z: 0 }; private toward = { x: 0, y: 0, z: 0 };
  brushed = false;
  private cockedBy: number | null = null; private owed = 0; private holdFor = 0; private pace = 0; private line: Brush | null = null;

  constructor(ctx: Ctx, leaves: (o: Car) => boolean, nudge: (o: Car, vx: number, vz: number) => void) {
    this.ctx = ctx; this.low = new LowSlip(ctx.physics); this.rng = ctx.rng('vehicle-touch'); this.leaves = leaves; this.nudge = nudge;
  }

  private drop(v: Car) { this.car = v; this.cockedBy = this.line = this.guide = null; this.guided = 9; this.owed = this.holdFor = this.pace = 0; this.brushed = false; this.low.forget(); }
  forget(v: Car) { if (v === this.car) this.drop(v); }

  before(v: Car, dt: number) {
    if (v !== this.car) this.drop(v);
    this.brushed = false; this.n = 0;
    const c = v.chassis!, b = v.body!, P = this.pre, G = this.guide;
    if (G && this.guided < GUIDE && c.grounded >= 2) {
      const k = Math.min(1, (GUIDE - this.guided) * 5), l = c.preVel, inward = -((l.x - this.against.x) * G.nx + (l.z - this.against.z) * G.nz);
      if (inward > 0) { l.x += G.nx * inward * k; l.z += G.nz * inward * k; b.setLinvel(l, false); }
      if (this.clearing && this.holdFor > 0.25) {
        const more = this.pace - (l.x * G.tx + l.z * G.tz);
        if (more > 0) { l.x += G.tx * more; l.z += G.tz * more; b.setLinvel(l, false); }
        if (G.corner === 'wall' && this.owed <= 0 && this.guided > 0.05 && c.touch) { c.touch.adopt(G.nx, G.nz); this.guide = this.line = this.cockedBy = null; this.guided = GUIDE; }
        else if (this.guided > 0 && !G.corner) this.shift(v, G);
      }
      if (this.guide) this.settle(v, G, k, dt);
    }
    this.was.copy(v.cur); this.lay.copy(v.curQ);
    P.x = c.preVel.x; P.y = c.preVel.y; P.z = c.preVel.z; P.w = c.touch?.preSpin.y ?? 0;
  }

  sense(v: Car, dt: number) {
    const c = v.chassis, b = v.body;
    if (v !== this.car || !c || !b || isLight(v.spec)) return;
    this.clock += dt; this.guided += dt; this.holdFor -= dt;
    const P = this.pre, sp = Math.hypot(P.x, P.z);
    this.n = 0;
    const deep = this.clearing && toll(this.line!) > 0;
    if ((sp < 5 && !deep) || c.grounded < 2 || c.state.drift > 0.3 || (this.ctx.time - v.lastCrash < 0.6 && !deep) || b.isSleeping()) return;
    const q = v.curQ;
    if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.85) return;
    this.reach = 0.04 + Math.min(0.3, sp * dt * 0.5);
    this.hull = b.collider(0);
    this.ctx.physics.world.contactPairsWith(this.hull, this.pair);
    this.low.gather(v, this.reach, this.seen, this.addLow);
    if (!this.n) return;
    const a = slabOf(v);
    let G: Brush | null = null, T: Touch | null = null;
    for (let i = 0; i < this.n; i++) {
      const t = this.found[i], rel = Math.hypot(t.rvx, t.rvz);
      let g: Brush | null;
      if (t.o && !isLight(t.o.spec) && !t.o.trailer && rival(this.ctx, t.o)) g = this.rubbed(a, t);
      else {
        if (rel < (deep && t.key === this.cockedBy ? 0.5 : 4) || (t.o && (isLight(t.o.spec) || t.o.trailer || this.leaves(t.o)))) return;
        g = t.low ? this.lowEdge(v, a, t, rel) : t.o ? this.judge(a, t, rel) : slimOf(t.c) ? this.post(v, a, t, rel) : this.edge(v, a, t, rel) ?? (this.low.chamfered(v, t.c, t.y, t.rvx, t.rvz, rel) ? this.lowEdge(v, a, t, rel) : null);
      }
      if (!g) return;
      if (!G || g.gap > G.gap) { G = g; T = t; }
    }
    if (!G || !T) return;
    const first = this.guided > 0.4;
    if (this.guided >= GUIDE) { this.yaw = P.w; this.cockedBy = null; }
    if (G.corner) {
      if (this.line !== G) { this.cockedBy = T.key; this.owed = G.gap + 0.06; this.line = G; this.holdFor = 0.5; }
      if (c.touch) c.touch.scrape = Math.max(c.touch.scrape, clamp(sp / 30, 0.25, 0.8));
    } else if (this.cockedBy !== T.key) {
      const slip = Math.abs(a.fx * P.z - a.fz * P.x) / sp, own = Math.min(G.cocked, a.hl * slip);
      this.cockedBy = slip > 0.08 && own > 0.2 ? T.key : null; this.owed = Math.min(0.6, own); this.line = G; this.holdFor = 0.5;
    }
    this.yaw = clamp(this.yaw, -1.5, 1.5);
    this.guide = G; this.guided = 0; this.brushed = true;
    motion(T.o, this.against);
    if (T.o && G.shared) {
      this.share(v, T.o, G, first);
      if (first && this.clock - this.felt > 1) this.feel(v, G);
      return;
    }
    const base = this.against.x * G.tx + this.against.z * G.tz, run = P.x * G.tx + P.z * G.tz;
    if (first && hurts(G, run)) this.brushed = false;
    const keep = Math.max(0, run - (first ? run * (0.03 + 0.12 * G.bite + toll(G) + clipToll(G, T.o)) : 0) - 3 * dt), along = Math.max(keep, Math.min(run, base));
    const was = (P.x - this.against.x) * G.nx + (P.z - this.against.z) * G.nz, clear = Math.min(2, 0.4 + G.gap * 4), away = this.clearing ? clear : Math.max(was, clear);
    if (this.clearing) { if (G.corner) this.slip(v, G, along, dt); else this.shift(v, G); this.pace = along; }
    const side = this.against.x * G.nx + this.against.z * G.nz + away;
    vel.x = G.tx * along + G.nx * side; vel.y = Math.min(b.linvel().y, P.y + 0.2); vel.z = G.tz * along + G.nz * side;
    b.setLinvel(vel, false);
    const w = b.angvel();
    spin.x = w.x * 0.5; spin.y = this.yaw; spin.z = w.z * 0.5;
    b.setAngvel(spin, false);
    if (first && T.o) {
      const k = (0.4 + G.bite) * clamp(v.spec.mass / T.o.spec.mass, 0.3, 1.5);
      const endOn = G.gap > 0.15 && Math.abs(T.rvx * G.nx + T.rvz * G.nz) < sp * 0.1;
      const on = endOn ? Math.abs(T.rvx * G.tx + T.rvz * G.tz) * 0.11 * G.bite * clamp(v.spec.mass / T.o.spec.mass, 0.3, 1.2) : 0;
      if (T.o.chassis || on > 0.6) this.nudge(T.o, G.tx * on - G.nx * k, G.tz * on - G.nz * k);
      if (endOn && T.o.chassis) scuff(this.ctx, v, T.o, a, slabOf(T.o), G, sp);
    }
    if (first && (!G.corner || (slimOf(T.c) && !toll(G))) && this.clock - this.felt > 0.5) this.feel(v, G);
  }

  get slipping() { return this.clearing; }
  private get clearing() { return this.cockedBy !== null && this.holdFor > 0 && this.guided < GUIDE; }

  private shift(v: Car, G: Brush) {
    if (this.owed <= 0) return;
    const b = v.body!, by = Math.min(this.owed, 0.09), p = b.translation(), o = this.from, d = this.toward;
    o.x = p.x; o.y = p.y + 0.6; o.z = p.z; d.x = G.nx; d.z = G.nz;
    if (this.ctx.physics.raycast(o, d, v.spec.w / 2 + 0.6, SOLID)) { this.owed = 0; return; }
    this.owed -= by;
    vel.x = p.x + G.nx * by; vel.y = p.y; vel.z = p.z + G.nz * by;
    b.setTranslation(vel, false);
  }

  private rubbed(a: Slab, t: Touch) {
    const m = motion(t.o, this.theirs), rel = Math.hypot(t.rvx, t.rvz);
    if (m.x * a.fx + m.z * a.fz < 4) return rel < 4 ? null : this.judge(a, t, rel);
    return rub(a, slabOf(t.o!), t.rvx, t.rvz);
  }

  private share(v: Car, o: Car, G: Brush, first: boolean) {
    const P = this.pre, b = v.body!, c = o.chassis, free = !!c && c.grounded >= 2;
    const share = free ? clamp(o.spec.mass / (o.spec.mass + v.spec.mass), 0.35, 0.65) : 1;
    const r = part(G, P.x, P.z, this.against.x, this.against.z, share, first);
    vel.x = r.ax; vel.y = Math.min(b.linvel().y, P.y + 0.2); vel.z = r.az;
    b.setLinvel(vel, false);
    let w = b.angvel();
    spin.x = w.x * 0.5; spin.y = this.yaw; spin.z = w.z * 0.5;
    b.setAngvel(spin, false);
    if (!free) return;
    const ob = o.body!, l = ob.linvel();
    vel.x = r.bx; vel.y = Math.min(l.y, c.preVel.y + 0.2); vel.z = r.bz;
    ob.setLinvel(vel, false);
    w = ob.angvel();
    spin.x = w.x * 0.5; spin.y = c.touch?.preSpin.y ?? w.y; spin.z = w.z * 0.5;
    ob.setAngvel(spin, false);
    this.against.x = r.bx; this.against.z = r.bz;
  }

  private level = 0;
  private was = new Vector3(); private lay = new Quaternion(); private lie = new Quaternion(); private axis = new Vector3(0, 1, 0);
  private probe: Probe = (x, z, dx, dz, far) => {
    const o = this.from, d = this.toward;
    o.x = x; o.y = this.level; o.z = z; d.x = dx; d.z = dz;
    return this.ctx.physics.raycast(o, d, far, SOLID, this.car!.body!);
  };

  private edge(v: Car, a: Slab, t: Touch, rel: number) {
    if (this.line?.corner && this.cockedBy === t.key && this.clearing) {
      const G = this.line;
      return this.probe(a.x, a.z, G.tx, G.tz, a.hl + 0.6) ? null : G;
    }
    const T = v.chassis!.touch;
    if ((T && T.since < 0.4) || v.trailer || t.c.parent()?.isDynamic() || stuffOf(this.ctx.physics.tagOf(t.c)?.kind) === 'hedge') return null;
    const l = v.body!.linvel();
    if (!snags(rel - (l.x * t.rvx + l.z * t.rvz) / rel, rel)) return null;
    this.level = v.cur.y + clamp(t.y, 0.45, 1.6);
    return deepCorner(a, t.rvx / rel, t.rvz / rel, this.probe);
  }

  private slip(v: Car, G: Brush, pace: number, dt: number) {
    const b = v.body!, p = b.translation(), W = this.was;
    const by = Math.min(stride(G), Math.max(this.owed, 0.04)), on = Math.max((p.x - W.x) * G.tx + (p.z - W.z) * G.tz, pace * dt * (this.owed > 0.1 ? creep(G) : 1));
    const out = Math.max(0, (p.x - W.x) * G.nx + (p.z - W.z) * G.nz) + by;
    this.owed = Math.max(0, this.owed - by);
    vel.x = W.x + G.tx * on + G.nx * out; vel.y = p.y; vel.z = W.z + G.tz * on + G.nz * out;
    b.setTranslation(vel, false);
    if (v.chassis!.touch) v.chassis!.touch.pass = true;
    b.setRotation(this.lie.setFromAxisAngle(this.axis, this.yaw * dt).multiply(this.lay), false);
  }

  private post(v: Car, a: Slab, t: Touch, rel: number) {
    const G = this.judge(a, t, rel);
    return G && G === this.line ? G : roundPost(v, t.c, a, t.rvx / rel, t.rvz / rel, t.y, G, rel, this.probe, (y) => { this.level = y; });
  }

  private judge(a: Slab, t: Touch, rel: number) {
    if (this.line && this.cockedBy === t.key && this.clearing) return this.line;
    const ux = t.rvx / rel, uz = t.rvz / rel;
    if (t.o) return brush(a, slabOf(t.o), ux, uz);
    const p = t.c.translation();
    if (t.c.shapeType() === RAPIER.ShapeType.Cuboid) {
      const h = t.c.halfExtents()!;
      fwd.set(0, 0, -1).applyQuaternion(rot.copy(t.c.rotation()));
      const l = Math.hypot(fwd.x, fwd.z) || 1;
      return brush(a, { x: p.x, z: p.z, fx: fwd.x / l, fz: fwd.z / l, hw: h.x, hl: h.z }, ux, uz);
    }
    const r = t.c.radius();
    return brush(a, { x: p.x, z: p.z, fx: 0, fz: -1, hw: r, hl: r }, ux, uz, r);
  }

  private settle(v: Car, G: Brush, k: number, dt: number) {
    const b = v.body!, l = v.chassis!.preVel;
    fwd.set(0, 0, -1).applyQuaternion(v.curQ);
    const s = fwd.x * l.x + fwd.z * l.z < 0 ? -1 : 1, hx = fwd.x * s, hz = fwd.z * s, w = b.angvel();
    const turnedIn = hx * G.nx + hz * G.nz < 0.03;
    const brisk = this.clearing && !G.corner, most = brisk ? 2.2 : 1.1, ease = (brisk ? 30 : 8) * dt;
    const along = clamp(Math.atan2(hz * G.tx - hx * G.tz, hx * G.tx + hz * G.tz) * (brisk ? 10 : 5), -most, most);
    const want = turnedIn ? w.y + (along - w.y) * k : w.y;
    spin.x = w.x; spin.y = this.yaw + clamp(want - this.yaw, -ease, ease); spin.z = w.z;
    this.yaw = spin.y;
    b.setAngvel(spin, false);
  }

  private pair = (o: RAPIER.Collider) => {
    if (!((o.collisionGroups() >>> 16) & SOLID)) return;
    this.other = o;
    this.ctx.physics.world.contactPair(this.hull, o, this.take);
  };

  private lowEdge(v: Car, a: Slab, t: Touch, rel: number) { return this.low.edge(v, a, t.c, t.rvx, t.rvz, rel, this.cockedBy === t.key && this.clearing ? this.line : null); }
  private seen = (c: RAPIER.Collider) => { for (let i = 0; i < this.n; i++) if (this.found[i].key === c.handle) return true; return false; };
  private addLow = (c: RAPIER.Collider) => {
    const t = this.found[this.n++] ?? (this.found[this.n - 1] = {} as Touch);
    t.c = c; t.o = null; t.rvx = this.pre.x; t.rvz = this.pre.z; t.key = c.handle; t.y = 0; t.low = true;
  };

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const count = m.numContacts();
    if (!count || Math.abs(m.normal(nrm).y) > 0.6) return;
    let i = 0;
    while (i < count && m.contactDist(i) > this.reach) i++;
    if (i === count) return;
    const c = this.other, tag = this.ctx.physics.tagOf(c), car = tag?.kind === 'vehicle' ? (tag.ref as Car) : null;
    motion(car, this.theirs);
    const t = this.found[this.n++] ?? (this.found[this.n - 1] = {} as Touch);
    t.c = c; t.o = car; t.rvx = this.pre.x - this.theirs.x; t.rvz = this.pre.z - this.theirs.z; t.key = c.handle; t.low = false;
    t.y = car ? 0 : (flipped ? m.localContactPoint2(i, spot) : m.localContactPoint1(i, spot))?.y ?? 0.7;
  };

  private feel(v: Car, G: Brush) {
    this.felt = this.clock;
    const k = 0.25 + 0.4 * G.bite, cs = Math.cos(v.yaw), sn = Math.sin(v.yaw), S = this.ctx.services;
    v.rollV += (G.nx * cs - G.nz * sn) * k * 0.35; v.pitchV -= (G.nx * sn + G.nz * cs) * k * 0.25;
    S.player.shake(0.05 + 0.1 * k);
    S.audio?.play('hit_sideswipe', { volume: 0.25 * (0.5 + k), pitch: (v.spec.mass > 4000 ? 0.8 : 1) + 0.15 * this.rng() });
  }
}
