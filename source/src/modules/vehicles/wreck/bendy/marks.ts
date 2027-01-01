
import { SLOT } from '../state.ts';

export const clamp = (x: number, a: number, b: number) => (x > a ? (x < b ? x : b) : a);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const HEAD = SLOT.heavy;
export const SHOWN = 6;
const KEPT = 12;
export const ALONG = 16, WIDE = 2, TRAIL = 4, LONG = 16, BROAD = 2.5, JOINT = 4, HIGH = 2.5;
export const RIDE = 0.8;
export const CRACKS = 0.2, DEAD = 0.5;

export const FRONT = 0, REAR = 1, LEFT = 2, RIGHT = 3;

export interface Hit { x: number; z: number; nx: number; nz: number; spread: number; amount: number }
export interface Mark { face: number; u: number; spread: number; amount: number; trail: number; tint: number }

export interface Build { hw: number; hl: number; joint: number; axles: number[]; r: number; head: ArrayLike<number>; tail: ArrayLike<number>; seed: number }

export const faceOf = (nx: number, nz: number) => (Math.abs(nz) >= Math.abs(nx) ? (nz < 0 ? FRONT : REAR) : nx < 0 ? LEFT : RIGHT);
export const isEnd = (face: number) => face < LEFT;

export function depthOf(B: Build, m: Mark) {
  const e = m.amount;
  if (isEnd(m.face)) return 0.16 * smooth(0.08, 0.6, e) + 0.14 * smooth(0.5, 1, e);
  let gap = Infinity;
  for (const a of B.axles) gap = Math.min(gap, Math.abs(m.u - a) - m.spread * 0.5);
  return (0.015 * e + 0.045 * smooth(0.2, 0.85, e)) * (0.55 + 0.45 * smooth(B.r * 0.5, B.r + 0.6, gap));
}

export function trailOf(face: number, amount: number) {
  if (isEnd(face) || amount < 0.06) return 0;
  return 0.6 + 2.6 * (1 - smooth(0.25, 0.6, amount)) * smooth(0.04, 0.15, amount);
}

export function spanOf(B: Build, u: number): [number, number] {
  return u < B.joint ? [-B.hl, B.joint - 0.8] : [B.joint + 0.8, B.hl];
}

const toSrgb = (c: number) => { c = clamp(c, 0, 1); return Math.round(15 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); };
export const tintOf = (c: { r: number; g: number; b: number } | undefined) => (c ? Math.max(1, toSrgb(c.r) + 16 * toSrgb(c.g) + 256 * toSrgb(c.b)) : 0);

export function lampHarm(b: Hit, x: number, z: number) {
  if (!(b.amount > 0.08)) return 0;
  const n = Math.hypot(b.nx, b.nz) || 1, nx = b.nx / n, nz = b.nz / n, dx = x - b.x, dz = z - b.z;
  const across = Math.max(0, Math.abs(dx * nz - dz * nx) - Math.max(0, b.spread) - 0.14);
  const deep = Math.max(0, Math.abs(dx * nx + dz * nz) - 0.5);
  return clamp(b.amount * 1.1 * (1 - smooth(0, 0.3 + 0.7 * b.amount, Math.hypot(across, deep * 1.3))), 0, 1);
}
const worsen = (was: number, add: number) => (add < 0.04 ? was : Math.min(1, Math.max(was, add) + Math.min(was, add) * 0.4));
const wornHarm = (zone: number) => (zone < 0.15 ? 0 : clamp((zone - 0.05) * 1.1, 0, 1));

const q = (v: number, lo: number, hi: number, n: number) => Math.round(clamp((v - lo) / (hi - lo), 0, 1) * n);
const unq = (k: number, lo: number, hi: number, n: number) => lo + ((hi - lo) * k) / n;

export const DEEP = 0.5;

export class BusMarks {
  list: Mark[] = [];
  readonly told = new Float32Array(8);
  readonly kept = new Float32Array(4);
  readonly light = new Float32Array([1, 1, 1, 1]);
  B: Build;
  constructor(B: Build) { this.B = B; }

  add(b: Hit, tint = 0) {
    if (!(b.amount > 0) || !Number.isFinite(b.x + b.z + b.nx + b.nz)) return;
    const face = faceOf(b.nx, b.nz), end = isEnd(face), amount = Math.min(1, b.amount);
    const spread = clamp(Number.isFinite(b.spread) ? b.spread : 0.45, 0.15, WIDE);
    let u = end ? clamp(b.x, -this.B.hw, this.B.hw) : b.z;
    if (!end) { const [lo, hi] = spanOf(this.B, u); u = clamp(u, lo, hi); }
    for (const m of this.list) {
      if (m.face !== face || Math.abs(m.u - u) > Math.max(0.5, Math.max(m.spread, spread))) continue;
      if (!end && m.u < this.B.joint !== u < this.B.joint) continue;
      const k = (amount * amount) / (amount * amount + m.amount * m.amount), hi = Math.max(m.amount, amount), lo = Math.min(m.amount, amount);
      if (amount >= m.amount * 0.8) m.tint = tint;
      m.u += (u - m.u) * k;
      m.spread = Math.max(m.spread, spread);
      m.amount = Math.min(1, hi + lo * 0.4 * (1 - hi * 0.6));
      m.trail = Math.max(m.trail, trailOf(face, amount));
      return;
    }
    if (this.list.length >= KEPT) {
      let least = 0;
      for (let i = 1; i < this.list.length; i++) if (this.list[i].amount < this.list[least].amount) least = i;
      if (this.list[least].amount > amount) return;
      this.list.splice(least, 1);
    }
    this.list.push({ face, u, spread, amount, trail: trailOf(face, amount), tint });
  }

