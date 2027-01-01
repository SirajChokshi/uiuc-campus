import { shieldsContact } from '../peaceful-riders/rules.ts';
import { Vector3 } from 'three';
import { refuseRide, sparedRide } from '../peaceful-impact/block.ts';
import { GROUP, STEP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { engineHealth } from '../bugdrive/engine.ts';
import type { Vehicle } from '../api.ts';
import { ridden, riderBlow } from '../bugdrive/cyclist.ts';
import type { Chassis, Controls } from '../chassis.ts';
import { Lurches } from '../bugdrive/lurch.ts';
import { Pivot } from '../bugdrive/pivot.ts';
import { shearOf, Shearing, type Shear } from '../bugdrive/shear.ts';
import { Chains } from '../drive-lights/chain.ts';
import { setFeel } from '../durable/feel.ts';
import type { Car } from '../vehicle.ts';
import { Anchor, isLight, share } from './anchor.ts';
import { clamp, exchange, meet, swing, type Exchange, type Meeting, type Moving } from './boxes.ts';
import { Nudges } from '../drive-lights/nudge.ts';
import { knockFrame, SCRAPE, shakeFor } from './heft.ts';
import { Heaves } from './heave.ts';
import { Leaning } from './lean.ts';
import { clearance, toward } from './plow.ts';
import { passOn, pilesUp } from '../bugdrive/pileup.ts';
import { Rails } from './rails.ts';
import { slabOf, Touches } from './touch.ts';
import { limping } from '../wreck/limp/hook.ts';

const f = new Vector3(), out = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 };

function movingOf(v: Car): Moving {
  const m = slabOf(v) as Moving, c = v.chassis;
  m.mass = v.spec.mass;
  if (c) { m.vx = c.preVel.x; m.vz = c.preVel.z; m.spin = clamp(v.yawRate, -3, 3) * (v.body!.isSleeping() ? 0 : 1); }
  else { m.vx = m.fx * v.speed; m.vz = m.fz * v.speed; m.spin = v.kinematic ? clamp(v.yawRate, -2, 2) : 0; }
  return m;
}

export interface Blow {
  v: Car; o: Car; a: Moving; b: Moving; at: Meeting; e: Exchange;
  dva: number; dvb: number;
  held: boolean;
  late: boolean;
  shared?: boolean;
  frame?: boolean;
  shear?: Shear;
}

interface Skid { left: number; span: number }
interface Strewn { v: Car; c: Chassis; by: Car; t: number; groups: number }
interface Shoved { v: Car; c: Chassis; left: number; give: number; side: number; spent: number }

export class Impacts {
  private ctx: Ctx;
  private wake: (v: Car) => void;
  private skids = new Map<Chassis, Skid>();
  private strewn = new Map<Chassis, Strewn>();
  private anchor: Anchor;
  private leaning: Leaning;
  private nudges?: Nudges;
  readonly rails = new Rails();
  readonly heaves: Heaves;
  private touch: Touches;
  private chains?: Chains;
  private shoved: Shoved | null = null;
  private mine: Car | null = null;
  private pusher: Car | null = null;
  private shearing: Shearing;
  private pivot: Pivot;
  private lurches: Lurches;

  constructor(ctx: Ctx, wake: (v: Car) => void) {
    this.ctx = ctx; this.wake = wake; this.anchor = new Anchor(ctx.physics); this.heaves = new Heaves(ctx); this.leaning = new Leaning(ctx.physics); this.shearing = new Shearing(ctx.physics); this.pivot = new Pivot(ctx.physics); this.lurches = new Lurches(ctx);
    this.touch = new Touches(ctx, (o) => o.owner === 'activities' || !!ctx.services.traffic?.driver?.(o), (o, vx, vz) => {
      if (sparedRide(o)) return;
      if (!o.chassis) {
        if (o.kinematic || o.driver !== 'none' || o.spec.mass > 4000 || (o as Vehicle).giveWay) return;
        this.wake(o);
        if (!o.chassis || !o.body) return;
        const me = this.mine?.cur, p = o.cur, arm = me ? (me.z - p.z) * vx - (me.x - p.x) * vz : 0;
        spin.x = spin.z = 0; spin.y = clamp(arm * 0.4, -0.8, 0.8);
        o.body.setAngvel(spin, true);
      }
      const b = o.body!, l = b.linvel();
      out.x = l.x + vx; out.y = l.y; out.z = l.z + vz;
      b.setLinvel(out, true);
      if (o.chassis && !this.skids.has(o.chassis)) this.skids.set(o.chassis, { left: 0.4, span: 0.4 });
    });
  }

