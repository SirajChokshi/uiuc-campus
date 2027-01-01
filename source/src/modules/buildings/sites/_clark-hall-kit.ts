import { triangulate } from '../poly.ts';
import { at, edgeAB, shade, SURF, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const tone = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });

export const WHITE = paint(0xece8de);
export const WHITE_DIM = paint(0xd9d4c8);
export const PIPE = paint(0x5e5a56, SURF.metal);
export const IRON = paint(0x2c2e30, SURF.metal);
export const GRANITE = paint(0x8f8d8a, SURF.concrete);
export const LAMP = paint(0xffd9a0, SURF.lamp);
export const DARK = paint(0x1c1b1a);
export const FRAME = 0xeeece6;

export type Q = [number, number];
export type L3 = [number, number, number];

export interface Pen { b: MeshBuf; q: number }

export class Fr {
  readonly e: Edge; readonly s0: number; readonly base: number;
  constructor(e: Edge, s0: number, base: number) { this.e = e; this.s0 = s0; this.base = base; }
  p(u: number, h: number, o = 0): P3 { return at(this.e, this.s0 + u, this.base + h, o); }
  xz(u: number, o = 0): XZ { const p = this.p(u, 0, o); return [p[0], p[2]]; }
  side(u: number, k: number): Fr {
    const a = this.xz(u, 0), b = this.xz(u, -k);
    return new Fr(edgeAB(a, b), 0, this.base);
  }
  moved(u: number, o: number): Fr { return new Fr(edgeAB(this.xz(u, o), this.xz(u + 1, o)), 0, this.base); }
}

export const frameAt = (x: number, z: number, nx: number, nz: number, base: number) => new Fr(edgeAB([x, z], [x + nz, z - nx]), 0, base);

export function poly(b: MeshBuf, F: Fr, pts: L3[], du: number, dh: number, dout: number) {
  const e = F.e;
  b.faceTo(pts.map(([u, h, o]) => F.p(u, h, o)), e.tx * du + e.nx * dout, dh, e.tz * du + e.nz * dout);
}
export function front(b: MeshBuf, F: Fr, a: number, c: number, h0: number, h1: number, o: number) {
  if (c - a > 1e-3 && h1 - h0 > 1e-3) b.wall(F.e, F.s0 + a, F.s0 + c, F.base + h0, F.base + h1, F.s0 + a, F.base + h0, o);
}
export function rel(b: MeshBuf, F: Fr, a: number, c: number, h0: number, h1: number, d: number) {
  if (c - a > 1e-3 && h1 - h0 > 1e-3) b.relief(F.e, F.s0 + a, F.s0 + c, F.base + h0, F.base + h1, d);
}
export function box(b: MeshBuf, F: Fr, a: number, c: number, h0: number, h1: number, o0: number, o1: number, open = 0) {
  if (c - a > 1e-3 && h1 - h0 > 1e-3) b.ebox(F.e, F.s0 + a, F.s0 + c, F.base + h0, F.base + h1, o0, o1, open);
}
export const mid = (b: MeshBuf, F: Fr, hw: number, h0: number, h1: number, d: number) => rel(b, F, -hw, hw, h0, h1, d);

export function slab(b: MeshBuf, F: Fr, pts: Q[], o0: number, o1: number, convex = false) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; area += x0 * y1 - x1 * y0; }
  const P = area < 0 ? [...pts].reverse() : pts, e = F.e;
  if (convex) b.faceTo(P.map(([u, h]) => F.p(u, h, o1)), e.nx, 0, e.nz);
  else for (const t of triangulate([P])) b.faceTo(t.map(([u, h]) => F.p(u, h, o1)), e.nx, 0, e.nz);
  if (o1 - o0 < 1e-3) return;
  for (let i = 0; i < P.length; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length];
    poly(b, F, [[x0, y0, o0], [x1, y1, o0], [x1, y1, o1], [x0, y0, o1]], y1 - y0, x0 - x1, 0);
  }
}

export function run(b: MeshBuf, F: Fr, a: number, c: number, prof: Q[], ends = 3) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, h0] = prof[i], [o1, h1] = prof[i + 1];
    poly(b, F, [[a, h0, o0], [c, h0, o0], [c, h1, o1], [a, h1, o1]], 0, o0 - o1, h1 - h0);
  }
  if (!ends) return;
  const cap: Q[] = prof[0][0] > 1e-3 ? [[0, prof[0][1]], ...prof] : prof;
  const tris = triangulate([cap]);
  for (const [u, k, bit] of [[a, -1, 1], [c, 1, 2]]) if (ends & bit) for (const t of tris) poly(b, F, t.map(([o, h]): L3 => [u, h, o]), k, 0, 0);
}

export function ribbon(b: MeshBuf, F: Fr, inner: Q[], outer: Q[], o0: number, o1: number, caps = true) {
  for (let i = 0; i + 1 < inner.length; i++) {
    const A = inner[i], B = inner[i + 1], C = outer[i + 1], D = outer[i];
    poly(b, F, [[A[0], A[1], o1], [B[0], B[1], o1], [C[0], C[1], o1], [D[0], D[1], o1]], 0, 0, 1);
    if (o1 - o0 < 1e-3) continue;
    const du = (C[0] + D[0] - A[0] - B[0]) / 2, dh = (C[1] + D[1] - A[1] - B[1]) / 2;
    poly(b, F, [[D[0], D[1], o0], [C[0], C[1], o0], [C[0], C[1], o1], [D[0], D[1], o1]], du, dh, 0);
    poly(b, F, [[A[0], A[1], o0], [B[0], B[1], o0], [B[0], B[1], o1], [A[0], A[1], o1]], -du, -dh, 0);
  }
  if (caps && o1 - o0 > 1e-3) {
    const n = inner.length - 1;
    for (const [i, j] of [[0, 1], [n, n - 1]]) {
      const A = inner[i], D = outer[i];
      poly(b, F, [[A[0], A[1], o0], [D[0], D[1], o0], [D[0], D[1], o1], [A[0], A[1], o1]], A[0] - inner[j][0], A[1] - inner[j][1], 0);
    }
  }
}

