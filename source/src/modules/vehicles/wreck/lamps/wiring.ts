import type * as THREE from 'three';
import { FINISH_STEP } from '../../finish.ts';
import { L } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { SLOT } from '../state.ts';
import { fitOf, guess, type Fit } from './fit.ts';
import { stageOf } from './rules.ts';

export const HEAVY_SLOT = SLOT.more + 3;

export const SIDE_A = 0, SIDE_B = 1, BAR_A = 2, BAR_B = 3, TOP = 4, PER = 5;
export const CABIN = 4 * PER, CIRCUITS = CABIN + 2;

export interface Bulb { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; x: number; y: number; z: number; ch: number }

export interface End { cut: number; mid: number; split: number;   inset: number; codes: [number, number, number] }

export interface Wiring {
  hl: number; hw: number;
  ends: [End, End];
  bulbs: Bulb[][];
  halo: [number, number];
}

export const CUT = { at: 0.4, by: 0.1, n: 31 }, SPLIT = { at: 1.0, by: 0.05, n: 31 }, MID = { at: 0.2, by: 0.6 / 7, n: 7 };
export const LEVELS = [1, 1, 0, 0.25, 0.42, 0.6, 0.8, 0];

export function cellOf(a: number, light: number) {
  const s = stageOf(a);
  if (s < 2) return s;
  if (s > 2) return 7;
  return light <= 0 ? 2 : light < 0.33 ? 3 : light < 0.5 ? 4 : light < 0.7 ? 5 : 6;
}
export const cabinCode = (light: number) => Math.min(7, Math.max(0, Math.round((1 - light) * 8)));

export const isWarning = (ch: number) => ch >= L.emA && ch <= L.always;

export function circuitAt(W: Pick<Wiring, 'hl' | 'ends'>, x: number, y: number, z: number, ch: number) {
  const e = z < 0 ? 0 : 1, q = e * 2 + (x < 0 ? 0 : 1), E = W.ends[e], inset = W.hl - Math.abs(z);
  if (ch === L.cabin) return CABIN + e;
  const far = inset < E.mid ? 0 : 1;
  if (y < E.split) return inset < E.cut ? -1 - q : q * PER + SIDE_A + far;
  return q * PER + (isWarning(ch) ? BAR_A + far : TOP);
}

const S = 19, CELL = 0.3;

function bulbsOf(m: Model): Bulb[] {
  const parts = m.lods?.[1] ?? m.lods?.[0];
  if (!parts) return [];
  const cells = new Map<number, Bulb>();
  for (const part of parts) {
    const a = part.geo?.attributes.position as THREE.InterleavedBufferAttribute | undefined;
    if (part.glass || !a?.data || a.data.stride !== S) continue;
    const b = a.data.array as ArrayLike<number>, I = part.geo.index?.array;
    if (!I) continue;
    for (let i = 0; i + 2 < I.length; i += 3) {
      const o = I[i] * S, w = b[o + 12];
      if (w < 0.5) continue;
      const ch = Math.round(w - Math.floor((w + 0.5) / FINISH_STEP) * FINISH_STEP);
      if (ch < 1 || ch > L.brake) continue;
      const p = I[i + 1] * S, q = I[i + 2] * S, x = (b[o] + b[p] + b[q]) / 3, y = (b[o + 1] + b[p + 1] + b[q + 1]) / 3, z = (b[o + 2] + b[p + 2] + b[q + 2]) / 3;
      const key = ((Math.floor(x / CELL) + 32) * 64 + Math.floor(y / CELL) + 8) * 4096 + (Math.floor(z / CELL) + 128) * 16 + ch;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { x0: x, x1: x, y0: y, y1: y, z0: z, z1: z, x, y, z, ch, }));
      grow(c, b[o], b[o + 1], b[o + 2]); grow(c, b[p], b[p + 1], b[p + 2]); grow(c, b[q], b[q + 1], b[q + 2]);
    }
  }
  const list = [...cells.values()].sort((p, q) => p.ch - q.ch || p.z0 - q.z0), out: Bulb[] = [];
  let from = 0;
  for (const c of list) {
    if (out[from] && out[from].ch !== c.ch) from = out.length;
    let into: Bulb | undefined;
    for (let i = from; i < out.length; i++) {
      const g = out[i], d = 0.1;
      if (c.x0 > g.x1 + d || c.x1 < g.x0 - d || c.y0 > g.y1 + d || c.y1 < g.y0 - d || c.z0 > g.z1 + d || c.z1 < g.z0 - d) continue;
      const o = into ?? c;
      if (Math.max(g.x1, o.x1) - Math.min(g.x0, o.x0) > 1.4 || Math.max(g.y1, o.y1) - Math.min(g.y0, o.y0) > 0.7 || Math.max(g.z1, o.z1) - Math.min(g.z0, o.z0) > 0.9) continue;
      grow(g, o.x0, o.y0, o.z0); grow(g, o.x1, o.y1, o.z1);
      if (into) { out.splice(out.indexOf(into), 1); i--; }
      into = g;
    }
    if (!into) out.push(c);
  }
  for (const g of out) { g.x = (g.x0 + g.x1) / 2; g.y = (g.y0 + g.y1) / 2; g.z = (g.z0 + g.z1) / 2; }
  return out;
}

