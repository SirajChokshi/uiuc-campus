
import { Face, JOINT, hash as grain, joints, lathe, NO, type Q2 } from '../realism/brickwork-kit.ts';
import { aoLen } from '../realism/facades-mesh.ts';
import { SURF, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';

export { Face, JOINT, joints, NO };

export function fade(f: Face, s0: number, s1: number, y0: number, y1: number, o: number, k0: number, k1: number) {
  if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) f.front(s0, s1, y0, y1, o, k0, k1);
}

export function fluted(f: Face, s0: number, s1: number, y0: number, y1: number, o: number, n: number, share = 0.62, deep = 0.8, d = 0.05) {
  const pitch = (s1 - s0) / n, w = pitch * share, g = (pitch - w) / 2, c = w * 0.36;
  let x = s0;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * pitch + g, b = a + w;
    strip(f, x, a, y0, y1, o, 1.03);
    slope(f, [a, y0, o], [a, y1, o], [a + c, y1, o - d], [a + c, y0, o - d], 1, 0, 1, deep + 0.08, deep, 0.8, 0.5);
    strip(f, a + c, b - c, y0, y1, o - d, deep + 0.06, deep + 0.06, 0.6);
    slope(f, [b, y0, o], [b, y1, o], [b - c, y1, o - d], [b - c, y0, o - d], -1, 0, 1, deep + 0.12, deep + 0.04, 0.85, 0.55);
    x = b;
  }
  strip(f, x, s1, y0, y1, o, 1.03);
}

export function upright(f: Face, prof: Q2[], y0: number, y1: number, k0 = 1, k1 = 1) {
  let top = 1e-3;
  for (const q of prof) top = Math.max(top, q[1]);
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, oa] = prof[i], [b, ob] = prof[i + 1], l = Math.hypot(b - a, ob - oa);
    if (l < 1e-5) continue;
    const ns = (oa - ob) / l, no = (b - a) / l, ka = 0.8 + 0.2 * (oa / top), kb = 0.8 + 0.2 * (ob / top);
    const side = Math.abs(ns) > 0.7;
    f.m.q(f.v(a, y0, oa, ns, 0, no, ka * k0, side ? oa : a), f.v(b, y0, ob, ns, 0, no, kb * k0, side ? ob : b),
      f.v(b, y1, ob, ns, 0, no, kb * k1, side ? ob : b), f.v(a, y1, oa, ns, 0, no, ka * k1, side ? oa : a));
  }
}

