import { Spring, TAU, bump, clamp, damp, lerp, pose, ramp, side, toward, wrap, type Key, type Pose } from './kit.ts';

type Joints = readonly [swing: number, out: number, bend: number, turn: number, roll: number, flex: number];
const SWING = 0, OUT = 1, BEND = 2, TURN = 3;

export const X = 0, Y = 1, Z = 2, EX = 3, EY = 4, EZ = 5, ROLL = 6, FLEX = 7, N = 8;

const STAND: readonly Joints[] = [[0.0, 0.2, 0.8, 0.24, 0.8, 0.1], [0.03, 0.19, 0.78, 0.24, 0.75, 0.1]];
const EASE: readonly Joints[] = [[0.2, 0.17, 0.72, 0.14, 0.8, 0.1], [0.23, 0.16, 0.7, 0.14, 0.75, 0.1]];
const STROLL = 0.13, STROLL_BEND = 0.22;
const RUN: Joints = [0.6, 0.2, 1.3, 0.25, 0.65, 0.06];
const PUMP = [0.4, 0.42], PUMP_BEND = 0.1;
const MID_RUN: Joints = [0.18, 0.36, 1.6, 0.45, 0.2, 0.02];
const LOW_RUN: Joints = [-0.2, 0.3, 1.6, 0.6, 0.5, 0.05];
const LOW_PUMP = [0.28, 0.32];
const TOP = 0.97;
const STRETCH = 2.4;

const STROKE: readonly Key[] = [
  [0.12, -0.21, 0.52, 0.8, -0.6, -0.6, -0.3, -1, 0, -0.05, 0.05, 1],
  [0.13, -0.2, 0.52, 0.9, -0.4, -0.6, 0.5, -0.85, 0, 0.25, 0, 1],
  [0.3, -0.22, 0.43, 1, -0.2, -0.6, 0.8, -0.4, -0.4, 0.55, -0.15, 1],
  [0.24, -0.27, 0.34, 1, -0.4, -0.5, -0.3, -0.5, -0.8, 0.1, -0.3, 1],
  [0.14, -0.27, 0.33, 0.8, -0.8, -0.5, -0.7, -0.5, -0.3, -0.2, 0.1, 1],
  [0.12, -0.23, 0.4, 0.8, -0.7, -0.6, -0.5, -0.9, 0, -0.08, 0.1, 1],
];
const TREAD: Key = [0.22, -0.24, 0.38, 0.9, -0.6, -0.6, -0.2, -1, 0, 0.1, 0.1, 1];

export function loop(o: Pose, keys: readonly Key[], t: number) {
  const n = keys.length, f = (((t % 1) + 1) % 1) * n, i = Math.floor(f) % n, u = f - Math.floor(f);
  const a = keys[(i + n - 1) % n], b = keys[i], c = keys[(i + 1) % n], d = keys[(i + 2) % n];
  for (let k = 0; k < 12; k++) o[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] + d[k] - 3 * c[k]) * u * u * u);
  return o;
}

export interface Gait {
  vx: number; vy: number; vz: number;
  grounded: boolean; sprint: boolean; swim: boolean; slide: boolean;
  yaw: number;
  down: number;
  phase: number;
  bobX: number; bobY: number; bobZ: number;
  clear: number; room: [number, number];
  upper: number; fore: number;
  tired: number;
}
export const gait = (): Gait => ({ vx: 0, vy: 0, vz: 0, grounded: true, sprint: false, swim: false, slide: false, yaw: 0, down: 0, phase: NaN, bobX: 0, bobY: 0, bobZ: 0, clear: 9, room: [9, 9], upper: 0.26, fore: 0.27, tired: 0 });

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
export const noise = (t: number, seed: number) => { const i = Math.floor(t), u = t - i, k = u * u * (3 - 2 * u); return lerp(hash(i + seed * 57), hash(i + 1 + seed * 57), k); };

