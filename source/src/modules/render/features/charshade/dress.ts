import { trace } from './form.ts';

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
interface V3 { x: number; y: number; z: number }

export const KIND = { cloth: 0, denim: 1, knit: 2, leather: 3, nylon: 4, hard: 5, poplin: 6, skin: 7, eye: 8, hair: 9 } as const;
export const IRIS = 0.44;
export const RIGHT = 8;
export const STRIDE = 8;

export interface Piece {
  P: Float32Array; N: Float32Array; U: Float32Array; S: Float32Array; idx: Uint16Array | Uint32Array;
  hair: boolean; authored: boolean; ratio: number;
  codes?: Uint8Array;
}
export interface Prepared { D: Float32Array; fit: number[] }

interface Lids { x: number; y: number; w: number; h: number }
interface Eye { x: number; y: number; z: number; r: number; round: boolean; lids: Lids; J: number[] }

function opening(e: Omit<Eye, 'lids' | 'J'>, P: Float32Array, S: ArrayLike<number>, idx: ArrayLike<number>, depth: (dx: number, dy: number) => number): Lids {
  const G = 32, R = e.r * 1.25, cell = (2 * R) / G, front = new Float32Array(G * G).fill(1e9), x0 = e.x - R, y0 = e.y - R;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (S[a * 4] === KIND.eye) continue;
    const ax = (P[a * 3] - x0) / cell, ay = (P[a * 3 + 1] - y0) / cell, bx = (P[b * 3] - x0) / cell, by = (P[b * 3 + 1] - y0) / cell, cx = (P[c * 3] - x0) / cell, cy = (P[c * 3 + 1] - y0) / cell;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G - 1, Math.ceil(Math.max(ax, bx, cx)));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(G - 1, Math.ceil(Math.max(ay, by, cy)));
    if (j0 > j1 || P[a * 3 + 2] > e.z + e.r || P[a * 3 + 2] < e.z - 0.08) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5 - ax, py = j + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = P[a * 3 + 2] * (1 - u - v) + P[b * 3 + 2] * u + P[c * 3 + 2] * v, o = j * G + i;
      if (z < front[o]) front[o] = z;
    }
  }
  const seen = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= G || j >= G) return false;
    const dx = x0 + (i + 0.5) * cell - e.x, dy = y0 + (j + 0.5) * cell - e.y;
    return front[j * G + i] > depth(dx, dy);
  };
  let start = -1, best = 1e9;
  for (let j = 10; j < 22; j++) for (let i = 10; i < 22; i++) { const d = Math.hypot(i - 15.5, j - 15.5); if (d < best && seen(i, j)) { best = d; start = j * G + i; } }
  const guess = { x: 0, y: 0, w: 0.95, h: 0.42 };
  if (start < 0) return guess;
  const mark = new Uint8Array(G * G), todo = [start], top = new Int16Array(G).fill(-1), low = new Int16Array(G).fill(G);
  mark[start] = 1;
  let l = G, r = -1;
  while (todo.length) {
    const o = todo.pop()!, i = o % G, j = (o / G) | 0;
    if (j > top[i]) top[i] = j; if (j < low[i]) low[i] = j;
    l = Math.min(l, i); r = Math.max(r, i);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (j + dj) * G + i + di; if (seen(i + di, j + dj) && !mark[q]) { mark[q] = 1; todo.push(q); } }
  }
  const w = ((r - l + 1) * cell) / 2 / e.r, mid = ((l + r) / 2) | 0;
  let up = -1, dn = G;
  for (let i = Math.max(l, mid - 2); i <= Math.min(r, mid + 2); i++) { up = Math.max(up, top[i]); dn = Math.min(dn, low[i]); }
  const h = ((up - dn + 1) * cell) / 2 / e.r;
  if (w > 1.15 || w < 0.4 || h > 0.8 || h < 0.12) return guess;
  return { x: (x0 + ((l + r + 1) / 2) * cell - e.x) / e.r, y: (y0 + ((up + dn + 1) / 2) * cell - e.y) / e.r, w, h };
}

