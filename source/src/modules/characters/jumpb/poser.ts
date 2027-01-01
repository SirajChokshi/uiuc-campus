import { Quaternion, Vector3 } from 'three/webgpu';
import { GiveWay } from '../animplayer/giveway.ts';
import type { Baked } from '../anims.ts';
import type { Animator } from '../motion.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, foot, fore, shin, sx, thigh, toe, upper } from '../rig.ts';
import type { Jumper, JumpPhase, JumpState, Stride } from './api.ts';
import { Follow, clamp, damp, ease, frac, gather, mix, squash } from './curves.ts';
import { bendMore, flat, fromBall, pitched, soften, solveLeg, swingTo, turnMore } from './limbs.ts';
import { coil, drop, hop, leap, mixInto, shape, type ArmKey } from './shapes.ts';
import { TAKES, type Take, fetchTakes } from './takes.ts';

const SIDES = [0, 1];
const UPPER = thigh(0);
const EARLY = 0.014;
const vec = () => new Vector3(), quat = () => new Quaternion();
const v1 = vec(), v2 = vec(), v3 = vec(), pole = vec(), qa = quat();

const lows = new WeakMap<object, number>();
function lowest(r: Rig, data: Float32Array, c: Baked) {
  let got = lows.get(c);
  if (got === undefined) {
    got = 9;
    for (let f = 0; f <= c.frames; f++) { const o = (c.start + f) * NB * 8; got = Math.min(got, v1.copy(r.rest[HIPS]).applyQuaternion(qa.fromArray(data, o)).y + data[o + 5] - r.rest[HIPS].y); }
    lows.set(c, got);
  }
  return got;
}
interface Stand { start: number[]; off: number[] }
const stands = new WeakMap<object, Stand>();
function standOf(joints: ArrayLike<number>, data: Float32Array, c: Baked): Stand {
  let got = stands.get(c);
  if (got) return got;
  const r = new Rig(joints), n = c.frames;
  got = { start: [0, 0.5], off: [0.35, 0.85] };
  for (const s of SIDES) {
    const h: number[] = [];
    for (let f = 0; f < n; f++) { r.read(data, c.start + f); h.push(Math.min(r.at[toe(s)].y - r.rest[toe(s)].y, r.at[foot(s)].y - r.rest[foot(s)].y)); }
    const lo = Math.min(...h), on = (f: number) => h[(f + n) % n] < lo + 0.025;
    let best = 0;
    for (let f = 0; f < n; f++) {
      if (!on(f) || on(f - 1)) continue;
      let k = 0; while (k < n && on(f + k)) k++;
      if (k > best) { best = k; got.start[s] = f / n; got.off[s] = (f + k - 0.5) / n; }
    }
  }
  stands.set(c, got);
  return got;
}

const touchAt = (c: Stand, i: number) => c.start[i] + (c.off[i] - c.start[i]) * 0.12;
function strideTo(c: Stand, i: number, phase: number, natural: number) {
  const d = Math.max(0.02, frac(touchAt(c, i) - phase));
  return d + Math.max(0, Math.round(natural - d));
}

export function landing(h: number, moving: number) {
  const still = 0.05 + 0.11 * ease(0.05, 0.55, h) + 0.08 * ease(0.6, 2.2, h) + 0.13 * ease(2.2, 3.7, h) + 0.05 * ease(3.7, 7, h);
  const run = 0.04 + 0.08 * ease(0.15, 0.7, h) + 0.015 * ease(0.7, 1.2, h) + 0.06 * ease(1.2, 2.3, h) + 0.13 * ease(2.3, 3.6, h) + 0.04 * ease(3.6, 6, h);
  const heavy = ease(1.2, 3.6, h);
  return { depth: mix(still, run, moving), down: mix(0.13, 0.17, heavy) - 0.015 * moving, end: mix(mix(0.52, 0.42, moving), mix(0.95, 0.72, moving), heavy), heavy };
}

interface Hold { on: boolean; used: boolean; kept: boolean; at: Vector3; now: Quaternion; w: Vector3; q: Quaternion; k: number; yaw: number }

export const KEEP = 0, LOOSE = 1, PLANT = 2;

