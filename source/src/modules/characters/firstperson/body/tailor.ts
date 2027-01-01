import { CHEST, HIPS, NECK, NB, SPINE, foot, shin, thigh } from '../../rig.ts';
import { armOf } from './outfit.ts';

export interface Cloth {
  P: Float32Array; B: Float32Array; W: Float32Array; I: ArrayLike<number>;
  col?: Uint8Array | null;
  drop?: Uint8Array;
  moved?: boolean; reweighed?: boolean;
  pants?: Uint8Array;
  outer?: boolean;
  N?: Float32Array;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

function armShare(c: Cloth) {
  const n = c.P.length / 3, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (armOf(c.B[i * 4 + k] | 0) >= 0) w += c.W[i * 4 + k]; out[i] = w; }
  return out;
}

function weld(P: Float32Array) {
  const n = P.length / 3, id = new Int32Array(n), seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = (Math.round(P[i * 3] * 4000) + 4096) * 67108864 + (Math.round(P[i * 3 + 1] * 4000) + 4096) * 8192 + Math.round(P[i * 3 + 2] * 4000) + 4096;
    let w = seen.get(k); if (w === undefined) seen.set(k, (w = i)); id[i] = w;
  }
  return id;
}

const X0 = -0.2, Y0 = 0.8, CELL = 0.006, NX = 67, NY = 120;
class Depth {
  z = new Float32Array(NX * NY).fill(9);
  tri = new Int32Array(NX * NY).fill(-1);
  static cell(x: number, y: number) { const i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL); return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i; }
  add(c: Cloth, t: number) {
    const P = c.P, a = c.I[t * 3] * 3, b = c.I[t * 3 + 1] * 3, d = c.I[t * 3 + 2] * 3;
    const ax = (P[a] - X0) / CELL, ay = (P[a + 1] - Y0) / CELL, bx = (P[b] - X0) / CELL, by = (P[b + 1] - Y0) / CELL, cx = (P[d] - X0) / CELL, cy = (P[d + 1] - Y0) / CELL;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(NY - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5 - ax, py = j + 0.5 - ay, u = (px * (cy - ay) - (cx - ax) * py) / det, v = ((bx - ax) * py - px * (by - ay)) / det;
      if (u < -0.05 || v < -0.05 || u + v > 1.05) continue;
      const z = P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[d + 2] - P[d + 2]), o = j * NX + i;
      if (z < this.z[o]) { this.z[o] = z; this.tri[o] = t; }
    }
  }
}

const front = (c: Cloth, t: number, arm: Float32Array, mid: number) => { const a = c.I[t * 3]; return arm[a] < 0.5 && c.P[a * 3 + 2] < mid; };

function outerOf(list: Cloth[], arms: Float32Array[], mid: number) {
  const maps = list.map((c, k) => { const D = new Depth(); for (let t = 0; t < c.I.length / 3; t++) if (front(c, t, arms[k], mid)) D.add(c, t); return D; });
  let best = -1, most = 0;
  maps.forEach((A, k) => {
    let over = 0, under = 0;
    maps.forEach((B, j) => { if (j !== k) for (let o = 0; o < A.z.length; o++) if (A.z[o] < 9 && B.z[o] < 9 && Math.abs(A.z[o] - B.z[o]) < 0.08) { if (A.z[o] < B.z[o]) over++; else under++; } });
    if (over > 150 && over > under * 2 && over > most) { most = over; best = k; }
  });
  return { k: best, maps };
}

