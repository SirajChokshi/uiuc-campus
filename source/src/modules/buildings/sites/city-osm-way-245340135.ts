import { MODE, SURF, TRIM, at, edgeAB, mixc, pt2, shade, type City, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });

class Pen {
  m: MeshBuf; e: Edge; y: number; lod: number; fine: boolean; gr: number;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.y = k.model.base; this.lod = k.lod; this.fine = k.lod === 0 && k.fine; this.gr = k.gr; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, this.y + y, o); }
  use(f: Surf, ground = false) { this.m.paint(f, 0, ground ? this.gr : 0); return this; }
  face(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y + y0, this.y + y1, s0, y0, o); return this; }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, up, 0); return this; }
  side(s: number, y0: number, y1: number, o0: number, o1: number, k: number) { this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * k, 0, this.e.tz * k); return this; }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = '') {
    this.face(s0, s1, y0, y1, o1);
    if (this.lod > 1) return this;
    if (!skip.includes('t')) this.flat(s0, s1, y1, o0, o1, 1);
    if (!skip.includes('b')) this.flat(s0, s1, y0, o0, o1, -1);
    if (this.lod === 0 || o1 - o0 > 0.08) {
      if (!skip.includes('l')) this.side(s0, y0, y1, o0, o1, -1);
      if (!skip.includes('r')) this.side(s1, y0, y1, o0, o1, 1);
    }
    return this;
  }
  reveal(s0: number, s1: number, y0: number, y1: number, d: number, o = 0) {
    return this.side(s0, y0, y1, -d, o, 1).side(s1, y0, y1, -d, o, -1).flat(s0, s1, y1, -d, o, -1).flat(s0, s1, y0, -d, o, 1);
  }
  mould(s0: number, s1: number, prof: [number, number][], caps = true, ext0 = 0, ext1 = 0) {
    const e = this.e;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [a, ya] = prof[i], [b, yb] = prof[i + 1], no = yb - ya, ny = a - b;
      this.m.faceTo([this.p(s0 - a * ext0, ya, a), this.p(s1 + a * ext1, ya, a), this.p(s1 + b * ext1, yb, b), this.p(s0 - b * ext0, yb, b)], e.nx * no, ny, e.nz * no);
    }
    if (caps && this.lod === 0) {
      const o = Math.max(...prof.map((q) => q[0])), lo = prof[0][1], hi = prof[prof.length - 1][1];
      if (!ext0) this.side(s0, lo, hi, Math.min(0, prof[0][0]), o * 0.8, -1);
      if (!ext1) this.side(s1, lo, hi, Math.min(0, prof[0][0]), o * 0.8, 1);
    }
    return this;
  }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  bar(a: [number, number], b: [number, number], w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
    return this.poly([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], o);
  }
}

type Fit = NonNullable<Wall['fit']>;
type Panel = Fit['panels'][number];
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const wallTo = (m: Model, nx: number, nz: number, i = 0) => m.detail![i].walls.filter((w) => !w.ring).sort((a, b) => b.e.nx * nx + b.e.nz * nz - (a.e.nx * nx + a.e.nz * nz) || b.e.len - a.e.len)[0];

interface Hole { w: Wall; s0: number; s1: number; y0: number; y1: number; d: number; n: number; gap: number; p: Panel }

