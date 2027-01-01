import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Chassis, Controls } from '../chassis.ts';
import { give, isLight } from '../impact/anchor.ts';
import { clamp, type Slab } from '../impact/boxes.ts';
import { toward } from '../impact/plow.ts';
import { slabOf } from '../impact/touch.ts';
import type { Car } from '../vehicle.ts';

const LEAN = 0.18;
const FIRM = 0.6;
const CREEP = 3;
const MOST = 3.2;
const DEPTH = 3;

type Release = (v: Vehicle, by: Vehicle) => boolean;
let release: Release = () => false;
const PATIENCE = 15;
const leaned = new WeakMap<Vehicle, { at: number; since: number }>();

export function onNudge(f: Release) { release = f; }
export function nudging(v: Vehicle, now: number) {
  const L = leaned.get(v);
  return !!L && now - L.at < 1.5 && now - L.since < PATIENCE;
}
export function holdNudged(held: Map<Vehicle, { v: Vehicle; since: number }>, now: number, life: { delay(v: Vehicle): number }) {
  for (const w of held.values()) if (nudging(w.v, now)) w.since = Math.max(w.since, now - life.delay(w.v) + 0.5);
}

export function pushOf(load: number, across: number, back: boolean) {
  const k = clamp(1 / Math.max(0.2, load), 0.4, 2.2) ** 0.7 * (1 - 0.4 * across) * (back ? 0.7 : 1);
  return { pace: clamp(3.6 * k, 1.8, 7), pull: clamp(4.5 * k, 3.2, 7) };
}

interface Pushed { v: Car; c: Chassis; by: Car; grace: number; free: number }

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fx * az - s.fz * ax);

const nrm = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 };
const upright = (q: { x: number; z: number }) => 1 - 2 * (q.x * q.x + q.z * q.z) > 0.8;

export class Nudges {
  private ctx: Ctx;
  private p: Physics;
  private list: Pushed[] = [];
  private me: Car | null = null;
  private held = 0;
  private go = 0;
  private on = false;
  private last: Car[] = [];
  private dx = 0; private dz = 0;
  private hull!: RAPIER.Collider;
  private by: Car | null = null;
  private found: Car | null = null;
  private best = 0; private score = 0;
  private slack: Controls = { throttle: 0, steer: 0, brake: 0, handbrake: false, boost: false };

  constructor(ctx: Ctx) { this.ctx = ctx; this.p = ctx.physics; }

