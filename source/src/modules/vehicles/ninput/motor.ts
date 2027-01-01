import type { Chassis } from '../chassis.ts';
import type { Spec } from '../specs.ts';
import { TUNES, type Tune } from '../handling/profiles.ts';
import { clamp, driveTune, follow, mix, ramp, torque } from '../drive/tune.ts';
import { geared } from '../nheavy/gears.ts';

const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

type Band = (u: number) => number;
const middle = (p: number): Band => (u) => (u < p ? mix(-0.6, 1, smooth(u / p)) : mix(1, -1, smooth((u - p) / (1 - p))));
const shove: Band = (u) => mix(1, -1, smooth(u));
const climb: Band = (u) => mix(-0.8, 1, u * 0.5 + smooth(u) * 0.5);
const turbo: Band = (u) => mix(-0.5, 1, smooth(u / 0.35)) - 1.3 * smooth((u - 0.7) / 0.3);
const lug: Band = (u) => mix(0.3, 1, smooth(u / 0.2)) - 2 * smooth((u - 0.4) / 0.5);

interface Engine {
  band: Band;
  swing: number;
  cut: number; depth: number;
  hard: number;
  spool: number; lag: number;
  back: number;
}
const E = (band: Band, swing: number, cut: number, depth: number, hard: number, spool: number, lag: number, back = 0.12): Engine => ({ band, swing, cut, depth, hard, spool, lag, back });

const ENGINES = new Map<Tune, Engine>([
  [TUNES.sedan, E(middle(0.5), 0.12, 0.28, 0.48, 0.2, 0.2, 0)],
  [TUNES.suv, E(middle(0.4), 0.12, 0.32, 0.48, 0.15, 0.3, 0.15)],
  [TUNES.van, E(middle(0.35), 0.14, 0.36, 0.5, 0.2, 0.4, 0.22)],
  [TUNES.hatchback, E(turbo, 0.17, 0.25, 0.48, 0.4, 0.4, 0.32, 0.18)],
  [TUNES.pickup, E(shove, 0.18, 0.3, 0.55, 0.6, 0.35, -0.25)],
  [TUNES.police, E(middle(0.4), 0.15, 0.22, 0.5, 0.8, 0.3, -0.22)],
  [TUNES.taxi, E(shove, 0.15, 0.32, 0.52, 0, 0.35, 0.22)],
  [TUNES.sports, E(climb, 0.15, 0.16, 0.48, 0.7, 0.25, -0.18)],
  [TUNES.ambulance, E(lug, 0.18, 0.38, 0.55, 0.5, 0.45, 0.3, 0.16)],
  [TUNES.truck, E(lug, 0.17, 0.46, 0.56, 0.4, 0.6, 0.35, 0.14)],
  [TUNES.firetruck, E(lug, 0.16, 0.44, 0.56, 0.5, 0.5, 0.3, 0.15)],
  [TUNES.bus, E(lug, 0.18, 0.5, 0.55, 0.3, 0.6, 0.32, 0.14)],
]);

function cutting(s: number, hard: number) {
  if (s <= 0 || s >= 1) return 0;
  const low = mix(0.35, 0.2, hard), hold = 0.12 * hard;
  return s < low ? smooth(s / low) : 1 - smooth((s - low - hold) / (1 - low - hold));
}

const spread = (v: number, top: number) => clamp(Math.pow(Math.max(0, v) / top, 0.8) * 6.3, 0, 5.999);
const speedAt = (x: number, top: number) => top * Math.pow(x / 6.3, 1.25);

const N = 96;
const ROOM = 0.018;

interface Plan {
  e: Engine; top: number;
  free: Float32Array; cut: Float32Array;
  len: number[];
}
const plans = new Map<Tune, Map<string, Plan>>();

