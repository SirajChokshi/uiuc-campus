
import type { Steps } from '../hero-pace.ts';
import type { Soup } from './peek-large-sight.ts';
import { reach, type Opening } from './peek-opening.ts';

export interface Reshaped { idx: Uint32Array;   once?: boolean;   pos?: Float32Array }

export const NEAR = 1.5;
const LEAFY = /foliage|leaf|leaves|plant|(^|_)trees?(_|\d|$)|bush|shrub|fern|(^|_)ivy|hedge|grass|flower|blossom|petal|branch|twig|frond|palm|vegetat|conifer/i;
const MADE = /perf|grill|grate|mesh|net|fence|rail|screen|lattice|wire|chain|glint|scroll|stack|book|blind|curtain|shade|fabric|cloth|lace|text|letter|logo|light|lamp/i;
export const leafy = (name: string) => (LEAFY.test(name) ? 1 : MADE.test(name) ? -1 : 0);

const nearWindow = (O: Opening[], x: number, y: number, z: number) => O.some((o) => reach(o, x, y, z) <= NEAR);

export function faceNear(S: Soup, t: number, O: Opening[]) {
  const P = S.P, o = t * 9;
  if (nearWindow(O, (P[o] + P[o + 3] + P[o + 6]) / 3, (P[o + 1] + P[o + 4] + P[o + 7]) / 3, (P[o + 2] + P[o + 5] + P[o + 8]) / 3)) return true;
  for (let k = 0; k < 9; k += 3) if (nearWindow(O, P[o + k], P[o + k + 1], P[o + k + 2])) return true;
  return false;
}

export function nearest(S: Soup, t: number, O: Opening[]) {
  let best: Opening | null = null, near = Infinity;
  for (const o of O) { const d = reach(o, S.P[t * 9], S.P[t * 9 + 1], S.P[t * 9 + 2]); if (d < near) { near = d; best = o; } }
  return best;
}
export const turned = (S: Soup, t: number, o: Opening) => S.N[t * 3] * (o.c[0] - S.P[t * 9]) + S.N[t * 3 + 1] * (o.c[1] - S.P[t * 9 + 1]) + S.N[t * 3 + 2] * (o.c[2] - S.P[t * 9 + 2]) < 0;

export function cardsOf(pos: Float32Array, idx: Uint32Array) {
  const n = pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i + 2 < idx.length; i += 3) { const a = find(idx[i]); up[find(idx[i + 1])] = a; up[find(idx[i + 2])] = a; }
  if (idx.length === n) {
    const same = (a: number, b: number) => pos[a * 3] === pos[b * 3] && pos[a * 3 + 1] === pos[b * 3 + 1] && pos[a * 3 + 2] === pos[b * 3 + 2];
    const normal = (i: number) => {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(m[0], m[1], m[2]) || 1;
      return m.map((x) => x / l);
    };
    for (let i = 0; i + 5 < idx.length; i += 3) {
      let shared = 0;
      for (let a = 0; a < 3; a++) for (let b = 3; b < 6; b++) if (same(idx[i + a], idx[i + b])) { shared++; break; }
      if (shared !== 2) continue;
      const m = normal(i), o = normal(i + 3);
      if (Math.abs(m[0] * o[0] + m[1] * o[1] + m[2] * o[2]) < 0.95) continue;
      up[find(idx[i + 3])] = find(idx[i]);
      i += 3;
    }
  }
  for (let i = 0; i < n; i++) up[i] = find(i);
  return up;
}

export interface Leaf { p: number; faces: number[]; w: number; cost: number; c: [number, number, number]; n: [number, number, number]; known: boolean }

const WIDEST = 1.6, FACES = 200;
const CELL = 0.75, CLUMP = 10;
export const WORTH = 1500;
const GROWN = 1.5;
const SHARE = 0.3, REST = 0.6;

export function leafOf(S: Soup, seen: Float32Array, p: number, l: number[], known: boolean): Leaf | null {
  if (l.length > FACES) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let w = 0, top = l[0];
  for (const t of l) {
    w += seen[t];
    if (S.area[t] > S.area[top]) top = t;
    for (let k = 0; k < 9; k++) { const v = S.P[t * 9 + k], j = k % 3; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  }
  if (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) > WIDEST) return null;
  return { p, faces: l, w, cost: l.length, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], n: [S.N[top * 3], S.N[top * 3 + 1], S.N[top * 3 + 2]], known };
}

const cellKey = (i: number, j: number, k: number) => ((i + 2048) * 4096 + (k + 2048)) * 1024 + ((j + 512) & 1023);
const cellOf = (c: Leaf['c'], s: number): [number, number, number] => [Math.floor(c[0] / s), Math.floor(c[1] / s), Math.floor(c[2] / s)];