export function tube(m: MeshBuf, pts: P3[], r: number, n = 6) {
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const d0 = unit(sub(pts[1], pts[0]));
  let u = unit(cross(d0, Math.abs(d0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  let prev = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    const w = unit(cross(d, u)); u = cross(w, d);
    const row = m.nv, p = pts[i];
    for (let j = 0; j < n; j++) {
      const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const x = u[0] * c + w[0] * s, y = u[1] * c + w[1] * s, z = u[2] * c + w[2] * s;
      m.v(p[0] + x * r, p[1] + y * r, p[2] + z * r, x, y, z, j * r, i * 0.1);
    }
    if (prev >= 0) for (let j = 0; j < n; j++) { const k = (j + 1) % n; m.q(prev + j, prev + k, row + k, row + j); }
    prev = row;
  }
}

export function bend(a: P3, c: P3, b: P3, n: number): P3[] {
  return Array.from({ length: n + 1 }, (_, i): P3 => {
    const t = i / n, s = 1 - t;
    return [0, 1, 2].map((j) => s * s * a[j] + 2 * s * t * c[j] + t * t * b[j]) as P3;
  });
}

export function bell(m: MeshBuf, x: number, y: number, z: number, r: number, body: Surf, glow: Surf, fine: boolean) {
  m.paint(body);
  if (fine) lathe(m, x, z, [[r, y], [r * 0.6, y + r * 0.45], [0.001, y + r * 1.45]], 6, body.c);
  else m.cyl(x, y, z, r, r * 0.25, r * 1.4, 6, false);
  m.paint(glow);
  m.faceTo(Array.from({ length: 6 }, (_, i): P3 => { const t = (i / (6)) * Math.PI * 2; return [x + Math.cos(t) * r * 0.8, y + 0.005, z + Math.sin(t) * r * 0.8]; }), 0, -1, 0);
}

export function girdle(m: MeshBuf, ring: [number, number][], edges: Edge[], offset: (r: [number, number][], d: number) => [number, number][], full: number[][], col: number, lean?: number[][], coarse?: (e: Edge) => boolean) {
  const cache = new Map<number, [number, number][]>(), ringAt = (o: number) => { let r = cache.get(o); if (!r) cache.set(o, (r = o ? offset(ring, o) : ring)); return r; };
  const A = full.map(([o]) => ringAt(o)), B = lean?.map(([o]) => ringAt(o));
  for (let i = 0; i < ring.length; i++) {
    const e = edges[i], j = (i + 1) % ring.length, cut = !!(lean && coarse?.(e)), prof = cut ? lean! : full, rings = cut ? B! : A;
    for (let k = 0; k + 1 < prof.length; k++) {
      const [o0, y0, k0 = 1] = prof[k], [o1, y1, k1 = 1] = prof[k + 1], l = Math.hypot(o1 - o0, y1 - y0);
      if (l < 1e-5) continue;
      const ny = (o0 - o1) / l, no = (y1 - y0) / l, flat = Math.abs(ny) > 0.7;
      const V = (P: [number, number], y: number, o: number, s: number, t: number) => { m.col = shade(col, t); return m.v(P[0], y, P[1], e.nx * no, ny, e.nz * no, s, flat ? o : y); };
      m.q(V(rings[k][i], y0, o0, 0, k0), V(rings[k][j], y0, o0, e.len, k0), V(rings[k + 1][j], y1, o1, e.len, k1), V(rings[k + 1][i], y1, o1, 0, k1));
    }
  }
  m.col = col;
}



const vert = (f: Face, s: number, y: number, o: number, k = 1, ao = 1) => { const l = aoLen(ao); return f.v(s, y, o, 0, 0, l, k); };

export function strip(f: Face, s0: number, s1: number, y0: number, y1: number, o = 0, k0 = 1, k1 = k0, a0 = 1, a1 = a0) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  f.m.q(vert(f, s0, y0, o, k0, a0), vert(f, s1, y0, o, k0, a0), vert(f, s1, y1, o, k1, a1), vert(f, s0, y1, o, k1, a1));
}

export function post(f: Face, s0: number, s1: number, y0: number, y1: number, o = 0, k0 = 1, k1 = k0, a0 = 1, a1 = a0) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  f.m.q(vert(f, s0, y0, o, k0, a0), vert(f, s1, y0, o, k1, a1), vert(f, s1, y1, o, k1, a1), vert(f, s0, y1, o, k0, a0));
}

