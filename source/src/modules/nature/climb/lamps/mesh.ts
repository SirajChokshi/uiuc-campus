
import { rngFrom } from '../../site.ts';
import type { Cells, Grown, Rect } from '../../realism/planting-grow.ts';
import { fits as hydFits, rect as hydRect } from '../shrub-b/atlas.ts';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const UP: V = [0, 1, 0];
export const TAU = Math.PI * 2;
export const aspect = (q: Rect) => (q[2] - q[0]) / (q[3] - q[1]);
export const piece = (q: Rect, u0: number, v0: number, u1: number, v1: number): Rect =>
  [q[0] + (q[2] - q[0]) * u0, q[1] + (q[3] - q[1]) * v0, q[0] + (q[2] - q[0]) * u1, q[1] + (q[3] - q[1]) * v1];

export interface Foliage { broad: Rect; clump: Rect; small: Rect; herb: Rect; lance: Rect; ivy: Rect; vine: Rect; bark: Rect; stem: Rect }

export function foliage(cells: Cells): Foliage {
  const c = (k: string) => { const q = cells[k]; if (!q) throw new Error(`planting atlas lacks ${k}`); return q; };
  const laid = hydFits(cells), broad = laid ? hydRect('hyd_a') : c('hyd_a');
  return {
    broad, clump: laid ? hydRect('hyd_m') : c('hyd_m'), small: c('privet'), herb: c('herb_a'), lance: c('herb_b'),
    ivy: c('ivy_a'), vine: c('trail'), bark: c('bark'), stem: c('stem'),
  };
}

export interface CardOpt { gain?: V; own?: number; dark?: number; segs?: number; bend?: number; wide?: number; gloss?: number }

export class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; look: number[] = []; idx: number[] = [];
  r: () => number;
  F: Foliage;
  out: (p: V) => V = (p) => norm([p[0], p[1] * 0.8 + 0.2, p[2]]);
  open: (p: V) => number = (p) => clamp(0.35 + p[1]);
  give: (p: V) => number = (p) => clamp(0.3 + p[1]);
  sway = 0.025;
  gain: V = [1, 1, 1];
  gloss = 0.3;
  inner = 0.75;
  outer = 1.15;
  constructor(F: Foliage, seed: number) { this.F = F; this.r = rngFrom(seed); }
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  pick<T>(l: readonly T[]) { return l[Math.floor(this.r() * l.length)]; }
  rnd(k = 1): V { return [(this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k, (this.r() - 0.5) * 2 * k]; }
  vary(a = 0.12, w = 0.07): V { const k = this.u(1 - a, 1 + a), t = this.u(-w, w); return [k * (1 + t), k, k * (1 - t)]; }

  vert(p: V, n: V, q: Rect, s: number, t: number, g: V, sway: number, open: number, gloss: number) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    this.uv.push(q[0] + (q[2] - q[0]) * s, q[1] + (q[3] - q[1]) * t);
    this.tint.push(g[0], g[1], g[2], 0); this.look.push(sway, open, gloss);
    return this.pos.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  card(q: Rect, o: V, dir: V, len: number, face: V, opt: CardOpt = {}) {
    const d = norm(dir);
    let s = cross(d, face);
    if (dot(s, s) < 1e-4) s = cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]);
    s = norm(s);
    const f = cross(s, d), half = (len * aspect(q) * (opt.wide ?? 1)) / 2, g = opt.gain ?? this.vary();
    const segs = opt.segs ?? 1, bend = opt.bend ?? 0, own = opt.own ?? 0.4, dark = opt.dark ?? 0.82;
    const flip = this.r() < 0.5, base = this.pos.length / 3;
    let p = o, along = d;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      if (i) { along = norm(add(d, f, -bend * (t - 0.5 / segs) * 2)); p = add(p, along, len / segs); }
      const n = cross(s, along), shade = dark + (1 - dark) * Math.min(1, t * 1.6);
      for (let j = 0; j < 2; j++) {
        const x = j * 2 - 1, w = add(p, s, x * half), vol = this.out(w), op = this.open(w);
        const sn = dot(n, vol) < 0 ? mul(n, -1) : n, k = shade * (this.inner + (this.outer - this.inner) * op);
        this.vert(w, norm(mix(vol, sn, own)), q, (flip ? -x : x) * 0.5 + 0.5, 1 - t, [g[0] * this.gain[0] * k, g[1] * this.gain[1] * k, g[2] * this.gain[2] * k],
          this.sway * (0.4 + 0.6 * t) * this.give(w) + 0.0005, op, opt.gloss ?? this.gloss);
      }
      if (i) { const e = base + i * 2; this.quad(e - 2, e - 1, e + 1, e); }
    }
  }
  scale(q: Rect) { return q === this.F.broad ? 0.62 : q === this.F.clump ? 0.7 : q === this.F.ivy ? 0.85 : 1; }
  spray(q: Rect, o: V, dir: V, size: number, face: V, opt: CardOpt = {}) { this.card(q, o, dir, size / Math.max(1, aspect(q) * (opt.wide ?? 1)), face, opt); }
  patch(q: Rect, p: V, dir: V, size: number, face: V, opt: CardOpt = {}) {
    const len = size / Math.max(1, aspect(q) * (opt.wide ?? 1));
    this.card(q, add(p, norm(dir), -len / 2), dir, len, face, { dark: 0.95, ...opt });
  }

  tube(pts: V[], r0: number, r1: number, sides = 3, woody = true, gain: V = [0.8, 0.78, 0.74]) {
    const q = woody ? this.F.bark : piece(this.F.stem, 0.15, 0.2, 0.35, 0.8), n = pts.length, base = this.pos.length / 3;
    const ax = norm(add(pts[n - 1], pts[0], -1)), s = norm(cross(ax, Math.abs(ax[2]) < 0.9 ? [0.2, 0.1, 1] : [1, 0.1, 0.2])), t = cross(ax, s);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), r = r0 + (r1 - r0) * f, p = pts[i], op = this.open(p);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU, nn = add(mul(s, Math.cos(a)), t, Math.sin(a));
        const sw = this.sway * 0.5 * this.give(p) + 0.0005;
        this.vert(add(p, nn, r), nn, q, j / sides, 1 - f, gain, woody ? -sw : sw, op, 0);
      }
      if (i) for (let j = 0; j < sides; j++) { const e = base + i * (sides + 1) + j, b = e - sides - 1; this.quad(b, b + 1, e + 1, e); }
    }
  }

  done(): Grown {
    const f = (a: number[]) => Float32Array.from(a);
    return { pos: f(this.pos), nor: f(this.nor), uv: f(this.uv), tint: f(this.tint), look: f(this.look), idx: Uint32Array.from(this.idx) };
  }
}

export const arc = (a: V, c: V, b: V, n: number): V[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, c, t), mix(c, b, t), t); });
export function along(pts: V[], t: number): V {
  const x = clamp(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x));
  return mix(pts[i], pts[i + 1], x - i);
}
export const heading = (pts: V[], t: number): V => norm(add(along(pts, Math.min(1, t + 0.05)), along(pts, Math.max(0, t - 0.05)), -1));
