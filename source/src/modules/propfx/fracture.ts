
import { clamp } from './kinds.ts';

export interface Soup {
  pos: Float32Array;
  count: number;
}

export interface Chunk { tris: number[]; center: [number, number, number]; axes: number[]; half: [number, number, number] }



function find(up: Int32Array, i: number) { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }

function islands(s: Soup, cell: number): { of: Int32Array; n: number } {
  const up = new Int32Array(s.count), P = s.pos, inv = 1 / cell;
  for (let i = 0; i < s.count; i++) up[i] = i;
  let size = 1024;
  while (size < s.count * 4) size *= 2;
  const keys = new Int32Array(size * 3), who = new Int32Array(size).fill(-1), mask = size - 1;
  for (let v = 0, t = 0; t < s.count; t++) for (let c = 0; c < 3; c++, v += 3) {
    const x = Math.round(P[v] * inv), y = Math.round(P[v + 1] * inv), z = Math.round(P[v + 2] * inv);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const o = who[h], k = h * 3;
      if (o < 0) { who[h] = t; keys[k] = x; keys[k + 1] = y; keys[k + 2] = z; break; }
      if (keys[k] === x && keys[k + 1] === y && keys[k + 2] === z) { const a = find(up, t), b = find(up, o); if (a !== b) up[a] = b; break; }
      h = (h + 1) & mask;
    }
  }
  const id = new Int32Array(s.count).fill(-1), of = new Int32Array(s.count);
  let n = 0;
  for (let t = 0; t < s.count; t++) { const r = find(up, t); of[t] = id[r] < 0 ? (id[r] = n++) : id[r]; }
  return { of, n };
}

interface Unit { tris: number[]; x: number; y: number; z: number; w: number }

function cluster(pts: Float32Array, w: Float32Array, n: number, k: number, r: () => number): Int32Array {
  const seeds = new Float32Array(k * 3), d2 = new Float32Array(n).fill(Infinity), of = new Int32Array(n).fill(-1);
  let pick = (r() * n) | 0;
  for (let s = 0; s < k; s++) {
    seeds.set(pts.subarray(pick * 3, pick * 3 + 3), s * 3);
    let best = -1;
    for (let i = 0; i < n; i++) {
      const dx = pts[i * 3] - seeds[s * 3], dy = pts[i * 3 + 1] - seeds[s * 3 + 1], dz = pts[i * 3 + 2] - seeds[s * 3 + 2];
      d2[i] = Math.min(d2[i], dx * dx + dy * dy + dz * dz);
      const score = w[i] > 0 ? d2[i] * (0.6 + r() * 0.8) : -1;
      if (score > best) { best = score; pick = i; }
    }
  }
  const its = n > 2000 ? 2 : 3;
  for (let it = 0; it < its; it++) {
    const sum = new Float64Array(k * 4);
    for (let i = 0; i < n; i++) {
      let b = 0, bd = Infinity;
      for (let s = 0; s < k; s++) {
        const dx = pts[i * 3] - seeds[s * 3], dy = pts[i * 3 + 1] - seeds[s * 3 + 1], dz = pts[i * 3 + 2] - seeds[s * 3 + 2], d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; b = s; }
      }
      of[i] = b;
      const g = w[i] + 1e-9;
      sum[b * 4] += pts[i * 3] * g; sum[b * 4 + 1] += pts[i * 3 + 1] * g; sum[b * 4 + 2] += pts[i * 3 + 2] * g; sum[b * 4 + 3] += g;
    }
    if (it < its - 1) for (let s = 0; s < k; s++) if (sum[s * 4 + 3] > 0) for (let a = 0; a < 3; a++) seeds[s * 3 + a] = sum[s * 4 + a] / sum[s * 4 + 3];
  }
  return of;
}

