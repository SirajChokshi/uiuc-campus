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

const TRIMC = 0xcfc4ae, FRAMEC = 0x2c4a3c, GLASSC = 0x3a444a;
const LIME: Surf = { s: SURF.dressed, c: TRIMC };
const GREEN: Surf = { s: SURF.plain, c: 0x0f5247 };
const BASE: Surf = { s: SURF.stone_rough, c: 0xb0a48e };
const IRON: Surf = { s: SURF.plain, c: 0x2a2a2c };
const SASH: Glaze = { cols: 1, rows: 2, lo: 0.08, hi: 0.08, fw: 0.1 };
const C = [2.45, 6, 9.55];

function ring(P: Pen, c: number, y: number, r0: number, r1: number, m: Surf, d: number) {
  const n = P.k.lod ? 6 : 12, A = (i: number, r: number): Q => { const t = (Math.PI * i) / n; return [c + r * Math.cos(t), y + r * Math.sin(t)]; };
  P.use(m);
  for (let i = 0; i < n; i++) P.face([A(i, r0), A(i, r1), A(i + 1, r1), A(i + 1, r0)], d);
  if (!P.near) return;
  P.use(dim(m, 0.85));
  for (let i = 0; i < n; i++) {
    const a = A(i, r1), b = A(i + 1, r1), t = (Math.PI * (i + 0.5)) / n, dx = Math.cos(t);
    P.k.m.faceTo([P.p(a[0], a[1], 0), P.p(b[0], b[1], 0), P.p(b[0], b[1], d), P.p(a[0], a[1], d)], P.e.tx * dx, Math.sin(t), P.e.tz * dx);
  }
}

const sill = (P: Pen, c: number, w: number, y: number) => { if (P.near) P.box(LIME, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.16, y - 0.02, 0.1); else if (P.mid) P.quad(LIME, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.16, y - 0.02); };

function barrel(P: Pen, c: number, w: number, y: number, rise: number, d: number, drop = 0.25) {
  if (laying(P.k)) return;
  const k = P.k, n = k.lod > 1 ? 4 : k.lod ? 6 : 12, hw = w / 2;
  const A = (i: number): Q => { const t = (Math.PI * i) / n; return [c + hw * Math.cos(t), y + rise * Math.sin(t)]; };
  const arc = Array.from({ length: n + 1 }, (_, i) => A(i));
  P.use(GREEN);
  for (let i = 0; i < n; i++) {
    const [a, b] = [arc[i], arc[i + 1]], t = (Math.PI * (i + 0.5)) / n, dx = Math.cos(t) * rise, dy = Math.sin(t) * hw;
    const q = [P.p(a[0], a[1], 0), P.p(b[0], b[1], 0), P.p(b[0], b[1], d), P.p(a[0], a[1], d)];
    k.m.faceTo(q, P.e.tx * dx, dy, P.e.tz * dx);
    if (k.lod < 2) k.m.faceTo(q, -P.e.tx * dx, -dy, -P.e.tz * dx);
  }
  const face: Q[] = [[c + hw, y - drop], ...arc, [c - hw, y - drop]];
  P.face(face, d);
  if (k.lod > 1) return;
  P.use(dim(GREEN, 0.6)).face(face, d - 0.01, true);
  for (const s of [-1, 1]) {
    const q = [P.p(c + s * hw, y - drop, 0), P.p(c + s * hw, y - drop, d), P.p(c + s * hw, y, d), P.p(c + s * hw, y, 0)];
    P.use(GREEN); k.m.faceTo(q, P.e.tx * s, 0, P.e.tz * s);
    P.use(dim(GREEN, 0.6)); k.m.faceTo(q, -P.e.tx * s, 0, -P.e.tz * s);
  }
}

function rail(P: Pen, a: number, b: number, y: number, d: number) {
  if (!P.mid) return;
  const h = 0.85;
  P.block(IRON, a, b, y - 0.06, y, 0, d);
  P.block(IRON, a, b, y + h - 0.04, y + h, d - 0.04, d);
  for (const x of [a, b - 0.04]) P.block(IRON, x, x + 0.04, y + h - 0.04, y + h, 0, d);
  const n = P.near ? Math.round((b - a) / 0.16) : 2;
  P.use(IRON);
  for (let i = 0; i <= n; i++) { const x = a + 0.02 + ((b - a - 0.04) * i) / n; P.bar([x, y], [x, y + h], 0.025, d - 0.02); }
}

