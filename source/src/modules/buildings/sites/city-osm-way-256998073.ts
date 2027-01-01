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

const TRIMC = 0xb9b2a4, FRAMEC = 0x3a3835, GLASSC = 0x2c3236;
const FIN: Surf = { s: SURF.concrete, c: 0x9f998d };
const PANEL: Surf = { s: SURF.plain, c: 0x958c78 };
const SASHC: Surf = { s: SURF.plain, c: 0xb0aca2 };
const BRICK: Surf = { s: SURF.brick2, c: 0x5e4036 };
const COPE: Surf = { s: SURF.plain, c: 0xb4b6b4 };
const PAVE: Surf = { s: SURF.concrete, c: 0xa39e95 };
const DARK: Surf = { s: SURF.glass, c: 0x2a3034 };
const FRAME: Surf = { s: SURF.plain, c: 0x4a4a48 };
const UNIT: Surf = { s: SURF.louver, c: 0x9c9a94 };
const LID: Surf = { s: SURF.plain, c: 0x8e8c88 };
const RUBBER: Surf = { s: SURF.plain, c: 0x262626 };

const G = 0.77;
const FW = 0.2, FD = 0.2, IN = -0.2;

function run(P: Pen, a: number, b: number, n: number, T: number) {
  const pitch = (b - a) / n, y0 = G + 0.25, y1 = G + 1.1, y2 = G + 2.75, y3 = T - 0.08;
  P.coat(FIN, a, b, 0, T + 1);
  P.step(BRICK, a, b, 0, y0, IN);
  P.row(a, n, pitch, pitch - FW - 0.04, y1, y2 - y1, { wall: PANEL, cols: 1, rows: 1, lo: y1 - y0, hi: y3 - y2, fw: 0.05, recess: 0.08, depth: IN });
  if (!P.mid) return;
  for (let i = 0; i <= n; i++) fin(P, a + i * pitch, T);
  if (!P.near) return;
  P.use(SASHC);
  const o = IN + 0.02;
  for (const y of [y0 + 0.04, y1 - 0.04, y2 + 0.04, y3 - 0.04]) P.bar([a, y], [b, y], 0.07, o);
  for (let i = 0; i < n; i++) for (const x of [a + i * pitch + FW / 2 + 0.03, a + (i + 1) * pitch - FW / 2 - 0.03]) {
    P.bar([x, y0], [x, y1], 0.06, o); P.bar([x, y2], [x, y3], 0.06, o);
  }
}
function fin(P: Pen, x: number, T: number) {
  const c = Math.max(FW / 2, Math.min(P.L - FW / 2, x));
  P.block(FIN, c - FW / 2, c + FW / 2, G - 0.2, T + 0.02, IN, FD, 1);
}

function pave(P: Pen, a: number, b: number, o0: number, o1: number) {
  const k = P.k, n = Math.max(1, Math.ceil((b - a) / (k.lod ? 12 : 4)));
  const at2 = (s: number, o: number): P3 => { const [x, z] = pt2(P.e, s, o); return [x, k.groundY(x, z) + 0.07, z]; };
  k.m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
    const A = at2(s0, o0), B = at2(s1, o0), C = at2(s1, o1), D = at2(s0, o1);
    k.m.faceTo([A, B, C, D], 0, 1, 0);
    if (!k.lod) k.m.faceTo([D, C, [C[0], C[1] - 0.3, C[2]], [D[0], D[1] - 0.3, D[2]]], P.e.nx, 0, P.e.nz);
  }
}

