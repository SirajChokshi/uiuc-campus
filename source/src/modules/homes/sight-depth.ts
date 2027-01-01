
import { reach, type Cut } from './sight-slits.ts';

const N = 64, HALF = N / 2, RES = N;
const G = N * 2 + 2, MID = RES + 1;
const TN = N / 8;
const NEAR = 0.05;
const GAP = 0.15;
const SLACK = 0.05;
const SPECK = 0.005 * 0.005;
const K = 14;
export const STRIDE = K;
const PORTION = 40 * K;
const SIZE = 4;

const AX = [0, 0, 1, 1, 2, 2], SG = [1, -1, 1, -1, 1, -1], UA = [2, 2, 0, 0, 0, 0], VA = [1, 1, 2, 2, 1, 1];

export interface Patch { t: Float32Array; box: Float64Array; two: boolean; n: number }

export const emptyBox = () => Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
export function widen(b: Float64Array, c: ArrayLike<number>) { for (let d = 0; d < 3; d++) { if (c[d] < b[d]) b[d] = c[d]; if (c[d + 3] > b[d + 3]) b[d + 3] = c[d + 3]; } }

export function patch(T: Float32Array, two: Uint8Array, n: number, most = Infinity, size = SIZE): Patch[] {
  const g = patching(T, two, n, most, size);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

export function* patching(T: Float32Array, two: Uint8Array, n: number, most = Infinity, size = SIZE): Generator<void, Patch[]> {
  const area = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 9, ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    area[i] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  yield;
  const floor = n > most ? area.slice().sort()[n - most] : 0;
  yield;
  const groups = new Map<number, number[]>();
  let kept = 0;
  for (let i = 0; i < n && kept < most; i++) {
    if (area[i] < floor || !(area[i] > 0)) continue;
    const o = i * 9;
    const key = ((Math.floor((T[o] + T[o + 3] + T[o + 6]) / (3 * size)) + 8192) * 16384 + Math.floor((T[o + 2] + T[o + 5] + T[o + 8]) / (3 * size)) + 8192) * 1024
      + (Math.floor((T[o + 1] + T[o + 4] + T[o + 7]) / (3 * size)) + 256) * 2 + two[i];
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(i); kept++;
  }
  yield;
  const out: Patch[] = [];
  let done = 0;
  for (const g of groups.values()) {
    if ((done += g.length) > 3000) { done = 0; yield; }
    g.sort((i, j) => area[j] - area[i]);
    const t = new Float32Array(g.length * K), box = emptyBox();
    for (let k = 0; k < g.length; k++) {
      const o = g[k] * 9, f = k * K;
      for (let j = 0; j < 9; j++) { const v = T[o + j], d = j % 3; t[f + j] = v; if (v < box[d]) box[d] = v; if (v > box[d + 3]) box[d + 3] = v; }
      const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      t[f + 9] = nx / l; t[f + 10] = ny / l; t[f + 11] = nz / l; t[f + 12] = (nx * T[o] + ny * T[o + 1] + nz * T[o + 2]) / l; t[f + 13] = l / 2;
    }
    out.push({ t, box, two: two[g[0]] === 1, n: g.length });
  }
  return out;
}

const inv = new Float32Array(G * G), row = new Float32Array(G * G);
const least = new Float32Array(G), most = new Float32Array(G);
const cut = new Float64Array(12), tri = new Float64Array(9), rel = new Float64Array(6), eye = new Float64Array(3);
let L0 = 0, L1 = G - 1, T0 = 0, T1 = G - 1;

class Face {
  built = -1; masked = -1;
  readonly has = Int32Array.of(0, 0, -1, -1);
  readonly on = new Uint8Array(TN * TN);
  readonly far = new Float32Array(N * N);
  readonly seen = new Float32Array(N * N);
  readonly tiles = new Float32Array(TN * TN);
  readonly high = new Float32Array(TN * TN);
  most = Infinity;
}

export class Depth {
  patches: Patch[] = [];
  cuts: Cut[][] = [];
  tris = 0;
  x = NaN; y = NaN; z = NaN;
  clear = NEAR;
  drawn = 0;
  private at = 0; private turn = 0;
  private faces = AX.map(() => new Face());
  private dist = new Float64Array(0); private order = new Uint32Array(0);
  private planes = new Float64Array(12); private bounded = false;

  fill(patches: Patch[], cuts: Cut[][] = []) {
    this.patches = patches; this.cuts = cuts; this.tris = 0;
    for (const p of patches) this.tris += p.n;
    this.dist = new Float64Array(patches.length);
    this.order = new Uint32Array(patches.length).map((_, i) => i);
    this.x = this.y = this.z = NaN;
  }

  place(x: number, y: number, z: number, clear = NEAR) {
    if (x === this.x && y === this.y && z === this.z && clear === this.clear) return;
    this.x = x; this.y = y; this.z = z; this.clear = clear; this.at++;
    const D = this.dist, P = this.patches;
    for (let i = 0; i < P.length; i++) {
      const b = P[i].box, dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]);
      D[i] = dx * dx + dy * dy + dz * dz;
    }
    this.order.sort((i, j) => D[i] - D[j]);
  }

  face(normals: ArrayLike<number> | null) {
    this.turn++; this.bounded = !!normals;
    if (normals) for (let i = 0; i < 12; i++) this.planes[i] = normals[i];
  }

  private inView(f: number, u0: number, u1: number, v0: number, v1: number) {
    if (!this.bounded) return true;
    const P = this.planes, a = AX[f], u = UA[f], v = VA[f];
    for (let k = 0; k < 12; k += 3) {
      const pu = P[k + u], pv = P[k + v];
      if (P[k + a] * SG[f] + pu * (pu > 0 ? u1 : u0) + pv * (pv > 0 ? v1 : v0) < -SLACK) return false;
    }
    return true;
  }

  private get(f: number) {
    const s = this.faces[f];
    if (s.built === this.at && s.masked === this.turn) return s;
    s.masked = this.turn;
    let x0 = TN, y0 = TN, x1 = -1, y1 = -1;
    for (let ty = 0; ty < TN; ty++) for (let tx = 0; tx < TN; tx++) {
      const u = tx / 4 - 1, v = ty / 4 - 1, on = this.inView(f, u, u + 0.25, v, v + 0.25);
      s.on[ty * TN + tx] = on ? 1 : 0;
      if (on) { if (tx < x0) x0 = tx; if (tx > x1) x1 = tx; if (ty < y0) y0 = ty; if (ty > y1) y1 = ty; }
    }
    const h = s.has;
    if (s.built !== this.at) { s.built = this.at; h[0] = 0; h[1] = 0; h[2] = -1; h[3] = -1; }
    if (x1 >= 0 && (x0 < h[0] || y0 < h[1] || x1 > h[2] || y1 > h[3])) {
      if (h[2] >= 0) { h[0] = 0; h[1] = 0; h[2] = TN - 1; h[3] = TN - 1; } else { h[0] = x0; h[1] = y0; h[2] = x1; h[3] = y1; }
      this.draw(f, s);
    }
    let most = 0;
    const F = s.far, H = s.high, S = s.seen;
    for (let ty = 0; ty < TN; ty++) for (let tx = 0; tx < TN; tx++) {
      const k = ty * TN + tx;
      if (s.on[k]) { for (let y = ty * 8; y < ty * 8 + 8; y++) for (let i = y * N + tx * 8, e = i + 8; i < e; i++) S[i] = F[i]; s.tiles[k] = H[k]; if (H[k] > most) most = H[k]; }
      else if (s.tiles[k] !== 0) { for (let y = ty * 8; y < ty * 8 + 8; y++) for (let i = y * N + tx * 8, e = i + 8; i < e; i++) S[i] = 0; s.tiles[k] = 0; }
    }
    s.most = most;
    return s;
  }

  private draw(f: number, s: Face) {
    this.drawn++;
    this.begin(s);
    this.lay(f, 0, this.order.length, 0, Infinity);
    if (AX[f] !== 1) for (let i = 0; i < this.cuts.length; i++) open(this.cuts[i], this.x, this.y, this.z, AX[f], SG[f], this.clear);
    this.settle(s);
  }

  *slowly(): Generator<void> {
    for (let f = 0; f < 6; f++) {
      const a = AX[f], s = this.faces[f], h = s.has, N = this.order.length;
      if (!this.inView(f, -1, 1, -1, 1)) continue;
      h[0] = h[1] = TN; h[2] = h[3] = -1;
      for (let ty = 0; ty < TN; ty++) for (let tx = 0; tx < TN; tx++) {
        const u = tx / 4 - 1, v = ty / 4 - 1;
        if (!this.inView(f, u, u + 0.25, v, v + 0.25)) continue;
        if (tx < h[0]) h[0] = tx; if (tx > h[2]) h[2] = tx; if (ty < h[1]) h[1] = ty; if (ty > h[3]) h[3] = ty;
      }
      if (h[2] < 0) continue;
      this.begin(s);
      for (let n = 0, i = 0; n < N;) {
        this.aim(s);
        for (let load = 0; n < N && load < PORTION;) {
          const len = this.patches[this.order[n]].t.length, end = Math.min(len, i + PORTION - load);
          this.lay(f, n, n + 1, i, end);
          load += end - i + K * 4;
          if (end < len) i = end; else { n++; i = 0; }
        }
        yield;
      }
      if (a !== 1) for (let i = 0; i < this.cuts.length; i++) { this.aim(s); open(this.cuts[i], this.x, this.y, this.z, a, SG[f], this.clear); yield; }
      this.aim(s); this.settle(s);
      s.built = this.at; s.masked = -1;
      yield;
    }
  }

  private aim(s: Face) {
    const h = s.has;
    eye[0] = this.x; eye[1] = this.y; eye[2] = this.z;
    L0 = h[0] * 16; L1 = h[2] * 16 + 17; T0 = h[1] * 16; T1 = h[3] * 16 + 17;
  }

  private begin(s: Face) {
    this.aim(s);
    for (let r = T0; r <= T1; r++) inv.fill(0, r * G + L0, r * G + L1 + 1);
  }

  private lay(f: number, from: number, to: number, i0: number, i1: number) {
    const a = AX[f], sg = SG[f], u = UA[f], v = VA[f], near = this.clear;
    const oa = eye[a], ou = eye[u], ov = eye[v], ex = this.x, ey = this.y, ez = this.z;
    const U0 = (L0 - MID) / RES, U1 = (L1 + 1 - MID) / RES, V0 = (T0 - MID) / RES, V1 = (T1 + 1 - MID) / RES;
    for (let n = from; n < to; n++) {
      const pi = this.order[n], { t, box: b, two } = this.patches[pi];
      const least = this.dist[pi] * SPECK;
      if (t[13] < least) continue;
      const wf = sg > 0 ? b[a + 3] - oa : oa - b[a];
      if (wf < near) continue;
      const wn = sg > 0 ? b[a] - oa : oa - b[a + 3], w = wn > near ? wn : near;
      const u0 = b[u] - ou, u1 = b[u + 3] - ou, v0 = b[v] - ov, v1 = b[v + 3] - ov;
      if (u0 > U1 * (U1 > 0 ? wf : w) || u1 < U0 * (U0 < 0 ? wf : w) || v0 > V1 * (V1 > 0 ? wf : w) || v1 < V0 * (V0 < 0 ? wf : w)) continue;
      if (n > 1 && wn > near && covered(wn, wf, u0, u1, v0, v1)) continue;
      for (let i = i0, end = i1 < t.length ? i1 : t.length; i < end; i += K) {
        if (t[i + 13] < least) break;
        if (!two && t[i + 9] * ex + t[i + 10] * ey + t[i + 11] * ez <= t[i + 12]) continue;
        const w0 = (t[i + a] - oa) * sg, w1 = (t[i + 3 + a] - oa) * sg, w2 = (t[i + 6 + a] - oa) * sg;
        if (w0 < near && w1 < near && w2 < near) continue;
        const x0 = t[i + u] - ou, x1 = t[i + 3 + u] - ou, x2 = t[i + 6 + u] - ou;
        if ((x0 > U1 * w0 && x1 > U1 * w1 && x2 > U1 * w2) || (x0 < U0 * w0 && x1 < U0 * w1 && x2 < U0 * w2)) continue;
        const y0 = t[i + v] - ov, y1 = t[i + 3 + v] - ov, y2 = t[i + 6 + v] - ov;
        if ((y0 > V1 * w0 && y1 > V1 * w1 && y2 > V1 * w2) || (y0 < V0 * w0 && y1 < V0 * w1 && y2 < V0 * w2)) continue;
        tri[0] = x0; tri[1] = y0; tri[2] = w0; tri[3] = x1; tri[4] = y1; tri[5] = w1; tri[6] = x2; tri[7] = y2; tri[8] = w2;
        if (w0 >= near && w1 >= near && w2 >= near) { fill(tri, 3, 6); continue; }
        let c = 0;
        for (let k = 0; k < 3; k++) {
          const p = k * 3, q = ((k + 1) % 3) * 3, ia = tri[p + 2] >= near, ib = tri[q + 2] >= near;
          if (ia) { cut[c++] = tri[p]; cut[c++] = tri[p + 1]; cut[c++] = tri[p + 2]; }
          if (ia !== ib) {
            const r = (near - tri[p + 2]) / (tri[q + 2] - tri[p + 2]);
            cut[c++] = tri[p] + (tri[q] - tri[p]) * r; cut[c++] = tri[p + 1] + (tri[q + 1] - tri[p + 1]) * r; cut[c++] = near;
          }
        }
        fill(cut, 3, 6);
        if (c === 12) fill(cut, 6, 9);
      }
    }
  }

  private settle(s: Face) {
    const far = s.far, h = s.has;
    for (let r = T0 * G; r <= T1 * G; r += G) for (let i = r + L0 + 1, e = r + L1 - 1; i < e; i += 2) {
      const a0 = inv[i], a1 = inv[i + 1], a2 = inv[i - 1], a3 = inv[i + 2], p = a0 < a1 ? a0 : a1, q = a2 < a3 ? a2 : a3;
      row[i] = p < q ? p : q;
    }
    for (let ty = h[1]; ty <= h[3]; ty++) for (let tx = h[0]; tx <= h[2]; tx++) {
      let top = 0;
      for (let y = ty * 8; y < ty * 8 + 8; y++) for (let i = y * 2 * G + tx * 16 + 1, o = y * N + tx * 8, e = o + 8; o < e; i += 2, o++) {
        const p = row[i] < row[i + G] ? row[i] : row[i + G], q = row[i + 2 * G] < row[i + 3 * G] ? row[i + 2 * G] : row[i + 3 * G], m = p < q ? p : q;
        const d = m > 0 ? 1 / m : Infinity;
        far[o] = d; if (d > top) top = d;
      }
      s.high[ty * TN + tx] = top;
    }
  }

  openness() {
    let n = 0;
    for (let f = 0; f < 6; f++) { const d = this.get(f).far; for (let i = 0; i < d.length; i++) if (d[i] === Infinity) n++; }
    return n / (6 * N * N);
  }

  hides(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (!(x1 >= x0 && y1 >= y0 && z1 >= z0) || !Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) return false;
    const R = rel;
    R[0] = x0 - this.x; R[1] = y0 - this.y; R[2] = z0 - this.z; R[3] = x1 - this.x; R[4] = y1 - this.y; R[5] = z1 - this.z;
    let asked = false;
    for (let f = 0; f < 6; f++) {
      const a = AX[f], sg = SG[f], wf = sg > 0 ? R[a + 3] : -R[a];
      if (wf <= 0) continue;
      const u = UA[f], v = VA[f], u0 = R[u], u1 = R[u + 3], v0 = R[v], v1 = R[v + 3];
      if (u0 > wf || u1 < -wf || v0 > wf || v1 < -wf || !this.inView(f, -1, 1, -1, 1)) continue;
      const s = this.get(f);
      if (s.most === 0) continue;
      asked = true;
      const wn = Math.max(0, sg > 0 ? R[a] : -R[a + 3]), near = wn - GAP;
      if (s.most < near) continue;
      const n = Math.max(wn, NEAR);
      const i0 = cell(u0 < 0 ? u0 / n : u0 / wf), i1 = cell(u1 > 0 ? u1 / n : u1 / wf);
      const j0 = cell(v0 < 0 ? v0 / n : v0 / wf), j1 = cell(v1 > 0 ? v1 / n : v1 / wf);
      for (let ty = j0 >> 3; ty <= j1 >> 3; ty++) for (let tx = i0 >> 3; tx <= i1 >> 3; tx++) {
        const top = s.tiles[ty * TN + tx];
        if (top === 0 || top < near) continue;
        let lim = near;
        if (top !== Infinity) {
          const tu = tx / 4 - 1, tv = ty / 4 - 1;
          let w = wn;
          if (u1 < 0) w = Math.max(w, u1 / tu); else if (u0 > 0) w = Math.max(w, u0 / (tu + 0.25));
          if (v1 < 0) w = Math.max(w, v1 / tv); else if (v0 > 0) w = Math.max(w, v0 / (tv + 0.25));
          lim = w - GAP;
          if (top < lim) continue;
        }
        const a0 = Math.max(i0, tx * 8), a1 = Math.min(i1, tx * 8 + 7), b1 = Math.min(j1, ty * 8 + 7);
        for (let j = Math.max(j0, ty * 8); j <= b1; j++) for (let i = j * N + a0, e = j * N + a1; i <= e; i++) if (s.seen[i] >= lim) return false;
      }
    }
    return asked;
  }

}

