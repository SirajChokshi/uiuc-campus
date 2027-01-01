import type * as THREE from 'three/webgpu';
import { CHEST, HIPS, NB, NECK, SPINE, clav, fore, shin, thigh, upper, type Rig } from '../rig.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const LINK = 0.012;

interface Region {
  groups: (x: number) => number[][];
  reach: number;
  near: (x: number, y: number, z: number) => boolean;
  pull: (x: number, y: number, z: number) => number;
  loose?: (v: number) => boolean;
}

export function easeArmpits(geos: THREE.BufferGeometry[], rig: Rig): number {
  const S = rig.rest[upper(1)], sx = Math.abs(S.x) - 0.02, sy = S.y - 0.1, sz = S.z, elbow = rig.rest[fore(1)].y, R = 0.24;
  const away = (x: number, y: number, z: number) => { const a = Math.abs(x) - sx, b = y - sy, c = z - sz; return Math.sqrt(a * a + b * b + c * c); };
  const arms = [0, 1].map((s) => [[CHEST, HIPS, SPINE, NECK, clav(s)], [upper(s), fore(s)]]);
  return share(geos, {
    groups: (x) => arms[x < 0 ? 0 : 1], reach: 0.1,
    near: (x, y, z) => Math.abs(y - sy) < R * 1.1 && away(x, y, z) < R * 1.1,
    pull: (x, y, z) => sm(R, R * 0.4, away(x, y, z)) * sm(elbow - 0.06, elbow + 0.1, y) * sm(0.03, 0.1, Math.abs(x)),
  });
}

export function easeSeat(geos: THREE.BufferGeometry[], rig: Rig, loose?: (v: number) => boolean): number {
  const hip = rig.rest[thigh(0)].y, legs = [[HIPS, SPINE, CHEST], [thigh(0), shin(0)], [thigh(1), shin(1)]];
  return share(geos, {
    groups: () => legs, reach: 0.06, loose,
    near: (_x, y) => y > hip - 0.35 && y < hip + 0.11,
    pull: (_x, y) => sm(hip - 0.3, hip - 0.2, y) * sm(hip + 0.06, hip - 0.02, y),
  });
}