function entry(P: Pen, door: Door, a: number, b: number, T: number) {
  const back = -0.7, head = G + 2.75, c = door.s, dy = door.ground + door.rise - P.B, dh = dy + door.h + 0.1, dw = door.w / 2 + 0.08;
  P.coat(PANEL, a, b, 0, T + 1);
  P.step(PANEL, a, b, head, T - 0.08, IN);
  if (laying(P.k)) {
    const S = P.step(DARK, a + FW / 2, b - FW / 2, 0, head, back)!;
    S.entered = true; Object.assign(door, { seat: back, room: [a + FW / 2, b - FW / 2], kind: 'flush' });
    return;
  }
  if (!P.mid) return;
  const R = new Pen(P.k, P.w, back), l = a + FW / 2, r = b - FW / 2, win = { ...P.w.style.win, frame: FRAMEC };
  const pane = (x0: number, x1: number, y0: number, y1: number) => P.k.pane(P.e, x0, x1, P.B + y0, P.B + y1, back + 0.03, win);
  pane(l, c - dw, dy + 0.25, dh); pane(c + dw, r, dy + 0.25, dh); pane(l, r, dh, head);
  R.use(FRAME); R.bar([l, dh], [r, dh], 0.12, 0.06);
  for (const s of [-1, 1]) R.block(FRAME, c + s * dw - 0.05, c + s * dw + 0.05, dy, head, 0, 0.1);
  R.block(FRAME, l, c - dw, dy - 0.1, dy + 0.25, 0, 0.08); R.block(FRAME, c + dw, r, dy - 0.1, dy + 0.25, 0, 0.08);
  P.use(dim(FIN, 0.85));
  for (const [x, g] of [[l + 0.02, 1], [r - 0.02, -1]]) P.k.m.faceTo([P.p(x, 0, back), P.p(x, 0), P.p(x, head), P.p(x, head, back)], P.e.tx * g, 0, P.e.tz * g);
  P.k.m.faceTo([P.p(l, head - 0.02, back), P.p(r, head - 0.02, back), P.p(r, head - 0.02), P.p(l, head - 0.02)], 0, -1, 0);
  P.k.m.paint(PAVE).faceTo([P.p(l, dy + 0.03, back), P.p(r, dy + 0.03, back), P.p(r, dy + 0.03, 0.1), P.p(l, dy + 0.03, 0.1)], 0, 1, 0);
  P.use(SASHC);
  for (const y of [head + 0.04, T - 0.12]) P.bar([a, y], [b, y], 0.07, IN + 0.02);
}

const PLANTERS = [16.3, 29.8];
function planter(P: Pen, c: number, solid: boolean) {
  const o0 = FD + 0.05, o1 = o0 + 0.65, h = 1.1, top = G + 0.48;
  P.block(FIN, c - h, c + h, G - 0.1, top, o0, o1, 1);
  if (solid || !P.near) return;
  const m = P.k.m, y = top + 0.02;
  m.paint({ s: SURF.plain, c: 0x4a3f34 }).faceTo([P.p(c - h + 0.09, y, o0 + 0.09), P.p(c + h - 0.09, y, o0 + 0.09), P.p(c + h - 0.09, y, o1 - 0.09), P.p(c - h + 0.09, y, o1 - 0.09)], 0, 1, 0);
  m.paint({ s: SURF.foliage, c: 0x5a6a44 });
  [-0.72, -0.3, 0.12, 0.5, 0.8].forEach((d, i) => {
    const [x, z] = pt2(P.e, c + d, (o0 + o1) / 2 + (i % 2 ? 0.04 : -0.04)), r = 0.17 + (i % 3) * 0.03, Y = P.B + y;
    m.cyl(x, Y, z, r * 0.6, r, 0.1, 7, false); m.cyl(x, Y + 0.1, z, r, r * 0.75, 0.1, 7, false); m.cyl(x, Y + 0.2, z, r * 0.75, 0.03, 0.07, 7);
  });
}

function vent(k: MassSite, x: number, z: number) {
  const y = k.mass.y1;
  k.m.paint(LID).box(x, y, z, 0.6, 0.35, 0.6);
  k.m.paint({ s: SURF.metal, c: 0xb0b2b2 }).cyl(x, y + 0.35, z, 0.22, 0.36, 0.2, 8);
  k.m.cyl(x, y + 0.55, z, 0.36, 0.12, 0.2, 8);
}
function unit(k: MassSite, x: number, z: number, w: number, d: number, h: number) {
  const y = k.mass.y1;
  k.m.paint(UNIT).box(x, y, z, w, h, d, 1, 0, 3);
  k.m.paint(LID).cap([[[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]]], y + h);
}

