import { outside, union } from '../carve.ts';
import type { Fit, Panel } from '../place.ts';
import { isConvex } from '../poly.ts';
import { ALL, B, L, R, T, Pen } from '../realism/facades-mesh.ts';
import { MODE, ROOM, SURF, cloneStyle, pt2, shade, type City, type Detail, type Door, type Edge, type Mass, type MassSite, type Model, type Reg, type Style, type Surf, type Win } from './_api.ts';

export type Span = [number, number];
export interface Rect { s0: number; s1: number; h0: number; h1: number }
export const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const fitOf = (w: { fit?: Fit }): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
export const less = (a: number, b: number, gaps: Span[]) => outside(a, b, union(gaps)).filter(([p, q]) => q - p > 0.01);
export const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

type Draw = (g: Ink) => void;

export class Hall {
  readonly city: City; readonly m: Model; readonly reg: Reg; readonly base: number;
  readonly draws = new Map<number, Draw[]>();
  readonly sides: Side[] = [];
  private ids = new Map<string, number>();
  private count = 0;
  constructor(city: City, m: Model, reg: Reg) { this.city = city; this.m = m; this.reg = reg; this.base = m.base; }

  index(part: number) { return this.m.masses.findIndex((q) => q.part === part); }
  walls(part: number) {
    const i = this.index(part), d = this.m.detail![i];
    return d ? d.walls.map((w) => { const f = new Side(this, i, w); this.sides.push(f); return f; }) : [];
  }
  find(part: number, nx: number, nz: number, x: number, z: number) {
    let best: Side | undefined, gap = Infinity;
    for (const f of this.sides) {
      if (f.q.part !== part || f.e.nx * nx + f.e.nz * nz < 0.9) continue;
      const dx = x - f.e.a[0], dz = z - f.e.a[1], s = dx * f.e.tx + dz * f.e.tz, o = dx * f.e.nx + dz * f.e.nz;
      const d = Math.hypot(Math.max(0, -s, s - f.len), o);
      if (d < gap) { gap = d; best = f; }
    }
    if (!best) throw new Error(`no wall of part ${part} near ${x},${z}`);
    return best;
  }
  restyle(part: number, edit: (st: Style) => void) {
    const d = this.m.detail![this.index(part)];
    if (!d) return;
    const st = cloneStyle(d.style);
    edit(st);
    this.reg(d, st);
    d.style = st;
    for (const w of d.walls) { w.style = st; w.bays = undefined; w.side = undefined; }
  }
  id(w: Win) {
    const key = JSON.stringify(w);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(w)));
    return id;
  }
  next() { return this.count++; }
  settle() { for (const f of this.sides) { const fit = f.w.fit; if (fit) fit.cuts = [...fit.cuts.filter((c) => c.coat), ...fit.cuts.filter((c) => !c.coat)]; } }
  readonly solids = new Map<number, ((k: MassSite) => void)[]>();
  solid(i: number, f: (k: MassSite) => void) { this.solids.set(i, [...(this.solids.get(i) ?? []), f]); }
  on(i: number, f: Draw) { const l = this.draws.get(i); if (l) l.push(f); else this.draws.set(i, [f]); }
}

export const win = (o: Partial<Win> & Pick<Win, 'w' | 'h' | 'sill' | 'floorH'>): Win => ({
  mode: MODE.punched, recess: 0.16, deep: true, cols: 1, rows: 1, trim: 0xd8ccb4, trimBits: 0, frame: 0xc8ccce, frameW: 0.055,
  seed: 685, lit: 0.5, room: ROOM.home, band: 0, glass: 0x3a4a52, group: 1, shutter: 0, accent: 0, fit: 1, uneven: 0, barred: true, cut: 1, ...o,
});