  frame(dt: number) {
    this.rails.frame(dt, this.ctx.physics.alpha, STEP);
    limping.now?.bare();
    if (this.lurches.any) this.lurches.bare();
    if (this.heaves.any) this.heaves.bare();
  }

  pose() { if (this.heaves.any) this.heaves.pose(); if (this.lurches.any) this.lurches.pose(); limping.now?.pose(); }

  sense(v: Car | null, dt: number) {
    this.mine = v;
    (this.nudges ??= new Nudges(this.ctx)).sense(v, dt);
    if (!v?.chassis || !v.body) { this.leaning.sense(null, dt); return; }
    v.body.translation(v.cur); v.body.rotation(v.curQ);
    this.touch.sense(v, dt);
    const leaned = this.leaning.sense(v, dt);
    if (leaned) this.lean(leaned);
  }
  placed(v: Car) {
    this.touch.forget(v); this.shearing.drop(v); this.pivot.drop(v); this.lurches.drop(v);
    if (this.heaves.any) this.heaves.drop(v);
    if (this.shoved && (this.shoved.v === v || this.pusher === v)) this.shoved = null;
    const c = v.chassis;
    if (!c) return;
    this.skids.delete(c);
    this.nudges?.forget(v);
    const S = this.strewn.get(c);
    if (S) { c.body.collider(0).setSolverGroups(S.groups); this.strewn.delete(c); }
  }
  spared(v: Car, o: Car | undefined) { return this.touch.brushed && (v === this.mine || o === this.mine); }

  private lean(o: Car) {
    if (sparedRide(o)) return;
    if (!o.chassis) this.wake(o);
    const c = o.chassis;
    if (!c) return;
    o.idle = 0;
    if (this.shoved?.c === c) this.shoved.left = Math.max(this.shoved.left, 1);
    else if (!this.shoved || this.shoved.give <= 0) this.shoved = { v: o, c, left: 1, give: 0, side: 0, spent: 0 };
  }

  shields(v: Car, o: Car) {
    const T = o.kinematic && !o.chassis && isLight(v.spec) ? this.ctx.services.traffic : undefined;
    return this.anchor.shields(v, o, !!T?.info?.(o) && !T.driver?.(o));
  }

  meet(v: Car, o: Car, pvx: number, pvz: number, dv: number, soon: boolean): Blow | null {
    if (shieldsContact(v, o)) return null;
    if (refuseRide(v, o, 'impact')) return null;
    if (o.alive && o.kinematic && ridden(this.ctx, v, o, dv, soon)) return riderBlow(v, o, movingOf(v), movingOf(o), pvx, pvz, dv);
    if (o.alive && (v.spec.two || o.spec.two)) return v.spec.two ? this.knock(o, v, pvx, pvz, dv, soon, true) : this.knock(v, o, pvx, pvz, dv, soon, false);
    if ((isLight(v.spec) && this.shields(v, o)) || !o.alive) return null;
    const parked = !o.chassis && !o.kinematic, fresh = dv >= 2.5 && (!soon || (!o.chassis && o.kinematic));
    if (!(fresh || (parked && dv > 1.2))) return null;
    const traffic = this.ctx.services.traffic;
    if (traffic?.driver?.(o) || traffic?.driver?.(v)) return null;
    if (o.chassis) {
      const them = v.driver === 'player' ? o : o.driver === 'player' ? v : null;
      if (!them || them.owner === 'activities') return null;
    }
    const a = movingOf(v), b = movingOf(o), driven = !o.chassis && o.kinematic;
    let at = meet(a, b, pvx, pvz), e = exchange(a, b, at);
    if (driven && dv > 5 && e.closing < dv * 0.5 && (pvx * at.nx + pvz * at.nz) < dv * 0.7) {
      const other = meet(a, b, pvx, pvz, 4), alt = exchange(a, b, other);
      if (alt.closing > e.closing) { at = other; e = alt; }
    }
    if (e.closing < 1) return null;
    const cut = soon ? null : shearOf(v, o, a, b, e);
    if (cut) e = cut.e;
    const B: Blow = { v, o, a, b, at, e, dva: Math.hypot(e.ax, e.az), dvb: Math.hypot(e.bx, e.bz), held: false, late: soon && driven, shear: cut?.S };
    if (parked) this.wake(o);
    else if (!o.chassis) {
      if (this.yields(B)) o.setKinematic(false);
      else if (traffic?.info?.(o) && (v.driver === 'player' || pilesUp(B, this.ctx.time))) B.held = true;
      else return null;
    }
    if (!B.held) this.apply(B);
    return B;
  }