export class JumpPoser implements Jumper {
  showing = '';
  private s: JumpState | null = null;
  private owner: () => Animator;
  private rigs: { C: Rig; T: Rig; K: Rig; X: Rig } | null = null;
  private id = -1;
  private phase: JumpPhase = 'none';
  private t = 0;
  private age = 0;
  private wind = 0;
  private A = shape(); private B = shape();
  private push = -1; private lead = 1; private size = 0; private ahead = 0; private high = 0; private flip = 0;
  private fell = false;
  private take: Take | undefined;
  private u = 0; private long = 0; private halt = 0;
  private refY = 0; private lowY = 0;
  private w = 0; private wl = [0, 0]; private gate = 0; private w0 = 0; private wl0 = [0, 0];
  private holds: Hold[] = SIDES.map(() => ({ on: false, used: false, kept: false, at: vec(), now: quat(), w: vec(), q: quat(), k: 0, yaw: 0 }));
  private hurry = 1;
  private span = -1;
  private land = landing(0.5, 0); private move = 0; private landTake: Take | undefined;
  private steer = new Follow();
  private low = 0;
  private dq = Array.from({ length: NB }, quat); private dr = vec(); private fade = 0; private fadeLen = 0.2; private mend = 0; private drawn = false;
  private at = [vec(), vec()]; private sole = [quat(), quat()]; private goal = [vec(), vec()]; private aim = [quat(), quat()];
  private giveWay = new GiveWay();
  private px = 0; private py = 0; private pz = 0; private cs = 1; private sn = 0; private S = 1; private yaw = 0;

  constructor(owner: () => Animator) { this.owner = owner; fetchTakes(); }

  get aloft() { return this.phase === 'air' || this.phase === 'windup'; }
  get airborne() { return this.phase === 'air'; }
  get landed() { return this.phase === 'land' ? this.t : -1; }

  show(s: JumpState) {
    if (s.cut) { this.s = null; this.phase = 'none'; this.fade = this.mend = 0; this.giveWay.clear(); this.showing = ''; this.drawn = false; return; }
    this.s = s;
  }

  under(anim: string) { return this.s?.phase === 'air' && this.s.under && (anim === 'jump' || anim === 'fall') ? this.s : null; }

  choose(speed: number): Stride | null {
    const a = this.owner();
    this.hurry = 1;
    if (!a.moving || !a.gaits) return speed > 1.2 ? { push: this.low, windup: 0.1 } : null;
    if (!this.table) return { push: this.low, windup: 0.1 };
    const c = standOf(this.joints, this.table, a.cur), cyc = (a.gaits.stride * a.scale) / Math.max(speed, 0.8);
    const fast = ease(1.6, 7, speed), runs = speed > 2.3, least = runs ? mix(0.09, 0.065, ease(3, 7, speed)) : 0.1;
    let push = -1, rest = 0;
    for (const s of SIDES) {
      const len = c.off[s] - c.start[s], into = frac(a.phase - c.start[s] + 0.04) - 0.04;
      const left = (len * (runs ? 0.92 : 0.85) - into) * cyc;
      if (into < len && (runs ? left > 0.045 || into < len * 0.55 : left > 0.06) && left > 0.02 && left > rest) { push = s; rest = left; }
    }
    if (push >= 0) return { push, windup: clamp(rest, least, runs ? 0.13 : 0.14) };
    push = frac(c.start[0] - a.phase) < frac(c.start[1] - a.phase) ? 0 : 1;
    const soon = frac(c.start[push] - a.phase) * cyc, plant = Math.min(mix(0.1, 0.065, fast), (c.off[push] - c.start[push]) * cyc * 0.7);
    const windup = clamp(soon + plant, least, 0.2);
    this.hurry = clamp((soon + plant) / windup, 1, 1.2);
    return { push, windup };
  }
  private table: Float32Array | null = null;
  private joints: number[] = [];

  private quit() {
    if (this.drawn && this.phase !== 'none') this.mend = this.phase === 'air' ? 0.14 : 0.2;
    this.phase = 'none'; this.showing = '';
  }

  before(a: Animator, data: Float32Array, R: Rig, dt: number, reset: boolean): number {
    if (this.table !== data) { this.table = data; this.joints = R.rest.flatMap((q) => q.toArray()); for (const c of a.moving ? [a.cur] : []) standOf(this.joints, data, c); }
    if (reset) { this.aloof = this.kept = false; this.giveWay.clear(); }
    if (reset) { this.drawn = false; this.fade = this.mend = 0; this.phase = 'none'; this.id = -1; this.showing = ''; }
    const s = this.s;
    if (!s) return KEEP;
    const ours = s.phase !== 'none' && (a.moving || (a.shown === 'idle' && a.anim === 'idle'));
    if (!ours) {
      this.quit();
      if (this.mend && this.giveWay.begin(a, this.rigs!.X)) this.mend = this.fade = 0;
      if (this.aloof) { this.aloof = false; if (s.id !== this.id) this.id = s.id; return PLANT; }
      if (s.phase !== 'none') this.id = s.id;
      if (!this.mend && this.fade <= 0 && (s.phase === 'none' || s.phase === 'land')) this.s = null;
      return KEEP;
    }
    if (s.id !== this.id) {
      if (s.phase === 'land') { this.quit(); return KEEP; }
      if ((this.phase !== 'none' || this.giveWay.busy) && this.drawn) this.mend = 0.1;
      this.giveWay.clear();
      this.begin(a, s);
      this.tau = this.phase === 'windup' ? s.t - this.wind : Math.max(0, s.t);
      if (this.phase === 'air') this.t = this.tau;
    } else if (this.phase === 'none') return KEEP;
    else if (dt > 0) {
      this.t += dt; this.tau += dt; this.age += dt;
      if (s.phase === 'air' && this.phase === 'windup') { this.phase = 'air'; this.t = this.tau; }
      if (s.phase === 'land' && this.phase !== 'land') this.touch(a, s);
      else if (s.phase !== 'land') {
        const err = (s.phase === 'windup' ? s.t - this.wind : s.t) - this.tau;
        const fix = Math.abs(err) > 0.03 || s.phase === 'windup' ? err : err * 0.3;
        this.tau += fix; if (this.phase === 'air') this.t = this.tau;
      }
    } else if (s.phase === 'land' && this.phase !== 'land') this.touch(a, s);
    this.pace(a, s, dt);
    if (this.phase === 'land') {
      if (!this.aloof) return KEEP;
      this.aloof = false; return PLANT;
    }
    if (this.phase === 'windup' && this.push >= 0 && a.moving) return KEEP;
    this.aloof = true;
    return LOOSE;
  }
  private tau = 0; private aloof = false;

