import type { Steps } from '../nbridge1/steps.ts';
import { Linger } from '../bugenter/linger.ts';
import { Pace, pressed } from '../bugenter/pace.ts';
import { wrapAngle } from '../../../core/geo.ts';
import { LeastShown } from '../nprompt/earlyback.ts';
import { aside } from '../../characters/animcarin/swing.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export interface P2 { x: number; z: number }
export interface P3 { x: number; y: number; z: number }

const len = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.z - a.z);
export const pathLength = (p: readonly P2[]) => p.reduce((s, q, i) => (i ? s + len(p[i - 1], q) : 0), 0);

const FADE_IN = 0.25, FADE_OUT = 0.3, SETTLE_RATE = 2;
export const haste = (hurry: boolean) => (hurry ? 2.6 : 1);
const APPROACH = 0.5, ROUND = 1.3;
const LONG = 3;
const SEATED = 0.82;
const ACROSS = [0, 0.09, 0.18, 0.27, 0.38, 0.55, 0.77, 0.92, 1, 1, 1];
export function across(seated: number) {
  const u = clamp(seated, 0, 1) * 10, i = Math.min(9, Math.floor(u));
  return mix(ACROSS[i], ACROSS[i + 1], u - i);
}

export function roundCar(from: P2, to: P2, hw: number, hl: number): P2[][] {
  const cuts = (a: P2, b: P2) => {
    const n = Math.ceil(len(a, b) / 0.15);
    for (let i = 1; i < n; i++) if (Math.abs(mix(a.x, b.x, i / n)) < hw + 0.05 && Math.abs(mix(a.z, b.z, i / n)) < hl + 0.05) return true;
    return false;
  };
  if (!cuts(from, to)) return [[from, to]];
  const side = Math.sign(to.x) || -1, other = Math.abs(from.x) > hw ? Math.sign(from.x) : 0;
  const routes = [-1, 1].map((end) => {
    const r: P2[] = [from];
    if (other === -side) r.push({ x: other * (hw + 0.4), z: end * (hl + 0.15) }, { x: other * (hw + 0.15), z: end * (hl + 0.45) });
    r.push({ x: side * (hw + 0.15), z: end * (hl + 0.45) }, { x: side * (hw + 0.4), z: end * (hl + 0.15) });
    r.push(to);
    return r;
  });
  return routes.sort((a, b) => pathLength(a) - pathLength(b));
}

export function rounded(path: P2[], r = 0.5): P2[] {
  const out = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], c = path[i], b = path[i + 1];
    const cut = Math.min(r, len(a, c) / 2, len(c, b) / 2);
    const A = { x: mix(c.x, a.x, cut / (len(a, c) || 1)), z: mix(c.z, a.z, cut / (len(a, c) || 1)) }, B = { x: mix(c.x, b.x, cut / (len(c, b) || 1)), z: mix(c.z, b.z, cut / (len(c, b) || 1)) };
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      out.push({ x: mix(mix(A.x, c.x, t), mix(c.x, B.x, t), t), z: mix(mix(A.z, c.z, t), mix(c.z, B.z, t), t) });
    }
  }
  if (path.length > 1) out.push(path[path.length - 1]);
  return out;
}

export const approachTime = (d: number) => (d < 0.15 ? 0 : d < 1.68 ? Math.max(0.2, d / 4 + 0.08) : clamp(APPROACH + (d - 1.68) / 9, APPROACH, ROUND));

export class Climb {
  readonly entering: boolean;
  readonly seat: P3;
  length: number;
  readonly at = { x: 0, y: 0, z: 0, yaw: 0 };
  phase: 'walk' | 'clip' | 'settle' | 'done';
  anim: 'walk' | 'door' | 'idle' = 'idle';
  pace = 0;
  step = 0;
  hurry = false;
  limit?: (haste: number, len: number, time: number) => number;
  steps: Steps | null = null;
  private offset: P3;
  private clear: P2;
  private path: P2[];
  private clip: number;
  private timing: Pace;
  private linger = new Linger();
  private get stop() { return this.timing.stop; }
  private walk: number;
  private walkLen: number;
  private ground: number;
  private t = 0;
  private yaw: number;
  private shown = 0;
  private blend = 1;
  private entered = false;
  private resumed = false;
  private least = new LeastShown();
  get clock() { return this.shown; }

