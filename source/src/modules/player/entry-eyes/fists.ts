import type { MeleeMove } from '../melee/api.ts';
import { clamp, damp, lerp, ramp } from '../camrig/math.ts';

export type Key = readonly [ax: number, ay: number, az: number, ex: number, ey: number, ez: number, px: number, py: number, pz: number, fx: number, fy: number, fz: number];
export type Arm = Float32Array;

export const GUARD: Key = [0.15, -0.13, 0.4, 0.3, -1, -0.45, -1, -0.3, 0.45, -0.25, 1, 0.5];
export const LEAD: Key = [0.145, -0.12, 0.43, 0.3, -1, -0.5, -1, -0.3, 0.45, -0.25, 1, 0.55];
export const BLOCK: Key = [0.09, -0.08, 0.42, 0.15, -1, -0.15, -0.7, -0.1, 1, -0.15, 1, 0.3];
const LOW: Key = [0.2, -0.6, 0.36, 0.3, -1, -0.4, -1, 0, 0, -0.1, 1, 0.5];
const TUCK: Key = [0.15, -0.17, 0.37, 0.3, -1, -0.4, -1, -0.3, 0.4, -0.25, 1, 0.45];
const REEL: Key = [0.24, -0.24, 0.4, 0.4, -1, -0.4, -1, 0, 0.4, 0.2, 1, 0.5];
const BROKEN: Key = [0.32, -0.2, 0.4, 0.3, -1, -0.4, -1, 0, 0.4, 0.5, 1, 0.4];

interface Path {
  load: Key; via: Key; hit: Key; on: Key;
  aim: number;
}

const STRAIGHT: Path = {
  load: [0.16, -0.14, 0.38, 0.3, -1, -0.5, -1, -0.4, 0.2, -0.2, 0.8, 0.7],
  via: [0.11, -0.14, 0.45, 0.35, -0.55, -1, -0.8, -1, 0, -0.3, 0.45, 1],
  hit: [0.06, -0.14, 0.5, 0.35, -0.5, -1, -0.5, -1, 0, -0.45, 0.4, 1],
  on: [0.06, -0.145, 0.49, 0.35, -0.5, -1, -0.5, -1, 0, -0.45, 0.4, 1], aim: 0.5,
};
const HOOK: Path = {
  load: [0.26, -0.13, 0.4, 0.6, -0.8, -0.6, -0.6, -1, 0, -0.4, 0.5, 0.9],
  via: [0.2, -0.13, 0.47, 0.6, -0.6, -1, -0.3, -1, -0.3, -0.8, 0.3, 0.7],
  hit: [0.08, -0.14, 0.5, 0.45, -0.5, -1, -0.1, -1, -0.5, -1, 0.3, 0.5],
  on: [0.01, -0.16, 0.48, 0.45, -0.55, -1, 0, -1, -0.6, -1, 0.2, 0.3], aim: 0.45,
};
const BODY: Path = {
  load: [0.21, -0.21, 0.4, 0.5, -0.9, -0.6, -0.7, -0.8, 0, -0.3, 0.5, 1],
  via: [0.16, -0.19, 0.47, 0.7, -0.7, -0.9, -0.5, -1, 0, -0.5, 0.4, 1],
  hit: [0.07, -0.17, 0.5, 0.5, -0.5, -1, -0.3, -1, -0.2, -0.6, 0.4, 1],
  on: [0.05, -0.17, 0.49, 0.5, -0.5, -1, -0.3, -1, -0.2, -0.6, 0.4, 1], aim: 0.3,
};
const UPPER: Path = {
  load: [0.17, -0.27, 0.4, 0.3, -1, -0.5, -1, 0.3, 0.2, -0.2, 0.7, 0.8],
  via: [0.12, -0.2, 0.48, 0.3, -1, -0.2, -1, 0.1, 0.1, -0.15, 1, 0.5],
  hit: [0.07, -0.12, 0.5, 0.25, -1, -0.3, -1, 0, 0.2, -0.15, 1, 0.3],
  on: [0.06, -0.07, 0.49, 0.25, -1, -0.25, -1, -0.1, 0.2, -0.15, 1, 0.2], aim: 0.4,
};
const OVER: Path = {
  load: [0.27, -0.04, 0.4, 0.7, -0.8, -0.6, -0.5, -1, 0, -0.3, 0.6, 0.9],
  via: [0.19, -0.05, 0.47, 0.6, -0.6, -1, -0.3, -1, -0.3, -0.6, 0.2, 1],
  hit: [0.08, -0.14, 0.5, 0.45, -0.5, -1, -0.1, -1, -0.5, -0.7, -0.1, 1],
  on: [0.02, -0.19, 0.48, 0.45, -0.5, -1, 0, -0.8, -1, -0.7, -0.3, 0.8], aim: 0.4,
};
const HAY: Path = {
  load: [0.32, -0.1, 0.38, 0.6, -0.8, -0.7, -0.6, -1, 0, -0.3, 0.5, 1],
  via: [0.24, -0.1, 0.49, 0.6, -0.6, -1, -0.3, -1, -0.3, -0.7, 0.3, 1],
  hit: [0.08, -0.14, 0.5, 0.45, -0.5, -1, -0.1, -1, -0.5, -1, 0.2, 0.6],
  on: [-0.03, -0.18, 0.47, 0.45, -0.55, -1, 0, -1, -0.7, -1, 0.1, 0.2], aim: 0.4,
};
const PATHS: Record<MeleeMove, Path> = { jab: STRAIGHT, cross: STRAIGHT, hook: HOOK, body: BODY, uppercut: UPPER, overhand: OVER, haymaker: HAY };