  sense(me: Car | null, dt: number) {
    if (me !== this.me) { this.list.length = this.last.length = 0; this.held = 0; this.me = me; }
    const was = this.on;
    this.on = false;
    if (!me) return;
    for (let i = this.last.length - 1; i >= 0; i--) {
      const o = this.last[i], L = leaned.get(o);
      if (!L || !o.alive || !o.chassis || !this.rests(me, o)) this.last.splice(i, 1);
      else L.at = this.ctx.time;
    }
    const c = me.chassis, k = me.ctl, gas = k?.throttle ?? 0, on = this.list.length > 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const P = this.list[i];
      P.grace -= dt;
      if (P.v.chassis !== P.c || !P.v.alive || P.v.driver !== 'ai' || (P.grace <= 0 && P.free <= 0)) this.list.splice(i, 1);
    }
    if (!c || !me.body || isLight(me.spec) || c.dead || k.handbrake || Math.abs(gas) < 0.3 || c.grounded < 2 || !upright(me.curQ)
      || Math.abs(c.speed) > (on ? 12 : CREEP)) { this.held = 0; return; }
    const a = slabOf(me), s = Math.sign(gas);
    if (was && a.fx * s * this.dx + a.fz * s * this.dz < 0) return;
    this.dx = a.fx * s; this.dz = a.fz * s;
    let by = me, load = 0, across = 0;
    for (let depth = 0; depth < DEPTH; depth++) {
      let P = this.list.find((q) => q.by === by && q.grace > 0 && this.touching(by, q.v));
      const o = P?.v ?? this.ahead(by);
      if (!o) break;
      P ??= this.list.find((q) => q.v === o);
      load += o.spec.mass / me.spec.mass;
      if (load > MOST) break;
      if (!P) {
        if (Math.abs(gas) < FIRM) break;
        if (depth === 0 && (this.held += dt) < LEAN) return;
        if ((o.kinematic && !release(o, me)) || !o.chassis) break;
        P = { v: o, c: o.chassis, by, grace: 0, free: 0 };
        this.list.push(P);
      }
      const b = slabOf(o);
      across = Math.max(across, clamp((0.9 - Math.abs(b.fx * this.dx + b.fz * this.dz)) / 0.6, 0, 1));
      P.by = by; P.grace = 0.2;
      const now = this.ctx.time, L = leaned.get(o);
      if (L) L.at = L.since = now; else leaned.set(o, { at: now, since: now });
      if (depth === 0 && !this.last.includes(o)) this.last.push(o);
      by = o;
    }
    if (by === me) { this.held = 0; return; }
    const { pace, pull } = pushOf(load, across, s < 0), l = me.body.linvel(), u = l.x * this.dx + l.z * this.dz;
    this.go = Math.min(toward(was ? this.go : Math.max(0.8, u), pace, (this.go > pace && was ? 6 : pull) * dt), Math.max(0, u) + 0.9);
    this.on = true;
  }

  private touching(by: Car, o: Car) {
    const a = slabOf(by), b = slabOf(o), x = b.x - a.x, z = b.z - a.z, ahead = x * this.dx + z * this.dz, off = Math.abs(z * this.dx - x * this.dz);
    return ahead > 0 && ahead < reach(a, this.dx, this.dz) + reach(b, this.dx, this.dz) + 0.25 && off < reach(a, -this.dz, this.dx) + reach(b, -this.dz, this.dx) - 0.4;
  }

  private rests(me: Car, o: Car) {
    const a = slabOf(me), b = slabOf(o), x = b.x - a.x, z = b.z - a.z;
    const clear = (ax: number, az: number) => Math.abs(x * ax + z * az) > reach(a, ax, az) + reach(b, ax, az) + 0.6;
    return !clear(a.fx, a.fz) && !clear(-a.fz, a.fx) && !clear(b.fx, b.fz) && !clear(-b.fz, b.fx);
  }

  forget(v: Car) {
    if (!this.list.length) return;
    this.list = v === this.me ? [] : this.list.filter((P) => P.v !== v);
  }

  step(v: Car, c: Chassis, dt: number, k: Controls, grip: number, health: number) {
    if (!this.list.length) return false;
    const me = this.me;
    if (!me?.chassis) return false;
    let P: Pushed | undefined;
    for (const q of this.list) if (q.c === c) P = q;
    if (!P) return false;
    const push = this.on && P.grace > 0 && upright(v.curQ);
    P.free = toward(P.free, push ? 1 : 0, dt * (push ? 10 : 4));
    if (P.free <= 0) return false;
    const b = c.body, l = b.linvel(), px = l.x, pz = l.z, w0 = b.angvel().y;
    c.step(dt, push ? this.slack : k, grip, health, false);
    if (c.grounded < 2) return true;
    const dx = this.dx, dz = this.dz;
    let u = px * dx + pz * dz, side = -px * dz + pz * dx;
    u = push ? toward(u, this.go, 12 * dt) : toward(u, 0, 5 * dt);
    side = toward(side, 0, 4 * dt);
    const post = c.preVel, x = dx * u - dz * side, z = dz * u + dx * side;
    post.x += (x - post.x) * P.free; post.z += (z - post.z) * P.free;
    const o = slabOf(v);
    c.slip += (Math.abs(-post.x * o.fz + post.z * o.fx) - c.slip) * P.free;
    const w = b.angvel();
    spin.x = w.x; spin.y = w.y + (toward(w0, 0, 2 * dt) - w.y) * P.free; spin.z = w.z;
    b.setLinvel(post, true); b.setAngvel(spin, false);
    return true;
  }

  rein(me: Car, dt: number) {
    if (!this.on || me !== this.me || !me.chassis) return;
    const m = me.chassis.preVel, u = m.x * this.dx + m.z * this.dz, cut = u - toward(u, this.go, (u > this.go ? 10 : 8) * dt);
    m.x -= this.dx * cut; m.z -= this.dz * cut;
    me.chassis.body.setLinvel(m, false);
  }

  private ahead(by: Car): Car | null {
    const body = by.body;
    if (!body) return null;
    this.by = by; this.found = null; this.best = 0.5;
    for (let i = 0; i < body.numColliders(); i++) this.p.world.contactPairsWith((this.hull = body.collider(i)), this.pair);
    const o = this.found as Car | null;
    this.by = this.found = null;
    return o;
  }

  private pair = (col: RAPIER.Collider) => {
    if (!((col.collisionGroups() >>> 16) & GROUP.vehicle)) return;
    const tag = this.p.tagOf(col), o = tag?.kind === 'vehicle' ? (tag.ref as Car | undefined) : undefined, me = this.me!;
    if (!o || o === me || o === this.by || !o.alive || o.driver !== 'ai' || o.owner !== 'traffic') return;
    if (!this.list.some((P) => P.v === o) && (Math.abs(o.speed) > 1.5 || (!o.kinematic && (!o.chassis || Math.abs(o.ctl.throttle) > 0.05 || this.ctx.services.traffic?.driver?.(o))) || isLight(o.spec) || o.trailer || (o as Vehicle).giveWay || give(me.spec.mass, o.spec.mass) < 1)) return;
    this.score = this.best;
    this.p.world.contactPair(this.hull, col, this.take);
    if (this.score > this.best) { this.best = this.score; this.found = o; }
  };

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const n = m.normal(nrm), l = Math.hypot(n.x, n.z);
    if (Math.abs(n.y) > 0.6 || l < 0.5) return;
    const into = ((n.x * this.dx + n.z * this.dz) * (flipped ? -1 : 1)) / l;
    if (into <= this.score) return;
    for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.08) { this.score = into; return; }
  };
}