  constructor(o: { entering: boolean; seat: P3; door: P3; path: P2[]; clip: number; ground: number; yaw?: number; clear?: Readonly<P2>; from?: number }) {
    this.clear = o.clear ?? { x: 0, z: 0 };
    this.entering = o.entering;
    this.seat = o.seat;
    this.offset = o.door;
    this.path = o.path;
    this.ground = o.ground;
    this.clip = o.clip;
    this.timing = new Pace(o.entering, o.clip, o.entering ? SEATED : 1);
    this.length = this.timing.length;
    this.walkLen = pathLength(o.path);
    this.walk = o.entering ? approachTime(this.walkLen) : 0;
    this.yaw = o.yaw ?? 0;
    this.phase = this.walk ? 'walk' : 'clip';
    if (o.from !== undefined) {
      this.walk = this.walkLen = this.yaw = 0; this.phase = 'clip'; this.resumed = this.entered = true;
      this.shown = Math.min(this.stop, (o.entering ? o.from : 1 - o.from) * o.clip);
      if (!o.entering) this.least.begin();
    }
    this.update(0);
  }

  lead(make: (path: readonly P2[], yaw: number, quick: number) => Steps) {
    if (this.phase !== 'walk' || this.t > 0 || this.path.length < 2) return;
    this.steps = make(this.path, this.yaw, this.walk);
    this.walk = this.steps.time;
  }

  get seated() {
    if (this.phase === 'walk') return 0;
    if (this.phase !== 'clip') return this.entering ? 1 : 0;
    const k = clamp(this.shown / this.clip, 0, 1);
    return this.entering ? k : 1 - k;
  }

  get progress() { return this.phase === 'walk' ? this.t - this.walk : this.phase === 'clip' ? clamp(this.shown / this.clip, 0, 0.99) : 1; }
  gain() { return this.timing.gain(haste(true)); }
  get whole() { return this.clip / this.timing.rate; }
  paceFor(ctx: Parameters<typeof pressed>[0], carry?: Carry) {
    if (this.entering && !this.round) this.linger.begin(ctx);
    if (!pressed(ctx)) { this.timing.temper(ctx); return; }
    this.timing.rush();
    carry?.quicken(this.timing.length / this.length);
    this.length = this.timing.length;
  }

  get side() { return Math.sign(this.offset.x); }

  get round() { return this.entering && this.walkLen > LONG; }

  update(real: number): boolean {
    if (real > 0) this.hurry = this.linger.means(this.hurry, real);
    if (this.hurry && this.phase === 'walk' && this.walkLen * (1 - this.t / this.walk) > LONG) {
      Object.assign(this.at, this.seat, { yaw: 0 }); this.phase = 'done';
      return false;
    }
    const rush = this.hurry && this.steps && this.phase === 'walk' ? this.steps.haste(haste(true)) : haste(this.hurry);
    const dt = real * (this.hurry && this.limit && this.phase === 'walk' ? this.limit(rush, this.walkLen, this.walk) : rush), A = this.at, S = this.seat;
    const dx = S.x + this.offset.x + this.clear.x, dz = S.z + this.offset.z + this.clear.z;
    this.t += dt;
    this.step = dt;
    if (this.phase === 'walk') {
      if (this.t < this.walk) {
        const u = this.t / this.walk, long = this.round;
        const gone = this.steps ? this.steps.advance(this.t, dt) : (long ? 0.6 * u + 0.4 * ease(u) : 0.5 * u + 0.5 * ease(u)) * this.walkLen, p = this.along(gone);
        A.x = p.x; A.z = p.z; A.y = this.ground;
        const ahead = this.along(Math.min(this.walkLen, gone + 0.8)), rest = this.walk - this.t;
        const heading = this.walkLen > 1 && len(p, ahead) > 0.05 ? wrapAngle(Math.atan2(p.x - ahead.x, p.z - ahead.z)) : 0;
        const goal = long ? (rest < 0.2 ? 0 : heading) : heading * ease(rest / 0.2);
        const turn = wrapAngle(goal - this.yaw) * (1 - Math.exp(-16 * dt));
        this.yaw = wrapAngle(this.yaw + (long ? clamp(turn, -18 * dt, 18 * dt) : turn));
        if (this.steps) this.yaw = this.steps.facing(this.t);
        A.yaw = this.yaw;
        this.pace = Math.max(1.2, (this.walkLen / this.walk) * (this.hurry ? (this.limit ? Math.min(1.5, this.limit(1.5, this.walkLen, this.walk)) : 1.5) : 1));
        this.anim = 'walk';
        return true;
      }
      this.t = 0;
      this.yaw = this.pace = 0;
      this.phase = 'clip';
    }
    if (this.phase === 'clip') {
      this.step = this.entered || !this.entering || !this.walk ? this.timing.advance(dt, this.hurry, real, this.shown) : 0;
      this.entered = true;
      this.shown += this.step;
      this.blend = this.entering && !this.resumed ? ease(this.shown / FADE_IN) : 1;
      const by = aside(this.seated);
      A.x = mix(dx, S.x + this.clear.x * by, this.blend); A.z = mix(dz, S.z + this.clear.z * by, this.blend);
      A.y = mix(this.ground, S.y, ease((this.seated - 0.35) / 0.35)); A.yaw = 0;
      this.anim = 'door';
      if (this.least.holds(real) || this.shown < this.stop) return true;
      if (this.entering) { A.y = S.y; this.phase = 'done'; return false; }
      this.t = 0;
      this.phase = 'settle';
      this.anim = 'idle';
      this.step = 0;
      return true;
    }
    if (this.phase === 'settle') {
      this.step = dt * SETTLE_RATE;
      const fade = ease((this.t * SETTLE_RATE) / FADE_OUT);
      this.blend = 1 - fade;
      A.x = mix(S.x + this.clear.x, dx, fade); A.z = mix(S.z + this.clear.z, dz, fade); A.y = this.ground; A.yaw = 0;
      this.anim = 'idle';
      if (fade < 1) return true;
      this.phase = 'done';
    }
    return false;
  }