function boxOf(P: Float32Array, tris: number[], lo: number[], hi: number[]) {
  lo[0] = lo[1] = lo[2] = Infinity; hi[0] = hi[1] = hi[2] = -Infinity;
  for (const t of tris) for (let i = t * 9, e = i + 9; i < e; i += 3) for (let a = 0; a < 3; a++) { const v = P[i + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
}

export function divide(s: Soup, want: number, r: () => number): Chunk[] | null {
  const { pos: P, count: n } = s;
  if (n < 12) return null;
  const C = new Float32Array(n * 3), A = new Float32Array(n), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let total = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
    A[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    total += A[t];
    for (let a = 0; a < 3; a++) {
      const p = P[o + a], q = P[o + 3 + a], u = P[o + 6 + a];
      C[t * 3 + a] = (p + q + u) / 3;
      lo[a] = Math.min(lo[a], p, q, u); hi[a] = Math.max(hi[a], p, q, u);
    }
  }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(size > 0.1) || size > 12 || !(total > 0)) return null;
  for (let i = 0; i < n * 9; i++) P[i] -= lo[i % 3];
  for (let i = 0; i < n * 3; i++) C[i] -= lo[i % 3];
  const base: [number, number, number] = [lo[0], lo[1], lo[2]];

  const isl = islands(s, clamp(size / 2000, 0.0005, 0.003));
  const units: Unit[] = Array.from({ length: isl.n }, () => ({ tris: [], x: 0, y: 0, z: 0, w: 0 }));
  for (let t = 0; t < n; t++) {
    const u = units[isl.of[t]], w = A[t] + 1e-8;
    u.tris.push(t); u.x += C[t * 3] * w; u.y += C[t * 3 + 1] * w; u.z += C[t * 3 + 2] * w; u.w += w;
  }
  for (const u of units) { u.x /= u.w; u.y /= u.w; u.z /= u.w; }

  const k = Math.max(3, Math.round(want)), parts: Unit[] = [], bulk = Math.max(0.3, 1.6 / k);
  let weighty = 0, sound = 0, rest = 0;
  for (const u of units) if (u.w / total <= bulk) { rest += u.w; if (u.w > total * 0.01) sound++; }
  for (const u of units) {
    const share = u.w / total;
    if (share > bulk) {
      const m = Math.round(clamp(share * k, 2, k));
      if (u.tris.length < 60 * m + 60) {
        if (sound >= 5 && rest > total * 0.45) continue;
        return null;
      }
      const pts = new Float32Array(u.tris.length * 3), w = new Float32Array(u.tris.length);
      const f = 9 / size, ph = r() * 6, amp = size * 0.06;
      u.tris.forEach((t, i) => {
        const x = C[t * 3], y = C[t * 3 + 1], z = C[t * 3 + 2];
        pts[i * 3] = x + Math.sin(y * f * 2 + z * f + ph) * amp; pts[i * 3 + 1] = y + Math.sin(x * f * 2 + z * f * 1.7) * amp; pts[i * 3 + 2] = z + Math.sin(x * f + y * f * 2.3 + ph) * amp;
        w[i] = A[t];
      });
      const of = cluster(pts, w, u.tris.length, m, r), sub: Unit[] = Array.from({ length: m }, () => ({ tris: [], x: 0, y: 0, z: 0, w: 0 }));
      u.tris.forEach((t, i) => { const q = sub[of[i]], g = A[t] + 1e-8; q.tris.push(t); q.x += C[t * 3] * g; q.y += C[t * 3 + 1] * g; q.z += C[t * 3 + 2] * g; q.w += g; });
      for (const q of sub) if (q.tris.length) { q.x /= q.w; q.y /= q.w; q.z /= q.w; parts.push(q); weighty++; }
    } else { parts.push(u); if (share > 0.02) weighty++; }
  }
  if (weighty < 3) return null;

  let groups: number[][];
  if (parts.length <= k) groups = parts.map((u) => u.tris);
  else {
    const pts = new Float32Array(parts.length * 3), w = new Float32Array(parts.length);
    parts.forEach((u, i) => { pts[i * 3] = u.x; pts[i * 3 + 1] = u.y; pts[i * 3 + 2] = u.z; w[i] = u.w > total * 0.01 ? u.w : 0; });
    const l = [0, 0, 0], u2 = [0, 0, 0], run = Float32Array.from(pts);
    const longOf = parts.map((u) => { boxOf(P, u.tris, l, u2); const e = [0, 1, 2].map((a) => u2[a] - l[a]).map((v, a) => [v, a]).sort((p, q) => q[0] - p[0]); return e[0][0] > e[1][0] * 3 ? e[0][1] : -1; });
    const most = [0, 1, 2].map((a) => parts.reduce((t, u, i) => t + (longOf[i] === a ? u.w : 0), 0)), main = most.indexOf(Math.max(...most));
    parts.forEach((_, i) => { if (longOf[i] >= 0 && longOf[i] !== main) run[i * 3 + longOf[i]] += size * 0.6; });
    const of = cluster(run, w, parts.length, k, r);
    groups = Array.from({ length: k }, () => []);
    parts.forEach((u, i) => { for (const t of u.tris) groups[of[i]].push(t); });
    groups = groups.filter((g) => g.length);
  }
  if (groups.length < 2) return null;

  return groups.map((tris) => {
    boxOf(P, tris, lo, hi);
    const h = [0, 1, 2].map((a) => (hi[a] - lo[a]) / 2), order = [0, 1, 2].sort((a, b) => h[b] - h[a]);
    const X = [0, 0, 0], Y = [0, 0, 0];
    X[order[0]] = 1; Y[order[2]] = 1;
    const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
    return {
      tris, axes: [...X, ...Y, ...Z],
      center: [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2 + base[a]) as [number, number, number],
      half: [Math.max(0.03, h[order[0]]), Math.max(0.012, h[order[2]]), Math.max(0.02, h[order[1]])],
    };
  });
}
