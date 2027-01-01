import { MODE, SURF, TRIM, at, cloneStyle, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

type Q = [number, number];
interface Glaze { mode?: number; cols?: number; rows?: number; frame?: number; glass?: number; wall?: Surf; bits?: number; fw?: number; lo?: number; hi?: number; trim?: number; ext?: Q; depth?: number; recess?: number; accent?: number; group?: number; fine?: boolean }
interface Plan { reg: Reg; ids: Map<string, number> }
const plans = new WeakMap<MassSite, Plan>();
const sink: MeshBuf = new Proxy({} as MeshBuf, { get: (_, key) => (key === 'nv' || key === 'ni' ? 0 : () => sink) });
const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const laying = (k: MassSite) => plans.has(k);
const dim = (m: Surf, f: number): Surf => ({ s: m.s, c: shade(m.c, f) });

function register(k: MassSite, w: Wall, win: Win): number {
  const plan = plans.get(k)!, key = JSON.stringify({ ...win, seed: 0 });
  let id = plan.ids.get(key);
  if (id === undefined) {
    const st = cloneStyle(w.style);
    st.win = win; st.ground = st.top = undefined;
    plan.ids.set(key, (id = plan.reg(k.detail, st)[0]));
  }
  return id;
}

class Pen {
  readonly k: MassSite; readonly w: Wall; readonly e: Edge; readonly B: number; readonly off: number; readonly wall: Surf; readonly o: number;
  constructor(k: MassSite, w: Wall, o = 0) {
    this.k = k; this.w = w; this.e = w.e; this.B = k.model.base; this.wall = w.style.wall; this.o = o;
    this.off = o + (k.lod > 1 ? 0.12 : k.lod ? 0.06 : 0.03);
  }
  get L() { return this.e.len; }
  get near() { return this.k.lod === 0 && !laying(this.k); }
  get mid() { return this.k.lod < 2 && !laying(this.k); }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.B + y, this.o + o); }
  use(m: Surf) { this.k.m.paint(m, 0, this.k.gr); return this; }
  quad(m: Surf, a: number, b: number, y0: number, y1: number, o = this.off - this.o) {
    this.use(m); this.k.m.wall(this.e, a, b, this.B + y0, this.B + y1, a, y0, this.o + o);
  }
  box(m: Surf, a: number, b: number, y0: number, y1: number, d: number, far = false) {
    const k = this.k;
    if (k.lod > 1) { if (far) this.quad(m, a, b, y0, y1); return; }
    this.use(m);
    if (this.o) k.m.ebox(this.e, a, b, this.B + y0, this.B + y1, this.o, this.o + d);
    else k.m.relief(this.e, a, b, this.B + y0, this.B + y1, d, k.lod === 1 && y1 - y0 < b - a);
  }
  block(m: Surf, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
    this.use(m); this.k.m.ebox(this.e, a, b, this.B + y0, this.B + y1, this.o + o0, this.o + o1, open);
  }
  face(pts: Q[], o: number, back = false) {
    const g = back ? -1 : 1;
    this.k.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx * g, 0, this.e.nz * g);
  }
  slab(m: Surf, pts: Q[], o0: number, o1: number) {
    this.use(m); this.face(pts, o1);
    if (this.k.lod) return;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    pts.forEach((A, i) => {
      const C = pts[(i + 1) % pts.length], dx = (A[0] + C[0]) / 2 - cx, dy = (A[1] + C[1]) / 2 - cy;
      this.k.m.faceTo([this.p(A[0], A[1], o0), this.p(C[0], C[1], o0), this.p(C[0], C[1], o1), this.p(A[0], A[1], o1)], this.e.tx * dx, dy, this.e.tz * dx);
    });
  }
  bar(a: Q, b: Q, w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
    this.face([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], o);
  }
  disc(c: number, y: number, rx: number, ry: number, n: number): Q[] {
    return Array.from({ length: n }, (_, i): Q => [c + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)]);
  }
  coat(m: Surf, a: number, b: number, y0: number, y1: number) {
    if (laying(this.k)) fitOf(this.w).cuts.push({ s0: a, s1: b, y0: y0 <= 0 ? -1e4 : this.B + y0, y1: this.B + y1, coat: m, blank: true });
  }
  step(m: Surf, a: number, b: number, y0: number, y1: number, depth: number) {
    if (!laying(this.k)) return undefined;
    const fit = fitOf(this.w), Y0 = this.B + y0, Y1 = this.B + y1;
    fit.cuts.push({ s0: a, s1: b, y0: depth < 0 && y0 <= 0 ? -1e4 : Y0, y1: Y1 });
    const P = { src: {}, index: fit.panels.length, s0: a, s1: b, y0: Y0, y1: Y1, wall: m, depth, id: 0, rows: 0, n: 0, bw: 0, a, base: Y0, pattern: 'none', blank: true, entered: false };
    fit.panels.push(P);
    return P;
  }
  row(a: number, n: number, pitch: number, w: number, y: number, h: number, g: Glaze = {}, storeys = 1) {
    if (!laying(this.k) || n < 1) return;
    const lo = g.lo ?? 0.1, hi = g.hi ?? 0.1, fh = lo + h + hi, src = this.w.style.win, mode = g.mode ?? MODE.punched, depth = g.depth ?? 0;
    const win: Win = { ...src, mode, w, h, sill: lo, floorH: fh, recess: g.recess ?? 0.18, cols: g.cols ?? 2, rows: g.rows ?? 2, barred: g.fine ?? true, trim: g.trim ?? TRIMC, trimBits: g.bits ?? 0,
      frame: g.frame ?? FRAMEC, frameW: g.fw ?? 0.09, group: g.group ?? 1, band: 0, lift: 0, uneven: 0, fit: 0, glass: g.glass ?? GLASSC, lit: src.lit || 0.4, accent: g.accent ?? src.accent, cut: 1, deep: undefined, splay: undefined, slab: undefined };
    const id = register(this.k, this.w, win), s0 = a - (g.ext?.[0] ?? 0), s1 = a + n * pitch + (g.ext?.[1] ?? 0), y0 = this.B + y - lo, y1 = y0 + storeys * fh, fit = fitOf(this.w);
    fit.cuts.push({ s0, s1, y0, y1 });
    fit.panels.push({ src: {}, index: fit.panels.length + this.w.i * 5, s0, s1, y0, y1, wall: g.wall ?? this.wall, depth, win, id, rows: storeys, n, bw: pitch, a, base: y0, pattern: mode === MODE.arched ? 'arched' : 'punched', blank: false });
  }
  one(c: number, w: number, y: number, h: number, g: Glaze = {}) { this.row(c - w / 2 - 0.1, 1, w + 0.2, w, y, h, g); }
}

function arrangeWith(build: (k: MassSite) => void) {
  return (city: City, model: Model, reg: Reg) => {
    const plan: Plan = { reg, ids: new Map() };
    model.masses.forEach((mass, index) => {
      const detail = model.detail![index];
      const dry = { castLight: () => {} };
      const k: MassSite = { ...dry, m: sink, col: null, lod: 0, fine: true, gr: 0, pane: () => {}, model, mass, detail, index, doors: model.doors!.filter((o) => o.mass === index),
        top: mass.y1 + detail.style.parapet, close: false, kit: { id: () => 0 }, signs: [], groundY: (x, z) => city.groundY(x, z) };
      plans.set(k, plan);
      build(k);
    });
  };
}

