import type { InterleavedBufferAttribute } from 'three';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { Early } from '../../drive-hitches/early.ts';
import { HullSamples } from '../../drive-hitches/hull.ts';
import type { Model } from '../../model.ts';
import { restoreAhead } from '../../packed.ts';
import { SLOT } from '../state.ts';
import { RANGE, SHOWN, type Build, type Dent, type Size } from './book.ts';
import { DEEPEST, FURTHEST, shape, WIDEST } from './field.ts';
import { MOST_IN, SKIN, stiffShape, type Dish, type Hull } from './stiff.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface Heavy extends Hull<number> {
  give: number;
  ride: number;
  sill: Float32Array;
  back?: number;
}

const CELLS = 16, BIN = 0.1, BINS = 20, STEP = 0.2;

export function heavyOf(s: Size, B: Build, kind?: string, M?: Model): Heavy {
  const { hw, hl, r } = B, top = clamp(s.h, 1.8, 4.5), ahead = hl + (s.seat?.[2] ?? -hl * 0.6);
  const give = 1 - 0.25 * smooth(4000, 14000, s.mass ?? 6000) - (kind === 'firetruck' ? 0.1 : 0);
  const H: Heavy = {
    hw, hl, seed: B.seed, fore: B.fore, aft: B.aft, r, top, give,
    rail: clamp(r * 1.5, 0.5, 0.85), beam: clamp(r * 1.6, 0.55, 0.9), ride: clamp(0.75 + (r - 0.34) * 0.8, 0.75, 0.95),
    nose: ahead > 1.5 ? ahead - 0.9 : 0, lid: clamp((s.seat?.[1] ?? 1.2) + 0.15, 1.1, 2),
    sill: new Float32Array(CELLS).fill(kind === 'truck' ? 1.1 : r * 1.2),
  };
  const seen = M && survey(M, H);
  if (seen) { H.nose = seen.nose; if (seen.nose) H.lid = seen.lid; H.back = seen.back; H.sill = seen.sill; }
  return H;
}

interface Seen { back: number; nose: number; lid: number; sill: Float32Array }
const surveys = new WeakMap<Model, Seen | null>();
const early = new Early<Model, Seen | null>();
const like = (H: Heavy) => `${H.hw} ${H.hl} ${H.top} ${H.sill[0]}`;

function survey(M: Model, H: Heavy) {
  let s = surveys.get(M);
  if (s === undefined) surveys.set(M, (s = early.take(M, like(H), () => look(M, H))));
  return s;
}

export function* heavyAhead(s: Size, B: Build, kind: string, M: Model): Steps {
  if (surveys.has(M)) return;
  const H = heavyOf(s, B, kind);
  yield* early.begin(M, like(H), () => look(M, H));
}

function* look(M: Model, H: Heavy): Steps<Seen | null> {
  const parts = M.lods?.[M.lods.length - 1];
  if (!parts?.length) return null;
  const cab = Math.min(H.top * 0.72, 2.3), full = ((2 * H.hl) / CELLS) * BIN;
  const got = new HullSamples(H.hw, H.hl, cab, full * 0.6), { roof, cover } = got;
  for (const { geo } of parts) {
    const buf = (geo.attributes.position as InterleavedBufferAttribute | undefined)?.data, I = geo.index?.array;
    if (!buf || buf.stride !== 19 || !I) continue;
    yield* restoreAhead(buf);
    for (let t = 0; t + 2 < I.length;) { t = got.run(buf.array as Float32Array, I, t, pace(2500)); if (t + 2 < I.length) yield; }
  }
  if (!got.any) return null;
  let q = 0;
  while (q < 16 && roof[q] < cab) q++;
  const lid = Math.max(roof[1], roof[2], roof[3]);
  const nose = q >= 4 && q < 16 && lid > 0.9 ? q * STEP : 0;
  const sill = new Float32Array(CELLS);
  for (let c = 0; c < CELLS; c++) {
    const has = (i: number) => cover[c * BINS + i] > full * 0.6;
    let at = 17;
    while (at > 10 && !has(at)) at--;
    if (!has(at)) { sill[c] = H.sill[c]; continue; }
    while (at > 2 && (has(at - 1) || (at > 3 && has(at - 2) && cover[c * BINS + at - 1] > full * 0.2))) at--;
    sill[c] = at * BIN;
  }
  return { nose, lid, sill, back: !nose && q > 0 && q < 4 ? q * STEP : 0 };
}

