import type { Bounds, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import { clamp } from '../util.ts';
import { FLOOR, FURNITURE, gridOver, squareYaw, WALL, type Grid, type Trace } from './plan.ts';

export interface Solid { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; role?: 'wall' | 'furniture' | 'floor' | 'none' }
export interface Geometry { v: ArrayLike<number>; i: ArrayLike<number>; boxes: Solid[] }
export interface Zone { poly: Polygon; y: number; lo: number; hi: number }
export interface Seed { at: XZ; y: number }
export interface TraceOpts {
  y: number;
  lo: number; hi: number;
  zones: Zone[];
  seeds: Seed[];
  extra?: Polygon[];
  spill?: number;
  yaw?: number;
  maxCells?: number;
}

const K = 4, STEP = 0.46;

export function trace(G: Geometry, o: TraceOpts): { trace: Trace; bounds: Bounds; walls: number[] } | null {
  const shapes = [...o.zones.map((z) => z.poly), ...(o.extra ?? [])];
  const pts = shapes.flatMap((p) => p[0]);
  if (!pts.length) return null;
  for (const s of o.seeds) if (Math.abs(s.at[0] - pts[0][0]) < 400 && Math.abs(s.at[1] - pts[0][1]) < 400) pts.push(s.at);
  const spill = o.spill ?? 1.5, g = gridOver(pts, o.yaw ?? squareYaw(shapes), Math.max(2, spill + 1), 0.12, o.maxCells ?? 260000);
  const { w, h, cell } = g, N = w * h, inv = 1 / cell;
  const room = new Int16Array(N).fill(-1), allow = new Uint8Array(N);
  const order = o.zones.map((z, i) => ({ i, b: boundsOf(z.poly[0]) })).sort((a, b) => (b.b.maxX - b.b.minX) * (b.b.maxZ - b.b.minZ) - (a.b.maxX - a.b.minX) * (a.b.maxZ - a.b.minZ));
  for (const e of o.extra ?? []) g.fill(e, (k) => { allow[k] = 1; });
  for (const { i } of order) g.fill(o.zones[i].poly, (k) => { room[k] = i; allow[k] = 1; });

  const y0 = o.y, bandLo = o.lo - y0 - 0.3, bandHi = o.hi - y0 + 2.3;
  const T: number[] = [], tag: number[] = [];
  const put = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, role: number) => {
    const top = Math.max(ay, by, cy) - y0, bot = Math.min(ay, by, cy) - y0;
    if (top < bandLo || bot > bandHi) return;
    const au = g.u(ax, az) * inv, av = g.v(ax, az) * inv, bu = g.u(bx, bz) * inv, bv = g.v(bx, bz) * inv, cu = g.u(cx, cz) * inv, cv = g.v(cx, cz) * inv;
    if ((au < 0 && bu < 0 && cu < 0) || (av < 0 && bv < 0 && cv < 0) || (au > w && bu > w && cu > w) || (av > h && bv > h && cv > h)) return;
    T.push(au, ay - y0, av, bu, by - y0, bv, cu, cy - y0, cv); tag.push(role);
  };
  const { v: V, i: I } = G;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    put(V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2], 0);
  }
  for (const s of G.boxes) {
    if (s.role === 'none') continue;
    const top = s.y + s.h / 2, bot = s.y - s.h / 2;
    if (top - y0 < bandLo || bot - y0 > bandHi) continue;
    const role = s.role === 'wall' ? 1 : s.role === 'furniture' ? 2 : s.role === 'floor' ? 3 : 0;
    const cs = (Math.cos(s.yaw) * s.w) / 2, sn = (-Math.sin(s.yaw) * s.w) / 2, ds = (Math.sin(s.yaw) * s.d) / 2, dc = (Math.cos(s.yaw) * s.d) / 2;
    const c = [[s.x - cs - ds, s.z - sn - dc], [s.x + cs - ds, s.z + sn - dc], [s.x + cs + ds, s.z + sn + dc], [s.x - cs + ds, s.z - sn + dc]];
    const tri = (p: number[], q: number[], r: number[]) => put(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2], role);
    tri([c[0][0], top, c[0][1]], [c[1][0], top, c[1][1]], [c[2][0], top, c[2][1]]);
    tri([c[0][0], top, c[0][1]], [c[2][0], top, c[2][1]], [c[3][0], top, c[3][1]]);
    for (let e = 0; e < 4; e++) {
      const p = c[e], q = c[(e + 1) % 4];
      tri([p[0], bot, p[1]], [q[0], bot, q[1]], [q[0], top, q[1]]);
      tri([p[0], bot, p[1]], [q[0], top, q[1]], [p[0], top, p[1]]);
    }
  }
  const n = tag.length;
  if (!n) return null;
  const A = Float32Array.from(T), flat = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const k = t * 9, ux = (A[k + 3] - A[k]) * cell, uy = A[k + 4] - A[k + 1], uz = (A[k + 5] - A[k + 2]) * cell, vx = (A[k + 6] - A[k]) * cell, vy = A[k + 7] - A[k + 1], vz = (A[k + 8] - A[k + 2]) * cell;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    flat[t] = len > 1e-9 && Math.abs(ny) / len > 0.7 ? 1 : 0;
  }

  const heights = new Float32Array(N * K), count = new Uint8Array(N);
  const raster = (t: number, fn: (k: number, y: number) => void) => eachFlat(A, t * 9, w, h, fn);
  for (let t = 0; t < n; t++) {
    if (!flat[t] || tag[t] === 1 || tag[t] === 2) continue;
    const k = t * 9;
    if (Math.min(A[k + 1], A[k + 4], A[k + 7]) + y0 > o.hi + 0.2) continue;
    raster(t, (c, y) => {
      const m = count[c], b = c * K;
      for (let q = 0; q < m; q++) if (Math.abs(heights[b + q] - y) < 0.2) { if (y > heights[b + q]) heights[b + q] = y; return; }
      if (m < K) { heights[b + m] = y; count[c] = m + 1; }
    });
  }

  const H = new Float32Array(N).fill(NaN), queue = new Int32Array(N);
  let head = 0, tail = 0;
  const pick = (c: number, y: number, tol: number) => {
    let best = NaN, bd = tol;
    for (let q = 0, b = c * K; q < count[c]; q++) { const d = Math.abs(heights[b + q] - y); if (d <= bd) { bd = d; best = heights[b + q]; } }
    return best;
  };
  const lo = o.lo - y0 - 0.05, hi = o.hi - y0 + 0.05;
  const inRange = (c: number, y: number) => {
    if (y < lo || y > hi) { const z = o.zones[room[c]]; return !!z && y + y0 >= z.lo - 0.4 && y + y0 <= z.hi + 0.4; }
    return true;
  };
  const seed = (c: number, y: number) => { if (H[c] === H[c]) return; H[c] = y; queue[tail++] = c; };
  const run = () => {
    while (head < tail) {
      const c = queue[head++], y = H[c], i = c % w;
      for (let d = 0; d < 4; d++) {
        const m = d === 0 ? (i > 0 ? c - 1 : -1) : d === 1 ? (i < w - 1 ? c + 1 : -1) : d === 2 ? c - w : c + w;
        if (m < 0 || m >= N || H[m] === H[m]) continue;
        const q = pick(m, y, STEP);
        if (q === q && inRange(m, q)) { H[m] = q; queue[tail++] = m; }
        else if (m >= w * 2 && m < N - w * 2 && i > 1 && i < w - 2) {
          const f = m + (m - c), r = H[f] === H[f] ? NaN : pick(f, y, STEP);
          if (r === r && inRange(f, r)) { H[m] = y; H[f] = r; queue[tail++] = f; }
        }
      }
    }
  };
  for (const s of o.seeds) {
    const c = g.index(s.at[0], s.at[1]);
    if (c < 0) continue;
    const ci = c % w, cj = (c - ci) / w, R = Math.ceil(1.2 / cell);
    let best = -1, bd = Infinity, by = 0;
    for (let j = Math.max(0, cj - R); j <= Math.min(h - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(w - 1, ci + R); i++) {
      const m = j * w + i, q = pick(m, s.y - y0, 0.8);
      if (q !== q) continue;
      const d = Math.hypot(i - ci, j - cj) * cell + Math.abs(q - (s.y - y0)) * 2;
      if (d < bd) { bd = d; best = m; by = q; }
    }
    if (best >= 0) seed(best, by);
  }
  run();
  for (let c = 0; c < N; c++) {
    if (H[c] === H[c] || room[c] < 0 || !count[c]) continue;
    const z = o.zones[room[c]], tol = Math.max(0.5, z.y - z.lo + 0.3, z.hi - z.y + 0.3), q = pick(c, z.y - y0, tol);
    if (q === q) { seed(c, q); run(); }
  }
  const has = new Uint8Array(N);
  let covered = 0, inside = 0;
  for (let c = 0; c < N; c++) { if (H[c] === H[c]) has[c] = 1; if (room[c] >= 0) { inside++; covered += has[c]; } }
  if (!covered && !tail) return null;
  if (covered < inside * 0.35) for (let c = 0; c < N; c++) if (!has[c] && room[c] >= 0) { H[c] = o.zones[room[c]].y - y0; has[c] = 1; }

  head = tail = 0;
  for (let c = 0; c < N; c++) if (has[c]) queue[tail++] = c;
  spread(g, queue, tail, H);
  const far = distance(g, allow);

  const ob = new Uint8Array(N);
  const mark = (c: number, role: number, bot: number, top: number) => {
    const F = H[c];
    if (F !== F) return;
    const b = bot - F, t = top - F;
    if (t < 0.42 || b > 1.5) return;
    if (role === 2) { if (!ob[c]) ob[c] = FURNITURE; return; }
    if (t > 1.75 || (role === 1 && t > 1)) ob[c] = WALL;
    else if (!ob[c] && t - b > 0.01) ob[c] = FURNITURE;
  };
  for (let t = 0; t < n; t++) {
    const k = t * 9, role = tag[t];
    if (role === 3) continue;
    if (flat[t]) {
      raster(t, (c, y) => {
        const d = y - H[c];
        if (d > 0.42 && d < 1.7 && !ob[c]) ob[c] = role === 1 ? WALL : FURNITURE;
      });
      continue;
    }
    eachSteep(A, k, w, h, (c, b, top) => mark(c, role, b, top));
  }
  for (const s of G.boxes) {
    if (s.role === 'floor' || s.role === 'none') continue;
    const bot = s.y - s.h / 2 - y0, top = s.y + s.h / 2 - y0;
    if (top < bandLo || bot > bandHi) continue;
    const ci = g.u(s.x, s.z) * inv, cj = g.v(s.x, s.z) * inv, R = Math.hypot(s.w, s.d) / 2 * inv, a = s.yaw - g.yaw, cs = Math.cos(a), sn = Math.sin(a);
    for (let j = Math.max(0, Math.floor(cj - R)); j <= Math.min(h - 1, cj + R); j++) for (let i = Math.max(0, Math.floor(ci - R)); i <= Math.min(w - 1, ci + R); i++) {
      const du = (i + 0.5 - ci) * cell, dv = (j + 0.5 - cj) * cell;
      if (Math.abs(du * cs - dv * sn) > s.w / 2 || Math.abs(du * sn + dv * cs) > s.d / 2) continue;
      mark(j * w + i, s.role === 'wall' ? 1 : s.role === 'furniture' ? 2 : 0, bot, top);
    }
  }

  const cells = new Uint8Array(N), lim = spill * inv, reach = new Uint8Array(N);
  head = tail = 0;
  const start = (c: number) => { if (c >= 0 && has[c] && !ob[c] && !reach[c]) { reach[c] = 1; queue[tail++] = c; } };
  for (const s of o.seeds) {
    const c = g.index(s.at[0], s.at[1]);
    if (c < 0) continue;
    start(c);
    const ci = c % w, cj = (c - ci) / w, R = Math.ceil(1 / cell);
    if (!reach[c]) for (let j = -R; j <= R; j += 1) for (let i = -R; i <= R; i += 1) { const m = (cj + j) * w + ci + i; if (m >= 0 && m < N && allow[m]) start(m); }
  }
  while (head < tail) {
    const c = queue[head++], i = c % w;
    for (let d = 0; d < 4; d++) {
      const m = d === 0 ? (i > 0 ? c - 1 : -1) : d === 1 ? (i < w - 1 ? c + 1 : -1) : d === 2 ? c - w : c + w;
      if (m >= 0 && m < N && far[m] <= lim && Math.abs(H[m] - H[c]) < STEP + 0.1) start(m);
    }
  }
  for (let c = 0; c < N; c++) {
    if (reach[c]) cells[c] = FLOOR;
    else if (allow[c] && has[c]) cells[c] = ob[c] || FLOOR;
    else if (allow[c] && ob[c]) cells[c] = ob[c];
  }
  const rim = Math.max(2, Math.round(0.35 * inv)), shown = new Uint8Array(N);
  for (let c = 0; c < N; c++) if (cells[c] === FLOOR) shown[c] = 1;
  const off = distance(g, shown, rim + 1);
  for (let c = 0; c < N; c++) {
    if (!cells[c] && ob[c] === WALL && off[c] <= rim) cells[c] = WALL;
  }
  fillHoles(g, cells, Math.round(14 * inv * inv));
  for (let c = 0; c < N; c++) if (cells[c] === FLOOR) g.free[c] = 1;

  const lines: number[] = [];
  for (let t = 0; t < n; t++) {
    if (flat[t] || tag[t] === 2 || tag[t] === 3) continue;
    slice(A, t * 9, g, H, cells, lines);
  }
  let i0 = w, j0 = h, i1 = -1, j1 = -1;
  for (let c = 0; c < N; c++) if (cells[c]) { const i = c % w, j = (c - i) / w; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  if (i1 < 0) return null;
  for (let c = 0; c < N; c++) if (H[c] !== H[c]) H[c] = 0;
  const bounds = boundsOf([g.world(i0 * cell, j0 * cell), g.world((i1 + 1) * cell, j0 * cell), g.world((i1 + 1) * cell, (j1 + 1) * cell), g.world(i0 * cell, (j1 + 1) * cell)]);
  return { trace: { grid: g, cells, room, rise: H }, bounds, walls: lines };
}

function eachFlat(A: Float32Array, k: number, w: number, h: number, fn: (c: number, y: number) => void) {
  const ax = A[k], ay = A[k + 1], az = A[k + 2], bx = A[k + 3], by = A[k + 4], bz = A[k + 5], cx = A[k + 6], cy = A[k + 7], cz = A[k + 8];
  const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(det) < 1e-6) return;
  const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
  const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(h - 1, Math.ceil(Math.max(az, bz, cz)));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i + 0.5, z = j + 0.5, p = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, q = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, r = 1 - p - q;
    if (p >= -1e-4 && q >= -1e-4 && r >= -1e-4) fn(j * w + i, p * ay + q * by + r * cy);
  }
}