const TRIMC = 0xd2c6ae, FRAMEC = 0xe9e8e3, GLASSC = 0x66707a;
const STONE: Surf = { s: SURF.dressed, c: TRIMC };
const LIME: Surf = { s: SURF.stone, c: 0xcbbfa8 };
const SHADE: Surf = { s: SURF.dressed, c: 0xb0a48e };
const GROOVE: Surf = { s: SURF.plain, c: 0x9a8e7a };
const CARVE: Surf = { s: SURF.dressed, c: 0xbcae94 };
const WHITE: Surf = { s: SURF.plain, c: 0xe4e3de };
const BLIND: Surf = { s: SURF.plain, c: 0xcfcabd };
const STEP: Surf = { s: SURF.concrete, c: 0xb0aba1 };
const CONC: Surf = { s: SURF.concrete, c: 0x9e9b95 };
const IRON: Surf = { s: SURF.plain, c: 0x2c2c2e };
const FASCIA: Surf = { s: SURF.plain, c: 0x4a4d50 };
const WOOD: Surf = { s: SURF.wood, c: 0x6a5a4e };

const FLOOR = 1.2, BELT = 1.0, SILL = 2.25, HEAD = 5.6, ARCH = 7.25, EAVE = 9.2, TOP = 10.25, DECK = 9.3;
const REC = 0.16;
const SASH: Glaze = { cols: 2, rows: 2, fw: 0.1, recess: REC, lo: 0.05, hi: 0.05 };
const CELLAR: Glaze = { cols: 1, rows: 1, fw: 0.07, recess: REC, frame: 0x55585a, glass: 0x3a4044, wall: LIME, lo: 0.05, hi: 0.05 };

function rel(P: Pen, m: Surf, a: number, b: number, y0: number, y1: number, d: number, f = 7, o0 = 0) {
  const k = P.k, M = k.m, e = P.e;
  P.use(m);
  M.wall(e, a, b, P.B + y0, P.B + y1, a, y0, P.o + d);
  if (f & 1) M.faceTo([P.p(a, y1, o0), P.p(b, y1, o0), P.p(b, y1, d), P.p(a, y1, d)], 0, 1, 0);
  if (f & 2) M.faceTo([P.p(a, y0, o0), P.p(b, y0, o0), P.p(b, y0, d), P.p(a, y0, d)], 0, -1, 0);
  if (f & 4) for (const [x, g] of [[a, -1], [b, 1]]) M.faceTo([P.p(x, y0, o0), P.p(x, y0, d), P.p(x, y1, d), P.p(x, y1, o0)], e.tx * g, 0, e.tz * g);
}
function trim(P: Pen, m: Surf, a: number, b: number, y0: number, y1: number, d: number, f = 7) {
  if (P.near) rel(P, m, a, b, y0, y1, d, f);
  else if (P.mid) P.quad(m, a, b, y0, y1);
}
function mould(P: Pen, m: Surf, a: number, b: number, prof: Q[], ends = 3) {
  const M = P.k.m, e = P.e;
  P.use(m);
  for (let i = 1; i < prof.length; i++) {
    const [o0, y0] = prof[i - 1], [o1, y1] = prof[i], dy = y1 - y0, dout = o1 - o0;
    if (Math.abs(dy) + Math.abs(dout) < 1e-4) continue;
    M.faceTo([P.p(a, y0, o0), P.p(b, y0, o0), P.p(b, y1, o1), P.p(a, y1, o1)], e.nx * dy, -dout, e.nz * dy);
  }
  for (const [x, g, bit] of [[a, -1, 1], [b, 1, 2]]) if (ends & bit) {
    const back = Math.min(0, prof[0][0]);
    for (let i = 1; i < prof.length; i++) {
      const [o0, y0] = prof[i - 1], [o1, y1] = prof[i];
      if (y1 - y0 > 1e-3) M.faceTo([P.p(x, y0, back), P.p(x, y0, o0), P.p(x, y1, o1), P.p(x, y1, back)], e.tx * g, 0, e.tz * g);
    }
  }
}
function gbar(P: Pen, a: Q, b: Q, w: number) {
  if (P.mid) P.use(WHITE).bar(a, b, w, P.k.m.facade?.whole ? -(REC + 0.02) + 0.1 : P.off + 0.01);
}
function sash(P: Pen, a: number, n: number, pitch: number, w: number, y: number, h: number, t: number, g: Glaze) {
  P.row(a, n, pitch, w, y, h, g);
  for (let i = 0; i < n; i++) {
    const c = a + (i + 0.5) * pitch;
    gbar(P, [c - w / 2, y + h - t - 0.1], [c + w / 2, y + h - t - 0.1], 0.2);
  }
}
const ground = (P: Pen, s: number, o: number) => { const [x, z] = pt2(P.e, s, o); return P.k.groundY(x, z) - P.B; };
const sub = (P: Pen, e: Edge): Pen => new Pen(P.k, { ...P.w, e });

function quoins(P: Pen, x: number, dir: number, y0 = SILL, y1 = ARCH) {
  const span = (w: number): Q => (dir > 0 ? [x, x + w] : [x - w, x]);
  if (!P.near) { const [a, b] = span(0.95); if (!laying(P.k)) P.quad(STONE, a, b, y0, y1); return; }
  const n = 13, h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const [a, b] = span(i % 2 ? 0.8 : 1.15), lo = y0 + i * h;
    rel(P, STONE, a - (dir < 0 ? 0 : 0.07), b + (dir < 0 ? 0.07 : 0), lo + 0.02, lo + h - 0.03, 0.08, 6);
  }
}

function corbels(P: Pen, c: number, hw: number, y: number, d = 0.16) {
  if (!P.near) return;
  for (const s of [-1, 1]) {
    const x = c + s * hw;
    rel(P, STONE, x - 0.17, x + 0.17, y - 0.5, y, d, 6);
    rel(P, STONE, x - 0.12, x + 0.12, y - 0.62, y - 0.5, d * 0.7, 2);
  }
}

function hood(P: Pen, c: number, hw: number, y: number) {
  if (!P.mid) return;
  if (!P.near) { rel(P, STONE, c - hw - 0.15, c + hw + 0.15, y - 0.3, y + 0.25, 0.3, 3); return; }
  rel(P, STONE, c - hw, c + hw, y - 0.32, y, 0.2, 6);
  mould(P, STONE, c - hw - 0.16, c + hw + 0.16, [[0, y], [0.3, y], [0.42, y + 0.12], [0.42, y + 0.26], [0.2, y + 0.42], [0, y + 0.42]]);
}

function bay(P: Pen, c: number, w = 1.7, cellar = true) {
  const a = c - w / 2, b = c + w / 2;
  sash(P, a - 0.1, 1, w + 0.2, w, SILL, HEAD - SILL, 0.6, SASH);
  if (cellar) P.one(c, 1.5, -0.15, 0.85, CELLAR);
  if (!P.mid) return;
  for (const s of [-1, 1]) {
    const x = c + s * w / 2, sp = (u: number, v: number): Q => (s > 0 ? [x + u, x + v] : [x - v, x - u]);
    trim(P, STONE, ...sp(0, 0.36), SILL, HEAD + 0.3, 0.14, 4);
    if (P.near) {
      rel(P, STONE, ...sp(0.2, 0.42), SILL, HEAD + 0.32, 0.2, 4);
      rel(P, STONE, ...sp(0.36, 0.52), HEAD - 0.1, HEAD + 0.32, 0.2);
    }
  }
  trim(P, STONE, a, b, HEAD, HEAD + 0.32, 0.16, 2);
  hood(P, c, w / 2 + 0.5, HEAD + 0.62);
  if (P.near) rel(P, STONE, a - 0.5, b + 0.5, SILL - 0.2, SILL, 0.28);
  corbels(P, c, w / 2 + 0.2, SILL - 0.2);
}