function coping(P: Pen, a: number, b: number, T: number, h: number) {
  if (P.mid) P.block(COPE, a, b, T - h, T + 0.04, -0.35, 0.05, 0);
}

function notch(P: Pen, T: number) {
  P.coat(BRICK, 0, P.L, 0, T + 1);
  if (!P.mid) return;
  coping(P, 0, P.L, T, 0.16);
  if (P.e.nz > 0.9) pave(P, 0, P.L, 0, 5.0);
}

function wing(k: MassSite) {
  const T = k.top - k.model.base, door = k.doors.find((o) => o.main);
  for (const w of k.detail.walls) {
    const P = new Pen(k, w);
    if (w.e.len < 3) notch(P, T);
    else if (w.e.nx < -0.9) {
      const c = door?.s ?? P.L / 2, hw = 2.25;
      run(P, 0, c - hw, 14, T); run(P, c + hw, P.L, 14, T);
      if (door) entry(P, door, c - hw, c + hw, T);
      if (!P.mid) continue;
      pave(P, 0, P.L, IN, 3.6);
      for (const x of PLANTERS) planter(P, x, false);
    } else if (w.e.nz > 0.9) {
      run(P, 0, P.L, 4, T);
      if (P.mid) pave(P, -3.6, P.L, IN, 3.6);
    } else if (w.e.nz < -0.9) run(P, 0, P.L, 4, T);
  }
  if (!laying(k) && k.lod === 0) vent(k, -1377.8, -1539.6);
}

function hall(k: MassSite) {
  if (laying(k) || k.lod > 1) return;
  const T = k.top - k.model.base;
  for (const w of k.detail.walls) {
    if (w.e.len < 3) continue;
    const P = new Pen(k, w);
    coping(P, 0, P.L, T, 0.22);
    if (w.e.nz > 0.9 && w.e.a[0] < -1370) { pave(P, 0, 4.5, 0, 3.6); pave(P, 4.5, P.L, 0, 1.4); }
  }
  unit(k, -1330.2, -1558.6, 3.2, 2.6, 1.5);
  unit(k, -1328.2, -1540.4, 2.4, 2.2, 1.2);
  unit(k, -1325.6, -1538.8, 2.0, 2.0, 1.1);
  if (!k.lod) { vent(k, -1366, -1548); vent(k, -1366, -1566); vent(k, -1321, -1565); }
}

function yard(k: MassSite) {
  if (laying(k) || k.lod > 0) return;
  for (const d of k.doors) {
    const P = new Pen(k, d.wall), y = d.ground - P.B, hw = d.w / 2;
    for (const s of [-1, 1]) P.block(RUBBER, d.s + s * (hw + 0.35) - 0.15, d.s + s * (hw + 0.35) + 0.15, y + 0.7, y + 1.3, 0, 0.2);
    P.block(FRAME, d.s - 0.25, d.s + 0.25, y + d.h + 0.35, y + d.h + 0.6, 0, 0.25);
  }
}

function build(k: MassSite) {
  if (k.mass.part === 0) hall(k);
  else if (k.mass.part === 1) wing(k);
  else if (k.mass.part === 2) yard(k);
}

export default {
  id: 'osm:way/256998073',
  style(st, { mass }) {
    if (mass.part > 2) return;
    st.feat = new Set(st.feat); st.feat.delete('fins'); st.feat.add('no_clutter');
    st.trim = mass.part === 1 ? { s: SURF.plain, c: 0x9a958b } : { s: SURF.metal, c: 0xb8b8b4 };
    st.deck = { s: st.deck.s, c: 0xa8a49c };
    if (mass.part === 1) { st.plinthH = 0; st.second = undefined; st.cornice = 0; st.parapet = 0; }
  },
  arrange: arrangeWith(build),
  draw: build,
  collide(k) {
    if (k.mass.part !== 1) return;
    const w = k.detail.walls.find((o) => o.e.nx < -0.9);
    if (w) for (const x of PLANTERS) planter(new Pen(k, w), x, true);
  },
} satisfies Site;
