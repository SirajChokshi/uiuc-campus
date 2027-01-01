import { SLOT } from '../state.ts';
import { DEEPEST, FURTHEST, HOLD, shape, STEEP, WIDEST, type Frame, type Mark } from './field.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const SHOWN = 4;
const KEPT = 10;

export interface Dent { x: number; z: number; nx: number; nz: number; spread: number; amount: number }

export interface Size { w: number; h: number; l: number; r?: number; axles?: number[]; seat?: ArrayLike<number>; mass?: number }

export interface Build extends Frame<number> {
  cowl: number; deck: number;
  give: number;
}

export function buildOf(s: Size, seed = 0.5): Build {
  const hw = Math.max(0.4, s.w / 2), hl = Math.max(0.5, s.l / 2), r = clamp(s.r ?? 0.34, 0.2, 0.7);
  const fore = s.axles?.[0] ?? -hl * 0.6, aft = s.axles?.[s.axles.length - 1] ?? hl * 0.6;
  const hip = s.seat?.[1] ?? s.h * 0.36, at = s.seat?.[2] ?? 0;
  const heavy = smooth(3000, 7000, s.mass ?? 1500);
  const belt = clamp(Math.max(hip + 0.45, Math.min(s.h * 0.66, 1.25)), 0.6, Math.min(1.7, Math.max(0.7, s.h - 0.3)));
  return {
    hw, hl, belt, fore, aft: Math.max(aft, fore + 0.5), r, seed,
    cowl: clamp(at - 1.05, -hl, hl), deck: clamp(at + (s.l > 5.3 ? 0.9 : 1.5), -hl, hl),
    give: 1 - 0.3 * heavy,
  };
}

export class Scars {
  list: Dent[] = [];
  readonly told = new Float32Array(8);

  add(b: Dent) {
    const l = Math.hypot(b.nx, b.nz);
    if (!(b.amount > 0) || l < 1e-6 || !Number.isFinite(b.x + b.z + b.spread)) return;
    const nx = b.nx / l, nz = b.nz / l, spread = clamp(b.spread, 0.08, WIDEST);
    for (const d of this.list) {
      if (d.nx * nx + d.nz * nz < 0.8) continue;
      const dx = b.x - d.x, dz = b.z - d.z, u = dx * d.nz - dz * d.nx, apart = Math.abs(u);
      if (Math.abs(dx * d.nx + dz * d.nz) > 0.6 || apart > Math.max(0.35, Math.max(d.spread, spread) * 0.9)) continue;
      const hi = Math.max(d.amount, b.amount), lo = Math.min(d.amount, b.amount);
      const k = (b.amount * b.amount) / (b.amount * b.amount + d.amount * d.amount + 1e-9);
      const a0 = Math.min(-d.spread, u - spread), a1 = Math.max(d.spread, u + spread);
      const half = Math.min(WIDEST, Math.max(Math.max(d.spread, spread), Math.min((a1 - a0) / 2, Math.max(d.spread, spread) + 0.3)));
      const shift = clamp((a0 + a1) / 2, -0.3, 0.3) * 0.5 + u * k * 0.5;
      d.x += d.nz * shift; d.z -= d.nx * shift;
      d.spread = half;
      d.amount = Math.min(1, hi + lo * 0.4 * (1 - hi * 0.6));
      return;
    }
    if (this.list.length >= KEPT) {
      let least = 0;
      for (let i = 1; i < this.list.length; i++) if (this.list[i].amount < this.list[least].amount) least = i;
      if (this.list[least].amount > b.amount) return;
      this.list.splice(least, 1);
    }
    this.list.push({ x: b.x, z: b.z, nx, nz, spread, amount: Math.min(1, b.amount) });
  }

  scale(k: number) {
    for (const d of this.list) d.amount *= k;
    for (let i = 0; i < 8; i++) this.told[i] *= k;
  }
}

function standIns(B: Build, zones: ArrayLike<number>, told: ArrayLike<number>, out: Dent[]) {
  const left = (i: number) => (told[i] >= zones[i] * 0.6 ? 0 : Math.max(0, zones[i] - told[i]));
  const j = B.seed - 0.5;
  for (let f = 0; f < 4; f++) {
    const a = left(f * 2), b = left(f * 2 + 1), top = Math.max(a, b);
    if (top < 0.08) continue;
    const lean = (b - a) / top, both = Math.min(a, b) / top;
    if (f < 2) {
      const s = f ? 1 : -1;
      out.push({ x: lean * B.hw * 0.6 + j * 0.1, z: s * B.hl, nx: 0, nz: s, spread: B.hw * (0.4 + 0.55 * both), amount: top });
    } else {
      const s = f === 3 ? 1 : -1;
      out.push({ x: s * B.hw, z: lean * Math.min(B.hl * 0.4, 1.2) + j * 0.2, nx: s, nz: 0, spread: 0.45 + 0.5 * both, amount: top });
    }
  }
}