export function clumps(all: Leaf[]) {
  const G = 1.5, cells = new Map<number, { n: number; m: number[] }>();
  for (const f of all) {
    const [i, j, k] = cellOf(f.c, G), key = cellKey(i, j, k);
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { n: 0, m: [0, 0, 0, 0, 0, 0] }));
    const [x, y, z] = f.n, m = c.m;
    c.n++; m[0] += x * x; m[1] += y * y; m[2] += z * z; m[3] += x * y; m[4] += x * z; m[5] += y * z;
  }
  const judged = new Map<number, boolean>(), inside: Leaf[] = [], rest: Leaf[] = [];
  for (const f of all) {
    const [i, j, k] = cellOf(f.c, G), key = cellKey(i, j, k) * 2 + (f.known ? 1 : 0);
    let ok = judged.get(key);
    if (ok === undefined) {
      let n = 0; const m = [0, 0, 0, 0, 0, 0];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const q = cells.get(cellKey(i + a, j + b, k + c));
        if (q) { n += q.n; for (let e = 0; e < 6; e++) m[e] += q.m[e]; }
      }
      const agree = (m[0] * m[0] + m[1] * m[1] + m[2] * m[2] + 2 * (m[3] * m[3] + m[4] * m[4] + m[5] * m[5])) / (n * n);
      ok = n >= CLUMP && agree < (f.known ? 0.85 : 0.6);
      judged.set(key, ok);
    }
    (ok ? inside : rest).push(f);
  }
  return { inside, rest };
}

export const allowance = (leaves: number, rest: number, budget: number) =>
  leaves + rest <= budget ? leaves : Math.min(leaves, Math.max(budget * SHARE, budget - Math.max(rest * REST, Math.min(rest, budget * 0.4))));

const hash = (i: number) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

export function* sparse(leaves: Leaf[], most: number): Steps<{ kept: Leaf[]; grow: number }> {
  const total = leaves.reduce((n, f) => n + f.cost, 0);
  if (total <= most) return { kept: leaves, grow: 1 };
  const r = Math.max(0, most / total), cells = new Map<number, Leaf[]>();
  for (const f of leaves) {
    const [i, j, k] = cellOf(f.c, CELL), key = cellKey(i, j, k), l = cells.get(key);
    if (l) l.push(f); else cells.set(key, [f]);
  }
  yield;
  const kept: Leaf[] = [];
  let credit = 0, used = 0, n = 0;
  for (const key of [...cells.keys()].sort((a, b) => a - b)) {
    const l = cells.get(key)!, mean = l.reduce((s, f) => s + f.w, 0) / l.length || 1;
    const order = l.map((f) => ({ f, k: Math.log(1 - hash(f.faces[0]) * 0.999999) / (0.5 + Math.min(2, f.w / mean)) })).sort((a, b) => b.k - a.k);
    credit += r * l.reduce((s, f) => s + f.cost, 0);
    for (const { f } of order) {
      if (credit <= 0) break;
      if (used + f.cost > most || (f.cost > credit * 2 && kept.length)) continue;
      kept.push(f); credit -= f.cost; used += f.cost;
    }
    if ((n += l.length) > 4000) { n = 0; yield; }
  }
  return { kept, grow: Math.min(GROWN, (1 / Math.max(r, 0.05)) ** 0.3) };
}

export function enlarge(src: Float32Array, out: Float32Array, idx: Uint32Array, from: number, faces: number[], grow: number, done: Uint8Array) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of faces) for (let c = 0; c < 3; c++) { const v = idx[(t - from) * 3 + c] * 3; for (let k = 0; k < 3; k++) { const x = src[v + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; } }
  for (const t of faces) for (let c = 0; c < 3; c++) {
    const i = idx[(t - from) * 3 + c];
    if (done[i]) continue;
    done[i] = 1;
    for (let k = 0; k < 3; k++) { const m = (lo[k] + hi[k]) / 2; out[i * 3 + k] = m + (src[i * 3 + k] - m) * grow; }
  }
}

export function partOf(v: Float32Array, i: Uint32Array, from: number, to: number, stride: number) {
  const map = new Int32Array(v.length / stride).fill(-1), idx = new Uint32Array(to - from);
  let n = 0;
  for (let k = from; k < to; k++) { const a = i[k]; if (map[a] < 0) map[a] = n++; idx[k - from] = map[a]; }
  const out = new Float32Array(n * stride);
  for (let a = 0; a < map.length; a++) if (map[a] >= 0) out.set(v.subarray(a * stride, a * stride + stride), map[a] * stride);
  return { v: out, i: idx };
}
