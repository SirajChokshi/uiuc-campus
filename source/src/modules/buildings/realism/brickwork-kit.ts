import type { MeshBuf, Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';

export type Q2 = [number, number];

export const JOINT = { brick: 0, stone: 1, dentil: 2 } as const;
export const JOINT_BASE = 20000, JOINT_END = 60000;
export const JOINT_GRAIN = [0.0002, 0.002, 0.0005];
export const joints = (kind: number, pitch: number) => -(JOINT_BASE + kind + 4 * Math.min(9999, Math.max(1, Math.round(pitch / JOINT_GRAIN[kind]))));

export const MARK = { head: 1, sill: 2, side: 4 } as const;
export const MARK_STEP = 32;

export function profileNormals(prof: Q2[], flip = 1): [Q2, Q2][] {
  const seg: { n: Q2; l: number }[] = [];
  for (let j = 0; j < prof.length - 1; j++) {
    const a = prof[j + 1][0] - prof[j][0], b = prof[j + 1][1] - prof[j][1], l = Math.hypot(a, b) || 1e-9;
    seg.push({ n: flip > 0 ? [b / l, -a / l] : [-b / l, a / l], l });
  }
  const blend = (k: number, o: number): Q2 => {
    const A = seg[k], B = seg[o];
    if (!B) return A.n;
    const c = A.n[0] * B.n[0] + A.n[1] * B.n[1], thin = Math.min(A.l, B.l) < 0.03;
    if (c < (thin ? 0.55 : 0.85)) return A.n;
    const wa = c < 0.85 ? A.l : 1, wb = c < 0.85 ? B.l : 1, x = A.n[0] * wa + B.n[0] * wb, y = A.n[1] * wa + B.n[1] * wb, l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  return seg.map((_, k) => [blend(k, k - 1), blend(k, k + 1)]);
}

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul((Math.round(a * 64) | 0) ^ Math.imul(Math.round(b * 64) | 0, 0x27d4eb2d) ^ Math.imul(c | 0, 0x165667b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

const tone = (c: number, k: number) => {
  const f = (s: number) => Math.min(255, Math.max(0, Math.round(((c >> s) & 255) * k)));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

export const NO = { left: 1, right: 2, bottom: 4, top: 8 } as const;

const LEAN = 0.12;

export class Face {
  m: MeshBuf; e: Edge;
  col = 0xffffff;
  o0 = 0;
  du = 0; dv = 0;
  lite = false;
  gr = 0;

  constructor(m: MeshBuf, e: Edge) { this.m = m; this.e = e; }
  on(m: MeshBuf, e: Edge, o0 = 0) { this.m = m; this.e = e; this.o0 = o0; return this; }
  paint(s: Surf, pattern = 0, k = 1) { this.col = tone(s.c, k); this.m.style = pattern; this.m.bay = this.gr; this.m.surf = s.s; this.m.col = this.col; return this; }

  v(s: number, y: number, o: number, ns: number, ny: number, no: number, k = 1, u = s, w = y) {
    const e = this.e, d = o + this.o0;
    this.m.col = k === 1 ? this.col : tone(this.col, k);
    return this.m.v(e.a[0] + e.tx * s + e.nx * d, y, e.a[1] + e.tz * s + e.nz * d, e.tx * ns + e.nx * no, ny, e.tz * ns + e.nz * no, u + this.du, w + this.dv);
  }

  quad(a: number[], b: number[], c: number[], d: number[], ds: number, dy: number, dO: number, k0 = 1, k1 = k0) {
    let nx = 0, ny = 0, nz = 0;
    const P = [a, b, c, d];
    for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) & 3]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    const flip = nx * ds + ny * dy + nz * dO < 0, sg = flip ? -1 / l : 1 / l;
    nx *= sg; ny *= sg; nz *= sg;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), pat = this.m.style < 0;
    const V = (p: number[], k: number) => pat ? this.v(p[0], p[1], p[2], nx, ny, nz, k, p[0], p[1] + p[2])
      : az >= ax && az >= ay ? this.v(p[0], p[1], p[2], nx, ny, nz, k, p[0], p[1])
      : ay >= ax ? this.v(p[0], p[1], p[2], nx, ny, nz, k, p[0], -p[2])
      : this.v(p[0], p[1], p[2], nx, ny, nz, k, p[2], p[1]);
    if (!flip) this.m.q(V(a, k0), V(b, k0), V(c, k1), V(d, k1)); else this.m.q(V(b, k0), V(a, k0), V(d, k1), V(c, k1));
  }

  front(s0: number, s1: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) {
    const a = this.v(s0, y0, o, 0, 0, 1, k0), b = this.v(s1, y0, o, 0, 0, 1, k0), c = this.v(s1, y1, o, 0, 0, 1, k1), d = this.v(s0, y1, o, 0, 0, 1, k1);
    this.m.q(a, b, c, d);
  }

  block(s0: number, s1: number, y0: number, y1: number, d: number, b = 0.012, skip = 0, back = 0) {
    const w = s1 - s0, h = y1 - y0;
    if (w < 1e-3 || h < 1e-3 || d - back < 1e-3) return;
    b = this.lite ? 0 : Math.min(b, w * 0.2, h * 0.2, (d - back) * 0.5);
    const L = skip & NO.left ? 0 : b, R = skip & NO.right ? 0 : b, B = skip & NO.bottom ? 0 : b, T = skip & NO.top ? 0 : b;
    const a0 = s0 + L, a1 = s1 - R, c0 = y0 + B, c1 = y1 - T, f = d - b, deep = Math.max(0.62, 0.86 - (d - back) * 1.2);
    this.front(a0, a1, c0, c1, d);
    const st = this.m.style; this.m.style = 0;
    if (!(skip & NO.top)) {
      this.quad([s0, y1, back], [s1, y1, back], [s1, y1, f], [s0, y1, f], 0, 1, 0, deep, 1);
      if (T) this.quad([s0, y1, f], [s1, y1, f], [a1, c1, d], [a0, c1, d], 0, 1, 1);
    }
    if (!(skip & NO.bottom)) {
      this.quad([s0, y0, back], [s1, y0, back], [s1, y0, f], [s0, y0, f], 0, -1, 0, deep * 0.8, 0.85);
      if (B) this.quad([s0, y0, f], [s1, y0, f], [a1, c0, d], [a0, c0, d], 0, -1, 1, 0.9, 0.95);
    }
    if (!(skip & NO.left)) {
      this.quad([s0, y0, back], [s0, y1, back], [s0, y1, f], [s0, y0, f], -1, 0, 0, deep, 0.95);
      if (L) this.quad([s0, y1, f], [s0, y0, f], [a0, c0, d], [a0, c1, d], -1, 0, 1, 0.97);
    }
    if (!(skip & NO.right)) {
      this.quad([s1, y0, back], [s1, y1, back], [s1, y1, f], [s1, y0, f], 1, 0, 0, deep, 0.95);
      if (R) this.quad([s1, y0, f], [s1, y1, f], [a1, c1, d], [a1, c0, d], 1, 0, 1, 0.97);
    }
    this.m.style = st;
  }

  slab(s0: number, s1: number, y0: number, y1: number, d: number, skip = 0, back = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || d - back < 1e-3) return;
    const m = this.m, t = LEAN, ti = skip & NO.top ? 0 : t, pat = m.style < 0, deep = Math.max(0.66, 0.88 - (d - back) * 1.2), l = Math.hypot(t, ti, 1);
    const lean = d - back < 0.05 ? 0.6 : 0.25, sl = Math.hypot(1, lean), o = lean / sl, q = 1 / sl;
    const f = (s: number, y: number, a: number, b: number) => this.v(s, y, d, (a * t) / l, (b * ti) / l, 1 / l);
    m.q(f(s0, y0, -1, -1), f(s1, y0, 1, -1), f(s1, y1, 1, 1), f(s0, y1, -1, 1));
    if (!(skip & NO.bottom)) m.q(this.v(s0, y0, back, 0, -q, o, deep * 0.8, s0, pat ? y0 : back), this.v(s1, y0, back, 0, -q, o, deep * 0.8, s1, pat ? y0 : back), this.v(s1, y0, d, 0, -q, o, 0.86, s1, pat ? y0 : d), this.v(s0, y0, d, 0, -q, o, 0.86, s0, pat ? y0 : d));
    if (!(skip & NO.top)) m.q(this.v(s0, y1, d, 0, q, o, 1, s0, pat ? y1 : -d), this.v(s1, y1, d, 0, q, o, 1, s1, pat ? y1 : -d), this.v(s1, y1, back, 0, q, o, deep, s1, pat ? y1 : -back), this.v(s0, y1, back, 0, q, o, deep, s0, pat ? y1 : -back));
    const st = m.style; if (pat) m.style = 0;
    if (!(skip & NO.left)) m.q(this.v(s0, y0, back, -q, 0, o, deep, back, y0), this.v(s0, y0, d, -q, 0, o, 0.95, d, y0), this.v(s0, y1, d, -q, 0, o, 0.95, d, y1), this.v(s0, y1, back, -q, 0, o, deep, back, y1));
    if (!(skip & NO.right)) m.q(this.v(s1, y0, d, q, 0, o, 0.95, -d, y0), this.v(s1, y0, back, q, 0, o, deep, -back, y0), this.v(s1, y1, back, q, 0, o, deep, -back, y1), this.v(s1, y1, d, q, 0, o, 0.95, -d, y1));
    m.style = st;
  }

  prism(p: Q2[], d: number, b = 0.01, back = 0, skipSide?: (i: number) => boolean) {
    const n = p.length;
    if (n < 3) return;
    let area = 0, cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { const A = p[i], B = p[(i + 1) % n]; area += A[0] * B[1] - B[0] * A[1]; cx += A[0] / n; cy += A[1] / n; }
    if (Math.abs(area) < 1e-7) return;
    if (area < 0) { p = [...p].reverse(); const sk = skipSide; if (sk) skipSide = (i) => sk((2 * n - 2 - i) % n); }
    b = this.lite ? 0 : Math.min(b, (d - back) * 0.5);
    const inset = b ? p.map((A): Q2 => { const dx = cx - A[0], dy = cy - A[1], l = Math.hypot(dx, dy) || 1, t = Math.min(0.3, (b * 1.3) / l); return [A[0] + dx * t, A[1] + dy * t]; }) : p;
    const i0 = this.m.nv;
    for (const [s, y] of inset) this.v(s, y, d, 0, 0, 1);
    for (let i = 1; i < n - 1; i++) this.m.tri(i0, i0 + i, i0 + i + 1);
    const f = d - b;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = p[i], B = p[j], os = B[1] - A[1], oy = A[0] - B[0];
      if (skipSide?.(i)) continue;
      this.quad([A[0], A[1], back], [B[0], B[1], back], [B[0], B[1], f], [A[0], A[1], f], os, oy, 0, 0.74, oy < 0 ? 0.9 : 0.97);
      if (b) this.quad([A[0], A[1], f], [B[0], B[1], f], [inset[j][0], inset[j][1], d], [inset[i][0], inset[i][1], d], os / (Math.hypot(os, oy) || 1), oy / (Math.hypot(os, oy) || 1), 1, 0.97);
    }
  }

  sweep(path: Q2[], prof: Q2[], ends = true, closed = false, shadeK = 0.78) {
    if (path.length < 2) return;
    path = path.filter((q, i) => !i || Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]) > 1e-4);
    const n = path.length;
    if (n < 2) return;
    const N: Q2[] = [];
    const nrm = (a: Q2, b: Q2): Q2 => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
    const seg: Q2[] = [];
    for (let i = 0; i < n - 1; i++) seg.push(nrm(path[i], path[i + 1]));
    const dist = [0];
    for (let i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    for (let i = 0; i < n; i++) {
      const A = i > 0 ? seg[i - 1] : closed ? seg[n - 2] : seg[0], B = i < n - 1 ? seg[i] : closed ? seg[0] : seg[n - 2];
      const x = A[0] + B[0], y = A[1] + B[1], l = Math.hypot(x, y) || 1, k = Math.min(2.5, 1 / Math.max(0.3, (x * A[0] + y * A[1]) / l));
      N.push([(x / l) * k, (y / l) * k]);
    }
    let top = 1e-3;
    for (const q of prof) top = Math.max(top, q[1]);
    const at = (i: number, q: Q2) => [path[i][0] + N[i][0] * q[0], path[i][1] + N[i][1] * q[0], q[1]];
    const K = (o: number, down: number) => (shadeK + (1 - shadeK) * Math.max(0, Math.min(1, o / top))) * (1 + Math.min(0, down) * 0.1);
    const PN = profileNormals(prof, -1);
    let run = 0;
    for (let j = 0; j < prof.length - 1; j++) {
      const p = prof[j], q = prof[j + 1], da = q[0] - p[0], dO = q[1] - p[1], l = Math.hypot(da, dO);
      if (l < 1e-6) continue;
      const [[fa, fo], [fb, fp]] = PN[j];
      let prev = -1;
      for (let i = 0; i < n - 1; i++) {
        const smoothIn = i > 0 && seg[i - 1][0] * seg[i][0] + seg[i - 1][1] * seg[i][1] > 0.8;
        const smoothOut = i < n - 2 && seg[i][0] * seg[i + 1][0] + seg[i][1] * seg[i + 1][1] > 0.8;
        const row = (r: number, sm: boolean) => {
          let g = sm ? N[r] : seg[i]; const gl = Math.hypot(g[0], g[1]) || 1; g = [g[0] / gl, g[1] / gl];
          const A = at(r, p), B = at(r, q);
          const v0 = this.v(A[0], A[1], A[2], g[0] * fa, g[1] * fa, fo, K(p[1], g[1] * fa), dist[r], run);
          this.v(B[0], B[1], B[2], g[0] * fb, g[1] * fb, fp, K(q[1], g[1] * fb), dist[r], run + l);
          return v0;
        };
        const r0 = smoothIn ? prev : row(i, false), r1 = row(i + 1, smoothOut);
        this.m.q(r0, r1, r1 + 1, r0 + 1);
        prev = r1;
      }
      run += l;
    }
    if (ends && !closed && prof.length >= 3) {
      this.capPoly(prof.map((q) => at(0, q)), seg[0][1] * -1, seg[0][0]);
      this.capPoly(prof.map((q) => at(n - 1, q)), seg[n - 2][1], -seg[n - 2][0]);
    }
  }

  capPoly(P: number[][], ds: number, dy: number) {
    for (let i = 1; i < P.length - 1; i++) {
      const A = P[0], B = P[i], C = P[i + 1];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz;
      if (cx * ds + cy * dy === 0) continue;
      const a = this.v(A[0], A[1], A[2], ds, dy, 0, 0.88, A[2], A[1]);
      const bb = this.v(B[0], B[1], B[2], ds, dy, 0, 0.9, B[2], B[1]), c = this.v(C[0], C[1], C[2], ds, dy, 0, 0.9, C[2], C[1]);
      if (cx * ds + cy * dy > 0) this.m.tri(a, bb, c); else this.m.tri(a, c, bb);
    }
  }

  run(s0: number, s1: number, prof: Q2[], ends = 3) {
    if (s1 - s0 < 0.01) return;
    let top = 1e-3, acc = 0;
    for (const q of prof) top = Math.max(top, q[0]);
    const pat = this.m.style < 0, PN = profileNormals(prof);
    for (let j = 0; j < prof.length - 1; j++) {
      const [o0, y0] = prof[j], [o1, y1] = prof[j + 1], l = Math.hypot(o1 - o0, y1 - y0);
      if (l < 1e-6) continue;
      const ny = -(o1 - o0) / l, dim = 1 + Math.min(0, ny) * 0.12, [A, B] = PN[j];
      const k0 = (0.78 + 0.22 * Math.max(0, o0 / top)) * dim, k1 = (0.78 + 0.22 * Math.max(0, o1 / top)) * dim;
      const flat = !pat && Math.abs(ny) > 0.7, w0 = pat ? y0 + acc : flat ? -o0 * Math.sign(ny) : y0, w1 = pat ? w0 + l : flat ? -o1 * Math.sign(ny) : y1;
      this.m.q(this.v(s0, y0, o0, 0, A[1], A[0], k0, s0, w0), this.v(s1, y0, o0, 0, A[1], A[0], k0, s1, w0), this.v(s1, y1, o1, 0, B[1], B[0], k1, s1, w1), this.v(s0, y1, o1, 0, B[1], B[0], k1, s0, w1));
      acc += l;
    }
    if (!ends) return;
    const st = this.m.style; this.m.style = 0;
    if (prof.length === 4) {
      const [[, ya], [oa], [, yb], [, yc]] = prof;
      if (ends & 1) this.m.q(this.v(s0, ya, 0, -1, 0, 0, 0.88, 0, ya), this.v(s0, ya, oa, -1, 0, 0, 0.92, oa, ya), this.v(s0, yb, oa, -1, 0, 0, 0.92, oa, yb), this.v(s0, yc, 0, -1, 0, 0, 0.88, 0, yc));
      if (ends & 2) this.m.q(this.v(s1, ya, oa, 1, 0, 0, 0.92, -oa, ya), this.v(s1, ya, 0, 1, 0, 0, 0.88, 0, ya), this.v(s1, yc, 0, 1, 0, 0, 0.88, 0, yc), this.v(s1, yb, oa, 1, 0, 0, 0.92, -oa, yb));
      this.m.style = st;
      return;
    }
    const P = (s: number) => prof.map(([o, y]) => [s, y, o]);
    if (ends & 1) this.capPoly(P(s0), -1, 0);
    if (ends & 2) this.capPoly(P(s1), 1, 0);
    this.m.style = st;
  }

  bracket(s0: number, s1: number, side: Q2[]) {
    const n = side.length;
    let acc = 0;
    for (let i = 0; i < n - 1; i++) {
      const [o0, y0] = side[i], [o1, y1] = side[i + 1], l = Math.hypot(o1 - o0, y1 - y0);
      if (l < 1e-6) continue;
      const no = -(y1 - y0) / l, ny = (o1 - o0) / l, k = ny < -0.3 ? 0.84 : 1;
      this.m.q(this.v(s0, y1, o1, 0, ny, no, k, s0, acc + l), this.v(s1, y1, o1, 0, ny, no, k, s1, acc + l), this.v(s1, y0, o0, 0, ny, no, k, s1, acc), this.v(s0, y0, o0, 0, ny, no, k, s0, acc));
      acc += l;
    }
    let hi = -Infinity, far = 0;
    for (const [o, y] of side) { hi = Math.max(hi, y); far = Math.max(far, o); }
    const st = this.m.style; this.m.style = 0;
    for (const [s, dir] of [[s0, -1], [s1, 1]]) {
      const piv = this.v(s, hi, 0, dir, 0, 0, 0.78, 0, hi);
      const first = this.m.nv;
      for (const [o, y] of side) this.v(s, y, o, dir, 0, 0, 0.8 + 0.18 * (o / (far || 1)), o, y);
      for (let i = 0; i < n - 1; i++) {
        const [a0, b0] = side[i], [a1, b1] = side[i + 1], cr = a0 * (b1 - hi) - (b0 - hi) * a1;
        if ((cr < 0) === (dir > 0)) this.m.tri(piv, first + i, first + i + 1); else this.m.tri(piv, first + i + 1, first + i);
      }
    }
    this.m.style = st;
  }

  boss(s: number, y: number, prof: Q2[], n = 16, petals = 0) {
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, o0] = prof[j], [r1, o1] = prof[j + 1], l = Math.hypot(r1 - r0, o1 - o0) || 1, fr = (o1 - o0) / l, fo = (r0 - r1) / l, i0 = this.m.nv;
      const wob = (t: number, r: number) => (petals && j > 1 ? r * (1 + 0.16 * Math.cos(t * petals)) : r);
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), A = wob(t, r0), B = wob(t, r1);
        const k = petals && j > 1 ? 0.9 + 0.1 * Math.cos(t * petals) : j ? 0.95 : 0.8;
        this.v(s + c * A, y + sn * A, o0, c * fr, sn * fr, fo, k);
        this.v(s + c * B, y + sn * B, o1, c * fr, sn * fr, fo, k);
      }
      for (let i = 0; i < n; i++) this.m.q(i0 + i * 2, i0 + i * 2 + 2, i0 + i * 2 + 3, i0 + i * 2 + 1);
    }
  }
}