function front(P: Pen) {
  const L = P.L, top = P.k.top - P.B, W = P.wall;
  const y2 = 5.2, y3 = 8.75, h3 = 2.25, y4 = 12.3, w4 = 1.1, h4 = 2.2, course = y3 + h3;
  P.coat(W, 0, L, 4.6, top);
  for (const [a, b] of [[0, 4.65], [7.35, L]]) P.coat(W, a, b, -1, 4.6);

  for (const c of [C[0], C[2]]) {
    P.one(c, 2.7, 1.15, 2.3, { cols: 3, rows: 1, bits: TRIM.transom, lo: 0.08, hi: 0.08 });
    sill(P, c, 2.7, 1.15);
    barrel(P, c, 3.1, 3.3, 1.05, 1.3);
  }
  for (const [a, b] of [[0, 4.65], [7.35, L]]) {
    if (P.mid) P.box(dim(W, 0.7), a, b, 4.55, 4.7, 0.04);
    P.box(BASE, a, b, -0.5, 0.6, 0.05, true);
    P.box(LIME, a, b, 0.6, 0.82, 0.09);
  }

  for (const c of [C[0], C[2]]) {
    const w = 2.6, h = 2.85;
    P.one(c, w, y2, h, { mode: MODE.arched, cols: 3, rows: 2, lo: 0.08, hi: 0.08, fw: 0.12, recess: 0.25 });
    sill(P, c, w, y2);
    if (P.mid) ring(P, c, y2 + h - w / 2, w / 2 + 0.02, w / 2 + 0.32, dim(W, 0.86), 0.05);
  }
  P.one(6, 1.35, y2, 2.45, SASH); sill(P, 6, 1.35, y2);
  P.box(LIME, 6 - 0.8, 6 + 0.8, y2 + 2.47, y2 + 2.72, 0.08);

  P.row(C[0] - 1.775, 3, 3.55, 1.4, y3, h3, SASH);
  for (const c of C) sill(P, c, 1.4, y3);
  P.box(LIME, 0, L, course + 0.06, course + 0.3, 0.1, true);
  rail(P, 5.1, 6.9, y3 - 0.2, 0.4);

  const b0 = course + 0.72, b1 = top - 1.5;
  P.box(dim(W, 0.88), 0, L, b0 - 0.22, b0, 0.16, true);
  P.box(dim(W, 0.78), 0, L, b0 - 0.36, b0 - 0.22, 0.08);
  const spring = y4 + h4 - w4 / 2;
  for (const c of C) {
    P.one(c, w4, y4, h4, { mode: MODE.arched, cols: 1, rows: 2, lo: 0.08, hi: 0.08, fw: 0.1, recess: 0.22 });
    sill(P, c, w4, y4);
    if (P.mid) ring(P, c, spring, w4 / 2, w4 / 2 + 0.26, LIME, 0.1);
  }
  rail(P, 5.15, 6.85, y4 - 0.2, 0.4);
  if (P.mid) for (let y = b0 + 0.1; y < b1 - 0.2; y += 0.4) {
    let x = 0;
    const R = w4 / 2 + 0.24, gap = y < spring ? w4 / 2 + 0.03 : y < spring + R ? Math.sqrt(Math.max(0, R * R - (y - spring) ** 2)) : 0;
    const run = (a: number, b: number) => { if (b - a < 0.05) return; if (P.near) P.box(dim(W, 1.06), a, b, y, y + 0.27, 0.045); else P.quad(dim(W, 0.84), a, b, y - 0.1, y); };
    if (gap > 0 && y + 0.27 > y4 - 0.16) { for (const c of C) { run(x, c - gap); x = c + gap; } }
    run(x, L);
  }

  P.box(dim(W, 0.85), 0, L, b1, b1 + 0.14, 0.12);
  P.coat(dim(W, 0.6), 0, L, b1 + 0.14, b1 + 0.62);
  if (P.near) for (let i = 0; i < 24; i++) {
    const x = (i + 0.5) * (L / 24);
    P.box(W, x - 0.1, x + 0.1, b1 + 0.14, b1 + 0.36, 0.14); P.box(W, x - 0.13, x + 0.13, b1 + 0.36, b1 + 0.62, 0.26);
  }
  P.box(dim(W, 1.08), -0.06, L + 0.06, b1 + 0.62, b1 + 0.8, 0.36);
  P.box(W, -0.1, L + 0.1, b1 + 0.8, top - 0.14, 0.44, true);
  P.box(dim(W, 0.72), -0.15, L + 0.15, top - 0.14, top + 0.04, 0.52, true);
  if (P.near) {
    P.use(dim(W, 0.62));
    for (let i = 0; i < 24; i++) { const x = (i + 0.5) * (L / 24), y = (b1 + 0.8 + top - 0.14) / 2; P.face([[x - 0.15, y], [x, y - 0.14], [x + 0.15, y], [x, y + 0.14]], 0.45); }
  }
}

