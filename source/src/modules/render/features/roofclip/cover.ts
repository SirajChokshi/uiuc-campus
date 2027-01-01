export interface Soup { vertices: ArrayLike<number>; stride: number; index: ArrayLike<number>; start: number; end: number }

export interface Cover {
  nx: number; nz: number;
  y: number;
  s0: number; s1: number; o1: number;
}

export const STANDOFF = 1.2;
const CELL = 0.25;
const HALF = 16, DEEP = 20, BACK = 1;
const WALL = BACK / CELL;
const LOW = -0.75, HIGH = 3;
const JOIN = 0.45;

const NS = HALF * 2, NO = DEEP;
const sAt = (i: number) => (i - HALF + 0.5) * CELL + 0.0137;
const oAt = (j: number) => -STANDOFF - BACK + (j + 0.5) * CELL + 0.0071;

export function findCover(g: Soup, x: number, y: number, z: number, hint?: [number, number] | null): Cover | null {
  const V = g.vertices, st = g.stride, I = g.index, R = 6;
  const flat: number[] = [], walls: number[] = [];
  for (let t = g.start; t + 2 < g.end; t += 3) {
    const a = I[t] * st, b = I[t + 1] * st, c = I[t + 2] * st;
    const ay = V[a + 1] - y, by = V[b + 1] - y, cy = V[c + 1] - y;
    if ((ay < -1.6 && by < -1.6 && cy < -1.6) || (ay > HIGH + 0.6 && by > HIGH + 0.6 && cy > HIGH + 0.6)) continue;
    const ax = V[a] - x, bx = V[b] - x, cx = V[c] - x;
    if ((ax < -R && bx < -R && cx < -R) || (ax > R && bx > R && cx > R)) continue;
    const az = V[a + 2] - z, bz = V[b + 2] - z, cz = V[c + 2] - z;
    if ((az < -R && bz < -R && cz < -R) || (az > R && bz > R && cz > R)) continue;
    const ny = V[a + 4];
    if (Math.abs(ny) > 0.6) { if (Math.max(ay, by, cy) >= LOW && Math.min(ay, by, cy) <= HIGH) flat.push(ax, ay, az, bx, by, bz, cx, cy, cz, ny); }
    else if (Math.abs(ny) < 0.2 && Math.abs(ax * V[a + 3] + az * V[a + 5]) < 6.3) walls.push(ax, ay, az, bx, by, bz, cx, cy, cz, V[a + 3], V[a + 5]);
  }
  if (!flat.length) return null;
  const n = wallNormal(walls, hint) ?? hint;
  if (!n) return null;
  const [nx, nz] = n, tx = -nz, tz = nx;

  const hits: number[][] = new Array(NS * NO);
  for (let k = 0; k < flat.length; k += 10) {
    const as = flat[k] * tx + flat[k + 2] * tz, ao = flat[k] * nx + flat[k + 2] * nz;
    const bs = flat[k + 3] * tx + flat[k + 5] * tz, bo = flat[k + 3] * nx + flat[k + 5] * nz;
    const cs = flat[k + 6] * tx + flat[k + 8] * tz, co = flat[k + 6] * nx + flat[k + 8] * nz;
    const det = (bs - as) * (co - ao) - (cs - as) * (bo - ao);
    if (Math.abs(det) < 1e-5) continue;
    const i0 = Math.max(0, Math.floor((Math.min(as, bs, cs)) / CELL) + HALF), i1 = Math.min(NS - 1, Math.floor(Math.max(as, bs, cs) / CELL) + HALF);
    const j0 = Math.max(0, Math.floor((Math.min(ao, bo, co) + STANDOFF + BACK) / CELL)), j1 = Math.min(NO - 1, Math.floor((Math.max(ao, bo, co) + STANDOFF + BACK) / CELL));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const ps = sAt(i) - as, po = oAt(j) - ao;
      const u = (ps * (co - ao) - (cs - as) * po) / det, v = ((bs - as) * po - ps * (bo - ao)) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const h = flat[k + 1] + u * (flat[k + 4] - flat[k + 1]) + v * (flat[k + 7] - flat[k + 1]);
      if (h < LOW || h > HIGH) continue;
      (hits[i * NO + j] ??= []).push(h);
    }
  }
  for (const l of hits) if (l && l.length > 1) l.sort((p, q) => p - q);

  const seeds: number[] = [];
  for (const i of [HALF - 1, HALF]) for (let j = WALL + 1; j <= WALL + 5; j++) for (const h of hits[i * NO + j] ?? []) seeds.push(h);
  seeds.sort((p, q) => p - q);
  let tried = -Infinity;
  for (const seed of seeds) {
    if (seed < tried + 0.1) continue;
    tried = seed;
    const c = layer(hits, seed);
    if (c) return { nx, nz, ...c };
  }
  const c = balcony(hits, (s, h) => clearTo(walls, nx, nz, s, h));
  return c && { nx, nz, ...c };
}