export const arc = (cu: number, ch: number, r: number, a0: number, a1: number, n: number, ry = r): Q[] =>
  Array.from({ length: n + 1 }, (_, i): Q => { const t = a0 + ((a1 - a0) * i) / n; return [cu + r * Math.cos(t), ch + ry * Math.sin(t)]; });

export function disc(b: MeshBuf, F: Fr, cu: number, ch: number, r: number, o0: number, o1: number, n = 12, ry = r) {
  slab(b, F, arc(cu, ch, r, 0, Math.PI * 2, n, ry).slice(0, n), o0, o1, true);
}

export function lathe(b: MeshBuf, x: number, y: number, z: number, prof: Q[], n: number) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [r0, h0] = prof[i], [r1, h1] = prof[i + 1];
    if (h1 - h0 > 1e-4) b.cyl(x, y + h0, z, Math.max(r0, 0.005), Math.max(r1, 0.005), h1 - h0, n, i === prof.length - 2);
  }
}

const URN: Q[] = [[0.13, 0], [0.13, 0.05], [0.06, 0.1], [0.05, 0.17], [0.1, 0.22], [0.17, 0.32], [0.19, 0.46], [0.21, 0.5], [0.17, 0.54], [0.1, 0.62], [0.04, 0.66], [0.06, 0.71], [0.01, 0.78]];
const URN_LO: Q[] = [[0.12, 0], [0.06, 0.16], [0.19, 0.34], [0.2, 0.52], [0.05, 0.66], [0.01, 0.78]];
export function urn(P: Pen, x: number, y: number, z: number, k: number, f: Surf) {
  P.b.paint(f);
  lathe(P.b, x, y, z, (P.q >= 2 ? URN : URN_LO).map(([r, h]): Q => [r * k, h * k]), P.q >= 3 ? 14 : P.q === 2 ? 8 : 6);
}

export function lump(b: MeshBuf, F: Fr, cu: number, ch: number, ru: number, rh: number, o: number, d: number, n = 8) {
  const e = F.e, rings = [0, 0.55, 0.9];
  const s = b.nv;
  for (const t of rings) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, ca = Math.cos(a) * Math.cos(t * 1.5), sa = Math.sin(a) * Math.cos(t * 1.5), out = Math.sin(t * 1.5);
    const [x, y, z] = F.p(cu + ca * ru, ch + sa * rh, o + out * d);
    b.v(x, y, z, e.tx * ca + e.nx * out, sa, e.tz * ca + e.nz * out, cu + ca * ru, ch + sa * rh);
  }
  const [x, y, z] = F.p(cu, ch, o + d), top = b.v(x, y, z, e.nx, 0, e.nz, cu, ch);
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.q(s + r * n + i, s + r * n + j, s + (r + 1) * n + j, s + (r + 1) * n + i);
  }
  for (let i = 0; i < n; i++) b.tri(s + 2 * n + i, s + 2 * n + ((i + 1) % n), top);
}

export function rail(P: Pen, F: Fr, pts: L3[], tall = 0.95, pickets = true) {
  const b = P.b.paint(IRON);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [u0, h0, o0] = pts[i], [u1, h1, o1] = pts[i + 1];
    b.beam(F.p(u0, h0 + tall, o0), F.p(u1, h1 + tall, o1), 0.05);
    if (P.q < 2) continue;
    b.beam(F.p(u0, h0 + 0.15, o0), F.p(u1, h1 + 0.15, o1), 0.03);
    if (!pickets || P.q < 3) continue;
    const n = Math.max(1, Math.round(Math.hypot(u1 - u0, o1 - o0) / 0.14));
    for (let j = 1; j < n; j++) {
      const t = j / n, u = u0 + (u1 - u0) * t, h = h0 + (h1 - h0) * t, o = o0 + (o1 - o0) * t;
      b.beam(F.p(u, h + 0.15, o), F.p(u, h + tall, o), 0.018);
    }
  }
  for (const [u, h, o] of pts) b.beam(F.p(u, h - 0.05, o), F.p(u, h + tall, o), 0.045);
}

export function lantern(P: Pen, F: Fr, u: number, h: number) {
  const b = P.b;
  if (P.q < 2) { front(b.paint(LAMP), F, u - 0.08, u + 0.08, h, h + 0.3, 0.25); return; }
  b.paint(IRON);
  rel(b, F, u - 0.06, u + 0.06, h - 0.05, h + 0.3, 0.03);
  box(b, F, u - 0.02, u + 0.02, h + 0.1, h + 0.14, 0, 0.2);
  const [x, y, z] = F.p(u, h, 0.24);
  b.cyl(x, y - 0.1, z, 0.02, 0.09, 0.1, 6, false);
  b.cyl(x, y + 0.28, z, 0.14, 0.02, 0.14, 6);
  b.paint(LAMP).cyl(x, y, z, 0.08, 0.11, 0.28, 6, false);
  if (P.q >= 3) {
    b.paint(IRON);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); b.beam([x + c * 0.085, y, z + s * 0.085], [x + c * 0.115, y + 0.28, z + s * 0.115], 0.018); }
  }
}
