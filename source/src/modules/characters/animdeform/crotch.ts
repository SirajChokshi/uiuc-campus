import type * as THREE from 'three/webgpu';
import { CHEST, HIPS, NB, SPINE, shin, thigh, type Rig } from '../rig.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const isArm = (b: number) => (b >= 7 && b <= 10) || (b >= 12 && b <= 15);
const BONES = [HIPS, SPINE, CHEST, thigh(0), shin(0), thigh(1), shin(1)];
const C = BONES.length;
const SLOT = new Int8Array(NB).fill(-1);
BONES.forEach((b, i) => { SLOT[b] = i; });

export function easeCrotch(geos: THREE.BufferGeometry[], rig: Rig): number {
  const hip = rig.rest[thigh(0)].y, low = hip - 0.4, high = hip + 0.05, wide = 0.12;
  let total = 0;
  const skins: { P: Float32Array; B: Float32Array; W: Float32Array; I: ArrayLike<number>; at: number }[] = [];
  for (const g of geos) {
    const A = g.attributes, P = A.position?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
    if (!P || !B || !W || !g.index) continue;
    skins.push({ P, B, W, I: g.index.array, at: total });
    total += P.length / 3;
  }
  const point = new Int32Array(total).fill(-1), seen = new Map<number, number>();
  const pos: number[] = [], wts: number[] = [], pull: number[] = [];
  const add = (s: (typeof skins)[0], i: number) => {
    const v = s.at + i;
    if (point[v] >= 0) return point[v];
    const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2];
    const qx = Math.floor(x * 5e3), qy = Math.floor(y * 5e3), qz = Math.floor(z * 5e3);
    const keyOf = (a: number, b: number, c: number) => ((a + 32768) * 65536 + b + 32768) * 65536 + c + 32768;
    let p: number | undefined;
    const ox = x * 5e3 - qx < 0.5 ? -1 : 1, oy = y * 5e3 - qy < 0.5 ? -1 : 1, oz = z * 5e3 - qz < 0.5 ? -1 : 1;
    for (let k = 0; k < 8 && p === undefined; k++) {
      const j = seen.get(keyOf(qx + (k & 1 ? ox : 0), qy + (k & 2 ? oy : 0), qz + (k & 4 ? oz : 0)));
      if (j !== undefined && Math.abs(pos[j * 3] - x) < 1e-4 && Math.abs(pos[j * 3 + 1] - y) < 1e-4 && Math.abs(pos[j * 3 + 2] - z) < 1e-4) p = j;
    }
    if (p === undefined) {
      p = pull.length; seen.set(keyOf(qx, qy, qz), p);
      pos.push(x, y, z);
      const w = new Float32Array(C);
      let arm = 0, rest = 0;
      for (let c = 0; c < 4; c++) {
        const b = s.B[i * 4 + c], q = s.W[i * 4 + c];
        if (q <= 0) continue;
        if (isArm(b)) arm += q;
        if (SLOT[b] >= 0) w[SLOT[b]] += q; else rest += q;
      }
      const held = 1 - rest;
      for (let c = 0; c < C; c++) wts.push(held > 0.5 ? w[c] / held : c === 0 ? 1 : 0);
      pull.push(arm > 0.1 || rest > 0.01 ? 0 : sm(wide, wide * 0.4, Math.abs(x)) * sm(low, low + 0.1, y) * sm(high, high - 0.07, y));
    }
    return (point[v] = p);
  };
  const inside = (s: (typeof skins)[0], i: number) => { const y = s.P[i * 3 + 1]; return y > low && y < high && Math.abs(s.P[i * 3]) < wide; };
  const ea: number[] = [], eb: number[] = [];
  for (const s of skins) for (let t = 0; t + 2 < s.I.length; t += 3) {
    const a = s.I[t], b = s.I[t + 1], c = s.I[t + 2];
    if (!inside(s, a) && !inside(s, b) && !inside(s, c)) continue;
    const pa = add(s, a), pb = add(s, b), pc = add(s, c);
    ea.push(pa, pb, pc); eb.push(pb, pc, pa);
  }
  const n = pull.length;
  if (!n) return 0;
  const cnt = new Int32Array(n + 1);
  for (let e = 0; e < ea.length; e++) { cnt[ea[e] + 1]++; cnt[eb[e] + 1]++; }
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const nb = new Int32Array(cnt[n]), fill = cnt.slice(0, n);
  let len = 0;
  for (let e = 0; e < ea.length; e++) {
    const a = ea[e], b = eb[e];
    nb[fill[a]++] = b; nb[fill[b]++] = a;
    len += Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  }
  len /= ea.length;
  const rounds = Math.min(60, Math.max(2, Math.round((0.03 / Math.max(len, 1e-3)) ** 2 * 3)));
  let A = Float32Array.from(wts), T = Float32Array.from(wts);
  const live: number[] = [];
  for (let i = 0; i < n; i++) if (pull[i] > 0 && cnt[i + 1] > cnt[i]) live.push(i);
  const sum = new Float32Array(C);
  for (let r = 0; r < rounds; r++) {
    for (const i of live) {
      sum.fill(0);
      const a = cnt[i], b = cnt[i + 1];
      for (let j = a; j < b; j++) { const o = nb[j] * C; for (let c = 0; c < C; c++) sum[c] += A[o + c]; }
      const k = 0.6 * pull[i], o = i * C, inv = 1 / (b - a);
      for (let c = 0; c < C; c++) T[o + c] = A[o + c] + (sum[c] * inv - A[o + c]) * k;
    }
    [A, T] = [T, A];
  }
  const acc = new Float32Array(C);
  let moved = 0;
  for (const s of skins) for (let i = 0, m = s.P.length / 3; i < m; i++) {
    const p = point[s.at + i] < 0 && inside(s, i) ? add(s, i) : point[s.at + i];
    if (p >= n) continue;
    if (p < 0 || pull[p] <= 0) continue;
    for (let c = 0; c < C; c++) acc[c] = A[p * C + c];
    let all = 0;
    for (let c = 0; c < 4; c++) {
      let best = 0; for (let q = 1; q < C; q++) if (acc[q] > acc[best]) best = q;
      s.B[i * 4 + c] = BONES[best]; s.W[i * 4 + c] = acc[best]; all += acc[best]; acc[best] = 0;
    }
    for (let c = 0; c < 4; c++) s.W[i * 4 + c] /= all;
    moved++;
  }
  return moved;
}
