import type { MeleeMove } from '../../../player/api.ts';
import { Theirs } from './clear.ts';
import { Spring, bump, clamp, damp, mix, pose, ramp, side, toward, type Key, type Pose } from '../gait/kit.ts';



export const GUARD: Key = [0.135, -0.165, 0.43, 0, 0, 0.57, -1, -0.15, 0.05, -0.06, 1, 0.3];
export const LEAD: Key = [0.09, -0.105, 0.5, 0, 0, 0.65, -0.45, -0.9, 0.35, -0.42, 1, 0.55];
const BLOCK: Key = [0.1, -0.12, 0.44, -0.02, 0, 0.62, -0.95, -0.3, 0.25, -0.08, 1, 0.3];
const BLOCK_LEAD: Key = [0.065, -0.085, 0.47, -0.02, 0, 0.64, -0.55, -0.8, 0.45, -0.32, 1, 0.35];
const TUCK: Key = [0.13, -0.16, 0.44, 0, 0, 0.58, -0.8, -0.6, 0.2, -0.15, 1, 0.35];
const UNDER: Key = [0.13, -0.185, 0.44, 0, 0, 0.58, -0.8, -0.6, 0.2, -0.25, 1, 0.4];
const REEL: Key = [0.175, -0.16, 0.46, 0.02, 0, 0.66, -0.85, -0.45, 0.2, -0.05, 1, 0.5];
const GUT: Key = [0.11, -0.23, 0.44, 0, -0.03, 0.62, -0.7, -0.3, -0.5, -0.6, 0.7, 0.5];
const BROKEN: Key = [0.3, -0.18, 0.45, 0.03, 0, 0.74, -0.8, -0.4, 0.3, 0.35, 0.9, 0.45];
const SLIP: Key = [0.12, -0.16, 0.44, 0, 0, 0.6, -0.8, -0.6, 0.2, -0.15, 1, 0.4];

interface Path {
  load: Key; via: Key; hit: Key; on: Key;
  aim: number;
  duck?: number;
  off?: readonly [number, number];
  pull: number;
  home: readonly [number, number];
  back: number;
  draw?: readonly [number, number, number];
}