function inset(c: Cloth, arm: Float32Array, mid: number) {
  const col = c.col, nt = c.I.length / 3;
  if (!col) return null;
  const cx = new Float32Array(nt), cy = new Float32Array(nt), on = new Uint8Array(nt);
  const inner = [0, 0, 0], outer = [0, 0, 0];
  const pick = (lo: number, hi: number, out: number[]) => {
    const l: number[] = [];
    for (let t = 0; t < nt; t++) if (on[t] && Math.abs(cx[t]) >= lo && Math.abs(cx[t]) < hi && cy[t] > 1.0 && cy[t] < 1.42) l.push(t);
    if (l.length < 20) return false;
    for (let k = 0; k < 3; k++) { const v = l.map((t) => col[t * 3 + k]).sort((p, q) => p - q); out[k] = v[v.length >> 1]; }
    return true;
  };
  for (let t = 0; t < nt; t++) {
    if (!front(c, t, arm, mid)) continue;
    const a = c.I[t * 3] * 3, b = c.I[t * 3 + 1] * 3, d = c.I[t * 3 + 2] * 3;
    cx[t] = (c.P[a] + c.P[b] + c.P[d]) / 3; cy[t] = (c.P[a + 1] + c.P[b + 1] + c.P[d + 1]) / 3; on[t] = 1;
  }
  if (!pick(0.1, 0.16, outer)) return null;
  const far = (t: number, r: number[]) => Math.hypot(col[t * 3] - r[0], col[t * 3 + 1] - r[1], col[t * 3 + 2] - r[2]);
  const odd: number[] = [];
  for (let t = 0; t < nt; t++) if (on[t] && Math.abs(cx[t]) < 0.03 && cy[t] > 1.0 && cy[t] < 1.43 && far(t, outer) > 110) odd.push(t);
  if (odd.length < 30) return null;
  for (let k = 0; k < 3; k++) { const v = odd.map((t) => col[t * 3 + k]).sort((p, q) => p - q); inner[k] = v[v.length >> 1]; }
  const gap = Math.hypot(inner[0] - outer[0], inner[1] - outer[1], inner[2] - outer[2]);
  const is = new Uint8Array(nt);
  let count = 0, wide = 0;
  for (let t = 0; t < nt; t++) if (on[t] && far(t, inner) < gap * 0.4 && cy[t] > 0.85) { if (Math.abs(cx[t]) < 0.1) { is[t] = 1; count++; } else wide++; }
  return count > 30 && wide < count * 0.3 ? is : null;
}

