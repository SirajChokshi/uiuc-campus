import { SURF, shade, type MeshBuf, type P3 } from '../mesh.ts';

export const FIN = {
    enamel: -7101,
    zinc: -7102,
    coil: -7103,
    hollow: -7104,
    slope: -7110,
    courses: -7112,
    deck: -7200,
} as const;
export const BEND = 100, BENDS = 720;
export const isFin = (s: number) => s <= -7100 && s > -7100 - BEND - BENDS;
export const isDeck = (s: number) => s <= FIN.deck && s > FIN.deck - BENDS;

export const isSkin = (s: number) => s <= FIN.slope + 0.5 && isFin(s);

export const LEAN = 4096, LEAN_STEP = 0.01;
export function leanOf(u: number, v: number) {
  const q = (x: number) => Math.max(0, Math.min(255, Math.round(x / LEAN_STEP) + 128));
  return -(LEAN + q(u) * 256 + q(v));
}

export function turnDeck(m: MeshBuf, v0: number, ux: number, uz: number) {
  const k = ((Math.round((Math.atan2(uz, ux) / Math.PI) * BENDS) % BENDS) + BENDS) % BENDS;
  if (k) for (let v = v0; v < m.nv; v++) if (m.f[v * 10 + 9] === FIN.deck) m.f[v * 10 + 9] = FIN.deck - k;
}

