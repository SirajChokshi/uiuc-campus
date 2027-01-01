import { MeshBuf, SURF, shade, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { Brush, MAT } from './mf-parts-core.ts';
import type { KitWall } from './mf-site-kit.ts';

export type P2 = [number, number];
export type P3 = [number, number, number];

export interface CraftOpts {
  surf?: Surf;
  o?: number;
  over?: boolean;
}

export interface RawWall { readonly craft: true; k: MassSite; e: Edge; base: number; trim: Surf; finish: Surf }
export type Target = KitWall | RawWall;

export const onEdge = (k: MassSite, e: Edge, base = 0, trim: Surf = MAT.stone, finish: Surf = trim): RawWall => ({ craft: true, k, e, base, trim, finish });

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export const curve = (n: number, f: (t: number, i: number) => P2): P2[] => { const p: P2[] = []; for (let i = 0; i <= n; i++) p.push(f(i / n, i)); return p; };
export const oval = (x: number, y: number, rx: number, ry: number, n: number, turn = 0): P2[] => Array.from({ length: n }, (_, i): P2 => { const a = turn + (i / n) * TAU; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
export function spline(c: P2[], per = 4): P2[] {
  const out: P2[] = [], n = c.length;
  for (let i = 0; i < n - 1; i++) {
    const a = c[Math.max(0, i - 1)], b = c[i], d = c[i + 1], e = c[Math.min(n - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const f = (k: number) => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t2 + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(c[n - 1]);
  return out;
}
export const spiral = (x: number, y: number, r: number, a: number, dir: number, turns: number, n: number, end = 0.22): P2[] =>
  curve(n, (t) => { const q = a + dir * t * turns * TAU, k = r * mix(1, end, t); return [x + Math.cos(q) * k, y + Math.sin(q) * k]; });

const area2 = (p: P2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
export const ccw = (p: P2[]) => (area2(p) < 0 ? [...p].reverse() : p);

export function shrink(P: P2[], d: number): P2[] {
  const n = P.length;
  return P.map((p, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n];
    let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    const l = Math.hypot(ux, uy) || 1, m = Math.hypot(vx, vy) || 1;
    ux /= l; uy /= l; vx /= m; vy /= m;
    const k = d / Math.max(0.5, 1 + ux * vx + uy * vy);
    return [p[0] - (uy + vy) * k, p[1] + (ux + vx) * k];
  });
}

const LOCAL: Edge = { a: [0, 0], b: [1, 0], len: 1, tx: 1, tz: 0, nx: 0, nz: 1 };

export class Chisel extends Brush {
  lv = 0;
  main: Surf = MAT.stone;
  private X = 0; private Y = 0; private C = 1; private S = 0; private F = 1; private Z = 0;

  constructor() { super(); this.on(new MeshBuf(4096), LOCAL); }

  begin(q: number, main: Surf) {
    this.m.nv = this.m.ni = 0; this.lv = q; this.main = main;
    this.lod = Math.max(0, q - 1); this.hi = q < 2; this.close = q === 0;
    this.place(0, 0); this.tone(1);
    return this;
  }
  pick<V>(close: V, shell: V, mid: V, far: V = mid): V { return this.lv === 0 ? close : this.lv === 1 ? shell : this.lv === 2 ? mid : far; }
  tone(k: number, s: Surf = this.main) { this.m.col = k === 1 ? s.c : shade(s.c, k); this.m.surf = s.s; this.m.style = 0; this.m.bay = 0; return this; }
  place(x: number, y: number, a = 0, flip = 1, z = 0) { this.X = x; this.Y = y; this.C = Math.cos(a); this.S = Math.sin(a); this.F = flip; this.Z = z; return this; }
  within(x: number, y: number, a: number, flip: number, f: () => void, z = 0) {
    const { X, Y, C, S, F, Z } = this;
    this.X = X + C * x * F - S * y; this.Y = Y + S * x * F + C * y;
    const c = Math.cos(a * F), s = Math.sin(a * F);
    this.C = C * c - S * s; this.S = S * c + C * s; this.F = F * flip; this.Z = Z + z;
    f();
    this.X = X; this.Y = Y; this.C = C; this.S = S; this.F = F; this.Z = Z;
  }

  override v(x: number, y: number, z: number, nx: number, ny: number, nz: number, ao = 1, u?: number, w?: number) {
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, k = (0.5 + 0.5 * clamp(ao, 0, 1)) / l;
    x *= this.F; nx *= this.F * k; ny *= k; nz *= k;
    const X = this.X + this.C * x - this.S * y, Y = this.Y + this.S * x + this.C * y;
    const NX = this.C * nx - this.S * ny, NY = this.S * nx + this.C * ny;
    if (u === undefined) {
      const a = Math.abs(NX), b = Math.abs(NY), c = Math.abs(nz);
      if (c >= a && c >= b) { u = X; w = Y; } else if (a >= b) { u = NX > 0 ? X - z : X + z; w = Y; } else { u = X; w = NY > 0 ? Y - z : Y + z; }
    }
    return this.m.v(X, Y, z + this.Z, NX, NY, nz, u, w!);
  }
  t3(a: number, b: number, c: number) { if (this.F > 0) this.m.tri(a, b, c); else this.m.tri(a, c, b); }
  t4(a: number, b: number, c: number, d: number) { this.t3(a, b, c); this.t3(a, c, d); }

  facet(a: P3, b: P3, c: P3, d?: P3, k0 = 1, k1 = k0) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], e = d ?? c, f = d ? d : a;
    const vx = d ? f[0] - b[0] : c[0] - b[0], vy = d ? f[1] - b[1] : c[1] - b[1], vz = d ? f[2] - b[2] : c[2] - b[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, k0);
    this.v(b[0], b[1], b[2], nx, ny, nz, k0); this.v(c[0], c[1], c[2], nx, ny, nz, k1);
    if (d) { this.v(e[0], e[1], e[2], nx, ny, nz, k1); this.t4(i, i + 1, i + 2, i + 3); } else this.t3(i, i + 1, i + 2);
  }

  fill(P: P2[], z: number, ao = 1) {
    const n = P.length;
    let convex = true;
    for (let i = 0; i < n && convex; i++) { const a = P[i], b = P[(i + 1) % n], c = P[(i + 2) % n]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) convex = false; }
    if (!convex) {
      const i0 = this.m.ni;
      this.sheet(P, z, 1, ao);
      if (this.F < 0) for (let i = i0; i < this.m.ni; i += 3) { const t = this.m.idx[i + 1]; this.m.idx[i + 1] = this.m.idx[i + 2]; this.m.idx[i + 2] = t; }
      return;
    }
    const i0 = this.m.nv;
    for (const p of P) this.v(p[0], p[1], z, 0, 0, 1, ao);
    for (let i = 1; i < n - 1; i++) this.t3(i0, i0 + i, i0 + i + 1);
  }

  band(A: P2[], za: number, B: P2[], zb: number, k0 = 1, k1 = k0, closed = true, smooth = true) {
    const n = A.length, m = closed ? n : n - 1, N: P3[] = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, dx = A[j][0] - A[i][0] + B[j][0] - B[i][0], dy = A[j][1] - A[i][1] + B[j][1] - B[i][1];
      const ex = B[i][0] - A[i][0] + B[j][0] - A[j][0], ey = B[i][1] - A[i][1] + B[j][1] - A[j][1], ez = 2 * (zb - za);
      const x = dy * ez, y = -dx * ez, z = dx * ey - dy * ex, l = Math.hypot(x, y, z) || 1;
      N.push([x / l, y / l, z / l]);
    }
    const at = (i: number, j: number): P3 => {
      const a = N[i]; if (!smooth) return a;
      const b = N[closed ? (j + m) % m : j];
      return b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.8 ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : a;
    };
    let prev = -1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, a = at(i, i - 1), b = at(i, i + 1);
      const s = prev >= 0 && a !== N[i] ? prev : (this.v(A[i][0], A[i][1], za, a[0], a[1], a[2], k0), this.m.nv - 1);
      if (s !== prev || a === N[i]) this.v(B[i][0], B[i][1], zb, a[0], a[1], a[2], k1);
      const e = this.v(A[j][0], A[j][1], za, b[0], b[1], b[2], k0);
      this.v(B[j][0], B[j][1], zb, b[0], b[1], b[2], k1);
      this.t4(s, e, e + 1, s + 1);
      prev = b !== N[i] ? e : -1;
    }
  }

  cut(pts: P2[], z0: number, z1: number, arris = 0.006, smooth = false, ao = 1) {
    const P = ccw(pts);
    if (this.lv > 2 || (this.lv === 2 && z1 - z0 < 0.08)) { this.fill(P, Math.max(z1, z0 + 0.01), ao); return; }
    if (this.lv === 0 && arris > 0 && z1 - z0 > arris * 2) {
      const I = shrink(P, arris);
      this.band(P, z0, P, z1 - arris, ao * 0.6, ao * 0.9, true, smooth);
      this.band(P, z1 - arris, I, z1, ao, ao, true, smooth);
      this.fill(I, z1, ao);
      return;
    }
    this.band(P, z0, P, z1, ao * 0.6, ao * 0.9, true, smooth);
    this.fill(P, z1, ao);
  }
  rect(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, arris = 0.006, ao = 1) {
    if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3) this.cut([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, arris, false, ao);
  }

  mould(P: P2[], sec: P2[], closed = true, smooth = true, ao = 1) {
    let A = sec[0][0] ? shrink(P, sec[0][0]) : P;
    const top = Math.max(...sec.map((s) => s[1])) || 1;
    for (let i = 1; i < sec.length; i++) {
      const B = shrink(P, sec[i][0]);
      this.band(A, sec[i - 1][1], B, sec[i][1], ao * (0.55 + 0.45 * clamp(sec[i - 1][1] / top, 0, 1)), ao * (0.55 + 0.45 * clamp(sec[i][1] / top, 0, 1)), closed, smooth);
      A = B;
    }
    return A;
  }

  boss(x: number, y: number, rx: number, ry: number, prof: P2[], n = 16, soft = false) {
    const top = Math.max(1e-3, ...prof.map((p) => p[1]));
    const ring = (r: number, z: number, nr: number, nz: number) => {
      const i0 = this.m.nv, ao = 0.6 + 0.4 * clamp(z / top, 0, 1);
      for (let j = 0; j < n; j++) { const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a); this.v(x + c * rx * r, y + s * ry * r, z, c * nr, s * nr, nz, ao); }
      return i0;
    };
    const nrm = (i: number): P2 => { const a = prof[i], b = prof[i + 1], dr = (a[0] - b[0]) * rx, dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1; return [dz / l, dr / l]; };
    const avg = (i: number): P2 => { const a = nrm(Math.max(0, i - 1)), b = nrm(Math.min(prof.length - 2, i)); return [a[0] + b[0], a[1] + b[1]]; };
    let prev = -1;
    for (let i = 0; i + 1 < prof.length; i++) {
      const A = soft ? avg(i) : nrm(i), B = soft ? avg(i + 1) : A;
      const a = soft && prev >= 0 ? prev : ring(prof[i][0], prof[i][1], A[0], A[1]);
      if (prof[i + 1][0] <= 1e-4) {
        const c = this.v(x, y, prof[i + 1][1], 0, 0, 1, 0.6 + 0.4 * clamp(prof[i + 1][1] / top, 0, 1));
        for (let j = 0; j < n; j++) this.t3(a + j, a + ((j + 1) % n), c);
        return;
      }
      const b = ring(prof[i + 1][0], prof[i + 1][1], B[0], B[1]);
      for (let j = 0; j < n; j++) { const k = (j + 1) % n; this.t4(a + j, a + k, b + k, b + j); }
      prev = b;
    }
  }

  strap(P: P2[], z: number, w: (t: number) => number, h: (t: number) => number, ridge = false, caps = false) {
    const n = P.length;
    if (n < 2) return;
    const L: P2[] = [], R: P2[] = [], D: P2[] = [], H: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, hw = w(i / (n - 1)) / 2;
      D.push([nx, ny]); H.push(h(i / (n - 1)));
      L.push([P[i][0] + nx * hw, P[i][1] + ny * hw]); R.push([P[i][0] - nx * hw, P[i][1] - ny * hw]);
    }
    const row = (E: P2[], lift: number, out: number, up: number, ao: number, inset = 0) => {
      const i0 = this.m.nv;
      for (let i = 0; i < n; i++) this.v(mix(E[i][0], P[i][0], inset), mix(E[i][1], P[i][1], inset), z + H[i] * lift, D[i][0] * out, D[i][1] * out, up, ao);
      return i0;
    };
    const join = (a: number, b: number) => { for (let i = 0; i < n - 1; i++) this.t4(a + i, a + i + 1, b + i + 1, b + i); };
    if (this.lv > 1) { join(row(R, 1, 0, 1, 1), row(L, 1, 0, 1, 1)); return; }
    if (ridge || this.lv === 1) {
      join(row(R, 0, -1, 0.55, 0.55), row(P, 1, -0.45, 1, 1));
      join(row(P, 1, 0.45, 1, 1), row(L, 0, 1, 0.55, 0.55));
      return;
    }
    join(row(R, 0, -1, 0.25, 0.5), row(R, 1, -1, 0.35, 0.85, 0.18));
    join(row(R, 1, -0.3, 1, 1, 0.18), row(L, 1, 0.3, 1, 1, 0.18));
    join(row(L, 1, 1, 0.35, 0.85, 0.18), row(L, 0, 1, 0.25, 0.5));
    if (caps) {
      const e = n - 1, I = (E: P2, p: P2, hh: number): P3 => [mix(E[0], p[0], 0.18), mix(E[1], p[1], 0.18), z + hh];
      this.facet([L[0][0], L[0][1], z], [R[0][0], R[0][1], z], I(R[0], P[0], H[0]), I(L[0], P[0], H[0]), 0.5, 0.85);
      this.facet([R[e][0], R[e][1], z], [L[e][0], L[e][1], z], I(L[e], P[e], H[e]), I(R[e], P[e], H[e]), 0.5, 0.85);
    }
  }

  leaf(x: number, y: number, z: number, a: number, len: number, w: number, h: number, bend = 0, lift = 0, full = false) {
    const c = Math.cos(a), s = Math.sin(a);
    const at = (t: number, side: number): P2 => { const o = side + bend * len * t * t; return [x + c * len * t - s * o, y + s * len * t + c * o]; };
    const T = full ? [0.28, 0.58, 0.84] : [0.5], W = full ? [0.44, 0.5, 0.3] : [0.55];
    for (const d of [-1, 1]) {
      const nx = -s * d * 0.6, ny = c * d * 0.6;
      const root = this.v(x, y, z + h * 0.3, nx, ny, 0.8, 0.6);
      let pm = root, pe = -1;
      for (let i = 0; i < T.length; i++) {
        const t = T[i], m = at(t, 0), e = at(t, d * w * W[i]), up = z + lift * t;
        const im = this.v(m[0], m[1], up + h * (1 - t * 0.3), nx * 0.5, ny * 0.5, 1, 1), ie = this.v(e[0], e[1], up + h * 0.15, nx, ny, 0.7, 0.6);
        if (pe < 0) { if (d < 0) this.t3(root, ie, im); else this.t3(root, im, ie); }
        else if (d < 0) this.t4(pe, ie, im, pm); else this.t4(pm, im, ie, pe);
        pm = im; pe = ie;
      }
      const tip = at(1, 0), it = this.v(tip[0], tip[1], z + lift + h * 0.2, nx, ny, 0.9, 0.9);
      if (d < 0) this.t3(pe, it, pm); else this.t3(pm, it, pe);
    }
  }

  bead(x: number, y: number, z: number, r: number, h = r * 0.8, n = 6) {
    const i0 = this.m.nv;
    for (let j = 0; j < n; j++) { const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a); this.v(x + c * r, y + s * r, z, c, s, 0.5, 0.6); }
    const t = this.v(x, y, z + h, 0, 0, 1, 1);
    for (let j = 0; j < n; j++) this.t3(i0 + j, i0 + ((j + 1) % n), t);
  }

  dome(P: P2[], x: number, y: number, z: number, h: number) {
    const n = P.length, i0 = this.m.nv;
    for (const p of P) this.v(p[0], p[1], z, (p[0] - x) * 2 * h * 4, (p[1] - y) * 2 * h * 4, Math.hypot(p[0] - x, p[1] - y) + 1e-6, 0.85);
    for (const p of P) this.v(mix(x, p[0], 0.6), mix(y, p[1], 0.6), z + h * 0.75, (p[0] - x) * h * 4, (p[1] - y) * h * 4, Math.hypot(p[0] - x, p[1] - y) + 1e-6, 1);
    const c = this.v(x, y, z + h, 0, 0, 1, 1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.t4(i0 + i, i0 + j, i0 + n + j, i0 + n + i); this.t3(i0 + n + i, i0 + n + j, c); }
  }

  side(pts: P2[], x0: number, x1: number, ao = 1, open = false) {
    const P = ccw(pts), n = P.length, N: P2[] = [];
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; N.push([dy / l, -dz / l]); }
    const deep = Math.max(0.01, ...P.map((p) => p[0]));
    const k = (z: number) => ao * (0.65 + 0.35 * clamp(z / Math.min(deep, 0.3), 0, 1));
    const sm = (i: number, j: number): P2 => { const a = N[i], b = N[(j + n) % n]; return a[0] * b[0] + a[1] * b[1] > 0.82 ? [a[0] + b[0], a[1] + b[1]] : a; };
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (!open && a[0] <= 0.001 && b[0] <= 0.001) continue;
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-5) continue;
      const A = sm(i, i - 1), B = sm(i, i + 1), u = N[i][1] < -0.3 ? 0.85 : 1;
      const v0 = this.v(x0, a[1], a[0], 0, A[1], A[0], k(a[0]) * u);
      this.v(x1, a[1], a[0], 0, A[1], A[0], k(a[0]) * u);
      this.v(x1, b[1], b[0], 0, B[1], B[0], k(b[0]) * u);
      this.v(x0, b[1], b[0], 0, B[1], B[0], k(b[0]) * u);
      this.t4(v0, v0 + 1, v0 + 2, v0 + 3);
    }
    for (const [x, d] of [[x0, -1], [x1, 1]]) {
      const v0 = this.m.nv;
      this.fill(P, 0, ao * 0.9);
      this.m.room(this.m.nv + 1, this.m.ni);
      const f = this.m.f;
      for (let i = 0; i < n; i++) {
        const j = this.v(x, P[i][1], P[i][0], d, 0, 0, ao * 0.9);
        f.copyWithin((v0 + i) * 10, j * 10, j * 10 + 10);
        this.m.nv--;
      }
      if (d > 0) for (let i = this.m.ni - 3; i >= 0 && this.m.idx[i] >= v0; i -= 3) { const t = this.m.idx[i + 1]; this.m.idx[i + 1] = this.m.idx[i + 2]; this.m.idx[i + 2] = t; }
    }
  }
}