export interface Blow2 extends Dent { y?: number }

export class Scuffs {
  list: (Dent & { y: number })[] = [];

  add(b: Blow2) {
    if (!(b.amount > 0) || Math.hypot(b.nx, b.nz) < 1e-6 || !Number.isFinite(b.x + b.z + b.spread)) return;
    const end = Math.abs(b.nz) >= Math.abs(b.nx), nx = end ? 0 : Math.sign(b.nx), nz = end ? Math.sign(b.nz) : 0;
    const spread = clamp(b.spread, 0.1, WIDEST), y = Number.isFinite(b.y) ? b.y! : 0.6;
    for (const d of this.list) {
      if (d.nx !== nx || d.nz !== nz || Math.abs(d.y - y) > 0.5) continue;
      const u = end ? b.x - d.x : b.z - d.z;
      if (Math.abs(u) > Math.max(0.4, Math.max(d.spread, spread) * 0.9)) continue;
      const hi = Math.max(d.amount, b.amount), lo = Math.min(d.amount, b.amount), k = (b.amount * b.amount) / (b.amount * b.amount + d.amount * d.amount + 1e-9);
      if (end) d.x += u * k; else d.z += u * k;
      d.y += (y - d.y) * k;
      d.spread = Math.min(WIDEST, Math.max(d.spread, spread) + Math.min(0.3, Math.abs(u) * 0.5));
      d.amount = Math.min(1, hi + lo * 0.4 * (1 - hi * 0.6));
      return;
    }
    if (this.list.length >= 10) {
      let least = 0;
      for (let i = 1; i < this.list.length; i++) if (this.list[i].amount < this.list[least].amount) least = i;
      if (this.list[least].amount > b.amount) return;
      this.list.splice(least, 1);
    }
    this.list.push({ x: b.x, z: b.z, y, nx, nz, spread, amount: Math.min(1, b.amount) });
  }
}

export function dishOf(H: Heavy, d: Blow2): Dish<number> {
  const e = clamp(d.amount, 0, 1), end = d.nz !== 0, y0 = d.y ?? 0.6;
  let y = Math.abs(y0 - 0.6) < 0.15 ? H.ride : y0;
  const lim = end ? H.hw : H.hl, u = clamp(end ? d.x : d.z, -lim, lim);
  const spread = Math.min(d.spread, lim);
  const k = smooth(0.05, 0.7, e);
  const wide = clamp(spread * 0.85 + 0.4 + 0.45 * k, 0.6, end ? 1.9 : 2.2);
  const tall = clamp(0.42 + 0.3 * k + 0.12 * Math.min(spread, 1.2), 0.45, 0.9);
  const sill = end ? H.beam : Math.max(H.rail, H.sill[clamp(Math.floor(((u + H.hl) / (2 * H.hl)) * CELLS), 0, CELLS - 1)]);
  const floor = Math.min(sill, 1.4) + tall * 0.45;
  y = clamp(Math.max(y, floor), 0.5, Math.max(0.6, H.top - tall * 0.7));
  let depth = (0.06 * smooth(0, 0.3, e) + 0.28 * smooth(0.05, 0.6, e)) * H.give;
  if (end) depth *= 1.35;
  depth *= 1 - 0.25 * smooth(1, 2.2, spread);
  depth = Math.min(depth, tall * (end ? 0.6 : 0.48));
  return { nx: d.nx, nz: d.nz, u, y, wide, tall, depth, reach: SKIN + 0.6 + (d.nz < 0 ? H.back ?? 0 : 0) };
}

const A = SLOT.dents * 4, C = A + 4, M0 = SLOT.more * 4, M1 = M0 + 4;
export const SPAN = { y: 5.1, size: 2.55, nose: 5.1 } as const;
const byte = (v: number, top: number) => Math.round(clamp(v / top, 0, 1) * 255);
const pack3 = (a: number, b: number, c: number) => a + b * 256 + c * 65536;
const un3 = (v: number) => [v % 256, Math.floor(v / 256) % 256, Math.floor(v / 65536)];

