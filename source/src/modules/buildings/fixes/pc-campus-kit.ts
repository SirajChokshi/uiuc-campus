import { at, shade, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from './pc-campus-site.ts';

export type Q2 = [number, number];
export const plain = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export function archY(hw: number, rise: number, crown: number, x: number) {
  const R = (hw * hw + rise * rise) / (2 * rise);
  return crown - R + Math.sqrt(Math.max(0, R * R - x * x));
}

export class Pen {
  readonly b: MeshBuf;
  readonly near: boolean;
  readonly e: Edge;
  private readonly y0: number;
  constructor(k: MassSite, e: Edge) { this.b = k.col ?? k.m; this.e = e; this.near = k.lod === 0 && k.fine; this.y0 = k.mass.y0; }
  paint(s: Surf, gr = 0) { this.b.paint(s, 0, gr); return this; }
  P(s: number, y: number, o: number) { return at(this.e, s, y, o); }
  rect(s0: number, s1: number, y0: number, y1: number, o: number) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.b.wall(this.e, s0, s1, y0, y1, s0, y0 - this.y0, o); }
  poly(pts: Q2[], o: number, back = false) {
    const e = this.e, i0 = this.b.nv, sg = back ? -1 : 1, n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], c = pts[(i + 1) % n]; area += a[0] * c[1] - c[0] * a[1]; }
    for (const [s, y] of pts) this.b.v(...at(e, s, y, o), e.nx * sg, 0, e.nz * sg, s, y - this.y0);
    const flip = (area < 0) !== back;
    for (let i = 1; i < n - 1; i++) if (flip) this.b.tri(i0, i0 + i + 1, i0 + i); else this.b.tri(i0, i0 + i, i0 + i + 1);
  }
  rim(a: Q2, c: Q2, o0: number, o1: number, ds: number, dy: number) {
    const e = this.e;
    this.b.faceTo([this.P(a[0], a[1], o0), this.P(c[0], c[1], o0), this.P(c[0], c[1], o1), this.P(a[0], a[1], o1)], e.tx * ds, dy, e.tz * ds);
  }
  face(p: P3[], ds: number, dy: number, dout: number) { const e = this.e; this.b.faceTo(p, e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout); }
  block(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, top = true, under = true) {
    this.rect(s0, s1, y0, y1, o1);
    if (!this.near || o1 - o0 < 0.005) return;
    this.rim([s0, y0], [s0, y1], o0, o1, -1, 0); this.rim([s1, y0], [s1, y1], o0, o1, 1, 0);
    if (top) this.rim([s0, y1], [s1, y1], o0, o1, 0, 1);
    if (under) this.rim([s0, y0], [s1, y0], o0, o1, 0, -1);
  }

  arch(c: number, hw: number, top: number, rise: number, ring: number, wall: Surf, stone: Surf, o: number, keys = true, bare = false) {
    const n = this.near ? 10 : 4, R = (hw * hw + rise * rise) / (2 * rise), cy = top - R, half = Math.asin(Math.min(1, hw / R));
    const on = (t: number, r: number): Q2 => [c + Math.sin(t) * r, cy + Math.cos(t) * r];
    this.paint(wall);
    for (let i = 0; i < (bare ? 0 : n); i++) {
      const a = on(-half + (2 * half * i) / n, R), z = on(-half + (2 * half * (i + 1)) / n, R);
      this.poly([[a[0], a[1] - 0.01], [z[0], z[1] - 0.01], [z[0], Math.max(top, z[1]) + 0.02], [a[0], Math.max(top, a[1]) + 0.02]], o);
    }
    const d = o + (this.near ? 0.035 : 0.01), seg = (t0: number, t1: number, r1: number, dd: number, sides: boolean) => {
      const a = on(t0, R), z = on(t1, R), A = on(t0, r1), Z = on(t1, r1);
      this.poly([a, z, Z, A], dd);
      if (this.near) {
        const tm = (t0 + t1) / 2;
        this.rim(A, Z, from, dd, Math.sin(tm), Math.cos(tm)); this.rim(a, z, o - 0.02, dd, -Math.sin(tm), -Math.cos(tm));
        if (sides) { this.rim(a, A, from, dd, -Math.cos(t0), Math.sin(t0)); this.rim(z, Z, from, dd, Math.cos(t1), -Math.sin(t1)); }
      }
    };
    this.paint(bare ? wall : dim(wall, 0.92));
    const from = bare ? 0 : o - 0.02;
    for (let i = 0; i < n; i++) seg(-half + (2 * half * i) / n, -half + (2 * half * (i + 1)) / n, R + ring, d, false);
    if (!keys) return;
    this.paint(stone);
    seg(-0.11 / R, 0.11 / R, R + ring + 0.22, d + 0.025, true);
    if (hw > 1.4) for (const sg of [-1, 1]) { const t = sg * half * 0.62; seg(t - 0.09 / R, t + 0.09 / R, R + ring, d + 0.015, true); }
    const spring = top - rise;
    for (const sg of [-1, 1]) {
      const x = c + sg * (hw + ring * 0.55), w = ring * 0.7;
      this.block(x - w, x + w, spring - 0.16, spring + 0.26, o - 0.02, d + 0.03);
    }
  }
}

export function baseUnder(st: Surf, y0: number, w: Wall) {
  for (const q of w.fit?.panels ?? []) if (q.win && q.y0 > y0 + 0.2 && q.y0 < y0 + 2) w.fit!.cuts.push({ s0: q.s0, s1: q.s1, y0: -1e4, y1: q.y0, coat: st, blank: true });
}