export function chosen(S: Scars, B: Build, zones: ArrayLike<number>): Dent[] {
  const all = S.list.slice();
  standIns(B, zones, S.told, all);
  return all.sort((a, b) => b.amount - a.amount).slice(0, SHOWN);
}

export function markOf(B: Build, d: Dent): Mark<number> {
  const e = clamp(d.amount, 0, 1), end = smooth(0.45, 0.85, Math.abs(d.nz)), narrow = 1 - smooth(0.2, 0.75, d.spread);
  const room = d.nz < 0 ? B.cowl + B.hl : B.hl - B.deck;
  const endReach = Math.min(clamp(room + 0.5, 1.45, 1.7), B.hl * 0.7) * (0.85 + 0.15 * e);

  const endDepth = (0.32 * smooth(0.1, 0.6, e) + 0.28 * smooth(0.5, 1, e) * (1 - 0.4 * (1 - smooth(0.15, 0.4, d.spread))));

  const sideReach = Math.min(B.hw * 0.98, 1.1) * (0.75 + 0.25 * e);
  let sideDepth = (0.1 * e + 0.3 * smooth(0.2, 0.85, e)) * (1 + 0.1 * narrow);
  const gap = Math.min(Math.abs(d.z - B.fore), Math.abs(d.z - B.aft)) - d.spread * 0.5;
  sideDepth *= 0.6 + 0.4 * smooth(B.r * 0.5, B.r + 0.5, gap);

  const reach = Math.min(FURTHEST, sideReach + (endReach - sideReach) * end);
  const depth0 = (sideDepth + (endDepth - sideDepth) * end) * B.give;
  const run = reach - Math.min(reach * HOLD, 0.3);
  const depth = Math.min(depth0, DEEPEST, run * STEEP);
  return { x: d.x, z: d.z, heading: Math.atan2(d.nx, d.nz), spread: clamp(d.spread, 0.08, WIDEST), depth, reach };
}

const byte = (v: number, top: number) => Math.round(clamp(v / top, 0, 1) * 255);
const pack3 = (a: number, b: number, c: number) => a + b * 256 + c * 65536;
const un3 = (v: number) => [v % 256, Math.floor(v / 256) % 256, Math.floor(v / 65536)];
export const RANGE = { tall: 5.1, axle: 10.2, wheel: 1.275 } as const;
const A = SLOT.dents * 4, C = A + 4;

export function pack(data: Float32Array, S: Scars, B: Build, zones: ArrayLike<number>) {
  if (!S.list.length) { data.fill(0, A, A + 8); return; }
  const list = chosen(S, B, zones);
  data.fill(0, SLOT.blows * 4, SLOT.blows * 4 + SHOWN * 4); data.fill(0, A, A + 8);
  let n = 0;
  for (const d of list) {
    const m = markOf(B, d), o = (SLOT.blows + n) * 4;
    if (byte(m.depth, DEEPEST) === 0) continue;
    data[o] = m.x; data[o + 1] = m.z; data[o + 2] = d.amount; data[o + 3] = m.heading;
    data[A + n++] = pack3(byte(m.spread, WIDEST), byte(m.depth, DEEPEST), byte(m.reach, FURTHEST));
  }
  data[C] = pack3(byte(B.belt, RANGE.tall), 0, n + 1);
  data[C + 1] = pack3(byte(-B.fore, RANGE.axle), byte(B.aft, RANGE.axle), byte(B.r, RANGE.wheel));
}

export function unpack(data: ArrayLike<number>, hw: number, hl: number, seed: number) {
  if (!data[C]) return null;
  const [belt, , n] = un3(data[C]), [fore, aft, r] = un3(data[C + 1]);
  const F: Frame<number> = { hw, hl, belt: (belt / 255) * RANGE.tall, fore: (-fore / 255) * RANGE.axle, aft: (aft / 255) * RANGE.axle, r: (r / 255) * RANGE.wheel, seed };
  const marks: Mark<number>[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [s, d, re] = un3(data[A + i]), o = (SLOT.blows + i) * 4;
    marks.push({ x: data[o], z: data[o + 1], heading: data[o + 3], spread: (s / 255) * WIDEST, depth: (d / 255) * DEEPEST, reach: (re / 255) * FURTHEST });
  }
  return { F, marks };
}

export const MOST = [0.5, 0.35, 0.7] as const;

export function sampler(data: ArrayLike<number>, hw: number, hl: number, seed = 0.5) {
  const U = unpack(data, hw, hl, seed);
  if (!U) return (_x: number, _y: number, _z: number): [number, number, number] => [0, 0, 0];
  const D = U.marks.map((m) => shape.prepare(U.F, m));
  return (x: number, y: number, z: number): [number, number, number] => {
    const w = shape.wheelAt(U.F, x, y, z), t = [0, 0, 0];
    for (const d of D) if (shape.near(d, x, z) > 0) shape.move(U.F, d, x, y, z, w).forEach((v, i) => (t[i] += v));
    return [shape.cap(t[0], MOST[0]), shape.cap(t[1], MOST[1]), shape.cap(t[2], MOST[2])];
  };
}