function findEyes(P: Float32Array, U: Float32Array, S: ArrayLike<number>, idx: ArrayLike<number>, ratio: number, face: Lids3): (Eye | null)[] {
  const box = [0, 1].map(() => ({ lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] })), n = P.length / 3;
  for (let i = 0; i < n; i++) if (S[i * 4] === KIND.eye) {
    const b = box[P[i * 3] > 0 ? 1 : 0];
    for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], P[i * 3 + k]); b.hi[k] = Math.max(b.hi[k], P[i * 3 + k]); }
  }
  return box.map((b, s) => {
    if (b.lo[0] > b.hi[0]) return null;
    const v = (f: (k: number) => number) => ({ x: f(0), y: f(1), z: f(2) });
    const size = v((k) => b.hi[k] - b.lo[k]), c = v((k) => (b.hi[k] + b.lo[k]) / 2);
    if (size.x > 0.05 || size.x < 0.008) return null;
    const round = size.y > size.x * 0.75 && size.z > size.x * 0.3;
    const r0 = clamp(Math.max(size.x, size.y) / 2, 0.01, 0.02), r = round ? r0 : 0.013;
    const e = { x: c.x, y: c.y, z: size.z < r * 1.9 ? b.lo[2] + r : c.z, r, round };
    const depth = round ? (dx: number, dy: number) => { const q = r * r - dx * dx - dy * dy; return q > 0 ? e.z - Math.sqrt(q) + 0.0005 : -1e9; }
      : (dx: number, dy: number) => ((dx / (size.x / 2)) ** 2 + (dy / (size.y / 2)) ** 2 < 1 ? c.z : -1e9);
    const lids = round ? opening(e, face.P, face.S, face.idx, depth) : { x: 0, y: 0, w: size.x / 2 / r, h: size.y / 2 / r };
    let xx = 0, xy = 0, yy = 0;
    const acc = [0, 0, 0, 0], rr = r * (ratio / IRIS);
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t], q = idx[t + 1], w = idx[t + 2];
      if (S[a * 4] !== KIND.eye || (P[a * 3] > 0 ? 1 : 0) !== s || P[a * 3 + 2] > e.z || Math.hypot(P[a * 3] - e.x, P[a * 3 + 1] - e.y) > r * 0.5) continue;
      for (const o of [q, w]) {
        const dx = (P[o * 3] - P[a * 3]) / rr, dy = (P[o * 3 + 1] - P[a * 3 + 1]) / rr, du = U[o * 2] - U[a * 2], dv = U[o * 2 + 1] - U[a * 2 + 1];
        xx += dx * dx; xy += dx * dy; yy += dy * dy;
        acc[0] += dx * du; acc[1] += dy * du; acc[2] += dx * dv; acc[3] += dy * dv;
      }
    }
    const det = xx * yy - xy * xy;
    const J = det > 1e-6 ? [(yy * acc[0] - xy * acc[1]) / det, (xx * acc[1] - xy * acc[0]) / det, (yy * acc[2] - xy * acc[3]) / det, (xx * acc[3] - xy * acc[2]) / det] : [0, 0, 0, 0];
    return { ...e, lids, J };
  });
}