function open(cuts: Cut[], ex: number, ey: number, ez: number, a: number, sg: number, near: number) {
  const cols = L1 - L0 + 1, { y, lo, hi } = cuts[0];
  reach(cuts, ex, ez, a, sg, near, (L0 - MID) / RES, 1 / RES, cols, least, most);
  for (let c = 0; c < cols; c++) {
    const far = least[c], front = most[c];
    if (front === 0 || far > front * 0.98) continue;
    const r0 = Math.floor((y - ey) * front * RES + MID), r1 = Math.floor((y - ey) * (far > 0 ? far : front * 0.8) * RES + MID);
    const x = L0 + c;
    if (r1 < 0 || r1 >= G) continue;
    const b0 = Math.floor((lo - ey) * front * RES + MID), b1 = Math.floor((hi - ey) * front * RES + MID);
    const j0 = Math.max(T0, Math.min(b0, r0, r1)), j1 = Math.min(T1, Math.max(b1, r0, r1));
    if (j0 > j1) continue;
    if (r1 >= T0 && r1 <= T1) {
      const k = r1 * G + x, lim = far * 1.03 + 1e-4;
      if (inv[k] <= lim) continue;
      if (x > L0 && x < L1 && (inv[k - 1] <= lim || inv[k + 1] <= lim)) continue;
    }
    for (let j = j0; j <= j1; j++) { const k = j * G + x; if (inv[k] > far) inv[k] = far; }
  }
}