function eachSteep(A: Float32Array, k: number, w: number, h: number, fn: (c: number, bot: number, top: number) => void) {
  let best = -1, ux = 1, uz = 0;
  for (let e = 0; e < 3; e++) {
    const a = k + e * 3, b = k + ((e + 1) % 3) * 3, dx = A[b] - A[a], dz = A[b + 2] - A[a + 2], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / (l || 1); uz = dz / (l || 1); }
  }
  if (best < 1e-3) return;
  const ox = A[k], oz = A[k + 2], s: number[] = [], ys = [A[k + 1], A[k + 4], A[k + 7]];
  let w0 = Infinity, w1 = -Infinity;
  for (let e = 0; e < 3; e++) {
    const dx = A[k + e * 3] - ox, dz = A[k + e * 3 + 2] - oz, q = -dx * uz + dz * ux;
    s.push(dx * ux + dz * uz); w0 = Math.min(w0, q); w1 = Math.max(w1, q);
  }
  const s0 = Math.min(s[0], s[1], s[2]), s1 = Math.max(s[0], s[1], s[2]), steps = Math.max(1, Math.ceil((s1 - s0) * 2));
  const bot = Math.min(ys[0], ys[1], ys[2]), top = Math.max(ys[0], ys[1], ys[2]), mid = (w0 + w1) / 2;
  const square = [0, 1, 2].some((e) => [1, 2].every((f) => { const o = (e + f) % 3; return Math.abs(s[e] - s[o]) < 0.05 || Math.abs(ys[e] - ys[o]) < 0.02; }));
  for (let t = 0; t <= steps; t++) {
    const at = clamp(s0 + ((s1 - s0) * t) / steps, s0 + 1e-3, s1 - 1e-3);
    const i = Math.floor(ox + ux * at - uz * mid), j = Math.floor(oz + uz * at + ux * mid);
    if (i < 0 || j < 0 || i >= w || j >= h) continue;
    if (square) { fn(j * w + i, bot, top); continue; }
    let b = Infinity, u = -Infinity;
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3, d = s[f] - s[e];
      if (Math.abs(d) < 1e-6 || (s[e] - at) * (s[f] - at) > 0) continue;
      const y = ys[e] + ((ys[f] - ys[e]) * (at - s[e])) / d;
      if (y < b) b = y; if (y > u) u = y;
    }
    if (u >= b) fn(j * w + i, b, u);
  }
}