function curvature(idx: ArrayLike<number>, P: Float32Array, N: Float32Array, S: Float32Array, n: number) {
  let size = 1; while (size < n * 2) size <<= 1;
  const tab = new Int32Array(size).fill(-1), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    rep[i] = i;
    if (S[i * 4] !== KIND.skin) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let h = (Math.imul(Math.round(x * 4000), 73856093) ^ Math.imul(Math.round(y * 4000), 19349663) ^ Math.imul(Math.round(z * 4000), 83492791)) & (size - 1);
    for (;;) {
      const j = tab[h];
      if (j < 0) { tab[h] = i; break; }
      if (Math.abs(P[j * 3] - x) < 3e-4 && Math.abs(P[j * 3 + 1] - y) < 3e-4 && Math.abs(P[j * 3 + 2] - z) < 3e-4) { rep[i] = j; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const sum = new Float32Array(n), wt = new Float32Array(n), curve = new Float32Array(n), tris: number[] = [];
  let len = 0, cnt = 0;
  const edge = (a: number, b: number) => {
    const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2], l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 1e-10) return;
    sum[rep[a]] += clamp(((N[b * 3] - N[a * 3]) * dx + (N[b * 3 + 1] - N[a * 3 + 1]) * dy + (N[b * 3 + 2] - N[a * 3 + 2]) * dz) / l2, -250, 250); wt[rep[a]]++;
    if (cnt < 2000) { len += Math.sqrt(l2); cnt++; }
  };
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (S[a * 4] !== KIND.skin) continue;
    edge(a, b); edge(b, c); edge(c, a);
    tris.push(rep[a], rep[b], rep[c]);
  }
  for (let i = 0; i < n; i++) if (wt[i]) curve[i] = sum[i] / wt[i];
  const e = cnt ? Math.max(len / cnt, 1e-3) : 0.01;
  for (let s = clamp(Math.round((0.006 / e) ** 2 / 2), 1, 6); s > 0; s--) {
    sum.fill(0); wt.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const i = tris[t], j = tris[t + 1], k = tris[t + 2], all = curve[i] + curve[j] + curve[k];
      sum[i] += all; sum[j] += all; sum[k] += all; wt[i] += 3; wt[j] += 3; wt[k] += 3;
    }
    for (let i = 0; i < n; i++) if (wt[i]) curve[i] = sum[i] / wt[i];
  }
  for (let i = 0; i < n; i++) curve[i] = curve[rep[i]];
  return curve;
}

const TRAITS = [[0.8, 0.12, 0.8, 0.022], [0.55, 0.2, 0.82, 0.03], [1, 0.22, 0.88, 0.06], [0.05, 0.18, 0.45, 0.07], [0.15, 0.08, 0.55, 0.05],
  [0, 0.06, 0.3, 0.08], [0.5, 0.1, 0.72, 0.02], [0, 0, 0.4, 0.03], [0, 0, 0.05, 0.05], [0, 0, 0.65, 0.05]];

export function prepare(pieces: Piece[], head: V3): Prepared[] {
  const parts = pieces.map((p) => ({ P: p.P, N: p.N, idx: p.idx, thin: p.hair, out: undefined as Float32Array | undefined }));
  if (pieces.some((p) => !p.hair)) trace(parts, head);
  const around = aroundEyes(pieces), sockets = socketsOf(pieces, head);
  return pieces.map((p, i) => {
    const D = new Float32Array((p.P.length / 3) * STRIDE);
    if (p.hair) { dressHair(p, D); return { D, fit: [] }; }
    return { D, fit: dressBody(p, D, parts[i].out!, head, around, sockets) };
  });
}

function socketsOf(pieces: Piece[], head: V3): V3[] {
  const sum = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (const { P, S, hair } of pieces) if (!hair) for (let i = 0; i < S.length / 4; i++) if (S[i * 4] === KIND.eye) {
    const a = sum[P[i * 3] > 0 ? 1 : 0]; a[0] += P[i * 3]; a[1] += P[i * 3 + 1]; a[2] += P[i * 3 + 2]; a[3]++;
  }
  if (sum[0][3] || sum[1][3]) return sum.filter((a) => a[3]).map((a) => ({ x: a[0] / a[3], y: a[1] / a[3], z: a[2] / a[3] }));
  let ty = 0, tz = head.z - 0.08;
  for (const { P, S, hair } of pieces) if (!hair) for (let i = 0; i < S.length / 4; i++) {
    if (S[i * 4] === KIND.skin && P[i * 3 + 2] < tz && Math.abs(P[i * 3]) < 0.03 && Math.abs(P[i * 3 + 1] - head.y) < 0.08) { ty = P[i * 3 + 1]; tz = P[i * 3 + 2]; }
  }
  return ty ? [-1, 1].map((s) => ({ x: s * 0.03, y: ty + 0.038, z: tz + 0.038 })) : [];
}