function base(P: Pen, a: number, b: number, gap?: Q, ends = 3) {
  P.coat(LIME, a, b, 0, SILL);
  if (!P.mid) return;
  const runs: Q[] = gap ? [[a, gap[0]], [gap[1], b]] : [[a, b]];
  runs.forEach(([u, v], i) => {
    const e = (i === 0 ? ends & 1 : 1) | (i === runs.length - 1 ? ends & 2 : 2);
    const u2 = u - (e & 1 && i === 0 ? 0.2 : 0), v2 = v + (e & 2 && i === runs.length - 1 ? 0.2 : 0);
    if (P.near) {
      mould(P, SHADE, u2, v2, [[0, BELT - 0.3], [0.1, BELT - 0.25], [0.22, BELT - 0.12], [0.22, BELT + 0.08], [0.05, BELT + 0.14]], e);
      mould(P, STONE, u, v, [[0, SILL - 0.28], [0.08, SILL - 0.26], [0.14, SILL - 0.14], [0.14, SILL], [0, SILL]], e);
    } else {
      rel(P, SHADE, u2, v2, BELT - 0.25, BELT + 0.1, 0.2, 1);
      P.quad(STONE, u, v, SILL - 0.25, SILL);
    }
  });
}

function order(P: Pen, a: number, b: number, o = 0, ends = 3) {
  P.coat(STONE, a, b, ARCH, DECK + 1);
  if (laying(P.k)) return;
  const ext = (d: number): Q => [a - (ends & 1 ? d : 0), b + (ends & 2 ? d : 0)];
  if (P.k.lod > 1) { rel(P, STONE, ...ext(0.5), 8.6, EAVE, o + 0.6, 0); return; }
  if (o > 0) rel(P, STONE, a, b, ARCH, DECK, o, 5);
  if (!P.near) {
    rel(P, SHADE, a, b, 8.35, 8.7, o + 0.15, 0);
    rel(P, STONE, ...ext(o + 0.75), 8.7, EAVE, o + 0.75, 7);
    return;
  }
  const F = (p: Q[]): Q[] => p.map(([d, y]): Q => [o + d, y]);
  mould(P, STONE, ...ext(0.12), F([[0, ARCH], [0.07, ARCH], [0.07, ARCH + 0.22], [0.12, ARCH + 0.24], [0.16, ARCH + 0.36], [0.16, ARCH + 0.42], [0.02, ARCH + 0.44]]), ends);
  mould(P, STONE, ...ext(0.1), F([[0, 8.28], [0.08, 8.3], [0.14, 8.42], [0.14, 8.72]]), ends);
  P.quad(SHADE, a, b, 8.44, 8.72, o + 0.15);
  const n = Math.round((b - a) / 0.62), pitch = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const x = a + (i + 0.5) * pitch;
    rel(P, STONE, x - 0.12, x + 0.12, 8.5, 8.72, o + 0.62, 6, o + 0.14);
  }
  mould(P, STONE, ...ext(o + 0.8), F([[0.1, 8.72], [0.72, 8.72], [0.72, 8.98], [0.82, 9.08], [0.84, EAVE], [-0.4 - o, EAVE]]), ends);
}

function balustrade(P: Pen, a: number, b: number, gaps: Q[], o = 0, piers: Q[] = []) {
  if (laying(P.k)) return;
  const y0 = EAVE, y1 = TOP, back = -0.35, f = o + 0.02, M = P.k.m;
  if (!P.near) {
    if (P.k.lod > 1) { rel(P, STONE, a, b, y0, y1, f, 0); return; }
    rel(P, STONE, a, b, y0, y1, f, 5, back);
    P.use(STONE); P.face([[a, DECK], [b, DECK], [b, y1], [a, y1]], back, true);
    if (P.mid) for (const [u, v] of gaps) P.quad(GROOVE, u, v, y0 + 0.35, y1 - 0.22, f + 0.03);
    return;
  }
  const lo = y0 + 0.32, hi = y1 - 0.2;
  rel(P, STONE, a, b, y0, lo, f, 5, back);
  rel(P, STONE, a, b, hi, y1, f + 0.06, 7, back - 0.04);
  P.use(STONE);
  P.face([[a, DECK], [b, DECK], [b, lo], [a, lo]], back, true);
  P.face([[a, hi], [b, hi], [b, y1], [a, y1]], back - 0.04, true);
  let x = a;
  const solid = (u: number, v: number) => {
    if (v - u < 0.05) return;
    rel(P, STONE, u, v, lo, hi, f, 4, back);
    P.face([[u, DECK], [v, DECK], [v, hi], [u, hi]], back, true);
  };
  for (const [u, v] of gaps) {
    solid(x, u); x = v;
    const n = Math.max(3, Math.round((v - u) / 0.36)), p = (v - u) / n, mid = (f + back) / 2;
    P.use(STONE);
    for (let i = 0; i < n; i++) {
      const c = u + (i + 0.5) * p, [X, Z] = pt2(P.e, c, P.o + mid);
      if (P.k.close) {
        M.cyl(X, P.B + lo, Z, 0.12, 0.06, hi - lo, 5, false);
      } else rel(P, STONE, c - 0.08, c + 0.08, lo, hi, mid + 0.08, 4, mid - 0.08);
    }
  }
  solid(x, b);
  for (const [u, v] of piers) {
    rel(P, STONE, u, v, y0, y1 - 0.1, f + 0.08, 4, f);
    rel(P, STONE, u - 0.05, v + 0.05, y1 - 0.1, y1 + 0.04, f + 0.13, 7, back);
    if (v - u > 1.2) P.quad(SHADE, u + 0.25, v - 0.25, lo + 0.12, hi - 0.1, f + 0.09);
  }
}
const twin = (cs: number[], hw = 1.75): Q[] => cs.flatMap((c): Q[] => [[c - hw, c - 0.2], [c + 0.2, c + hw]]);

function pilaster(P: Pen, c: number, d: number) {
  const hw = 0.4, y0 = 1.6, cap = ARCH - 0.55, f = d + 0.2;
  if (!P.near) { rel(P, STONE, c - hw, c + hw, y0, ARCH, f, 4, d); return; }
  rel(P, STONE, c - hw - 0.08, c + hw + 0.08, y0 - 0.15, y0 + 0.05, f + 0.08, 5, d);
  rel(P, STONE, c - hw - 0.04, c + hw + 0.04, y0 + 0.05, y0 + 0.18, f + 0.04, 5, d);
  rel(P, STONE, c - hw, c + hw, y0 + 0.18, cap, f, 4, d);
  const n = 7, h = (cap - y0 - 0.18) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + 0.18 + i * h;
    if (i) rel(P, STONE, c - hw - 0.05, c + hw + 0.05, y - 0.07, y + 0.07, f + 0.05, 2, d);
    P.use(GROOVE);
    const fl = 4;
    for (let j = 0; j < fl; j++) {
      const x = c - hw + 0.1 + ((2 * hw - 0.2) * j) / (fl - 1);
      P.bar([x, y + 0.13], [x, y + h - 0.13], 0.035, f + 0.01);
    }
  }
  rel(P, SHADE, c - hw, c + hw, cap, cap + 0.42, f, 4, d);
  rel(P, STONE, c - hw - 0.08, c + hw + 0.08, cap + 0.42, ARCH, f + 0.1, 6, d);
  rel(P, STONE, c - 0.2, c + 0.2, cap + 0.12, cap + 0.36, f + 0.06, 6, f);
  for (const s of [-1, 1]) {
    const x = c + s * 0.33, y = cap + 0.24;
    P.slab(STONE, P.disc(x, y, 0.17, 0.17, 8), f - 0.1, f + 0.1);
    P.use(GROOVE).face(P.disc(x, y, 0.07, 0.07, 6), f + 0.11);
    rel(P, STONE, x - 0.06, x + 0.06, cap - 0.45, cap + 0.1, f + 0.06, 6, f);
  }
  P.use(STONE).face(P.disc(c, cap + 0.3, 0.09, 0.09, 6), f + 0.08);
}