const STRAIGHT: Path = {
  load: [0.13, -0.13, 0.44, 0, 0, 0.58, -0.85, -0.5, 0.1, -0.15, 1, 0.45],
  via: [0.135, -0.085, 0.51, -0.02, 0, 0.68, -0.6, -0.8, 0, -0.22, 0.85, 0.8],
  hit: [0.06, -0.1, 0.56, -0.04, 0, 0.78, -0.4, -1, 0, -0.28, 0.6, 1],
  on: [0.06, -0.102, 0.555, -0.04, 0, 0.78, -0.4, -1, 0, -0.28, 0.6, 1], aim: 0.85, pull: 0.8, home: [0, -0.03], back: 0.12, draw: [0.02, -0.025, -0.04],
};
const CROSS: Path = {
  load: [0.16, -0.165, 0.38, 0, 0, 0.56, -0.9, -0.4, 0.1, -0.15, 1, 0.4],
  via: [0.15, -0.09, 0.48, -0.02, 0, 0.68, -0.6, -0.8, 0, -0.25, 0.85, 0.8],
  hit: [0.05, -0.1, 0.56, -0.05, 0, 0.79, -0.4, -1, 0, -0.32, 0.6, 1],
  on: [0.05, -0.102, 0.555, -0.05, 0, 0.79, -0.4, -1, 0, -0.32, 0.6, 1], aim: 0.85, duck: 0.015, pull: 1.3, home: [0, -0.035], back: 0.13, draw: [0.025, -0.03, -0.045],
};
const HOOK: Path = {
  load: [0.205, -0.14, 0.435, 0.01, 0, 0.6, -0.6, -0.8, 0, -0.3, 0.8, 0.6],
  via: [0.19, -0.095, 0.51, 0, 0, 0.66, -0.3, -1, -0.1, -0.5, 0.7, 0.65],
  hit: [0.06, -0.1, 0.53, -0.03, 0, 0.7, -0.2, -1, -0.2, -0.55, 0.8, 0.68],
  on: [0.045, -0.105, 0.525, -0.03, 0, 0.7, -0.2, -1, -0.2, -0.57, 0.8, 0.66], aim: 0.75, off: [0.02, -0.015], duck: 0.035, pull: 1.2, home: [0.01, -0.04], back: 0.14,
};
const BODY: Path = {
  load: [0.19, -0.2, 0.43, 0.01, -0.02, 0.6, -0.8, -0.5, 0, -0.3, 0.8, 0.7],
  via: [0.18, -0.18, 0.51, 0, -0.01, 0.68, -0.8, -0.4, -0.2, -0.45, 0.65, 0.9],
  hit: [0.06, -0.16, 0.54, -0.03, 0, 0.76, -0.9, -0.4, -0.2, -0.5, 0.65, 1],
  on: [0.05, -0.16, 0.535, -0.03, 0, 0.76, -0.9, -0.4, -0.2, -0.5, 0.65, 1], aim: 0.5, pull: 1, home: [0.01, -0.03], back: 0.14,
};
const UPPER: Path = {
  load: [0.16, -0.23, 0.42, 0.01, -0.03, 0.6, -1, 0.1, -0.2, -0.2, 0.8, 0.7],
  via: [0.13, -0.19, 0.51, -0.01, -0.02, 0.68, -0.95, 0, -0.35, -0.2, 0.9, 0.6],
  hit: [0.07, -0.1, 0.53, -0.03, 0, 0.74, -0.9, 0, -0.4, -0.2, 1, 0.5],
  on: [0.065, -0.085, 0.525, -0.03, 0, 0.74, -0.9, 0, -0.4, -0.2, 1, 0.48], aim: 0.8, off: [0.01, 0.01], pull: 1.3, home: [0, -0.09], back: 0.16,
};
const OVER: Path = {
  load: [0.165, -0.1, 0.42, 0.01, 0, 0.6, -0.5, -0.9, 0, -0.2, 1, 0.5],
  via: [0.14, -0.04, 0.5, -0.01, 0, 0.7, -0.35, -1, -0.1, -0.35, 0.8, 0.75],
  hit: [0.07, -0.11, 0.55, -0.04, 0, 0.78, -0.3, -1, -0.2, -0.45, 0.6, 1],
  on: [0.05, -0.13, 0.54, -0.04, 0, 0.78, -0.3, -1, -0.2, -0.48, 0.6, 1], aim: 0.75, pull: 1.4, home: [0.01, -0.04], back: 0.16,
};
const HAY: Path = {
  load: [0.2, -0.11, 0.43, 0.02, 0, 0.62, -0.6, -0.8, 0, -0.25, 0.9, 0.6],
  via: [0.19, -0.07, 0.52, 0, 0, 0.7, -0.35, -1, -0.2, -0.45, 0.75, 0.7],
  hit: [0.07, -0.11, 0.55, -0.04, 0, 0.77, -0.25, -1, -0.25, -0.55, 0.7, 0.85],
  on: [0.03, -0.125, 0.535, -0.04, 0, 0.77, -0.2, -1, -0.3, -0.6, 0.7, 0.8], aim: 0.7, duck: 0.03, pull: 1.6, home: [0.02, -0.045], back: 0.18,
};
export const PATHS: Record<MeleeMove, Path> = { jab: STRAIGHT, cross: CROSS, hook: HOOK, body: BODY, uppercut: UPPER, overhand: OVER, haymaker: HAY };

export interface Blow {
  key: object; move: MeleeMove; hand: number;
  t: number; windup: number; impact: number; total: number;
  aim: { x: number; y: number; z: number } | null;
  went: 'whiff' | 'blocked' | null;
}
export interface Stance {
  up: boolean; block: boolean; blow: Blow | null;
  dodge: number; way: number;
  hurt: number; push: number; broke: boolean;
  weary: number; vx: number; vz: number;
}
export const stance = (): Stance => ({ up: false, block: false, blow: null, dodge: -1, way: 0, hurt: -1, push: 0, broke: false, weary: 0, vx: 0, vz: 0 });

const RISE = 0.26, FALL = 0.38, LINGER = 0.5;
const EASE = 0.08;
const TOUCH = 0.03;
const STRIKE = 0.1;

const out = (u: number) => { const v = 1 - clamp(u, 0, 1); return 1 - v * v * v; };

export class Fists {
  readonly arms: [Pose, Pose] = [pose(LEAD), pose(GUARD)];
  shown = 0;
  raise = [0, 0];
  slow = 1;
  private linger = 0;
  loose = [0, 0];
  clench = [0, 0];
  spin = 0;
  heavy = false; gut = false; force = 0.5;
  readonly theirs = new Theirs();
  private away = [new Float64Array(2), new Float64Array(2)];
  private reel = new Spring();
  private guard = 0; private clock = 0; private stride = 0; private going = 0; private lagX = 0; private lagZ = 0; private trail = 0;
  private jolt = new Spring(); private joltX = 0; private snap = new Spring(); private brace = 0; private bracing = 0;
  private settle = [new Spring(), new Spring()];
  private of: object | null = null; private kind = 0; private fade = 1; private since = 0; private homed = false;
  private off: [Pose, Pose] = [pose(), pose()];
  private last: [Pose, Pose] = [pose(LEAD), pose(GUARD)];
  private g = pose(); private base = pose(); private hit = pose(); private on = pose(); private load = pose();
  private dodge = 0; private dodgeWay = 0; private hurt = 0; private push = 0; private broke = false;