  private knock(v: Car, o: Car, pvx: number, pvz: number, dv: number, soon: boolean, flipped: boolean): Blow | null {
    if (refuseRide(v, o, 'knock')) return null;
    if (isLight(v.spec) || v.driver !== 'player' || !v.chassis || o.driver !== 'none' || o.kinematic || o.owner === 'activities' || (o as Vehicle).giveWay) return null;
    if (dv < (o.chassis ? 2.5 : 1.2) || soon || (o.chassis && this.strewn.has(o.chassis))) return null;
    const a = movingOf(v), b = movingOf(o), e = knockFrame(a, b, o.id % 2 ? 1 : -1);
    if (e.closing < 2) return null;
    const s = flipped ? -1 : 1, at = meet(a, b, pvx * s, pvz * s);
    if (!o.chassis) this.wake(o);
    if (!this.throwFrame(v, o, a, b, e)) return null;
    const dva = Math.min(dv, (e.closing * o.spec.mass) / (o.spec.mass + v.spec.mass));
    if (!flipped) return { v, o, a, b, at, e, dva, dvb: dv, held: false, late: false, frame: true };
    return { v: o, o: v, a: b, b: a, at: { x: at.x, z: at.z, nx: -at.nx, nz: -at.nz }, e: { closing: e.closing, ax: e.bx, az: e.bz, aspin: e.bspin, bx: e.ax, bz: e.az, bspin: 0 }, dva: dv, dvb: dva, held: false, late: false, frame: true };
  }

  private throwFrame(v: Car, o: Car, a: Moving, b: Moving, e: Exchange) {
    const c = o.chassis, body = o.body;
    if (!c || !body?.isValid() || !v.chassis || !v.body) return false;
    const now = v.body!.linvel(), pre = v.chassis.preVel;
    out.x = a.vx + e.ax; out.y = clamp(now.y, pre.y - 1, pre.y + 0.3); out.z = a.vz + e.az;
    v.body!.setLinvel(out, true);
    const w = v.chassis.touch?.preSpin;
    if (w) v.body!.setAngvel(w, true);
    out.x = b.vx + e.bx; out.y = 0.5; out.z = b.vz + e.bz;
    body.setLinvel(out, true);
    spin.x = spin.z = 0; spin.y = e.bspin;
    body.setAngvel(spin, true);
    c.crashed();
    for (const [k, q] of this.strewn) if (!k.body.isValid() || q.v.chassis !== k) this.strewn.delete(k);
    const hull = body.collider(0), groups = hull.solverGroups();
    hull.setSolverGroups((groups & ~GROUP.vehicle) >>> 0);
    this.strewn.set(c, { v: o, c, by: v, t: 0, groups });
    return true;
  }

  shake(B: Blow, me: Car, dv: number) {
    const first = B.v === me, them = first ? B.o : B.v, felt = B.frame ? (first ? Math.hypot(B.e.ax, B.e.az) : Math.hypot(B.e.bx, B.e.bz)) : first ? B.dva : B.dvb;
    return shakeFor(felt, B.frame ? 0 : dv, them.spec.mass / (them.spec.mass + me.spec.mass));
  }

  private strew(S: Strewn, dt: number, k: Controls, grip: number, health: number) {
    const { v, c, by } = S, b = c.body;
    S.t += dt;
    const far = !by.alive || Math.hypot(by.cur.x - v.cur.x, by.cur.z - v.cur.z) > by.spec.l / 2 + 1.5;
    if (v.driver !== 'none' || (S.t > 1.6 && far) || S.t > 6) { b.collider(0).setSolverGroups(S.groups); this.strewn.delete(c); return false; }
    const l = b.linvel(), px = l.x, pz = l.z, w0 = b.angvel().y;
    c.step(dt, k, grip, health, false);
    const sp = Math.hypot(px, pz), keep = sp > 0 ? Math.max(0, sp - SCRAPE * grip * dt) / sp : 0, post = c.preVel;
    post.x = px * keep; post.z = pz * keep; post.y = Math.min(post.y, 1);
    const w = b.angvel();
    spin.x = w.x; spin.y = toward(w0, 0, 5 * dt); spin.z = w.z;
    b.setLinvel(post, false); b.setAngvel(spin, false);
    return true;
  }

  private yields(B: Blow) {
    const { a, b, at } = B;
    return !!(B.o as Vehicle).giveWay?.({ by: B.v, closing: B.e.closing, jolt: B.dvb, struck: Math.max(0, -(a.vx * at.nx + a.vz * at.nz)), striking: Math.max(0, b.vx * at.nx + b.vz * at.nz) });
  }

