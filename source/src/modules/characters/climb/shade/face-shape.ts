
type V = { x: number; y: number; z: number };
export interface Ball { c: V; r: number }
export interface Lids { x: number; y: number; w: number; h: number }
export interface Shape { P: Float32Array; N: Float32Array; S: Float32Array; idx: ArrayLike<number> }
export interface ShapeJob { parts: Shape[]; eyes: (Ball | null)[]; nose: V; mid: number; eyeY: number;
  layers?: { idx: ArrayLike<number>; own: [number, number][] }[][] }
export interface ShapeOut { lids: [Lids, Lids]; occ: Float32Array[] }

const SKIN = 7, EYE = 8;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function shapeFace(job: ShapeJob): ShapeOut {
  const { parts, eyes, nose, mid, eyeY, layers } = job;
  if (layers?.length) {
    const of = (k: number) => parts.map((p, i) => ({ ...p, idx: layers[k][i].idx }));
    const first = shapeFace({ parts: of(0), eyes, nose, mid, eyeY });
    for (let k = 1; k < layers.length; k++) {
      const one = eyes[0] ?? eyes[1], occ = crease(of(k), nose, one ? eyes : []);
      layers[k].forEach(({ own }, i) => { for (const [v, n] of own) first.occ[i].set(occ[i].subarray(v, v + n), v); });
    }
    return first;
  }
  const one = eyes[0] ?? eyes[1], r = one?.r ?? 0.012;
  const lids = [0, 1].map((s) => {
    const e = eyes[s];
    if (!e) return { x: mid + (s ? 0.032 : -0.032), y: eyeY, w: r * 0.95, h: r * 0.42 };
    return opening(e, parts);
  }) as [Lids, Lids];
  return { lids, occ: crease(parts, nose, one ? eyes : []) };
}

function opening(e: Ball, reads: Shape[]): Lids {
  const G = 40, R = e.r * 1.3, cell = (2 * R) / G, x0 = e.c.x - R, y0 = e.c.y - R, front = new Float32Array(G * G).fill(1e9);
  for (const { P, S, idx } of reads) for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (S[a * 4] === EYE) continue;
    const az = P[a * 3 + 2];
    if (az > e.c.z + e.r || az < e.c.z - 0.08) continue;
    const ax = (P[a * 3] - x0) / cell, ay = (P[a * 3 + 1] - y0) / cell, bx = (P[b * 3] - x0) / cell, by = (P[b * 3 + 1] - y0) / cell, cx = (P[c * 3] - x0) / cell, cy = (P[c * 3 + 1] - y0) / cell;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G - 1, Math.ceil(Math.max(ax, bx, cx)));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(G - 1, Math.ceil(Math.max(ay, by, cy)));
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (j0 > j1 || Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5 - ax, py = j + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = az * (1 - u - v) + P[b * 3 + 2] * u + P[c * 3 + 2] * v, o = j * G + i;
      if (z < front[o]) front[o] = z;
    }
  }
  const seen = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= G || j >= G) return false;
    const dx = x0 + (i + 0.5) * cell - e.c.x, dy = y0 + (j + 0.5) * cell - e.c.y, q = e.r * e.r - dx * dx - dy * dy;
    return q > 0 && front[j * G + i] > e.c.z - Math.sqrt(q) + 0.0005;
  };
  const guess = { x: e.c.x, y: e.c.y, w: e.r * 0.95, h: e.r * 0.42 };
  let start = -1, best = 1e9;
  for (let j = 12; j < 28; j++) for (let i = 12; i < 28; i++) { const d = Math.hypot(i - 19.5, j - 19.5); if (d < best && seen(i, j)) { best = d; start = j * G + i; } }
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
  const m = ((l + r) / 2) | 0;
  let up = -1, dn = G;
  for (let i = Math.max(l, m - 2); i <= Math.min(r, m + 2); i++) { up = Math.max(up, top[i]); dn = Math.min(dn, low[i]); }
  const w = ((r - l + 1) * cell) / 2, h = ((up - dn + 1) * cell) / 2;
  if (w / e.r > 0.98 && h / e.r > 0.8) return guess;
  if (w / e.r < 0.4 || h / e.r > 0.8 || h / e.r < 0.12) return guess;
  return { x: x0 + ((l + r + 1) / 2) * cell, y: y0 + ((up + dn + 1) / 2) * cell, w, h };
}

