import { MeshoptSimplifier as M } from 'three/addons/libs/meshopt_simplifier.module.js';

export interface Added { from: number[]; like: number[]; uv: number[] }

type V3 = [number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (P: Float32Array, i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];

function nearest(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [0, 1 - w, w]; }
  const s = 1 / (va + vb + vc), v = vb * s, w = vc * s;
  return [1 - v - w, v, w];
}

export function areaOf(index: Uint32Array, pos: Float32Array) {
  let s = 0;
  for (let t = 0; t < index.length; t += 3) {
    const a = at(pos, index[t]), n = cross(sub(at(pos, index[t + 1]), a), sub(at(pos, index[t + 2]), a));
    s += Math.hypot(n[0], n[1], n[2]) / 2;
  }
  return s;
}

export class Shape {
  private index: Uint32Array; private pos: Float32Array; private uv: Float32Array;
  private Q: Float32Array; private src: number[] = []; private twins: number[][] = []; private place = new Map<number, number>();
  private W: Uint32Array; private A: Float32Array; private weights: number[];
  private piece: Int32Array; private pieces: number[][] = [];
  private corners: V3[][]; private facing: V3[]; private bounds: Float32Array;
  private made = new Map<string, number>();
  private kind: (u: number, v: number) => number;

  constructor(index: Uint32Array, pos: Float32Array, nrm: Float32Array, uv: Float32Array, attrs: Float32Array, weights: number[], kind: (u: number, v: number) => number) {
    this.index = index; this.pos = pos; this.uv = uv; this.weights = weights; this.kind = kind;
    const key = new Map<string, number>(), Q: number[] = [], A: number[] = [], wide = weights.length;
    for (const v of index) {
      if (this.place.has(v)) continue;
      const k = `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`;
      let q = key.get(k);
      if (q === undefined) {
        key.set(k, (q = this.src.length)); this.src.push(v); this.twins.push([]);
        Q.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        for (let i = 0; i < wide; i++) A.push(attrs[v * wide + i]);
      }
      this.place.set(v, q); this.twins[q].push(v);
    }
    this.Q = Float32Array.from(Q); this.A = Float32Array.from(A);
    this.W = this.closed(nrm);

    const up = new Map<number, number>();
    const root = (v: number) => { let r = v; while (up.get(r) !== r) r = up.get(r)!; while (v !== r) { const n = up.get(v)!; up.set(v, r); v = n; } return r; };
    for (const v of index) up.set(v, v);
    for (let t = 0; t < index.length; t += 3) { const r = root(index[t]); up.set(root(index[t + 1]), r); up.set(root(index[t + 2]), r); }
    const ids = new Map<number, number>(), n = index.length / 3;
    this.piece = new Int32Array(n); this.corners = []; this.facing = []; this.bounds = new Float32Array(n * 6);
    for (let t = 0; t < n; t++) {
      const r = root(index[t * 3]);
      let id = ids.get(r);
      if (id === undefined) { ids.set(r, (id = this.pieces.length)); this.pieces.push([]); }
      this.piece[t] = id; this.pieces[id].push(t);
      const c = [0, 1, 2].map((e) => at(pos, index[t * 3 + e]));
      this.corners.push(c);
      for (let k = 0; k < 3; k++) { this.bounds[t * 6 + k] = Math.min(c[0][k], c[1][k], c[2][k]); this.bounds[t * 6 + 3 + k] = Math.max(c[0][k], c[1][k], c[2][k]); }
      const f = cross(sub(c[1], c[0]), sub(c[2], c[0])), l = Math.hypot(f[0], f[1], f[2]) || 1;
      this.facing.push([f[0] / l, f[1] / l, f[2] / l]);
    }
  }