  private begin(a: Animator, s: JumpState) {
    this.id = s.id; this.phase = s.phase; this.t = s.t; this.age = 0;
    this.fell = s.fell; this.push = s.fell ? -1 : s.push;
    this.wind = s.phase === 'windup' ? s.windup : 0;
    this.u = this.w = this.w0 = this.long = this.gate = this.roll = this.roll0 = this.wEnd = this.rEnd = 0; this.wl0[0] = this.wl0[1] = this.lEnd[0] = this.lEnd[1] = 0; this.wl[0] = this.wl[1] = 0; this.span = -1; this.steer.set(0);
    for (const h of this.holds) { h.on = h.used = h.kept = false; h.k = 0; }
    const pace = s.v0, c = this.standFor(a);
    this.size = ease(1.2, 4.4, pace) * 0.75 + ease(4.4, 7.5, pace) * 0.25;
    this.high = ease(0.72, 1.2, s.apex);
    this.ahead = this.push < 0 && !s.fell ? clamp(s.carry / 3) : 0;
    this.halt = s.carry > 0 ? 0 : 1;
    if (s.fell) {
      this.lead = 1;
      if (a.moving && a.gaits) {
        const natural = (a.speed / a.scale / a.gaits.stride) * Math.max(0.15, s.left);
        const miss = (i: number) => { const d = strideTo(c, i, a.phase, natural); return Math.abs(Math.log(d / natural)); };
        this.lead = miss(0) < miss(1) ? 0 : 1;
      }
    }
    else this.lead = this.push >= 0 ? 1 - this.push : (this.flip ^= 1);
    this.take = s.fell ? undefined : this.push >= 0 ? TAKES.leap[this.lead] : TAKES.hop;
    this.measure = true; this.launched = false; this.give = 0; this.peel = s.push >= 0 ? s.v0 * 0.5 : s.carry > 0 ? 0.8 : 0;
    this.showing = s.fell ? 'drop' : this.push >= 0 ? `leap_${this.lead ? 'right' : 'left'}` : this.ahead > 0 ? 'hop_ahead' : 'hop_up';
  }
  private measure = true;

  private standFor(a: Animator): Stand { return a.moving && this.table ? standOf(this.joints, this.table, a.cur) : { start: [0, 0.5], off: [0.35, 0.85] }; }

  private pace(a: Animator, s: JumpState, dt: number) {
    const g = a.gaits;
    if (!g || !a.moving || a.reverse) { this.span = -1; return; }
    const rate = a.speed / a.scale / g.stride;
    if (this.phase === 'windup') { if (this.push >= 0) a.phase = frac(a.phase + rate * dt * (this.hurry - 1)); return; }
    if (this.phase !== 'air' || (dt <= 0 && this.span >= 0)) return;
    const c = this.standFor(a), goal = touchAt(c, this.lead), left = Math.max(0, s.left);
    if (this.span < 0) {
      const from = a.phase - rate * dt, d = frac(goal - from);
      this.span = this.fell ? strideTo(c, this.lead, from, Math.max(0.15, rate * (left + dt))) : d > 0.7 || (d < 0.1 && this.push < 0) ? 0.3 : Math.max(d, 0.02);
      this.cad = clamp((rate * (left + dt)) / this.span, 1, 2.6);
    }
    const total = Math.max(1e-3, this.t + left);
    if (left < 1e-3) this.span = 0;
    else {
      const rem = (q: number) => q + (this.cad - 1) * q * (1 - q) * (1 - 2 * q);
      const x = clamp(left / total);
      const now = rem(clamp((left + dt) / total)), then = rem(x);
      this.span = now > 1e-4 ? this.span * (then / now) : 0;
    }
    a.phase = frac(goal - this.span);
  }
  private cad = 1;