function reachOut(c: Float64Array, j: Float64Array, upper: number, fore: number) {
  const sw = j[SWING], co = Math.cos(j[OUT]), so = Math.sin(j[OUT]);
  const ux = so, uy = -Math.cos(sw) * co, uz = Math.sin(sw) * co;
  const a = sw + j[BEND], ct = Math.cos(j[TURN] - j[OUT]);
  const lx = -Math.sin(j[TURN] - j[OUT]), ly = -Math.cos(a) * ct, lz = Math.sin(a) * ct;
  c[X] = ux * upper + lx * fore; c[Y] = uy * upper + ly * fore; c[Z] = uz * upper + lz * fore;
  c[EX] = ux; c[EY] = uy; c[EZ] = uz;
  c[ROLL] = j[4]; c[FLEX] = j[5];
}

export class Stride {
  readonly arms: [Pose, Pose] = [pose(TREAD), pose(TREAD)];
  readonly carry: [Float64Array, Float64Array] = [new Float64Array(N), new Float64Array(N)];
  readonly close = [0, 0];
  readonly curl: [Float32Array, Float32Array] = [new Float32Array(5), new Float32Array(5)];
  trail = 0;
  fist = 0;
  tucked = 0;
  midway = 0;
  private deep = 0;
  walk = 0; run = 0; dash = 0; air = 0; swim = 0; slide = 0;
  phase = 0; stroke = 0;
  private j = new Float64Array(6);
  private stretch = [-1, -3]; private stretches = 0;
  private clock = 0; private breath = 0; private aloft = 0; private strides = 0; private winded = 0;
  private yaw = 0; private fall = 0; private aside = 0; private along = 1; private tuck = [0, 0]; private since = 9; private lead = 1; private flown = 0; private landed = 9;
  private lag = new Spring(); private lift = new Spring(); private settle = new Spring(); private jolt = new Spring();
  private dip = new Spring(); private surge = new Spring(); private sway = new Spring();
  private springs = [this.lag, this.lift, this.settle, this.jolt, this.dip, this.surge, this.sway];
  private a = pose();
  private lastZ = 0; private lastX = 0;

  reset(g: Gait) {
    const sp = Math.hypot(g.vx, g.vz);
    this.walk = ramp(0.3, 1.3, sp); this.run = ramp(2.3, 3.6, sp); this.dash = g.sprint ? ramp(3.5, 6, sp) : 0;
    this.slide = this.air = this.aloft = this.fall = this.aside = this.tuck[0] = this.tuck[1] = this.trail = 0; this.since = 9; this.along = 1; this.swim = g.swim ? ramp(0.3, 1, sp) : 0;
    this.yaw = g.yaw; this.lastZ = g.vz; this.lastX = g.vx;
    if (g.phase === g.phase) this.phase = g.phase;
    for (const s of this.springs) s.reset();
    this.flown = 0; this.landed = 9; this.lead = 1; this.breath = this.winded = 0;
    this.stretch[1] = -1.2; this.stretch[0] = -2.6; this.stretches = 0;
    this.fist = this.run; this.tucked = ramp(0.15, 0.55, g.down); this.deep = ramp(0.65, 1.0, g.down); this.midway = this.tucked * (1 - this.deep);
    this.clock = (g.yaw * 7.3) % 50 + 50;
  }

  land(speed: number) { const k = clamp(speed * 0.16, 0.25, 1.6); this.dip.v -= k; this.jolt.v = Math.min(this.jolt.v + k * 4, 5); this.landed = 0; }
  jump() { this.since = 0; this.lead = this.walk > 0.5 ? (Math.cos(this.phase) < 0 ? 0 : 1) : 1 - this.lead; }
  knock(x: number, z: number, k: number) { this.sway.v += x * k; this.surge.v += z * k; this.dip.v -= k * 0.6; }

