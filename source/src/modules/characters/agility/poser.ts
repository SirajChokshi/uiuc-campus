import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS } from '../anims.ts';
import { Follow, clamp, damp, ease } from '../jumpb/curves.ts';
import { fromBall, solveLeg, swingTo } from '../jumpb/limbs.ts';
import type { Contact, Ground, Live } from '../live.ts';
import type { Animator } from '../motion.ts';
import { turnBy } from '../motionfx/additive.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, Rig, SPINE, foot, fore, hand, thigh, toe, upper } from '../rig.ts';
import type { AgileMove, AgileOptions, AgilePose, AgileSteer, AgileTiming } from './api.ts';
import { AgileClips } from './clips.ts';
import { Clock, breaksIn } from './intrude.ts';
import { type Manner, type Take, mannerOf, meet, mirrorPose, offer, takeOf, warm } from './takes.ts';
import { Under } from './under.ts';

const SIDES = [0, 1], UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const vec = () => new Vector3(), quat = () => new Quaternion();
const v1 = vec(), v2 = vec(), v3 = vec(), v4 = vec(), pole = vec(), qa = quat(), qb = quat(), qc = quat();
const probe: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };
const finite = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const TAKEN = /^(down|get_up|car_|drive|ride|swim|tread|vault|mantle|climb|tumble|sit|lie)/;

function open(a: Animator, m: AgileMove, spared: string) {
  if (a.clock || a.crossing >= 0) return false;
  const c = a.cur.clip, n = c.name;
  if (c.door || n in SEATS) return false;
  if (m.startsWith('rise_')) return true;
  if (TAKEN.test(n) || TAKEN.test(a.anim)) return false;
  const b = breaksIn(a);
  return !b || b === spared;
}

function sunk(r: Rig, s: number, o: Quaternion) {
  const ball = v3.subVectors(r.rest[toe(s)], r.rest[foot(s)]).applyQuaternion(o).y;
  return Math.max(0.065, 0.02 - ball);
}

function arc(a: Quaternion, b: Quaternion, t: number) {
  const c = clamp(a.dot(b), -1, 1), th = Math.acos(c), sn = Math.sin(th);
  if (sn < 1e-4) { if (c > 0) a.slerp(b, t); return; }
  const i = Math.sin((1 - t) * th) / sn, j = Math.sin(t * th) / sn;
  a.set(a.x * i + b.x * j, a.y * i + b.y * j, a.z * i + b.z * j, a.w * i + b.w * j).normalize();
}

interface Step {
  w: Vector3; on: boolean;
  off: Vector3;
  drop: number;
}

export class AgilePoser implements AgilePose {
  showing: AgileMove | null = null;
  protected joints: ArrayLike<number>;
  protected who: () => Animator;

  private lib: AgileClips | null = null;
  private rigs: { B: Rig; T: Rig; L: Rig; S: Rig; F: Rig } | null = null;
  private under = new Under(this);
  private on = false;
  private move: AgileMove = 'slide_loop';
  private take: Take | null = null;
  private how: Manner = mannerOf('slide_loop');
  private t = 0; private len = 1; private flipped = false;
  private w = 0; private into = 0.1; private out = 0.2; private leaving = false;
  private met = false; private cuts = 0; private chained = false; private asked = false;
  private aloft = 0; private timed = false; private choose = false; private vy0 = 0; private flew = false;
  private held = false; private back = 0; private lead = 0;
  private dq: Quaternion[] = []; private dr = vec(); private gap = 0; private gapLen = 0.1; private mend = false; private drawn = false;
  private clock = new Clock();
  private spared = ''; private fought = false;
  private yieldTo() { if (!this.leaving) this.stop(this.how.low && !this.how.leaves ? 0.18 : 0.15); }
  private turned = false; private way = Array.from({ length: NB }, quat);
  private armGap = 0; private armLen = 0.2; private fellIn = false;
  private want = { speed: 0, lean: 0, grade: 0, vy: 0 };
  private heard = 9; private steered = false;
  private lean = new Follow(); private grade = new Follow(); private pace = 0;
  private lag = 0; private still = 0; private resets = 0; private cut = false; private calmFor = -1;
  private px = 0; private py = 0; private pz = 0; private cs = 1; private sn = 0; private S = 1; private seen = false;
  private steps: Step[] = SIDES.map(() => ({ w: vec(), on: false, off: vec(), drop: 0 }));
  private handDrop = 0; private hipDrop = 0; private plane = 0;
  private tilt = quat();
  private ank = [vec(), vec()]; private sole = [quat(), quat()]; private wr = [vec(), vec()]; private palm = [quat(), quat()];