  done(B: Blow | null, v: Car, o: Car | undefined, other: RAPIER.Collider, pvx: number, pvz: number) {
    if (B?.held && B.o.chassis) { if (B.frame) this.throwFrame(B.v, B.o, B.a, B.b, B.e); else this.apply(B); }
    if (B) { if (B.shared) this.heaves.pair(B); }
    else if (!o) {
      this.heaves.wall(v, other, Math.hypot(pvx, pvz), pvx, pvz);
      if (!this.ctx.services.activities?.active && !this.touch.slipping && this.pivot.start(v, other, Math.hypot(pvx, pvz))) this.heaves.plant(v);
    }
    this.lurches.meet(B, v, o, other, pvx, pvz);
    setFeel(null);
  }

  private apply(B: Blow) {
    const hit = B.v.driver === 'player' ? B.o : B.o.driver === 'player' ? B.v : null, e = share(B.a, B.b, B.at, B.e);
    if (hit?.chassis && e === B.e) {
      const same = this.shoved?.c === hit.chassis ? this.shoved : null;
      this.shoved = { v: hit, c: hit.chassis, left: 2.5, give: same?.give ?? 0, side: same?.side ?? 0, spent: same?.spent ?? 0 };
      B.shared = true;
      passOn(hit, this.ctx.time);
    } else if (B.held) passOn(B.o, this.ctx.time);
    this.carry(B, B.v, B.a, e.ax, e.az, e.aspin);
    this.carry(B, B.o, B.b, e.bx, e.bz, e.bspin);
    if (!hit && e === B.e) (this.chains ??= new Chains(this.ctx)).settle(B);
    if (B.shear && hit?.chassis) this.shearing.start(B.shear, hit === B.o ? B.v : B.o, hit);
    if (e !== B.e) { this.skids.delete(B.v.chassis!); this.skids.delete(B.o.chassis!); }
  }

  private carry(B: Blow, v: Car, m: Moving, dx: number, dz: number, twist: number) {
    const c = v.chassis, body = v.body;
    if (!c || !body?.isValid()) return;
    const driven = v.driver === 'player', turn = swing(m, twist, B.at.nx, B.at.nz, driven);
    const now = body.linvel(), w = body.angvel();
    out.x = m.vx + dx; out.y = clamp(now.y, c.preVel.y - 2, c.preVel.y + 0.5); out.z = m.vz + dz;
    body.setLinvel(out, true);
    spin.x = w.x * 0.5; spin.y = m.spin + turn; spin.z = w.z * 0.5;
    body.setAngvel(spin, true);
    c.crashed();
    if (driven) return;
    if (this.skids.size > 24) for (const k of this.skids.keys()) if (!k.body.isValid()) this.skids.delete(k);
    const span = clamp(0.4 + Math.hypot(dx, dz) * 0.06 + Math.abs(turn) * 0.3, 0.5, 1.8);
    this.skids.set(c, { left: span, span });
  }

  step(v: Car, c: Chassis, dt: number, k: Controls, grip: number, health: number) {
    const L = limping.now;
    if (health < 1 && v.driver === 'player') health = L?.owns(v) ? 1 : Math.min(1, (engineHealth(this.ctx, v) / 100) * 2.5);
    if (L) { k = L.before(v, c, dt, k, grip, health); grip = L.grip; health = L.health; }
    const s = this.skids.size ? this.skids.get(c) : undefined;
    this.anchor.watch(v, !!s);
    this.shearing.step(v, dt);
    k = this.leaning.ease(v, k);
    if (!this.heaves.any) { this.run(v, c, s, dt, k, grip, health); if (this.pivot.any) this.pivot.step(v, c, dt); L?.after(v, c, dt); return; }
    const l = c.body.linvel(), x = l.x, z = l.z;
    this.run(v, c, s, dt, k, grip, health);
    this.heaves.step(v, c, x, z, dt);
    if (this.pivot.any) this.pivot.step(v, c, dt);
    L?.after(v, c, dt);
  }