function wallNormal(w: number[], hint?: [number, number] | null): [number, number] | null {
  const bins = new Map<number, { x: number; z: number; wt: number }>();
  for (let k = 0; k < w.length; k += 11) {
    const len = Math.hypot(w[k + 9], w[k + 10]);
    if (len < 0.5) continue;
    const nx = w[k + 9] / len, nz = w[k + 10] / len;
    const d = -(w[k] * nx + w[k + 2] * nz);
    if (d < 0.6 || d > 2.2) continue;
    const tx = -nz, tz = nx;
    const as = w[k] * tx + w[k + 2] * tz, bs = w[k + 3] * tx + w[k + 5] * tz, cs = w[k + 6] * tx + w[k + 8] * tz;
    const ay = w[k + 1], by = w[k + 4], cy = w[k + 7];
    if (Math.max(as, bs, cs) < -1 || Math.min(as, bs, cs) > 1) continue;
    const det = (bs - as) * (cy - ay) - (cs - as) * (by - ay);
    if (Math.abs(det) < 1e-6) continue;
    let cover = 0;
    for (const ps of PROBE_S) for (const py of PROBE_Y) {
      const u = ((ps - as) * (cy - ay) - (cs - as) * (py - ay)) / det, v = ((bs - as) * (py - ay) - (ps - as) * (by - ay)) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) cover += Math.abs(ps) < 0.5 ? 2 : 1;
    }
    if (!cover) continue;
    const agree = hint && nx * hint[0] + nz * hint[1] > 0.9 ? 1.5 : 1;
    const wt = (agree * cover) / (1 + 3 * Math.abs(d - STANDOFF));
    const key = Math.round(Math.atan2(nz, nx) * 8);
    const b = bins.get(key);
    if (b) { b.x += nx * wt; b.z += nz * wt; b.wt += wt; } else bins.set(key, { x: nx * wt, z: nz * wt, wt });
  }
  let best: { x: number; z: number; wt: number } | undefined;
  for (const b of bins.values()) if (!best || b.wt > best.wt) best = b;
  if (!best) return null;
  const l = Math.hypot(best.x, best.z);
  return [best.x / l, best.z / l];
}
const PROBE_S = [-0.83, -0.31, 0.07, 0.37, 0.89], PROBE_Y = [-1.43, -0.97, -0.52, 0.61, 1.27];

function near(l: number[] | undefined, h: number, tol = JOIN) {
  if (l) for (const q of l) if (q >= h - tol && q <= h + tol) return q;
  return NaN;
}

const SEEDS = [1, 2, 3, 4, 5].map((k) => WALL + k);

function clearTo(w: number[], nx: number, nz: number, s: number, h: number) {
  const tx = -nz, tz = nx;
  let best = -Infinity;
  for (let k = 0; k < w.length; k += 11) {
    const o = w[k] * nx + w[k + 2] * nz;
    if (o > 0 || o <= best || Math.abs(w[k + 9] * nx + w[k + 10] * nz) < 0.7) continue;
    const as = w[k] * tx + w[k + 2] * tz, bs = w[k + 3] * tx + w[k + 5] * tz, cs = w[k + 6] * tx + w[k + 8] * tz;
    const ay = w[k + 1], by = w[k + 4], cy = w[k + 7];
    const det = (bs - as) * (cy - ay) - (cs - as) * (by - ay);
    if (Math.abs(det) < 1e-6) continue;
    const u = ((s - as) * (cy - ay) - (cs - as) * (h - ay)) / det, v = ((bs - as) * (h - ay) - (s - as) * (by - ay)) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) best = o;
  }
  return best;
}

