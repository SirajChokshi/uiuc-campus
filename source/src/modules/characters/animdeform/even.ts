import type * as THREE from 'three/webgpu';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, SPINE, clav, fore, shin, thigh, upper, type Rig } from '../rig.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ROUNDS = 30, STEP = 1000;

export function evenAt(rig: Rig, x: number, y: number, z: number, skin: boolean) {
  const R = rig.rest, s = x < 0 ? 0 : 1, ax = Math.abs(x);
  if (skin) {
    const jaw = R[JAW].y - 0.085 + 0.4 * Math.max(0, z - R[JAW].z + 0.04);
    return sm(jaw, jaw - 0.03, y) * sm(R[NECK].y - 0.1, R[NECK].y - 0.06, y);
  }
  const S = R[upper(s)], E = R[fore(s)], H = R[thigh(s)];
  const arm = sm(0.3, 0.22, Math.hypot(ax - Math.abs(S.x) + 0.02, (y - (S.y - 0.12)) * 0.8, z - S.z)) * sm(0.05, 0.1, ax) * sm(E.y - 0.16, E.y - 0.1, y);
  const hip = sm(H.y + 0.15, H.y + 0.08, y) * sm(R[shin(s)].y + 0.2, R[shin(s)].y + 0.26, y);
  const neck = sm(R[NECK].y - 0.1, R[NECK].y - 0.05, y) * sm(0.15, 0.1, ax);
  return Math.max(arm, hip, neck);
}

const FREE = new Uint8Array(NB);
for (const b of [HIPS, SPINE, CHEST, NECK, HEAD]) FREE[b] = 1;
for (const s of [0, 1]) for (const b of [clav(s), upper(s), fore(s), thigh(s), shin(s)]) FREE[b] = 1;
const USED: number[] = [], SLOT = new Int8Array(NB).fill(-1);
for (let b = 0; b < NB; b++) if (FREE[b]) { SLOT[b] = USED.length; USED.push(b); }