export interface Blow {
  key: object; move: MeleeMove; hand: number;
  t: number; windup: number; impact: number; total: number;
  aim: { x: number; y: number; z: number } | null;
  went: 'whiff' | 'blocked' | null;
}

export interface Stance {
  up: boolean; block: boolean;
  blow: Blow | null;
  dodge: number; way: number;
  hurt: number; push: number; broke: boolean;
  weary: number;
  vx: number; vz: number;
}

const mix = (o: Arm, a: ArrayLike<number>, b: ArrayLike<number>, k: number) => { for (let i = 0; i < 12; i++) o[i] = a[i] + (b[i] - a[i]) * k; return o; };
const arm = (k: Key) => Float32Array.from(k);
const bump = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 1.5);

const EASE = 0.07;

export class Fists {
  readonly arms: [Arm, Arm] = [arm(LOW), arm(LOW)];
  shown = 0;
  private guard = 0; private clock = 0; private stride = 0; private going = 0;
  private jolt = 0; private joltV = 0; private joltX = 0;
  private of: object | null = null;
  private off: [Arm, Arm] = [new Float32Array(12), new Float32Array(12)];
  private fade = 1;
  private last: [Arm, Arm] = [arm(LOW), arm(LOW)];
  private base = new Float32Array(12); private goal = new Float32Array(12); private hit = new Float32Array(12); private on = new Float32Array(12);
  private lagX = 0; private lagZ = 0;

  reset() { this.shown = this.guard = this.jolt = this.joltV = this.going = this.lagX = this.lagZ = 0; this.of = null; this.fade = 1; }

  knock(k: number, x = 0) { this.joltV += 9 + 10 * k; this.joltX = x; }

  update(dt: number, s: Stance) {
    const want = s.up || s.blow ? 1 : 0, fresh = this.shown <= 0;
    this.shown = want ? Math.min(1, this.shown + dt / (s.blow ? 0.08 : 0.25)) : Math.max(0, this.shown - dt / 0.3);
    if (this.shown <= 0) { this.reset(); return; }
    this.clock += dt;
    this.guard += ((s.block ? 1 : 0) - this.guard) * damp(s.block ? 22 : 12, dt);
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.joltV += (-900 * this.jolt - 32 * this.joltV) * h; this.jolt += this.joltV * h;
    }
    const sp = Math.hypot(s.vx, s.vz);
    this.going += (ramp(0.3, 1.5, sp) - this.going) * damp(8, dt);
    this.stride += dt * (4 + sp * 3);
    this.lagX += (clamp(s.vx, -3, 3) - this.lagX) * damp(8, dt); this.lagZ += (clamp(s.vz, -3, 3) - this.lagZ) * damp(8, dt);

