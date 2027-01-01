import type * as THREE from 'three/webgpu';
import type { Piece } from '../authored.ts';
import type { Body } from '../body.ts';
import { cabinPieces } from '../kit/outline.ts';
import { skinValues } from '../lanes/draw/skinread.ts';
import type { Look } from '../looks.ts';
import { K, type MeshData } from '../mesh.ts';
import { HEAD, NB, NECK, clav } from '../rig.ts';

export interface Skin { n: number; pos: Float32Array; bone: Uint8Array; w: Float32Array }

const make = (n: number): Skin => ({ n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) });

export function join(list: Skin[]): Skin {
  const out = make(list.reduce((s, q) => s + q.n, 0));
  let o = 0;
  for (const q of list) { out.pos.set(q.pos.subarray(0, q.n * 3), o * 3); out.bone.set(q.bone.subarray(0, q.n * 4), o * 4); out.w.set(q.w.subarray(0, q.n * 4), o * 4); o += q.n; }
  return out;
}

export function authoredSkin(level: Piece[]): Skin {
  const pieces = cabinPieces(level);
  const total = pieces.reduce((s, p) => s + p.geometry.attributes.position.count, 0), out = make(total);
  let o = 0;
  for (const { geometry } of pieces) {
    const P = geometry.attributes.position.array, B = skinValues(geometry.attributes.aBones), W = skinValues(geometry.attributes.aWeights), n = P.length / 3;
    out.pos.set(P, o * 3);
    for (let i = 0; i < n * 4; i++) { out.bone[o * 4 + i] = B[i]; out.w[o * 4 + i] = W[i]; }
    o += n;
  }
  return out;
}

export function generatedSkin(d: MeshData, L: Look, body?: Body, propsOnly = false, only?: ArrayLike<number>): Skin {
  let ids: ArrayLike<number> = only ?? [];
  if (!only) {
    const seen = new Uint8Array(d.pos.length / 3), list: number[] = [];
    for (const p of d.parts) {
      if (p.part ? !(L.parts & (1 << (p.part - 1))) : propsOnly) continue;
      for (let i = p.start; i < p.start + p.count; i++) { const v = d.index[i]; if (!seen[v]) { seen[v] = 1; list.push(v); } }
    }
    ids = list;
  }
  const out = make(ids.length), heavy = L.weight * 1.5, face = body?.faces[L.face], fw = Math.min(L.faceW, 1.9);
  for (let k = 0; k < ids.length; k++) {
    const i = ids[k], s = i * 4, plain = d.skin[s + 3] % 16 === K.body, f = plain && face && d.info[s + 3] <= body!.meta.nface ? (d.info[s + 3] - 1) * 3 : -1;
    for (let c = 0; c < 3; c++) {
      const j = i * 3 + c;
      out.pos[k * 3 + c] = d.pos[j] + d.fem[j] * L.fem + d.heavy[j] * heavy + d.musc[j] * L.muscle + (plain ? d.cloth[j] * L.loose : 0) + (f >= 0 ? face![f + c] * fw : 0);
    }
    out.bone[k * 4] = d.skin[s]; out.w[k * 4] = d.skin[s + 2]; out.bone[k * 4 + 1] = d.skin[s + 1]; out.w[k * 4 + 1] = 1 - d.skin[s + 2];
  }
  return out;
}

function spread(n: number) {
  const out: number[] = [0, 1, 0, 0, -1, 0, 1, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, -1];
  for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; out.push(r * Math.cos(a), y, r * Math.sin(a)); }
  return Float32Array.from(out);
}
const FINE = spread(26), COARSE = spread(8);

function outline(n: number, pos: ArrayLike<number>, lead: (i: number) => number): number[] {
  const groups = new Map<number, { D: Float32Array; best: Float32Array; at: Int32Array }>(), direct: ({ D: Float32Array; best: Float32Array; at: Int32Array } | undefined)[] = [];
  for (let i = 0; i < n; i++) {
    const k = lead(i);
    if (k < 0) continue;
    let g = direct[k];
    if (!g) {
      const b = k & 31, D = b === HEAD ? FINE : COARSE;
      groups.set(k, (direct[k] = g = { D, best: new Float32Array(D.length / 3).fill(-Infinity), at: new Int32Array(D.length / 3) }));
    }
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], D = g.D, B = g.best;
    for (let q = 0, j = 0; q < B.length; q++, j += 3) { const v = x * D[j] + y * D[j + 1] + z * D[j + 2]; if (v > B[q]) { B[q] = v; g.at[q] = i; } }
  }
  const keep = new Set<number>();
  for (const g of groups.values()) for (const i of g.at) keep.add(i);
  return [...keep];
}

