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

const STONE = sf(0xcfc5ae, SURF.dressed), LIME = sf(0xc4baa3, SURF.stone);
const GREEN = sf(0x5f8574), DEEP = sf(0x3d6455), COPPER = sf(0x5f8a78, SURF.copper), WHITE = sf(0xe9e9e2);
const LEAD = sf(0x6c6c72), FROST = sf(0xa3a3a6), BLUE = sf(0x5d6084), AMBER = sf(0x8f8270), EDGE = sf(0x7f8388);

const BAND = 3.86, SILL = 4.5, HEAD = 6.3, STEP = 3.4, CAP = 7.45, TOP = 8.15;
const PIER0 = 10.65, GS = 0.7, GH = 2.8;

interface Group extends Hole { key: boolean; low: boolean }
interface Plan { N: Wall; W: Wall; groups: Group[]; shop?: Hole }
const plans = new WeakMap<Model, Plan>();

const UPPER: [number, number, number, boolean][][] = [
  [[1.95, 1.85, 2, false], [6.4, 2.8, 3, true], [12.7, 3.0, 3, true]],
  [[1.8, 1.8, 2, true], [6.6, 3.6, 4, true], [11.4, 1.8, 2, true]],
];

function arrange(city: City, model: Model) {
  const N = wallTo(model, 0, -1), W = wallTo(model, -1, 0), groups: Group[] = [];
  let shop: Hole | undefined;
  [N, W].forEach((w, i) => {
    const f = fitOf(w), all = f.panels.filter((p) => p.win).sort((a, b) => a.s0 - b.s0);
    f.bands = [];
    all.filter((p) => p.y0 > model.base + 3.5).forEach((p, j) => {
      const u = UPPER[i][j]; if (!u) return;
      const [c, wd, n, key] = u;
      groups.push({ ...sink(city, model, w, p, c - wd / 2, c + wd / 2, SILL, HEAD, 0.13, n, 0.14, GREEN, { frame: WHITE.c, frameW: 0.065, trimBits: TRIM.rail }), key, low: false });
    });
    for (const p of all.filter((p) => p.y0 <= model.base + 3.5)) {
      if (p.win!.mode === MODE.store) { shop = sinkInPlace(city, model, w, p, GS, GH, 0.22, { cols: 1, frame: 0x4d6b60, frameW: 0.05 }); continue; }
      const c = centre(p), wd = p.win!.w;
      groups.push({ ...sink(city, model, w, p, c - wd / 2, c + wd / 2, 1.2, 2.35, 0.12, 1, 0, DEEP, { frame: DEEP.c, frameW: 0.07, cols: 3 }), key: false, low: true });
    }
  });
  plans.set(model, { N, W, groups, shop });
}

function soldiers(P: Pen, s0: number, s1: number, y0: number, y1: number, brick: Surf, o = 0.012) {
  P.use(dim(brick, 0.93)).face(s0, s1, y0, y1, o);
  if (!P.fine) return;
  P.use(sf(mixc(brick.c, 0xcbbfb0, 0.28)));
  const n = Math.round((s1 - s0) / 0.09);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; P.face(s - 0.006, s + 0.006, y0, y1, o + 0.006); }
}

function jackArch(P: Pen, s0: number, s1: number, y: number, brick: Surf, key: boolean) {
  const h = 0.32, c = (s0 + s1) / 2, fl = 0.08;
  P.use(dim(brick, 0.9)).poly([[s0, y], [s1, y], [s1 + fl, y + h], [s0 - fl, y + h]], 0.012);
  if (P.fine) {
    P.use(sf(mixc(brick.c, 0xcbbfb0, 0.28)));
    const n = Math.round((s1 - s0) / 0.1);
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = s0 + (s1 - s0) * t, b = s0 - fl + (s1 - s0 + 2 * fl) * t;
      P.bar([a, y], [b, y + h], 0.011, 0.018);
    }
  }
  if (!key) return;
  const k: [number, number][] = [[c - 0.1, y - 0.02], [c + 0.1, y - 0.02], [c + 0.15, y + h + 0.06], [c - 0.15, y + h + 0.06]];
  P.use(STONE).poly(k, 0.05);
  if (P.lod) return;
  for (let i = 0; i < 4; i++) {
    const a = k[i], b = k[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1];
    P.m.faceTo([P.p(a[0], a[1], 0), P.p(b[0], b[1], 0), P.p(b[0], b[1], 0.05), P.p(a[0], a[1], 0.05)], P.e.tx * dy, -dx, P.e.tz * dy);
  }
}