function flatArch(P: Pen, a: number, b: number, y0: number, d: number) {
  const y1 = ARCH;
  rel(P, STONE, a, b, y0, y1, d, P.near ? 2 : 0);
  if (!P.near) return;
  const c = (a + b) / 2, hw = (b - a) / 2;
  for (const t of [-0.8, -0.42, 0, 0.42, 0.8]) {
    const x = c + t * hw, w = t ? 0.16 : 0.2, lean = t * 0.18;
    P.slab(STONE, [[x - w, y0 - (t ? 0.04 : 0.1)], [x + w, y0 - (t ? 0.04 : 0.1)], [x + w + lean + 0.04, y1], [x - w + lean - 0.04, y1]], d, d + (t ? 0.08 : 0.14));
  }
}

function scroll(P: Pen, pts: Q[], w0: number, w1: number, o: number, t: number) {
  const M = P.k.m, n = pts.length - 1;
  const side = (i: number, g: number): Q => {
    const A = pts[Math.max(0, i - 1)], B = pts[Math.min(n, i + 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, w = (w0 + ((w1 - w0) * i) / n) / 2;
    return [pts[i][0] - ((B[1] - A[1]) / l) * w * g, pts[i][1] + ((B[0] - A[0]) / l) * w * g];
  };
  for (let i = 0; i < n; i++) {
    const A = side(i, 1), B = side(i + 1, 1), C = side(i + 1, -1), D = side(i, -1);
    P.use(CARVE).face([A, B, C, D], o + t);
    if (!P.near) continue;
    P.use(SHADE);
    for (const [u, v] of [[A, B], [D, C]]) {
      const dx = (u[0] + v[0]) / 2 - (pts[i][0] + pts[i + 1][0]) / 2, dy = (u[1] + v[1]) / 2 - (pts[i][1] + pts[i + 1][1]) / 2;
      M.faceTo([P.p(u[0], u[1], o), P.p(v[0], v[1], o), P.p(v[0], v[1], o + t), P.p(u[0], u[1], o + t)], P.e.tx * dx, dy, P.e.tz * dx);
    }
  }
}

function cartouche(P: Pen, c: number, o: number) {
  if (laying(P.k)) return;
  const y = EAVE;
  if (!P.near) {
    const core: Q[] = [[c - 0.9, y], [c + 0.9, y], [c + 0.7, y + 2.2], [c, y + 2.75], [c - 0.7, y + 2.2]];
    P.use(CARVE).face(core, o + 0.3); P.face(core, o - 0.3, true);
    rel(P, CARVE, c - 1.7, c + 1.7, y, y + 1.15, o + 0.25, 1, o);
    return;
  }
  const core: Q[] = [[c - 1.0, y], [c + 1.0, y], [c + 0.85, y + 1.7], [c + 0.5, y + 2.4], [c - 0.5, y + 2.4], [c - 0.85, y + 1.7]];
  P.slab(CARVE, core, -0.3, o + 0.25);
  P.face(core, -0.3, true);
  rel(P, CARVE, c - 1.75, c + 1.75, y, y + 1.1, o + 0.18, 5, o - 0.2);
  const shield = (f: number): Q[] => [[c, y + 1.3 - 0.62 * f], [c + 0.36 * f, y + 1.3 - 0.3 * f], [c + 0.42 * f, y + 1.3 + 0.3 * f], [c + 0.3 * f, y + 1.3 + 0.5 * f], [c - 0.3 * f, y + 1.3 + 0.5 * f], [c - 0.42 * f, y + 1.3 + 0.3 * f], [c - 0.36 * f, y + 1.3 - 0.3 * f]];
  P.slab(STONE, shield(1.15), o + 0.25, o + 0.4);
  P.slab(CARVE, shield(0.85), o + 0.4, o + 0.46);
  const curl = (x: number, yy: number, r: number, a0: number, s: number, w: number, o0: number, t: number) => {
    const pts: Q[] = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12, q = r * (1 - 0.75 * u), an = a0 + u * 6.5; pts.push([c + s * (x + q * Math.cos(an)), y + yy + q * Math.sin(an)]); }
    scroll(P, pts, w, w * 0.45, o0, t);
  };
  for (const s of [-1, 1]) {
    const swag: Q[] = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; swag.push([c + s * (0.65 + 1.0 * t), y + 1.8 - 1.3 * Math.sin(t * 2.2)]); }
    scroll(P, swag, 0.3, 0.4, o + 0.2, 0.22);
    curl(1.35, 0.9, 0.32, -0.6, s, 0.22, o + 0.25, 0.25);
    curl(0.68, 1.9, 0.2, -1.5, s, 0.16, o + 0.25, 0.24);
    curl(0.3, 2.45, 0.27, 0.5, s, 0.2, -0.1, o + 0.55);
    curl(0.34, 0.36, 0.28, 2.6, s, 0.2, o + 0.25, 0.18);
    for (let i = 0; i < 3; i++) scroll(P, [[c + s * 0.55, y + 0.3], [c + s * (0.85 + i * 0.12), y + 0.12 + i * 0.14], [c + s * (1.05 + i * 0.1), y + 0.05 + i * 0.16]], 0.16, 0.04, o + 0.2, 0.15);
  }
  const garland: Q[] = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; garland.push([c - 0.6 + 1.2 * t, y + 2.05 - 0.2 * Math.sin(t * Math.PI)]); }
  scroll(P, garland, 0.26, 0.26, o + 0.25, 0.24);
  P.slab(CARVE, P.disc(c, y + 2.62, 0.32, 0.22, 8), -0.1, o + 0.35);
}

function railing(P: Pen, path: P3[], m: Surf = WHITE, h = 0.9, pitch = 0.16) {
  const k = P.k, M = k.m;
  if (laying(k) || k.lod > 1) return;
  P.use(m);
  for (let i = 1; i < path.length; i++) {
    const A = path[i - 1], B = path[i], at3 = (t: number, up: number) => P.p(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + up, A[2] + (B[2] - A[2]) * t);
    const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
    M.beam(at3(0, h), at3(1, h), 0.05);
    if (k.lod) continue;
    M.beam(at3(0, 0.12), at3(1, 0.12), 0.03);
    const n = Math.max(1, Math.round(L / (k.close ? pitch * 1.3 : pitch * 2.5)));
    const along = Math.abs(B[0] - A[0]) > Math.abs(B[2] - A[2]);
    for (let j = 0; j <= n; j++) {
      const t = j / n, s = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, o = A[2] + (B[2] - A[2]) * t;
      const ds = along ? 0.015 : 0, dO = along ? 0 : 0.015;
      const q = [P.p(s - ds, y, o - dO), P.p(s + ds, y, o + dO), P.p(s + ds, y + h, o + dO), P.p(s - ds, y + h, o - dO)];
      const nx = along ? P.e.nx : P.e.tx, nz = along ? P.e.nz : P.e.tz;
      M.faceTo(q, nx, 0, nz); M.faceTo(q, -nx, 0, -nz);
    }
  }
}