export function layer(list: Cloth[], J: ArrayLike<number>) {
  const mid = J[CHEST * 3 + 2] - 0.03, arms = list.map(armShare);
  const { k: top, maps } = outerOf(list, arms, mid);
  if (top < 0) return;
  const O = list[top], isIn = inset(O, arms[top], mid);
  O.outer = true;
  const shell = new Depth();
  for (let t = 0; t < O.I.length / 3; t++) if (front(O, t, arms[top], mid) && !isIn?.[t]) shell.add(O, t);
  const left = new Float32Array(NY), right = new Float32Array(NY), open = new Uint8Array(NY);
  for (let j = 0; j < NY; j++) {
    const c = Math.floor(-X0 / CELL);
    if (shell.z[j * NX + c] < 9) continue;
    let i = c; while (i > 0 && shell.z[j * NX + i] === 9) i--;
    let r = c; while (r < NX - 1 && shell.z[j * NX + r] === 9) r++;
    if (i > 0 && r < NX - 1) { left[j] = X0 + (i + 1) * CELL; right[j] = X0 + r * CELL; open[j] = 1; }
  }
  const L0 = left.slice(), R0 = right.slice();
  for (let j = 0; j < NY; j++) {
    if (!open[j]) continue;
    let l = 0, r = 0, m = 0;
    for (let q = Math.max(0, j - 4); q <= Math.min(NY - 1, j + 4); q++) if (open[q]) { l += L0[q]; r += R0[q]; m++; }
    left[j] = l / m; right[j] = r / m;
  }
  const row = (y: number) => clamp(Math.floor((y - Y0) / CELL), 0, NY - 1);

  if (isIn) {
    const id = weld(O.P), n = O.P.length / 3, mark = new Uint8Array(n);
    for (let t = 0; t < isIn.length; t++) if (isIn[t]) for (let k = 0; k < 3; k++) mark[id[O.I[t * 3 + k]]] = 1;
    for (let t = 0; t < isIn.length; t++) if (!isIn[t]) for (let k = 0; k < 3; k++) { const v = id[O.I[t * 3 + k]]; if (mark[v]) mark[v] = 2; }
    const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) if (id[i] === i && mark[i]) {
      const x = O.P[i * 3], y = O.P[i * 3 + 1] - 1.3, z = O.P[i * 3 + 2], q = x * x;
      s[0]++; s[1] += y; s[2] += q; s[3] += y * y; s[4] += y * q; s[5] += q * q; s[6] += z; s[7] += y * z; s[8] += q * z;
    }
    const fit = solve3(s);
    if (fit) {
      const to = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (id[i] !== i || !mark[i]) continue;
        const x = O.P[i * 3], y = O.P[i * 3 + 1], z = O.P[i * 3 + 2], j = row(y);
        let want = fit[0] + fit[1] * (y - 1.3) + fit[2] * x * x;
        if (open[j]) want += 0.008 * smooth(0.015, -0.005, Math.min(x - left[j], right[j] - x));
        to[i] = clamp(want - z, -0.015, 0.025) * (mark[i] === 2 ? 0.5 : 1);
      }
      for (let i = 0; i < n; i++) if (mark[id[i]]) O.P[i * 3 + 2] += to[id[i]];
      O.moved = true;
    }
  }

  const whole = isIn ? new Depth() : maps[top];
  if (isIn) for (let t = 0; t < O.I.length / 3; t++) if (front(O, t, arms[top], mid)) whole.add(O, t);
  const acc = new Float32Array(NB);
  list.forEach((U, k) => {
    if (k === top) return;
    const n = U.P.length / 3, cover = new Uint8Array(n);
    let any = false;
    for (let i = 0; i < n; i++) {
      const x = U.P[i * 3], y = U.P[i * 3 + 1], z = U.P[i * 3 + 2];
      if (z > mid || arms[k][i] > 0.5) continue;
      const o = Depth.cell(x, y); if (o < 0) continue;
      const ci = o % NX, cj = (o / NX) | 0;
      let deep = -9, near = -1, nd = 99, full = 0;
      for (let j = Math.max(0, cj - 2); j <= Math.min(NY - 1, cj + 2); j++) for (let q = Math.max(0, ci - 2); q <= Math.min(NX - 1, ci + 2); q++) {
        const v = whole.z[j * NX + q]; if (v === 9 || Math.abs(v - z) > 0.06) continue;
        full++; if (v > deep) deep = v;
        const dd = (j - cj) ** 2 + (q - ci) ** 2; if (dd < nd) { nd = dd; near = whole.tri[j * NX + q]; }
      }
      if (near < 0) continue;
      const hidden = whole.z[o] < 9 && Math.abs(whole.z[o] - z) < 0.06;
      if (hidden && full === 25 && y > J[HIPS * 3 + 1] + 0.1) cover[i] = 1;
      const want = deep + (hidden ? 0.02 : 0.012);
      if (z < want) { U.P[i * 3 + 2] = Math.min(want, z + 0.05); U.moved = true; }
      if (y > J[HIPS * 3 + 1] - 0.05) {
        const src = O.I[near * 3];
        acc.fill(0);
        for (let c = 0; c < 4; c++) { const tie = 0.9 * smooth(J[HIPS * 3 + 1] - 0.05, J[HIPS * 3 + 1] + 0.08, y); acc[O.B[src * 4 + c] | 0] += O.W[src * 4 + c] * tie; acc[U.B[i * 4 + c] | 0] += U.W[i * 4 + c] * (1 - tie); }
        let sum = 0;
        for (let c = 0; c < 4; c++) { let b = 0; for (let q = 1; q < NB; q++) if (acc[q] > acc[b]) b = q; U.B[i * 4 + c] = b; U.W[i * 4 + c] = acc[b]; sum += acc[b]; acc[b] = 0; }
        for (let c = 0; c < 4; c++) U.W[i * 4 + c] /= sum || 1;
        U.reweighed = true;
      }
      any = true;
    }
    if (!any) return;
    const nt = U.I.length / 3, drop = new Uint8Array(nt);
    let dropped = 0;
    for (let t = 0; t < nt; t++) if (cover[U.I[t * 3]] && cover[U.I[t * 3 + 1]] && cover[U.I[t * 3 + 2]]) { drop[t] = 1; dropped++; }
    if (dropped) U.drop = drop;
  });
}