  private run(v: Car, c: Chassis, s: Skid | undefined, dt: number, k: Controls, grip: number, health: number) {
    const S = this.strewn.size ? this.strewn.get(c) : undefined;
    if (S && this.strew(S, dt, k, grip, health)) return;
    if (v.driver === 'player') {
      this.pusher = v;
      if (s) this.skids.delete(c);
      c.step(dt, k, grip, health, true);
      if (!v.spec.two) this.touch.before(v, dt);
      this.nudges?.rein(v, dt);
      return;
    }
    if (this.nudges?.step(v, c, dt, k, grip, health)) return;
    if (this.shoved?.c === c && this.shove(this.shoved, s, dt, k, grip, health)) return;
    if (!s) { c.step(dt, k, grip, health, false); return; }
    const b = c.body;
    if ((s.left -= dt) <= 0 || b.isSleeping()) { this.skids.delete(c); c.step(dt, k, grip, health, false); return; }
    const l = b.linvel(), px = l.x, pz = l.z, w0 = b.angvel().y;
    f.set(0, 1, 0).applyQuaternion(v.curQ);
    const upright = f.y > 0.8;
    c.step(dt, k, grip, health, false);
    if (!upright || c.grounded < 2) return;
    const free = clamp((s.left / s.span) * 1.5, 0, 1);
    f.set(0, 0, -1).applyQuaternion(v.curQ);
    const n = Math.hypot(f.x, f.z) || 1, fx = f.x / n, fz = f.z / n, rx = -fz, rz = fx;
    let along = px * fx + pz * fz, side = px * rx + pz * rz;
    along -= clamp(along, -4.2 * grip * dt, 4.2 * grip * dt);
    side -= clamp(side, -5.5 * grip * dt, 5.5 * grip * dt);
    const post = c.preVel;
    post.x += (fx * along + rx * side - post.x) * free; post.z += (fz * along + rz * side - post.z) * free;
    const w = b.angvel(), keep = w0 - clamp(w0, -(2.2 + 0.8 * Math.abs(w0)) * dt, (2.2 + 0.8 * Math.abs(w0)) * dt);
    spin.x = w.x; spin.y = w.y + (keep - w.y) * free; spin.z = w.z;
    b.setLinvel(post, false); b.setAngvel(spin, false);
  }

  private shove(S: Shoved, s: Skid | undefined, dt: number, k: Controls, grip: number, health: number) {
    const { v, c } = S, me = this.pusher, b = c.body;
    S.left -= dt;
    if (me !== this.ctx.services.vehicles?.current || !me?.chassis || S.left <= 0) { this.shoved = null; return false; }
    const a = slabOf(me), o = slabOf(v), m = me.chassis.preVel, pace = m.x * a.fx + m.z * a.fz;
    f.set(0, 1, 0).applyQuaternion(v.curQ);
    const C = me.ctl.throttle > 0.2 && pace > -0.5 && f.y > 0.8 && Math.abs(v.cur.y - me.cur.y) < 1.5 ? clearance(a, o, pace, S.side) : null;
    const heft = clamp(1.6 - (0.6 * v.spec.mass) / me.spec.mass, 0, 1.1) * (v.spec.mass > 4000 ? 0 : 1);
    const push = !!C && C.across > 0 && heft > 0 && (S.spent += dt) < 4;
    S.give = toward(S.give, push ? Math.min(1, heft) : 0, dt * (push ? 8 : 2.5));
    if (C) S.side = C.side;
    if (push) S.left = Math.max(S.left, 0.6);
    if (push && this.heaves.any) { this.heaves.release(v); this.heaves.release(me); }
    if (S.give <= 0) return false;
    const l = b.linvel(), px = l.x, pz = l.z, w0 = b.angvel().y;
    c.step(dt, k, grip, health, false);
    if (s && (s.left -= dt) <= 0) this.skids.delete(c);
    if (c.grounded < 2) return true;
    const free = Math.max(S.give, s ? clamp((s.left / s.span) * 1.5, 0, 1) : 0);
    const fx = o.fx, fz = o.fz, rx = -fz, rz = fx;
    let along = px * fx + pz * fz, side = px * rx + pz * rz;
    const drag = (4.2 - 0.7 * S.give) * grip * dt, scrub = (5.5 - 1.5 * S.give) * grip * dt;
    along = toward(along, 0, drag); side = toward(side, 0, scrub);
    let x = fx * along + rx * side, z = fz * along + rz * side;
    const rub = (1.6 + 1.0 * Math.abs(w0)) * dt;
    let w = toward(w0, 0, rub);
    if (C && push) {
      const ax = -a.fz * C.side, az = a.fx * C.side, going = (x - m.x) * ax + (z - m.z) * az, more = clamp(C.away - going, 0, 7 * dt) * Math.min(1, heft);
      x += ax * more; z += az * more;
      if (C.turn && w * Math.sign(C.turn) < Math.abs(C.turn)) w = toward(w, C.turn, 5 * dt * C.across);
    }
    const post = c.preVel, now = b.angvel();
    post.x += (x - post.x) * free; post.z += (z - post.z) * free;
    c.slip += (Math.abs(post.x * rx + post.z * rz) - c.slip) * free;
    spin.x = now.x; spin.y = now.y + (w - now.y) * free; spin.z = now.z;
    b.setLinvel(post, false); b.setAngvel(spin, false);
    return true;
  }
}