function group(P: Pen, G: Group, brick: Surf) {
  const { s0, s1, y0, y1, d } = G;
  if (G.low) {
    if (P.lod > 1) return;
    P.use(dim(brick, 0.85)).reveal(s0 + 0.005, s1 - 0.005, y0 + 0.005, y1 - 0.005, d);
    P.use(dim(brick, 0.8)).box(s0 - 0.06, s1 + 0.06, y0 - 0.09, y0, 0, 0.05);
    P.use(dim(brick, 0.88)).face(s0, s1, y1, y1 + 0.2, 0.012);
    return;
  }
  if (P.lod > 1) {
    P.use(STONE).face(s0 - 0.1, s1 + 0.1, y0 - 0.12, y0, 0.06);
    if (G.key) P.face((s0 + s1) / 2 - 0.12, (s0 + s1) / 2 + 0.12, y1, y1 + 0.38, 0.06);
    return;
  }
  P.use(dim(brick, 0.88)).reveal(s0 + 0.005, s1 - 0.005, y0 + 0.005, y1 - 0.005, d);
  if (P.lod === 0) {
    P.use(GREEN);
    const bw = (s1 - s0) / G.n, t = 0.075;
    for (let i = 1; i < G.n; i++) { const s = s0 + bw * i; P.box(s - t, s + t, y0 + 0.07, y1 - 0.07, -d, -d + 0.05, 'tb'); }
    P.box(s0, s0 + 0.08, y0, y1, -d, -d + 0.05, 'ltb').box(s1 - 0.08, s1, y0, y1, -d, -d + 0.05, 'rtb');
    P.box(s0 + 0.08, s1 - 0.08, y1 - 0.07, y1, -d, -d + 0.05, 'lrt').box(s0 + 0.08, s1 - 0.08, y0, y0 + 0.07, -d, -d + 0.05, 'lrb');
  }
  P.use(STONE).box(s0 - 0.1, s1 + 0.1, y0 - 0.12, y0, 0, 0.07);
  jackArch(P, s0, s1, y1, brick, G.key);
}

function courses(P: Pen, s0: number, s1: number, brick: Surf, ext0: number, ext1: number, BAND: number) {
  const belt = BAND > 0;
  if (P.lod > 1) {
    if (belt) P.use(STONE).face(s0, s1, BAND, BAND + 0.18, 0.06).face(s0, s1, BAND + 0.36, BAND + 0.46, 0.06);
    P.use(LIME).face(s0, s1, CAP, TOP, 0.06);
    return;
  }
  if (belt) {
  P.use(STONE).mould(s0, s1, [[0, BAND], [0.05, BAND], [0.05, BAND + 0.17], [0.01, BAND + 0.19]], true);
  soldiers(P, s0, s1, BAND + 0.19, BAND + 0.36, brick);
  P.use(STONE).mould(s0, s1, [[0.01, BAND + 0.36], [0.05, BAND + 0.36], [0.05, BAND + 0.45], [0, BAND + 0.47]], true);
  }
  const e0 = s0 - 0.025 * ext0, e1 = s1 + 0.025 * ext1, c0 = s0 - 0.08 * ext0, c1 = s1 + 0.08 * ext1;
  P.use(LIME).box(e0, e1, CAP, TOP - 0.16, 0, 0.025, 't');
  P.use(STONE).box(c0, c1, TOP - 0.16, TOP, 0, 0.08).flat(c0, c1, TOP, -0.32, 0);
  P.use(dim(brick, 0.8)).m.faceTo([P.p(s0, TOP - 0.3, -0.32), P.p(s1, TOP - 0.3, -0.32), P.p(s1, TOP, -0.32), P.p(s0, TOP, -0.32)], -P.e.nx, 0, -P.e.nz);
  if (!ext0) P.use(LIME).side(s0, TOP - 0.3, TOP, -0.32, 0, -1);
  if (!ext1) P.use(LIME).side(s1, TOP - 0.3, TOP, -0.32, 0, 1);
}

function capital(P: Pen, s0: number, s1: number, out: number, wrap = false) {
  const y = BAND, b = wrap ? s1 : s1 + 0.04;
  P.use(STONE);
  if (P.lod) { P.box(s0 - 0.04, b, y - 0.36, y, 0, out + 0.07, 't'); return; }
  P.box(s0 - 0.02, wrap ? s1 : s1 + 0.02, y - 0.4, y - 0.26, 0, out + 0.03, 't');
  P.box(s0 - 0.05, wrap ? s1 : s1 + 0.05, y - 0.26, y - 0.19, 0, out + 0.06, 't');
  P.box(s0 - 0.08, wrap ? s1 : s1 + 0.08, y - 0.19, y - 0.13, 0, out + 0.09, 't');
  P.box(s0 - 0.1, wrap ? s1 : s1 + 0.1, y - 0.13, y, 0, out + 0.11);
}