export function lathe(m: MeshBuf, x: number, z: number, prof: Q2[], n: number, col: number, shadeAt?: (y: number, r: number) => number, a0 = 0, a1 = Math.PI * 2, flute = 0) {
  const N = flute ? flute * 4 : n;
  let acc = prof[0][1];
  const segN = prof.slice(1).map((q, i): Q2 => { const dr = q[0] - prof[i][0], dy = q[1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
  const mix = (A: Q2, B: Q2 | undefined): Q2 => { if (!B || A[0] * B[0] + A[1] * B[1] < 0.75) return A; const u = A[0] + B[0], v = A[1] + B[1], l = Math.hypot(u, v) || 1; return [u / l, v / l]; };
  const pat = m.style < 0;
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], l = Math.hypot(r1 - r0, y1 - y0);
    if (l < 1e-6) continue;
    const A = mix(segN[j], segN[j - 1]), B = mix(segN[j], segN[j + 1]);
    const k0 = shadeAt ? shadeAt(y0, r0) : 1, k1 = shadeAt ? shadeAt(y1, r1) : 1, i0 = m.nv, circ = Math.max(r0, r1, prof[0][0]);
    for (let i = 0; i <= N; i++) {
      const t = a0 + ((a1 - a0) * i) / N, c = Math.cos(t), s = -Math.sin(t);
      let f = 1, tw = 0, dk = 1;
      if (flute) { const ph = i & 3; f = ph === 2 ? 0.9 : 1; tw = ph === 1 ? 0.5 : ph === 3 ? -0.5 : 0; dk = ph === 2 ? 0.82 : 1; }
      const g = (R: number, y: number, nr: Q2, k: number, w: number) => {
        m.col = tone(col, k * dk * (nr[1] < -0.3 ? 0.88 : 1));
        const hx = c + s * tw, hz = s - c * tw, hl = (1 / Math.hypot(hx, hz)) * nr[0];
        m.v(x + c * R * f, y, z + s * R * f, hx * hl, nr[1], hz * hl, pat ? y : t * circ, pat ? t * circ : w);
      };
      g(r0, y0, A, k0, acc); g(r1, y1, B, k1, acc + l);
    }
    for (let i = 0; i < N; i++) m.q(i0 + i * 2, i0 + i * 2 + 2, i0 + i * 2 + 3, i0 + i * 2 + 1);
    acc += l;
  }
  m.col = col;
}

export function slabBox(m: MeshBuf, x: number, y0: number, z: number, w: number, h: number, d: number, ux: number, uz: number, b = 0.015, bottom = true, top = true) {
  const vx = -uz, vz = ux, hw = w / 2, hd = d / 2, y1 = y0 + h;
  b = Math.min(b, hw * 0.3, hd * 0.3, h * 0.3);
  const ring = (k: number, y: number, c = b) => {
    const W = hw - k, D = hd - k;
    return ([[-W + c, D], [W - c, D], [W, D - c], [W, -D + c], [W - c, -D], [-W + c, -D], [-W, -D + c], [-W, D - c]] as Q2[])
      .map(([a, e]): [number, number, number] => [x + ux * a + vx * e, y, z + uz * a + vz * e]);
  };
  const lo = ring(0, bottom ? y0 + b * 0.6 : y0), hi = ring(0, y1 - b), cap = ring(b, y1);
  const band = (A: typeof lo, B: typeof lo) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; m.face([A[i], A[j], B[j], B[i]]); } };
  band(lo, hi); band(hi, cap);
  if (top) m.face(cap);
  if (bottom) { const under = ring(b * 0.6, y0); band(under, lo); m.face([...under].reverse()); }
}