function layer(hits: number[][], seed: number): Omit<Cover, 'nx' | 'nz'> | null {
  const mid = HALF;
  const col = (j: number, h: number, tol = JOIN) => { const a = near(hits[mid * NO + j], h, tol); return Number.isNaN(a) ? near(hits[(mid - 1) * NO + j], h, tol) : a; };
  const j = SEEDS.find((k) => !Number.isNaN(col(k, seed, 0.1)));
  if (j === undefined) return null;
  const h = col(j, seed, 0.1);
  let first = j, inner = h, last = j, outer = h, gap = 0;
  const along = [h];
  for (let k = j - 1; k >= WALL; k--) { const q = col(k, inner); if (!Number.isNaN(q)) { first = k; inner = q; gap = 0; along.unshift(q); } else if (++gap > 1) break; }
  if (first > WALL + 2) return null;
  gap = 0;
  for (let k = j + 1; k < NO; k++) { const q = col(k, outer); if (!Number.isNaN(q)) { last = k; outer = q; gap = 0; along.push(q); } else if (++gap > 1) break; }
  const o1 = -STANDOFF - BACK + (last + 1) * CELL, depth = o1 + STANDOFF;
  if (depth < 0.8) return null;

  const at = (i: number, hh: number) => { for (const jj of [j, j + 1, j - 1]) { if (jj < 0 || jj > last) continue; const q = near(hits[i * NO + jj], hh); if (!Number.isNaN(q)) return q; } return NaN; };
  const walk = (dir: number) => {
    let end = mid, hh = h, miss = 0;
    for (let i = mid + dir; i >= 0 && i < NS; i += dir) { const q = at(i, hh); if (!Number.isNaN(q)) { end = i; hh = q; miss = 0; } else if (++miss > 1) break; }
    return end;
  };
  const a = walk(-1), b = walk(1);
  if ((b - a + 1) * CELL < 1.25) return null;
  if (a > HALF - 2 || b < HALF + 1) return null;
  const s0 = (a - HALF) * CELL, s1 = (b - HALF + 1) * CELL;
  const sorted = [...along].sort((p, q) => p - q), level = sorted[sorted.length >> 1];
  const steps = along.slice(1).map((q, i) => along[i] - q), sloped = steps.length >= 3 && steps.filter((d) => d > 0.03 && d < 0.25).length >= steps.length - 1;
  const top = sloped ? along[0] + 0.05 : level;
  const y = top + 0.06;
  return { y, s0, s1, o1 };
}

export function footprintEdge(poly: [number, number][][], x: number, z: number): { d: number; n: [number, number] } | null {
  let best: { d: number; n: [number, number] } | null = null, score = Infinity;
  poly.forEach((ring, ri) => {
    let area = 0;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const sign = (area > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
      if (len < 0.3) continue;
      const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (len * len)));
      const d = Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z);
      const nx = (sign * ez) / len, nz = (-sign * ex) / len, out = (x - a[0]) * nx + (z - a[1]) * nz;
      const sc = d + Math.abs(out - STANDOFF);
      if (sc < score) { score = sc; best = { d, n: [nx, nz] }; }
    }
  });
  return best;
}

function balcony(hits: number[][], clear: (s: number, h: number) => number): Omit<Cover, 'nx' | 'nz'> | null {
  const mid = HALF, row = WALL - 2;
  const floor = (hits[mid * NO + row] ?? []).find((h) => h > -0.5 && h < 2);
  if (floor === undefined) return null;
  const above = Math.max(clear(0.21, floor + 1.3), clear(-0.23, floor + 1.5));
  if (above > -STANDOFF - 0.9 || above < -STANDOFF - 5 || clear(0.21, floor - 0.9) < -STANDOFF - 0.4) return null;
  const walk = (dir: number) => { let i = mid; while (i + dir >= 0 && i + dir < NS && !Number.isNaN(near(hits[(i + dir) * NO + row], floor, 0.15))) i += dir; return i; };
  const a = walk(-1), b = walk(1);
  if ((b - a + 1) * CELL < 1.25 || a > HALF - 2 || b < HALF + 1 || a === 0 || b === NS - 1) return null;
  const y = floor - 0.05;
  return { y, s0: (a - HALF) * CELL, s1: (b - HALF + 1) * CELL, o1: -STANDOFF };
}

export const FADE = [0.25, 0.9];

export type Row = [number, number];
export const OPEN: Row = [1, 0];

export function encodeCover(c: Cover): Row {
  const t = Math.min(1, Math.max(0, (c.s1 - c.s0 - 2) / 4)), k = 1 / (FADE[1] + (FADE[0] - FADE[1]) * t);
  return [1 + c.y * k, k];
}

export const through = (e: Row, dy: number) => Math.min(1, Math.max(0, e[0] - e[1] * dy)) ** 2;