  strike(b: Hit, lamps: Float32Array) {
    let died = 0;
    for (let i = 0; i < 4; i++) {
      const at = i < 2 ? this.B.head : this.B.tail, was = lamps[i];
      lamps[i] = worsen(was, lampHarm(b, (i & 1 ? 1 : -1) * Math.abs(at[0]), at[2]));
      if (was < DEAD && lamps[i] >= DEAD) died |= 1 << i;
    }
    this.sync(lamps);
    return died;
  }

  wear(zones: ArrayLike<number>, lamps: Float32Array) {
    for (let i = 0; i < 4; i++) if (zones[i] > this.told[i] + 0.05) lamps[i] = Math.max(lamps[i], wornHarm(zones[i]));
    this.sync(lamps);
  }

  scale(k: number, lamps: Float32Array) {
    for (const m of this.list) m.amount *= k;
    for (let i = 0; i < 8; i++) this.told[i] *= k;
    for (let i = 0; i < 4; i++) lamps[i] *= k;
    this.sync(lamps);
  }

  sync(lamps: ArrayLike<number>) { for (let i = 0; i < 4; i++) { this.kept[i] = lamps[i]; this.light[i] = lamps[i] >= DEAD ? 0 : 1; } }
  moved(lamps: ArrayLike<number>) { for (let i = 0; i < 4; i++) if (lamps[i] !== this.kept[i]) return true; return false; }
  share(front: boolean) { const i = front ? 0 : 2; return (this.light[i] + this.light[i + 1]) / 2; }

  chosen(zones: ArrayLike<number>): Mark[] {
    const B = this.B, all = this.list.slice(), j = B.seed - 0.5;
    const left = (i: number) => (this.told[i] >= zones[i] * 0.6 ? 0 : Math.max(0, zones[i] - this.told[i]));
    for (let f = 0; f < 2; f++) {
      const a = left(f * 2), b = left(f * 2 + 1), top = Math.max(a, b);
      if (top >= 0.08) all.push({ face: f, u: ((b - a) / top) * B.hw * 0.7 + j * 0.1, spread: B.hw * (0.35 + 0.5 * (Math.min(a, b) / top)), amount: top, trail: 0, tint: 0 });
    }
    for (let i = 4; i < 8; i++) {
      const a = left(i);
      if (a < 0.08) continue;
      const u = i & 1 ? (B.joint + 0.8 + B.axles[B.axles.length - 1]) / 2 : (B.axles[0] + (B.axles[1] ?? B.joint)) / 2;
      all.push({ face: i < 6 ? LEFT : RIGHT, u: u + j * 0.8, spread: 0.7, amount: a, trail: 1.8, tint: 0 });
    }
    return all.sort((a, b) => b.amount - a.amount).slice(0, SHOWN);
  }

  pack(data: Float32Array, zones: ArrayLike<number>, lamps: ArrayLike<number>, fade = 1) {
    const B = this.B, o = HEAD * 4, list = this.chosen(zones);
    data.fill(0, o, o + 16);
    let L = 0;
    for (let i = 0; i < 4; i++) L += q(lamps[i], 0, 1, 63) * 64 ** i;
    data[o] = list.length + 8 * q(fade, 0, 1, 31);
    data[o + 1] = L;
    data[o + 2] = q(B.hw, 0, BROAD, 1023) + 1024 * q(B.hl, 0, LONG, 4095);
    data[o + 3] = q(B.joint, -JOINT, JOINT, 255) + 256 * q(B.head[1], 0, HIGH, 255) + 65536 * q(B.tail[1], 0, HIGH, 255);
    list.forEach((m, i) => {
      const k = o + 4 + i * 2;
      let trail = m.trail;
      if (!isEnd(m.face)) trail = clamp(spanOf(B, m.u)[1] - m.u, 0, trail);
      data[k] = q(m.u, -ALONG, ALONG, 1023) + 1024 * m.face + 4096 * Math.max(1, q(m.amount, 0, 1, 63)) + 262144 * q(m.spread, 0, WIDE, 63);
      data[k + 1] = m.tint + 4096 * q(trail, 0, TRAIL, 63) + 262144 * q(depthOf(B, m), 0, DEEP, 63);
    });
  }
}

export function unpack(data: ArrayLike<number>) {
  const o = HEAD * 4, out = [];
  for (let i = 0; i < (data[o] & 7); i++) {
    const a = data[o + 4 + i * 2], b = data[o + 5 + i * 2];
    out.push({ u: unq(a & 1023, -ALONG, ALONG, 1023), face: (a >> 10) & 3, amount: ((a >> 12) & 63) / 63, spread: unq(a >> 18, 0, WIDE, 63), tint: b & 4095, trail: unq((b >> 12) & 63, 0, TRAIL, 63), depth: unq(b >> 18, 0, DEEP, 63) });
  }
  return out;
}