    const key = s.blow?.key ?? null, changed = key !== this.of;
    this.of = key;
    if (changed) this.fade = fresh ? 1 : 0;
    this.fade = Math.min(1, this.fade + dt / EASE);
    const left = this.fade < 1 ? 1 - ramp(0, 1, this.fade) : 0;
    for (let i = 0; i < 2; i++) {
      const g = this.rest(i, s), a = this.arms[i], l = this.last[i];
      if (s.blow) this.strike(i, s.blow, g);
      if (changed && !fresh) for (let c = 0; c < 12; c++) this.off[i][c] = l[c] - g[c];
      for (let c = 0; c < 12; c++) a[c] = l[c] = g[c] + this.off[i][c] * left;
      const rise = ramp(0, 1, this.shown);
      if (rise < 1) a[1] = lerp(LOW[1], a[1], rise);
    }
  }

  private rest(i: number, s: Stance) {
    const g = mix(this.goal, i ? GUARD : LEAD, BLOCK, this.guard), k = i ? 1 : -1;
    const breath = 1 + s.weary * 1.5;
    g[1] += Math.sin(this.clock * 3.2 + i * 0.9) * 0.006 * breath - s.weary * 0.04 * (1 - this.guard * 0.7);
    g[0] += Math.sin(this.clock * 1.6 + i) * 0.004;
    g[1] += Math.sin(this.stride * 2 + i) * 0.008 * this.going;
    g[0] -= k * this.lagX * 0.008; g[2] -= this.lagZ * 0.006;
    g[2] -= this.jolt * 0.16; g[1] -= this.jolt * 0.03; g[0] += k * this.joltX * this.jolt * 0.06 + this.jolt * 0.03;
    if (s.dodge >= 0) {
      const b = bump(s.dodge);
      g[1] -= 0.06 * b; g[0] -= k * s.way * 0.05 * b; g[2] += (s.way ? 0 : 0.05) * b;
    }
    if (s.hurt >= 0) {
      const b = ramp(0, 0.15, s.hurt) * (1 - ramp(0.45, 1, s.hurt));
      mix(g, g, s.broke ? BROKEN : REEL, b * (s.broke ? 1 : 0.8));
      g[0] += k * s.push * 0.08 * b;
    }
    return g;
  }

  private strike(i: number, b: Blow, g: Arm) {
    const P = PATHS[b.move] ?? STRAIGHT, I = Math.max(0.04, b.impact), after = Math.max(0.12, b.total - I);
    if (i !== b.hand) { mix(g, g, TUCK, ramp(0, I, b.t) * (1 - ramp(I, I + after * 0.8, b.t)) * 0.8); return; }
    this.base.set(g);
    this.hit.set(P.hit); this.on.set(P.on);
    if (b.aim && b.aim.z > 0.2) {
      const z = clamp(b.aim.z - 0.04, 0.48, 0.53), x = (i ? b.aim.x : -b.aim.x) * (z / b.aim.z), y = b.aim.y * (z / b.aim.z);
      const dx = (clamp(x, -0.12, 0.2) - P.hit[0]) * P.aim, dy = (clamp(y, -0.22, -0.08) - P.hit[1]) * P.aim, dz = (z - P.hit[2]) * 0.7;
      for (const a of [this.hit, this.on]) { a[0] += dx; a[1] += dy; a[2] += dz; }
    }
    const W = clamp(b.windup, 0.01, I - 0.03);
    if (b.t < W) { mix(g, this.base, P.load, ramp(0, W, b.t)); return; }
    if (b.t < I) {
      const u = (b.t - W) / (I - W), e = u * u * (1.6 - 0.6 * u), v = 1 - e;
      for (let c = 0; c < 12; c++) g[c] = v * v * P.load[c] + 2 * v * e * P.via[c] + e * e * this.hit[c];
      return;
    }
    const t = b.t - I;
    if (b.went === 'blocked') {
      const r = ramp(0, 0.08, t);
      this.on.set(this.hit); this.on[0] += 0.08; this.on[1] += 0.03; this.on[2] -= 0.14;
      mix(g, this.hit, this.on, r); mix(g, g, this.base, ramp(0.1, after * 0.95, t));
      return;
    }
    const follow = b.went === 'whiff' ? 0.14 : 0.07, hold = b.went === 'whiff' ? 0.2 : 0.05;
    if (b.went === 'whiff') { this.on[2] += 0.08; this.on[0] -= 0.06; }
    mix(g, this.hit, this.on, 1 - (1 - Math.min(1, t / follow)) ** 2);
    mix(g, g, this.base, ramp(hold, Math.max(hold + 0.1, after * 0.85), t));
  }
}
