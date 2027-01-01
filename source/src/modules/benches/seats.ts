import { wrapAngle, yawForward } from '../../core/geo.ts';
import type { V3 } from '../../core/physics.ts';
import type { PropAnchor, StreetProp } from '../world/api.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export interface Seat { x: number; y: number; z: number; yaw: number; prop: string; stand: V3 }
export type Perch = Omit<Seat, 'stand'>;

export const FRONT = 0.38;
const SIT_FADE = 0.45;

export function perches(props: readonly StreetProp[], anchors: readonly PropAnchor[], cushion: number): Perch[] {
  const out: Perch[] = anchors.filter((a) => a.kind === 'seat').map((a) => ({ x: a.x, y: a.y - cushion, z: a.z, yaw: a.yaw, prop: a.prop }));
  const own = new Set(out.map((a) => a.prop));
  for (const p of props) {
    if (p.kind !== 'bench' || own.has(p.id)) continue;
    const [fx, fz] = yawForward(p.yaw);
    for (const side of [-0.4, 0.4]) out.push({ x: p.x - fz * side + fx * 0.04, y: p.y + 0.48 - cushion, z: p.z + fx * side + fz * 0.04, yaw: p.yaw, prop: p.id });
  }
  return out;
}

export interface Ground {
  floor(x: number, y: number, z: number): number | null;
}

export function footing(s: Perch, g: Ground): V3 | null {
  const [fx, fz] = yawForward(s.yaw);
  for (const f of [0.7, 0.9]) {
    const x = s.x + fx * f, z = s.z + fz * f, y = g.floor(x, s.y, z);
    if (y !== null && Math.abs(y - s.y) < 0.45) return { x, y, z };
  }
  return null;
}

export function chooseSeat(list: readonly Perch[], p: V3, taken: (s: Perch) => boolean, g: Ground, reach = 1.6): Seat | null {
  const near = list
    .filter((s) => { const [fx, fz] = yawForward(s.yaw); return (p.x - s.x) * fx + (p.z - s.z) * fz > -0.1; })
    .map((s) => ({ s, d: Math.hypot(s.x - p.x, s.z - p.z) }))
    .filter(({ s, d }) => d <= reach && Math.abs(s.y - p.y) < 0.6)
    .sort((a, b) => a.d - b.d);
  for (const { s } of near.slice(0, 4)) {
    if (taken(s)) continue;
    const stand = footing(s, g);
    if (stand) return { ...s, stand };
  }
  return null;
}

export interface Spot { x: number; y: number; z: number; yaw: number }

const toward = (a: Spot, b: Spot, k: number, out: Spot) => {
  out.x = mix(a.x, b.x, k); out.y = mix(a.y, b.y, k); out.z = mix(a.z, b.z, k);
  out.yaw = wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * k);
};

export class Sitting {
  phase: 'lower' | 'sat' = 'lower';
  readonly at: Spot;
  readonly seat: Seat;
  readonly length: number;
  readonly approach: number;
  private from: Spot;
  private front: Spot;
  private far: number;
  private t = 0;

  constructor(seat: Seat, from: Spot) {
    this.seat = seat;
    this.from = { ...from };
    this.at = { ...from };
    const [fx, fz] = yawForward(seat.yaw);
    this.front = { x: seat.x + fx * FRONT, y: seat.stand.y, z: seat.z + fz * FRONT, yaw: seat.yaw };
    const far = (this.far = Math.hypot(from.x - this.front.x, from.z - this.front.z));
    this.approach = far < 0.45 ? 0 : clamp(far / 2.4, 0.2, 0.6);
    this.length = this.approach + SIT_FADE;
  }

  get pace() {
    return this.t < this.approach ? this.far / this.approach : 0;
  }
  get lowering() { return this.t >= this.approach; }

  update(dt: number) {
    const before = this.t > 0 && this.lowering;
    this.t += dt;
    const turn = ease(this.t / (this.approach + 0.2));
    if (!this.approach) toward(this.from, this.seat, ease(this.t / SIT_FADE), this.at);
    else if (!this.lowering) toward(this.from, this.front, this.t / this.approach, this.at);
    else toward(this.front, this.seat, ease((this.t - this.approach) / SIT_FADE), this.at);
    this.at.yaw = wrapAngle(this.from.yaw + wrapAngle(this.seat.yaw - this.from.yaw) * turn);
    if (this.t >= this.length) this.phase = 'sat';
    return !before && this.lowering;
  }
}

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
  next(dt: number): V3 | null {
    const a = this.a, b = this.b;
    if (!b) return null;
    this.t += dt;
    const k = ease(this.t / this.time);
    if (k >= 1) { this.b = null; return b; }
    return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) };
  }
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