function solve3(s: number[]): number[] | null {
  const m = [[s[0], s[1], s[2], s[6]], [s[1], s[3] + 1e-6, s[4], s[7]], [s[2], s[4], s[5] + 1e-8, s[8]]];
  for (let i = 0; i < 3; i++) {
    let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-14) return null;
    for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

export function slim(list: Cloth[], J: ArrayLike<number>, depth = 0.7, width = 0.88) {
  const hip = J[HIPS * 3 + 1], neck = J[NECK * 3 + 1], axis = J[SPINE * 3 + 2] - 0.04;
  for (const c of list) {
    const arm = armShare(c), n = c.P.length / 3;
    for (let i = 0; i < n; i++) {
      const y = c.P[i * 3 + 1], k = smooth(hip - 0.32, hip - 0.04, y) * smooth(neck + 0.06, neck - 0.04, y) * (1 - arm[i]);
      if (k <= 0) continue;
      const z = c.P[i * 3 + 2] - axis;
      c.P[i * 3] *= 1 + (width - 1) * k;
      if (z < 0) {
        const flat = depth * (1 - 0.25 * smooth(0.07, 0.16, -z)); c.P[i * 3 + 2] = axis + z * (1 + (flat - 1) * k);
        const N = c.N;
        if (N && N[i * 3 + 2] < 0) {
          const t = k * 0.6 * smooth(0.02, 0.08, -z) * smooth(0.16, 0.08, Math.abs(c.P[i * 3]));
          const nx = N[i * 3] * (1 - t) + c.P[i * 3] * 2 * t, ny = N[i * 3 + 1] * (1 - t), nz = N[i * 3 + 2] * (1 - t) - t, l = Math.hypot(nx, ny, nz) || 1;
          N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
        }
      }
      c.moved = true;
    }
  }
}

export function tuck(list: Cloth[], J: ArrayLike<number>) {
  const hip = J[HIPS * 3 + 1], cz = J[HIPS * 3 + 2];
  for (const c of list) {
    if (!c.outer) continue;
    const arm = armShare(c), n = c.P.length / 3;
    for (let i = 0; i < n; i++) {
      const y = c.P[i * 3 + 1], k = smooth(hip + 0.12, hip - 0.08, y) * (1 - arm[i]);
      if (k <= 0) continue;
      const x = c.P[i * 3], z = c.P[i * 3 + 2] - cz;
      c.P[i * 3] = x * (1 - 0.06 * k);
      if (z < 0) c.P[i * 3 + 2] = cz + z * (1 - 0.12 * k);
      c.P[i * 3 + 1] = y + Math.max(0, hip + 0.04 - y) * 0.3 * k;
      c.moved = true;
      let slot = -1, moved = 0;
      for (let q = 0; q < 4; q++) {
        const o = i * 4 + q, b = c.B[o] | 0;
        if (c.W[o] <= 0) continue;
        if (b >= thigh(0)) { const m = c.W[o] * 0.5 * k; c.W[o] -= m; moved += m; } else if (slot < 0 || b === HIPS) slot = o;
      }
      if (moved > 0) {
        if (slot < 0) for (let q = 0; q < 4; q++) if (c.W[i * 4 + q] <= 0) { slot = i * 4 + q; c.B[slot] = HIPS; c.W[slot] = 0; break; }
        if (slot >= 0) { c.W[slot] += moved; c.reweighed = true; } else for (let q = 0; q < 4; q++) if (c.W[i * 4 + q] > 0) c.W[i * 4 + q] /= 1 - 0.5 * k;
      }
    }
  }
}

export function trim(list: Cloth[], J: ArrayLike<number>, by = 0.8) {
  for (const c of list) {
    const n = c.P.length / 3;
    for (let i = 0; i < n; i++) {
      let l = 0, r = 0;
      for (let q = 0; q < 4; q++) { const b = c.B[i * 4 + q] | 0, w = c.W[i * 4 + q]; if (w > 0 && b >= thigh(0)) { if (b >= thigh(1)) r += w; else l += w; } }
      const leg = l + r;
      if (leg <= 0) continue;
      const x = c.P[i * 3], y = c.P[i * 3 + 1], z = c.P[i * 3 + 2];
      for (let s = 0; s < 2; s++) {
        const share = (s ? r : l) / leg;
        if (share <= 0) continue;
        const T = thigh(s) * 3, K = shin(s) * 3, F = foot(s) * 3;
        const k = smooth(J[F + 1] + 0.08, J[F + 1] + 0.25, y) * smooth(J[T + 1] + 0.08, J[T + 1] - 0.08, y) * Math.min(1, leg);
        if (k <= 0) continue;
        const A = y > J[K + 1] ? K : F, B = y > J[K + 1] ? T : K, t = clamp((y - J[A + 1]) / (J[B + 1] - J[A + 1]), 0, 1);
        const cx = J[A] + (J[B] - J[A]) * t, cz = J[A + 2] + (J[B + 2] - J[A + 2]) * t, f = (by - 1) * k * share;
        c.P[i * 3] += (x - cx) * f; c.P[i * 3 + 2] += (z - cz) * f;
        c.moved = true;
      }
    }
  }
}
