import { SURF, mixc, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import type { KitWall } from './mf-site-kit.ts';

export type P2 = [number, number];
export type V = P3;

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const blend = (a: Surf, c: number, t: number): Surf => ({ c: mixc(a.c, c, t), s: a.s });

export const FINISH = {
  iron: paint(0x232426, SURF.metal), bronze: paint(0x3b3028, SURF.metal), steel: paint(0x9da1a4, SURF.metal),
  aluminium: paint(0xb4b7b8, SURF.metal), brass: paint(0xb08d4a, SURF.metal), white: paint(0xe4e1d8),
  green: paint(0x2f4a3a, SURF.metal), teak: paint(0x8a6444), cedar: paint(0x9a6a48),
  concrete: paint(0xa8a49b, SURF.concrete),
};

export interface Source { m: MeshBuf; lod: number; close?: boolean; fine?: boolean; col?: MeshBuf | null; model?: { base: number } }
export interface FaceLike { e: Edge; base: number; s(t: number): number }

export class Frame {
  readonly m: MeshBuf; readonly e: Edge; readonly base: number; readonly lod: number; readonly close: boolean; readonly col: boolean;
  constructor(m: MeshBuf, e: Edge, base: number, lod: number, close: boolean, col: boolean) {
    this.m = m; this.e = e; this.base = base; this.lod = lod; this.close = close; this.col = col;
  }
}
export type Host = KitWall | Frame | Source;

const WORLD: Edge = { a: [0, 0], b: [1, 0], len: 1, tx: 1, tz: 0, nx: 0, nz: 1 };

export function frame(src: Source, on?: Edge | FaceLike, opt: { base?: number; solid?: boolean } = {}): Frame {
  const col = !!src.col || !!opt.solid, lod = col ? 0 : src.lod > 0 ? Math.min(2, src.lod) : src.fine === false ? 1 : 0;
  let e = WORLD, base = 0;
  if (on && 's' in on) {
    const f = on.e, s0 = on.s(0), k = on.s(1) - s0, a: P2 = [f.a[0] + f.tx * s0, f.a[1] + f.tz * s0];
    e = { a, b: [a[0] + f.tx * k, a[1] + f.tz * k], len: 1, tx: f.tx * k, tz: f.tz * k, nx: f.nx, nz: f.nz };
    base = on.base;
  } else if (on) { e = on; base = src.model?.base ?? 0; }
  return new Frame(src.col ?? src.m, e, opt.base ?? base, lod, lod === 0 && !col && src.close !== false, col);
}

const hostFrame = (h: Host): Frame => (h instanceof Frame ? h : 'raw' in h ? frame(h.kit, h.raw.e) : frame(h));

export interface Common {
    surf?: Surf;
    solid?: boolean;
    over?: boolean;
}

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const up = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const flat = (a: V, b: V) => Math.hypot(b[0] - a[0], b[2] - a[2]);

export function rng(seed: number) {
  let s = (Math.imul(Math.floor(seed * 1000) ^ 0x9e3779b9, 2654435761) >>> 0) || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  next(); next();
  return next;
}

export function bend(path: V[], r: number, n = 3): V[] {
  if (path.length < 3 || r <= 0) return path;
  const out: V[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i], c = path[i + 1], la = len(sub(a, b)), lc = len(sub(c, b));
    if (la < 1e-5 || lc < 1e-5) continue;
    const d = Math.min(r, la * 0.45, lc * 0.45), p = mix(b, a, d / la), q = mix(b, c, d / lc);
    if (dot(unit(sub(b, a)), unit(sub(c, b))) > 0.995 || (la < r * 0.7 && lc < r * 0.7)) { out.push(b); continue; }
    for (let j = 0; j <= n; j++) { const t = j / n; out.push(mix(mix(p, b, t), mix(b, q, t), t)); }
  }
  out.push(path[path.length - 1]);
  return out;
}

