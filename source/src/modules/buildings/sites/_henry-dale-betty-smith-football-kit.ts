import type { KitWall, Rect, SiteKit, Surf, P3, XZ } from '../realism/mf-site-kit.ts';
import { part, worldPart, type Brush } from '../realism/mf-parts-core.ts';
import { frame as railFrame } from '../realism/mf-craft-rails.ts';
import { craftDoor, type DoorFit, type DoorOpts, type DoorSpot } from '../realism/mf-craft-doors.ts';
import { draw as rawDraw, frame } from '../realism/mf-craft-signs-draw.ts';
import { SURF, shade, type Door, type MassSite } from './_api.ts';

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const metal = (c: number): Surf => ({ c, s: SURF.metal });
export const glow = (c: number): Surf => ({ c, s: SURF.lamp });
export const OVER = { over: true };

export function hash(a: number, b: number, c = 0) {
  let h = Math.imul((a | 0) + 0x9e37, 0x85ebca6b) ^ Math.imul((b | 0) + 0x79b9, 0xc2b2ae35) ^ Math.imul((c | 0) + 17, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const world = (k: SiteKit, draw: (g: Brush) => void, solid?: (g: Brush) => void) => worldPart(k, 0, 0, 0, draw, solid);
export const onWall = (w: KitWall, draw: (g: Brush) => void, solid?: (g: Brush) => void) => part(w, [0, w.length, w.bottom, w.top, 0, 0.5], OVER, draw, solid);

export const host = (k: SiteKit) => railFrame(k.raw, undefined, { base: k.raw.model.base });

export const level = (g: Brush, x0: number, z0: number, x1: number, z1: number, y: number, dir = 1, ao = 1) => g.quad([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], 0, dir, 0, ao);
export const cube = (g: Brush, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, bev = 0.01) => g.cube(x0, x1, y0, y1, z0, z1, bev);

export function door(on: KitWall | MassSite, d: Door | DoorSpot, o: DoorOpts & { color: Surf }): DoorFit | null {
  const k = 'custom' in on ? on.kit : on, m = k.m, from = m.ni;
  const fit = 'custom' in on ? craftDoor(on, d as DoorSpot, o) : craftDoor(on, d as Door, o);
  if (!fit || k.col || k.lod > 0) return fit;
  const c = m.c, idx = m.idx;
  for (let t = from; t < m.ni; t += 3) {
    const a = idx[t], j = a * 4;
    if (c[j] === 0x15 && c[j + 1] === 0x15 && c[j + 2] === 0x15 && c[j + 3] === SURF.plain) idx[t + 1] = idx[t + 2] = a;
  }
  if ((o.leaves ?? (fit.b - fit.a < 1.45 ? 1 : 2)) === 2) {
    const host = 'custom' in on ? on : frame(k, (d as Door).wall.e);
    rawDraw(host, [fit.s - 0.02, fit.s + 0.02, fit.floor, fit.head, fit.o, fit.o + 0.07], { over: true }, (g) => {
      if (g.hi) g.use(o.color, 0.55).post(fit.s, 0.022, fit.floor + 0.04, fit.head, fit.o + 0.068, fit.o + 0.045, 1, true);
    });
  }
  return fit;
}

export type Run = Rect & { o: number; cuts: number[] };

export function glazing(w: KitWall): Run[] {
  const out: Run[] = [];
  const wins = [...w.windows].sort((a, b) => a.y0 - b.y0 || a.s0 - b.s0);
  for (const q of wins) {
    const l = out[out.length - 1];
    if (l && Math.abs(l.y0 - q.y0) < 0.05 && Math.abs(l.y1 - q.y1) < 0.05 && Math.abs(l.o - q.o) < 0.05 && q.s0 - l.s1 < 0.1) { l.cuts.push(q.s0); l.s1 = q.s1; }
    else out.push({ s0: q.s0, s1: q.s1, y0: q.y0, y1: q.y1, o: q.o, cuts: [] });
  }
  return out;
}

export function mullions(g: Brush, sf: Surf, r: Run, rows: number[], w = 0.06, d = 0.07, skip?: Rect, square = false) {
  const back = r.o - 0.15, front = r.o + d, cheap = !g.close && !square;
  g.use(sf);
  const hit = (s: number) => !!skip && s > skip.s0 - w && s < skip.s1 + w;
  for (const s of g.hi ? [r.s0 + w / 2, ...r.cuts, r.s1 - w / 2] : []) g.post(s, w, hit(s) ? Math.max(r.y0, skip!.y1) : r.y0, r.y1, front, back, 1, cheap);
  for (const y of [r.y0 + w / 2, ...rows.filter((v) => v > r.y0 + 0.15 && v < r.y1 - 0.15), r.y1 - w / 2]) {
    const spans: [number, number][] = skip && y < skip.y1 + w ? [[r.s0, skip.s0], [skip.s1, r.s1]] : [[r.s0, r.s1]];
    for (const [a, b] of spans) {
      if (b - a < 0.05) continue;
      if (!g.hi) g.front(a, b, y - w * 0.7, y + w * 0.7, r.o + 0.14);
      else g.rail(y, w, a, b, front - 0.012, back, 1, cheap);
    }
  }
}

function minus(pieces: number[][], q: Rect) {
  return pieces.flatMap(([p0, p1, q0, q1]) => {
    if (q.s1 <= p0 || q.s0 >= p1 || q.y1 <= q0 || q.y0 >= q1) return [[p0, p1, q0, q1]];
    const m0 = Math.max(p0, q.s0), m1 = Math.min(p1, q.s1), res: number[][] = [];
    if (m0 > p0) res.push([p0, m0, q0, q1]);
    if (m1 < p1) res.push([m1, p1, q0, q1]);
    if (q.y0 > q0) res.push([m0, m1, q0, q.y0]);
    if (q.y1 < q1) res.push([m0, m1, q.y1, q1]);
    return res;
  });
}

export type Cell = [number, number, number, number, number];

export function cells(w: KitWall, tones: Surf[], list: Cell[], o: number, skip: Rect[] = []) {
  if (!list.length || w.kit.lod > 1) return;
  const s0 = Math.min(...list.map((c) => c[0])), s1 = Math.max(...list.map((c) => c[1])), y0 = Math.min(...list.map((c) => c[2])), y1 = Math.max(...list.map((c) => c[3]));
  part(w, [s0, s1, y0, y1, o, o + 0.02], OVER, (g) => {
    const joint = g.close ? 0.016 : 0, line = paint(shade(tones[0].c, 0.7));
    for (const [a, b, c, d, t] of list) for (const [p0, p1, q0, q1] of skip.reduce(minus, [[a, b, c, d]])) {
      if (p1 - p0 < 0.01 || q1 - q0 < 0.01) continue;
      const js = p1 < s1 - 0.01 && p1 - p0 > 0.1 ? joint : 0, jy = q1 < y1 - 0.01 && q1 - q0 > 0.1 ? joint : 0;
      g.use(tones[t % tones.length]).front(p0, p1 - js, q0, q1 - jy, o);
      if (js) g.use(line).front(p1 - js, p1, q0, q1 - jy, o);
      if (jy) g.use(line).front(p0, p1, q1 - jy, q1, o);
    }
  });
}

export function patchwork(w: KitWall, tones: Surf[], s0: number, s1: number, y0: number, y1: number, o: number, seed: number, unit = 0.75, skip: Rect[] = []) {
  if (s1 - s0 < 0.2 || y1 - y0 < 0.1 || w.kit.lod > 1) return;
  const u = w.kit.lod ? unit * 2.1 : unit;
  const nx = Math.max(1, Math.round((s1 - s0) / (u * 1.15))), ny = Math.max(1, Math.round((y1 - y0) / u));
  const dx = (s1 - s0) / nx, dy = (y1 - y0) / ny;
  const taken: number[] = new Array(nx * ny).fill(-1), list: Cell[] = [];
  for (let j = 0, r = 0; j < ny; r++) {
    const rows = Math.min(ny - j, ny - j === 3 ? 2 : [2, 1, 2, 2, 1][(r + seed) % 5]);
    for (let i = 0; i < nx;) {
      if (taken[j * nx + i] >= 0) { i++; continue; }
      const h = hash(seed * 31 + r, i, 1);
      let n = rows === 1 ? (h < 0.15 ? 1 : h < 0.6 ? 2 : 3) : h < 0.3 ? 1 : h < 0.8 ? 2 : 3;
      let m = rows;
      if (rows === 2 && hash(seed, i * 7 + r, 9) < 0.18 && j + 3 <= ny) { m = 3; n = Math.min(n, 2); }
      let free = 1;
      while (free < n && i + free < nx && taken[j * nx + i + free] < 0) free++;
      n = free;
      const left = i ? taken[j * nx + i - 1] : -1, below = j ? taken[(j - 1) * nx + i] : -1;
      let t = Math.floor(hash(seed * 17 + r, i, 3) * tones.length);
      for (let q = 0; q < 3 && (t === left || t === below); q++) t = (t + 1) % tones.length;
      for (let b = 0; b < m; b++) for (let a = 0; a < n; a++) taken[(j + b) * nx + i + a] = t;
      list.push([s0 + i * dx, s0 + (i + n) * dx, y0 + j * dy, y0 + (j + m) * dy, t]);
      i += n;
    }
    j += rows;
  }
  cells(w, tones, list, o, skip);
}

export function slab(k: SiteKit, s: Surf, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, o?: { solid?: boolean; over?: boolean; under?: boolean; top?: Surf }) {
  return k.prism(s, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, o);
}

export function flat(k: SiteKit, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number, down = false) {
  return k.quad(s, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, down ? -1 : 1, 0], OVER);
}

export function bollard(k: SiteKit, x: number, z: number) {
  const y = k.groundAt(x, z), body = metal(0x26282b), lamp = glow(0xffe6c4);
  world(k, (g) => {
    if (!g.hi) { g.use(body).cyl(x, z, y - 0.1, y + 1.05, 0.07, 5); return; }
    const n = g.close ? 16 : 10, r = 0.068;
    g.use(body).lathe(x, z, [[0.12, y - 0.1], [0.12, y + 0.025], [r, y + 0.07], [r, y + 0.8], [0.05, y + 0.81]], n);
    g.use(lamp).cyl(x, z, y + 0.8, y + 0.98, 0.056, n, 0.056, false);
    g.use(body);
    if (g.close) for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.6, dx = Math.cos(a) * 0.06, dz = Math.sin(a) * 0.06; g.bar([x + dx, y + 0.79, z + dz], [x + dx, y + 0.99, z + dz], 0.03); }
    g.lathe(x, z, [[0.05, y + 0.98], [r + 0.003, y + 0.98], [r + 0.003, y + 1.04], [0, y + 1.05]], n);
  }, (g) => g.solid(x - 0.08, x + 0.08, y - 0.1, y + 1.05, z - 0.08, z + 0.08));
}

