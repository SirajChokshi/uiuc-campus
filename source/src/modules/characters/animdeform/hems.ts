import type * as THREE from 'three/webgpu';
import { perLayer } from '../kit/apart.ts';
import { HIPS, NB, shin, thigh, type Rig } from '../rig.ts';
import { easeArmpits, easeSeat } from './joints.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const isArm = (b: number) => (b >= 7 && b <= 10) || (b >= 12 && b <= 15);
const LEGS = [thigh(0), shin(0), thigh(1), shin(1)];
const SLOT = new Int8Array(NB).fill(-1);
LEGS.forEach((b, i) => { SLOT[b] = i; });
const C = 5;
const N = 16, H = 0.04;

interface Skin { P: Float32Array; B: Float32Array; W: Float32Array; I: ArrayLike<number>; at: number }
interface Part { lo: number[]; hi: number[]; n: number; id: number }

export function followLegs(geos: THREE.BufferGeometry[], rig: Rig): number {

  let layered = 0;
  if (perLayer(geos, ['position', 'aBones', 'aWeights'], (l) => { layered += follow(l.map((x) => x.sub), rig, false); })) return layered;
  return follow(geos, rig, true);
}

function follow(geos: THREE.BufferGeometry[], rig: Rig, ease: boolean): number {
  const skins: Skin[] = [];
  let total = 0;
  for (const g of geos) {
    const A = g.attributes, P = A.position?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
    if (!P || !B || !W || !g.index) continue;
    skins.push({ P, B, W, I: g.index.array, at: total });
    total += P.length / 3;
  }
  if (!total) return 0;
  if (ease) easeArmpits(geos, rig);
  const hip = rig.rest[thigh(0)].y, mid = rig.rest[thigh(0)].z;

  const up = new Int32Array(total), pos = new Float32Array(total * 3), skinOf = new Uint16Array(total);
  skins.forEach((s, k) => { pos.set(s.P, s.at * 3); skinOf.fill(k, s.at, s.at + s.P.length / 3); });
  let size = 1; while (size < total * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), Q = new Int32Array(total * 3), q = (i: number) => Q[i];
  for (let i = 0; i < Q.length; i++) Q[i] = Math.round(pos[i] * 1e4);
  for (let i = 0; i < total; i++) {
    const x = q(i * 3), y = q(i * 3 + 1), z = q(i * 3 + 2);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; up[i] = i; break; }
      if (q(j * 3) === x && q(j * 3 + 1) === y && q(j * 3 + 2) === z) { up[i] = j; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (const s of skins) for (let t = 0; t + 2 < s.I.length; t += 3) {
    const a = root(s.at + s.I[t]), b = root(s.at + s.I[t + 1]);
    if (a !== b) up[b] = a;
    const c = root(s.at + s.I[t + 2]);
    if (a !== c) up[c] = a;
  }

  const partOf = new Int32Array(total).fill(-1), parts: Part[] = [], member = new Int32Array(total).fill(-1);
  for (const s of skins) for (let i = 0, n = s.P.length / 3; i < n; i++) {
    let arm = 0;
    for (let c = 0; c < 4; c++) if (isArm(s.B[i * 4 + c])) arm += s.W[i * 4 + c];
    if (arm >= 0.3) continue;
    const v = s.at + i, r = root(v);
    let k = partOf[r];
    if (k < 0) { k = partOf[r] = parts.length; parts.push({ lo: [9, 9, 9], hi: [-9, -9, -9], n: 0, id: k }); }
    const p = parts[k];
    for (let j = 0; j < 3; j++) { const w = pos[v * 3 + j]; if (w < p.lo[j]) p.lo[j] = w; if (w > p.hi[j]) p.hi[j] = w; }
    p.n++; member[v] = k;
  }
  const spans = (p: Part, x: number) => p.n >= 8 && p.lo[0] < -x && p.hi[0] > x;
  let legs: Part | null = null;
  for (const p of parts) {
    if (spans(p, 0.05) && p.hi[1] > hip - 0.12 && p.hi[1] < hip + 0.25 && p.lo[1] < hip - 0.17 && (!legs || p.lo[1] < legs.lo[1])) legs = p;
  }
  const skirted = ease && parts.some((p) => {
    if (!spans(p, 0.08) || p.lo[1] < hip - 0.62 || p.lo[1] > hip - 0.2 || p.hi[1] < hip - 0.07 || (p.hi[2] >= mid && p.hi[1] > hip + 0.3)) return false;
    if (!parts.some((q) => q !== p && q.n >= 8 && q.lo[1] < p.lo[1] - 0.15 && q.hi[1] > p.lo[1] + 0.05 && q.lo[0] < 0.05 && q.hi[0] > -0.05)) return false;
    const cut = p.lo[1] + 0.08;
    let across = false;
    for (const s of skins) for (let t = 0; t + 2 < s.I.length; t += 3) {
      const a = s.at + s.I[t];
      if (partOf[root(a)] !== p.id) continue;
      let x0 = 9, x1 = -9, xs = 0, zs = 0, hits = 0;
      for (let e = 0; e < 3; e++) {
        const u = (s.at + s.I[t + e]) * 3, w = (s.at + s.I[t + ((e + 1) % 3)]) * 3, yu = pos[u + 1] - cut, yw = pos[w + 1] - cut;
        if (yu * yw >= 0) continue;
        const k = yu / (yu - yw), x = pos[u] + (pos[w] - pos[u]) * k;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); xs += x; zs += pos[u + 2] + (pos[w + 2] - pos[u + 2]) * k; hits++;
      }
      if (hits !== 2) continue;
      if (Math.abs(xs / 2) < 0.06 && Math.abs(zs / 2 - mid) < 0.04) return false;
      if (x0 <= 0 && x1 >= 0) across = true;
    }
    return across;
  });
  if (ease && !skirted) easeSeat(geos, rig, (v) => member[v] >= 0 && parts[member[v]].n < 200 && parts[member[v]].hi[1] - parts[member[v]].lo[1] < 0.2);
  if (!legs) return 0;
  const under = legs;
  const tops = parts.filter((p) => p !== under && spans(p, 0.08) && p.lo[1] < hip + 0.02 && p.lo[1] > hip - 0.25 && p.hi[1] > hip + 0.08 && p.lo[1] > under.lo[1] + 0.1);
  if (!tops.length) return 0;

  const ox = -0.3, oy = hip - 0.4, oz = mid - 0.3;
  const G = new Float32Array(N * N * N * C);
  const cell = (x: number, y: number, z: number) => ((x * N + y) * N + z) * C;
  const cl = (v: number) => Math.min(N - 1, Math.max(0, Math.round(v / H)));
  for (let v = 0; v < total; v++) {
    if (member[v] !== under.id) continue;
    const s = skins[skinOf[v]], i = v - s.at, y = s.P[i * 3 + 1];
    if (y < oy) continue;
    const o = cell(cl(s.P[i * 3] - ox), cl(y - oy), cl(s.P[i * 3 + 2] - oz));
    for (let c = 0; c < 4; c++) {
      const w = s.W[i * 4 + c], k = SLOT[s.B[i * 4 + c]];
      if (k >= 0) G[o + k] += w;
      G[o + 4] += w;
    }
  }
  blur(G);
  spread(G);
  for (let o = 0; o < G.length; o += C) { const s = G[o + 4] || 1; for (let c = 0; c < C; c++) G[o + c] /= s; }
  blur(G);

  const from = Math.min(hip + 0.13, under.hi[1] + 0.1), to = from - 0.13;
  const acc = new Float32Array(NB), F = new Float32Array(C);
  const at = (v: number) => Math.min(N - 1.001, Math.max(0, v / H));
  let moved = 0;
  const top = new Uint8Array(parts.length);
  for (const p of tops) top[p.id] = 1;
  for (let v = 0; v < total; v++) {
    if (member[v] < 0 || !top[member[v]]) continue;
    const s = skins[skinOf[v]], i = v - s.at, x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2];
    const a = sm(from, to, y) * sm(mid + 0.24, mid + 0.18, z);
    if (a <= 0) continue;
    const fx = at(x - ox), fy = at(y - oy), fz = at(z - oz);
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz), tx = fx - ix, ty = fy - iy, tz = fz - iz;
    F.fill(0);
    for (let q = 0; q < 8; q++) {
      const dx = q & 1, dy = (q >> 1) & 1, dz = q >> 2, k = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz), o = cell(ix + dx, iy + dy, iz + dz);
      for (let c = 0; c < C; c++) F[c] += G[o + c] * k;
    }
    const sum = F[4];
    if (sum <= 0) continue;
    acc.fill(0);
    let torso = 0;
    for (let c = 0; c < 4; c++) { const b = s.B[i * 4 + c], w = s.W[i * 4 + c]; acc[b] += w; if (b < thigh(0)) torso += w; }
    const leg = Math.min(1, (F[0] + F[1] + F[2] + F[3]) / sum), keep = torso > 1e-3 ? (1 - leg) / torso : 0;
    for (let b = 0; b < NB; b++) acc[b] *= 1 - a + (b < thigh(0) ? a * keep : 0);
    if (torso <= 1e-3) acc[HIPS] += (1 - leg) * a;
    for (let c = 0; c < 4; c++) acc[LEGS[c]] += (F[c] / sum) * a;
    let all = 0;
    for (let c = 0; c < 4; c++) {
      let best = 0; for (let q = 1; q < NB; q++) if (acc[q] > acc[best]) best = q;
      s.B[i * 4 + c] = best; s.W[i * 4 + c] = acc[best]; all += acc[best]; acc[best] = 0;
    }
    for (let c = 0; c < 4; c++) s.W[i * 4 + c] /= all;
    moved++;
  }
  return moved;
}