  private touch(a: Animator, s: JumpState) {
    this.w0 = this.wEnd; this.r0 = this.rEnd; this.l0[0] = this.lEnd[0]; this.l0[1] = this.lEnd[1];
    this.phase = 'land'; this.t = clamp(s.t, 0, 0.03);
    this.move = !a.moving ? 0 : s.carry > 0 ? 0.6 + 0.4 * ease(1.2, 3, s.speed) : 0.35;
    this.land = landing(s.drop, this.move);
    this.landTake = this.move > 0.8 ? TAKES.land[this.lead] : this.move === 0 ? TAKES.settle : undefined;
    for (const h of this.holds) { h.on = false; h.k = 0; }
    this.strode = a.moving; this.fresh = true;
    for (const i of SIDES) this.soak[i].set(0, 0, 0);
    this.showing = this.land.heavy > 0.6 ? 'land_heavy' : this.move > 0.5 ? 'land_stride' : 'land_stand';
  }

  private strode = false; private fresh = true; private soak = [vec(), vec()]; private prevAt = [vec(), vec()];
  private carryFeet(a: Animator, C: Rig, dt: number) {
    const cut = !this.fresh && a.moving !== this.strode;
    this.strode = a.moving; this.fresh = false;
    for (const i of SIDES) {
      const o = this.soak[i], f = C.at[foot(i)];
      o.multiplyScalar(Math.exp(-11 * dt) * (1 - ease(this.land.end - 0.2, this.land.end, this.t)));
      if (cut && !a.moving && this.prevAt[i].y > C.rest[foot(i)].y + 0.08) o.subVectors(this.prevAt[i], f);
      this.prevAt[i].addVectors(f, o);
    }
  }

