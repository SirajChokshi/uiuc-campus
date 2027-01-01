import type * as THREE from 'three';
import { finish, type Steps } from '../dooranim/steps.ts';
import { FINISH, FINISH_STEP } from '../finish.ts';
import { vehicleGeometry } from '../mesh.ts';
import type { Model, Part } from '../model.ts';

const S = 19;
const COLS = 32, ROW = 0.02, ROWS = 64;
const NONE = -9;
const TRIM = 1, PAINT = 2, LAMP = 3;

export interface Band {
  end: number;
  low: number; high: number;
  deep: number;
  face: number;
}

export interface Bumper {
  band: Band;
  parts: Part[];
  from: Part[];
  mid: [number, number, number];
  size: [number, number, number];
}

interface Mesh { b: Float32Array; I: ArrayLike<number>; part: Part }

function meshesOf(parts: Part[]): Mesh[] {
  const out: Mesh[] = [];
  for (const part of parts) {
    const a = part.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined;
    if (part.glass || part.skin?.alphaTest || !a?.data || a.data.stride !== S || !part.geo.index) continue;
    out.push({ b: a.data.array as Float32Array, I: part.geo.index.array, part });
  }
  return out;
}

function stuff(b: Float32Array, o: number) {
  if (b[o + 18] !== 0) return 0;
  const w = b[o + 12], f = Math.floor((w + 0.5) / FINISH_STEP);
  if (f === FINISH.wheel || f === FINISH.cabin) return 0;
  return f === FINISH.lamp || w - f * FINISH_STEP > 0.5 ? LAMP : b[o + 11] > 1.5 ? PAINT : TRIM;
}

interface Face { d: Float32Array; k: Uint8Array }

function* faceOf(meshes: Mesh[], end: number, hw: number, hl: number): Steps<Face> {
  const d = new Float32Array(COLS * ROWS).fill(NONE), k = new Uint8Array(COLS * ROWS);
  for (const mesh of meshes) for (let i = 0; i < mesh.I.length; i += 3000) { faceSome(mesh, i, Math.min(mesh.I.length, i + 3000), d, k, -end, hw, hl); yield; }
  return { d, k };
}

function faceSome({ b, I }: Mesh, from: number, to: number, d: Float32Array, k: Uint8Array, sg: number, hw: number, hl: number) {
  const cw = (2 * hw) / COLS;
  for (let i = from; i < to; i += 3) {
    const o0 = I[i] * S, o1 = I[i + 1] * S, o2 = I[i + 2] * S;
    const z0 = b[o0 + 2] * sg, z1 = b[o1 + 2] * sg, z2 = b[o2 + 2] * sg;
    if (Math.max(z0, z1, z2) < hl - 0.9) continue;
    const y0 = b[o0 + 1] / ROW, y1 = b[o1 + 1] / ROW, y2 = b[o2 + 1] / ROW;
    if (Math.min(y0, y1, y2) >= ROWS) continue;
    const s = stuff(b, o0);
    if (!s) continue;
    const x0 = (b[o0] + hw) / cw, x1 = (b[o1] + hw) / cw, x2 = (b[o2] + hw) / cw;
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(det) < 1e-9) continue;
    const r1 = Math.min(ROWS - 1, Math.floor(Math.max(y0, y1, y2))), c1 = Math.min(COLS - 1, Math.floor(Math.max(x0, x1, x2)));
    for (let r = Math.max(0, Math.floor(Math.min(y0, y1, y2))); r <= r1; r++) for (let c = Math.max(0, Math.floor(Math.min(x0, x1, x2))); c <= c1; c++) {
      const x = c + 0.5 - x2, y = r + 0.5 - y2;
      const u = ((y1 - y2) * x + (x2 - x1) * y) / det, v = ((y2 - y0) * x + (x0 - x2) * y) / det, t = 1 - u - v;
      if (u < -0.02 || v < -0.02 || t < -0.02) continue;
      const z = u * z0 + v * z1 + t * z2, j = r * COLS + c;
      if (z > d[j]) { d[j] = z; k[j] = s; }
    }
  }
}

const C0 = 4, C1 = COLS - 4, SPAN = C1 - C0;