function sink(city: City, m: Model, w: Wall, p: Panel, s0: number, s1: number, y0: number, y1: number, d: number, n: number, gap: number, back: Surf, o: Partial<Win> = {}): Hole {
  const f = fitOf(w), cut = f.cuts.find((c) => c.s0 === p.s0 && c.s1 === p.s1 && c.y0 === p.y0 && c.y1 === p.y1);
  const bw = (s1 - s0) / n, h = y1 - y0, Y0 = m.base + y0, Y1 = m.base + y1, v = p.win!;
  const base = Math.min(p.base, Y0), fh = Math.max(v.floorH, Y1 - base);
  const win: Win = { ...v, mode: MODE.punched, w: bw - gap, h, sill: Y0 - base, floorH: fh, recess: 0.03, cols: 1, rows: 1, trimBits: 0, group: 1, band: 0, uneven: 0, lift: v.lift, deep: undefined, splay: undefined, slab: undefined, barred: true, ...o };
  Object.assign(p, { s0, s1, y0: Y0, y1: Y1, depth: -d, wall: back, win, id: city.addStyle(win), n, bw, a: s0, base, rows: 1 });
  if (cut) Object.assign(cut, { s0, s1, y0: Y0, y1: Y1 }); else f.cuts.push({ s0, s1, y0: Y0, y1: Y1 });
  return { w, s0, s1, y0, y1, d, n, gap, p };
}
const centre = (p: Panel) => (p.s0 + p.s1) / 2;

function sinkInPlace(city: City, m: Model, w: Wall, p: Panel, y0: number, y1: number, d: number, o: Partial<Win> = {}): Hole {
  const f = fitOf(w), cut = f.cuts.find((c) => c.s0 === p.s0 && c.s1 === p.s1 && c.y0 === p.y0 && c.y1 === p.y1);
  const v = p.win!, c = p.a + p.bw / 2, s0 = c - v.w / 2, s1 = c + v.w / 2, Y0 = m.base + y0, Y1 = m.base + y1;
  const win: Win = { ...v, h: y1 - y0, sill: Y0 - p.base, recess: 0.05, trimBits: 0, ...o };
  Object.assign(p, { s0, s1, y0: Y0, y1: Y1, depth: -d, win, id: city.addStyle(win) });
  if (cut) Object.assign(cut, { s0, s1, y0: Y0, y1: Y1 }); else f.cuts.push({ s0, s1, y0: Y0, y1: Y1 });
  return { w, s0, s1, y0, y1, d, n: 1, gap: 0, p };
}

const PAINT = sf(0xeef0f1, SURF.stucco), JOINT = sf(0xdcdee0), SHADE = sf(0xc2c4c6), LIT = sf(0xf6f7f8);

function facets(P: Pen, L: number, y0: number, y1: number) {
  const e = P.e, cols = Math.round(L / 0.3), rows = Math.round((y1 - y0) / 0.2), cw = L / cols, ch = (y1 - y0) / rows, d = 0.018;
  P.use(JOINT);
  for (let j = 0; j <= rows; j++) P.face(0, L, y0 + j * ch - 0.005, y0 + j * ch + 0.005, 0.006);
  for (let i = 1; i < cols; i++) P.face(i * cw - 0.005, i * cw + 0.005, y0, y1, 0.006);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = i * cw + 0.01, b = a + cw - 0.02, c = (a + b) / 2, y = y0 + j * ch + 0.01, t = y + ch - 0.02;
    const lip = y + 0.03, K = P.p(c, lip, d);
    P.use(LIT); P.m.faceTo([P.p(a, lip, 0.008), K, P.p(c, t, 0.008)], e.nx - e.tx * 0.25, 0.15, e.nz - e.tz * 0.25);
    P.use(dim(PAINT, 0.95)); P.m.faceTo([K, P.p(b, lip, 0.008), P.p(c, t, 0.008)], e.nx + e.tx * 0.25, 0.15, e.nz + e.tz * 0.25);
    P.use(SHADE).poly([[a, lip], [b, lip], [c, y - 0.004]], 0.01);
  }
}

export default {
  id: 'osm:way/245340135',
  keepCorrections: true,
  draw(k: MassSite) {
    if (k.index || k.lod) return;
    const w = k.detail.walls.find((q) => q.e.nx < -0.9 && q.e.a[0] < -943);
    if (!w) return;
    facets(new Pen(k, w.e), w.e.len, 0.3, k.top - k.model.base - 0.3);
  },
} satisfies Site;