type Lids3 = { P: Float32Array; S: Float32Array; idx: ArrayLike<number> };
function aroundEyes(pieces: Piece[]): Lids3 | null {
  let lo = 1e9, hi = -1e9, back = -1e9, meshes = 0;
  for (const { P, S, hair } of pieces) if (!hair) {
    meshes++;
    for (let i = 0; i < S.length / 4; i++) if (S[i * 4] === KIND.eye) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); back = Math.max(back, P[i * 3 + 2]); }
  }
  if (meshes < 2 || lo > hi) return null;
  const P: number[] = [], S: number[] = [], idx: number[] = [];
  for (const p of pieces) if (!p.hair) for (let t = 0; t + 2 < p.idx.length; t += 3) {
    const a = p.idx[t], y = p.P[a * 3 + 1];
    if (p.S[a * 4] === KIND.eye || y < lo - 0.05 || y > hi + 0.05 || p.P[a * 3 + 2] > back + 0.06) continue;
    for (let c = 0; c < 3; c++) { const v = p.idx[t + c]; idx.push(P.length / 3); P.push(p.P[v * 3], p.P[v * 3 + 1], p.P[v * 3 + 2]); S.push(0, 0, 0, 0); }
  }
  return { P: Float32Array.from(P), S: Float32Array.from(S), idx };
}

function dressBody({ P, N, U, S, idx, ratio, authored }: Piece, D: Float32Array, form: Float32Array, head: V3, around: Lids3 | null, sockets: V3[]): number[] {
  const n = P.length / 3, k = ratio / IRIS;
  let anyEye = false, skin = false;
  for (let i = 0; i < n && !(anyEye && skin); i++) { const q = S[i * 4]; if (q === KIND.eye) anyEye = true; else if (q === KIND.skin) skin = true; }
  const eyes = anyEye ? findEyes(P, U, S, idx, IRIS * k, around ?? { P, S, idx }) : [null, null], one = eyes[0] ?? eyes[1];

  let tx = 0, ty = head.y, tz = 1e9;
  if (skin) for (let i = 0; i < n; i++) {
    if (S[i * 4] !== KIND.skin) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (Math.abs(x) < 0.03 && y > head.y - 0.1 && y < head.y + 0.1 && z < tz && (!one || (y < one.y - 0.015 && y > one.y - 0.08))) { tx = x; ty = y; tz = z; }
  }
  if (tz === 1e9) { if (one) { ty = one.y - 0.045; tz = one.z - 0.04; } else tz = head.z - 0.12; }
  if (one) tx = eyes[0] && eyes[1] ? (eyes[0].x + eyes[1].x) / 2 : 0;

  const curve = skin ? curvature(idx, P, N, S, n) : null;
  const blob = (dx: number, dy: number, sx: number, sy: number) => Math.exp(-((dx / sx) ** 2 + (dy / sy) ** 2));
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, q = S[i * 4], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], rough = authored ? S[i * 4 + 3] : 0;
    D[o] = q; D[o + 2] = (1 - (1 - S[i * 4 + 2]) * 0.6) * form[i * 2]; D[o + 3] = form[i * 2 + 1]; D[o + 7] = rough;
    if (q === KIND.eye) {
      const e = eyes[x > 0 ? 1 : 0] ?? one;
      if (!e) {
        const tr = TRAITS[KIND.hard];
        D[o] = KIND.hard; D[o + 1] = 1 / tr[3]; D[o + 4] = tr[0]; D[o + 5] = tr[1]; D[o + 6] = tr[2];
        continue;
      }
      let ex = (x - e.x) / e.r, ey = (y - e.y) / e.r;
      D[o + 4] = (ex - e.lids.x) / e.lids.w; D[o + 5] = (ey - e.lids.y) / e.lids.h; D[o + 6] = e.round ? 1 : 0; D[o + 7] = 0;
      ex /= k; ey /= k;
      const l = Math.hypot(ex, ey);
      if (z > e.z && l < 1) { if (l < 1e-3) ex = 1; else { ex /= l; ey /= l; } }
      D[o + 1] = clamp(ex, -3, 3) + (x > 0 ? RIGHT : 0); D[o + 2] = ey; D[o + 3] = S[i * 4 + 2];
    } else if (q === KIND.skin) {
      const dx = x - tx, dy = y - ty, dz = z - tz;
      let near = 0;
      for (const e of sockets) near = Math.max(near, 1 - sm(Math.hypot(x - e.x, (y - e.y) * 1.25, (z - e.z) * 0.7), 0.016, 0.04));
      D[o + 2] = 1 - (1 - D[o + 2]) * (0.75 - 0.6 * near); D[o + 3] = 1 - (1 - D[o + 3]) * (0.85 - 0.65 * near); D[o + 6] = near;
      const face = sm(-dz, -0.09, -0.04) * sm(dy, -0.12, -0.08) * sm(-dy, -0.15, -0.11);
      D[o + 1] = S[i * 4 + 1] * Math.max(sm(y - head.y, -0.1, -0.06), sm(Math.abs(x - head.x), 0.25, 0.3)); D[o + 4] = clamp(curve![i] / 100, -1, 1);
      if (face > 0) D[o + 5] = face * (0.2 + 0.8 * Math.max(blob(dx, dy - 0.085, 0.045, 0.025), blob(dx, dy - 0.015, 0.014, 0.035), blob(Math.abs(dx) - 0.045, dy - 0.022, 0.018, 0.012) * 0.75, blob(dx, dy + 0.075, 0.02, 0.014) * 0.6));
    } else {
      const tr = TRAITS[q] ?? TRAITS[0];
      D[o + 1] = 1 / tr[3]; D[o + 4] = tr[0]; D[o + 5] = tr[1] * (1 - S[i * 4 + 1]); D[o + 6] = tr[2];
    }
  }
  const none = [0, 0, 0, 0];
  return [...((eyes[0] ?? one)?.J ?? none), ...((eyes[1] ?? one)?.J ?? none)];
}