function transom(P: Pen, s0: number, s1: number, y0: number, y1: number, o: number) {
  P.use(EDGE).face(s0, s1, y0, y1, o);
  const b = 0.06, a0 = s0 + b, a1 = s1 - b, c0 = y0 + b, c1 = y1 - b;
  P.use(FROST).face(a0, a1, c0, c1, o + 0.005);
  const n = 8, cw = (a1 - a0) / n, ym = (c0 + c1) / 2, r = 0.04, q = 0.03;
  const sq = (s: number, y: number, h: number, f: Surf, z: number) => P.use(f).face(s - h, s + h, y - h, y + h, z);
  for (let i = 0; i < n; i++) {
    const c = a0 + cw * (i + 0.5);
    if (P.lod === 0) {
      P.use(LEAD);
      for (const k of [-1, 1]) for (const y of [c0 + q, c1 - q]) P.bar([c, ym], [c + (k * cw) / 2, y], 0.01, o + 0.01);
      sq(c, ym, r + 0.01, LEAD, o + 0.015);
      if (i) for (const y of [c0 + q, c1 - q]) { sq(c - cw / 2, y, q + 0.008, LEAD, o + 0.015); sq(c - cw / 2, y, q, AMBER, o + 0.02); }
    }
    sq(c, ym, r, i % 2 ? AMBER : BLUE, o + 0.02);
  }
}

function shopfront(P: Pen, o: Hole, brick: Surf) {
  const a = o.s0, b = o.s1, d = o.d, t0 = GH + 0.34, t1 = BAND - 0.1;
  if (P.lod > 1) {
    P.use(DEEP).face(a, b, GH, t0, 0.05).face(a, b, t1, BAND, 0.05);
    P.use(FROST).face(a, b, t0, t1, 0.05);
    return;
  }
  P.use(dim(brick, 0.85)).reveal(a + 0.005, b - 0.005, GS + 0.005, GH - 0.005, d);
  P.use(STONE).box(a, b, -0.4, 0.3, 0, 0.04, 'b');
  P.use(COPPER).box(a, b, GS - 0.06, GS + 0.02, -d, 0.04);
  P.use(DEEP).box(a, a + 0.08, GS, GH, -d, -0.04, 'ltb').box(b - 0.08, b, GS, GH, -d, -0.04, 'rtb');
  P.box(a, a + 0.08, t0, t1, 0, 0.05, 'tb').box(b - 0.08, b, t0, t1, 0, 0.05, 'tb');
  P.use(COPPER);
  if (P.lod) P.box(a, b, GH, t0, -d, 0.06);
  else P.mould(a, b, [[-d, GH], [0.04, GH + 0.03], [0.04, GH + 0.09], [0.025, GH + 0.11], [0.025, GH + 0.2], [0.09, GH + 0.26], [0.09, t0 - 0.02], [0, t0]], true);
  P.use(DEEP).box(a, b, t1, BAND, 0, 0.06, 't');
  transom(P, a + 0.08, b - 0.08, t0, t1, 0.012);
  capital(P, PIER0, a, 0);
  capital(P, b, P.e.len, 0, true);
}

function fittings(P: Pen) {
  P.use(WHITE).box(6.1, 6.4, 3.25, 3.62, 0, 0.04);
  P.use(LEAD).face(6.15, 6.35, 3.4, 3.55, 0.045).face(6.15, 6.35, 3.31, 3.35, 0.045);
}

export default {
  id: 'osm:way/616024469',
  keepCorrections: true,
  arrange,
  draw(k: MassSite) {
    const plan = plans.get(k.model);
    if (!plan || k.index) return;
    const brick = plan.N.style.wall;
    const N = new Pen(k, plan.N.e), W = new Pen(k, plan.W.e);
    for (const G of plan.groups) group(G.w === plan.N ? N : W, G, brick);
    courses(N, STEP, N.e.len, brick, 0, 1, BAND);
    courses(W, 0, W.e.len, brick, 1, 0, 0);
    if (plan.shop) shopfront(N, plan.shop, brick);
    if (k.lod === 0) fittings(N);
  },
} satisfies Site;