export function curb(k: SiteKit, g: Brush, path: XZ[], h = 0.15, w = 0.18, closed = false) {
  const n = path.length, pts: XZ[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = path[i], b = path[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
    for (let j = 0; j < m; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m]);
  }
  pts.push(closed ? path[0] : path[n - 1]);
  const N = pts.length;
  const side = pts.map((_, i): XZ => {
    const p = pts[i ? i - 1 : closed ? N - 2 : 0], q = pts[i < N - 1 ? i + 1 : closed ? 1 : N - 1];
    const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
    return [(-dz / l) * w / 2, (dx / l) * w / 2];
  });
  const ys = pts.map(([x, z]) => k.groundAt(x, z));
  for (let i = 0; i < N - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], [ux, uz] = side[i], [vx, vz] = side[i + 1], ya = ys[i] + h, yb = ys[i + 1] + h;
    g.quad([ax + ux, ya, az + uz, bx + vx, yb, bz + vz, bx - vx, yb, bz - vz, ax - ux, ya, az - uz], 0, 1, 0);
    for (const s of [1, -1]) g.quad([ax + s * ux, ya, az + s * uz, bx + s * vx, yb, bz + s * vz, bx + s * vx, yb - h - 0.25, bz + s * vz, ax + s * ux, ya - h - 0.25, az + s * uz], s * ux, 0, s * uz, 0.95, 0.7);
  }
  if (!closed) for (const i of [0, N - 1]) {
    const [x, z] = pts[i], [ux, uz] = side[i], y = ys[i] + h, s = i ? 1 : -1;
    g.quad([x + ux, y, z + uz, x - ux, y, z - uz, x - ux, y - h - 0.25, z - uz, x + ux, y - h - 0.25, z + uz], s * uz, 0, -s * ux, 0.9);
  }
}