function plan(e: Engine, s: Spec, u: Tune): Plan {
  let mine = plans.get(u);
  if (!mine) plans.set(u, (mine = new Map()));
  const key = `${s.top}:${s.accel}`, had = mine.get(key);
  if (had) return had;
  const accel = s.accel * driveTune(s).accel;
  const free = new Float32Array(6 * N).fill(1), cut = new Float32Array(6 * N);

  const gears = [0, 1, 2, 3, 4].map((g) => {
    const w = new Float64Array(N), at = new Float64Array(N);
    let T = 0;
    for (let i = 0; i < N; i++) {
      const a = speedAt(g + i / N, s.top), b = speedAt(g + (i + 1) / N, s.top);
      w[i] = (b - a) / (accel * torque((a + b) / 2 / s.top, u.torque));
      at[i] = T + w[i] / 2; T += w[i];
    }
    const len = g ? Math.min(e.cut, T * 0.28) : 0;
    return { w, at, T, len, c: at.map((t) => (len ? cutting(t / len, e.hard) : 0)), shape: at.map((t) => e.band(clamp((t - len * 0.5) / (T - len * 0.5), 0, 1))) };
  });

  const lay = (g: number, amp: number, delta: number, from = 1) => {
    const { w, at, T, len, c, shape } = gears[g], m = new Float64Array(N);
    const h = at.map((q) => (len ? smooth(q / (len * 0.6)) : 1));
    let k = 1;
    for (let n = 0; n < 4; n++) {
      let t = 0;
      for (let i = 0; i < N; i++) { m[i] = mix(from, k * (1 + amp * shape[i]), h[i]); t += w[i] / (m[i] * (1 - e.depth * c[i])); }
      k *= t / (T + delta);
    }
    let err = 0, lo = 0, hi = 0;
    for (let i = 0; i < N; i++) {
      m[i] = mix(from, k * (1 + amp * shape[i]), h[i]);
      err += w[i] / (m[i] * (1 - e.depth * c[i])) - w[i];
      lo = Math.min(lo, err); hi = Math.max(hi, err);
    }
    return { m, err, lo, hi };
  };

  const start = [0];
  for (const G of gears) start.push(start[start.length - 1] + G.T);
  const room = (t: number) => Math.max(0.035, ROOM * t);
  const goal = gears.map((_, g) => {
    if (!g) return 0;
    const L = lay(g, e.swing, 0), r = room(start[g]) * 0.6;
    return clamp(-(L.lo + L.hi) / 2, -r, r);
  });
  goal.push(0);
  let err = 0, last = 1;
  for (let g = 0; g < 5; g++) {
    const G = gears[g], lim = room(start[g] + G.T / 2) * 1.5;
    let amp = e.swing * (g ? 1 : 0.4), L = lay(g, amp, goal[g + 1] - err, last);
    for (let n = 0; n < 10 && Math.max(Math.abs(err + L.lo), Math.abs(err + L.hi)) > lim; n++) L = lay(g, (amp *= 0.88), goal[g + 1] - err, last);
    for (let i = 0; i < N; i++) { free[g * N + i] = L.m[i]; cut[g * N + i] = G.c[i]; }
    err += L.err; last = L.m[N - 1];
  }
  for (let i = 0; i < N / 8; i++) free[5 * N + i] = mix(last, 1, smooth(i / (N / 8)));
  const P = { e, top: s.top, free, cut, len: [...gears.map((G) => G.len), 0] };
  mine.set(key, P);
  return P;
}

export class Motor {
  now = 1;
  shifting = 0;
  nod = 0;
  private readonly P: Plan | null;
  private readonly plain: { u: Tune; top: number } | null;
  private gear = -1;
  private since = 9;
  private charge = 0;
  private owed = 0;
  private pay = 0;
  private off = 0;
  private seen = 0;
  private straight = 1;

  constructor(s: Spec, u: Tune) {
    const e = s.two ? undefined : ENGINES.get(u), bendy = s.joint !== undefined;
    this.P = e && !bendy ? plan(e, s, u) : null;
    this.plain = e && bendy ? { u, top: s.top } : null;
  }