export const S = SURF;
export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul((a * 1000) | 0, 374761393) ^ Math.imul((b * 1000) | 0, 668265263) ^ Math.imul((c * 1000) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const rand = (seed: number) => { let s = Math.floor(seed * 4294967296) | 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const mix3 = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm3 = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const len3 = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function newell(p: P3[]): P3 {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return [nx, ny, nz];
}

export function poly(m: MeshBuf, p: P3[], dir: P3, k?: number[] | number) {
  let [nx, ny, nz] = newell(p);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-7) return;
  let flip = false;
  nx /= l; ny /= l; nz /= l;
  if (nx * dir[0] + ny * dir[1] + nz * dir[2] < 0) { flip = true; nx = -nx; ny = -ny; nz = -nz; }
  const h = Math.hypot(nx, nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
  const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
  const s = m.nv, col = m.col, n = p.length;
  if (typeof k === 'number') m.col = shade(col, k);
  for (let j = 0; j < n; j++) {
    const i = flip ? n - 1 - j : j, q = p[i];
    if (k && typeof k !== 'number') m.col = shade(col, k[i]);
    m.v(q[0], q[1], q[2], nx, ny, nz, q[0] * tx + q[2] * tz, q[0] * bx + q[1] * by + q[2] * bz);
  }
  m.col = col;
  for (let i = 1; i < n - 1; i++) m.tri(s, s + i, s + i + 1);
}
export const UP: P3 = [0, 1, 0], DOWN: P3 = [0, -1, 0];

export class Frame {
  m: MeshBuf; x: number; y: number; z: number; ux: number; uz: number; hi: boolean; lite = false;
  constructor(m: MeshBuf, x: number, y: number, z: number, ux = 1, uz = 0, hi = false) { this.m = m; this.x = x; this.y = y; this.z = z; this.ux = ux; this.uz = uz; this.hi = hi; }
  P(a: number, h: number, b: number): P3 { return [this.x + this.ux * a - this.uz * b, this.y + h, this.z + this.uz * a + this.ux * b]; }
  D(a: number, h: number, b: number): P3 { return [this.ux * a - this.uz * b, h, this.uz * a + this.ux * b]; }
  at(a: number, h: number, b: number, turn = 0) {
    const p = this.P(a, h, b), t = turn & 3, d = t === 0 ? this.D(1, 0, 0) : t === 1 ? this.D(0, 0, 1) : t === 2 ? this.D(-1, 0, 0) : this.D(0, 0, -1);
    const o = new Frame(this.m, p[0], p[1], p[2], d[0], d[2], this.hi);
    o.lite = this.lite;
    return o;
  }
  paint(c: number, fin: number = FIN.enamel, s: number = S.plain) { this.m.paint({ c, s }, fin); return this; }
  surf(c: number, s: number) { this.m.paint({ c, s }); return this; }
  get seg() { return this.hi ? 16 : this.lite ? 6 : 8; }

  quad(p: [number, number, number][], d: [number, number, number], k?: number[] | number) { poly(this.m, p.map((v) => this.P(v[0], v[1], v[2])), this.D(d[0], d[1], d[2]), k); }

  box(a0: number, h0: number, b0: number, a1: number, h1: number, b1: number, skip = 1, ao = 0.78, ch = 0) {
    if (ch > 0 && !this.lite) { this.soft(a0, h0, b0, a1, h1, b1, ch, skip, ao); return this; }
    const g = [ao, ao, 1, 1];
    const side = (bit: number, p: number, q: number, r: number, s: number, d: P3) => { if (!(skip & bit)) this.quad([[p, h0, q], [r, h0, s], [r, h1, s], [p, h1, q]], d, g); };
    side(4, a0, b0, a0, b1, [-1, 0, 0]); side(8, a1, b0, a1, b1, [1, 0, 0]); side(16, a0, b0, a1, b0, [0, 0, -1]); side(32, a0, b1, a1, b1, [0, 0, 1]);
    if (!(skip & 2)) this.quad([[a0, h1, b0], [a1, h1, b0], [a1, h1, b1], [a0, h1, b1]], UP);
    if (!(skip & 1)) this.quad([[a0, h0, b0], [a1, h0, b0], [a1, h0, b1], [a0, h0, b1]], DOWN, ao);
    return this;
  }
  blk(a: number, h: number, b: number, sa: number, sh: number, sb: number, skip = 1, ao = 0.78, ch = 0) { return this.box(a - sa / 2, h, b - sb / 2, a + sa / 2, h + sh, b + sb / 2, skip, ao, ch); }
  private soft(a0: number, h0: number, b0: number, a1: number, h1: number, b1: number, c: number, skip: number, ao: number) {
    c = Math.min(c, (a1 - a0) / 3, (b1 - b0) / 3, (h1 - h0) / 2.2);
    const ring = this.hi ? (i: number, h: number): P3[] => {
      const A0 = a0 + i, A1 = a1 - i, B0 = b0 + i, B1 = b1 - i, k = c * (i ? 0.6 : 1);
      return [[A0 + k, B0], [A1 - k, B0], [A1, B0 + k], [A1, B1 - k], [A1 - k, B1], [A0 + k, B1], [A0, B1 - k], [A0, B0 + k]].map(([u, v]) => this.P(u, h, v));
    } : (i: number, h: number): P3[] => [this.P(a0 + i, h, b0 + i), this.P(a1 - i, h, b0 + i), this.P(a1 - i, h, b1 - i), this.P(a0 + i, h, b1 - i)];
    const lo = ring(0, h0), mid = ring(0, h1 - c), top = ring(c, h1), ctr = this.P((a0 + a1) / 2, h0, (b0 + b1) / 2);
    for (let i = 0, n = lo.length; i < n; i++) {
      const j = (i + 1) % n, d: P3 = [(lo[i][0] + lo[j][0]) / 2 - ctr[0], 0, (lo[i][2] + lo[j][2]) / 2 - ctr[2]];
      poly(this.m, [lo[i], lo[j], mid[j], mid[i]], d, [ao, ao, 1, 1]);
      poly(this.m, [mid[i], mid[j], top[j], top[i]], [d[0], 1, d[2]], 1.06);
    }
    if (!(skip & 2)) poly(this.m, top, UP);
    if (!(skip & 1)) poly(this.m, lo, DOWN, ao);
  }
  panel(a0: number, h0: number, a1: number, h1: number, b: number, k?: number[] | number) { this.quad([[a0, h0, b], [a1, h0, b], [a1, h1, b], [a0, h1, b]], [0, 0, 1], k); return this; }

  lathe(a: number, b: number, prof: [number, number][], n = this.seg, ao = 1) {
    const c = this.P(a, 0, b);
    if (this.lite) n = Math.max(5, Math.round(n * 0.6));
    lathe(this.m, c[0], c[1], c[2], prof, n, ao);
    return this;
  }
  tube(pts: [number, number, number][], r: number, n = this.hi ? 10 : 5) { tube(this.m, pts.map((p) => this.P(p[0], p[1], p[2])), r, this.lite ? 4 : n); return this; }
  bar(p: [number, number, number], q: [number, number, number], w: number) { this.m.beam(this.P(...p), this.P(...q), w); return this; }
  louvres(a0: number, h0: number, a1: number, h1: number, b: number, pitch = 0.08) {
    const col = this.m.col, fin = this.m.style, s = this.m.surf;
    const n = Math.max(2, Math.round((h1 - h0) / (this.hi ? pitch : pitch * 1.6))), st = (h1 - h0) / n;
    this.paint(0x2a2b2c, FIN.hollow).panel(a0, h0, a1, h1, b);
    this.paint(col, fin, s);
    for (let i = 0; i < n; i++) {
      const lo = h0 + i * st + st * 0.12;
      this.quad([[a0, lo, b + st * 0.55], [a1, lo, b + st * 0.55], [a1, lo + st * 0.7, b], [a0, lo + st * 0.7, b]], [0, 1, 1], [1.05, 1.05, 0.6, 0.6]);
    }
    return this;
  }
}

export function lathe(m: MeshBuf, x: number, y: number, z: number, prof: [number, number][], n = 10, ao = 1) {
  const N: [number, number][] = [];
  for (let i = 0; i < prof.length - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dh = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dh) || 1; N.push([dh / l, -dr / l]); }
  const blend = (i: number, j: number): [number, number] => {
    const A = N[i], B = N[j];
    if (!B || A[0] * B[0] + A[1] * B[1] < 0.75) return A;
    const u = A[0] + B[0], v = A[1] + B[1], l = Math.hypot(u, v) || 1; return [u / l, v / l];
  };
  const col = m.col, lo = prof[0][1], hi = Math.max(...prof.map((p) => p[1]));
  const ring = (r: number, h: number, q: [number, number]) => {
    m.col = ao === 1 ? col : shade(col, ao + (1 - ao) * Math.min(1, Math.max(0, (h - lo) / Math.max(0.3, Math.min(1, hi - lo)))));
    const s = m.nv;
    for (let i = 0; i <= n; i++) {
      const t = (-i / n) * Math.PI * 2, c = Math.cos(t), d = Math.sin(t);
      m.v(x + c * r, y + h, z + d * r, c * q[0], q[1], d * q[0], (i / n) * 6.283 * Math.max(r, 0.05) + x, h + r * 0.3 + z);
    }
    return s;
  };
  for (let i = 0; i < N.length; i++) {
    const a = ring(prof[i][0], prof[i][1], blend(i, i - 1)), b = ring(prof[i + 1][0], prof[i + 1][1], blend(i, i + 1));
    for (let k = 0; k < n; k++) m.q(a + k, a + k + 1, b + k + 1, b + k);
  }
  m.col = col;
}

export function tube(m: MeshBuf, pts: P3[], r: number, n = 8, capEnd = false) {
  if (pts.length < 2) return;
  const dirs: P3[] = [];
  for (let i = 0; i < pts.length - 1; i++) dirs.push(norm3(sub3(pts[i + 1], pts[i])));
  let u = Math.abs(dirs[0][1]) > 0.9 ? ([1, 0, 0] as P3) : norm3(cross3(UP, dirs[0]));
  const s0 = m.nv;
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const d0 = dirs[Math.max(0, i - 1)], d1 = dirs[Math.min(dirs.length - 1, i)], d = norm3(add3(d0, d1));
    u = norm3(add3(u, d, -dot3(u, d)));
    const v = cross3(d, u), k = r / Math.max(0.6, Math.sqrt((1 + dot3(d0, d1)) / 2));
    if (i) run += len3(pts[i - 1], pts[i]);
    const p = pts[i];
    for (let j = 0; j <= n; j++) {
      const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = u[0] * c + v[0] * s, ny = u[1] * c + v[1] * s, nz = u[2] * c + v[2] * s;
      m.v(p[0] + nx * k, p[1] + ny * k, p[2] + nz * k, nx, ny, nz, (j / n) * 6.283 * r, run);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) { const a = s0 + i * (n + 1) + j; m.q(a, a + 1, a + n + 2, a + n + 1); }
  if (capEnd) { const c = s0 + (pts.length - 1) * (n + 1); for (let j = 1; j < n - 1; j++) m.tri(c, c + j, c + j + 1); }
}

export function channel(m: MeshBuf, pts: P3[], side: P3, w: number, d: number, back = true) {
  const dirs: P3[] = [];
  for (let i = 0; i < pts.length - 1; i++) dirs.push(norm3(sub3(pts[i + 1], pts[i])));
  const rings = pts.map((p, i) => {
    const d0 = dirs[Math.max(0, i - 1)], d1 = dirs[Math.min(dirs.length - 1, i)], t = norm3(add3(d0, d1));
    const f = norm3(cross3(side, t)), k = d / Math.max(0.6, dot3(t, d0));
    return [add3(add3(p, side, w), f, k), add3(add3(p, side, -w), f, k), add3(add3(p, side, -w), f, -k), add3(add3(p, side, w), f, -k)];
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const A = rings[i], B = rings[i + 1], f = norm3(cross3(side, dirs[i]));
    const out: P3[] = [f, add3([0, 0, 0], side, -1), add3([0, 0, 0], f, -1), side];
    for (let j = 0; j < 4; j++) if (j !== 2 || back) poly(m, [A[j], A[(j + 1) & 3], B[(j + 1) & 3], B[j]], out[j], j === 0 ? 1 : j === 2 ? 0.6 : 0.88);
  }
}
