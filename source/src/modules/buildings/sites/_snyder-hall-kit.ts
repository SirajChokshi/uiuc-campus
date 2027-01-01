import { SURF as S, edgeAB, type Edge, type MeshBuf, type Surf, type XZ } from './_api.ts';
import { BAY, toWorld } from './_snyder-hall-plan.ts';

const paint = (c: number): Surf => ({ c, s: S.plain });
export const BRICK: Surf = { c: 0xc2683f, s: S.brick };
export const CLAD = paint(0xd3d6d5);
export const CLAD_FAR: Surf = { c: 0xd3d6d5, s: S.metal_corrugated };
export const FRAME = paint(0xe2e3df);
export const AC = paint(0xd6d2c6), GRILLE = paint(0x6f6d68), INFILL = paint(0xcfcabd);
export const COLUMN = paint(0xc4bba6);
export const SOFFIT_C = paint(0xd8d5cc);
export const PLINTH: Surf = { c: 0xc9c4b8, s: S.concrete };
export const PAVING: Surf = { c: 0xaaa69d, s: S.concrete };
export const INK = paint(0x2c2e30), ALU = paint(0xb9bcbc), BRONZE = paint(0x3d342e);
export const LAMP: Surf = { c: 0xffe2b8, s: S.lamp };
export const LOUVER: Surf = { c: 0x8f918e, s: S.louver };

export const RIB = BAY / 20;
const RIB_D = 0.026;
const STRETCH = (1.6276 / 24) / RIB;
export const DEPTH = 0.1;

export type Q = 0 | 1 | 2 | 3;

export class Wall {
  e: Edge; k: Kit; len: number;
  constructor(k: Kit, a: XZ, c: XZ, nx: number, nz: number) {
    let e = edgeAB(toWorld(a), toWorld(c));
    if (e.nx * nx + e.nz * nz < 0) e = edgeAB(toWorld(c), toWorld(a));
    this.e = e; this.k = k; this.len = e.len;
  }
  s(x: number, z: number) { const [wx, wz] = toWorld([x, z]), e = this.e; return (wx - e.a[0]) * e.tx + (wz - e.a[1]) * e.tz; }
  span(x0: number, z0: number, x1: number, z1: number): [number, number] { const a = this.s(x0, z0), c = this.s(x1, z1); return a < c ? [a, c] : [c, a]; }
  use(f: Surf, gr = 0) { this.k.m.paint(f, 0, gr); return this; }