function share(geos: THREE.BufferGeometry[], r: Region): number {
  const G = r.groups(1).length;
  const slot = [0, 1].map((s) => { const t = new Int8Array(NB).fill(-1); r.groups(s ? 1 : -1).forEach((g, i) => g.forEach((b) => { t[b] = i; })); return t; });
  let total = 0, tris = 0;
  const skins: { P: Float32Array; B: Float32Array; W: Float32Array; I: ArrayLike<number>; at: number }[] = [];
  for (const g of geos) {
    const A = g.attributes, P = A.position?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
    if (!P || !B || !W || !g.index) continue;
    skins.push({ P, B, W, I: g.index.array, at: total });
    total += P.length / 3; tris += g.index.array.length;
  }
  const near = new Uint8Array(total);
  let count = 0;
  for (const s of skins) for (let i = 0, m = s.P.length / 3; i < m; i++) if (r.near(s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2])) { near[s.at + i] = 1; count++; }
  if (!count) return 0;

  const cap = Math.min(total, count * 2 + 64);
  const point = new Int32Array(total).fill(-1);
  let size = 1024; while (size < cap * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), twin = new Int32Array(cap);
  const pos = new Float32Array(cap * 3), was = new Float32Array(cap * G), held = new Uint8Array(cap), loose = new Uint8Array(cap);
  const hash = (a: number, b: number, c: number) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1);
  const find = (x: number, y: number, z: number) => {
    const fx = x * 1e3, fy = y * 1e3, fz = z * 1e3, qx = Math.floor(fx), qy = Math.floor(fy), qz = Math.floor(fz);
    const ux = fx - qx, uy = fy - qy, uz = fz - qz;
    const ox = ux < 0.1 ? -1 : ux > 0.9 ? 1 : 0, oy = uy < 0.1 ? -1 : uy > 0.9 ? 1 : 0, oz = uz < 0.1 ? -1 : uz > 0.9 ? 1 : 0;
    for (let k = 0; k < 8; k++) {
      if ((k & 1 && !ox) || (k & 2 && !oy) || (k & 4 && !oz)) continue;
      for (let j = table[hash(qx + (k & 1 ? ox : 0), qy + (k & 2 ? oy : 0), qz + (k & 4 ? oz : 0))]; j >= 0; j = twin[j]) {
        if (Math.abs(pos[j * 3] - x) < 1e-4 && Math.abs(pos[j * 3 + 1] - y) < 1e-4 && Math.abs(pos[j * 3 + 2] - z) < 1e-4) return j;
      }
    }
    return -1;
  };
  let n = 0;
  const add = (s: (typeof skins)[0], i: number) => {
    const v = s.at + i;
    if (point[v] >= 0) return point[v];
    const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2];
    let p = find(x, y, z);
    if (p < 0) {
      if (n >= cap) return -1;
      p = n++;
      const h = hash(Math.floor(x * 1e3), Math.floor(y * 1e3), Math.floor(z * 1e3));
      twin[p] = table[h]; table[h] = p;
      pos[p * 3] = x; pos[p * 3 + 1] = y; pos[p * 3 + 2] = z;
      const t = slot[x < 0 ? 0 : 1];
      let all = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const q = s.W[k], g = t[s.B[k]];
        if (q > 0 && g >= 0) { was[p * G + g] += q; all += q; }
      }
      held[p] = all > 0.99 ? 1 : 0;
      if (r.loose?.(v)) loose[p] = 1;
    }
    return (point[v] = p);
  };
  const ea = new Int32Array(Math.min(tris, cap * 9) + cap * 2), eb = new Int32Array(ea.length);
  let E = 0;
  for (const s of skins) {
    const I = s.I, o = s.at;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (!(near[o + a] | near[o + b] | near[o + c])) continue;
      const pa = add(s, a), pb = add(s, b), pc = add(s, c);
      if (pa < 0 || pb < 0 || pc < 0 || E + 3 + cap * 2 > ea.length) return 0;
      if (pa < pb) { ea[E] = pa; eb[E++] = pb; } if (pb < pc) { ea[E] = pb; eb[E++] = pc; } if (pc < pa) { ea[E] = pc; eb[E++] = pa; }
    }
  }
  if (!E) return 0;
  let len = 0;
  for (let e = 0; e < E; e++) { const a = ea[e] * 3, b = eb[e] * 3, x = pos[a] - pos[b], y = pos[a + 1] - pos[b + 1], z = pos[a + 2] - pos[b + 2]; len += Math.sqrt(x * x + y * y + z * z); }
  len /= E;

  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) if (held[i]) for (let c = 0; c < 3; c++) { const v = pos[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  if (lo[0] > hi[0]) return 0;
  const dim = lo.map((v, c) => Math.floor((hi[c] - v) / LINK) + 3);
  const head = new Int32Array(dim[0] * dim[1] * dim[2]).fill(-1), chain = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!held[i]) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const at = ((Math.floor((x - lo[0]) / LINK) + 1) * dim[1] + Math.floor((y - lo[1]) / LINK) + 1) * dim[2] + Math.floor((z - lo[2]) / LINK) + 1;
    let links = 0;
    for (let a = -1; a <= 1 && links < 2; a++) for (let b = -1; b <= 1 && links < 2; b++) for (let c = -1; c <= 1 && links < 2; c++) {
      for (let j = head[at + (a * dim[1] + b) * dim[2] + c]; j >= 0 && links < 2; j = chain[j]) {
        const dx = x - pos[j * 3], dy = y - pos[j * 3 + 1], dz = z - pos[j * 3 + 2];
        if (dx * dx + dy * dy + dz * dz > LINK * LINK) continue;
        let g = 0;
        while (g < G && Math.abs(was[i * G + g] - was[j * G + g]) <= 0.15) g++;
        if (g < G) continue;
        ea[E] = i; eb[E++] = j; links++;
      }
    }
    chain[i] = head[at]; head[at] = i;
  }

  const cnt = new Int32Array(n + 1);
  for (let e = 0; e < E; e++) { cnt[ea[e] + 1]++; cnt[eb[e] + 1]++; }
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const nb = new Int32Array(cnt[n]), fill = cnt.slice(0, n);
  for (let e = 0; e < E; e++) { nb[fill[ea[e]]++] = eb[e]; nb[fill[eb[e]]++] = ea[e]; }

  const rounds = Math.min(18, Math.max(2, Math.round((r.reach / Math.max(len, 1e-3)) ** 2 * 1.5)));
  let pull = new Float32Array(n), next = new Float32Array(n);
  const live = new Int32Array(n);
  let L = 0;
  for (let i = 0; i < n; i++) {
    if (!held[i] || cnt[i] === cnt[i + 1]) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (r.near(x, y, z)) live[L++] = i;
    pull[i] = r.pull(x, y, z);
  }
  for (let k = 0; k < rounds; k++) {
    for (let i = 0; i < n; i++) {
      if (pull[i] <= 0) { next[i] = 0; continue; }
      const a = cnt[i], b = cnt[i + 1];
      let s = 0;
      for (let j = a; j < b; j++) s += pull[nb[j]];
      next[i] = Math.min(pull[i], s / (b - a));
    }
    const S = pull; pull = next; next = S;
  }
  const A = was.slice(0, n * G);
  for (let k = 0; k < rounds; k++) {
    for (let q = 0; q < L; q++) {
      const i = live[q], a = cnt[i], b = cnt[i + 1], inv = 1 / (b - a), o = i * G;
      let s0 = 0, s1 = 0, s2 = 0;
      if (G === 3) for (let j = a; j < b; j++) { const u = nb[j] * 3; s0 += A[u]; s1 += A[u + 1]; s2 += A[u + 2]; }
      else for (let j = a; j < b; j++) { const u = nb[j] * 2; s0 += A[u]; s1 += A[u + 1]; }
      A[o] += (s0 * inv - A[o]) * 0.9; A[o + 1] += (s1 * inv - A[o + 1]) * 0.9;
      if (G === 3) A[o + 2] += (s2 * inv - A[o + 2]) * 0.9;
    }
  }

  const now = new Float32Array(G);
  if (r.loose) carry(n, G, pos, was, A, pull, held, loose, lo, dim);
  let moved = 0;
  for (const s of skins) for (let i = 0, m = s.P.length / 3; i < m; i++) {
    const v = s.at + i;
    let p = point[v];
    if (p < 0) {
      if (!near[v]) continue;
      p = find(s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2]);
      if (p < 0) continue;
    }
    if (pull[p] <= 1e-3) continue;
    let change = 0;
    for (let g = 0; g < G; g++) { const w = was[p * G + g], d = (A[p * G + g] - w) * pull[p]; now[g] = w + d; change = Math.max(change, Math.abs(d)); }
    if (change < 1e-3) continue;
    const x = pos[p * 3], t = slot[x < 0 ? 0 : 1], groups = r.groups(x);
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const g = t[s.B[k]];
      if (g < 0 || s.W[k] <= 0) continue;
      const w = was[p * G + g];
      s.W[k] = w > 1e-4 ? (s.W[k] * now[g]) / w : 0;
    }
    for (let g = 0; g < G; g++) if (was[p * G + g] <= 1e-4 && now[g] > 1e-3) place(s.B, s.W, i, groups[g][0], now[g]);
    let all = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) all += s.W[k];
    for (let k = i * 4; k < i * 4 + 4; k++) s.W[k] /= all;
    for (let k = i * 4 + 1; k < i * 4 + 4; k++) for (let q = k; q > i * 4 && s.W[q] > s.W[q - 1]; q--) {
      const b = s.B[q], w = s.W[q]; s.B[q] = s.B[q - 1]; s.W[q] = s.W[q - 1]; s.B[q - 1] = b; s.W[q - 1] = w;
    }
    moved++;
  }
  return moved;
}