function flight(P: Pen, c: number, hw: number, land: number, end: number) {
  const k = P.k, M = k.m, g = ground(P, c, end), rise = FLOOR - g, n = Math.round(rise / 0.17), r = rise / n, t = (end - land) / n, a = c - hw, b = c + hw, foot = g - 0.6;
  const slope: P3[] = [P.p(a, FLOOR, land), P.p(b, FLOOR, land), P.p(b, g, end), P.p(a, g, end)];
  if (k.col) {
    M.faceTo([P.p(a, FLOOR, 0), P.p(b, FLOOR, 0), P.p(b, FLOOR, land), P.p(a, FLOOR, land)], 0, 1, 0);
    M.faceTo(slope, 0, 1, 0);
  } else if (k.lod) {
    P.use(STEP); M.faceTo([P.p(a, FLOOR, 0), P.p(b, FLOOR, 0), P.p(b, FLOOR, land), P.p(a, FLOOR, land)], 0, 1, 0); M.faceTo(slope, 0, 1, 0);
  } else {
    rel(P, STEP, a, b, foot, FLOOR, land, 1);
    for (let i = 1; i < n; i++) rel(P, STEP, a, b, foot, FLOOR - i * r, land + i * t, 1, land + (i - 1) * t);
  }
  const w = 0.32, up = 0.3;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? a - w : b, x1 = x0 + w, top = FLOOR + up, low = g + up + 0.15;
    if (!k.col) P.use(CONC);
    for (const [x, d] of [[x0, -1], [x1, 1]]) M.faceTo([P.p(x, foot, 0), P.p(x, foot, end), P.p(x, low, end), P.p(x, top, land), P.p(x, top, 0)], P.e.tx * d, 0, P.e.tz * d);
    M.faceTo([P.p(x0, top, 0), P.p(x1, top, 0), P.p(x1, top, land), P.p(x0, top, land)], 0, 1, 0);
    M.faceTo([P.p(x0, top, land), P.p(x1, top, land), P.p(x1, low, end), P.p(x0, low, end)], 0, 1, 0);
    M.faceTo([P.p(x0, foot, end), P.p(x1, foot, end), P.p(x1, low, end), P.p(x0, low, end)], P.e.nx, 0, P.e.nz);
    const x = c + s * (hw - 0.1);
    if (!k.col) railing(P, [[x, FLOOR, 0.3], [x, FLOOR, land], [x, g + r, end - t]], WHITE, 0.95);
  }
}

function grand(P: Pen, c: number) {
  const k = P.k, M = k.m, land = 1.0, end = 4.3, g = ground(P, c, end), rise = FLOOR - g, n = 9, r = rise / n, t = (end - land) / n, foot = g - 0.6;
  const hw = (o: number) => { const u = Math.max(0, (o - land) / (end - land)); return 1.45 + 0.75 * u * u; };
  const seg = k.col ? 4 : k.lod > 1 ? 1 : k.lod ? 3 : 9;
  const os = [0, land, ...Array.from({ length: seg }, (_, i) => land + ((end - land) * (i + 1)) / seg)];
  const deck = (o: number) => (o <= land ? FLOOR : FLOOR - (rise * (o - land)) / (end - land));
  if (k.col || k.lod) {
    if (!k.col) P.use(STEP);
    for (let i = 1; i < os.length; i++) {
      const p = os[i - 1], q = os[i];
      M.faceTo([P.p(c - hw(p), deck(p), p), P.p(c + hw(p), deck(p), p), P.p(c + hw(q), deck(q), q), P.p(c - hw(q), deck(q), q)], 0, 1, 0);
    }
  } else {
    rel(P, STEP, c - 1.45, c + 1.45, foot, FLOOR, land, 1);
    for (let i = 1; i < n; i++) { const q = land + i * t, w = hw(q) + 0.05; rel(P, STEP, c - w, c + w, foot, FLOOR - i * r, q, 1, q - t); }
  }
  const W = 0.5, top = (o: number) => deck(o) + 0.35 + (o > land ? 0.25 * ((o - land) / (end - land)) : 0);
  for (const s of [-1, 1]) {
    if (!k.col) P.use(LIME);
    for (let i = 1; i < os.length; i++) {
      const p = os[i - 1], q = os[i], i0 = c + s * hw(p), i1 = c + s * hw(q), o0 = i0 + s * W, o1 = i1 + s * W;
      M.faceTo([P.p(i0, top(p), p), P.p(o0, top(p), p), P.p(o1, top(q), q), P.p(i1, top(q), q)], 0, 1, 0);
      M.faceTo([P.p(o0, foot, p), P.p(o1, foot, q), P.p(o1, top(q), q), P.p(o0, top(p), p)], P.e.tx * s, 0, P.e.tz * s);
      M.faceTo([P.p(i0, foot, p), P.p(i1, foot, q), P.p(i1, top(q), q), P.p(i0, top(p), p)], -P.e.tx * s, 0, -P.e.tz * s);
    }
    const [X, Z] = pt2(P.e, c + s * (hw(end) + W / 2), end);
    if (k.col || k.lod < 2) M.cyl(X, P.B + foot, Z, 0.48, 0.48, top(end) - foot, k.lod ? 6 : 10);
    if (!k.col && !k.lod) M.cyl(X, P.B + top(end) - 0.15, Z, 0.53, 0.53, 0.17, 12);
    if (!k.col) railing(P, [0.4, land, land + 1.1, land + 2.2, end - 0.4].map((o): P3 => [c + s * (hw(o) - 0.12), deck(o), o]), WHITE, 0.95);
  }
}

function doors(P: Pen, d: Door, head: number) {
  if (!P.mid) return;
  const c = d.s, hw = d.w / 2, a = c - hw, b = c + hw, y = FLOOR + d.h, o = 0.13;
  if (head > y + 0.2) P.k.pane(P.e, a, b, P.B + y, P.B + head, 0.1, { ...P.w.style.win, frame: FRAMEC });
  P.use(WHITE);
  P.bar([a, y], [b, y], 0.16, o);
  P.bar([c, FLOOR], [c, head], 0.14, o);
  for (const x of [a + 0.05, b - 0.05]) P.bar([x, FLOOR], [x, head], 0.1, o);
  if (P.near) { P.bar([a, FLOOR + 0.12], [b, FLOOR + 0.12], 0.24, o); P.bar([a, FLOOR + 1.05], [b, FLOOR + 1.05], 0.12, o); P.bar([a, head - 0.04], [b, head - 0.04], 0.08, o); }
}

const PITCH = 5.3, OPEN = 1.5, PIER = PITCH / 2 - OPEN, PAV = 1.5 * PITCH + PIER + 0.3, FWD = 0.3;