function* bandOf(m: Pick<Model, 'spec' | 'wheels' | 'wheelR' | 'head' | 'tail'>, meshes: Mesh[], end: number): Steps<Band | null> {
  const hw = m.spec.w / 2, hl = m.spec.l / 2, { d, k } = yield* faceOf(meshes, end, hw, hl);
  const reach = new Float32Array(ROWS).fill(NONE), paint = new Float32Array(ROWS), lamps = new Float32Array(ROWS);
  const row: number[] = [];
  for (let r = 0; r < ROWS; r++) {
    row.length = 0;
    let p = 0, n = 0;
    for (let c = 0; c < COLS; c++) {
      const j = r * COLS + c, u = Math.abs((c + 0.5) / COLS * 2 - 1);
      if (k[j] === LAMP && u > 0.4) lamps[r]++;
      if (c < C0 || c >= C1 || !k[j]) continue;
      n++;
      if (k[j] === PAINT) p++;
      if (u > 0.4) row.push(d[j]);
    }
    if (n < SPAN * 0.55 || row.length < 5) continue;
    row.sort((a, b) => a - b);
    reach[r] = row[Math.floor(row.length * 0.6)];
    paint[r] = p / n;
  }
  const lampY = (end > 0 ? m.head : m.tail)?.[1] || 0.7;
  let face = NONE;
  for (let r = 4; r < Math.min(ROWS, Math.max(30, lampY / ROW)); r++) face = Math.max(face, reach[r]);
  if (face === NONE) return null;
  const on = (r: number) => reach[r] > face - 0.2;
  let lo = 0;
  while (lo < ROWS - 8 && !(on(lo) && on(lo + 1))) lo++;
  if (lo >= ROWS - 8) return null;

  const tall = m.spec.h > 1.8, tallest = tall ? 17 : end > 0 ? 19 : 18, least = tall ? 4 : 13;
  let lamp = ROWS;
  for (let r = Math.max(lo + 8, Math.floor((lampY - 0.3) / ROW)); r < ROWS - 2; r++) if (lamps[r] >= 2 && lamps[r + 1] >= 2 && lamps[r + 2] >= 2) { lamp = r; break; }
  const mean = (r: number, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += paint[Math.max(0, Math.min(ROWS - 1, r + i))]; return s / n; };
  const top = (r: number, n: number) => { let s = NONE; for (let i = 0; i < n; i++) s = Math.max(s, reach[Math.max(0, Math.min(ROWS - 1, r + i))]); return s; };

  let hi = -1;
  const last = Math.min(lamp, lo + tallest + (tall ? 10 : 0), ROWS - 8);
  for (let r = last; r >= lo + least; r--) {
    const under = top(r - 5, 5), jut = under - top(r + 2, 6);
    if (jut > (hi < 0 ? 0.08 : 0.18) && reach[r] < under - 0.04 && top(r - 2, 2) >= under - 0.04) hi = r + 1;
  }
  for (let r = lo + least; r < (hi < 0 ? last : hi); r++) if (mean(r - 5, 5) < 0.25 && mean(r, 5) > 0.6 && paint[r] > 0.4) { hi = r; break; }
  if (hi < 0) hi = Math.max(lo + 9, Math.min(lamp, lo + tallest));
  hi = Math.min(hi, 45);
  lo = Math.min(30, Math.max(lo, hi - tallest));
  hi = Math.max(hi, lo + 8);

  let front = NONE;
  for (let r = lo; r < hi; r++) front = Math.max(front, reach[r]);
  let corner = front;
  for (let r = lo; r < hi; r++) for (const c of [2, 3, COLS - 4, COLS - 3]) if (k[r * COLS + c]) corner = Math.min(corner, d[r * COLS + c]);
  let arch = hl;
  for (const w of m.wheels ?? []) if (w.z * -end > 0) arch = Math.min(arch, hl - Math.abs(w.z) - m.wheelR - 0.06);
  const inset = hl - front, wrap = Math.max(0.24, Math.min(0.34, front - corner + 0.06));
  return snapped({ end, low: lo * ROW, high: hi * ROW, deep: Math.max(inset + 0.14, Math.min(inset + wrap, arch)), face: front });
}

const q = (x: number) => Math.max(0, Math.min(31, Math.round(x / ROW)));
const snapped = (b: Band): Band => ({ ...b, low: q(b.low) * ROW, high: (q(b.low) + 8 + Math.min(15, q(b.high - b.low) - 8)) * ROW, deep: q(b.deep) * ROW });

export const packBand = (b: Band) => 1 + (b.end < 0 ? 1 : 0) + 2 * (q(b.low) + 32 * ((q(b.high - b.low) - 8) + 16 * q(b.deep)));

type V = Float32Array;
function clip(poly: V[], inside: (v: V) => number): V[] {
  const out: V[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = inside(a), db = inside(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db), v = new Float32Array(S);
      for (let j = 0; j < S; j++) v[j] = a[j] + (b[j] - a[j]) * t;
      const n = t < 0.5 ? a : b;
      v[11] = n[11]; v[12] = n[12];
      out.push(v);
    }
  }
  return out;
}

export function cutBumper(m: Model, parts: Part[], end: number, band?: Band | null): Bumper | null { return finish(cuttingBumper(m, parts, end, band)); }