  reset() {
    this.raise[0] = this.raise[1] = this.linger = 0;
    this.shown = this.guard = this.going = this.lagX = this.lagZ = this.trail = this.brace = this.bracing = this.dodge = this.hurt = 0;
    this.jolt.reset(); this.snap.reset(); this.reel.reset(); this.away[0].fill(0); this.away[1].fill(0); this.of = null; this.kind = 0; this.fade = 1; this.since = 0;
    for (let i = 0; i < 2; i++) { this.loose[i] = this.clench[i] = 0; this.settle[i].reset(); }
  }
  knock(k: number, x = 0) { this.jolt.v += 1.2 + 1.4 * k; this.joltX = x; }
  warn(seconds: number) { this.bracing = seconds; }

  update(dt: number, s: Stance) {
    const fresh = this.shown <= 0, b0 = s.blow;
    if (b0) this.linger = LINGER; else if (s.up) this.linger = 0; else this.linger -= dt;
    const want = s.up || b0 || (!fresh && (s.hurt >= 0 || s.dodge >= 0 || this.linger > 0)) ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      let r = this.raise[i];
      if (want) {
        const span = b0 ? (b0.hand === i ? clamp(b0.impact * 0.85, 0.08, 0.16) : 0.2) : RISE * this.slow;
        if (i === 0 || b0 || this.raise[0] > 0.15 || r > 0) r = Math.min(1, r + dt / span);
      } else if (i === 1 || this.raise[1] < 0.85 || r < 1) r = Math.max(0, r - dt / (FALL * this.slow));
      this.raise[i] = r;
    }
    this.shown = Math.max(this.raise[0], this.raise[1]);
    if (this.shown <= 0) { if (!want) this.reset(); return; }
    this.clock += dt;
    this.guard += ((s.block ? 1 : 0) - this.guard) * damp(s.block ? 24 : 12, dt);
    this.bracing -= dt;
    this.brace += ((this.bracing > 0 ? 1 : 0) - this.brace) * damp(10, dt);
    this.jolt.step(0, 30, 0.5, dt); this.snap.step(0, 45, 0.6, dt);
    const sp = Math.hypot(s.vx, s.vz);
    this.going += (ramp(0.3, 1.5, sp) - this.going) * damp(8, dt);
    this.stride += dt * (4 + sp * 3);
    this.lagX += (clamp(s.vx, -3, 3) - this.lagX) * damp(8, dt); this.lagZ += (clamp(s.vz, -3, 3) - this.lagZ) * damp(8, dt);
    this.trail += (clamp(this.spin, -4, 4) - this.trail) * damp(10, dt);

    if (s.dodge >= 0) { this.dodge = bump(s.dodge); this.dodgeWay = s.way; } else this.dodge -= this.dodge * damp(14, dt);
    let rocked = 0;
    if (s.hurt >= 0) { rocked = 1 - ramp(0.4, 1, s.hurt); this.push = s.push; this.broke = s.broke; }
    this.hurt = clamp(this.reel.step(rocked, rocked > this.hurt ? 20 : 11, 1, dt), 0, 1);