export class Draw {
  m!: MeshBuf;
    q = 0;
  col = false;
  private ox = 0; private oy = 0; private oz = 0;
  private ax = 1; private az = 0; private bx = 0; private bz = 1;
  private flip = false;

  begin(f: Frame) {
    this.m = f.m; this.col = f.col; this.q = f.col ? 3 : f.lod > 0 ? f.lod + 1 : f.close ? 0 : 1;
    this.ox = f.e.a[0]; this.oy = f.base; this.oz = f.e.a[1];
    this.ax = f.e.tx; this.az = f.e.tz; this.bx = f.e.nx; this.bz = f.e.nz;
    this.flip = this.ax * this.bz - this.az * this.bx < 0;
    return this;
  }
  get close() { return this.q === 0; }
  get near() { return this.q < 2; }
  pick<T>(close: T, shell: T, mid: T): T { return this.q === 0 ? close : this.q === 1 ? shell : mid; }

  at(p: V, fx: number, fz: number, f: () => void) {
    const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const keep = [this.ox, this.oy, this.oz, this.ax, this.az, this.bx, this.bz];
    const wx = this.ox + this.ax * p[0] + this.bx * p[2], wz = this.oz + this.az * p[0] + this.bz * p[2];
    const bx = this.ax * fx + this.bx * fz, bz = this.az * fx + this.bz * fz;
    this.ox = wx; this.oy += p[1]; this.oz = wz; this.bx = bx; this.bz = bz; this.ax = bz; this.az = -bx;
    const was = this.flip; this.flip = false;
    try { f(); } finally { [this.ox, this.oy, this.oz, this.ax, this.az, this.bx, this.bz] = keep; this.flip = was; }
  }
  use(s: Surf, k = 1) { const m = this.m; m.col = k === 1 ? s.c : shade(s.c, k); m.surf = s.s; m.style = 0; m.bay = 0; return this; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, ao = 1) {
    const k = 0.5 + 0.5 * (ao < 0 ? 0 : ao > 1 ? 1 : ao);
    const X = this.ox + this.ax * x + this.bx * z, Y = this.oy + y, Z = this.oz + this.az * x + this.bz * z;
    const a = this.ax * nx + this.bx * nz, c = this.az * nx + this.bz * nz, h = Math.sqrt(a * a + c * c);
    const tx = h > 0.05 ? c / h : 1, tz = h > 0.05 ? -a / h : 0;
    return this.m.v(X, Y, Z, a * k, ny * k, c * k, X * tx + Z * tz, X * ny * tz + Y * (c * tx - a * tz) - Z * ny * tx);
  }
  private tri(a: number, b: number, c: number) { if (this.flip) this.m.tri(a, c, b); else this.m.tri(a, b, c); }