  v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u = s, w = y) {
    const e = this.e, l = (0.5 + 0.5 * Math.max(0, Math.min(1, ao))) / (Math.hypot(ns, ny, no) || 1);
    return this.k.m.v(e.a[0] + e.tx * s + e.nx * o, y + this.k.base, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * l, ny * l, (e.tz * ns + e.nz * no) * l, u, w);
  }
  front(a: number, c: number, y0: number, y1: number, o = 0, a0 = 1, a1 = a0) {
    if (c - a < 1e-3 || y1 - y0 < 1e-3) return;
    this.k.m.q(this.v(a, y0, o, 0, 0, 1, a0), this.v(c, y0, o, 0, 0, 1, a0), this.v(c, y1, o, 0, 0, 1, a1), this.v(a, y1, o, 0, 0, 1, a1));
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number, a0 = 0.9, a1 = 0.9) {
    const m = this.k.m, A = this.v(s, y0, o0, d, 0, 0, a0, s + o0), B = this.v(s, y0, o1, d, 0, 0, a1, s + o1), C = this.v(s, y1, o1, d, 0, 0, a1, s + o1), D = this.v(s, y1, o0, d, 0, 0, a0, s + o0);
    if (d > 0) m.q(B, A, D, C); else m.q(A, B, C, D);
  }
  flat(a: number, c: number, y: number, o0: number, o1: number, d: number, a0 = 1, a1 = a0) {
    const m = this.k.m, A = this.v(a, y, o0, 0, d, 0, a0, a, y + o0), B = this.v(c, y, o0, 0, d, 0, a0, c, y + o0), C = this.v(c, y, o1, 0, d, 0, a1, c, y + o1), D = this.v(a, y, o1, 0, d, 0, a1, a, y + o1);
    if (d > 0) m.q(D, C, B, A); else m.q(A, B, C, D);
  }
  box(a: number, c: number, y0: number, y1: number, o0: number, o1: number, skip = '', ao = 1) {
    this.front(a, c, y0, y1, o1, ao);
    if (!skip.includes('l')) this.side(a, y0, y1, o0, o1, -1, ao * 0.7, ao * 0.92);
    if (!skip.includes('r')) this.side(c, y0, y1, o0, o1, 1, ao * 0.7, ao * 0.92);
    if (!skip.includes('t')) this.flat(a, c, y1, o0, o1, 1, ao * 0.8, ao);
    if (!skip.includes('b')) this.flat(a, c, y0, o0, o1, -1, ao * 0.55, ao * 0.75);
  }
  reveal(a: number, c: number, y0: number, y1: number, o0: number, o1: number, skip = '') {
    if (!skip.includes('l')) this.side(a, y0, y1, o0, o1, 1, 0.55, 0.85);
    if (!skip.includes('r')) this.side(c, y0, y1, o0, o1, -1, 0.55, 0.85);
    if (!skip.includes('b')) this.flat(a, c, y0, o0, o1, 1, 0.75, 1);
    if (!skip.includes('t')) this.flat(a, c, y1, o0, o1, -1, 0.4, 0.65);
  }
  post(s: number, w: number, y0: number, y1: number, o0: number, o1: number) {
    if (this.k.q >= 2) this.box(s - w / 2, s + w / 2, y0, y1, o0, o1, 'tb', 0.97); else this.front(s - w / 2, s + w / 2, y0, y1, o1);
  }
  rail(y: number, h: number, a: number, c: number, o0: number, o1: number) {
    if (this.k.q >= 2) this.box(a, c, y - h / 2, y + h / 2, o0, o1, 'lr', 0.97); else this.front(a, c, y - h / 2, y + h / 2, o1);
  }

  glass(g: Glaze, a: number, c: number, y0: number, y1: number, o: number, s0: number, floor: number, bay: number, shift = 0) {
    if (!g.id) { this.use({ c: 0x3a434a, s: S.glass }).front(a, c, y0, y1, o); return; }
    const m = this.k.m, u = s0 - shift * bay;
    m.paint(FRAME, g.id, bay);
    m.q(this.v(a, y0, o, 0, 0, 1, 1, a - u, y0 - floor), this.v(c, y0, o, 0, 0, 1, 1, c - u, y0 - floor), this.v(c, y1, o, 0, 0, 1, 1, c - u, y1 - floor), this.v(a, y1, o, 0, 0, 1, 1, a - u, y1 - floor));
  }

  clad(a: number, c: number, y0: number, y1: number, o = 0) {
    const m = this.k.m, q = this.k.q;
    if (c - a < 1e-3 || y1 - y0 < 1e-3) return;
    if (q < 2) {
      m.paint(CLAD_FAR);
      const f = (s: number, y: number) => this.v(s, y, o, 0, 0, 1, 1, s * STRETCH, y);
      m.q(f(a, y0), f(c, y0), f(c, y1), f(a, y1));
      return;
    }
    m.paint(CLAD);
    this.front(a, c, y0, y1, o, 0.82, 0.68);
    const n = Math.max(1, Math.round((c - a) / RIB)), p = (c - a) / n, h = 0.028, f = 0.058, d = o + RIB_D;
    for (let i = 0; i < n; i++) {
      const x = a + (i + 0.5) * p;
      const L0 = this.v(x - f, y0, o, -1, 0, 0.8, 0.6), L1 = this.v(x - f, y1, o, -1, 0, 0.8, 0.5);
      const R0 = this.v(x + f, y0, o, 1, 0, 0.8, 0.6), R1 = this.v(x + f, y1, o, 1, 0, 0.8, 0.5);
      if (q === 2) {
        const M0 = this.v(x, y0, d, 0, 0, 1, 1), M1 = this.v(x, y1, d, 0, 0, 1, 0.92);
        m.q(L0, M0, M1, L1); m.q(M0, R0, R1, M1);
        continue;
      }
      const M0 = this.v(x - h, y0, d, -0.6, 0, 1, 1), M1 = this.v(x - h, y1, d, -0.6, 0, 1, 0.92);
      const N0 = this.v(x + h, y0, d, 0.6, 0, 1, 1), N1 = this.v(x + h, y1, d, 0.6, 0, 1, 0.92);
      m.q(L0, M0, M1, L1); m.q(M0, N0, N1, M1); m.q(N0, R0, R1, N1);
    }
  }

  ribbon(g: Glaze, a: number, n: number, sill: number, shift: number, ac = true, bay = BAY) {
    const q = this.k.q, c = a + n * bay, top = sill + g.h;
    if (q < 2) {
      this.glass(g, a, c, sill, top, 0, a, sill - g.sill, bay, shift);
      if (q === 1 && ac) for (let i = 0; i < n; i++) { const x = a + (i + 0.385) * bay; this.use(AC).box(x - 0.28, x + 0.28, sill + 0.04, sill + 0.39, 0, 0.3, 't'); }
      return;
    }
    const o = -DEPTH, f = o + 0.045, t = sill + 0.54;
    this.glass(g, a, c, sill, top, o, a, sill - g.sill, bay, shift);
    this.use(FRAME);
    this.reveal(a, c, sill, top, o, 0);
    this.box(a, c, sill - 0.05, sill + 0.01, o, 0.05, '');
    this.front(a, c, sill + 0.01, sill + 0.045, f, 0.9);
    this.front(a, c, top - 0.045, top, f, 0.75);
    this.rail(t, 0.056, a, c, o, f + 0.005);
    for (let i = 0; i <= n; i++) {
      const x = a + i * bay, w = i === 0 || i === n ? 0.06 : 0.12, l = i === 0 ? x : i === n ? x - w : x - w / 2;
      this.box(l, l + w, sill, top, o, -0.015, 'tb');
    }
    for (let i = 0; i < n; i++) {
      const x = a + i * bay, at = (k: number) => x + k * bay;
      this.post(at(0.27), 0.065, sill, top, o, f + 0.015);
      this.post(at(0.73), 0.065, sill, top, o, f + 0.015);
      for (const k of [0.14, 0.86]) if (q === 3) this.post(at(k), 0.04, t, top, o, f - 0.01); else this.front(at(k) - 0.02, at(k) + 0.02, t, top, f - 0.01);
      this.front(at(0.5) - 0.022, at(0.5) + 0.022, sill, t, f - 0.01);
    }
    if (!ac) return;
    for (let i = 0; i < n; i++) this.cooler(a + (i + 0.385) * bay, sill + 0.05, o, bay * 0.115 - 0.025, t - 0.03);
  }

  cooler(x: number, y: number, o: number, half: number, top: number) {
    const q = this.k.q, w = 0.28, h = 0.35, d = o + 0.42;
    this.use(INFILL).front(x - half, x + half, y - 0.01, top, o + 0.012, 1);
    this.use(AC).box(x - w, x + w, y, y + h, o, d);
    this.use(GRILLE).front(x - w + 0.04, x + w - 0.04, y + 0.04, y + h - 0.04, d + 0.006, 0.8);
    if (q === 3) {
      this.use(AC);
      for (let i = 1; i < 5; i++) { const yy = y + 0.04 + (i * (h - 0.08)) / 5; this.front(x - w + 0.04, x + w - 0.04, yy - 0.008, yy + 0.008, d + 0.012); }
      this.front(x - 0.01, x + 0.01, y + 0.04, y + h - 0.04, d + 0.014);
      this.use(INK);
      for (const k of [-0.16, 0.16]) this.box(x + k - 0.015, x + k + 0.015, y - 0.025, y, 0, d - 0.08, 't');
    }
  }

  lounge(g: Glaze, a: number, n: number, sill: number, shift: number, bay = BAY) {
    const q = this.k.q, c = a + n * bay, top = sill + g.h;
    if (q < 2) { this.glass(g, a, c, sill, top, 0, a, sill - g.sill, bay, shift); return; }
    const o = -DEPTH, f = o + 0.05;
    this.glass(g, a, c, sill, top, o, a, sill - g.sill, bay, shift);
    this.use(FRAME);
    this.reveal(a, c, sill, top, o, 0);
    this.box(a, c, sill - 0.04, sill + 0.01, o, 0.04);
    this.front(a, c, sill, sill + 0.06, f); this.front(a, c, top - 0.06, top, f, 0.75);
    this.rail(sill + 0.62, 0.055, a, c, o, f);
    for (let i = 0; i <= n * 3; i++) {
      const x = a + (i * bay) / 3, w = i % 3 ? 0.05 : 0.1;
      this.box(Math.max(a, x - w / 2), Math.min(c, x + w / 2), sill, top, o, f + (i % 3 ? 0 : 0.02), 'tb');
    }
  }

  vent(s: number, y: number, w: number, h: number) {
    if (this.k.q < 2) return;
    this.use(ALU).box(s - w / 2 - 0.04, s + w / 2 + 0.04, y - 0.04, y + h + 0.04, 0, 0.03);
    this.use(LOUVER).front(s - w / 2, s + w / 2, y, y + h, 0.036);
  }

  name(text: string, s: number, y: number) {
    const q = this.k.q;
    if (q < 1) return;
    const h = 0.14, pitch = 0.34, W = text.length * pitch, x0 = s - W / 2;
    this.use(ALU);
    for (const yy of [y + 0.03, y + h - 0.03]) this.box(x0, x0 + W, yy - 0.008, yy + 0.008, 0.02, 0.06, q < 2 ? 'lrtb' : '');
    this.use(INK);
    if (q >= 2) [...text].forEach((ch, i) => {
      const g = GLYPHS[ch]; if (!g) return;
      const cx = x0 + (i + 0.5) * pitch, k = h * 0.8;
      for (const line of g) for (let j = 1; j < line.length; j++) this.stroke(cx + (line[j - 1][0] - 0.5) * k, y + line[j - 1][1] * h, cx + (line[j][0] - 0.5) * k, y + line[j][1] * h, 0.024, 0.06, 0.09);
    });
    else this.front(x0, x0 + W, y + 0.02, y + h - 0.02, 0.06);
    const fy = y + h + 0.05;
    this.use(paint(0x4a4744)).box(s - 0.2, s + 0.2, fy, fy + 0.4, 0, 0.2);
    this.use({ c: 0xb8b4a8, s: S.lamp }).front(s - 0.16, s + 0.16, fy + 0.04, fy + 0.25, 0.206);
    this.use(LAMP).flat(s - 0.16, s + 0.16, fy - 0.005, 0.05, 0.18, -1);
  }

  stroke(x0: number, y0: number, x1: number, y1: number, w: number, o0: number, o1: number) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, r = w / 2;
    const ax = x0 - ux * r * 0.6, ay = y0 - uy * r * 0.6, bx = x1 + ux * r * 0.6, by = y1 + uy * r * 0.6, px = -uy * r, py = ux * r;
    const P = [[ax - px, ay - py], [bx - px, by - py], [bx + px, by + py], [ax + px, ay + py]], m = this.k.m;
    const F = P.map(([x, y]) => this.v(x, y, o1, 0, 0, 1));
    m.q(F[0], F[1], F[2], F[3]);
    if (this.k.q < 3) return;
    for (const [i, j, d] of [[0, 1, -1], [2, 3, 1]]) {
      const [sx, sy] = P[i], [tx, ty] = P[j], nx = -uy * d, ny = ux * d;
      m.q(this.v(sx, sy, o0, nx, ny, 0, 0.7), this.v(tx, ty, o0, nx, ny, 0, 0.7), this.v(tx, ty, o1, nx, ny, 0, 0.9), this.v(sx, sy, o1, nx, ny, 0, 0.9));
    }
  }

  door(g: Glaze, s: number, y: number, solid: boolean, wall: Surf) {
    const q = this.k.q, hw = 0.9, H = 2.2, a = s - hw, c = s + hw, top = y + H, d = q >= 2 ? 0.22 : 0;
    if (d) {
      this.use(wall).reveal(a - 0.06, c + 0.06, y - 0.3, top + 0.06, -d, 0, 'b');
      this.use(PAVING).flat(a - 0.06, c + 0.06, y + 0.04, -d, 0, 1);
    }
    const o = -d + (d ? 0 : 0.02), f = o + 0.05;
    if (solid) {
      this.use(paint(0x8d8a82)).front(a, c, y, top, o);
      this.use(INK).front(s - 0.01, s + 0.01, y, top, o + 0.01);
      if (q >= 2) { this.use({ c: 0x2c3438, s: S.glass }); for (const k of [-0.45, 0.45]) this.front(s + k - 0.12, s + k + 0.12, y + 1.2, y + 1.9, o + 0.01); }
    } else this.glass(g, a, c, y, top, o, s - 1.8, y - g.sill, 3.6);
    if (q < 1) return;
    this.use(solid ? paint(0x5d5a55) : ALU);
    this.box(a - 0.06, a, y, top + 0.06, o, f + 0.02, 'b'); this.box(c, c + 0.06, y, top + 0.06, o, f + 0.02, 'b');
    this.box(a, c, top, top + 0.06, o, f + 0.02, 'lr');
    if (!solid && q >= 2) {
      for (const [l, r] of [[a, s], [s, c]]) {
        this.box(l, l + 0.1, y, top, o, f, 'tb'); this.box(r - 0.1, r, y, top, o, f, 'tb');
        this.box(l + 0.1, r - 0.1, y, y + 0.25, o, f, 'lr'); this.box(l + 0.1, r - 0.1, top - 0.1, top, o, f, 'lr');
        this.box(l + 0.1, r - 0.1, y + 0.98, y + 1.06, o, f, 'lr');
      }
    }
    if (q >= 2) {
      this.use(paint(0xd0d2d2));
      for (const k of [-0.14, 0.14]) { this.box(s + k - 0.015, s + k + 0.015, y + 0.85, y + 1.25, f + 0.04, f + 0.07); for (const yy of [0.88, 1.2]) this.box(s + k - 0.012, s + k + 0.012, y + yy, y + yy + 0.025, f, f + 0.05, 'lr'); }
      this.use(INK).box(c + 0.3, c + 0.39, y + 1.1, y + 1.24, 0, 0.04);
      this.use(paint(0x3f8f4f)).front(c + 0.335, c + 0.355, y + 1.2, y + 1.215, 0.045);
      this.use(ALU).box(c + 0.27, c + 0.42, y + 0.88, y + 1.03, 0, 0.025);
      this.use(paint(0x1f4e9a)).front(c + 0.3, c + 0.39, y + 0.91, y + 1.0, 0.03);
      this.use(INK).box(a - 0.64, a - 0.3, y + 1.33, y + 1.72, 0, 0.02);
      this.use(paint(0xd9d6cc)).front(a - 0.62, a - 0.32, y + 1.35, y + 1.7, 0.025);
      this.use(paint(0x1f2a4a)).front(a - 0.62, a - 0.32, y + 1.62, y + 1.7, 0.03);
      this.use(paint(0x8a8a88));
      for (let i = 0; i < 5; i++) this.front(a - 0.58, a - 0.36 - (i % 2) * 0.06, y + 1.56 - i * 0.04, y + 1.575 - i * 0.04, 0.03);
      if (!solid) {
        this.use(paint(0xe8e6e0)).front(s - 0.56, s - 0.34, y + 1.4, y + 1.52, o + 0.012);
        this.use(paint(0x1f4e9a)).front(s + 0.4, s + 0.52, y + 1.4, y + 1.52, o + 0.012);
      }
    }
  }
}