export function evenWeights(g: THREE.BufferGeometry, rig: Rig, skin: boolean, apart?: (i: number) => number): number {
  const steps = evenSteps(g, rig, skin, apart);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

export function* evenSteps(g: THREE.BufferGeometry, rig: Rig, skin: boolean, apart?: (i: number) => number): Generator<void, number, void> {
  const A = g.attributes, P = A.position?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
  if (!P || !B || !W || !g.index || !(P instanceof Float32Array) || !(W instanceof Float32Array)) return 0;
  const n = P.length / 3, I = g.index.array, id = new Int32Array(n).fill(-1), key = new Map<number, number>(), rep: number[] = [];
  const R = rig.rest, low = skin ? R[NECK].y - 0.12 : Math.min(R[shin(0)].y, R[shin(1)].y) + 0.15;
  const high = skin ? R[JAW].y + 0.2 : 9;
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) yield;
    const y = P[i * 3 + 1];
    if (y < low || y > high) continue;
    const k = ((Math.round(P[i * 3] * 1e4) + 8192) * 32768 + Math.round(y * 1e4) + 8192) * 32768 + Math.round(P[i * 3 + 2] * 1e4) + 8192;
    const kk = k * 2 + (apart ? apart(i) : 0);
    let v = key.get(kk);
    if (v === undefined) { v = rep.length; rep.push(i); key.set(kk, v); }
    id[i] = v;
  }
  const m = rep.length, pull = new Float32Array(m), live: number[] = [];
  for (let v = 0; v < m; v++) {
    if (v % STEP === 0) yield;
    const i = rep[v], at = evenAt(rig, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], skin);
    if (at <= 0.01) continue;
    let free = 0;
    for (let c = 0; c < 4; c++) if (FREE[B[i * 4 + c]]) free += W[i * 4 + c];
    pull[v] = at * sm(0.6, 0.95, free);
    if (pull[v] > 0.01) live.push(v);
  }
  if (!live.length) return 0;
  const count = new Int32Array(m + 1);
  for (let t = 0; t + 2 < I.length; t += 3) for (let c = 0; c < 3; c++) {
    const a = id[I[t + c]], b = id[I[t + ((c + 1) % 3)]];
    if (a < 0 || b < 0 || a === b || (pull[a] <= 0.01 && pull[b] <= 0.01)) continue;
    count[a + 1]++; count[b + 1]++;
  }
  for (let v = 0; v < m; v++) count[v + 1] += count[v];
  const fill = count.slice(0, m), nb = new Int32Array(count[m]);
  const join = (a: number, b: number) => {
    for (let e = count[a]; e < fill[a]; e++) if (nb[e] === b) return;
    nb[fill[a]++] = b;
  };
  yield;
  for (let t = 0; t + 2 < I.length; t += 3) {
    if (t % (STEP * 3) === 0) yield;
    for (let c = 0; c < 3; c++) {
      const a = id[I[t + c]], b = id[I[t + ((c + 1) % 3)]];
      if (a < 0 || b < 0 || a === b || (pull[a] <= 0.01 && pull[b] <= 0.01)) continue;
      join(a, b); join(b, a);
    }
  }
  const U = USED.length, was = new Float32Array(m * U), total = new Float32Array(m);
  for (let v = 0; v < m; v++) {
    if (fill[v] === count[v]) continue;
    const i = rep[v];
    for (let c = 0; c < 4; c++) { const k = SLOT[B[i * 4 + c]]; if (k >= 0) { was[v * U + k] += W[i * 4 + c]; total[v] += W[i * 4 + c]; } }
    if (total[v] > 0) for (let k = 0; k < U; k++) was[v * U + k] /= total[v];
  }
  const start = new Int32Array(live.length + 1), T = new Int32Array(count[m]), K = new Float32Array(count[m]);
  let edges = 0;
  for (let q = 0; q < live.length; q++) {
    if (q % STEP === 0) yield;
    const v = live[q], i = rep[v] * 3, from = edges;
    let sum = 0;
    for (let e = count[v]; e < fill[v]; e++) {
      const w = nb[e], j = rep[w] * 3;
      if (total[w] <= 0) continue;
      const k = 1 / Math.max(0.003, Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]));
      T[edges] = w * U; K[edges++] = k; sum += k;
    }
    for (let e = from; e < edges; e++) K[e] /= sum;
    start[q + 1] = edges;
  }
  const reach = new Int32Array(m), next = new Int32Array(m);
  for (let v = 0; v < m; v++) for (let u = 0; u < U; u++) if (was[v * U + u] > 0) reach[v] |= 1 << u;
  for (let r = 0; r < ROUNDS; r++) {
    yield;
    let grown = false;
    next.set(reach);
    for (let q = 0; q < live.length; q++) {
      const v = live[q];
      let x = reach[v];
      for (let e = start[q]; e < start[q + 1]; e++) x |= reach[T[e] / U];
      if (x !== reach[v]) { next[v] = x; grown = true; }
    }
    reach.set(next);
    if (!grown) break;
  }
  const own = new Int32Array(live.length + 1), bones = new Uint8Array(live.length * U);
  let used = 0;
  for (let q = 0; q < live.length; q++) {
    for (let u = 0; u < U; u++) if (reach[live[q]] & (1 << u)) bones[used++] = u;
    own[q + 1] = used;
  }
  let now = was.slice(), later = was.slice();
  for (let r = 0; r < ROUNDS; r++) {
    for (let q = 0; q < live.length; q++) {
      if (q % STEP === 0) yield;
      const v = live[q], o = v * U, e0 = start[q], e1 = start[q + 1], k = 0.7 * pull[v];
      if (e0 === e1) continue;
      for (let b = own[q]; b < own[q + 1]; b++) {
        const u = bones[b];
        let x = 0;
        for (let e = e0; e < e1; e++) x += K[e] * now[T[e] + u];
        later[o + u] = now[o + u] + (x - now[o + u]) * k;
      }
    }
    const t = now; now = later; later = t;
  }
  const acc = new Float32Array(NB);
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) yield;
    const v = id[i];
    if (v < 0 || pull[v] <= 0.01) continue;
    acc.fill(0);
    let free = 0;
    for (let c = 0; c < 4; c++) { const b = B[i * 4 + c]; if (FREE[b]) free += W[i * 4 + c]; else acc[b] += W[i * 4 + c]; }
    for (let u = 0; u < U; u++) acc[USED[u]] += now[v * U + u] * free;
    let sum = 0;
    for (let c = 0; c < 4; c++) {
      let best = 0;
      for (let b = 1; b < NB; b++) if (acc[b] > acc[best]) best = b;
      B[i * 4 + c] = best; W[i * 4 + c] = acc[best]; sum += acc[best]; acc[best] = 0;
    }
    for (let c = 0; c < 4; c++) W[i * 4 + c] /= sum;
    moved++;
  }
  return moved;
}