export class Side {
  readonly H: Hall; readonly i: number; readonly q: Mass; readonly d: Detail; readonly w: Detail['walls'][number]; readonly e: Edge;
  readonly len: number; readonly foot: number; readonly top: number; readonly crown: number;
  readonly doors: Door[];
  readonly out0: boolean; readonly out1: boolean;
  constructor(H: Hall, i: number, w: Detail['walls'][number]) {
    this.H = H; this.i = i; this.w = w; this.e = w.e; this.q = H.m.masses[i]; this.d = H.m.detail![i];
    this.len = w.e.len; this.foot = this.q.y0 - H.base; this.top = this.q.y1 - H.base; this.crown = this.top + this.d.style.parapet;
    this.doors = (H.m.doors ?? []).filter((o) => o.wall === w);
    const ws = this.d.walls, n = ws.length;
    this.out0 = isConvex(ws[(w.i + n - 1) % n].e, w.e); this.out1 = isConvex(w.e, ws[(w.i + 1) % n].e);
  }
  s(t: number) { const e = this.e; return Math.abs(e.tx) > Math.abs(e.tz) ? (t - e.a[0]) / e.tx : (t - e.a[1]) / e.tz; }
  t(s: number) { const e = this.e; return Math.abs(e.tx) > Math.abs(e.tz) ? e.a[0] + e.tx * s : e.a[1] + e.tz * s; }
  span(a: number, b: number): Span { const p = this.s(a), q = this.s(b); return [Math.max(0, Math.min(p, q)), Math.min(this.len, Math.max(p, q))]; }
  open(h: number, a = 0, b = this.len): Span[] {
    const y = this.H.base + h;
    return union(this.w.runs.filter((r) => r.hide < y && (r.clear > 1 || r.hide > this.q.y0)).map((r): Span => [Math.max(a, r.s0), Math.min(b, r.s1)]).filter(([p, q]) => q > p));
  }
  seen(a: number, b: number) {
    let h = -Infinity;
    for (const r of this.w.runs) if (r.s1 > a + 0.02 && r.s0 < b - 0.02) h = Math.max(h, r.hide - this.H.base);
    return h;
  }
  ground(a = 0, b = this.len) {
    let g = -Infinity;
    for (const r of this.w.runs) if (r.s1 > a && r.s0 < b) g = Math.max(g, r.g1 - this.H.base);
    return g;
  }
  get shown() { return this.w.runs.some((r) => r.hide < this.q.y1 - 0.3); }
  coat(a: number, b: number, h0: number, h1: number, c: Surf) {
    if (b - a < 0.01 || h1 - h0 < 0.01) return;
    fitOf(this.w).cuts.push({ s0: a, s1: b, y0: h0 <= this.foot + 0.01 && this.q.grounded ? -1e4 : this.H.base + h0, y1: this.H.base + h1, coat: c, blank: true });
  }
  panel(a: number, bw: number, n: number, h: number, rows: number, w: Win, wall: Surf) {
    const W = { ...w, base: this.H.base }, id = this.H.id(W), fit = fitOf(this.w);
    const s0 = a, s1 = a + n * bw, y0 = this.H.base + h, y1 = y0 + rows * W.floorH;
    if (!id) return;
    fit.cuts.push({ s0, s1, y0, y1 });
    const pattern = W.mode === MODE.curtain ? 'curtain' : W.mode === MODE.ribbon ? 'ribbon' : 'punched';
    const p: Panel = { src: {}, index: this.H.next() * 3, s0, s1, y0, y1, wall, depth: 0, win: W, id, rows, n, bw, a, base: y0, pattern, blank: false };
    fit.panels.push(p);
  }
  draw(f: Draw) { this.H.on(this.i, (g) => { g.on(this); f(g); }); }
  wrap(a: number, b: number, d: number): Span { return [a < 0.01 && this.out0 ? a - d : a, b > this.len - 0.01 && this.out1 ? b + d : b]; }
  xz(s: number, o = 0) { return pt2(this.e, s, o); }
}