export function slope(f: Face, a: P3, b: P3, c: P3, d: P3, ds: number, dy: number, dout: number, k0 = 1, k1 = k0, a0 = 1, a1 = a0) {
  const u0 = b[0] - a[0] + c[0] - d[0], u1 = b[1] - a[1] + c[1] - d[1], u2 = b[2] - a[2] + c[2] - d[2], v0 = d[0] - a[0] + c[0] - b[0], v1 = d[1] - a[1] + c[1] - b[1], v2 = d[2] - a[2] + c[2] - b[2];
  let x = u1 * v2 - u2 * v1, y = u2 * v0 - u0 * v2, z = u0 * v1 - u1 * v0;
  const l = Math.hypot(x, y, z);
  if (l < 1e-9) return;
  const flip = x * ds + y * dy + z * dout < 0, g = (flip ? -1 : 1) / l;
  x *= g; y *= g; z *= g;
  const su = Math.abs(x) > Math.abs(z) ? 1 : 0, sv = Math.abs(y) > Math.abs(z) ? 1 : 0, n0 = aoLen(a0), n1 = aoLen(a1);
  const A = f.v(a[0], a[1], a[2], x * n0, y * n0, z * n0, k0, a[0] + su * a[2], a[1] + sv * a[2]), B = f.v(b[0], b[1], b[2], x * n0, y * n0, z * n0, k0, b[0] + su * b[2], b[1] + sv * b[2]);
  const C = f.v(c[0], c[1], c[2], x * n1, y * n1, z * n1, k1, c[0] + su * c[2], c[1] + sv * c[2]), D = f.v(d[0], d[1], d[2], x * n1, y * n1, z * n1, k1, d[0] + su * d[2], d[1] + sv * d[2]);
  if (flip) f.m.q(A, D, C, B); else f.m.q(A, B, C, D);
}

export function hollow(f: Face, from: number, s0: number, s1: number, top: number, lip: number) {
  f.m.drips?.hollows?.add(from, f.m.nv, f.e, s0, s1, top, lip + f.o0);
}
export const SEAM = 0.045;
export function joint(f: Face, s0: number, s1: number, y: number, o = 0, k = 1, k1 = k) {
  if (f.lite) { strip(f, s0, s1, y - SEAM, y + SEAM, o, k * 0.9, k1 * 0.8, 0.7, 0.5); return; }
  strip(f, s0, s1, y - SEAM, y, o, k, k * 0.76, 1, 0.45);
  strip(f, s0, s1, y, y + SEAM, o, k1 * 0.76, k1, 0.45, 1);
}

export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v);
  const a = grain(i, j), b = grain(i + 1, j), c = grain(i, j + 1), d = grain(i + 1, j + 1);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}

export function returns(m: MeshBuf, e: Edge, from: number, d: number, col: number) {
  const to = m.ni, seen = new Map<number, number>(), N = 1 << 22;
  for (let i = from; i < to; i += 3) for (let j = 0; j < 3; j++) {
    const a = m.idx[i + j], b = m.idx[i + ((j + 1) % 3)], back = b * N + a;
    if (seen.has(back)) seen.delete(back); else seen.set(a * N + b, a);
  }
  m.paint({ s: SURF.plain, c: col });
  for (const key of seen.keys()) {
    const a = Math.floor(key / N) * 10, b = (key % N) * 10, f = m.f;
    const ax = f[a], ay = f[a + 1], az = f[a + 2], bx = f[b], by = f[b + 1], bz = f[b + 2];
    const ds = (bx - ax) * e.tx + (bz - az) * e.tz, dy = by - ay, l = Math.hypot(ds, dy);
    if (l < 0.004) continue;
    const ns = dy / l, ny = -ds / l;
    if (ny > 0.35) continue;
    const nx = (e.tx * ns + e.nx * 0.5) / 1.118, nyy = ny / 1.118, nz = (e.tz * ns + e.nz * 0.5) / 1.118, ox = e.nx * d, oz = e.nz * d;
    m.q(m.v(ax - ox, ay, az - oz, nx, nyy, nz, 0, 0), m.v(bx - ox, by, bz - oz, nx, nyy, nz, l, 0), m.v(bx, by, bz, nx, nyy, nz, l, d), m.v(ax, ay, az, nx, nyy, nz, 0, d));
  }
}