export function packHeavy(data: Float32Array, list: Blow2[], H: Heavy, B: Build) {
  data.fill(0, SLOT.blows * 4, C + 8); data.fill(0, M0, M0 + 8);
  let n = 0;
  for (const d of list) {
    if (n >= SHOWN) break;
    const m = dishOf(H, d), o = (SLOT.blows + n) * 4, deep = byte(m.depth, DEEPEST);
    if (!deep) continue;
    data[o] = m.nx ? m.nx * H.hw : m.u; data[o + 1] = m.nz ? m.nz * H.hl : m.u; data[o + 2] = d.amount; data[o + 3] = Math.atan2(m.nx, m.nz);
    data[A + n] = pack3(byte(clamp(d.spread, 0.08, WIDEST), WIDEST), deep, byte(m.reach, FURTHEST));
    data[M0 + n++] = pack3(byte(m.y, SPAN.y), byte(m.wide, SPAN.size), byte(m.tall, SPAN.size));
  }
  if (!n) return;
  data[C] = pack3(byte(B.belt, RANGE.tall), 1, n + 1);
  data[C + 1] = pack3(byte(-H.fore, RANGE.axle), byte(H.aft, RANGE.axle), byte(H.r, RANGE.wheel));
  data[M1] = pack3(byte(H.top, SPAN.y), byte(H.rail, SPAN.size), byte(H.beam, SPAN.size));
  data[M1 + 1] = pack3(byte(H.nose, SPAN.nose), byte(H.lid, SPAN.y), 0);
}

export const isStiff = (data: ArrayLike<number>) => Math.floor(data[C] / 256) % 256 > 0;

export function unpackHeavy(data: ArrayLike<number>, hw: number, hl: number, seed: number) {
  const n = un3(data[C])[2] - 1, [fore, aft, r] = un3(data[C + 1]), [top, rail, beam] = un3(data[M1]), [nose, lid] = un3(data[M1 + 1]);
  const f = (b: number, top: number) => (b / 255) * top;
  const H: Hull<number> = { hw, hl, seed, fore: -f(fore, RANGE.axle), aft: f(aft, RANGE.axle), r: f(r, RANGE.wheel), top: f(top, SPAN.y), rail: f(rail, SPAN.size), beam: f(beam, SPAN.size), nose: f(nose, SPAN.nose), lid: f(lid, SPAN.y) };
  const list: Dish<number>[] = [];
  for (let i = 0; i < n; i++) {
    const o = (SLOT.blows + i) * 4, [, d, re] = un3(data[A + i]), [y, w, t] = un3(data[M0 + i]);
    const nx = Math.round(Math.sin(data[o + 3])) + 0, nz = Math.round(Math.cos(data[o + 3])) + 0;
    list.push({ nx, nz, u: nz ? data[o] : data[o + 1], y: f(y, SPAN.y), wide: f(w, SPAN.size), tall: f(t, SPAN.size), depth: f(d, DEEPEST), reach: f(re, FURTHEST) });
  }
  return { H, list };
}

export function stiffSampler(data: ArrayLike<number>, hw: number, hl: number, seed: number) {
  const { H, list } = unpackHeavy(data, hw, hl, seed), D = list.map((m) => stiffShape.prepare(H, m));
  return (x: number, y: number, z: number): [number, number, number] => {
    let a = 0, b = 0, c = 0;
    for (const d of D) if (stiffShape.near(H, d, x, y, z) > 0) { const m = stiffShape.move(H, d, x, y, z); a += m[0]; b += m[1]; c += m[2]; }
    return [shape.cap(a, MOST_IN), b, shape.cap(c, MOST_IN)];
  };
}

export function boxesOf(data: ArrayLike<number>, hw: number, hl: number) {
  const { H, list } = unpackHeavy(data, hw, hl, 0.5), out: number[] = [];
  for (const m of list) {
    const w = m.wide * 1.05, bonnet = m.nz < 0 && H.nose > 0.5, t = m.tall * 1.05, deep = bonnet ? Math.max(0.6, H.nose) : Math.max(0.6, m.reach - 0.4);
    const lim = m.nz ? hl : hw, s = m.nz || m.nx, i0 = s > 0 ? lim - deep : -lim - 2, i1 = s > 0 ? lim + 2 : -lim + deep;
    if (m.nz) out.push(m.u - w, m.y - t, i0, m.u + w, m.y + t, i1); else out.push(i0, m.y - t, m.u - w, i1, m.y + t, m.u + w);
  }
  return out;
}

export function raise(b: { y: number; by?: unknown }, h: number) {
  const o = (b.by as { spec?: { h: number; two?: boolean } } | undefined)?.spec;
  if (!o || o.two || Math.abs(b.y - 0.6) > 0.15 || !(o.h > 2)) return;
  b.y = Math.round(clamp(0.45 * Math.min(o.h, h), 0.9, 1.6) * 100) / 100;
}