interface Stamp { f: Float32Array; c: Uint8Array; idx: Uint32Array }
const stamps = new Map<string, Stamp>();
const chisel = new Chisel();

const val = (v: unknown): string => (v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 500)) : v && typeof v === 'object' ? JSON.stringify(v) : String(v));

const isRaw = (w: Target): w is RawWall => (w as RawWall).craft === true;
export const hookOf = (w: Target): MassSite => (isRaw(w) ? w.k : w.kit);
export const trimOf = (w: Target, o?: CraftOpts): Surf => o?.surf ?? w.trim;
export function levelOf(w: Target) { const k = hookOf(w); return k.lod > 0 ? Math.min(3, k.lod + 1) : !k.fine ? 2 : k.close !== false ? 0 : 1; }

export function carved(s: Surf): Surf { return s.s === SURF.stone || s.s === SURF.sandstone ? { c: s.c, s: SURF.dressed } : s; }

export function piece(w: Target, name: string, s: number, y: number, half: [number, number, number, number, number], o: CraftOpts | undefined, surf: Surf, draw: (g: Chisel) => void, turn = 0, far = false): boolean {
  const k = hookOf(w);
  if (k.col) return false;
  const q = levelOf(w);
  if (q === 3 && !far) return false;
  if (!(half[1] - half[0] > 0.005 && half[3] - half[2] > 0.005)) return false;
  const off = o?.o ?? 0, e = isRaw(w) ? w.e : w.raw.e;
  const put = (m: MeshBuf, base: number) => {
    let key = `${q}${name}|${surf.c}.${surf.s}`;
    if (o) for (const p in o) if (p !== 'o' && p !== 'over' && p !== 'surf') key += `|${p}=${val((o as Record<string, unknown>)[p])}`;
    let st = stamps.get(key);
    if (!st) {
      const g = chisel.begin(q, surf);
      draw(g);
      st = { f: g.m.f.slice(0, g.m.nv * 10), c: g.m.c.slice(0, g.m.nv * 4), idx: g.m.idx.slice(0, g.m.ni) };
      if (stamps.size > 300) stamps.clear();
      stamps.set(key, st);
    }
    const v0 = m.nv, i0 = m.ni, nv = st.c.length / 4, src = st.f;
    m.room(v0 + nv, i0 + st.idx.length);
    const f = m.f, C = Math.cos(turn), S = Math.sin(turn), x0 = e.a[0] + e.tx * s + e.nx * off, z0 = e.a[1] + e.tz * s + e.nz * off, y0 = y + base;
    for (let i = 0, j = v0 * 10; i < src.length; i += 10, j += 10) {
      const a = C * src[i] - S * src[i + 1], b = S * src[i] + C * src[i + 1], c = src[i + 2];
      const p = C * src[i + 3] - S * src[i + 4], r = src[i + 5];
      f[j] = x0 + e.tx * a + e.nx * c; f[j + 1] = y0 + b; f[j + 2] = z0 + e.tz * a + e.nz * c;
      f[j + 3] = e.tx * p + e.nx * r; f[j + 4] = S * src[i + 3] + C * src[i + 4]; f[j + 5] = e.tz * p + e.nz * r;
      f[j + 6] = src[i + 6] + s; f[j + 7] = src[i + 7] + y0; f[j + 8] = 0; f[j + 9] = 0;
    }
    m.c.set(st.c, v0 * 4);
    for (let i = 0; i < st.idx.length; i++) m.idx[i0 + i] = st.idx[i] + v0;
    if (e.tx * e.nz - e.tz * e.nx < 0) for (let i = i0; i < i0 + st.idx.length; i += 3) { const t = m.idx[i + 1]; m.idx[i + 1] = m.idx[i + 2]; m.idx[i + 2] = t; }
    m.nv = v0 + nv; m.ni = i0 + st.idx.length;
  };
  if (isRaw(w)) { put(k.m, w.base); return true; }
  const C = Math.cos(turn), S = Math.sin(turn);
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (const x of [half[0], half[1]]) for (const v of [half[2], half[3]]) { const X = C * x - S * v, Y = S * x + C * v; a = Math.min(a, X); b = Math.max(b, X); c = Math.min(c, Y); d = Math.max(d, Y); }
  return w.custom(s + a, s + b, y + c, y + d, off, off + Math.max(0.01, half[4]), { over: o?.over }, put);
}
export const dims = (...v: number[]) => v.map((x) => Math.round(x * 500)).join(',');
