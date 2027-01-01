import { GROUP, RAPIER, type Physics } from '../../../../core/physics.ts';
import { giveOf } from '../../durable/rules.ts';
import { stuffOf } from '../../impact/glance.ts';
import type { Car } from '../../vehicle.ts';
import { isHeavy } from '../kinds.ts';
import { clamp, rgb12, STUFF, type Stuff } from './code.ts';

const HARD = GROUP.static | GROUP.prop | GROUP.vehicle;
export const RUB_FROM = 8, RUB_FULL = 24;
export const RUB_START = 1.2, RUB_DEEP = 9;
const NEAR = 35, OTHERS = 3, LINGER = 0.3;

export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);

export const rubDepth = (speed: number, run: number) => (run < RUB_START ? 0 : ramp(RUB_FROM, RUB_FULL, speed) * (0.35 + 0.65 * ramp(RUB_START, RUB_DEEP, run)));

export function stuffLeft(kind: string | undefined, slim = false, loose = false): Stuff | -1 {
  const give = giveOf(kind, slim, loose), s = stuffOf(kind, slim);
  if (give === 'ground' || give === 'flimsy' || s === 'hedge') return -1;
  if (s === 'tree' || s === 'wood' || give === 'light') return STUFF.soft;
  if (s === 'pole' || s === 'fence' || s === 'hollow') return STUFF.metal;
  return STUFF.concrete;
}

const skin = (v: Car) => Math.sqrt(clamp(v.spec.tough ?? 1, 0.4, 1.2));
const takes = (v: Car) => (isHeavy(v) ? Math.max(skin(v), 0.9) : skin(v));

export const colourOf = (v: Car | undefined) => (v?.color ? rgb12(v.color.r, v.color.g, v.color.b) : 0);

export function stuffOfCollider(ph: Physics, c: RAPIER.Collider): Stuff | -1 {
  const kind = ph.tagOf(c)?.kind, body = c.parent(), T = RAPIER.ShapeType, t = c.shapeType();
  const box = t === T.Cuboid || t === T.RoundCuboid ? c.halfExtents() : null;
  const thin = t === T.Cylinder || t === T.Capsule ? c.radius() < 0.5 : !!box && Math.max(box.x, box.z) < 0.4;
  return stuffLeft(kind, thin && kind !== 'signal', !!body?.isDynamic() && body.mass() < 500);
}

const vel = { x: 0, z: 0 };
function motionOf(v: Car | null | undefined, out = vel) {
  if (!v) out.x = out.z = 0;
  else if (v.chassis?.preVel) { out.x = v.chassis.preVel.x; out.z = v.chassis.preVel.z; }
  else { const s = v.speed || 0; out.x = -Math.sin(v.yaw) * s; out.z = -Math.cos(v.yaw) * s; }
  return out;
}

export type Lay = (v: Car, side: number, z0: number, z1: number, way: number, strength: number, stuff: number, colour: number, by?: Car | null) => void;

interface Episode {
  car: Car | null; other: Car | null; key: number;
  side: number; stuff: number; colour: number;
  nx: number; nz: number;
  from: number; to: number; way: number;
  side2: number; from2: number; to2: number; way2: number; colour2: number;
  run: number; speed: number; idle: number; live: boolean;
}
const episode = (): Episode => ({ car: null, other: null, key: -1, side: 0, stuff: 0, colour: 0, nx: 0, nz: 0, from: 0, to: 0, way: 1, side2: 0, from2: 0, to2: 0, way2: 1, colour2: 0, run: 0, speed: 0, idle: 0, live: false });

export function alongside(v: Car, o: Car, out: { side: number; from: number; to: number }) {
  const a = v.chassis && v.cur ? v.cur : v.position, b = o.chassis && o.cur ? o.cur : o.position;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = b.x - a.x, dz = b.z - a.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const t = o.yaw - v.yaw, ct = Math.abs(Math.cos(t)), st = Math.abs(Math.sin(t));
  const ow = o.spec.w / 2, ol = o.spec.l / 2, hl = v.spec.l / 2;
  const long = ol * ct + ow * st, wide = ow * ct + ol * st;
  out.side = x < 0 ? -1 : 1;
  out.from = clamp(z - long, -hl, hl); out.to = clamp(z + long, -hl, hl);
  return Math.abs(x) - wide - v.spec.w / 2;
}

