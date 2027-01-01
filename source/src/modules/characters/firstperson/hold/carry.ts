
import * as THREE from 'three/webgpu';
import { POSE, mixFinger, mixPose } from '../arms/hand.ts';
import type { Frame } from '../types.ts';
import type { Bearing } from './bear.ts';
import type { Fit } from './fit.ts';
import type { Partner } from './giver.ts';
import { Guard } from './guard.ts';
import { bump, clamp, damp, ease, Follow, mix, orient, shoulderOf, type Carry } from './hand.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const glide = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const soft = (x: number, most: number) => most * Math.tanh(x / most);

const MEET = 0.46, GRIP = 0.6;
export const HOME = 1.16;
const OFFER = 0.4, LET = 0.55;
export const GONE = 1.0;

export interface Hauling { readonly on: boolean; off: number; open: number; place(f: Frame, V: Carry, pos: THREE.Vector3, rot: THREE.Quaternion): void }

type Mode = 'held' | 'take' | 'give';

class Grip {
  u = 0; from = 0; goal = 0; t = 1; len = 0.5;
  pose = new Float32Array(POSE);
  q = Q(); at = V();
  start = V(); startQ = Q();
  wq = Q(); wrist = V(); off = 0;
}

const a = V(), b = V(), c = V(), c2 = V(), d = V(), sh = V(), q0 = Q(), q1 = Q(), inv = Q(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const open = [0, 0], reach = [1, 1], into = [1, 1];
const bq = Q(), bat = V();
const tmp = new Float32Array(POSE), UP = new THREE.Vector3(0, 1, 0);
const PROBES = [0, 0, -0.04, -0.03, -0.01, -0.08, 0.03, -0.01, -0.08, -0.03, -0.03, -0.13, 0, -0.03, -0.15, 0.03, -0.03, -0.12, -0.06, -0.03, -0.07, 0, -0.05, -0.12, -0.05, -0.05, -0.1, 0, -0.02, -0.17];

export class Carrying {
  F: Fit | null = null;
  mode: Mode = 'held';
  t = 0;
  grips = [new Grip(), new Grip()];
  pos = V(); rot = Q();
  done = false;
  guard = new Guard();

  private partner: Partner | null = null;
  private other = V();
  private meet = V(); private meetQ = Q(); private meetL = V(); private meetLQ = Q(); private from = V(); private fromQ = Q();
  onward = 0;

  private x = new Follow(); private y = new Follow(); private z = new Follow();
  private roll = new Follow(); private nod = new Follow(); private yaw = new Follow();
  private lastYaw = 0; private lastPitch = 0; private turn = 0; private tip = 0;
  private vel = V(); private acc = V();
  private phase = 0; private amp = 0; private steps = 0; private heft = 1; private vary = 1;
  private next = 0; private count = 0; private who = 0; private seed = 0;
  private lean = new Follow(); private leanTo = 0;
  private fidget = [new Float32Array(5), new Float32Array(5)];
  private calm = 0;
  private stretch = 0;
  private lifting = false;

  reset(f: Frame, F: Fit, seed: number) {
    this.F = F; this.mode = 'held'; this.t = 0; this.done = false;
    this.partner = null; this.onward = 0;
    for (const s of [this.x, this.y, this.z, this.roll, this.nod, this.yaw, this.lean]) s.set();
    this.lastYaw = f.yaw; this.lastPitch = f.pitch; this.turn = this.tip = 0;
    this.vel.copy(f.vel); this.acc.set(0, 0, 0); this.amp = 0; this.phase = 0; this.steps = 0;
    this.heft = clamp(0.75 + (F.half.x * F.half.y * F.half.z) * 400, 0.8, 1.25);
    this.guard.reset(); this.seed = seed; this.count = 0; this.next = 0.55; this.who = 0; this.leanTo = 0; this.calm = 0;
    for (const g of this.grips) { g.u = g.from = g.goal = g.off = 0; g.t = 1; }
    for (const g of this.fidget) g.fill(0);
  }

  take(f: Frame, C: Carry, other: THREE.Vector3, partner: Partner, starts: THREE.Vector3[], turns: THREE.Quaternion[]) {
    this.mode = 'take'; this.t = 0; this.other.copy(other);
    this.partner = partner;
    inv.copy(C.q).invert();
    for (let i = 0; i < 2; i++) {
      const g = this.grips[i], s = this.F!.borne!.hands[i].side;
      g.start.subVectors(starts[s], f.eye).applyQuaternion(inv);
      g.startQ.multiplyQuaternions(inv, turns[s]);
      const x = s ? 1 : -1;
      if (g.start.y < -0.36) { g.start.set(x * 0.24, -0.42, -0.26); orient(c2.set(-x * 0.1, 0.4, -1), d.set(-x, 0.4, 0), g.startQ); }
    }
    this.from.copy(partner.held); this.fromQ.setFromAxisAngle(UP, partner.yaw + Math.PI);
  }

  give(other: THREE.Vector3, partner: Partner) {
    if (this.mode !== 'held') return;
    this.mode = 'give'; this.t = 0; this.other.copy(other);
    this.partner = partner;
  }

  get holding() { return this.mode === 'held' || (this.mode === 'take' ? this.t >= GRIP : this.t < LET); }


  private weigh(f: Frame) {
    const dt = f.dt;
    if (dt <= 0) return;
    let dy = f.yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    let dp = f.pitch - this.lastPitch;
    this.lastYaw = f.yaw; this.lastPitch = f.pitch;
    if (f.fresh || Math.abs(dy) > 1) { dy = dp = 0; this.vel.copy(f.vel); }
    this.turn += (clamp(dy / dt, -6, 6) - this.turn) * damp(14, dt);
    this.tip += (clamp(dp / dt, -4, 4) - this.tip) * damp(12, dt);
    a.subVectors(f.vel, this.vel).divideScalar(dt);
    this.vel.copy(f.vel);
    a.clampLength(0, 14);
    this.acc.lerp(a, damp(8, dt));

    const speed = Math.hypot(f.vel.x, f.vel.z), H = this.heft;
    this.amp += (clamp(speed / 1.4) * (0.85 + 0.35 * clamp((speed - 1.5) / 3)) - this.amp) * damp(4, dt);
    if (speed > 0.2) {
      const before = Math.floor(this.phase / Math.PI);
      this.phase += dt * (4.6 + Math.min(speed, 5) * 1.5);
      if (Math.floor(this.phase / Math.PI) !== before) {
        this.steps++; this.vary = 0.8 + 0.4 * hash(this.steps + this.seed);
        this.y.v -= 0.26 * this.amp * this.vary * H;
        this.nod.v += 0.7 * this.amp * this.vary;
        this.roll.v += (this.steps % 2 ? 1 : -1) * 0.5 * this.amp * this.vary;
      }
    }
    const side = Math.sin(this.phase) * this.amp * (0.9 + 0.2 * this.vary);
    const t = f.time + this.seed;
    const lag = soft(this.turn * 0.022 * H, 0.055);
    this.x.to(lag + side * 0.022 - soft(this.acc.x * 0.004, 0.03) + Math.sin(t * 0.7) * 0.004 + this.lean.x * 0.008, 7, dt, 0.55);
    this.y.to(soft(-this.tip * 0.012, 0.03) - soft(this.acc.y * 0.002, 0.02) + Math.sin(t * 1.5) * 0.004 - 0.006 * this.amp + Math.cos(this.phase * 2) * 0.006 * this.amp, 10, dt, 0.5);
    this.z.to(-soft(this.acc.z * 0.006, 0.035) - 0.008 * this.amp, 7, dt, 0.55);
    this.yaw.to(soft(-this.turn * 0.05 * H, 0.13) + side * 0.035, 6, dt, 0.5);
    this.roll.to(soft(this.turn * 0.04 * H, 0.1) - side * 0.05 + soft(this.acc.x * 0.01, 0.06) + this.lean.x * 0.03 + Math.sin(t * 0.9) * 0.008, 8, dt, 0.45);
    this.nod.to(soft(this.acc.z * 0.012, 0.07) + soft(this.tip * 0.02, 0.05) + Math.sin(t * 1.1) * 0.006, 9, dt, 0.45);
    this.lean.to(this.leanTo, 5, dt, 0.8);
  }


  private shift(f: Frame) {
    const dt = f.dt, L = this.F!.borne!;
    if (this.mode === 'held' && !this.lifting) {
      this.next -= dt * (1 + this.amp * 0.5);
      if (this.next <= 0) {
        const n = this.count++, r = hash(n * 3.1 + this.seed), r2 = hash(n * 7.7 + this.seed);
        const i = this.who, g = this.grips[i], B = L.hands[i];
        this.who = r < 0.8 ? 1 - i : i;
        const s = B.side ? 1 : -1;
        if (B.holds[0] !== B.holds[1] && g.t >= 1) { g.from = g.u; g.goal = g.goal ? 0 : 1; g.t = 0; g.len = 0.42 + r2 * 0.2; }
        this.roll.v -= s * 0.55; this.y.v -= 0.07; this.yaw.v += s * 0.3;
        this.leanTo = (r2 - 0.5) * 2;
        this.next = n === 0 ? 0.9 : 1.3 + r * 1.6;
      }
    }
    for (let i = 0; i < 2; i++) {
      const g = this.grips[i];
      if (g.t < 1) {
        g.t = Math.min(1, g.t + dt / g.len);
        g.u = mix(g.from, g.goal, glide(0.15, 0.85, g.t));
        if (g.t >= 1) { this.y.v += 0.1; this.nod.v -= 0.25; }
      }
      const strain = clamp(Math.abs(this.turn) * 0.3 + Math.abs(this.y.v) * 4);
      for (let j = 0; j < 5; j++) {
        const per = 1.6 + hash(i * 10 + j) * 1.8, ph = (f.time + this.seed + hash(j + i * 5) * 5) / per;
        const on = hash(Math.floor(ph) + j * 13 + i * 31) < (j === 4 ? 0.7 : 0.45) ? 1 : 0;
        const want = on * bump(0.1, 0.3, 0.5, 0.75, ph % 1) * (1 - strain * 0.7);
        this.fidget[i][j] += (want - this.fidget[i][j]) * damp(12, dt);
      }
    }
  }

  private hold(i: number, open: number) {
    const B: Bearing = this.F!.borne!.hands[i], g = this.grips[i], [A, Z] = B.holds;
    const moving = g.t < 1 ? Math.sin(Math.PI * g.t) : 0;
    g.q.slerpQuaternions(A.q, Z.q, g.u);
    g.at.lerpVectors(A.at, Z.at, g.u);
    if (g.t < 1) g.at.addScaledVector(B.away, B.lift * Math.sin(Math.PI * g.u));
    if (g.u > 0 && g.u < 1) mixPose(g.pose, A.ease, Z.ease, g.u);
    else {
      const H = g.u >= 1 ? Z : A;
      g.pose.set(H.shut);
      for (let j = 0; j < 5; j++) { const k = Math.max(this.fidget[i][j], moving); if (k > 0.005) mixFinger(g.pose, H.ease, j, Math.min(1, k)); }
    }
    if (open > 0) {
      g.at.addScaledVector(B.away, B.free * open);
      mixPose(tmp, A.open, Z.open, g.u);
      mixPose(g.pose, g.pose, tmp, open);
    }
  }


  private within(f: Frame, pos: THREE.Vector3, rot: THREE.Quaternion, share: number, root: number) {
    const L = this.F!.borne!, arm = (f.arms.upper + f.arms.fore) * share + this.stretch;
    for (let n = 0; n < 6; n++) {
      const i = n % 2, B = L.hands[i];
      a.copy(this.grips[i].at).applyQuaternion(rot).add(pos);
      shoulderOf(f, B.side, sh, root);
      b.subVectors(a, sh);
      const dist = b.length();
      if (dist > arm) pos.addScaledVector(b, -(dist - arm) / dist);
    }
  }

  private meeting(f: Frame, C: Carry, target: THREE.Vector3, rot: THREE.Quaternion) {
    inv.copy(C.q).invert();
    c.subVectors(target, f.eye).applyQuaternion(inv);
    const F = this.F!;
    let ang = Math.atan2(c.x, -c.z);
    ang = clamp(ang, -0.5, 0.5);
    const far = clamp(Math.hypot(c.x, c.z), F.rest.z + 0.12, F.rest.z + 0.24);
    const y = clamp(c.y, F.rest.y - 0.1, F.rest.y + 0.04);
    C.point(Math.sin(ang) * far, y, Math.cos(ang) * far, this.meet);
    this.meetQ.setFromEuler(E.set(0, -ang * 0.7, 0)).premultiply(C.q);
    this.meetQ.slerp(rot, 0.3);
    for (let i = 0; i < 2; i++) this.hold(i, 0);
    this.stretch = 0.14;
    this.within(f, this.meet, this.meetQ, 0.92, 0);
    this.meetL.subVectors(this.meet, f.eye).applyQuaternion(inv);
    this.meetLQ.multiplyQuaternions(inv, this.meetQ);
  }

  private keepOff(g: Grip, x: number, C: Carry, u: number, dt: number) {
    const hull = this.F!.borne!.hull, want = 0.03 * (1 - ease(0.8, 0.97, u));
    inv.copy(this.rot).invert();
    C.dir(x * 0.8, -0.6, -0.2, d);
    let need = 0;
    for (let n = 0; n < 20 && want > 0.002; n++) {
      let least = 1;
      for (let j = 0; j < PROBES.length; j += 3) {
        b.set(PROBES[j] * x, PROBES[j + 1], PROBES[j + 2]).applyQuaternion(g.wq).add(g.wrist).addScaledVector(d, need).sub(this.pos).applyQuaternion(inv);
        least = Math.min(least, hull.gap(b.x, b.y, b.z));
      }
      if (least > want) break;
      need += 0.01;
    }
    g.off = need > g.off ? need : g.off + (need - g.off) * damp(10, dt);
    g.wrist.addScaledVector(d, g.off * (1 - ease(0.9, 1, u)));
  }

  step(f: Frame, C: Carry, Vw: Carry, rest: THREE.Vector3, restQ: THREE.Quaternion, root: number, k: number, haul: Hauling | null = null) {
    const F = this.F!, L = F.borne!, dt = f.dt;
    this.t += dt;
    this.lifting = !!haul?.on;
    this.weigh(f); this.shift(f);
    this.calm += ((this.mode === 'held' ? 1 : 0.4) - this.calm) * damp(4, dt);
    const w = this.calm;
    a.set(this.x.x, this.y.x, -this.z.x).multiplyScalar(w).applyQuaternion(C.q);
    this.pos.copy(rest).add(a);
    this.rot.copy(restQ).multiply(q0.setFromEuler(E.set(this.nod.x * w, this.yaw.x * w, this.roll.x * w)));

    open[0] = open[1] = 0; reach[0] = reach[1] = into[0] = into[1] = 1;
    this.stretch = 0;
    this.meet.copy(this.meetL).applyQuaternion(C.q).add(f.eye);
    this.meetQ.multiplyQuaternions(C.q, this.meetLQ);
    const P = this.partner;

    if (this.mode === 'take' && P) {
      const t = this.t;
      if (t < GRIP || t - dt <= 0) {
        P.w = 1; P.out = 1;
        if (P.ready && t < MEET) this.from.copy(P.held);
        this.meeting(f, C, this.from, this.rot);
      }
      for (let i = 0; i < 2; i++) {
        const lag = L.hands[i].side ? 0 : 0.06;
        reach[i] = 1 - (1 - clamp((t - lag) / (MEET - 0.1 - lag * 0.5))) ** 2.2;
        into[i] = glide(MEET - 0.22 + lag * 0.5, MEET + 0.02, t);
        open[i] = 1 - glide(MEET - 0.1 + lag * 0.3, GRIP - 0.02, t);
      }
      if (t < GRIP) {
        const u = glide(0.08, MEET, t);
        this.pos.lerpVectors(this.from, this.meet, u);
        this.pos.y += Math.sin(Math.PI * u) * 0.02;
        this.rot.slerpQuaternions(this.fromQ, this.meetQ, glide(0, MEET, t));
        P.to.copy(this.pos); P.follow = glide(0.05, MEET * 0.8, t);
      } else {
        if (t - dt < GRIP) { this.y.v -= 0.32 * this.heft; this.nod.v += 0.7; this.roll.v += 0.3; this.calm = 1; }
        const u = glide(GRIP, HOME, t);
        this.stretch = 0.14 * (1 - u);
        b.copy(this.pos); q1.copy(this.rot);
        this.pos.lerpVectors(this.meet, b, u);
        this.pos.y += this.y.x * (1 - u) - Math.sin(Math.PI * clamp((t - GRIP) / 0.4)) * 0.025 * this.heft;
        this.rot.slerpQuaternions(this.meetQ, q1, u).multiply(q0.setFromEuler(E.set(this.nod.x * (1 - u), 0, this.roll.x * (1 - u))));
        P.to.copy(this.pos); P.follow = 1 - glide(GRIP, GRIP + 0.3, t); P.w = 1 - glide(GRIP, GRIP + 0.4, t); P.out = 1 - u;
        if (t >= HOME) { this.mode = 'held'; this.t = 0; P.leave(); this.partner = null; }
      }
    } else if (this.mode === 'give' && P) {
      const t = this.t;
      if (t < LET) {
        this.meeting(f, C, this.other, this.rot);
        const u = glide(0, OFFER, t);
        this.pos.lerp(this.meet, u); this.rot.slerp(this.meetQ, u);
        this.pos.y += Math.sin(Math.PI * u) * 0.015;
        P.w = glide(0, OFFER, t); P.out = 1; P.to.copy(this.pos); P.follow = 1;
      } else {
        const u = glide(LET, GONE, t);
        for (let i = 0; i < 2; i++) { open[i] = glide(LET, LET + 0.12, t); into[i] = 1 - glide(LET + 0.06, LET + 0.25, t); reach[i] = 1 - glide(LET + 0.1 + i * 0.04, GONE, t); }
        P.follow = 1 - u; P.out = 1 - u; P.to.copy(this.meet);
        this.pos.lerpVectors(this.meet, P.ready ? P.held : this.meet, glide(LET, LET + 0.25, t));
        this.rot.copy(this.meetQ);
        if (t >= GONE) this.done = true;
      }
      for (let i = 0; i < 2; i++) {
        const g = this.grips[i], s = L.hands[i].side;
        g.start.set((s ? 1 : -1) * 0.22, -0.6, -0.24);
        orient(a.set(0, -0.6, -1), b.set(s ? -1 : 1, 0.3, 0), g.startQ);
      }
    }

    if (haul?.on) {
      haul.place(f, Vw, this.pos, this.rot);
      if (haul.on) for (let i = 0; i < 2; i++) { open[i] = Math.max(haul.open, clamp(haul.off / 0.06)); into[i] = 1 - 0.5 * clamp((haul.off - 0.06) / 0.04); }
    }
    for (let i = 0; i < 2; i++) this.hold(i, open[i]);
    if (this.holding && !haul?.on) this.within(f, this.pos, this.rot, this.mode === 'held' ? 0.88 : 0.88 + 0.04 * (this.stretch / 0.14), root);

    if (k >= 1) this.onward = 0;
    if (k < 1 && this.mode === 'held') {
      c.subVectors(this.pos, f.eye).applyQuaternion(inv.copy(Vw.q).invert());
      const deep = Math.max(0.25, -c.z), tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2);
      const drop = Math.max(0.12, c.y + deep * tan + F.half.y + F.half.z * tan + 0.08);
      this.pos.addScaledVector(Vw.dir(0, -1, 0, b), (1 - k) ** 2 * drop);
      if (this.onward > 0) this.pos.addScaledVector(C.dir(0, 0, 1, b), 0.12 * Math.sin(Math.PI * k) * this.onward);
      this.rot.premultiply(q0.setFromAxisAngle(Vw.dir(1, 0, 0, b), -0.4 * (1 - k) ** 2));
    }

    for (let i = 0; i < 2; i++) {
      const g = this.grips[i], s = L.hands[i].side, x = s ? 1 : -1;
      if (into[i] < 1) {
        const B = L.hands[i].beside, u = into[i];
        g.q.slerpQuaternions(B.q, bq.copy(g.q), u);
        g.at.lerpVectors(B.at, bat.copy(g.at), u).addScaledVector(L.hands[i].away, 0.02 * Math.sin(Math.PI * u));
      }
      g.wq.multiplyQuaternions(this.rot, g.q);
      g.wrist.copy(g.at).applyQuaternion(this.rot).add(this.pos);
      if (reach[i] < 1) {
        const u = reach[i];
        c.copy(g.at).applyQuaternion(this.meetQ).add(this.meet);
        a.copy(g.start).applyQuaternion(C.q).add(f.eye);
        g.wrist.lerpVectors(a, c, u);
        g.wrist.addScaledVector(C.dir(x, 0.3, 0, d), Math.sin(Math.PI * u) * 0.015);
        q0.multiplyQuaternions(C.q, g.startQ);
        q1.multiplyQuaternions(this.meetQ, g.q);
        g.wq.slerpQuaternions(q0, q1, glide(0, 0.6, u));
        this.keepOff(g, x, C, u * 0.8, dt);
      } else if (into[i] < 1) this.keepOff(g, x, C, 0.8 + 0.2 * into[i], dt);
      else if (k > 0.05) this.guard.keep(f, s, L.hull, this.pos, this.rot, g.wrist, g.wq, d.copy(L.hands[i].away).applyQuaternion(this.rot), g.pose, root);
    }
  }
}
