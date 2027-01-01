
import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { Spring, TAU, clamp, damp, lerp, ramp, wrap } from './kit.ts';
import { noise, type Stride } from './motion.ts';

interface Stroke {
  x: number; y: number; z: number;
  swing: number; reach: number;
  bend: number; give: number;
  lean: number; sweep: number;
  draw: number;
  bow: number;
  roll: number; twist: number;
  flex: number; droop: number;
  slack: number;
  dwell: number;
}

const WALK: Stroke = { x: 0.53, y: -0.465, z: 0.56, swing: 0.5, reach: 0.5, bend: 1.3, give: 0.25, lean: 0.4, sweep: 0.25, draw: 0.03, bow: 0.04, roll: 0.95, twist: 0.1, flex: 0.12, droop: 0.12, slack: 0.75, dwell: -0.1 };
const RUN: Stroke = { x: 0.4, y: -0.345, z: 0.52, swing: 0.65, reach: 0.36, bend: 1.62, give: 0.34, lean: 0.05, sweep: -0.12, draw: 0.05, bow: 0.06, roll: 0.55, twist: 0.2, flex: 0.05, droop: 0.05, slack: 0.7, dwell: 0.15 };
const DASH: Stroke = { x: 0.395, y: -0.322, z: 0.52, swing: 0.7, reach: 0.42, bend: 1.68, give: 0.38, lean: 0.05, sweep: -0.14, draw: 0.06, bow: 0.07, roll: 0.5, twist: 0.25, flex: 0.05, droop: 0.05, slack: 0.7, dwell: 0.1 };

const KEYS = Object.keys(WALK) as (keyof Stroke)[];
const V = () => new THREE.Vector3();
const u = V(), l = V(), inw = V(), dn = V(), th = V();
const K: Stroke = { ...WALK };

const along = (a: number, o: number, out: THREE.Vector3) => { const c = Math.cos(o); return out.set(Math.sin(o), -Math.cos(a) * c, Math.sin(a) * c); };

const wave = (p: number, dwell: number) => Math.cos(p - dwell * Math.sin(p));

const wander = (n: number, k: number) => 0.7 * Math.sin(n * (1.4 + k * 0.31) + k * 1.7) + 0.3 * Math.sin(n * (0.67 + k * 0.23) + k * 2.9 + 1);

export class Swung {
  wrist = V(); fore = V(); palm = V();
  flex = 0; dev = 0;
  shape: Shape = 'hang'; shape2: Shape = 'flat'; mix = 0;
  curl = new Float32Array(5);
}

class Arm {
  hand = new Spring(); side = new Spring();
  live = false;
  joined = 1;
}

export class Swing {
  readonly out = new Swung();
  on = 0;
  private lift = 0;
  run = 0;
  private arms = [new Arm(), new Arm()];
  private count = 0; private last = 0; private clock = 0; private dt = 0;
  private full = 0;
  private rise = 1;
  private aloft = 0;

  reset(st: Stride) {
    this.on = this.full = this.lift = st.walk; this.rise = 1; this.run = ramp(0.1, 0.8, st.run);
    this.aloft = 0; this.count = 0; this.last = st.phase; this.clock = 0;
    for (const a of this.arms) { a.live = false; a.joined = this.lift > 0 ? 1 : 0; }
  }

  update(dt: number, st: Stride, speed: number, straight: number) {
    this.dt = dt; this.clock += dt;
    this.count += Math.abs(wrap(st.phase - this.last)) / TAU; this.last = st.phase;
    this.aloft += ((st.air > 0.5 ? 1 : 0) - this.aloft) * damp(st.air > 0.5 ? 8 : 5, dt);
    if (st.air > 0.5) return;
    const go = ramp(0.3, 1.1, speed), r = ramp(0.1, 0.8, st.run);
    this.on = clamp(this.on + (go > 0.2 ? dt / 0.12 : this.lift <= 0 ? -dt / 0.4 : 0), 0, 1);
    if (this.lift <= 0) this.rise = 0.3; else if (this.lift >= 1) this.rise = 1; else if (go <= 0.2) this.rise += (1 - this.rise) * damp(8, dt);
    if (go > 0.2) { if (this.on > 0.8) this.lift = Math.min(1, this.lift + dt / 0.5); }
    else this.lift = Math.max(0, this.lift - dt / lerp(0.45, 0.6, this.run));
    if (go > 0.2) this.full += (go * lerp(0.6, 1, straight) - this.full) * damp(4, dt);
    else if (this.lift <= 0) this.full = 0;
    if (r > this.run) this.run = r;
    else if (go > 0.2) this.run += (r - this.run) * damp(3.5, dt);
    else if (this.lift <= 0) this.run = r;
  }

  pose(s: number, st: Stride, U: number, F: number, hush: number, wide: number, fit: number, down = 0) {
    const A = this.arms[s], o = this.out, run = this.run, n = this.count + (s ? 0 : 0.5);
    for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; K[k] = lerp(WALK[k], lerp(RUN[k], DASH[k], st.dash), run); }

    const v1 = noise(n * 1.3, s + 101), v2 = noise(n * 1.1, s + 113), v3 = noise(n * 1.2, s + 127), v4 = noise(n * 0.9, s + 131);
    const free = (1 - run) * (1 - down), m = this.count + s * 1.3;
    const drift = wander(m, 0) * free, curve = wander(m, 1) * free, tilt = wander(m, 2) * free, hold = wander(m, 3) * free;
    const ph = st.phase + (s ? 0 : Math.PI) + v2 * 0.12 + wander(this.count, 4) * 0.36 * free + (s ? 0.07 : -0.07) * wander(this.count, 5) * free;
    const sw = wave(ph, K.dwell), late = wave(ph - 0.6, K.dwell), vel = -Math.sin(ph);
    const amp = lerp(0.8, 1, this.full) * hush * (1 + v1 * lerp(0.12, 0.04, free)) * (1 - 0.6 * this.aloft);