function blur(G: Float32Array) {
  const T = new Float32Array(G.length), sx = N * N * C, sy = N * C;
  const pass = (from: Float32Array, to: Float32Array, step: number, sa: number, sb: number) => {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const base = i * sa + j * sb;
      for (let k = 0; k < N; k++) {
        const o = base + k * step, l = k > 0 ? o - step : o, r = k < N - 1 ? o + step : o;
        for (let c = 0; c < C; c++) to[o + c] = (from[l + c] + from[o + c] * 2 + from[r + c]) * 0.25;
      }
    }
  };
  pass(G, T, sx, sy, C); pass(T, G, sy, sx, C); pass(G, T, C, sx, sy);
  G.set(T);
}

function spread(G: Float32Array) {
  const count = N * N * N, full = new Uint8Array(count), queue = new Int32Array(count);
  let head = 0, tail = 0;
  for (let i = 0; i < count; i++) if (G[i * C + 4] > 1e-3) { full[i] = 1; queue[tail++] = i; }
  const take = (i: number, j: number) => { if (full[j]) return; full[j] = 1; G.copyWithin(j * C, i * C, i * C + C); queue[tail++] = j; };
  while (head < tail) {
    const i = queue[head++], x = Math.floor(i / (N * N)), y = Math.floor(i / N) % N, z = i % N;
    if (x > 0) take(i, i - N * N); if (x < N - 1) take(i, i + N * N);
    if (y > 0) take(i, i - N); if (y < N - 1) take(i, i + N);
    if (z > 0) take(i, i - 1); if (z < N - 1) take(i, i + 1);
  }
}