function oriel(P: Pen, c: number, y: number, h: number) {
  if (laying(P.k)) return;
  const k = P.k, n = k.lod ? 3 : 5, hw = 1.2, d = 0.7;
  const pt = (i: number, f = 1): Q => { const t = (Math.PI * i) / n; return [c - hw * f * Math.cos(t), d * f * Math.sin(t)]; };
  const band = (m: Surf, y0: number, y1: number, f: number) => {
    P.use(m);
    for (let i = 0; i < n; i++) {
      const a = pt(i, f), b = pt(i + 1, f), t = (Math.PI * (i + 0.5)) / n, dx = -Math.cos(t);
      k.m.faceTo([P.p(a[0], y0, a[1]), P.p(b[0], y0, b[1]), P.p(b[0], y1, b[1]), P.p(a[0], y1, a[1])], P.e.tx * dx + P.e.nx * Math.sin(t), 0, P.e.tz * dx + P.e.nz * Math.sin(t));
    }
  };
  const cap = (m: Surf, yy: number, f: number, up: number) => { P.use(m); k.m.faceTo(Array.from({ length: n + 1 }, (_, i) => { const [s, o] = pt(i, f); return P.p(s, yy, o); }), 0, up, 0); };
  const fr: Surf = { s: SURF.plain, c: 0x3a6a58 };
  band(LIME, y - 0.2, y, 1.08); cap(LIME, y - 0.2, 1.08, -1); cap(LIME, y, 1.08, 1);
  band({ s: SURF.glass, c: GLASSC }, y, y + h - 0.4, 1);
  band(fr, y + h - 0.4, y + h, 1.05); cap(fr, y + h, 1.05, 1); cap(fr, y + h - 0.4, 1.05, -1);
  if (!P.near) return;
  band(fr, y, y + 0.15, 1.02); band(fr, y + h * 0.62, y + h * 0.62 + 0.08, 1.02);
  P.use(fr);
  for (let i = 0; i <= n; i++) { const [s, o] = pt(i); k.m.beam(P.p(s, y, o), P.p(s, y + h - 0.4, o), 0.08); }
}

function east(P: Pen) {
  const L = P.L, top = P.k.top - P.B, W = P.wall;
  P.coat(W, 0, L, -1, top);
  const door = P.k.doors.find((o) => o.wall === P.w)?.s ?? 27.5;
  for (const [x0, x1] of [[0, door - 0.8], [door + 0.8, L]]) { P.coat(BASE, x0, x1, -1, 0.8); P.box(LIME, x0, x1, 0.8, 1.0, 0.06, true); }
  const g: Glaze = { ...SASH, bits: TRIM.sill, lo: 0.4, hi: 1.1 };
  const cap: Glaze = { ...SASH, bits: TRIM.sill | TRIM.lintel, lo: 0.4, hi: 0.4 };
  const y1 = 1.6, y2 = 5.3, y4 = 12.7, h = 2.2, pitch = 3.4;
  const a = 1.0;
  P.row(a, 3, pitch, 1.05, y1, h, g);
  P.row(a, 2, pitch, 1.05, y2, h, g);
  P.row(a, 3, pitch, 1.05, y2 + 3.7, h, g);
  P.row(a, 3, pitch, 1.05, y4, h, cap);
  oriel(P, a + 2.5 * pitch, y2, 2.7);
  const b0 = 11.8, b1 = 14.0;
  P.coat(dim(W, 1.08), b0 + 0.3, b1 - 0.3, y1, y1 + h);
  if (P.mid) for (let f = 0; f < 3; f++) {
    const lo = y2 - 0.1 + f * 3.7, hi = lo + 2.5, d = dim(W, 0.62);
    P.quad(d, b0, b1, hi - 0.08, hi); P.quad(d, b0, b1, lo, lo + 0.06); P.quad(d, b0, b0 + 0.07, lo, hi); P.quad(d, b1 - 0.07, b1, lo, hi);
  }
  const m = 14.8, mp = 2.7;
  P.row(m, 4, mp, 1.0, y2 + 0.2, h, g, 2);
  P.row(m, 4, mp, 1.0, y4 + 0.1, h - 0.1, cap);
  P.row(m, 1, mp, 1.0, y1, h, g);
  for (let i = 1; i < 4; i++) {
    const c = m + (i + 0.5) * mp, sh: Surf = { s: SURF.plain, c: 0x2c4e42 };
    P.coat(sh, c - 0.5, c + 0.5, y1, y1 + h); sill(P, c, 1.0, y1);
    if (P.near) { P.quad(dim(sh, 0.6), c - 0.02, c + 0.02, y1, y1 + h); P.box(dim(W, 0.8), c - 0.6, c + 0.6, y1 + h, y1 + h + 0.2, 0.04); }
  }
  const r = 26.6, rp = 3.0;
  P.row(r, 3, rp, 1.0, y2, h, g, 2);
  P.row(r, 3, rp, 1.0, y4, h, cap);
  P.row(r + rp, 2, rp, 1.0, y1, h, g);
  P.box(dim(W, 0.75), 0, L, top - 0.2, top + 0.03, 0.08);
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    if (w.e.nz > 0.9 && w.e.len > 10) front(new Pen(k, w));
    else if (w.e.nx > 0.9 && w.e.len > 30) east(new Pen(k, w));
  }
}

export default {
  id: 'osm:way/332303642',
  style(st) { st.cornice = 0; st.bands = false; st.plinthH = 0; },
  arrange(city, model, reg) {
    for (const det of model.detail ?? []) for (const st of [...det.ids.keys(), ...det.walls.map((w) => w.style)]) { st.bands = false; st.feat = new Set(st.feat); st.feat.delete('belt'); }
    arrangeWith(build)(city, model, reg);
  },
  draw: build,
} satisfies Site;