  after(a: Animator, data: Float32Array, R: Rig, dt: number, x: number, y: number, z: number, yaw: number) {
    if (!this.s && this.fade <= 0 && !this.mend && !this.giveWay.busy) { this.low = R.at[foot(0)].y < R.at[foot(1)].y ? 0 : 1; this.keep(R, x, y, z, yaw, a.size); return; }
    if (!this.rigs) { const j = R.rest.flatMap((p) => p.toArray()); this.rigs = { C: new Rig(j), T: new Rig(j), K: new Rig(j), X: new Rig(j) }; Object.values(this.rigs).forEach((r) => r.fk()); }
    const { C, X } = this.rigs;
    this.px = x; this.py = y; this.pz = z; this.yaw = yaw; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); this.S = a.size;
    if (this.phase !== 'none' && this.s) {
      if (this.measure) {
        this.measure = false;
        this.lowY = a.gaits ? mix(lowest(C, data, a.gaits.a), lowest(C, data, a.gaits.b), a.gaits.k) : R.root.y;
        this.refY = Math.max(R.root.y, this.lowY);
      }
      C.copy(R).fk();
      this.compose(a, this.s, R, dt);
      if (this.phase === 'land' && this.t > this.land.end + 0.1) { this.phase = 'none'; this.showing = ''; }
    }
    if (this.mend) {
      for (let i = 0; i < NB; i++) this.dq[i].copy(R.local[i]).invert().premultiply(X.local[i]);
      this.dr.subVectors(X.root, R.root); this.fade = 1; this.fadeLen = this.mend; this.mend = 0;
    }
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt / this.fadeLen);
      const k = this.fade * this.fade * (3 - 2 * this.fade);
      for (let i = 0; i < NB; i++) R.local[i].premultiply(qa.identity().slerp(this.dq[i], k));
      R.root.addScaledVector(this.dr, k); R.fk();
    }
    this.giveWay.apply(R, dt);
    X.copy(R); this.drawn = true;
    this.keep(R, x, y, z, yaw, a.size);
  }
  private was = SIDES.map(() => ({ w: vec(), q: quat(), up: 0 })); private wasYaw = 0; private kept = false;
  private keep(R: Rig, x: number, y: number, z: number, yaw: number, S: number) {
    const c = Math.cos(yaw), n = Math.sin(yaw); this.wasYaw = yaw; this.kept = true;
    for (const i of SIDES) {
      const o = this.was[i], t = R.at[toe(i)];
      o.w.set(x + (t.x * c + t.z * n) * S, y + t.y * S, z + (t.z * c - t.x * n) * S); o.q.copy(R.world[foot(i)]);
      o.up = Math.min(R.at[foot(i)].y - R.rest[foot(i)].y, t.y - R.rest[toe(i)].y);
    }
  }

  private toWorld(p: Vector3, out: Vector3) { return out.set(this.px + (p.x * this.cs + p.z * this.sn) * this.S, this.py + p.y * this.S, this.pz + (p.z * this.cs - p.x * this.sn) * this.S); }
  private toModel(p: Vector3, out: Vector3) { const dx = p.x - this.px, dz = p.z - this.pz; return out.set((dx * this.cs - dz * this.sn) / this.S, (p.y - this.py) / this.S, (dx * this.sn + dz * this.cs) / this.S); }

  private plan(s: JumpState, dt: number) {
    const t = this.t, two = this.push < 0 && !this.fell;
    let crouch = 0;
    this.steer.to(s.phase === 'air' ? s.steer : 0, 10, dt);
    if (this.phase !== 'land') this.halt += ((s.carry > 0 ? 0 : 1) - this.halt) * damp(6, dt);

    const wind = Math.max(this.wind, 0.03) + EARLY, x = (this.tau + wind) / wind;
    if (this.phase !== 'land' && this.wind > 0) {

      const brief = clamp((wind + 0.03) / 0.17, 0.4, 1.05);
      crouch = brief * (two ? 0.15 * gather(x, 0.48, 1 + 0.03 / wind) : mix(0.09, 0.08, this.size) * gather(x, 0.45, 1 + Math.max(0.1 - wind * 0.55, 0.05) / wind));
    }
    if (this.phase === 'windup') { this.windPlan(clamp(x), two); return crouch; }

    if (this.phase === 'air') {
      const left = Math.max(0, s.left), tf = Math.max(0, this.t);
      if (this.wind > 0 && !this.launched) { this.windPlan(1, two); }
      this.launched = true;
      if (!this.fell) {
        const u = tf < s.rise ? 0.5 * (tf / s.rise) : 0.5 + 0.5 * ((tf - s.rise) / Math.max(0.08, tf - s.rise + left));
        this.u = Math.max(this.u, Math.min(1, u));
      }
      const sunk = s.drop - s.apex;
      const want = this.fell ? 1 : ease(0.45, 1.4, sunk) * ease(s.rise * 0.9, s.air + 0.05, tf);
      this.long = this.fell ? 1 : this.long + (want - this.long) * damp(9, dt);
      if (two) {
        hop(this.A, this.u, this.ahead, this.lead, this.high, this.wind > 0 ? Math.max(0, this.tau) : 1);
      } else if (!this.fell) leap(this.A, this.u, this.lead, this.size);
      if (this.push >= 0 && this.halt > 0.01) {
        const k = this.halt * 0.5 * ease(0.45, 0.95, this.u), l = this.A.legs[this.push];
        l.swing = mix(l.swing, -0.02, k); l.reach = mix(l.reach, 0.97, k); l.pitch = mix(l.pitch, -0.1, k);
      }
      if (this.long > 0.001) {
        drop(this.B, tf, this.lead, Math.max(this.size, 0.3), ease(0.8, 2.6, s.drop), 1 - ease(0.03, 0.3, left));
        mixInto(this.A, this.B, this.long);
      }
      this.A.tilt -= this.steer.x * 0.12; this.A.turn += this.steer.x * 0.25;

      const total = tf + left, into = this.fell ? clamp(total * 0.55, 0.18, 0.26) : two ? 0.16 : 0.22;
      this.w = mix(this.w0, 1, ease(0, this.fell ? into * 0.7 : into, tf));
      for (const i of SIDES) {
        const d = this.fell ? into : i === this.push ? 0.18 : two ? 0.22 : 0.2;
        this.wl[i] = mix(this.wl0[i], 1, ease(0, Math.min(d, Math.max(0.1, total * 0.7)), tf));
      }
      this.roll = this.roll0 * (1 - ease(0, 0.14, tf));
      const span = Math.min(0.26, Math.max(0.12, total * 0.5));
      this.gate = 1 - ease(0.01, span, left);
    } else {
      crouch = this.land.depth * squash(t, this.land.down, this.land.end, this.land.depth);
      this.gate = 1;
      this.roll = 0;
    }
    return crouch;
  }
  private peel = 0;
  private launched = false; private give = 0;
  private windPlan(x: number, two: boolean) {
    if (this.wind <= 0) return;
    if (two) {
      coil(this.A, x, this.ahead, Math.min(0, this.tau));
      this.w = ease(0, 0.7, x) * 0.8;
      this.roll = ease(0.5, 1, x);
    } else {
      leap(this.A, 0, this.lead, this.size);
      this.w = (0.2 + 0.1 * this.size) * ease(0.2, 1.2, x) / ease(0.2, 1.2, 1);
      this.wl[this.lead] = mix(0.5, 0.3, this.size) * ease(0.3, 1, x);
      this.wl[this.push] = 0;
      this.roll = ease(0.4, 1, x);
    }
    this.w0 = this.w; this.wl0[0] = this.wl[0]; this.wl0[1] = this.wl[1]; this.roll0 = this.roll;
  }

  private roll = 0; private roll0 = 0; private r0 = 0; private wEnd = 0; private rEnd = 0; private l0 = [0, 0]; private lEnd = [0, 0];

  private hold(C: Rig, dt: number) {
    for (const i of SIDES) {
      const h = this.holds[i];
      if (this.fell || (this.push >= 0 && this.push !== i)) continue;
      if (this.phase === 'windup' || (!h.on && !h.used && this.t < 0.02 && this.wind > 0)) {
        const prev = this.kept && this.age < 1e-4 && this.was[i].up < 0.04 && Math.hypot(this.was[i].w.x - this.px, this.was[i].w.z - this.pz) < 0.8;
        const up = Math.min(C.at[foot(i)].y - C.rest[foot(i)].y, C.at[toe(i)].y - C.rest[toe(i)].y);
        const x = 1 + this.tau / (Math.max(this.wind, 0.03) + EARLY);
        if (!h.on && prev) {
          h.on = h.used = true; h.w.copy(this.was[i].w); h.q.copy(this.was[i].q); h.yaw = this.wasYaw; h.k = 1;
        } else if (!h.on && (this.push < 0 || up < 0.02 || x > 0.75)) {
          h.on = h.used = true; this.toWorld(C.at[toe(i)], h.w);
          const floor = this.py + (C.rest[toe(i)].y + 0.005) * this.S, gap = this.push < 0 ? 0 : Math.max(0, h.w.y - floor - 0.004);
          h.w.y -= Math.min(gap, 0.08);
          h.q.copy(C.world[foot(i)]); h.yaw = this.yaw;
          h.k = gap < 0.01 ? 1 : 0;
        }
        if (h.on) h.k = Math.min(1, h.k + dt * 14);
      } else if (h.on) {
        h.k = Math.min(h.k, 1 - ease(0.01, 0.16, this.t));
        if (h.k <= 0) h.on = false;
      }
    }
  }

  private build(L: number, two: boolean) {
    const { C, T, K } = this.rigs!, A = this.A;
    T.copy(C);
    T.root.set(0, this.refY + A.lift, C.root.z * 0.5);
    T.bend(HIPS, A.lean * 0.45, A.twist + A.turn * 0.3, A.tilt * 0.5);
    T.bend(SPINE, A.lean * 0.3, -A.twist * 0.9 + A.turn * 0.35, A.tilt * 0.25).bend(CHEST, A.lean * 0.25, -A.twist * 1.1 + A.turn * 0.35, A.tilt * 0.25);
    const nod = A.gaze - A.lean;
    T.bend(NECK, nod * 0.4).bend(HEAD, nod * 0.55, A.turn * 0.3, -A.tilt * 0.4);
    for (const i of SIDES) {
      T.local[upper(i) - 1].identity();
      this.arm(T, i, A.arms[i], A.lean * 0.6, this.push >= 0 ? 0.35 : 0.15);
      const k = A.legs[i], len = k.reach * L;
      this.goal[i].set(sx(i) * k.wide, -Math.cos(k.swing) * len, -Math.sin(k.swing) * len);
      flat(this.aim[i], i, k.pitch);
    }
    T.fk();

    const take = this.take, k = !take ? 0 : (two ? 0.3 * ease(0, 0.4, this.u) : 0.8 * ease(0.15, 0.6, this.size)) * (1 - this.long) * (two ? 1 : 1 - 0.6 * this.halt * ease(0.45, 0.95, this.u)) * (this.phase === 'windup' ? 0.6 : 1);
    if (take && k > 0.01) {
      take.pose(K, this.u);
      for (let i = 0; i < UPPER; i++) if (i !== 5) T.local[i].slerp(K.local[i], k);
      const fast = two ? 0 : ease(0.75, 1, this.size) * Math.sin(Math.PI * this.u) * k;
      if (fast > 0) { bendMore(T, HIPS, 0.08 * fast); bendMore(T, SPINE, 0.08 * fast); bendMore(T, NECK, -0.1 * fast); }
      if (this.steer.x) { bendMore(T, HIPS, 0, this.steer.x * 0.1, -this.steer.x * 0.06 * k); bendMore(T, CHEST, 0, this.steer.x * 0.12 * k); }
      T.fk();
      for (const i of SIDES) {
        v1.subVectors(K.at[foot(i)], K.at[thigh(i)]);
        if (!two) v1.z *= 1 + 0.18 * ease(0.75, 1, this.size);
        swingTo(this.goal[i], v2.copy(this.goal[i]), v1, k);
        this.aim[i].slerp(K.world[foot(i)], k);
      }
    }
  }

  private arm(T: Rig, i: number, a: ArmKey, lean: number, grip: number) {
    T.swing(i, a.fwd + lean, a.out, a.elbow, a.twist, 0.2);
    turnMore(T, fore(i) + 1, 0.1, 0, -sx(i) * 0.1);
    T.grip(i, grip);
  }

  private compose(a: Animator, s: JumpState, R: Rig, dt: number) {
    const { C, T, K } = this.rigs!, two = this.push < 0 && !this.fell;
    const L = C.len(thigh(0), shin(0)) + C.len(shin(0), foot(0)), ankle = C.rest[foot(0)].y;
    const crouch = this.plan(s, dt), landingNow = this.phase === 'land';
    const wb = landingNow ? this.w0 * (1 - ease(0, 0.2, this.t)) : this.w * (1 - 0.65 * this.gate);
    const wroot = landingNow ? this.r0 * (1 - ease(0, 0.1, this.t)) : this.w * (1 - this.gate) * (two ? 0.3 + 0.7 * ease(0, 0.2, this.phase === 'air' ? this.t : 0) : 1);
    if (!landingNow) {
      if (this.phase === 'air') { this.wEnd = wb; this.rEnd = wroot; }
      this.build(L, two);
      this.hold(C, dt);
    } else this.carryFeet(a, C, dt);
    if (wb > 0.001) for (let i = 0; i < UPPER; i++) R.local[i].slerp(T.local[i], i === HIPS && two ? wb * (0.4 + 0.6 * ease(0, 0.2, this.phase === 'air' ? this.t : landingNow ? 1 : 0)) : wb);
    R.root.lerp(T.root, wroot);

    let press = crouch;
    if (landingNow) {
      const L0 = this.land, n = crouch / Math.max(L0.depth, 1e-3), lag = squash(this.t - 0.03, L0.down + 0.02, L0.end + 0.06), far = squash(this.t - 0.06, L0.down + 0.04, L0.end + 0.08);
      const heavy = L0.heavy, amt = clamp(L0.depth / 0.17, 0.4, 2.4);
      const gaitLow = a.moving && a.gaits ? this.lowY : R.root.y;
      press += Math.max(0, R.root.y - gaitLow) * n * 0.8 * Math.min(1, this.move * 1.3);
      press *= 1 - 0.2 * ease(5, 7.5, a.speed) * (1 - heavy);
      const bendIn = 0.3 * amt * lag;
      let own = 1;
      if (this.landTake) {
        const tk = this.landTake, mid = Math.max(0.1, tk.at);
        const u = this.t < L0.down ? (this.t / L0.down) * mid : mid + ((this.t - L0.down) / (L0.end - L0.down)) * (1 - mid);
        tk.pose(K, u);
        const kw = (this.move > 0 ? 0.7 : 0.55) * ease(0, 0.1, this.t) * (1 - ease(L0.down + 0.05, L0.end, this.t)) * (1 - 0.4 * heavy);
        for (let i = 0; i < UPPER; i++) if (i !== 5) R.local[i].slerp(K.local[i], i === HIPS && this.move === 0 ? kw * 0.3 : kw);
        own = 1 - kw * 0.8;
      }
      const give = ease(0, L0.down + 0.08, this.t) * (1 - ease(L0.down + 0.08, L0.end + 0.08, this.t)), fold = 0.4 * heavy * give;
      bendMore(R, HIPS, bendIn * 0.5 * own + fold * 0.4); bendMore(R, SPINE, bendIn * 0.35 * own + fold * 0.35); bendMore(R, CHEST, bendIn * 0.3 * own + fold * 0.25);
      bendMore(R, NECK, -bendIn * 0.3 * own - fold * 0.3); bendMore(R, HEAD, (0.1 * squash(this.t - 0.07, 0.1, L0.end) * amt - bendIn * 0.4) * own - fold * 0.4);
      R.root.z += 0.3 * crouch * (1 - this.move * 0.6) * (1 + heavy);
      for (const i of SIDES) {
        const swingOut = far * Math.min(1.8, amt) * own, lead = i === this.lead ? 1.1 : 0.9;
        const brace = give * (0.25 + 0.75 * heavy) * Math.min(1, amt) * (i === this.lead ? 1 : 0.85);
        turnMore(R, upper(i), 0.35 * swingOut * lead * (1 - 0.5 * this.move) + 0.75 * brace * heavy, 0, sx(i) * (0.12 * swingOut + 0.45 * brace));
        turnMore(R, fore(i), 0.4 * swingOut * (1 - 0.6 * this.move));
      }
    } else if (crouch > 0) {
      const k = (crouch / 0.15) * (two ? 0.5 : 0.5 - 0.25 * ease(0.7, 1, this.size));
      bendMore(R, HIPS, 0.2 * k); bendMore(R, SPINE, 0.15 * k); bendMore(R, CHEST, 0.12 * k);
      bendMore(R, NECK, -0.15 * k); bendMore(R, HEAD, -0.2 * k);
      if (two) R.root.z += 0.45 * crouch;
    }
    R.root.y -= press;
    R.fk();
    if (!landingNow && this.push >= 0 && this.holds[this.push].k > 0) {
      const i = this.push, h = this.holds[i];
      fromBall(R, i, pitched(qa, h.q, -0.3 * this.roll), v2).add(this.toModel(h.w, v1));
      const hip = C.at[thigh(i)], flatly = Math.hypot(v2.x - hip.x, v2.z - hip.z), most = L * 0.985;
      const over = R.at[thigh(i)].y - (v2.y + Math.sqrt(Math.max(0.2, most * most - flatly * flatly)));
      const want = this.phase === 'windup' ? clamp(over, 0, 0.07) * h.k : 0;
      this.give += (want - this.give) * damp(this.phase === 'windup' ? 40 : 14, dt);
      this.give = Math.max(this.give, want * 0.6 * (1 - 0.4 * ease(0.75, 1, this.size)));
    } else this.give *= Math.exp(-16 * dt);
    if (this.give > 1e-4) { R.root.y -= this.give; R.fk(); }

    for (const i of SIDES) {
      const h = this.holds[i], hip = R.at[thigh(i)];
      const wl = landingNow ? this.l0[i] * (1 - ease(0, 0.07, this.t)) : this.wl[i] * (1 - this.gate);
      if (this.phase === 'air') this.lEnd[i] = wl;
      const ride = (landingNow || (this.push >= 0 && this.push !== i)) ? ease(0.04, 0.2, C.at[foot(i)].y - ankle) * Math.min(0, (R.at[thigh(i)].y - C.at[thigh(i)].y)) * 0.7 : 0;
      const p = this.at[i].copy(C.at[foot(i)]), q = this.sole[i].copy(C.world[foot(i)]);
      const deep = landingNow ? this.land.heavy * Math.min(1, crouch / 0.3) : 0;
      const sinkIn = Math.max(ride * mix(0.5, 0.9, deep), -0.06 - 0.16 * deep, Math.min(0, -mix(0.5, 0.75, deep) * (C.at[foot(i)].y - ankle - 0.1)));
      if (landingNow) p.add(this.soak[i]);
      p.y += sinkIn;
      if (wl > 0.001) {
        v1.subVectors(C.at[foot(i)], C.at[thigh(i)]);
        swingTo(v3, v1, this.goal[i], wl);
        p.addVectors(v2.lerpVectors(C.at[thigh(i)], hip, wl), v3);
        p.y += sinkIn * (1 - wl);
        q.slerp(this.aim[i], wl);
      }
      let toed = -1;
      if (h.k > 0.001) {
        const pitch = -(two ? 0.5 : 0.3) * this.roll;
        const tf = this.phase === 'air' ? Math.max(0, this.t) : 0;
        if (tf <= 0 || !h.kept) {
          this.toModel(h.w, v1);
          const rel = Math.atan2(Math.sin(h.yaw - this.yaw), Math.cos(h.yaw - this.yaw));
          pitched(h.now, h.q, pitch, rel);
          fromBall(R, i, h.now, h.at).add(v1).sub(hip);
          h.kept = true;
          v2.copy(h.at);
        } else {
          h.now.slerp(this.aim[i], damp(10, dt));
          const d = h.at.length(), go = Math.max(d, L * 0.985), e = ease(0, 0.07, tf);
          v2.copy(h.at); v2.z += this.peel * tf * Math.max(0, 1 - 2 * tf);
          v2.setLength(mix(d, go, e));
          if (this.push >= 0) v2.y += 0.06 * ease(0, 0.07, tf);
        }
        v2.add(hip);
        p.lerp(v2, h.k); q.slerp(h.now, h.k);
        toed = -pitch * h.k;
      }
      const clear = 1 - ease(0.04, 0.2, Math.min(C.at[toe(i)].y - C.rest[toe(i)].y, C.at[foot(i)].y - ankle));
      if (this.phase === 'air') {
        const floor = ankle - s.gap / this.S;
        if (p.y < floor) p.y = floor;
      } else if (landingNow && wl > 0) p.y = Math.max(p.y, Math.min(C.at[foot(i)].y, ankle));
      else if (this.phase === 'windup' && i === this.lead && this.push >= 0) p.y += 0.1 * ease(0, 0.9, 1 + this.tau / (Math.max(this.wind, 0.03) + EARLY)) * clear;
      if (this.phase === 'air' && i === this.lead && this.push >= 0 && this.wind > 0 && this.t < 0.15) p.y += 0.1 * (1 - ease(0, 0.15, this.t)) * clear;
      const soft = landingNow ? 1 - ease(0, 0.3, this.t) : ease(0, 0.08, this.age);
      if (soft > 0.001 || wl > 0.001) {
        v3.subVectors(p, hip);
        const d = v3.length(), lim = mix(d, soften(d, L * 0.997, 0.03), Math.max(soft, clamp(wl * 3)) * (this.phase === 'windup' && this.push >= 0 && h.k > 0.5 ? 0 : 1));
        if (lim < d - 1e-5) p.copy(hip).addScaledVector(v3, lim / d);
      }
      pole.set(sx(i) * (0.08 + (landingNow ? 0.1 * this.land.heavy * ease(0, 0.1, this.t) : 0)), 0.1, -1).normalize();
      solveLeg(R, i, p, pole, landingNow ? 0 : wl);
      R.turnTo(foot(i), q);
      if (wl > 0.001) R.local[toe(i)].slerp(qa.identity(), wl);
      if (toed > 0) turnMore(R, toe(i), toed);
      R.fk1(toe(i));
    }
  }
}