export function skin(m: MeshBuf, rows: P3[][], inside: P3, col: number, k: (i: number, j: number) => number = () => 1) {
  const R = rows.length, C = rows[0].length, i0 = m.nv;
  const d = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  let flip = false;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const p = rows[i][j], A = d(rows[Math.min(R - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]), B = d(rows[i][Math.min(C - 1, j + 1)], rows[i][Math.max(0, j - 1)]);
    let n: P3 = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
    const l = Math.hypot(...n) || 1, out = d(p, inside);
    if (i === (R >> 1) && j === (C >> 1)) flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
    const sg = (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1) / l;
    n = [n[0] * sg, n[1] * sg, n[2] * sg];
    m.col = shade(col, k(i, j));
    m.v(p[0], p[1], p[2], n[0], n[1], n[2], j * 0.3, i * 0.3);
  }
  for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) {
    const a = i0 + i * C + j, b = a + C;
    if (flip) m.q(a, a + 1, b + 1, b); else m.q(a, b, b + 1, a + 1);
  }
  m.col = col;
}

const SEDAN = [[0, 0.62, 0.34, 0.56, 0.66], [0.12, 0.8, 0.26, 0.66, 0.76], [0.45, 0.89, 0.22, 0.74, 0.84], [1.35, 0.91, 0.22, 0.84, 0.94], [2.6, 0.91, 0.22, 0.9, 0.98], [3.7, 0.9, 0.24, 0.93, 1.02], [4.3, 0.84, 0.28, 0.9, 1.0], [4.55, 0.7, 0.36, 0.78, 0.9]];
const SUV = [[0, 0.66, 0.4, 0.72, 0.84], [0.14, 0.84, 0.32, 0.84, 0.96], [0.5, 0.93, 0.3, 0.92, 1.04], [1.3, 0.94, 0.3, 1.0, 1.1], [2.6, 0.94, 0.3, 1.04, 1.12], [3.8, 0.93, 0.32, 1.06, 1.14], [4.35, 0.88, 0.36, 1.04, 1.12], [4.55, 0.76, 0.42, 0.96, 1.04]];