  constructor(joints: ArrayLike<number>, who: () => Animator) { this.joints = joints; this.who = who; this.clips(); }

  private clips() {
    const c = AgileClips.now;
    if (c !== this.lib) { this.lib = c; offer(c); warm(c, this.joints); }
    return c;
  }
  private R() {
    if (!this.rigs) {
      const j = this.joints;
      this.rigs = { B: new Rig(j), T: new Rig(j), L: new Rig(j), S: new Rig(j), F: new Rig(j) };
      this.dq = Array.from({ length: NB }, quat);
    }
    return this.rigs;
  }

  has(m: AgileMove) { return !!this.clips().get(m); }
  recorded(m: AgileMove) { return !!this.clips().get(m)?.recorded; }
  timing(m: AgileMove): AgileTiming | null {
    const c = this.clips().get(m);
    return c ? { seconds: c.clip.dur, loop: c.clip.loop, impact: c.impact, takeoff: c.takeoff, land: c.land, speedIn: c.speedIn, speedOut: c.speedOut } : null;
  }

  play(m: AgileMove, o?: AgileOptions): number {
    const c = this.clips().get(m);
    if (!c) return 0;
    const take = takeOf(c, this.R().S), how = mannerOf(m);
    const len = !take.loop && finite(o?.seconds) > 0 ? clamp(o!.seconds!, 0.05, 30) : take.dur;
    const fade = o?.fade !== undefined && Number.isFinite(o.fade) ? clamp(o.fade, 0, 2) : undefined;
    if (this.showing && this.take && !this.leaving) {
      if (this.move === m && (take.loop || how.then)) { this.chained = false; return take.loop ? this.len : Math.max(1e-3, this.len - this.t); }
      if (this.how.then === m) { this.asked = true; return take.dur; }
    }
    this.begin(m, take, len, fade);
    this.timed = len !== take.dur;
    this.chained = false;
    return len;
  }

  private begin(m: AgileMove, take: Take, len: number, fade?: number) {
    const how = mannerOf(m), was = this.on && !!this.take && this.drawn && this.w > 0;
    if (was) { this.mend = true; this.gapLen = fade ?? (how.leaves && this.how.low ? 0.08 : how.low && this.how.then === m ? 0.06 : Math.max(0.08, how.into)); }
    else {
      this.w = this.gap = this.lag = this.handDrop = this.hipDrop = 0; this.mend = this.drawn = this.seen = this.cut = false;
      this.lean.set(0); this.grade.set(0);
    }
    if (was && this.held && this.back > 0) { this.R().F.copy(this.R().B).fk(); this.back = 0; }
    this.stepping = this.turned = false;
    this.armGap = 0; this.fellIn = was && !!this.how.air && !how.air && !how.low;
    if (!was) { this.clock.reset(); this.spared = breaksIn(this.who()); this.fought = true; }
    if (fade === 0) this.w = 1;
    this.move = this.showing = m; this.take = take; this.how = how;
    this.t = 0; this.len = len; this.flipped = false; this.timed = false; this.choose = !!how.either; this.aloft = 0; this.vy0 = 0; this.flew = false;
    const least = fade && !was ? Math.min(how.into, 0.1) : 0;
    this.into = take.loop ? fade ?? how.into : Math.min(Math.max(fade ?? how.into, least), len * 0.6);
    this.out = take.loop ? how.out : Math.min(how.out, len * 0.45);
    if (how.springs && take.src.takeoff !== undefined) this.out = Math.min(this.out, Math.max(0.06, ((take.dur - take.src.takeoff) / take.dur) * len * 0.5));
    this.on = true; this.leaving = this.met = this.asked = false;
    this.still = this.resets = 0; this.calmFor = -1;
    for (const s of this.steps) { s.on = false; if (!was) { s.off.set(0, 0, 0); s.drop = 0; } }
    if (this.heard > 0.5) this.steered = false;
  }

  steer(s: AgileSteer) {
    if (!s) return;
    const W = this.want;
    W.speed = clamp(finite(s.speed), 0, 30); W.lean = clamp(finite(s.lean), -1, 1);
    W.grade = clamp(finite(s.grade), -0.7, 0.7); W.vy = clamp(finite(s.vy), -60, 60);
    this.heard = 0; this.steered = true;
  }