    const size = (U + F) / 0.538;
    const swing0 = K.swing, bend0 = K.bend + v4 * lerp(0.06, 0.02, free), lean0 = K.lean + v3 * 0.07 + tilt * 0.17;
    along(swing0, 0, u); along(swing0 + bend0, lean0, l);
    o.wrist.set(K.x * size * wide + v2 * 0.015 + drift * 0.05 * size, K.y * size * fit + v1 * lerp(0.006, 0.003, free), K.z * size).addScaledVector(u, -U).addScaledVector(l, -F);

    const rest = (1 - Math.min(amp, 1)) * lerp(0.15, 0.5, run);
    const back = (1 - sw) * 0.5 * amp + rest, open = (1 - late) * 0.5 * amp + rest;
    const swing = swing0 - K.reach * back, a = swing + bend0 - K.give * open;
    const lean = lean0 - K.sweep * (1 + v4 * 0.5 + curve * 0.9) * open + K.bow * (1 + tilt * 1.3) * vel * amp;
    along(swing, 0, u); along(a, lean, l);
    o.wrist.addScaledVector(u, U).addScaledVector(l, F);
    const front = 1 - Math.min(1, back);
    o.wrist.x += K.draw * (1 + v3 * 0.4 + curve * 1.1) * (1 - front * front) * size;
    if (this.aloft > 0.001) o.wrist.y += this.aloft * (0.02 + 0.012 * Math.sin(this.clock * 7 + s * 2)) * size;
    if (this.lift <= 0) A.joined = 0;
    else if (A.joined > 0 || (vel > 0 && sw < -0.5 && this.lift > 0.1)) A.joined = Math.min(1, A.joined + this.dt / 0.2);
    const low = 1 - ramp(0, 1, this.lift), held = (1 - ramp(0, 1, A.joined)) * (1 - run);
    o.wrist.y -= (low * lerp(0.16, 0.24, run) * lerp(this.rise, 1, run) + held * 0.2) * size; o.wrist.z -= low * 0.06 * size;
    o.fore.copy(l);

    dn.set(0, Math.cos(a + Math.PI / 2), -Math.sin(a + Math.PI / 2));
    dn.addScaledVector(l, -dn.dot(l)).normalize();
    inw.crossVectors(dn, l);
    const roll = lerp(K.roll + K.twist * late * amp + v3 * 0.08, 0.3, down * (1 - run));
    o.palm.copy(inw).multiplyScalar(Math.cos(roll)).addScaledVector(dn, Math.sin(roll)).normalize();
    th.crossVectors(o.palm, l);

    if (!A.live) { A.hand.reset(a); A.side.reset(lean); A.live = true; }
    const w = lerp(14, 22, run);
    A.hand.step(a, w, 0.5, this.dt); A.side.step(lean, w, 0.5, this.dt);
    const up = clamp((A.hand.x - a) * 0.8, -0.14, 0.06) * K.slack, out = clamp((A.side.x - lean) * 1.0, -0.15, 0.15) * K.slack;
    u.copy(dn).multiplyScalar(-up); u.x += out;
    o.flex = K.flex + v1 * lerp(0.02, 0.05, run) + u.dot(o.palm);
    o.dev = clamp(-K.droop + u.dot(th), -0.3, 0.08);

    this.fingers(s, st.fist, ph, amp, v1, v2, hold, free);
    if (st.fist < 0.5) o.wrist.y += (o.curl[1] - 0.13) * 0.04 * free * size;
    return o;
  }

  private fingers(s: number, fist: number, ph: number, amp: number, v1: number, v2: number, hold: number, free: number) {
    const o = this.out, q = o.curl, t = this.clock;
    if (fist < 0.5) {
      const shut = ramp(0.05, 0.5, fist);
      o.shape = 'hang';
      if (shut > 0.1) { o.shape2 = 'fist'; o.mix = shut * 0.6; } else { o.shape2 = 'flat'; o.mix = 0.3 + 0.08 * v2; }
      const wave = Math.sin(ph - 0.3) * 0.07 * amp + v1 * 0.04 * (1 - free) + hold * 0.08;
      for (let i = 0; i < 4; i++) q[i] = 0.12 + i * 0.01 + wave + 0.015 * Math.sin(ph - 0.6 - i * 0.4) * amp;
      q[4] = 0.05 + hold * 0.08 + 0.1 * Math.sin(ph - 1.0) * amp + noise(t * 0.8, s + 170) * 0.08;
    } else {
      o.shape = 'fist'; o.shape2 = 'loose'; o.mix = clamp(0.3 + 0.3 * Math.cos(ph - 0.4), 0, 1);
      q[0] = 0;
      for (let i = 1; i < 4; i++) q[i] = -(0.12 + i * 0.08) * clamp(0.5 + 0.5 * Math.cos(ph - 1.2 - i * 0.4) + 0.3 * v2, 0, 1.2);
      q[4] = -0.06 * (0.5 + 0.5 * Math.cos(ph - 2)) * (0.6 + 0.4 * v1);
    }
  }
}