function slice(A: Float32Array, k: number, g: Grid, H: Float32Array, cells: Uint8Array, out: number[]) {
  const { w, h, cell } = g;
  const cellAt = (x: number, z: number) => clamp(Math.floor(z), 0, h - 1) * w + clamp(Math.floor(x), 0, w - 1);
  const F = H[cellAt((A[k] + A[k + 3] + A[k + 6]) / 3, (A[k + 2] + A[k + 5] + A[k + 8]) / 3)];
  if (F !== F) return;
  for (const up of [1.45, 0.9]) {
    const y = F + up, p: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = k + e * 3, b = k + ((e + 1) % 3) * 3, ya = A[a + 1] - y, yb = A[b + 1] - y;
      if (ya > 0 === yb > 0) continue;
      const t = ya / (ya - yb);
      p.push(A[a] + (A[b] - A[a]) * t, A[a + 2] + (A[b + 2] - A[a + 2]) * t);
    }
    if (p.length < 4) continue;
    const len = Math.hypot(p[2] - p[0], p[3] - p[1]);
    if (len < 0.3) return;
    const n = Math.max(1, Math.ceil(len));
    let from = -1;
    const emit = (a: number, b: number) => {
      const P = g.world((p[0] + ((p[2] - p[0]) * a) / n) * cell, (p[1] + ((p[3] - p[1]) * a) / n) * cell), Q = g.world((p[0] + ((p[2] - p[0]) * b) / n) * cell, (p[1] + ((p[3] - p[1]) * b) / n) * cell);
      out.push(P[0], P[1], Q[0], Q[1]);
    };
    for (let t = 0; t < n; t++) {
      const f = (t + 0.5) / n, on = cells[cellAt(p[0] + (p[2] - p[0]) * f, p[1] + (p[3] - p[1]) * f)] === WALL;
      if (on && from < 0) from = t;
      if (!on && from >= 0) { emit(from, t); from = -1; }
    }
    if (from >= 0) emit(from, n);
    return;
  }
}