export function wallOf(k: SiteKit, part: number, side: 'N' | 'E' | 'S' | 'W', i = 0) {
  const m = k.masses.find((q) => q.part === part);
  return m ? k.wallsOn(side, m.index)[i] : undefined;
}

const CELL = 1.2192;

export function skin(g: Brush, sf: Surf, rs: Rect[], o: number, pw = 1.2, courses: number[] = [1.8, 0.6], y = 0, shift = 0) {
  const tones = [1, 0.975, 1.025, 0.988, 1.015, 0.96];
  const period = courses.reduce((a, b) => a + b, 0);
  for (const r of rs) {
    const n = Math.floor((r.y0 - y + 0.01) / period);
    let lo = y + n * period, j = n * courses.length;
    while (lo < r.y1 - 0.01) {
      const h = courses[((j % courses.length) + courses.length) % courses.length], hi = lo + h;
      const c = Math.max(r.y0, lo), d = Math.min(r.y1, hi), sh = (j & 1) * pw * shift;
      if (d - c > 0.01) {
        const V = (v: number) => (j + (v - lo) / h) * CELL;
        for (let i = Math.floor((r.s0 - sh) / pw); sh + i * pw < r.s1 - 0.01; i++) {
          const x = sh + i * pw, a = Math.max(r.s0, x), b = Math.min(r.s1, x + pw);
          if (b - a < 0.01) continue;
          const U = (s: number) => (i + (s - x) / pw) * CELL;
          g.use(sf, tones[Math.floor(hash(i, j, 21) * tones.length)]);
          g.m.q(g.v(a, c, o, 0, 0, 1, 1, U(a), V(c)), g.v(b, c, o, 0, 0, 1, 1, U(b), V(c)), g.v(b, d, o, 0, 0, 1, 1, U(b), V(d)), g.v(a, d, o, 0, 0, 1, 1, U(a), V(d)));
        }
      }
      lo = hi; j++;
    }
  }
}