  private closed(nrm: Float32Array) {
    const T: number[][] = [], seen = new Set<string>(), I = this.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = [this.place.get(I[t])!, this.place.get(I[t + 1])!, this.place.get(I[t + 2])!];
      if (a[0] === a[1] || a[1] === a[2] || a[0] === a[2]) continue;
      const k = [...a].sort((x, y) => x - y).join();
      if (seen.has(k)) continue;
      seen.add(k); T.push(a);
    }
    const edges = new Map<number, number[]>(), n = this.src.length, edge = (x: number, y: number) => (x < y ? x * n + y : y * n + x);
    T.forEach((a, i) => { for (let e = 0; e < 3; e++) { const k = edge(a[e], a[(e + 1) % 3]), l = edges.get(k); if (l) l.push(i); else edges.set(k, [i]); } });
    const done = new Uint8Array(T.length);
    for (let s = 0; s < T.length; s++) {
      if (done[s]) continue;
      done[s] = 1;
      const group = [s];
      let agree = 0;
      for (let g = 0; g < group.length; g++) {
        const i = group[g], a = T[i], p = at(this.Q, a[0]), f = cross(sub(at(this.Q, a[1]), p), sub(at(this.Q, a[2]), p));
        agree += dot(f, at(nrm, this.src[a[0]]));
        for (let e = 0; e < 3; e++) {
          const x = a[e], y = a[(e + 1) % 3], l = edges.get(edge(x, y))!;
          if (l.length !== 2) continue;
          const j = l[0] === i ? l[1] : l[0];
          if (done[j]) continue;
          done[j] = 1;
          const b = T[j];
          if (b[(b.indexOf(x) + 1) % 3] === y) [b[1], b[2]] = [b[2], b[1]];
          group.push(j);
        }
      }
      if (agree < 0) for (const i of group) { const a = T[i]; [a[1], a[2]] = [a[2], a[1]]; }
    }
    return Uint32Array.from(T.flat());
  }

  cut(tris: number, stray: number, added: Added): Uint32Array {
    const target = Math.max(1, Math.floor(tris)) * 3, wide = this.weights.length;
    if (this.W.length <= target) return this.index;
    let best: Uint32Array | null = null;
    for (const flags of [['LockBorder', 'ErrorAbsolute'], ['ErrorAbsolute'], ['Prune', 'ErrorAbsolute']] as ('LockBorder' | 'Prune' | 'ErrorAbsolute')[][]) {
      const [out] = M.simplifyWithAttributes(this.W, this.Q, 3, this.A, wide, this.weights, null, target, stray, flags);
      if (out.length && (!best || out.length < best.length)) best = out;
      if (out.length && out.length <= target) break;
    }
    return best ? this.dress(best, added) : this.index;
  }

  private near(p: V3, list: ArrayLike<number>, face: V3 | null): [number, V3] {
    let best = -1, bw: V3 = [1, 0, 0], bd = Infinity;
    const B = this.bounds;
    for (let i = 0; i < list.length; i++) {
      const t = list[i], o = t * 6;
      const ex = Math.max(B[o] - p[0], 0, p[0] - B[o + 3]), ey = Math.max(B[o + 1] - p[1], 0, p[1] - B[o + 4]), ez = Math.max(B[o + 2] - p[2], 0, p[2] - B[o + 5]);
      if (ex * ex + ey * ey + ez * ez >= bd) continue;
      const [a, b, c] = this.corners[t], w = nearest(p, a, b, c);
      const x = a[0] * w[0] + b[0] * w[1] + c[0] * w[2] - p[0], y = a[1] * w[0] + b[1] * w[1] + c[1] * w[2] - p[1], z = a[2] * w[0] + b[2] * w[1] + c[2] * w[2] - p[2];
      let d = x * x + y * y + z * z;
      if (face) d += 1e-4 * (1 - Math.abs(dot(face, this.facing[t])));
      if (d < bd) { bd = d; best = t; bw = w; }
    }
    return [best < 0 ? list[0] : best, bw];
  }

  private uvAt(t: number, w: V3): [number, number] {
    const I = this.index, U = this.uv;
    let u = 0, v = 0;
    for (let e = 0; e < 3; e++) { const i = I[t * 3 + e] * 2; u += U[i] * w[e]; v += U[i + 1] * w[e]; }
    return [u, v];
  }

  private on(list: number[], u: number, v: number) {
    const I = this.index, U = this.uv;
    for (const t of list) {
      const a = I[t * 3] * 2, b = I[t * 3 + 1] * 2, c = I[t * 3 + 2] * 2;
      const bx = U[b] - U[a], by = U[b + 1] - U[a + 1], cx = U[c] - U[a], cy = U[c + 1] - U[a + 1], det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-14) continue;
      const px = u - U[a], py = v - U[a + 1], s = (px * cy - py * cx) / det, r = (bx * py - by * px) / det;
      if (s >= -1e-4 && r >= -1e-4 && s + r <= 1 + 1e-4) return true;
    }
    return false;
  }

  private dress(out: Uint32Array, added: Added): Uint32Array {
    const res = new Uint32Array(out.length), all = Int32Array.from({ length: this.piece.length }, (_, i) => i), base = this.pos.length / 3;
    for (let t = 0; t < out.length; t += 3) {
      const q = [out[t], out[t + 1], out[t + 2]], p = q.map((i) => at(this.Q, i));
      const f = cross(sub(p[1], p[0]), sub(p[2], p[0])), l = Math.hypot(f[0], f[1], f[2]) || 1, face: V3 = [f[0] / l, f[1] / l, f[2] / l];
      const kinds = new Map<number, [number, V3][]>();
      for (const [x, y, z] of SAMPLES) {
        const s: V3 = [p[0][0] * x + p[1][0] * y + p[2][0] * z, p[0][1] * x + p[1][1] * y + p[2][1] * z, p[0][2] * x + p[1][2] * y + p[2][2] * z];
        const h = this.near(s, all, face), k = this.kind(...this.uvAt(h[0], h[1])), l = kinds.get(k);
        if (l) l.push(h); else kinds.set(k, [h]);
      }
      let won: [number, V3][] = [], kind = 0;
      for (const [k, l] of kinds) if (l.length > won.length) { won = l; kind = k; }
      const [c, cw] = won[0], list = this.pieces[this.piece[c]], centre = this.uvAt(c, cw);
      let uvs = p.map((x) => { const [s, w] = this.near(x, list, null); return this.uvAt(s, w); });
      for (let k = 0; k < 4 && !this.inside(list, uvs, kind); k++) {
        const s = k === 3 ? 0 : 0.5;
        uvs = uvs.map(([u, v]) => [centre[0] + (u - centre[0]) * s, centre[1] + (v - centre[1]) * s]);
      }
      for (let e = 0; e < 3; e++) {
        const from = this.src[q[e]], like = this.index[c * 3], [u, v] = uvs[e];
        const same = this.twins[q[e]].find((i) => Math.abs(this.uv[i * 2] - u) < 1e-6 && Math.abs(this.uv[i * 2 + 1] - v) < 1e-6);
        if (same !== undefined) { res[t + e] = same; continue; }
        const key = `${from},${this.piece[c]},${Math.round(u * 4096)},${Math.round(v * 4096)}`;
        let j = this.made.get(key);
        if (j === undefined) { this.made.set(key, (j = base + added.from.length)); added.from.push(from); added.like.push(like); added.uv.push(u, v); }
        res[t + e] = j;
      }
    }
    return res;
  }

  private inside(list: number[], uvs: [number, number][], kind: number) {
    const [a, b, c] = uvs;
    let other = 0;
    for (const [x, y, z] of PROBES) {
      const u = a[0] * x + b[0] * y + c[0] * z, v = a[1] * x + b[1] * y + c[1] * z;
      if (!this.on(list, u, v)) return false;
      if (this.kind(u, v) !== kind) other++;
    }
    return other * 2 < PROBES.length;
  }
}

const SAMPLES = [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.45, 0.45, 0.1], [0.1, 0.45, 0.45], [0.45, 0.1, 0.45]];
const PROBES = [[1 / 3, 1 / 3, 1 / 3], [0.48, 0.48, 0.04], [0.04, 0.48, 0.48], [0.48, 0.04, 0.48], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]];