export function shaft(m: MeshBuf, x: number, z: number, r: number, n: number, rings: [number, number][]) {
  const s = m.nv, R = rings.length;
  for (let i = 0; i <= n; i++) {
    const a = (-i / n) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
    for (const [y, ao] of rings) { const l = 0.5 + 0.5 * ao; m.v(x + cx * r, y, z + cz * r, cx * l, 0, cz * l, (i / n) * 6.283 * r, y); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < R - 1; j++) { const a = s + i * R + j; m.q(a, a + R, a + R + 1, a + 1); }
}

export interface Glaze { id: number; h: number; sill: number }
export interface Kit { m: MeshBuf; base: number; q: Q }

type Line = [number, number][];
const GLYPHS: Record<string, Line[]> = {
  S: [[[0.95, 0.85], [0.75, 1], [0.25, 1], [0.05, 0.85], [0.05, 0.65], [0.25, 0.52], [0.75, 0.48], [0.95, 0.35], [0.95, 0.15], [0.75, 0], [0.25, 0], [0.05, 0.15]]],
  N: [[[0.05, 0], [0.05, 1], [0.95, 0], [0.95, 1]]],
  Y: [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
  D: [[[0.05, 0], [0.05, 1], [0.55, 1], [0.95, 0.75], [0.95, 0.25], [0.55, 0], [0.05, 0]]],
  E: [[[0.9, 1], [0.1, 1], [0.1, 0], [0.9, 0]], [[0.1, 0.5], [0.75, 0.5]]],
  R: [[[0.05, 0], [0.05, 1], [0.7, 1], [0.95, 0.85], [0.95, 0.65], [0.7, 0.5], [0.05, 0.5]], [[0.5, 0.5], [0.95, 0]]],
  H: [[[0.05, 0], [0.05, 1]], [[0.95, 0], [0.95, 1]], [[0.05, 0.5], [0.95, 0.5]]],
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.2, 0.38], [0.8, 0.38]]],
  L: [[[0.15, 1], [0.15, 0], [0.9, 0]]],
};
