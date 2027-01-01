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

const WHITE = sf(0xeeece6), SILLC = sf(0xcfc8bb, SURF.dressed), MORTAR = sf(0xd2d3cf);
const Y0 = 4.4, Y1 = 6.05;

interface Opening extends Hole { kind: 'pair' | 'sash' | 'block' | 'small' }
const plans = new WeakMap<Model, Opening[]>();

function arrange(city: City, model: Model) {
  const out: Opening[] = [];
  for (const w of model.detail![0].walls) for (const p of w.fit?.panels ?? []) {
    const v = p.win; if (!v) continue;
    const c = centre(p), y0 = p.base + v.sill - model.base, y1 = y0 + v.h, wd = v.w;
    if (w.front) {
      const m = c < 3 ? 1.65 : 4.4;
      out.push({ ...sink(city, model, w, p, m - 0.85, m + 0.85, Y0, Y1, 0.12, 2, 0.12, WHITE, { frame: WHITE.c, frameW: 0.05, trimBits: TRIM.rail }), kind: 'pair' });
    } else if (v.cols >= 4) {
      out.push({ ...sink(city, model, w, p, c - wd / 2, c + wd / 2, y0, y1, 0.1, 1, 0, MORTAR, { frame: 0xd2d3cf, frameW: 0.04 }), kind: 'block' });
    } else {
      const small = v.h < 1;
      out.push({ ...sink(city, model, w, p, c - wd / 2, c + wd / 2, y0, y1, 0.12, 1, 0, WHITE, { frame: WHITE.c, frameW: 0.06, trimBits: small ? 0 : TRIM.rail }), kind: small ? 'small' : 'sash' });
    }
  }
  plans.set(model, out);
}

function opening(P: Pen, o: Opening, brick: Surf) {
  const { s0, s1, y0, y1, d } = o;
  if (P.lod > 1) return;
  P.use(dim(brick, 0.85)).reveal(s0 + 0.005, s1 - 0.005, y0 + 0.005, y1 - 0.005, d);
  if (o.kind === 'pair' || o.kind === 'sash') {
    if (P.lod === 0) {
      P.use(WHITE);
      const t = 0.07, f = -d + 0.05;
      P.box(s0, s0 + t, y0, y1, -d, f, 'ltb').box(s1 - t, s1, y0, y1, -d, f, 'rtb').box(s0 + t, s1 - t, y1 - 0.06, y1, -d, f, 'lrt').box(s0 + t, s1 - t, y0, y0 + 0.06, -d, f, 'lrb');
      if (o.kind === 'pair') { const c = (s0 + s1) / 2; P.box(c - 0.065, c + 0.065, y0 + 0.06, y1 - 0.06, -d, f + 0.01, 'tb'); }
    }
    P.use(SILLC).box(s0 - 0.06, s1 + 0.06, y0 - 0.1, y0 + 0.005, 0, 0.05);
    if (o.kind === 'pair' && P.lod === 0) {
      P.use(WHITE);
      const c = (s0 + s1) / 2, y = (y0 + y1) / 2;
      P.box(s0 + 0.07, c - 0.065, y - 0.025, y + 0.025, -d, -d + 0.025, 'lr').box(c + 0.065, s1 - 0.07, y - 0.025, y + 0.025, -d, -d + 0.025, 'lr');
    }
  } else {
    P.use(SILLC).box(s0 - 0.04, s1 + 0.04, y0 - 0.08, y0 + 0.005, 0, 0.04);
    if (o.kind === 'block') {
      const nx = Math.round((s1 - s0) / 0.2), ny = Math.round((y1 - y0) / 0.2), z = -d + 0.02, t = 0.014;
      P.use(MORTAR);
      for (let i = 1; i < nx; i++) { const x = s0 + ((s1 - s0) * i) / nx; P.face(x - t, x + t, y0, y1, z); }
      for (let j = 1; j < ny; j++) { const y = y0 + ((y1 - y0) * j) / ny; P.face(s0, s1, y - t, y + t, z); }
    }
    if (o.kind === 'small' && P.lod === 0) P.use(WHITE).box(s0, s0 + 0.06, y0, y1, -d, -d + 0.04, 'ltb').box(s1 - 0.06, s1, y0, y1, -d, -d + 0.04, 'rtb').box(s0 + 0.06, s1 - 0.06, y1 - 0.06, y1, -d, -d + 0.04, 'lrt');
  }
}

export default {
  id: 'osm:way/245340131',
  keepCorrections: true,
  arrange,
  draw(k: MassSite) {
    const list = plans.get(k.model);
    if (!list || k.index) return;
    const brick = k.detail.style.wall;
    for (const o of list) opening(new Pen(k, o.w.e), o, brick);
  },
} satisfies Site;