function grow(c: Bulb, x: number, y: number, z: number) {
  if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
  if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
  if (z < c.z0) c.z0 = z; if (z > c.z1) c.z1 = z;
}

function choose(G: { at: number; by: number; n: number }, want: number, least: number, slack: number, spans: number[]) {
  let best = Math.min(G.n, Math.max(0, Math.round((want - G.at) / G.by))), score = Infinity;
  for (let k = 0; k <= G.n; k++) {
    const v = G.at + k * G.by;
    if (v < least || Math.abs(v - want) > slack) continue;
    let s = Math.abs(v - want);
    for (let i = 0; i < spans.length; i += 2) if (v > spans[i] - 0.04 && v < spans[i + 1] + 0.04) s += 10;
    if (s < score) { score = s; best = k; }
  }
  return best;
}

function lay(f: Fit, hl: number, e: number, all: Bulb[]): End {
  const here = all.filter((g) => g.ch !== L.cabin && (g.z < 0) === !e), inset = Math.max(0, hl - Math.abs(f.z));
  const tall: number[] = [], along: number[] = [];
  for (const g of here) tall.push(g.y0, g.y1);
  const ks = choose(SPLIT, Math.min(2.2, Math.max(1.8, f.y1 + 0.5)), Math.min(2.5, f.y1 + 0.1), 0.25, tall), split = SPLIT.at + ks * SPLIT.by;
  for (const g of here) if (g.y < split) along.push(hl - Math.max(Math.abs(g.z0), Math.abs(g.z1)), hl - Math.min(Math.abs(g.z0), Math.abs(g.z1)));
  const kc = choose(CUT, Math.min(inset + f.deep + 0.6, hl * 0.6), Math.min(inset + f.deep + 0.15, hl * 0.6), 0.4, along), cut = CUT.at + kc * CUT.by;
  const rest: number[] = [], run = Math.max(0.1, hl - cut);
  for (const g of here) if (g.y < split || isWarning(g.ch)) rest.push((hl - Math.max(Math.abs(g.z0), Math.abs(g.z1)) - cut) / run, (hl - Math.min(Math.abs(g.z0), Math.abs(g.z1)) - cut) / run);
  const km = choose(MID, 0.5, 0, 0.3, rest);
  return { cut, split, mid: cut + (hl - cut) * (MID.at + km * MID.by), inset, codes: [kc, ks, km] };
}

function wire(fits: [Fit, Fit], all: Bulb[], hl: number, hw: number, beacon?: ArrayLike<number>): Wiring {
  const W: Wiring = { hl, hw, ends: [lay(fits[0], hl, 0, all), lay(fits[1], hl, 1, all)], bulbs: Array.from({ length: CIRCUITS }, () => []), halo: [BAR_A, PER + BAR_A] };
  for (const g of all) {
    const c = circuitAt(W, g.x, g.y, g.z, g.ch);
    if (c >= 0) W.bulbs[c].push(g);
  }
  if (beacon) for (let s = 0; s < 2; s++) {
    const ch = s ? L.emB : L.emA, hx = s ? 0.4 : -0.4;
    let best = Infinity, pick = circuitAt(W, hx, Math.max(beacon[1], W.ends[beacon[2] < 0 ? 0 : 1].split + 0.01), beacon[2], ch);
    for (const g of all) {
      if (g.ch !== ch) continue;
      const d = Math.hypot(g.x - hx, g.y - beacon[1], g.z - beacon[2]) + (g.x * hx < 0 ? 3 : 0);
      if (d < best) { best = d; pick = circuitAt(W, g.x, g.y, g.z, ch); }
    }
    W.halo[s] = pick;
  }
  return W;
}

const known = new WeakMap<Model, Wiring>();
export function wiringOf(m: Model | null | undefined, hl: number, hw: number, head: ArrayLike<number>, tail: ArrayLike<number>): Wiring {
  if (!m?.head || !m.tail) return wire([guess(head), guess(tail)], [], hl, hw);
  let W = known.get(m);
  if (!W || W.hl !== hl) known.set(m, (W = wire(fitOf(m), bulbsOf(m), hl, hw, m.beacon)));
  return W;
}

export function packWiring(W: Wiring, hurt: Float32Array, light: Float32Array, D: Float32Array) {
  for (let q = 0; q < 4; q++) {
    let v = 0, k = 1;
    for (let i = 0; i < PER; i++, k *= 8) v += k * cellOf(hurt[q * PER + i], light[q * PER + i]);
    const [cut, split, mid] = W.ends[q >> 1].codes;
    D[HEAVY_SLOT * 4 + q] = 1 + v + k * (q & 1 ? split + 32 * mid : cut + 32 * cabinCode(light[CABIN + (q >> 1)]));
  }
}