  private along(d: number): P2 {
    const P = this.path;
    let i = 1, left = d;
    while (i < P.length - 1 && left > len(P[i - 1], P[i])) left -= len(P[i - 1], P[i++]);
    if (P.length < 2) return P[0];
    const k = clamp(left / (len(P[i - 1], P[i]) || 1), 0, 1);
    return { x: mix(P[i - 1].x, P[i].x, k), z: mix(P[i - 1].z, P[i].z, k) };
  }

  get outside(): P3 { return { x: this.seat.x + this.offset.x + this.clear.x, y: this.ground, z: this.seat.z + this.offset.z + this.clear.z }; }

  get body(): P3 {
    const k = this.phase === 'walk' || (this.phase === 'done' && !this.entering) ? 0 : this.blend * (1 - across(this.phase === 'settle' ? Math.max(0, 1 - this.shown / this.clip) : this.seated));
    return { x: this.at.x + this.offset.x * k, y: this.ground, z: this.at.z + this.offset.z * k };
  }
}

type V3 = P3;
export interface Spot extends P3 { yaw: number }

export class Carry {
  private a: V3 = { x: 0, y: 0, z: 0 };
  private b: V3 | null = null;
  private t = 0;
  private time = 0;

  start(a: V3, b: V3 | null, time: number) {
    this.a = { x: a.x, y: a.y, z: a.z };
    this.b = b && Math.hypot(b.x - a.x, b.z - a.z) > 0.01 ? { x: b.x, y: b.y, z: b.z } : null;
    this.t = 0; this.time = time;
  }
  stop() { this.b = null; }
  quicken(k: number) { this.time *= k; this.t *= k; }
  get end() { return this.b; }
  next(dt: number): V3 | null {
    const a = this.a, b = this.b;
    if (!b) return null;
    this.t += dt;
    const k = ease(this.t / this.time);
    if (k >= 1) { this.b = null; return b; }
    return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) };
  }
  finish() { const b = this.b; this.b = null; return b; }
}

export class Glide {
  private x = 0; private y = 0; private z = 0; private yaw = 0;
  private t = 0; private time = 0;

  get on() { return this.time > 0; }
  from(a: Spot, b: Spot) {
    this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; this.yaw = wrapAngle(a.yaw - b.yaw);
    const far = Math.hypot(this.x, this.z);
    this.t = 0;
    this.time = far > 3 ? 0 : clamp(0.28 + far * 0.3, 0.3, 0.7);
  }
  stop() { this.time = 0; }
  apply(b: Spot, dt: number, out: Spot) {
    this.t += dt;
    const u = this.t / this.time;
    if (u >= 1 || !this.time) { this.time = 0; Object.assign(out, b); return out; }
    const k = 1 - (0.7 * ease(u) + 0.3 * (1 - (1 - u) * (1 - u)));
    out.x = b.x + this.x * k; out.y = b.y + this.y * k; out.z = b.z + this.z * k; out.yaw = wrapAngle(b.yaw + this.yaw * k);
    return out;
  }
}
