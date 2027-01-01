
import { findWalls, OCC } from './glcull-walls.ts';
import type { Walls } from './glcull-tiers.ts';

export interface Source {
  verts: ArrayBuffer; nVerts: number; index: Uint32Array;
  clusters: Float32Array; nClusters: number;
  hidden: Uint8Array; casts: Uint8Array; material: Uint32Array;
}
export interface Looks { solid(mat: number): boolean; pad(mat: number): number }

export const bucketOf = (pass: number, variant: number) => variant * 8 + pass;
export const passOf = (bucket: number) => bucket & 7;
export const variantOf = (bucket: number) => bucket >> 3;

export const UF = 6;
export const UI = 5;

export interface Group { near: number; far: number; x: number; z: number; seen: boolean; tris: number; occ: number; nocc: number }
export interface Static {
  index: Uint32Array; n: number; uf: Float32Array; ui: Uint32Array; groups: Group[]; occ: Float32Array;
  members: Uint32Array; start: Uint32Array;
  unit: Int32Array;
}

const spread = (v: number) => { v &= 1023; v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; };
const morton = (x: number, y: number, z: number) => spread(x) | (spread(y) << 1) | (spread(z) << 2);

interface G0 extends Group { c: number; solid: number[]; sn: number; next: G0 | undefined; b: B0[] }
interface B0 { g: number; bk: number; casts: number; list: number[]; pad: number; m: number }

let scratch = new Float32Array(9 * 1024);

 
export function prepStatic(P: Source, looks: Looks, { walls = 'merge' as Walls, size = 24, most = 1500, base = 0, index: J = P.index }: { walls?: Walls; size?: number; most?: number; base?: number; index?: Uint32Array } = {}): Static {
  const V = new Float32Array(P.verts), I = P.index, K = P.clusters, n = P.nClusters, W = new Uint32Array(K.buffer, K.byteOffset, K.length);
  const box = new Float32Array(n * 6), byHash = new Map<number, G0>(), G: G0[] = [], list: B0[] = [];
  let total = 0;
  for (let c = 0; c < n; c++) {
    const t = c * 12, first = K[t + 4], cnt = K[t + 5], pass = K[t + 6];
    if (!cnt) continue;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = first, e = first + cnt; i < e; i++) {
      const v = I[i] * 8, x = V[v], y = V[v + 1], z = V[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const q = c * 6; box[q] = x0; box[q + 1] = y0; box[q + 2] = z0; box[q + 3] = x1; box[q + 4] = y1; box[q + 5] = z1;
    total += cnt;
    const seen = pass < 3, h = (Math.imul(W[t + 9], 73856093) ^ Math.imul(W[t + 10], 19349663) ^ Math.imul(W[t + 7] + W[t + 8], 83492791)) | 0;
    let g = byHash.get(h);
    while (g && !(g.x === K[t + 9] && g.z === K[t + 10] && g.near === K[t + 7] && g.far === K[t + 8] && g.seen === seen)) g = g.next;
    if (!g) { g = { c: G.length, near: K[t + 7], far: K[t + 8], x: K[t + 9], z: K[t + 10], seen, tris: 0, occ: 0, nocc: 0, solid: [], sn: 0, next: byHash.get(h), b: [] }; byHash.set(h, g); G.push(g); }
    g.tris += cnt / 3;
    const mat = P.material[c];
    if (pass === 0 && walls !== 'none' && looks.solid(mat)) { g.solid.push(c); g.sn += cnt / 3; }
    const bk = bucketOf(pass, K[t + 11]), casts = P.casts[c] ? 1 : 0;
    let B: B0 | undefined;
    for (const x of g.b) if (x.bk === bk && x.casts === casts) { B = x; break; }
    if (!B) { g.b.push((B = { g: g.c, bk, casts, list: [], pad: 0, m: morton(((g.x + 8192) / 16) | 0, 0, ((g.z + 8192) / 16) | 0) })); list.push(B); }
    const pad = looks.pad(mat); if (pad > B.pad) B.pad = pad;
    B.list.push(c);
  }

  const occ: number[] = [];
  for (const g of G) {
    g.occ = occ.length / OCC;
    if (!g.sn) continue;
    if (scratch.length < g.sn * 9) scratch = new Float32Array(g.sn * 18);
    const T = scratch, merge = walls === 'merge' && g.sn > 300, least = walls === 'merge' ? 8 : 16, cut = merge ? 0.04 : 4 * least * least;
    let w = 0;
    for (const c of g.solid) {
      const first = K[c * 12 + 4], end = first + K[c * 12 + 5];
      for (let i = first; i < end; i += 3) {
        const a = I[i] * 8, b = I[i + 1] * 8, d = I[i + 2] * 8;
        const ax = V[a], ay = V[a + 1], az = V[a + 2], ux = V[b] - ax, uy = V[b + 1] - ay, uz = V[b + 2] - az, vx = V[d] - ax, vy = V[d + 1] - ay, vz = V[d + 2] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < cut) continue;
        T[w] = ax; T[w + 1] = ay; T[w + 2] = az; T[w + 3] = V[b]; T[w + 4] = V[b + 1]; T[w + 5] = V[b + 2]; T[w + 6] = V[d]; T[w + 7] = V[d + 1]; T[w + 8] = V[d + 2];
        w += 9;
      }
    }
    if (w) findWalls(T, w / 9, occ, { merge, least, most: walls === 'merge' ? 48 : 600 });
    g.nocc = occ.length / OCC - g.occ;
  }

  list.sort((a, b) => a.bk - b.bk || a.m - b.m || G[a.g].near - G[b.g].near);
  const index = new Uint32Array(total), uf: number[] = [], ui: number[] = [], start = [0], members = new Uint32Array(n), unit = new Int32Array(n).fill(-1);
  const code = new Int32Array(n);
  let at = 0, nm = 0;
  for (const B of list) {
    const L = B.list;
    if (L.length > 1) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const c of L) { const t = c * 12; x0 = Math.min(x0, K[t]); x1 = Math.max(x1, K[t]); y0 = Math.min(y0, K[t + 1]); y1 = Math.max(y1, K[t + 1]); z0 = Math.min(z0, K[t + 2]); z1 = Math.max(z1, K[t + 2]); }
      const k = 1023 / Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-3);
      for (const c of L) code[c] = morton(((K[c * 12] - x0) * k) | 0, ((K[c * 12 + 1] - y0) * k) | 0, ((K[c * 12 + 2] - z0) * k) | 0);
      L.sort((a, b) => code[a] - code[b]);
    }
    const lim = Math.max(size, G[B.g].near * 0.12) * 2, p = B.pad + 0.01;
    let s = at, open = false, x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0;
    const close = () => {
      uf.push((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + p, (y1 - y0) / 2 + p, (z1 - z0) / 2 + p);
      ui.push(s, at - s, B.bk, B.casts, B.g); start.push(nm);
      s = at; open = false;
    };
    for (const c of L) {
      const q = c * 6, first = K[c * 12 + 4], cnt = K[c * 12 + 5];
      if (open) {
        const a0 = Math.min(x0, box[q]), b0 = Math.min(y0, box[q + 1]), c0 = Math.min(z0, box[q + 2]), a1 = Math.max(x1, box[q + 3]), b1 = Math.max(y1, box[q + 4]), c1 = Math.max(z1, box[q + 5]);
        if (at - s + cnt > most * 3 || a1 - a0 > lim || b1 - b0 > lim || c1 - c0 > lim) close();
        else { x0 = a0; y0 = b0; z0 = c0; x1 = a1; y1 = b1; z1 = c1; }
      }
      if (!open) { x0 = box[q]; y0 = box[q + 1]; z0 = box[q + 2]; x1 = box[q + 3]; y1 = box[q + 4]; z1 = box[q + 5]; open = true; }
      for (let i = first, e = first + cnt; i < e; i++) index[at++] = base + J[i];
      unit[c] = start.length - 1; members[nm++] = c;
    }
    if (open) close();
  }
  return { index, n: start.length - 1, uf: Float32Array.from(uf), ui: Uint32Array.from(ui), occ: Float32Array.from(occ), members, start: Uint32Array.from(start), unit,
    groups: G.map(({ near, far, x, z, seen, tris, occ, nocc }) => ({ near, far, x, z, seen, tris, occ, nocc })) };
}