const span = { side: 0, from: 0, to: 0 };
const nrm = { x: 0, y: 0, z: 0 }, pt = { x: 0, y: 0, z: 0 }, va = { x: 0, z: 0 }, vb = { x: 0, z: 0 };
const ro = { x: 0, y: 0, z: 0 }, rd = { x: 0, y: 0, z: 0 };

export class Scrapes {
  private ph: Physics;
  private lay: Lay;
  private eps: Episode[] = Array.from({ length: OTHERS + 2 }, episode);
  private hull!: RAPIER.Collider;
  private other!: RAPIER.Collider;
  private reach = 0;
  private found = false;
  private hit: RAPIER.Collider | null = null;
  private nx = 0; private nz = 0; private lo = 0; private hi = 0; private best = 0;
  private cs = 1; private sn = 0; private ox = 0; private oz = 0;
  looks = 0;

  constructor(ph: Physics, lay: Lay) { this.ph = ph; this.lay = lay; }

  forget(v: Car) { for (const e of this.eps) if (e.car === v || e.other === v) this.end(e); }
  private end(e: Episode) { e.car = e.other = null; e.live = false; }

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const n = m.numContacts();
    if (!n) return;
    m.normal(nrm);
    const l = Math.hypot(nrm.x, nrm.z);
    if (Math.abs(nrm.y) > 0.6 || l < 0.5) return;
    const k = (flipped ? 1 : -1) / l, nx = nrm.x * k, nz = nrm.z * k;
    const across = Math.abs(nx * this.cs - nz * this.sn);
    if (across < 0.6 || across <= this.best) return;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      if (m.contactDist(i) > this.reach) continue;
      const p = flipped ? m.localContactPoint2(i, pt) : m.localContactPoint1(i, pt);
      if (!p) continue;
      const z = p.z;
      if (z < lo) lo = z; if (z > hi) hi = z;
    }
    if (lo > hi) return;
    this.best = across; this.found = true; this.hit = this.other; this.nx = nx; this.nz = nz; this.lo = lo; this.hi = hi;
  };
  private pair = (o: RAPIER.Collider) => {
    if (!o || !((o.collisionGroups() >>> 16) & HARD)) return;
    this.other = o;
    this.ph.world.contactPair(this.hull, o, this.take);
  };

  frame(dt: number, cars: readonly Car[], mine: Car | null, eye: { x: number; z: number }) {
    if (dt <= 0) return;
    for (const e of this.eps) e.live = false;
    if (mine?.chassis && mine.body) this.look(mine, dt, true);
    let n = 0;
    for (let i = 0; i < cars.length && n < OTHERS; i++) {
      const v = cars[i];
      if (!v.chassis || v === mine || !v.body || v.spec.two || v.trailer) continue;
      if (Math.abs(v.speed) < RUB_FROM) continue;
      const dx = v.position.x - eye.x, dz = v.position.z - eye.z;
      if (dx * dx + dz * dz > NEAR * NEAR) continue;
      n++;
      this.look(v, dt, false);
    }
    for (const e of this.eps) if (e.car && !e.live) this.end(e);
  }

  private of(v: Car) {
    for (const e of this.eps) if (e.car === v) return e;
    return null;
  }

  private look(v: Car, dt: number, mine: boolean) {
    if (v.spec.two || v.trailer) return;
    const c = v.chassis!, b = v.body!;
    let e = this.of(v);
    motionOf(v, va);
    const pace = Math.hypot(va.x, va.z);
    if (!e && pace < RUB_FROM) return;
    if (c.grounded < 2 || !b.numColliders()) return;
    for (const o of this.eps) if (o.car && o.other === v && o.live) return;
    this.looks++;
    const T = c.touch, gliding = !!T && T.since < 0.25;
    this.hull = b.collider(0); this.found = false; this.best = 0; this.hit = null;
    this.reach = gliding ? 0.5 : e ? 0.3 : 0.08 + Math.min(0.25, pace * 0.012);
    this.cs = Math.cos(v.yaw); this.sn = Math.sin(v.yaw);
    this.ph.world.contactPairsWith(this.hull, this.pair);
    const hl = v.spec.l / 2;

    if (this.found) {
      const col = this.hit as unknown as RAPIER.Collider, tag = this.ph.tagOf(col);
      const o = tag?.kind === 'vehicle' ? (tag.ref as Car) : null;
      const side = this.nx * this.cs - this.nz * this.sn > 0 ? -1 : 1;
      if (!e || e.side !== side || e.other !== o || (!o && e.key !== col.handle)) {
        let stuff: Stuff | -1;
        if (o) stuff = !o.spec || o.spec.two || o.spec.mass < 400 ? -1 : STUFF.paint;
        else stuff = stuffOfCollider(this.ph, col);
        if (stuff < 0) { if (e) this.end(e); return; }
        if (e && !o && !e.other && e.side === side && e.stuff === stuff) e.key = col.handle;
        else {
          if (!e) { for (const f of this.eps) if (!f.car) { e = f; break; } }
          if (!e) return;
          this.begin(e, v, o, col.handle, side, stuff);
        }
      }
      e.nx = this.nx; e.nz = this.nz; e.idle = 0;
    } else if (e) {
      e.idle += dt;
      if (e.other) {
        if (e.other.alive === false || alongside(v, e.other, span) > 0.45 || span.to - span.from < 0.1 || e.idle > 0.6) { this.end(e); return; }
      } else if (e.idle > (gliding ? 0.6 : LINGER) || !this.beside(v, e)) { this.end(e); return; }
    } else return;

    motionOf(e.other, vb);
    const rx = vb.x - va.x, rz = vb.z - va.z;
    const slide = rx * this.sn + rz * this.cs, speed = Math.abs(slide);
    if (speed < RUB_FROM * 0.6) { e.idle += dt; if (e.idle > LINGER) { this.end(e); return; } e.live = true; return; }
    const way = slide > 0 ? 1 : -1;
    if (e.run === 0) e.way = way;
    e.run += speed * dt; e.speed = Math.max(e.speed, speed); e.live = true;

    if (e.other) {
      const o = e.other;
      alongside(v, o, span);
      this.grow(e, span.from, span.to);
      alongside(o, v, span);
      const s2 = -(rx * Math.sin(o.yaw) + rz * Math.cos(o.yaw));
      if (e.from2 > e.to2) e.way2 = s2 > 0 ? 1 : -1;
      e.side2 = span.side; e.from2 = Math.min(e.from2, span.from); e.to2 = Math.max(e.to2, span.to);
    } else {
      const lead = this.found ? (way > 0 ? this.lo : this.hi) : (way > 0 ? e.from : e.to);
      const reachOn = Math.min(hl * 2, 0.5 + e.run);
      if (e.stuff === STUFF.concrete && this.found && this.hi - this.lo > 1) this.grow(e, this.lo - 0.3, this.hi + 0.3);
      this.grow(e, lead - way * 0.3, lead + way * reachOn);
    }
    const k = rubDepth(e.speed, e.run) * (mine || e.other ? 1 : 0.8);
    if (k <= 0) return;
    this.lay(v, e.side, e.from, e.to, e.way, k * takes(v), e.stuff, e.colour, e.other);
    if (e.other) this.lay(e.other, e.side2, e.from2, e.to2, e.way2, k * takes(e.other), STUFF.paint, e.colour2, v);
  }

  private begin(e: Episode, v: Car, o: Car | null, key: number, side: number, stuff: number) {
    e.car = v; e.other = o; e.key = key; e.side = side; e.stuff = stuff; e.colour = o ? colourOf(o) : 0; e.colour2 = o ? colourOf(v) : 0;
    e.from = e.from2 = Infinity; e.to = e.to2 = -Infinity; e.run = e.speed = e.idle = 0;
  }
  private grow(e: Episode, a: number, b: number) { e.from = Math.min(e.from, a, b); e.to = Math.max(e.to, a, b); }

  private beside(v: Car, e: Episode) {
    ro.x = v.cur.x; ro.y = v.cur.y + 0.7; ro.z = v.cur.z; rd.x = -e.nx; rd.z = -e.nz;
    const h = this.ph.raycast(ro, rd, v.spec.w / 2 + 0.7, GROUP.static | GROUP.prop);
    return !!h && h.normal.x * e.nx + h.normal.z * e.nz > 0.7;
  }
}