  stop(fade?: number) {
    this.showing = null;
    if (!this.on) return;
    const f = fade !== undefined && Number.isFinite(fade) ? clamp(fade, 0, 3) : this.how.low && !this.how.leaves ? 0.3 : Math.max(0.15, this.how.out);
    if (f <= 0 || !this.drawn) return this.end();
    const span = f / Math.max(0.25, this.w);
    if (this.leaving) { this.out = Math.min(this.out, span); return; }
    this.leaving = true; this.out = span;
  }

  private end() {
    this.on = this.leaving = this.drawn = this.mend = this.cut = this.held = false;
    this.showing = null; this.take = null; this.w = this.gap = 0; this.calmFor = -1;
    this.under.let();
  }

  get free() { return this.on && !this.leaving && (this.take!.loop || !!this.how.then || this.t < this.len - this.out - 0.12); }
  get absorbs() { return !!this.how.absorbs && this.free && this.w > 0.99; }
  get pushes() {
    if (!this.how.low || !(this.take?.loop || this.how.then)) return -1;
    const c = this.clips().get('slide_jump');
    return c ? 1 - takeOf(c, this.R().S).leads : -1;
  }
  get calm() { return this.calmFor; }
  before(a: Animator, reset: boolean, dt: number) {
    if (reset && dt > 0 && dt <= 0.2) { if (++this.resets > 1 || this.drawn) this.cut = true; } else if (!reset) this.resets = 0;
    this.align(a);
  }

  private align(a: Animator) {
    const t = this.take;
    if (!t) return;
    if (!a.gaits || !a.moving) { this.met = false; return; }
    if (this.met && a.cut !== this.cuts && this.t < this.len - this.out - 0.05) this.met = false;
    if (this.met && this.free && (this.flew || this.how.leaves || this.how.either)) this.met = false;
    if (this.met || t.loop || this.how.then || this.how.stands || this.leaving || this.w < 0.9 || a.reverse) return;
    const left = this.len - this.out - this.t;
    if (left < -0.02) return;
    const rate = Math.min(a.speed, 12) / a.scale / a.gaits.stride;
    a.phase = meet(t, a.cur, this.R().S, (this.len - this.out) / this.len, 1, Math.max(0, left) * rate, this.out * rate, this.flipped);
    this.met = true; this.cuts = a.cut;
  }

  pose(live: Live, dt: number, at: Vector3, yaw: number, size: number, ground: Ground | null) {
    if (this.on) this.run(live, this.clock.step(Math.max(0, finite(dt))), at, yaw, size > 0 ? size : 1, ground);
  }