function crease(reads: Shape[], nose: V, eyes: (Ball | null)[]): Float32Array[] {
  const out: Float32Array[] = [];
  const cell = 0.006, half = 0.15, G = Math.ceil((2 * half) / cell), x0 = nose.x - half, y0 = nose.y - half + 0.02, z0 = nose.z - 0.04;
  const D = new Float32Array(G * G * G);
  const cellOf = (x: number, y: number, z: number) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell), k = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || k < 0 || i >= G || j >= G || k >= G ? -1 : (k * G + j) * G + i;
  };
  let filled = false;
  for (const { P, idx } of reads) for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    if (cellOf(P[a], P[a + 1], P[a + 2]) < 0) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const k = clamp(Math.ceil(Math.sqrt(area * 2) / cell), 1, 5), share = area / ((k * (k + 1)) / 2) / (cell * cell);
    for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) {
      const s = (i + 0.33) / k, q = (j + 0.33) / k, o = cellOf(P[a] + ux * s + vx * q, P[a + 1] + uy * s + vy * q, P[a + 2] + uz * s + vz * q);
      if (o >= 0) D[o] += share;
    }
    filled = true;
  }
  if (!filled) return reads.map((r) => new Float32Array(r.S.length / 4).fill(1));
  const M = 12, dirs: number[][] = [], steps: number[][] = [];
  for (let m = 0; m < M; m++) {
    const y = 1 - (2 * (m + 0.5)) / M, r = Math.sqrt(1 - y * y), a = m * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r];
    dirs.push(d);
    steps.push([1.5, 2.5, 3.5, 5].map((s) => (Math.round(d[2] * s) * G + Math.round(d[1] * s)) * G + Math.round(d[0] * s)));
  }
  const fall = [1.03, 0.95, 0.87, 0.75], memo = new Map<number, number>();
  for (const { P, N, S, idx } of reads) {
    const n = S.length / 4, occ = new Float32Array(n).fill(1);
    let any = false;
    for (let i = 0; i < n; i++) {
      if (S[i * 4] !== SKIN) continue;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const o = cellOf(x + nx * cell, y + ny * cell, z + nz * cell);
      if (o < 0) continue;
      const ci = o % G, cj = ((o / G) | 0) % G, ck = (o / (G * G)) | 0;
      if (ci < 5 || cj < 5 || ck < 5 || ci >= G - 5 || cj >= G - 5 || ck >= G - 5) continue;
      const f = (nx > 0.4 ? 2 : nx < -0.4 ? 0 : 1) + 3 * (ny > 0.4 ? 2 : ny < -0.4 ? 0 : 1) + 9 * (nz > 0.4 ? 2 : nz < -0.4 ? 0 : 1), key = o * 27 + f;
      let v = memo.get(key);
      if (v === undefined) {
        let sum = 0, tot = 0;
        for (let m = 0; m < M; m++) {
          const d = dirs[m], w = d[0] * nx + d[1] * ny + d[2] * nz;
          if (w < 0.15) continue;
          let hit = 0;
          const st = steps[m];
          for (let k = 0; k < 4; k++) { const h = Math.min(1, D[o + st[k]] * 1.2) * fall[k]; if (h > hit) hit = h; }
          sum += hit * w; tot += w;
        }
        memo.set(key, (v = tot ? 1 - sum / tot : 1));
      }
      let near = 1;
      for (const e of eyes) if (e) {
        const d = Math.hypot(x - e.c.x, (y - e.c.y) * 1.3, z - e.c.z) / e.r;
        near = Math.min(near, 0.75 + 0.25 * sm(d, 1.0, 2.1));
      }
      const dx = Math.abs(x - nose.x), dy = y - nose.y, dz = z - nose.z;
      const wing = Math.exp(-(((dx - 0.017) / 0.008) ** 2 + ((dy + 0.004) / 0.01) ** 2 + ((dz - 0.018) / 0.012) ** 2));
      const under = Math.exp(-((dx / 0.014) ** 2 + ((dy + 0.012) / 0.006) ** 2 + ((dz - 0.01) / 0.012) ** 2));
      occ[i] = clamp(0.55 + 0.45 * sm(v, 0.35, 0.9), 0.55, 1) * near * (1 - 0.2 * Math.max(wing, under));
      any = true;
    }
    out.push(occ);
    if (!any) continue;
    const sum = new Float32Array(n), wt = new Float32Array(n);
    for (let pass = 0; pass < 2; pass++) {
      sum.fill(0); wt.fill(0);
      for (let t = 0; t + 2 < idx.length; t += 3) {
        const i = idx[t], j = idx[t + 1], k = idx[t + 2];
        if (S[i * 4] !== SKIN) continue;
        const all = occ[i] + occ[j] + occ[k];
        sum[i] += all; sum[j] += all; sum[k] += all; wt[i] += 3; wt[j] += 3; wt[k] += 3;
      }
      for (let i = 0; i < n; i++) if (wt[i]) occ[i] = sum[i] / wt[i];
    }
  }
  return out;
}