function dressHair({ P, N, U, S, idx, codes }: Piece, D: Float32Array) {
  const n = P.length / 3;
  const code = (i: number) => (codes ? codes[i] : 255);
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t + 2 < idx.length; t += 3) { up[find(idx[t + 1])] = find(idx[t]); up[find(idx[t + 2])] = find(idx[t]); }
  const g = new Float32Array(n * 3);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2], u = code(i) === 224;
    const du1 = U[j * 2] - U[i * 2], dv1 = U[j * 2 + 1] - U[i * 2 + 1], du2 = U[k * 2] - U[i * 2], dv2 = U[k * 2 + 1] - U[i * 2 + 1], det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-12) continue;
    const s = Math.sign(det);
    for (let c = 0; c < 3; c++) {
      const e1 = P[j * 3 + c] - P[i * 3 + c], e2 = P[k * 3 + c] - P[i * 3 + c], v = (u ? e1 * dv2 - e2 * dv1 : e2 * du1 - e1 * du2) * s;
      g[i * 3 + c] += v; g[j * 3 + c] += v; g[k * 3 + c] += v;
    }
  }
  for (let i = 0; i < n; i++) {
    const o = i * 8, cd = code(i), id = find(i);
    let x = S[i * 4], y = S[i * 4 + 1], z = S[i * 4 + 2];
    if ((cd === 224) && (x || y || z)) {
      const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], d = g[i * 3] * nx + g[i * 3 + 1] * ny + g[i * 3 + 2] * nz;
      const a = g[i * 3] - nx * d, b = g[i * 3 + 1] - ny * d, c = g[i * 3 + 2] - nz * d, l = Math.hypot(a, b, c);
      if (l > 1e-12) { x = a / l; y = b / l; z = c / l; }
    }
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = S[i * 4 + 3];
    const r = Math.sin(id * 12.9898 + 4.1) * 43758.5453;
    D[o + 4] = cd === 192 ? 0 : 1; D[o + 5] = r - Math.floor(r);
    D[o + 6] = cd === 224 ? 1 : 0;
  }
}