  update(dt: number, g: Gait) {
    this.clock += dt;
    const sp = Math.hypot(g.vx, g.vz);
    this.aloft = g.grounded || g.swim ? 0 : this.aloft + dt;
    const flying = this.aloft > 0.08 || (!g.grounded && !g.swim && g.vy > 1.5);
    if (!flying) {
      const w = ramp(0.3, 1.3, sp), r = ramp(2.3, 3.6, sp), d = g.sprint ? ramp(3.2, 5.5, sp) : ramp(5.5, 7, sp);
      if (w < this.walk) this.settle.v += (this.walk - w) * dt * 20 * this.run;
      this.walk += (w - this.walk) * damp(w > this.walk ? 5 : 3, dt);
      this.run += (r - this.run) * damp(r > this.run ? 6 : 3.5, dt);
      this.dash += (d - this.dash) * damp(4, dt);
      if (sp > 0.4) {
        const k = damp(8, dt);
        this.aside += (g.vx / sp - this.aside) * k; this.along += (g.vz / sp - this.along) * k;
      }
    }
    this.tucked += (ramp(0.15, 0.55, g.down) - this.tucked) * damp(12, dt); this.deep += (ramp(0.65, 1.0, g.down) - this.deep) * damp(12, dt); this.midway = this.tucked * (1 - this.deep);
    this.since += dt;
    const up = flying || (this.since < 0.25 && !g.swim);
    this.air = clamp(this.air + (up ? dt / 0.12 : -dt / 0.5), 0, 1);
    this.flown = up ? this.flown + dt : this.air > 0 ? this.flown : 0; this.landed += dt;
    this.slide += ((g.slide ? 1 : 0) - this.slide) * damp(g.slide ? 12 : 6, dt);
    this.fall += (ramp(2, -3.5, g.vy) - this.fall) * damp(6, dt);

    const own = flying ? 0 : clamp(1.6 + sp * 0.33, 1.8, 3.4) * Math.PI * dt * (g.vz < -0.3 ? -1 : 1);
    let adv = own * (sp > 0.4 ? 1 : 0.5);
    if (g.phase === g.phase && !flying) { const d = wrap(g.phase - this.phase - adv); const most = lerp(1.5, 4, ramp(0.2, 1.2, this.landed)) * dt; adv += this.walk < 0.1 ? d : clamp(d * damp(6, dt), -most, most); }
    this.phase = wrap(this.phase + adv); this.strides += adv / TAU;

    if (dt > 0) {
      const dy = wrap(g.yaw - this.yaw);
      if (Math.abs(dy) < 1) this.lag.x = clamp(this.lag.x - dy * 0.7, -0.22, 0.22);
      this.trail = this.lag.step(0, 5.5, 0.65, dt);
      if (up) { this.lift.x += (1.05 - this.lift.x) * damp(11, dt); this.lift.v = 0.3; } else { this.lift.v = Math.min(this.lift.v + dt * 6, 2); this.lift.x = Math.max(0, this.lift.x - this.lift.v * dt); }
      const az = clamp((g.vz - this.lastZ) / dt, -25, 25), ax = clamp((g.vx - this.lastX) / dt, -25, 25);
      this.surge.v -= az * dt * 0.05; this.sway.v -= ax * dt * 0.08;
      this.surge.step(0, 10, 0.5, dt); this.sway.step(clamp(-g.vx * 0.006, -0.025, 0.025), 10, 0.5, dt);
      this.dip.step(0, 13, 0.45, dt); this.jolt.step(0, 7, 0.9, dt); this.settle.step(0, 6, 0.5, dt);
      this.yaw = g.yaw; this.lastZ = g.vz; this.lastX = g.vx;
    }
    this.winded += (Math.max(g.tired, this.run * 0.6 + this.dash * 0.4) - this.winded) * damp(this.run > this.winded ? 0.8 : 0.25, dt);
    this.breath += dt * (1.9 + this.winded * 2.2);
    for (let s = 0; s < 2; s++) {
      const t = Math.max(ramp(1.1, 0.6, g.clear), ramp(1.0, 0.6, g.room[s]));
      this.tuck[s] += (t - this.tuck[s]) * damp(t > this.tuck[s] ? 6 : 3, dt);
    }

    const fist = g.swim ? 0 : ramp(0.2, 0.8, this.run) * (1 - this.slide) * (1 - 0.15 * this.air);
    this.fist += (fist - this.fist) * damp(fist > this.fist ? 6 : 3, dt);

    if (g.swim) {
      this.paddle(dt, sp, g);
      for (let s = 0; s < 2; s++) {
        const p = this.arms[s];
        p[0] -= side(s) * this.trail * 0.2; p[1] += clamp(this.dip.x, -0.09, 0.06);
      }
      return;
    }
    for (let s = 0; s < 2; s++) {
      if ((this.stretch[s] += dt) > STRETCH) this.stretch[s] = -1.5 - 1.5 * (1 + hash(++this.stretches * 7 + s));
      this.pose(s, g); this.fingers(s);
    }
  }