export function* cuttingBumper(m: Model, parts: Part[], end: number, band?: Band | null): Steps<Bumper | null> {
  const meshes = meshesOf(parts);
  band ??= yield* bandOf(m, meshes, end);
  if (!band) return null;
  yield;
  const { low, high } = band, sg = -end, back = m.spec.l / 2 - band.deep;
  const fore = band.face + 0.12;
  const planes = [(v: V) => v[1] - low, (v: V) => high - v[1], (v: V) => v[2] * sg - back, (v: V) => fore - v[2] * sg];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const cut: { part: Part; buf: number[]; idx: number[] }[] = [];
  for (const { b, I, part } of meshes) {
    const buf: number[] = [], idx: number[] = [], kept = new Map<number, number>();
    const put = (v: ArrayLike<number>, o = 0) => {
      for (let j = 0; j < S; j++) buf.push(v[o + j]);
      for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j], v[o + j]); max[j] = Math.max(max[j], v[o + j]); }
      return buf.length / S - 1;
    };
    for (let i = 0; i < I.length; i += 3) {
      if (i % 3000 === 2997) yield;
      const o0 = I[i] * S, o1 = I[i + 1] * S, o2 = I[i + 2] * S;
      const z0 = b[o0 + 2] * sg, z1 = b[o1 + 2] * sg, z2 = b[o2 + 2] * sg;
      if ((z0 < back && z1 < back && z2 < back) || (z0 > fore && z1 > fore && z2 > fore)) continue;
      const y0 = b[o0 + 1], y1 = b[o1 + 1], y2 = b[o2 + 1];
      if ((y0 < low && y1 < low && y2 < low) || (y0 > high && y1 > high && y2 > high) || !stuff(b, o0)) continue;
      if (Math.min(z0, z1, z2) >= back && Math.max(z0, z1, z2) <= fore && Math.min(y0, y1, y2) >= low && Math.max(y0, y1, y2) <= high) {
        for (let j = 0; j < 3; j++) {
          let n = kept.get(I[i + j]);
          if (n === undefined) kept.set(I[i + j], (n = put(b, I[i + j] * S)));
          idx.push(n);
        }
        continue;
      }
      let poly: V[] = [o0, o1, o2].map((o) => b.slice(o, o + S));
      for (const f of planes) if (poly.length) poly = clip(poly, f);
      if (poly.length < 3) continue;
      const n = put(poly[0]);
      for (let j = 1; j < poly.length; j++) put(poly[j]);
      for (let j = 1; j < poly.length - 1; j++) idx.push(n, n + j, n + j + 1);
    }
    if (idx.length) cut.push({ part, buf, idx });
  }
  if (!cut.length || max[0] - min[0] < m.spec.w * 0.5) return null;
  yield;
  const half = Math.max(-min[0], max[0]);
  min.fill(Infinity); max.fill(-Infinity);
  for (const { buf } of cut) for (let o = 0; o < buf.length; o += S) {
    const t = Math.max(0, buf[o] / half - 0.25) / 0.75;
    buf[o + 2] -= sg * 0.05 * t * t;
    buf[o + 1] += 0.03 * t * t;
    for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j], buf[o + j]); max[j] = Math.max(max[j], buf[o + j]); }
  }
  const out = cut.map(({ part, buf, idx }): Part => {
    const n = buf.length / S, all = new Float32Array(buf.length * 2);
    all.set(buf);
    for (let o = 0; o < buf.length; o += S) {
      all[o + 12] = Math.floor((all[o + 12] + 0.5) / FINISH_STEP) * FINISH_STEP;
      const w = o + buf.length;
      all.copyWithin(w, o, o + S);
      for (let j = 0; j < 3; j++) { all[w + j] -= all[o + 3 + j] * 0.006; all[w + 3 + j] = -all[o + 3 + j]; all[w + 6 + j] = 0.03; }
      all[w + 9] = 0.8; all[w + 10] = 0; all[w + 11] = 0; all[w + 12] = all[o + 12] ? FINISH.trim * FINISH_STEP : 0;
    }
    const index = new (n * 2 > 65535 ? Uint32Array : Uint16Array)(idx.length * 2);
    index.set(idx);
    for (let i = 0; i < idx.length; i += 3) { index[idx.length + i] = idx[i] + n; index[idx.length + i + 1] = idx[i + 2] + n; index[idx.length + i + 2] = idx[i + 1] + n; }
    return { geo: vehicleGeometry(all, index), skin: part.skin };
  });
  return { band, parts: out, from: parts, mid: [0, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size: [2 * half, max[1] - min[1], max[2] - min[2]] };
}