function east(P: Pen, door: Door | undefined) {
  const L = P.L, c = L / 2, a = c - PAV, b = c + PAV, ends = [a / 2 + 0.1, L - a / 2 - 0.1];
  base(P, 0, L, [c - 1.5, c + 1.5]);
  P.coat(STONE, a, b, SILL, ARCH);
  for (const x of ends) bay(P, x);
  const head = ARCH - 0.5, pairs = [-1.5, -0.5, 0.5, 1.5].map((i) => c + i * PITCH);
  for (const s of [-1, 1]) {
    const x = c + s * PITCH;
    sash(P, x - OPEN - 0.05, 1, 2 * OPEN + 0.1, 2 * OPEN, SILL, head - SILL, 1.0, { ...SASH, cols: 1, wall: STONE });
    for (const q of [-0.75, 0.75]) gbar(P, [x + q, SILL], [x + q, head], 0.2);
    P.one(x, 1.6, -0.15, 0.85, CELLAR);
  }
  order(P, 0, a, 0, 1); order(P, b, L, 0, 2); order(P, a, b, FWD, 3);
  if (laying(P.k)) return;
  quoins(P, 0, 1); quoins(P, L, -1);
  balustrade(P, 0, a, twin([ends[0]], 1.6)); balustrade(P, b, L, twin([ends[1]], 1.6));
  balustrade(P, a, b, twin([c - PITCH, c + PITCH], 1.55), FWD, pairs.map((x): Q => [x - 1.0, x + 1.0]));
  cartouche(P, c, FWD);
  if (door && P.mid) grand(P, c);
  if (!P.mid) { P.quad(STONE, a, b, BELT, ARCH); return; }

  for (const x of pairs) {
    rel(P, LIME, x - PIER, x + PIER, -1.2, ARCH, FWD, 4);
    if (P.near) {
      mould(P, SHADE, x - PIER - 0.2, x + PIER + 0.2, [[FWD, BELT - 0.3], [FWD + 0.1, BELT - 0.25], [FWD + 0.22, BELT - 0.12], [FWD + 0.22, BELT + 0.08], [FWD, BELT + 0.14]]);
      rel(P, STONE, x - 1.1, x + 1.1, BELT + 0.14, 1.45, FWD + 0.28, 5, FWD);
    } else if (P.mid) P.quad(SHADE, x - PIER, x + PIER, BELT - 0.25, BELT + 0.1, FWD + 0.05);
    if (P.mid) for (const s of [-1, 1]) pilaster(P, x + s * 0.52, FWD);
  }
  for (const [x, g] of [[a, 1], [b, -1]]) {
    const u = Math.min(x, x + g * 0.35), v = Math.max(x, x + g * 0.35);
    rel(P, STONE, u, v, -1.2, ARCH, FWD + 0.15, 4);
    if (P.near) for (let y = 1.6; y < ARCH - 0.3; y += 0.73) rel(P, STONE, u - 0.04, v + 0.04, y, y + 0.14, FWD + 0.2, 7, FWD);
  }
  if (!P.mid) return;
  for (const s of [-1, 1]) {
    const x = c + s * PITCH, l = x - OPEN, r = x + OPEN;
    flatArch(P, l, r, head, FWD);
    if (P.near) {
      rel(P, STONE, l, r, SILL - 0.2, SILL, 0.3);
      corbels(P, x, 0.75, SILL - 0.2);
      for (let y = SILL + 0.5; y < head - 0.2; y += 0.73) for (const q of [l, r - 0.14]) rel(P, STONE, q, q + 0.14, y, y + 0.36, 0.14);
    }
  }
  flatArch(P, c - OPEN, c + OPEN, head, FWD);
  const dw = (door?.w ?? 1.9) / 2, lint = 4.55, corn = 5.5;
  if (door) doors(P, door, lint);
  for (const s of [-1, 1]) {
    const u = s < 0 ? c - OPEN : c + dw, v = s < 0 ? c - dw : c + OPEN;
    rel(P, STONE, u, v, FLOOR, corn, 0.24, 4);
    if (P.near) {
      const x = c + s * (dw + 0.2);
      P.quad(SHADE, x - 0.1, x + 0.1, FLOOR + 0.5, lint - 0.9, 0.25);
      rel(P, STONE, x - 0.17, x + 0.17, lint + 0.2, corn, 0.45, 6, 0.24);
      rel(P, STONE, x - 0.13, x + 0.13, lint - 0.3, lint + 0.2, 0.38, 6, 0.24);
      rel(P, STONE, x - 0.1, x + 0.1, lint - 0.7, lint - 0.3, 0.31, 6, 0.24);
    }
  }
  rel(P, STONE, c - dw, c + dw, lint, corn, 0.24, 2);
  if (P.near) {
    P.quad(SHADE, c - dw + 0.2, c + dw - 0.2, lint + 0.3, corn - 0.25, 0.25);
    mould(P, STONE, c - OPEN, c + OPEN, [[0, corn], [0.45, corn], [0.5, corn + 0.1], [0.55, corn + 0.14], [0.55, corn + 0.28], [0, corn + 0.3]]);
  } else rel(P, STONE, c - OPEN, c + OPEN, corn, corn + 0.28, 0.5, 2);
  P.quad(BLIND, c - OPEN, c + OPEN, corn + 0.3, head, 0.04);
  P.use(WHITE);
  for (const q of [-0.8, 0.8]) P.bar([c + q, corn + 0.3], [c + q, head], 0.22, 0.06);
  if (P.near) P.k.signs.push({ text: 'UNITED STATES POST OFFICE', p: P.p(c, 7.98, FWD + 0.03), nx: P.e.nx, nz: P.e.nz, w: 9.5, h: 0.36, fg: 0xa39886, bg: TRIMC, serif: true, lit: false, bare: { depth: 0, layers: 1, markColor: 0, shadow: 0xa39886 } });
}

const southBays = (L: number) => Array.from({ length: 7 }, (_, i) => 3.1 + ((L - 6.2) * i) / 6);
const northBays = (L: number) => [3.1, 3.1 + (L - 6.2) / 2, L - 3.1];

function south(P: Pen, door: Door | undefined) {
  const L = P.L, cs = southBays(L), c = cs[6], hw = 0.95;
  base(P, 0, L, [c - hw - 0.4, c + hw + 0.4]);
  for (const x of cs.slice(0, 6)) bay(P, x);
  P.one((cs[0] + cs[1]) / 2, 0.8, 3.4, 1.9, { ...SASH, cols: 1, bits: TRIM.sill });
  order(P, 0, L);
  if (laying(P.k)) return;
  quoins(P, 0, 1); quoins(P, L, -1);
  balustrade(P, 0, L, twin(cs));
  if (!door) return;
  if (P.mid) flight(P, c, 1.15, 0.9, 4.0);
  if (!P.mid) return;
  const y = FLOOR + door.h;
  doors(P, door, y + 0.75);
  P.quad(BLIND, c - hw, c + hw, y + 0.75, HEAD - 0.7, 0.06);
  P.k.pane(P.e, c - hw, c + hw, P.B + HEAD - 0.7, P.B + HEAD, 0.06, { ...P.w.style.win, frame: FRAMEC });
  P.use(WHITE); P.bar([c - hw, y + 0.8], [c + hw, y + 0.8], 0.3, 0.14); P.bar([c - hw, HEAD - 0.7], [c + hw, HEAD - 0.7], 0.24, 0.1); P.bar([c, HEAD - 0.7], [c, HEAD], 0.1, 0.1);
  for (const s of [-1, 1]) {
    const x = c + s * hw, sp = (u: number, v: number): Q => (s > 0 ? [x + u, x + v] : [x - v, x - u]);
    rel(P, STONE, ...sp(0, 0.4), FLOOR, HEAD + 0.32, 0.28, 4);
    if (P.near) {
      rel(P, STONE, ...sp(0.22, 0.48), FLOOR, HEAD + 0.32, 0.33, 4);
      rel(P, STONE, ...sp(0.4, 0.62), HEAD - 0.35, HEAD + 0.32, 0.36);
      P.use(GROOVE).face(P.disc(x + s * 0.45, HEAD, 0.1, 0.1, 8), 0.37);
      const lx = x + s * 1.0;
      rel(P, FASCIA, lx - 0.16, lx + 0.16, FLOOR + 2.7, FLOOR + 3.0, 0.25);
    }
  }
  rel(P, STONE, c - hw, c + hw, HEAD, HEAD + 0.32, 0.28, 2);
  hood(P, c, hw + 0.62, HEAD + 0.62);
}