  private pose(s: number, g: Gait) {
    const j = this.j, t = this.clock, k = side(s);
    const ph0 = this.breath - s * 0.35, b = Math.sin(ph0 + 0.35 * Math.sin(ph0)) * (1 + this.winded * lerp(0.3, 0.8, this.run));
    const ph = this.phase + (s ? 0 : Math.PI);
    const vary = noise(this.strides, s + 3), skew = noise(this.strides * 0.8, s + 11) * 0.25;
    const sw = Math.cos(ph + skew), late = Math.cos(ph + skew - 0.6), bow = Math.sin(ph + skew);
    const tuck = this.tuck[s], air = clamp(this.lift.x, 0, 1);
    const low = this.tucked, half = this.midway, seen = half * this.run;
    const reach = lerp(0.45, 1, Math.abs(this.along)) * (this.along < 0 ? 0.8 : 1) * (1 + vary * lerp(0.3, lerp(0.15, 0.25, half), this.run)) * this.walk * (lerp(0.5, 0.9, ramp(0.1, 1.2, this.landed)) + 0.1 * ramp(1.2, 2, this.landed));
    const go = reach * (1 - tuck) * (1 - air * 0.5), run = go * this.run, stroll = go * (1 - this.run);
    const drift = noise(t * 0.35, s + 20), drift2 = noise(t * 0.27, s + 30), still = 1 - this.walk * 0.7;
    const jolt = clamp(this.jolt.x, 0, 0.4), push = clamp(this.surge.x, -0.04, 0.04) * lerp(this.walk, 2, this.run);
    const across = k * clamp(this.sway.x, -0.05, 0.05);

    const ease = ramp(0, 0.5, this.run);
    for (let i = 0; i < 6; i++) j[i] = lerp(lerp(STAND[s][i], EASE[s][i], ease * (1 - low)), lerp(RUN[i], lerp(MID_RUN[i], LOW_RUN[i], this.deep), low), this.run);

    const front = ramp(-0.6, 1, late);
    const short = ramp(0.3, 0.9, g.down) * (1 - ease), span = lerp(1, 0.55, short);
    j[SWING] += (sw > 0 ? sw * lerp(1, 0.8, ease) : sw) * lerp(STROLL, 0.26, ease) * stroll * span - (lerp(0.16, 0.08, ease) + 0.03 * short) * this.walk * (1 - this.run);
    j[BEND] += ((front - lerp(0.3, 0.4, ease)) * lerp(STROLL_BEND, 0.25, ease) * stroll + noise(this.strides, s + 70) * 0.06 * stroll) * span - 0.04 * short * this.walk;
    j[TURN] += front * lerp(0.06, 0.08, ease) * stroll;
    j[OUT] += lerp(0.06, 0.04, ease) * this.walk * (1 - this.run) + noise(this.strides, s + 80) * 0.03 * stroll;


    const stroke = lerp(lerp(LOW_PUMP[0], LOW_PUMP[1], this.dash), lerp(0.26, 0.3, this.dash) * 0.7, 1 - this.deep);
    j[SWING] += sw * lerp(lerp(PUMP[0], PUMP[1], this.dash), stroke, low) * run;
    j[BEND] += late * lerp(PUMP_BEND, lerp(0.12, 0.15, this.deep), low) * run + this.dash * 0.05;
    j[TURN] += sw * lerp(0.06, lerp(0.08, 0.1, this.deep), low) * run;
    if (seen > 0) { j[BEND] += noise(this.strides * 1.3, s + 72) * 0.07 * seen; j[OUT] += noise(this.strides * 1.1, s + 82) * 0.04 * seen; }

    j[SWING] += drift * 0.03 * still + push - clamp(this.settle.x, -0.1, 0.2) * 0.8;
    j[BEND] += b * lerp(0.03, 0.04, this.run) + drift2 * 0.03 * still;
    j[OUT] += b * 0.015 + across * 1.5;
    j[4] += drift * 0.1 + late * lerp(0.2, lerp(0.15, 0.08, half), this.run) * go;
    j[5] -= bow * lerp(0.14, lerp(0.1, 0.03, half), this.run) * go;

    if (air > 0.001) {
      const other = s === this.lead ? 0 : 1, glide = ramp(0.05, 0.6, this.flown), w = air * (other ? 0.95 : 1), sway = Math.sin(this.flown * 8 + s * 2);
      j[SWING] += w * lerp(0.98 - glide * 0.1, 0.2 - glide * 0.08, this.run);
      j[BEND] += w * (0.45 - glide * 0.06) * (1 - this.run);
      j[OUT] += air * (0.04 + glide * 0.08);
      j[4] += air * (glide * 0.3 + sway * 0.1); j[5] += air * (0.1 - glide * 0.2 + sway * 0.06);
    }
    if (this.slide > 0.001) { j[SWING] = lerp(j[SWING], s ? 0.7 : 0.3, this.slide); j[OUT] = lerp(j[OUT], 0.4, this.slide); j[BEND] = lerp(j[BEND], 0.9, this.slide); }
    j[SWING] -= jolt * 0.2; j[BEND] -= jolt * 0.35; j[5] += jolt * 0.3;
    j[SWING] -= 0.25 * tuck; j[BEND] -= 0.25 * tuck; j[OUT] -= 0.05 * tuck;
    j[BEND] = Math.max(0.25, j[BEND]); j[SWING] = Math.min(lerp(TOP, 2, this.run), j[SWING]);
    reachOut(this.carry[s], j, g.upper, g.fore);
  }