export function band(g: Brush, sf: Surf, a: number, b: number, y0: number, y1: number, d = 0.04) {
  if (b - a < 0.1) return;
  g.use(sf);
  if (!g.hi) { g.front(a, b, y0, y1, d); return; }
  g.block(a, b, y0, y1, -0.02, d, 0.006);
  if (!g.close) return;
  const n = Math.max(1, Math.round((b - a) / 1.2));
  g.use(paint(shade(sf.c, 0.68)));
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; g.front(s - 0.006, s + 0.006, y0 + 0.01, y1 - 0.01, d + 0.008); }
}

export function soldiers(g: Brush, brick: Surf, a: number, b: number, y0: number, y1: number) {
  if (!g.hi) return;
  g.use(brick, 0.8).block(a, b, y0, y1, -0.02, 0.015, 0);
  if (!g.close) return;
  const n = Math.round((b - a) / 0.08), p = (b - a) / n;
  for (let i = 0; i < n; i++) g.use(brick, 0.78 + 0.3 * hash(i, 3, 8)).front(a + i * p + 0.005, a + (i + 1) * p - 0.005, y0 + 0.008, y1 - 0.008, 0.025);
}

export function patch(g: Brush, pts: XZ[], c: XZ, y: number, ao = 1) {
  const i0 = g.v(c[0], y, c[1], 0, 1, 0, ao);
  let area = 0;
  pts.forEach(([x, z], i) => { const [p, q] = pts[(i + 1) % pts.length]; area += x * q - p * z; g.v(x, y, z, 0, 1, 0, ao); });
  for (let i = 0; i < pts.length; i++) {
    const a = i0 + 1 + i, b = i0 + 1 + ((i + 1) % pts.length);
    if (area > 0) g.m.tri(i0, b, a); else g.m.tri(i0, a, b);
  }
}