  private reset() { this.gear = -1; this.since = 9; this.charge = this.owed = this.pay = this.off = this.shifting = this.nod = 0; this.now = this.straight = 1; }

  step(dt: number, v: number, gas: number, pull: number, electric: boolean, boosting: boolean, age: number, side: number) {
    const P = this.P;
    if (age <= this.seen) this.reset();
    this.seen = age;
    this.now = 1; this.shifting = 0;
    if (electric) return 1;
    if (!P) return this.plain && gas > 0 && !boosting ? geared(this.plain.u, v, this.plain.top) : 1;
    this.straight = follow(this.straight, 1 - ramp(side, 5, 10), 8, dt);
    const e = P.e, on = gas > 0 && !boosting && pull > 0.05;
    const x = spread(v + (on ? pull * dt * 0.5 : 0), P.top), g = Math.floor(x);

    this.since += dt;
    if (this.gear < 0 || Math.abs(g - this.gear) > 1) { this.gear = g; this.since = 9; }
    else if (g > this.gear) {
      this.gear = g; this.since = on ? 0 : 9;
      if (on && P.len[g] > 0) this.nod = mix(0.3, 0.45, e.hard) * ramp(gas, 0.6, 1) * this.straight;
    }
    else if (g < this.gear && x < this.gear - 0.2) this.gear = g;

    if (!on) {
      this.off += dt;
      if (this.off > 0.4) this.charge = Math.max(0, this.charge - dt / 1.2);
      if (this.off > 0.6) this.owed = follow(this.owed, 0, 2, dt);
      if (boosting && gas > 0) { this.charge = 1; this.owed = 0; this.since = 9; }
      this.pay = 0;
      return 1;
    }
    this.off = 0;
    const firm = ramp(gas, 0.3, 0.8) * this.straight;

    const i = Math.min(6 * N - 1, Math.floor(x * N)), len = P.len[g];
    const live = len > 0 && g === this.gear ? 1 - ramp(this.since, len * 1.4, len * 2) : 0;
    this.shifting = P.cut[i] * live * firm;
    const band = mix(1, P.free[i], firm) * (1 - e.depth * this.shifting);

    const was = this.charge;
    this.charge = Math.min(1, this.charge + dt / e.spool);
    let take = 1 - e.lag * (1 - smooth((was + this.charge) / 2)) * firm;
    if (take > 1) take = clamp(1.25 / band, 1, take);
    const ready = ramp(this.charge, 0.75, 1) * (1 - this.shifting);
    const want = this.owed > 0 ? Math.min(e.back, this.owed / (pull * 0.3)) : Math.max(-0.05, this.owed / (pull * 0.6));
    this.pay = follow(this.pay, want * ready, 20, dt);
    const most = this.owed / (pull * dt);
    const pay = most >= 0 ? clamp(this.pay, 0, most) : clamp(this.pay, most, 0);
    const t = take + pay;
    this.owed = clamp(this.owed + (1 - t) * pull * dt, -0.15 * pull, 0.15 * pull);
    return (this.now = t * band);
  }
}

export function singleSpeed(v: { gear: number; speed: number; throttle: number }, top: number) {
  v.gear = 1;
  return 0.15 + 0.5 * clamp(v.speed / top, 0, 1) + 0.2 * clamp(v.throttle, 0, 1);
}

export function nodOnShift(v: { pitchV: number }, c: Chassis) {
  const M = c.arcade?.motor;
  if (!M?.nod) return;
  const k = c.arcade!.ride.flight.k, r = Math.sqrt(1 - k.damp * k.damp);
  if (c.grounded >= 3 && !c.water) v.pitchV -= k.squat * M.nod * k.w * Math.exp((k.damp / r) * Math.acos(k.damp));
  M.nod = 0;
}