  private fingers(s: number) {
    const q = this.curl[s], t = this.clock, ph = this.phase + (s ? 0 : Math.PI), sw = Math.cos(ph - 0.7) * this.walk;
    const u = this.stretch[s] / STRETCH, spread = bump(u / 0.55), curl = bump((u - 0.4) / 0.6);
    const air = clamp(this.lift.x, 0, 1), glide = ramp(0.05, 0.55, this.flown);
    const free = Math.min(0.2, noise(t * 0.5, s + 50) * 0.25 - spread * 1.0 + curl * 0.25 - sw * 0.2 * (1 - this.run) - air * (0.1 + 0.9 * glide) + clamp(this.jolt.x, 0, 0.3) * 0.5);
    this.close[s] = clamp(lerp(free, 1, this.fist), -1, 1);
    const loose = 1 - this.fist, all = noise(t * 0.6, s * 7) * 0.08;
    for (let i = 0; i < 4; i++) {
      const wave = bump((u - 0.45 + i * 0.04) / 0.5);
      q[i] = lerp(0.08 * (0.5 + 0.5 * sw) + noise(this.strides, s + 90) * 0.04, all + i * 0.025 + wave * (0.08 + i * 0.04) + noise(t * 0.8, s * 7 + i + 1) * 0.07, loose);
    }
    q[4] = lerp(0, 0.15 + noise(t * 0.6, s + 60) * 0.08, loose);
  }

  private paddle(dt: number, sp: number, g: Gait) {
    this.swim += (ramp(0.3, 1, sp) - this.swim) * damp(4, dt);
    const rate = lerp(0.7, 1.05, ramp(1.2, 2.4, sp));
    this.stroke += dt * rate;
    if (g.phase === g.phase) this.stroke += (wrap(g.phase - this.stroke * TAU) / TAU) * damp(4, dt);
    this.stroke -= Math.floor(this.stroke);
    for (let s = 0; s < 2; s++) {
      const p = this.arms[s], a = this.clock * 3.4;
      p.set(TREAD);
      p[0] += Math.sin(a) * 0.06; p[2] += Math.sin(a * 2) * 0.015; p[1] += Math.cos(a * 2) * 0.01;
      p[6] += Math.cos(a) * 0.6; p[9] += Math.sin(a) * 0.3;
      toward(p, loop(this.a, STROKE, this.stroke), this.swim);
    }
  }
}