  face(p: V[], n: V, ao = 1) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-10) return;
    const back = x * n[0] + y * n[1] + z * n[2] < 0, k = (back ? -1 : 1) / l, i0 = this.m.nv;
    for (const q of p) this.v(q[0], q[1], q[2], x * k, y * k, z * k, ao);
    for (let i = 1; i < p.length - 1; i++) if (back) this.tri(i0, i0 + i + 1, i0 + i); else this.tri(i0, i0 + i, i0 + i + 1);
  }
  sheet(p: V[], n: V, ao = 1) { this.face(p, n, ao); this.face(p, mul(n, -1), ao); }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 0, ao = 1) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], ao);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], ao);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], ao);
    this.face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], ao);
    if (!(skip & 2)) this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], ao);
    if (!(skip & 1)) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], ao * 0.8);
  }

  private axes(a: V, b: V, side?: V): [V, V, V] | null {
    const d = sub(b, a), l = len(d);
    if (l < 1e-5) return null;
    const t = mul(d, 1 / l);
    let u = side ? sub(side, mul(t, dot(side, t))) : Math.abs(t[1]) < 0.95 ? cross(t, [0, 1, 0]) : cross(t, [0, 0, 1]);
    if (len(u) < 1e-4) u = cross(t, [1, 0, 0]);
    u = unit(u);
    return [t, u, cross(u, t)];
  }

  bar(a: V, b: V, w: number, h = w, caps = false, side?: V, ao = 1) {
    const X = this.axes(a, b, side);
    if (!X) return;
    const [t, u, v] = X, U = mul(u, w / 2), W = mul(v, h / 2);
    const c = (p: V, i: number, j: number): V => [p[0] + U[0] * i + W[0] * j, p[1] + U[1] * i + W[1] * j, p[2] + U[2] * i + W[2] * j];
    const R: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]], N = [v, mul(u, -1), mul(v, -1), u];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = R[i], [i1, j1] = R[(i + 1) & 3];
      this.face([c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), c(a, i1, j1)], N[i], N[i][1] < -0.5 ? ao * 0.8 : ao);
    }
    if (caps) { this.face(R.map(([i, j]) => c(a, i, j)), mul(t, -1), ao); this.face(R.map(([i, j]) => c(b, i, j)), t, ao); }
  }

  strip(a: V, b: V, w: number, n: V, ao = 1) {
    const s = mul(unit(cross(sub(b, a), n)), w / 2);
    this.sheet([add(a, s), add(b, s), add(b, s, -1), add(a, s, -1)], n, ao);
  }

  rod(a: V, b: V, w: number, n: V, grow = 1.3) {
    if (this.close) this.bar(a, b, w, w, false, cross(sub(b, a), n));
    else this.strip(a, b, w * grow, n);
  }

  ribbon(path: V[], w: number, n: V, d = 0) {
    const N = path.length;
    if (N < 2) return;
    const S: V[] = [], loop = N > 3 && len(sub(path[0], path[N - 1])) < 1e-6;
    for (let i = 0; i < N; i++) {
      const a = i ? path[i - 1] : loop ? path[N - 2] : path[0], c = i < N - 1 ? path[i + 1] : loop ? path[1] : path[i];
      const t0 = unit(sub(path[i], a)), t1 = unit(sub(c, path[i])), t = unit(add(t0, t1));
      S.push(mul(unit(cross(t, n)), 1 / Math.max(0.6, dot(t, i || loop ? t0 : t1))));
    }
    const deep = this.close && d > 0, o = mul(n, d / 2), h = w / 2;
    const side = (sg: number, off: V) => {
      const i0 = this.m.nv, nn = mul(n, sg);
      for (let i = 0; i < N; i++) for (const k of [h, -h]) { const p = add(add(path[i], S[i], k), off); this.v(p[0], p[1], p[2], nn[0], nn[1], nn[2]); }
      const t = sub(path[1], path[0]), ok = dot(cross(t, mul(S[0], -1)), nn) > 0;
      for (let i = 0; i + 1 < N; i++) { const a = i0 + i * 2; if (ok) { this.tri(a, a + 2, a + 3); this.tri(a, a + 3, a + 1); } else { this.tri(a, a + 3, a + 2); this.tri(a, a + 1, a + 3); } }
    };
    side(1, deep ? o : [0, 0, 0]); side(-1, deep ? mul(o, -1) : [0, 0, 0]);
    if (deep) for (const k of [1, -1]) {
      const i0 = this.m.nv;
      for (let i = 0; i < N; i++) {
        const p = add(path[i], S[i], k * h), nn = mul(unit(S[i]), k);
        for (const sg of [1, -1]) { const q = add(p, o, sg); this.v(q[0], q[1], q[2], nn[0], nn[1], nn[2], 0.9); }
      }
      const ok = dot(cross(sub(path[1], path[0]), mul(o, -1)), mul(S[0], k)) > 0;
      for (let i = 0; i + 1 < N; i++) { const a = i0 + i * 2; if (ok) { this.tri(a, a + 2, a + 3); this.tri(a, a + 3, a + 1); } else { this.tri(a, a + 3, a + 2); this.tri(a, a + 1, a + 3); } }
    }
  }

  tube(path: V[], r: number, n = 8, caps = true) {
    const P = path.filter((p, i) => !i || len(sub(p, path[i - 1])) > 1e-5);
    if (P.length < 2) return;
    if (this.q === 1) n = Math.min(n, 5); else if (this.q > 1) n = Math.min(n, 3);
    const D = P.slice(1).map((p, i) => unit(sub(p, P[i])));
    let U = unit(cross(D[0], Math.abs(D[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const i0 = this.m.nv, w = n + 1;
    for (let i = 0; i < P.length; i++) {
      const t = unit(add(D[Math.max(0, i - 1)], D[Math.min(D.length - 1, i)]));
      U = unit(sub(U, mul(t, dot(U, t))));
      const W = cross(t, U), p = P[i];
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = U[0] * c + W[0] * s, y = U[1] * c + W[1] * s, z = U[2] * c + W[2] * s;
        this.v(p[0] + x * r, p[1] + y * r, p[2] + z * r, x, y, z);
      }
    }
    for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < n; k++) { const a = i0 + i * w + k; this.tri(a, a + 1, a + 1 + w); this.tri(a, a + 1 + w, a + w); }
    if (caps && this.close) {
      const e = i0 + (P.length - 1) * w;
      for (let k = 1; k < n - 1; k++) { this.tri(i0, i0 + k + 1, i0 + k); this.tri(e, e + k, e + k + 1); }
    }
  }

  lathe(x: number, z: number, prof: P2[], n = 12, ao = 1) {
    n = this.q === 0 ? n : Math.max(5, Math.min(n, this.q === 1 ? 8 : 6));
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy);
      if (l < 1e-6) continue;
      const nr = dy / l, ny = -dr / l, i0 = this.m.nv, k = ny < -0.3 ? ao * 0.8 : ao;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.v(x + c * r0, y0, z + s * r0, c * nr, ny, s * nr, k);
        this.v(x + c * r1, y1, z + s * r1, c * nr, ny, s * nr, k);
      }
      for (let j = 0; j < n; j++) {
        const a = i0 + j * 2;
        if (r1 > 1e-5) this.tri(a, a + 1, a + 3);
        if (r0 > 1e-5) this.tri(a, a + 3, a + 2);
      }
    }
  }

  slab(p: V[], t: number, n: V, ao = 1) {
    const X = unit(cross(sub(p[1], p[0]), sub(p[p.length - 1], p[0]))), N = dot(X, n) < 0 ? mul(X, -1) : X;
    const q = p.map((c) => add(c, N, -t));
    this.face(p, N, ao); this.face(q, mul(N, -1), ao * 0.8);
    if (this.q > 1) return;
    let c: V = [0, 0, 0];
    for (const a of p) c = add(c, a, 1 / p.length);
    for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; this.face([p[i], p[j], q[j], q[i]], sub(mix(p[i], p[j], 0.5), c), ao * 0.9); }
  }
}

const pen = new Draw();

export function around(pts: V[], pad = 0.05, above = 0): [number, number, number, number, number, number] {
  const b: [number, number, number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) { b[i * 2] = Math.min(b[i * 2], p[i] - pad); b[i * 2 + 1] = Math.max(b[i * 2 + 1], p[i] + pad); }
  b[3] += above;
  return b;
}

export function piece(host: Host, b: [number, number, number, number, number, number], o: Common | undefined, draw: (g: Draw) => void, solid?: (g: Draw) => void, blocks = true): boolean {
  if (!b.every(Number.isFinite)) return false;
  const f = hostFrame(host), on = !!solid && (o?.solid ?? blocks);
  if (f.col && !on) return false;
  const run = () => {
    const m = f.m, c = m.col, s = m.surf, st = m.style, bay = m.bay;
    pen.begin(f); m.style = 0; m.bay = 0;
    try { (f.col ? solid! : draw)(pen); } finally { m.col = c; m.surf = s; m.style = st; m.bay = bay; }
  };
  if ('raw' in host) return host.custom(b[0], b[1], b[2], b[3], b[4], b[5], { solid: f.col || undefined, over: o?.over }, run);
  run();
  return true;
}