export class Ink {
  readonly k: MassSite; readonly P = new Pen(); readonly lod: number; readonly fine: boolean;
  readonly cut: boolean;
  f!: Side;
  constructor(k: MassSite) { this.k = k; this.lod = k.lod; this.fine = k.close; this.cut = !!k.m.facade?.whole; }
  on(f: Side) { this.f = f; this.P.on(this.k.m, f.e); return this; }
  y(h: number) { return this.k.model.base + h; }
  paint(s: Surf) { this.P.paint(s); return this; }
  flat(a: number, b: number, h0: number, h1: number, o = 0.012, ao0 = 1, ao1 = ao0) { this.P.front(a, b, this.y(h0), this.y(h1), o, ao0, ao1); }
  block(a: number, b: number, h0: number, h1: number, d: number, sides = ALL, o0 = 0, bev = 0) {
    if (b - a < 0.005 || h1 - h0 < 0.005) return;
    if (this.lod) { this.flat(a, b, h0, h1, this.lod > 1 ? Math.max(0.08, d) : Math.max(0.03, d * 0.6)); return; }
    this.P.block(a, b, this.y(h0), this.y(h1), o0, d, this.fine ? bev : 0, 1, sides);
  }
  course(a: number, b: number, h0: number, h1: number, d: number, caps = true) {
    if (b - a < 0.01) return;
    if (this.lod) { this.flat(a, b, h0, h1, this.lod > 1 ? 0.08 : 0.04); return; }
    const y0 = this.y(h0), y1 = this.y(h1);
    this.P.run(a, b, this.fine ? [[0, y0], [d - 0.01, y0], [d, y0 + 0.01], [d, y1 - 0.015], [0, y1 + 0.012]] : [[0, y0], [d, y0], [d, y1], [0, y1 + 0.01]], caps);
  }
  post(s: number, w: number, h0: number, h1: number, o: number, g = 0) {
    if (this.lod) this.flat(s - w / 2, s + w / 2, h0, h1, Math.max(0.03, o)); else this.P.post(s, w, this.y(h0), this.y(h1), o, g);
  }
  rail(h: number, t: number, a: number, b: number, o: number, g = 0) {
    if (this.lod) this.flat(a, b, h - t / 2, h + t / 2, Math.max(0.03, o)); else this.P.rail(this.y(h), t, a, b, o, g);
  }
  around(a: number, b: number, h0: number, h1: number, holes: Rect[], d: number) {
    const hs = holes.filter((r) => r.s1 > a && r.s0 < b && r.h1 > h0 && r.h0 < h1);
    const ys = [...new Set([h0, h1, ...hs.flatMap((r) => [r.h0, r.h1]).filter((v) => v > h0 + 1e-3 && v < h1 - 1e-3)])].sort((p, q) => p - q);
    for (let j = 0; j < ys.length - 1; j++) {
      const mid = (ys[j] + ys[j + 1]) / 2;
      for (const [p, q] of less(a, b, hs.filter((r) => r.h0 < mid && r.h1 > mid).map((r): Span => [r.s0, r.s1]))) this.flat(p, q, ys[j], ys[j + 1], d);
    }
    if (d > 0.005) for (const r of hs) this.P.ring(r.s0, r.s1, this.y(r.h0), this.y(r.h1), d, 0, 0, true, 0.9, 0.75, ALL, 0.7);
  }
  bar(a: number, b: number, h0: number, h1: number, o: number, g = 0, sides = ALL) {
    if (b - a < 0.005 || h1 - h0 < 0.005) return;
    if (this.lod) { this.flat(a, b, h0, h1, Math.max(0.04, o * 0.6)); return; }
    const P = this.P, y0 = this.y(h0), y1 = this.y(h1);
    P.front(a, b, y0, y1, o);
    const side = (p: number[], ns: number, ny: number) => {
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[9] - p[0], vy = p[10] - p[1], vz = p[11] - p[2];
      const flip = (uy * vz - uz * vy) * ns + (uz * vx - ux * vz) * ny < 0;
      const i = [0, 3, 6, 9].map((j) => P.v(p[j], p[j + 1], p[j + 2], ns * 0.45, ny * 0.45, 1, 0.95));
      if (flip) this.k.m.q(i[0], i[3], i[2], i[1]); else this.k.m.q(i[0], i[1], i[2], i[3]);
    };
    if (sides & L) side([a, y0, o, a, y1, o, a, y1, g, a, y0, g], -1, 0);
    if (sides & R) side([b, y0, o, b, y1, o, b, y1, g, b, y0, g], 1, 0);
    if (sides & B) side([a, y0, o, b, y0, o, b, y0, g, a, y0, g], 0, -1);
    if (sides & T) side([a, y1, o, b, y1, o, b, y1, g, a, y1, g], 0, 1);
  }
  seamV(s: number, h0: number, h1: number, o: number, w = 0.022) { this.flat(s - w / 2, s + w / 2, h0, h1, o + 0.006); }
  seamH(h: number, a: number, b: number, o: number, w = 0.022) { this.flat(a, b, h - w / 2, h + w / 2, o + 0.006); }
}