function spread(g: Grid, q: Int32Array, tail: number, H: Float32Array) {
  const { w } = g, N = H.length;
  for (let head = 0; head < tail; head++) {
    const c = q[head], i = c % w, y = H[c];
    if (i > 0 && H[c - 1] !== H[c - 1]) { H[c - 1] = y; q[tail++] = c - 1; }
    if (i < w - 1 && H[c + 1] !== H[c + 1]) { H[c + 1] = y; q[tail++] = c + 1; }
    if (c >= w && H[c - w] !== H[c - w]) { H[c - w] = y; q[tail++] = c - w; }
    if (c + w < N && H[c + w] !== H[c + w]) { H[c + w] = y; q[tail++] = c + w; }
  }
}

function distance(g: Grid, on: Uint8Array, cap = 60000) {
  const { w, h } = g, d = new Uint16Array(w * h);
  for (let c = 0; c < d.length; c++) d[c] = on[c] ? 0 : cap;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = j * w + i;
    if (!d[c]) continue;
    let m = d[c];
    if (i > 0 && d[c - 1] < m) m = d[c - 1] + 1;
    if (j > 0 && d[c - w] < m) m = d[c - w] + 1;
    d[c] = m;
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const c = j * w + i;
    if (!d[c]) continue;
    let m = d[c];
    if (i < w - 1 && d[c + 1] < m) m = d[c + 1] + 1;
    if (j < h - 1 && d[c + w] < m) m = d[c + w] + 1;
    d[c] = m;
  }
  return d;
}