export type Manner = 'classic' | 'gothic' | 'plain' | 'brick';
export function courseProfile(kind: Manner, yc: number, h: number, o: number): Q2[] {
  const a = yc - h / 2, b = yc + h / 2, wash = Math.min(0.04, o * 0.4);
  switch (kind) {
    case 'gothic': return [[0, a], [o * 0.45, a], [o, a + h * 0.35], [o, a + h * 0.72], [0, b + wash]];
    case 'plain': return [[0, a], [o * 0.9, a], [o, a + Math.min(0.012, h * 0.12)], [o, b - 0.012], [o * 0.9, b + 0.002], [0, b + wash * 0.5]];
    case 'brick': return [[0, a], [o * 0.6, a], [o, a + h * 0.25], [o, b - h * 0.08], [0, b + wash * 0.5]];
    case 'classic': return h > 0.22
      ? [[0, a], [o * 0.45, a], [o * 0.5, a + h * 0.14], [o * 0.92, a + h * 0.36], [o, a + h * 0.4], [o, b - h * 0.16], [o * 1.08, b - h * 0.12], [o * 1.08, b], [0, b + wash * 0.8]]
      : [[0, a], [o * 0.55, a], [o, a + h * 0.28], [o, b - 0.012], [o * 0.9, b], [0, b + wash * 0.6]];
    default: { const never: never = kind; return never; }
  }
}