function north(P: Pen) {
  const L = P.L, cs = northBays(L);
  base(P, 0, L, undefined, 1);
  for (const x of cs) { bay(P, x, 1.7, false); P.one(x, 1.5, 0.2, 0.5, CELLAR); }
  order(P, 0, L, 0, 1);
  if (laying(P.k)) return;
  quoins(P, 0, 1);
  balustrade(P, 0, L, twin(cs));
}

function plain(P: Pen, a: number, b: number, ends = 3, low = true) {
  if (low) P.coat(LIME, a, b, 0, BELT + 0.1);
  if (laying(P.k)) return;
  const ext = (d: number): Q => [a - (ends & 1 ? d : 0), b + (ends & 2 ? d : 0)];
  if (P.k.lod > 1) P.quad(STONE, a, b, 8.5, 9.0);
  else {
    if (P.near) {
      if (low) mould(P, STONE, ...ext(0.1), [[0, BELT - 0.15], [0.1, BELT - 0.1], [0.1, BELT + 0.1], [0, BELT + 0.14]], ends);
      mould(P, STONE, ...ext(0.12), [[0, SILL - 0.25], [0.12, SILL - 0.25], [0.12, SILL], [0, SILL]], ends);
      mould(P, STONE, ...ext(0.04), [[0, 7.2], [0.04, 7.2], [0.04, 7.55], [0, 7.55]], ends);
      mould(P, STONE, ...ext(0.3), [[0, 8.5], [0.1, 8.5], [0.12, 8.65], [0.3, 8.78], [0.3, 9.0], [0, 9.05]], ends);
    } else {
      P.quad(STONE, a, b, SILL - 0.25, SILL); P.quad(STONE, a, b, 7.2, 7.55);
      rel(P, STONE, ...ext(0.3), 8.55, 9.0, 0.3, 2);
    }
  }
  const top = TOP - 0.1;
  rel(P, P.wall, a, b, DECK, top, 0, 0);
  if (P.mid) P.use(P.wall).face([[a, DECK], [b, DECK], [b, top], [a, top]], -0.35, true);
  if (P.mid) rel(P, STONE, ...ext(0.05), top, top + 0.12, 0.05, P.near ? 7 : 1, -0.4);
}

const TALL: Glaze = { cols: 2, rows: 2, fw: 0.12, recess: REC, lo: 0.05, hi: 0.05 };
function tall(P: Pen, a: number, n: number, pitch: number, w: number, h = 4.1) {
  sash(P, a, n, pitch, w, SILL, h, 0.9, TALL);
}

function addition(P: Pen) {
  const L = P.L;
  plain(P, 0, L);
  const a = 2.6, pitch = (L - 2.6 - 3.2) / 4;
  tall(P, a, 4, pitch, 1.9);
  P.row(a, 4, pitch, 1.8, 0.3, 0.5, CELLAR);
  P.one(1.2, 0.6, 3.6, 2.4, { ...TALL, cols: 1 });
  if (!P.near) return;
  for (const x of [0.5, 1.9]) rel(P, { s: SURF.plain, c: 0x8c8a84 }, x - 0.06, x + 0.06, 1.2, 6.4, 0.14, 4);
  railing(P, [[a, ground(P, a, 0.9), 0.9], [L - 3.2, ground(P, L - 3.2, 0.9), 0.9]], IRON, 0.9, 0.2);
}

function returnWall(P: Pen) {
  plain(P, 0, P.L, 2);
  bay(P, P.L / 2 - 0.2, 2.1, false);
}

const STACK = 19.6;
function west(P: Pen) {
  const L = P.L, run = P.w.runs.find((r) => r.hide > P.B + 1), h1 = run?.s1 ?? 19.4;
  plain(P, 0, L);
  const a = Math.max(h1, STACK + 1) + 0.8, pitch = (L - 2.0 - a) / 4;
  tall(P, a, 4, pitch, 1.7, 3.8);
  P.row(a, 4, pitch, 1.5, 0.0, 0.7, CELLAR);
  if (laying(P.k)) return;
  const top = 13.2, u = STACK - 0.9, v = STACK + 0.9;
  rel(P, P.wall, u, v, 4, top, 0.7, 5, -0.9);
  P.face([[u, DECK], [v, DECK], [v, top], [u, top]], -0.9, true);
  if (P.mid) {
    P.block(CONC, u - 0.06, v + 0.06, top, top + 0.15, -0.96, 0.76);
    const [X, Z] = pt2(P.e, STACK, -0.1);
    P.k.m.paint(FASCIA).cyl(X, P.B + top + 0.15, Z, 0.25, 0.25, 0.6, 8);
  }
}