  private run(live: Live, dt: number, at: Vector3, yaw: number, S: number, ground: Ground | null) {
    const a = this.who(), { B, T, L, F } = this.R(), R = live.rig;
    const moved = this.seen ? Math.hypot(at.x - this.px, at.z - this.pz) : 0, away = dt > 0.2;
    if ((this.cut && !this.move.startsWith('rise_')) || (this.seen && !away && moved > 2.5)) return this.end();
    this.cut = false;
    if (this.spared && breaksIn(a) !== this.spared) this.spared = '';
    if (!open(a, this.move, this.spared)) { if (!this.drawn) return this.end(); this.yieldTo(); }
    this.under.hold(live);
    if (!this.under.between.taken(R)) this.fought = false;
    else if (!this.fought) this.yieldTo();

    this.heard += dt;
    if (!this.seen) this.pace = this.heard < 0.5 ? this.want.speed : a.moving ? a.speed : 0;
    else if (dt > 0) this.pace += (Math.min(moved / dt, 20) - this.pace) * damp(12, dt);
    this.advance(dt);
    if (!this.on) return;
    const take = this.take!, how = this.how;
    this.align(a);

    const ends = !take.loop && !how.then;
    if (this.leaving) {
      this.w -= dt / this.out;
      if (this.w <= 0) return this.end();
    } else {
      this.w = this.into <= 0 || away ? 1 : Math.min(1, this.w + dt / this.into);
      if (ends && this.len - this.t < this.out) this.w = Math.min(this.w, (this.len - this.t) / this.out);
    }
    if (!this.free) this.calmFor = Math.max(0, this.calmFor) + dt;
    const w = smooth(this.w), goingOut = this.leaving || (ends && this.t > this.len - this.out);

    const face = yaw + live.yaw, first = !this.seen;
    this.px = at.x; this.py = at.y; this.pz = at.z; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = S; this.seen = true;

    const u = take.loop ? (this.t / this.len) % 1 : clamp(this.t / this.len);
    if (this.choose) {
      this.choose = false;
      const from = first ? R : L.fk(), l = from.at[foot(0)], rt = from.at[foot(1)], lead = (l.z - rt.z) + 1.5 * (l.y - rt.y);
      if (take.footIn >= 0 && Math.abs(lead) > 0.15) this.flipped = (lead < 0 ? 0 : 1) !== take.footIn;
    }
    take.pose(T, u);
    if (this.flipped) mirrorPose(T);
    if (this.mend) {
      this.mend = false; this.gap = 0;
      if (this.gapLen > 0 && !away) {
        for (let i = 0; i < NB; i++) this.dq[i].copy(T.local[i]).invert().premultiply(L.local[i]);
        this.dr.subVectors(L.root, T.root); this.gap = 1;
        const far = Math.max(this.dr.length(), this.dq[HIPS].angleTo(qa.identity()) * 0.4, this.dq[thigh(0)].angleTo(qa) * 0.2, this.dq[thigh(1)].angleTo(qa) * 0.2);
        if (this.fellIn) { this.armGap = 1; this.armLen = Math.min(0.24, this.len * 0.4); }
        this.gapLen = Math.min(Math.max(this.gapLen, far * 0.5), take.loop ? 0.35 : Math.max(this.gapLen, Math.min(0.3, this.len * 0.6)));
      }
    }
    if (this.gap > 0 || this.armGap > 0) {
      this.gap = Math.max(0, this.gap - dt / this.gapLen);
      const k = smooth(this.gap);
      this.armGap = Math.max(0, this.armGap - dt / this.armLen);
      const arms = Math.max(k, smooth(this.armGap));
      for (let i = 0; i < NB; i++) T.local[i].premultiply(qa.identity().slerp(this.dq[i], i > JAW && i < thigh(0) ? arms : k));
      T.root.addScaledVector(this.dr, k);
    }
    L.copy(T); this.drawn = true;
    T.fk();

    const told = this.heard < 0.6, g = told ? this.want.grade : 0, l = told && !this.leaving ? this.want.lean : 0;
    if (first) { this.grade.set(g); this.lean.set(l * 0.5); }
    this.lean.to(l, 11, dt); this.grade.to(g, 10, dt);
    this.lag += (clamp(-live.yaw, -1.2, 1.2) - this.lag) * (first ? 1 : damp(20, dt));
    this.shape(T, how.low ? 1 - ease(0.35, 0.7, T.at[HIPS].y) : 0, dt, ground, first || away);

    if (first) { F.copy(R).fk(); this.held = true; this.back = 0; }
    if (w >= 0.999) {
      this.held = this.stepping = this.turned = false;
      qb.copy(R.local[JAW]); R.copy(T); R.local[JAW].copy(qb); R.fk();
      if (take.plants || this.steps[0].off.lengthSq() + this.steps[1].off.lengthSq() > 1e-7) this.feet(R, B, T, 1, u, dt, a, false);
      return;
    }
    B.copy(R);
    if (this.held) {
      if (goingOut) this.back = Math.min(1, this.back + dt / 0.15);
      B.blend(F, 1 - smooth(this.back));
      R.copy(B);
    }
    B.fk();
    const steady = !!how.air && take.loop;
    for (let i = 0; i < NB; i++) {
      if (i === JAW) continue;
      if (steady) {
        const q = T.local[i], same = this.turned ? q.dot(this.way[i]) : q.dot(R.local[i]);
        if (same < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        this.way[i].copy(q);
        arc(R.local[i], q, w);
      } else R.local[i].slerp(T.local[i], w);
    }
    this.turned = steady;
    R.root.lerp(T.root, w); R.fk();
    this.feet(R, B, T, w, u, dt, a, goingOut);
  }

  private advance(dt: number) {
    const take = this.take!;
    this.t += dt * this.flight(take);
    if (this.flew) this.aloft += dt;
    if (take.loop) {
      if (this.leaving) return;
      this.still = this.pace < 0.4 ? this.still + dt : 0;
      const quiet = this.steered ? this.heard > 2 : this.chained ? this.still > 1.5 || this.t > 10 : !!this.how.air && this.t > 8;
      if (quiet || (this.how.low && this.still > 4 && this.heard > 1)) this.stop(0.3);
      return;
    }
    if (this.t < this.len) return;
    const next = this.how.then, c = next && !this.leaving ? this.clips().get(next) : undefined;
    if (next && c) {
      const over = this.t - this.len, asked = this.asked, n = takeOf(c, this.R().S);
      this.begin(next, n, n.dur);
      this.chained = !asked; this.t = n.loop ? over : 0;
      return;
    }
    if (!this.leaving) return this.end();
    this.t = this.len;
  }

  private grounded() { return !!this.how.springs && !this.flew && this.heard < 0.1 && this.want.vy === 0 && this.t < 0.3; }

  private flight(take: Take) {
    if (this.fellIn && this.how.absorbs && this.t < 0.06) return 0.5 + 0.5 * smooth(this.t / 0.06);
    if (!this.how.air || take.loop || this.leaving || this.heard > 0.1) return 1;
    if (this.how.springs) {
      const k = this.len / take.dur, off = (take.src.takeoff ?? 0) * k, on = Math.min(this.len, (take.src.land ?? take.dur) * k), vy = this.want.vy;

      const soft = (0.55 + 0.45 * smooth(this.t / 0.05)) * clamp(off / 0.14, 1, 1.4);
      if (!this.flew) { if (vy < 1) return soft; this.flew = true; this.vy0 = vy; }
      if (vy === 0 || this.aloft > 1.5) return 1;
      const x = clamp(0.5 * (1 - vy / this.vy0)), goal = off + (on - off) * x;
      const want = clamp((on - off) / 0.55 + ((goal - this.t) / Math.max(0.1, on - off)) * 3, 0.3, 1.3), push = clamp(off / 0.14, 1, 1.4);
      return push + (want - push) * smooth((this.t - off + 0.03) / 0.1);
    }
    if (this.timed) return 1;
    const k = this.len / take.dur, off = (take.src.takeoff ?? 0) * k, on = Math.min(this.len, (take.src.land ?? take.dur) * k), vy = this.want.vy;
    if (this.t < off || on - off < 0.2) return 1;
    if (!this.flew) { if (vy < 1) return 1; this.flew = true; this.vy0 = vy; }
    const top = (off + on) / 2;
    const goal = vy > 0 ? off + (top - off) * (1 - clamp(vy / this.vy0)) : top + (on - top) * clamp(-vy / this.vy0);
    return clamp(1 + ((goal - this.t) / (on - off)) * 4, 0.6, 1.6);
  }

  private toWorld(p: Vector3, out: Vector3) { return out.set(this.px + (p.x * this.cs + p.z * this.sn) * this.S, this.py + p.y * this.S, this.pz + (p.z * this.cs - p.x * this.sn) * this.S); }
  private toModel(p: Vector3, out: Vector3) { const dx = p.x - this.px, dz = p.z - this.pz; return out.set((dx * this.cs - dz * this.sn) / this.S, (p.y - this.py) / this.S, (dx * this.sn + dz * this.cs) / this.S); }
  private relief(ground: Ground, p: Vector3, plane: number) {
    this.toWorld(p, v4);
    if (!ground(v4.x, this.py, v4.z, probe)) return 0;
    const d = (probe.y - this.py) / this.S - plane;
    return Math.abs(d) > 0.25 ? 0 : clamp(d, -0.12, 0.15);
  }

  private shape(T: Rig, low: number, dt: number, ground: Ground | null, snap: boolean) {
    const how = this.how, k = snap ? 1 : damp(14, dt), floor = !how.air || low > 0 || this.grounded(), touch = ground && floor ? ground : null;
    for (const s of SIDES) { this.ank[s].copy(T.at[foot(s)]); this.sole[s].copy(T.world[foot(s)]); this.wr[s].copy(T.at[hand(s)]); this.palm[s].copy(T.world[hand(s)]); }
    const trails = low <= 0 ? -1 : this.wr[0].y < 0.22 && this.wr[0].y <= this.wr[1].y ? 0 : this.wr[1].y < 0.22 ? 1 : -1;
    const clear = trails < 0 ? 1 : this.wr[trails].y;
    if (trails >= 0 && this.take!.skim[this.flipped ? 1 - trails : trails]) {
      const hold = this.take!.skim[this.flipped ? 1 - trails : trails];
      this.wr[trails].y += (hold - clear) * (1 - smooth(this.gap));
    }
    let shifted = false, arms = false;
    if (Math.abs(this.lean.x) > 0.002) {
      const L = this.lean.x * (how.low ? 1 : how.air ? 0.6 : 0.5);
      const off = trails >= 0 && (trails ? L > 0 : L < 0) ? 1 : 0, roll = L * (1 - 0.4 * off);
      T.root.x -= 0.04 * L * low; T.root.y -= 0.04 * Math.abs(L) * low * off;
      T.local[HIPS].premultiply(qa.setFromAxisAngle(Z, 0.16 * roll * (0.4 + 0.6 * low)));
      T.fk();
      turnBy(T, SPINE, qa.setFromAxisAngle(Z, 0.12 * roll));
      turnBy(T, CHEST, qa.setFromAxisAngle(UP, 0.14 * L));
      turnBy(T, NECK, qa.setFromAxisAngle(UP, 0.12 * L));
      turnBy(T, HEAD, qa.setFromAxisAngle(UP, 0.16 * L));
      if (low > 0) for (const s of SIDES) {
        this.ank[s].x -= 0.14 * L * clamp(-(this.ank[s].z - T.at[HIPS].z) / 0.6) * low;
        if (s !== trails) { this.wr[s].copy(T.at[hand(s)]); this.wr[s].y += 0.08 * Math.abs(L) * low; this.palm[s].copy(T.world[hand(s)]); }
      }
      shifted = true; arms = low > 0;
    }

    const slope = floor ? Math.atan(this.grade.x) : 0, pitch = slope * low, laidK = Math.tan(pitch);
    this.plane = Math.tan(slope);
    const h = T.at[HIPS];
    this.hipDrop += ((touch && low > 0 ? this.relief(touch, h, -h.z * this.plane) * low : 0) - this.hipDrop) * k;
    if (Math.abs(pitch) > 1e-4 || Math.abs(this.hipDrop) > 1e-4) {
      this.tilt.setFromAxisAngle(X, pitch);
      v1.addVectors(T.rest[HIPS], T.root).applyQuaternion(this.tilt); v1.y += this.hipDrop;
      T.root.subVectors(v1, T.rest[HIPS]); T.local[HIPS].premultiply(this.tilt); T.fk();
      if (pitch) turnBy(T, NECK, qa.setFromAxisAngle(X, -pitch * 0.4));
      for (const s of SIDES) {
        this.ank[s].applyQuaternion(this.tilt).y += this.hipDrop; this.sole[s].premultiply(this.tilt);
        this.wr[s].applyQuaternion(this.tilt).y += this.hipDrop; this.palm[s].premultiply(this.tilt);
      }
      shifted = true;
    }
    for (const s of SIDES) {
      const st = this.steps[s], p = this.ank[s], laid = -p.z * laidK + this.hipDrop, want = -p.z * this.plane;
      const near = floor ? 1 - ease(0.08, 0.4, p.y - laid - T.rest[foot(s)].y) : 0;
      st.drop += ((touch && near > 0 ? this.relief(touch, p, want) : 0) - st.drop) * k;
      const lift = (want + st.drop - laid) * near;
      if (Math.abs(lift) > 1e-4) { p.y += lift; shifted = true; }
      if (near > 0 && Math.abs(slope - pitch) > 1e-3) { this.sole[s].premultiply(qa.setFromAxisAngle(X, (slope - pitch) * near)); shifted = true; }
      if (floor) {
        const under = want + st.drop + sunk(T, s, this.sole[s]) - p.y;
        if (under > 0) { p.y += under; shifted = true; }
      }
    }
    if (shifted) for (const s of SIDES) {
      pole.set((s ? 1 : -1) * 0.1, 0.3 * low, -1).applyQuaternion(T.world[HIPS]);
      solveLeg(T, s, this.ank[s], pole, 0);
      T.turnTo(foot(s), this.sole[s]);
    }
    if (trails >= 0) {
      const s = trails, p = this.wr[s], laid = -p.z * laidK + this.hipDrop, want = -p.z * this.plane, near = (1 - ease(0.1, 0.22, clear)) * low;
      this.handDrop += ((touch ? this.relief(touch, p, want) : 0) - this.handDrop) * k;
      v1.copy(p); v1.y += (want + this.handDrop - laid) * near;
      const o = T.at[upper(s)], most = (T.len(upper(s), fore(s)) + T.len(fore(s), hand(s))) * 0.97, dy = o.y - v1.y, far = Math.hypot(v1.x - o.x, v1.z - o.z), can = Math.sqrt(Math.max(0.01, most * most - dy * dy));
      if (far > can) { v1.x = o.x + ((v1.x - o.x) * can) / far; v1.z = o.z + ((v1.z - o.z) * can) / far; }
      v2.lerpVectors(T.at[hand(s)], v1, near);
      if (v2.distanceToSquared(T.at[hand(s)]) > 1e-8) { qc.slerpQuaternions(T.world[hand(s)], this.palm[s], near); T.reach(upper(s), v2, 0); T.turnTo(hand(s), qc); }
    }
    if (arms) for (const s of SIDES) if (s !== trails) { T.reach(upper(s), this.wr[s], 0); T.turnTo(hand(s), this.palm[s]); }

    if (Math.abs(this.lag) > 1e-3) {
      qa.setFromAxisAngle(UP, this.lag);
      v1.addVectors(T.rest[HIPS], T.root).applyQuaternion(qa);
      T.root.subVectors(v1, T.rest[HIPS]); T.local[HIPS].premultiply(qa); T.fk();
    }
  }

  private feet(R: Rig, B: Rig, T: Rig, w: number, u: number, dt: number, a: Animator, goingOut: boolean) {
    const how = this.how, take = this.take!, ankle = R.rest[foot(0)].y, handing = w < 0.999;
    const air = !!how.air && (!how.low || (!this.grounded() && this.t > (take.src.takeoff ?? 0) * (this.len / take.dur) + 0.05));
    if (air) {
      for (const s of this.steps) { s.on = false; s.off.set(0, 0, 0); }
      if (!handing) return;
    }
    if (handing && goingOut && !this.stepping) {
      const d = (s: number) => Math.hypot(B.at[foot(s)].x - T.at[foot(s)].x, B.at[foot(s)].z - T.at[foot(s)].z);
      this.lead = d(0) > d(1) ? 0 : 1; this.from = this.w;
    }
    this.stepping = handing && goingOut;
    for (const s of SIDES) {
      const st = this.steps[s], f = foot(s), b = B.at[f], c = T.at[f];
      let fix = handing;
      v1.copy(R.at[f]); qb.copy(R.world[f]);
      if (handing) {
        const across = Math.hypot(b.x - c.x, b.z - c.z), down = Math.min(1 - ease(0.03, 0.15, b.y - ankle), 1 - ease(0.03, 0.15, c.y - ankle));
        let k = w;
        if (this.stepping && !a.moving && !air) {
          const x = 1 - this.w / Math.max(this.from, 1e-3);
          k = smooth(this.from) * (1 - smooth(s === this.lead ? x / 0.6 : (x - 0.4) / 0.6));
        }
        v1.lerpVectors(b, c, k); qb.slerpQuaternions(B.world[f], T.world[f], k);
        const swing = air ? 1 : 1 - down;
        if (swing > 0) v1.lerp(swingTo(v4, v2.subVectors(b, B.at[thigh(s)]), v3.subVectors(c, T.at[thigh(s)]), k).add(R.at[thigh(s)]), swing);
        if (!air) {
          v1.y += Math.min(0.09, across * 0.45) * Math.sin(Math.PI * k) * down * ease(0.02, 0.08, across);
          v1.y = Math.max(v1.y, Math.min(b.y, c.y));
        }
      }
      if (!handing && !air && !how.springs && take.planted(u, this.flipped ? 1 - s : s)) {
        fromBall(R, s, qb, v4);
        if (!st.on) { st.on = true; this.toWorld(v2.addVectors(v1, st.off).sub(v4), st.w); }
        this.toModel(st.w, v2).add(v4);
        v3.set(v2.x - v1.x, 0, v2.z - v1.z);
        if (v3.length() > 0.2) { v3.setLength(0.2); this.toWorld(v2.addVectors(v1, v3).sub(v4), st.w); }
        st.off.copy(v3);
      } else { st.on = false; st.off.multiplyScalar(Math.exp(-14 * dt) * (handing ? Math.min(1, w * 3) : 1)); }
      if (st.off.lengthSq() > 1e-7) { v1.add(st.off); fix = true; }
      if (!fix) continue;
      pole.set((s ? 1 : -1) * 0.1, 0, -1).applyQuaternion(R.world[HIPS]);
      solveLeg(R, s, v1, pole, 0);
      R.turnTo(f, qb);
    }
  }
  private stepping = false; private from = 1;
}