function fillHoles(g: Grid, cells: Uint8Array, max: number) {
  const { w, h } = g, N = w * h, seen = new Uint8Array(N), q = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (cells[s] || seen[s]) continue;
    let tail = 0, open = false, wall = 0, furn = 0;
    q[tail++] = s; seen[s] = 1;
    const look = (m: number) => { const v = cells[m]; if (!v) { if (!seen[m]) { seen[m] = 1; q[tail++] = m; } } else if (v === WALL) wall++; else if (v === FURNITURE) furn++; else open = true; };
    for (let head = 0; head < tail; head++) {
      const c = q[head], i = c % w;
      if (i === 0 || i === w - 1 || c < w || c >= N - w) { open = true; }
      if (i > 0) look(c - 1); if (i < w - 1) look(c + 1); if (c >= w) look(c - w); if (c < N - w) look(c + w);
    }
    if (!open && tail <= max && wall + furn) { const v = wall > furn ? WALL : FURNITURE; for (let t = 0; t < tail; t++) cells[q[t]] = v; }
  }
}

export function strip(a: XZ, b: XZ, half: number, past = 1): Polygon {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = len > 0.01 ? (b[0] - a[0]) / len : 1, uz = len > 0.01 ? (b[1] - a[1]) / len : 0, px = -uz, pz = ux;
  const A: XZ = [a[0] - ux * past, a[1] - uz * past], B: XZ = [b[0] + ux * past, b[1] + uz * past];
  return [[[A[0] + px * half, A[1] + pz * half], [B[0] + px * half, B[1] + pz * half], [B[0] - px * half, B[1] - pz * half], [A[0] - px * half, A[1] - pz * half]]];
}