const cell = (p: number) => Math.min(N - 1, Math.max(0, Math.floor((p + 1) * HALF)));

function covered(wn: number, wf: number, u0: number, u1: number, v0: number, v1: number) {
  const i0 = Math.max(L0, Math.floor((u0 < 0 ? u0 / wn : u0 / wf) * RES + MID)), i1 = Math.min(L1, Math.floor((u1 > 0 ? u1 / wn : u1 / wf) * RES + MID));
  const j0 = Math.max(T0, Math.floor((v0 < 0 ? v0 / wn : v0 / wf) * RES + MID)), j1 = Math.min(T1, Math.floor((v1 > 0 ? v1 / wn : v1 / wf) * RES + MID));
  if (i0 > i1 || j0 > j1) return false;
  const lim = 1 / wn;
  if (inv[j0 * G + i0] <= lim || inv[j1 * G + i1] <= lim) return false;
  for (let j = j0; j <= j1; j++) for (let i = j * G + i0, e = j * G + i1; i <= e; i++) if (inv[i] <= lim) return false;
  return true;
}

function fill(q: Float64Array, i: number, j: number) {
  let A = 1 / q[2], B = 1 / q[i + 2], C = 1 / q[j + 2], s: number;
  let x0 = q[0] * A * RES + MID, y0 = q[1] * A * RES + MID, x1 = q[i] * B * RES + MID, y1 = q[i + 1] * B * RES + MID, x2 = q[j] * C * RES + MID, y2 = q[j + 1] * C * RES + MID;
  let lo = Math.ceil(Math.min(x0, x1, x2) - 0.5), hi = Math.floor(Math.max(x0, x1, x2) - 0.5);
  if (lo < L0) lo = L0; if (hi > L1) hi = L1;
  if (lo > hi) return;
  if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
  if (y2 < y1) { s = x1; x1 = x2; x2 = s; s = y1; y1 = y2; y2 = s; s = B; B = C; C = s; }
  if (y1 < y0) { s = x0; x0 = x1; x1 = s; s = y0; y0 = y1; y1 = s; s = A; A = B; B = s; }
  let top = Math.ceil(y0 - 0.5), bot = Math.floor(y2 - 0.5);
  if (top < T0) top = T0; if (bot > T1) bot = T1;
  if (top > bot) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (area < 1e-6 && area > -1e-6) return;
  const r = 1 / area, gx = ((B - A) * (y2 - y0) - (C - A) * (y1 - y0)) * r, gy = ((C - A) * (x1 - x0) - (B - A) * (x2 - x0)) * r;
  const bias = (Math.abs(gx) + Math.abs(gy)) * 0.5, floor = Math.min(A, B, C);
  const k02 = (x2 - x0) / (y2 - y0), k01 = y1 > y0 ? (x1 - x0) / (y1 - y0) : 0, k12 = y2 > y1 ? (x2 - x1) / (y2 - y1) : 0;
  for (let y = top; y <= bot; y++) {
    const py = y + 0.5, xa = x0 + (py - y0) * k02, xb = py < y1 ? x0 + (py - y0) * k01 : x1 + (py - y1) * k12;
    let l = Math.ceil((xa < xb ? xa : xb) - 0.5), h = Math.floor((xa < xb ? xb : xa) - 0.5);
    if (l < lo) l = lo; if (h > hi) h = hi;
    let d = A + gx * (l + 0.5 - x0) + gy * (py - y0) - bias;
    for (let o = y * G + l, e = y * G + h; o <= e; o++, d += gx) { const z = d > floor ? d : floor; if (z > inv[o]) inv[o] = z; }
  }
}