export interface Part { bucket: number; pass: number; casts: boolean; near: number; far: number; first: number; count: number; run: boolean }
export interface Shape { index: Uint32Array; parts: Part[]; c: number[]; e: number[]; from: Int32Array }

export function prepModel(P: Source, looks: Looks, { round = false, pad = 0, base = 0, index: J = P.index }: { round?: boolean; pad?: number; base?: number; index?: Uint32Array } = {}): Shape {
  const V = new Float32Array(P.verts), I = P.index, K = P.clusters;
  const parts = new Map<string, Part & { list: number[] }>();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let total = 0;
  for (let c = 0; c < P.nClusters; c++) {
    const t = c * 12, first = K[t + 4], cnt = K[t + 5], pass = K[t + 6], a = K[t + 7], b = K[t + 8];
    if (!cnt || b <= a) continue;
    pad = Math.max(pad, looks.pad(P.material[c]));
    const bk = bucketOf(pass, K[t + 11]), casts = !!P.casts[c] && pass !== 2, k = `${bk}|${casts}|${a}|${b}`;
    let p = parts.get(k);
    if (!p) parts.set(k, (p = { bucket: bk, pass, casts, near: a, far: b, list: [], first: 0, count: 0, run: false }));
    p.list.push(c); total += cnt;
    for (let i = first, e = first + cnt; i < e; i++) {
      const v = I[i] * 8;
      for (let j = 0; j < 3; j++) { const x = V[v + j]; if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }
    }
  }
  const list = [...parts.values()].sort((p, q) => p.bucket - q.bucket || +p.casts - +q.casts || p.near - q.near || q.far - p.far);
  const index = new Uint32Array(total), from = new Int32Array(P.nClusters).fill(-1);
  let at = 0;
  const out = list.map(({ list: L, ...p }, i) => {
    p.first = at;
    for (const c of L) { from[c] = at; for (let j = K[c * 12 + 4], e = j + K[c * 12 + 5]; j < e; j++) index[at++] = base + J[j]; }
    p.count = at - p.first;
    const q = list[i - 1];
    p.run = !!q && q.bucket === p.bucket && q.casts === p.casts && q.near === p.near;
    return p as Part;
  });
  if (!total) { lo.fill(0); hi.fill(0); }
  if (round) {
    const r = Math.max(Math.abs(lo[0]), Math.abs(hi[0]), Math.abs(lo[2]), Math.abs(hi[2]));
    lo[0] = lo[2] = -r; hi[0] = hi[2] = r;
  }
  return { index, parts: out, from, c: lo.map((v, j) => (v + hi[j]) / 2), e: lo.map((v, j) => (hi[j] - v) / 2 + pad + 0.01) };
}