    const b = s.blow, key = b?.key ?? null, changed = key !== this.of;
    this.of = key;
    if (changed) { this.fade = fresh ? 1 : 0; if (b) { this.kind = 0; this.since = 0; this.homed = false; } }
    if (b && b.t >= b.impact - 1e-4) {
      if (!this.kind) { this.kind = 1; this.since = Math.max(0, b.t - b.impact); if (b.went !== 'whiff') this.snap.v += this.heavy ? 1 : 0.6; }
      else this.since = Math.max(this.since + dt * (b.t - b.impact < this.since + dt * 0.5 ? 0.7 : 1), b.t - b.impact);
    }
    const span = b ? clamp(b.impact * 0.5, 0.03, EASE) : EASE * 1.5;
    this.fade = Math.min(1, this.fade + dt / span);
    const left = this.fade < 1 ? 1 - ramp(0, 1, this.fade) : 0;
    for (let i = 0; i < 2; i++) {
      this.settle[i].step(0, 22, 0.45, dt);
      const g = this.rest(i, s), a = this.arms[i], l = this.last[i], o = this.off[i];
      const hard = b ? this.strike(i, b, g) : 0;
      this.clear(i, g, dt, b && b.hand === i ? (this.kind ? ramp(0.05, 0.45, 1 - hard) : 0) : 1);
      if (changed && !fresh) for (let c = 0; c < 12; c++) o[c] = l[c] - g[c];
      for (let c = 0; c < 12; c++) a[c] = l[c] = g[c] + o[c] * left;
      const open = this.broke ? this.hurt * 0.5 : this.hurt * 0.15 * (0.5 + this.force);
      const ease = b ? 0 : (i ? 0.2 : 0.3) * bump(((this.clock + i * 1.3) % 2.6) / 1.1) * (1 - this.guard) * (1 - this.brace);
      if (b && b.hand === i && hard > 0.5) this.loose[i] = 0;
      else this.loose[i] += (Math.max(open, ease) - this.loose[i]) * damp(18, dt);
      const tight = Math.max(hard, this.guard, this.brace * 0.6);
      if (b && b.hand === i && hard > 0.5) this.clench[i] = 1;
      else this.clench[i] += (tight - this.clench[i]) * damp(25, dt);
    }
  }

  private rest(i: number, s: Stance) {
    const g = mix(this.g, i ? GUARD : LEAD, i ? BLOCK : BLOCK_LEAD, this.guard), k = side(i), t = this.clock;
    const breath = 1 + s.weary * 1.4, free = 1 - this.guard * 0.65;
    const beat = t * 5.6 - i * 0.9, sway = Math.sin(t * 2.8) * 0.8 + Math.sin(t * 1.1 + 1) * 0.3, amp = (i ? 0.75 : 1.2) * free * breath;
    g[1] += (Math.sin(beat) * 0.014 + Math.sin(t * 1.9 + i) * 0.006) * amp - s.weary * 0.035 * free;
    g[0] += k * sway * 0.014 * free + Math.sin(t * 1.3 + i * 2) * 0.005 * free;
    g[2] += (Math.sin(t * 2.8 + i * 1.7) * 0.012 + Math.sin(t * 1.7 + i * 4) * 0.005) * amp;
    g[9] += (Math.sin(beat * 0.5 + i) * 0.07 + Math.sin(t * 1.6 + i * 5) * 0.04) * free;
    g[7] += (Math.sin(t * 2.1 + i * 3) * 0.18 + Math.sin(t * 3.3 + i) * 0.06) * free;
    g[11] += Math.sin(beat - 0.8) * 0.06 * amp;
    if (!i) {
      const u = ((t + 1.1) % 2.9) / 0.4, feint = bump(u) * free * (1 - this.brace);
      g[2] += 0.03 * feint; g[1] += 0.012 * feint; g[0] -= 0.01 * feint; g[7] -= 0.25 * feint;
    } else {
      const set = bump(((t + 0.3) % 3.4) / 0.6) * free * (1 - this.brace);
      g[1] += 0.015 * set; g[0] -= 0.01 * set; g[7] += 0.2 * set;
    }
    g[1] += Math.sin(this.stride * 2 + i) * 0.01 * this.going;
    g[0] -= k * this.lagX * 0.009; g[2] -= this.lagZ * 0.007;
    g[0] += k * this.trail * 0.008;
    g[1] += this.settle[i].x; g[2] += this.settle[i].x * 0.6;
    toward(g, TUCK, this.brace * 0.35 * (1 - this.guard));
    const j = this.jolt.x;
    g[2] -= j; g[1] -= j * 0.25; g[0] += k * this.joltX * j * 0.5 + j * 0.3; g[11] -= j * 3;
    if (this.dodge > 0.001) {
      const d = this.dodge, w = this.dodgeWay;
      toward(g, SLIP, d * 0.5);
      g[1] -= 0.045 * d; g[0] -= k * w * 0.055 * d; g[2] += (w ? 0 : 0.05) * d;
      g[9] -= k * w * 0.35 * d;
      if (w * k > 0) g[1] -= 0.025 * d;
    }
    if (this.hurt > 0.001) {
      const h = this.hurt;
      toward(g, this.broke ? BROKEN : this.gut ? GUT : REEL, h * (this.broke ? 1 : 0.65 + 0.35 * this.force));
      g[0] += k * this.push * 0.06 * h; g[2] -= 0.015 * h * (this.broke ? 0 : 1);
      g[1] += (i ? 0.025 : -0.02) * h; g[9] += k * this.push * 0.3 * h; g[7] += 0.3 * h;
    }
    return g;
  }

  private clear(i: number, g: Pose, dt: number, w: number) {
    const a = this.away[i], T = this.theirs, k = side(i);
    T.find(k * g[0], g[1], g[2]);
    const tx = T.dx * k * w, ty = T.dy * w, r = damp(Math.abs(ty) > Math.abs(a[1]) ? 40 : 7, dt);
    a[0] += (tx - a[0]) * r; a[1] += (ty - a[1]) * r;
    g[0] += a[0] * g[2] * w;
    g[1] = Math.max(g[1] + a[1] * g[2] * w, Math.min(g[1], -0.48 * g[2]));
  }

  private strike(i: number, b: Blow, g: Pose) {
    const P = PATHS[b.move] ?? STRAIGHT, I = Math.max(0.04, b.impact), after = Math.max(0.12, b.total - I);
    const W = clamp(Math.max(b.windup, I * 0.4, I - STRIKE), Math.min(0.02, I * 0.4), I * 0.7);
    const back = Math.min(P.back * (this.heavy ? 1.1 : 1), after * 0.8), t = this.kind ? this.since : 0;
    if (i !== b.hand) {
      const e = this.kind ? 1 - ramp(TOUCH, TOUCH + back * 1.2, t) : ramp(0, I, b.t);
      const low = this.kind ? 1 - ramp(0.12, 0.12 + Math.max(0.12, Math.min(0.2, after - 0.14)), t) : ramp(0, I * 0.9, b.t);
      toward(g, UNDER, low * 0.85);
      g[2] -= 0.01 * P.pull * e; g[1] -= (P.duck ?? 0) * low;
      return e * 0.7;
    }
    const base = this.base, hit = this.hit, on = this.on, load = this.load;
    base.set(g); hit.set(P.hit); on.set(P.on); load.set(P.load);
    if (P.draw) for (let c = 0; c < 3; c++) load[c] = base[c] + P.draw[c];
    if (b.aim && b.aim.z > 0.2) {
      const z = P.hit[2], x = side(i) * b.aim.x * (z / b.aim.z), y = b.aim.y * (z / b.aim.z);
      const ox = P.off ? P.off[0] : 0.015, oy = P.off ? P.off[1] : -0.015;
      const dx = (clamp(x + ox, -0.06, 0.14) - P.hit[0]) * P.aim, dy = (clamp(y + oy, -0.24, -0.065) - P.hit[1]) * P.aim;
      const lift = Math.max(0, dy), dz = Math.min(clamp(b.aim.z - 0.2 - z, -0.08, 0), -lift * 0.4);
      hit[0] += dx; hit[1] += dy; hit[2] += dz; on[0] += dx; on[1] += dy; on[2] += dz;
      hit[10] += lift * 5; on[10] += lift * 5; hit[11] -= lift * 3; on[11] -= lift * 3;
    }
    if (!this.kind) {
      if (b.t < W) { mix(g, base, load, out(b.t / W)); return 1; }
      const u = clamp((b.t - W) / (I - W), 0, 1), e = u * (0.35 + 0.65 * u), v = 1 - e;
      for (let c = 0; c < 12; c++) g[c] = v * v * load[c] + 2 * v * e * P.via[c] + e * e * hit[c];
      return 1;
    }
    let hold = TOUCH, len = back;
    if (b.went === 'blocked') {
      on.set(hit); on[0] += 0.07; on[1] += 0.03; on[2] -= 0.1; on[9] += 0.3;
      mix(g, hit, on, out(t / 0.06)); hold = 0.04;
    } else if (b.went === 'whiff') {
      on[2] += 0.015; on[0] -= 0.04; on[1] -= 0.02; on[9] -= 0.1;
      mix(g, hit, on, out(t / 0.08)); hold = 0.05; len = Math.min(back * 1.25, Math.max(0.1, after - hold));
    } else {
      mix(g, hit, on, out(t / 0.03));
      g[2] -= this.snap.x * 0.6; g[1] += this.snap.x * 0.25;
    }
    const u = clamp((t - hold) / len, 0, 1);
    if (u > 0) {
      const e = 0.65 * out(u) + 0.35 * ramp(0, 1, u), bow = Math.sin(Math.PI * e);
      toward(g, base, e);
      g[0] += P.home[0] * bow; g[1] = Math.max(g[1] + P.home[1] * bow, Math.min(g[1], -0.5 * g[2]));
      if (u > 0.8 && !this.homed) { this.homed = true; this.settle[i].v -= this.heavy ? 0.5 : 0.3; }
    }
    return 1 - ramp(0.3, 1, u);
  }
}