function place(B: Float32Array, W: Float32Array, i: number, bone: number, w: number) {
  let k = i * 4;
  for (let c = i * 4 + 1; c < i * 4 + 4; c++) if (W[c] < W[k]) k = c;
  if (W[k] >= w) return;
  B[k] = bone; W[k] = w;
}

function carry(n: number, G: number, pos: Float32Array, was: Float32Array, A: Float32Array, pull: Float32Array, held: Uint8Array, loose: Uint8Array, lo: number[], dim: number[]) {
  const C = 0.03, d = dim.map((k) => Math.ceil((k * LINK) / C) + 2), F = new Float32Array(d[0] * d[1] * d[2] * (G + 1));
  const cellOf = (i: number) => [0, 1, 2].map((c) => Math.floor((pos[i * 3 + c] - lo[c]) / C) + 1);
  const at = (x: number, y: number, z: number) => ((x * d[1] + y) * d[2] + z) * (G + 1);
  for (let i = 0; i < n; i++) {
    if (!held[i] || loose[i]) continue;
    const [x, y, z] = cellOf(i), o = at(x, y, z);
    for (let g = 0; g < G; g++) F[o + g] += (A[i * G + g] - was[i * G + g]) * pull[i];
    F[o + G]++;
  }
  const sum = new Float32Array(G + 1);
  for (let i = 0; i < n; i++) {
    if (!held[i] || !loose[i]) continue;
    const [x, y, z] = cellOf(i);
    sum.fill(0);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const o = at(x + a, y + b, z + c);
      for (let g = 0; g <= G; g++) sum[g] += F[o + g];
    }
    if (!sum[G]) continue;
    let all = 0;
    for (let g = 0; g < G; g++) { A[i * G + g] = Math.max(0, was[i * G + g] + sum[g] / sum[G]); all += A[i * G + g]; }
    for (let g = 0; g < G; g++) A[i * G + g] /= all;
    pull[i] = 1;
  }
}