function dock(P: Pen, door: Door | undefined, solid: boolean) {
  const k = P.k, M = k.m, a = 1.2, b = P.L + 1.6, D = 4.8, roof = 4.3, c = door?.s ?? 4.3;
  const foot = -1.0;
  if (solid) {
    P.block(CONC, a, b, foot, FLOOR, 0, D, 1);
    M.faceTo([P.p(b, FLOOR, 0.6), P.p(b, FLOOR, 2.6), P.p(b + 3.2, ground(P, b + 3.2, 1.6), 2.6), P.p(b + 3.2, ground(P, b + 3.2, 1.6), 0.6)], 0, 1, 0);
    P.block(CONC, a + 7, b, FLOOR, FLOOR + 1.1, D - 0.2, D + 0.2);
    P.block(CONC, a, a + 7, FLOOR, FLOOR + 1.0, D - 0.15, D - 0.05);
    P.block(CONC, a, a + 0.1, FLOOR, FLOOR + 1.0, 0, D);
    return;
  }
  if (k.lod > 1) { rel(P, FASCIA, a, b, roof, roof + 0.5, D + 0.5, 1); return; }
  rel(P, P.wall, a, b, foot, FLOOR - 0.2, D, 4);
  rel(P, CONC, a - 0.05, b + 0.05, FLOOR - 0.2, FLOOR, D + 0.05, 5);
  const ca = a - 0.4, cb = b + 0.6, cd = D + 0.35;
  rel(P, FASCIA, ca, cb, roof, roof + 0.5, cd, 4, -0.3);
  k.m.paint({ s: SURF.membrane, c: 0xc4c4c0 }).faceTo([P.p(ca, roof + 0.5, -0.3), P.p(cb, roof + 0.5, -0.3), P.p(cb, roof + 0.5, cd), P.p(ca, roof + 0.5, cd)], 0, 1, 0);
  k.m.paint(WHITE).faceTo([P.p(ca, roof, -0.3), P.p(cb, roof, -0.3), P.p(cb, roof, cd), P.p(ca, roof, cd)], 0, -1, 0);
  P.block(CONC, a + 7, b, foot, FLOOR + 1.1, D - 0.2, D + 0.25, 1);
  const g = ground(P, b + 3.2, 1.6), n = 8, r = (FLOOR - g) / n;
  if (k.lod) { P.use(STEP); M.faceTo([P.p(b, FLOOR, 0.6), P.p(b, FLOOR, 2.6), P.p(b + 3.2, g, 2.6), P.p(b + 3.2, g, 0.6)], 0, 1, 0); }
  else for (let i = 1; i < n; i++) P.block(STEP, b + (i - 1) * 0.4, b + i * 0.4, foot, FLOOR - i * r, 0.6, 2.6, 1);
  if (!P.mid) return;
  for (let i = 0; i <= 4; i++) {
    const x = a + 0.2 + ((b - a - 0.4) * i) / 4;
    P.block(WHITE, x - 0.08, x + 0.08, FLOOR, roof, D - 0.3, D - 0.14, 3);
  }
  rel(P, WHITE, a, b, roof - 0.3, roof, 0.5, 2);
  railing(P, [[a + 0.1, FLOOR, 0.1], [a + 0.1, FLOOR, D - 0.1], [a + 7, FLOOR, D - 0.1]], WHITE, 1.0);
  railing(P, [[b - 0.1, FLOOR, 2.7], [b - 0.1, FLOOR, D]], WHITE, 1.0);
  for (const o of [0.65, 2.55]) railing(P, [[b, FLOOR, o], [b + 2.8, g + r, o]], WHITE, 0.95);
  if (door) doors(P, door, FLOOR + door.h);
  P.quad({ s: SURF.plain, c: 0xa8322e }, c + 1.3, c + 1.6, FLOOR + 0.6, FLOOR + 2.7, 0.05);
  P.quad({ s: SURF.plain, c: 0x9a9c9c }, c + 1.6, c + 2.3, FLOOR + 0.6, FLOOR + 2.7, 0.05);
  if (P.near) {
    P.quad({ s: SURF.plain, c: 0x2f6f8a }, c + 1.6, c + 2.3, FLOOR + 2.45, FLOOR + 2.7, 0.06);
    const x = a + 3;
    P.block(WHITE, x - 0.8, x + 0.8, roof - 0.65, roof - 0.3, D - 0.25, D - 0.2);
    k.signs.push({ text: 'ENTRANCE', p: P.p(x, roof - 0.475, D - 0.18), nx: P.e.nx, nz: P.e.nz, w: 1.5, h: 0.3, fg: 0x333333, bg: WHITE.c, serif: false, lit: false });
  }
}

function wing(k: MassSite) {
  for (const w of k.detail.walls) {
    if (w.e.nx > 0.9) continue;
    const P = new Pen(k, w), L = P.L, T = k.top - P.B;
    P.coat(P.wall, 0, L, 0, T + 1);
    if (w.e.nx < -0.9) {
      const door = k.doors.find((o) => o.wall === w);
      for (const x of [9.5, 12.5, 16]) P.one(x, 1.3, FLOOR + 0.9, 1.6, { ...TALL, cols: 1, rows: 2 });
      if (!laying(k)) dock(P, door, false);
    } else {
      P.coat(LIME, 0, L, 0, 1.0);
      P.one(L / 2, 1.0, 2.6, 1.7, { ...TALL, cols: 1, rows: 2, bits: TRIM.sill });
    }
    if (P.mid) rel(P, STONE, -0.05, L + 0.05, T - 0.15, T + 0.05, 0.06, 7, -0.3);
  }
}

function monument(P: Pen, solid: boolean) {
  const k = P.k;
  if (laying(k)) return;
  const [X, Z] = pt2(P.e, P.L - 0.2, 2.3), hw = 1.05, ux = 0.82, uz = -0.57, l = Math.hypot(ux, uz), tx = ux / l, tz = uz / l;
  const S = sub(P, edgeAB([X - tx * hw, Z - tz * hw], [X + tx * hw, Z + tz * hw]));
  const g = k.groundY(X, Z) - P.B, y0 = g + 0.55, y1 = g + 1.75;
  if (solid) { S.block(WOOD, 0, 2 * hw, g - 0.3, y1, -0.1, 0.1); return; }
  if (k.lod > 1) return;
  S.block(WOOD, 0.1, 2 * hw - 0.1, y0, y1, -0.06, 0.06);
  for (const x of [0.06, 2 * hw - 0.06]) S.block(dim(WOOD, 0.8), x - 0.08, x + 0.08, g - 0.3, y1, -0.1, 0.1, 3);
  S.block(dim(WOOD, 0.8), -0.15, 2 * hw + 0.15, y1, y1 + 0.12, -0.12, 0.12);
  if (k.lod) return;
  k.signs.push({ text: 'SPRINGER', lines: ['SPRINGER', 'CULTURAL', 'CENTER'], p: S.p(hw, (y0 + y1) / 2 + 0.05, 0.08), nx: S.e.nx, nz: S.e.nz, w: 1.6, h: 0.95, fg: 0xf2f0ea, bg: WOOD.c, serif: false, lit: false, bare: { depth: 0, layers: 1, markColor: 0, shadow: WOOD.c } });
}

function plant(k: MassSite) {
  if (laying(k) || k.lod > 1) return;
  const y = k.mass.y1;
  for (const [x, z, w, d] of [[-1574.5, -1229, 2.2, 3.6], [-1567.5, -1228, 2.4, 3.2], [-1574, -1220, 3.4, 2.2]]) {
    k.m.paint({ s: SURF.louver, c: 0xa4a6a4 }).box(x, y, z, w, 1.3, d, 1, 0, 3);
    k.m.paint({ s: SURF.plain, c: 0xb0b2b0 }).faceTo([[x - w / 2, y + 1.3, z - d / 2], [x + w / 2, y + 1.3, z - d / 2], [x + w / 2, y + 1.3, z + d / 2], [x - w / 2, y + 1.3, z + d / 2]], 0, 1, 0);
  }
}

function build(k: MassSite) {
  if (k.mass.part === 1) { wing(k); return; }
  if (k.mass.part !== 0) return;
  for (const w of k.detail.walls) {
    const P = new Pen(k, w), e = w.e, door = k.doors.find((o) => o.wall === w);
    P.coat(P.wall, 0, P.L, 0, DECK + 1);
    if (e.nx > 0.9) { if (e.len > 20) east(P, door); else returnWall(P); }
    else if (e.nz > 0.9) { south(P, door); monument(P, false); }
    else if (e.nz < -0.9) { if (e.a[0] > -1555) north(P); else addition(P); }
    else if (e.nx < -0.9) west(P);
  }
  plant(k);
}

const lay = arrangeWith(build);
export default {
  id: 'osm:way/613892708',
  style(st) { st.cornice = 0; st.bands = false; st.plinthH = 0; st.parapet = 0; st.second = undefined; st.ground = st.top = undefined; },
  arrange(city, model, reg) {
    for (const d of model.doors ?? []) {
      const e = d.wall.e;
      d.rise = model.base + FLOOR - d.ground; d.kind = 'stoop'; d.depth = 0.05; d.ramp = false;
      (model.terraces ??= []).push({ at: pt2(e, d.s, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top: model.base + FLOOR });
    }
    lay(city, model, reg);
  },
  draw: build,
  collide(k) {
    for (const d of k.doors) {
      const P = new Pen(k, d.wall);
      if (k.mass.part === 1) dock(P, d, true);
      else if (d.wall.e.nx > 0.9) grand(P, P.L / 2);
      else { flight(P, southBays(P.L)[6], 1.15, 0.9, 4.0); monument(P, true); }
    }
  },
} satisfies Site;