export function parkedCar(m: MeshBuf, at: P3, fx: number, fz: number, col: number, tall: boolean, fine: boolean) {
  const rx = -fz, rz = fx;
  const P = (x: number, y: number, b: number): P3 => [at[0] + rx * x - fx * b, at[1] + y, at[2] + rz * x - fz * b];
  const S = (tall ? SUV : SEDAN).filter((_, i) => i === 0 || i === 1 || i === 3 || i === 5 || i === 7);
  const lift = tall ? 0.14 : 0, mid = P(0, 0.6 + lift, 2.3);
  const paint = (s: number, c: number) => m.paint({ s, c });
  const half = (w: number, lo: number, sh: number, cr: number): Q2[] => [[w * 0.92, lo], [w, sh], [w * 0.9, sh + (cr - sh) * 0.8]];
  const rows = S.map(([b, w, lo, sh, cr]) => {
    const h = half(w, lo, sh, cr);
    return [...h.map(([x, y]) => P(-x, y, b)), P(0, cr + 0.02, b), ...h.reverse().map(([x, y]) => P(x, y, b))];
  });
  paint(SURF.metal, col);
  const C = rows[0].length;
  skin(m, rows, mid, col, (_, j) => (j === 0 || j === C - 1 ? 0.62 : 1));
  m.col = shade(col, 0.9);
  m.faceTo(rows[0], fx, 0, fz); m.faceTo(rows[rows.length - 1], -fx, 0, -fz);

  const belt = 0.95 + lift, roof = (tall ? 1.68 : 1.43), bw = 0.8, rw = tall ? 0.7 : 0.64;
  const cab: number[][] = tall
    ? [[1.25, bw, belt + 0.02, 0], [2.0, bw, roof - 0.06, 1], [2.5, bw, roof, 1], [3.9, bw, roof - 0.02, 1], [4.4, bw * 0.96, belt + 0.04, 0]]
    : [[1.3, bw, belt, 0], [2.15, bw, roof - 0.05, 1], [2.7, bw, roof, 1], [3.2, bw, roof - 0.06, 1], [3.95, bw, belt + 0.05, 0]];
  const crown = ([b, w, t, up]: number[]) => { const r = up ? rw : w * 0.8; return [P(-w, belt - 0.04, b), P(-r, t, b), P(0, t + 0.04, b), P(r, t, b), P(w, belt - 0.04, b)]; };
  const G = cab.map(crown), inside = P(0, belt, 2.6);
  paint(SURF.glass, 0x232a30);
  skin(m, G, inside, 0x232a30);
  paint(SURF.metal, col);
  skin(m, cab.slice(1, 4).map(([b, , t]) => [P(-rw - 0.005, t + 0.012, b), P(0, t + 0.055, b), P(rw + 0.005, t + 0.012, b)]), inside, col);

  const quad = (pts: P3[], nx: number, ny: number, nb: number) => m.faceTo(pts, rx * nx - fx * nb, ny, rz * nx - fz * nb);
  const front = (x0: number, x1: number, y0: number, y1: number, b = -0.012) => quad([P(x0, y0, b), P(x1, y0, b), P(x1, y1, b), P(x0, y1, b)], 0, 0, -1);
  const rear = (x0: number, x1: number, y0: number, y1: number, b = 4.562) => quad([P(x0, y0, b), P(x1, y0, b), P(x1, y1, b), P(x0, y1, b)], 0, 0, 1);
  const nose = S[0][3];
  paint(SURF.plain, 0x141516);
  front(-0.34, 0.34, nose - 0.12, nose + 0.06);
  front(-0.46, 0.46, S[0][2] + 0.03, S[0][2] + 0.1);
  quad([P(-0.8, 0.24, 0.2), P(0.8, 0.24, 0.2), P(0.8, 0.24, 4.4), P(-0.8, 0.24, 4.4)], 0, -1, 0);
  paint(SURF.plain, 0xc9ccd0);
  for (const sd of [-1, 1]) front(sd * 0.4, sd * 0.6, nose - 0.02, nose + 0.06, -0.015);
  paint(SURF.plain, 0x7a1a16);
  for (const sd of [-1, 1]) rear(sd * 0.36, sd * 0.68, S[S.length - 1][3] - 0.06, S[S.length - 1][3] + 0.06);
  const R = tall ? 0.37 : 0.33, W = tall ? 0.95 : 0.925;
  for (const b of [0.95, 3.65]) for (const sd of [-1, 1]) {
    const disc = (r: number, x: number, n: number) => quad(Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return P(sd * x, R + Math.sin(t) * r, b + Math.cos(t) * r); }), sd, 0, 0);
    paint(SURF.plain, 0x121213);
    disc(R, W, fine ? 8 : 6);
    if (fine) { paint(SURF.metal, 0x9a9da0); disc(R * 0.6, W + 0.01, 6); }
  }
}

export function sunk(f: Face, s0: number, s1: number, y0: number, y1: number, o: number, c = 0.1, k = 0.93) {
  const a = s0 + c, b = s1 - c, l = y0 + c, h = y1 - c;
  if (f.lite) {
    strip(f, s0, s1, y0, h, o, k * 1.03, k * 0.97, 0.95, 0.7);
    strip(f, s0, s1, h, y1, o, 0.8, 0.84, 0.5, 0.65);
    return;
  }
  slope(f, [s0, y0, o], [s1, y0, o], [b, l, o], [a, l, o], 0, 0, 1, 1.05, 1.03);
  slope(f, [s0, y1, o], [s1, y1, o], [b, h, o], [a, h, o], 0, 0, 1, 0.8, 0.76, 0.6, 0.45);
  slope(f, [s0, y0, o], [s0, y1, o], [a, h, o], [a, l, o], 0, 0, 1, 0.9, 0.86, 0.8, 0.65);
  slope(f, [s1, y0, o], [s1, y1, o], [b, h, o], [b, l, o], 0, 0, 1, 0.9, 0.86, 0.8, 0.65);
  strip(f, a, b, l, h, o, k * 1.02, k * 0.95, 0.92, 0.6);
}