export function casingProfile(w: number, d: number, lite: boolean, back = 0): Q2[] {
  return lite ? [[0, back], [0, d * 0.7], [w, d], [w, 0]]
    : [[0, back], [0, d * 0.5], [w * 0.1, d * 0.62], [w * 0.6, d * 0.7], [w * 0.8, d], [w * 0.95, d], [w, d * 0.8], [w, 0]];
}

export function hoodProfile(w: number, d: number, lite: boolean, back = 0): Q2[] {
  return lite ? [[0, back], [0, d], [w, d * 0.5], [w, 0]] : [[0, back], [0, d * 0.8], [w * 0.2, d], [w * 0.55, d], [w, d * 0.45], [w, 0]];
}

export function sillProfile(y: number, t: number, d: number, lite: boolean): Q2[] {
  return lite ? [[0, y - t], [d, y - t], [d, y - 0.015], [0, y + 0.012]]
    : [[0, y - t], [d - 0.01, y - t], [d, y - t + 0.01], [d, y - 0.022], [d - 0.012, y - 0.01], [0, y + 0.014]];
}

export function scroll(y: number, d: number, h: number, base = 0): Q2[] {
  const P = (u: number, v: number): Q2 => [base + u * d, y - v * h];
  return [P(1, 0), P(1, 0.16), P(0.86, 0.3), P(0.64, 0.38), P(0.5, 0.54), P(0.44, 0.78), P(0.32, 0.94), P(0, 1)];
}

export function modillion(y: number, d: number, h: number, base = 0): Q2[] {
  const P = (u: number, v: number): Q2 => [base + u * d, y - v * h];
  return [P(1, 0), P(1, 0.35), P(0.88, 0.6), P(0.55, 0.68), P(0.28, 0.95), P(0, 1)];
}