const SLICE = 0.05;
const trunk = (b: number) => b <= NECK || b === clav(0) || b === clav(1);

function backOf(s: Skin, keep: Set<number>) {
  const P = s.pos, best = new Map<number, number>();
  for (let i = 0; i < s.n; i++) {
    if (!trunk(s.bone[i * 4])) continue;
    const k = Math.floor(P[i * 3 + 1] / SLICE), b = best.get(k);
    if (b === undefined || P[i * 3 + 2] > P[b * 3 + 2]) best.set(k, i);
  }
  for (const i of best.values()) keep.add(i);
}

export function bound(s: Skin): Skin {
  const keep = new Set(outline(s.n, s.pos, (i) => s.bone[i * 4]));
  backOf(s, keep);
  const ids = [...keep], out = make(ids.length);
  ids.forEach((i, k) => { out.pos.set(s.pos.subarray(i * 3, i * 3 + 3), k * 3); out.bone.set(s.bone.subarray(i * 4, i * 4 + 4), k * 4); out.w.set(s.w.subarray(i * 4, i * 4 + 4), k * 4); });
  return out;
}

const outlines = new WeakMap<MeshData, Map<number, number[]>>();
export function generatedHull(d: MeshData, L: Look, body?: Body, propsOnly = false): Skin {
  let by = outlines.get(d);
  if (!by) {
    outlines.set(d, (by = new Map()));
    const part = new Int32Array(d.pos.length / 3).fill(-1);
    for (const p of d.parts) for (let i = p.start; i < p.start + p.count; i++) part[d.index[i]] = p.part;
    for (const i of outline(part.length, d.pos, (q) => (part[q] < 0 ? -1 : part[q] * 32 + (d.skin[q * 4 + 2] >= 0.5 ? d.skin[q * 4] : d.skin[q * 4 + 1])))) {
      let l = by.get(part[i]); if (!l) by.set(part[i], (l = [])); l.push(i);
    }
  }
  const ids: number[] = [];
  for (const [p, l] of by) if (p ? L.parts & (1 << (p - 1)) : !propsOnly) ids.push(...l);
  const s = generatedSkin(d, L, body, propsOnly, ids);
  for (let k = 0; k < s.n * 4; k += 4) if (s.w[k] < s.w[k + 1]) { [s.bone[k], s.bone[k + 1]] = [s.bone[k + 1], s.bone[k]]; [s.w[k], s.w[k + 1]] = [s.w[k + 1], s.w[k]]; }
  return s;
}

export function matrices(row: ArrayLike<number>, o: number, M: Float32Array) {
  for (let b = 0; b < NB; b++, o += 8) {
    const x = row[o], y = row[o + 1], z = row[o + 2], w = row[o + 3], m = b * 12;
    M[m] = 1 - 2 * (y * y + z * z); M[m + 1] = 2 * (x * y - z * w); M[m + 2] = 2 * (x * z + y * w); M[m + 3] = row[o + 4];
    M[m + 4] = 2 * (x * y + z * w); M[m + 5] = 1 - 2 * (x * x + z * z); M[m + 6] = 2 * (y * z - x * w); M[m + 7] = row[o + 5];
    M[m + 8] = 2 * (x * z - y * w); M[m + 9] = 2 * (y * z + x * w); M[m + 10] = 1 - 2 * (x * x + y * y); M[m + 11] = row[o + 6];
  }
  return M;
}

export function pose(s: Skin, M: Float32Array, out: Float32Array, k = 1, ox = 0, oy = 0, oz = 0) {
  const P = s.pos, B = s.bone, W = s.w;
  for (let i = 0; i < s.n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let X = 0, Y = 0, Z = 0;
    for (let j = i * 4, e = j + 4; j < e; j++) {
      const w = W[j]; if (!w) continue;
      const m = B[j] * 12;
      X += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]); Y += w * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]); Z += w * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
    }
    out[i * 3] = X * k + ox; out[i * 3 + 1] = Y * k + oy; out[i * 3 + 2] = Z * k + oz;
  }
  return out;
}