export function ribbon(g: Brush, pts: [number, number, number][], y: number, grow = 0, steps = 4) {
  const out: [number, number, number][] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1, 2].map((k) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t * t * t)) as [number, number, number]);
  }
  out.push(pts[pts.length - 1]);
  const i0 = g.m.nv;
  out.forEach(([x, z, r], i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, w = Math.max(0.02, r + grow);
    g.v(x - (dz / l) * w, y, z + (dx / l) * w, 0, 1, 0);
    g.v(x + (dz / l) * w, y, z - (dx / l) * w, 0, 1, 0);
    if (i) { const q = i0 + i * 2; g.m.q(q - 2, q, q + 1, q - 1); }
  });
  for (const [i, j] of [[0, 1], [out.length - 1, out.length - 2]]) {
    const [x, z, r] = out[i], a0 = Math.atan2(z - out[j][1], x - out[j][0]), n = g.hi ? 8 : 4;
    patch(g, Array.from({ length: n + 1 }, (_, q): XZ => { const a = a0 - Math.PI / 2 + (q / n) * Math.PI; return [x + Math.cos(a) * (r + grow), z + Math.sin(a) * (r + grow)]; }), [x, z], y);
  }
}

export function boulder(g: Brush, sf: Surf, x: number, z: number, y: number, r: number, h: number, seed: number) {
  const n = g.close ? 7 : 5, turn = hash(seed, 1) * 6.28, sq = 0.7 + 0.3 * hash(seed, 2);
  const ring = (k: number, f: number, up: number) => Array.from({ length: n }, (_, i): P3 => {
    const a = turn + (i / n) * 6.283 + (hash(seed, i, k) - 0.5) * 0.4, q = r * f * (0.75 + 0.45 * hash(seed, i, k + 5));
    return [x + Math.cos(a) * q, y + h * up * (0.8 + 0.4 * hash(seed, i, k + 9)), z + Math.sin(a) * q * sq];
  });
  const A = ring(0, 1, 0), B = ring(1, 0.92, 0.5), C = ring(2, 0.5, 0.92), top: P3 = [x + r * 0.15, y + h, z];
  g.use(sf, 0.88 + 0.2 * hash(seed, 3));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, nx = (A[i][0] + A[j][0]) / 2 - x, nz = (A[i][2] + A[j][2]) / 2 - z;
    if (g.close) { g.q(A[i], A[j], B[j], B[i], [nx, 0.2, nz], 0.55, 0.9); g.q(B[i], B[j], C[j], C[i], [nx, r, nz], 0.9, 1); }
    else g.q(A[i], A[j], C[j], C[i], [nx, r * 0.6, nz], 0.6, 1);
    g.face([C[i], C[j], top], [nx * 0.3, 1, nz * 0.3]);
  }
}

export function mesh(g: Brush, grid: P3[][], c: P3, ao = 1) {
  const i0 = g.m.nv, w = grid[0].length;
  for (const row of grid) for (const [x, y, z] of row) {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2], l = Math.hypot(dx, dy, dz) || 1;
    g.v(x, y, z, dx / l, dy / l, dz / l, ao);
  }
  for (let i = 0; i < grid.length - 1; i++) for (let j = 0; j < w - 1; j++) {
    const a = i0 + i * w + j, b = a + 1, d = a + w, e = d + 1;
    const [p, q, r] = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1]];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const out = (u[1] * v[2] - u[2] * v[1]) * (r[0] - c[0]) + (u[2] * v[0] - u[0] * v[2]) * (r[1] - c[1]) + (u[0] * v[1] - u[1] * v[0]) * (r[2] - c[2]);
    if (out >= 0) g.m.q(a, b, e, d); else g.m.q(a, d, e, b);
  }
}
