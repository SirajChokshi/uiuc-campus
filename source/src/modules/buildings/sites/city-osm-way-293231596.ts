import { MODE, SURF, TRIM, at, cloneStyle, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const STONE: Surf = { s: SURF.stone, c: 0xa39b8e };
const CARVED: Surf = { s: SURF.dressed, c: 0xa39b8e };
const GROOVE: Surf = { s: SURF.dressed, c: 0x857d71 };
const BAND: Surf = { s: SURF.stone, c: 0x857f76 };
const INSET: Surf = { s: SURF.dressed, c: 0xa3a19b };
const PALE: Surf = { s: SURF.plain, c: 0xc9bfa6 };
const FRAME: Surf = { s: SURF.plain, c: 0x8f98a4 };
const IRON: Surf = { s: SURF.metal, c: 0x3c3e40 };
const LAMP: Surf = { s: SURF.lamp, c: 0xe8dcc0 };
const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

const SILL = 1.7, GLASS = 0.95, INFILL = 1.65, STOREY = 3.8, DEPTH = 0.16;
const HEAD = SILL + STOREY + GLASS + INFILL;
const HALF = 2.1, RECESS = 1.1, OPEN = 8.9, PAV = 4.4;

interface Group { w: Wall; a: number; n: number; pitch: number; ww: number; front: boolean; seed: number }
interface Plan { groups: Group[]; win: Win; brick: Surf; frame?: Edge }
const plans = new WeakMap<Model, Plan>();

const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

class Pen {
  m: MeshBuf; e: Edge; y: number; lod: number; gr: number;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.y = k.model.base; this.lod = k.lod; this.gr = k.gr; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, this.y + y, o); }
  flat(c: Surf, a: number, b: number, lo: number, hi: number, o: number) {
    if (b - a < 1e-3 || hi - lo < 1e-3) return;
    this.m.paint(c, 0, this.gr).wall(this.e, a, b, this.y + lo, this.y + hi, a, lo, o);
  }
  side(c: Surf, s: number, lo: number, hi: number, o0: number, o1: number, dir: number) {
    this.m.paint(c, 0, this.gr).faceTo([this.p(s, lo, o0), this.p(s, lo, o1), this.p(s, hi, o1), this.p(s, hi, o0)], this.e.tx * dir, 0, this.e.tz * dir);
  }
  lid(c: Surf, a: number, b: number, y: number, o0: number, o1: number, dir: number) {
    this.m.paint(c, 0, this.gr).faceTo([this.p(a, y, o0), this.p(b, y, o0), this.p(b, y, o1), this.p(a, y, o1)], 0, dir, 0);
  }
  block(c: Surf, a: number, b: number, lo: number, hi: number, o0: number, o1: number, under = true) {
    this.flat(c, a, b, lo, hi, o1);
    if (this.lod > 1) return;
    if (this.lod === 1 && o1 - o0 < 0.25) return;
    this.side(c, a, lo, hi, o0, o1, -1); this.side(c, b, lo, hi, o0, o1, 1);
    this.lid(c, a, b, hi, o0, o1, 1);
    if (under && this.lod === 0) this.lid(c, a, b, lo, o0, o1, -1);
  }
  bar(c: Surf, s: number, w: number, lo: number, hi: number, o: number) { this.flat(c, s - w / 2, s + w / 2, lo, hi, o + 0.02); }
  rail(c: Surf, a: number, b: number, y: number, h: number, o: number) { this.flat(c, a, b, y - h / 2, y + h / 2, o + 0.03); }
  stroke(c: Surf, s0: number, y0: number, s1: number, y1: number, w: number, o0: number, o1: number) {
    const l = Math.hypot(s1 - s0, y1 - y0) || 1, ds = (s1 - s0) / l, dy = (y1 - y0) / l, h = w / 2;
    const q: [number, number][] = [[s0 - ds * h * 0.6 - dy * h, y0 - dy * h * 0.6 + ds * h], [s1 + ds * h * 0.6 - dy * h, y1 + dy * h * 0.6 + ds * h], [s1 + ds * h * 0.6 + dy * h, y1 + dy * h * 0.6 - ds * h], [s0 - ds * h * 0.6 + dy * h, y0 - dy * h * 0.6 - ds * h]];
    this.m.paint(c, 0, this.gr).faceTo(q.map(([s, y]) => this.p(s, y, o1)), this.e.nx, 0, this.e.nz);
    if (this.lod > 0) return;
    this.m.paint(dim(c, 0.55), 0, this.gr);
    for (const [i, j, k] of [[0, 1, 1], [2, 3, -1]]) {
      const A = q[i], B = q[j];
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], -this.e.tx * dy * k, ds * k, -this.e.tz * dy * k);
    }
  }
  fluted(a: number, b: number, lo: number, hi: number, f0: number, f1: number, c: number, n: number, o0: number, o1: number, under = false) {
    const pitch = 0.17, g = 0.075, x0 = c - ((n - 1) * pitch + g) / 2, x1 = 2 * c - x0;
    if (this.lod > 0) {
      this.block(STONE, a, b, lo, hi, o0, o1, under);
      if (this.lod === 1) for (let i = 0; i < n; i += 2) this.flat(dim(STONE, 0.9), x0 + i * pitch + 0.03, x0 + i * pitch + 0.21, f0, f1, o1 + 0.03);
      return;
    }
    this.side(STONE, a, lo, hi, o0, o1, -1); this.side(STONE, b, lo, hi, o0, o1, 1);
    this.lid(STONE, a, b, hi, o0, o1, 1);
    if (under) this.lid(STONE, a, b, lo, o0, o1, -1);
    this.flat(STONE, a, b, lo, f0, o1); this.flat(STONE, a, b, f1, hi, o1);
    this.flat(STONE, a, x0, f0, f1, o1); this.flat(STONE, x1, b, f0, f1, o1);
    const back = o1 - 0.05;
    for (let i = 0; i < n; i++) {
      const s = x0 + i * pitch;
      this.flat(GROOVE, s, s + g, f0, f1, back);
      this.side(dim(STONE, 0.85), s, f0, f1, back, o1, 1); this.side(dim(STONE, 0.85), s + g, f0, f1, back, o1, -1);
      this.lid(STONE, s, s + g, f0, back, o1, 1); this.lid(GROOVE, s, s + g, f1, back, o1, -1);
      if (i < n - 1) this.flat(STONE, s + g, s + pitch, f0, f1, o1);
    }
  }
}

function glassId(k: MassSite, key: string, src: Win, w: Partial<Win>) {
  const win: Win = { ...src, mode: MODE.punched, trimBits: 0, group: 1, band: 0, recess: 0.04, rows: 1, barred: true, uneven: 0, ...w };
  return k.kit.id(`leal|${key}|${win.lit}|${win.glass}|${win.h}`, win);
}

function group(k: MassSite, P: Plan, g: Group) {
  const { e } = g.w, pen = new Pen(k, e), b = g.a + (g.n - 1) * g.pitch + g.ww;
  const cell: Partial<Win> = { floorH: STOREY, sill: 0.9, h: GLASS, w: g.ww, cols: 3, lift: 0, lit: 1.0 };
  if (k.lod > 0) {
    const id = glassId(k, 'far', P.win, { ...cell, trimBits: TRIM.spandrel, accent: PALE.c, recess: 0.1 });
    const u0 = (g.pitch - g.ww) / 2 + g.pitch * g.seed, lo = SILL + GLASS + INFILL, hi = SILL + STOREY;
    if (k.lod > 1) { k.m.paint(P.brick, id, g.pitch).wall(e, g.a, b, pen.y + SILL, pen.y + HEAD, u0, 0.9); return; }
    for (let r = 0; r < 2; r++) k.m.paint(P.brick, id, g.pitch).wall(e, g.a, b, pen.y + SILL + r * STOREY, pen.y + lo + r * STOREY, u0, 0.9 + r * STOREY);
    pen.flat(dim(P.brick, 0.95), g.a, b, lo, hi, 0);
    if (!g.front) return;
    for (let i = 0; i < g.n; i++) { const s0 = g.a + i * g.pitch; pen.flat(INSET, s0 + 0.22, s0 + g.ww - 0.22, lo + 0.42, lo + 0.72, 0.04); }
    for (let i = 0; i <= g.n; i++) {
      const c = g.a + i * g.pitch - (g.pitch - g.ww) / 2, h = (g.pitch - g.ww) / 2 - 0.08;
      pen.flat(P.brick, c - h, c + h, -0.5, SILL + 0.2, 0.2);
      pen.side(P.brick, c - h, -0.5, SILL + 0.2, 0, 0.2, -1); pen.side(P.brick, c + h, -0.5, SILL + 0.2, 0, 0.2, 1);
    }
    return;
  }
  const id = glassId(k, `w${g.ww}`, P.win, cell), o = -DEPTH, rev = dim(P.brick, 0.85), near = k.lod === 0;
  const u = (i: number) => (g.pitch - g.ww) / 2 + g.pitch * (g.seed + i);
  pen.lid(rev, g.a, b, HEAD, o, 0, -1);
  pen.lid(dim(CARVED, 0.9), g.a, b, SILL, o, 0, 1);
  if (!g.front) {
    for (let r = 0; r < 2; r++) {
      const y = SILL + r * STOREY, mid = y + GLASS;
      k.m.paint(FRAME, id, g.pitch).wall(e, g.a, b, pen.y + y, pen.y + mid, u(0), 0.9 + r * STOREY, o);
      pen.flat(PALE, g.a, b, mid, mid + INFILL, o);
      if (near) pen.rail(FRAME, g.a, b, mid, 0.09, o);
    }
  }
  const lo = SILL + GLASS + INFILL, hi = SILL + STOREY;
  pen.flat(dim(P.brick, 0.95), g.a, b, lo, hi, g.front ? o + 0.05 : o);
  for (let i = 0; i < g.n; i++) {
    const s0 = g.a + i * g.pitch, s1 = s0 + g.ww;
    if (g.front || i === 0) pen.side(rev, s0, SILL, HEAD, o, 0, 1);
    if (g.front || i === g.n - 1) pen.side(rev, s1, SILL, HEAD, o, 0, -1);
    if (i) pen.flat(P.brick, s0 - (g.pitch - g.ww), s0, SILL, HEAD, 0);
    if (!g.front) continue;
    for (let r = 0; r < 2; r++) {
      const y = SILL + r * STOREY, mid = y + GLASS, top = mid + INFILL;
      k.m.paint(FRAME, id, g.pitch).wall(e, s0, s1, pen.y + y, pen.y + mid, u(i), 0.9 + r * STOREY, o);
      pen.flat(PALE, s0, s1, mid, top, o);
      for (const t of [1 / 3, 2 / 3]) pen.bar(FRAME, s0 + g.ww * t, 0.07, mid, top, o);
      pen.rail(FRAME, s0, s1, mid, 0.09, o);
      if (near) pen.block(CARVED, s0 - 0.05, s1 + 0.05, y - 0.1, y, r ? -0.1 : 0, 0.06, false);
    }
    pen.flat(INSET, s0 + 0.22, s1 - 0.22, lo + 0.42, lo + 0.72, o + 0.07);
  }
  if (!g.front) return;
  for (let i = 0; i <= g.n; i++) {
    const c = g.a + i * g.pitch - (g.pitch - g.ww) / 2, h = (g.pitch - g.ww) / 2 - 0.08;
    pen.block(P.brick, c - h, c + h, -0.5, SILL + 0.2, 0, 0.2, false);
    if (near) pen.block(CARVED, c - h - 0.02, c + h + 0.02, SILL + 0.2, SILL + 0.28, 0, 0.22, false);
  }
  if (near) {
    const c = g.a + 3 * g.pitch - (g.pitch - g.ww) / 2;
    pen.block(IRON, c - 0.08, c + 0.08, 4.7, 5.3, 0, 0.12); pen.block(LAMP, c - 0.06, c + 0.06, 4.78, 5.22, 0.12, 0.18);
  }
}

const GLYPH: Record<string, number[][]> = {
  L: [[0, 1, 0, 0, 1, 0]],
  E: [[1, 1, 0, 1, 0, 0, 1, 0], [0, 0.55, 0.8, 0.55]],
  A: [[0, 0, 0.42, 1, 0.58, 1, 1, 0], [0.18, 0.35, 0.82, 0.35]],
  S: [[1, 0.85, 1, 1, 0, 1, 0, 0.55, 1, 0.5, 1, 0, 0, 0, 0, 0.15]],
  C: [[1, 0.82, 1, 0.92, 0.8, 1, 0.2, 1, 0, 0.92, 0, 0.08, 0.2, 0, 0.8, 0, 1, 0.08, 1, 0.18]],
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.55, 1, 0.55]],
  O: [[0.2, 0, 0.8, 0, 1, 0.08, 1, 0.92, 0.8, 1, 0.2, 1, 0, 0.92, 0, 0.08, 0.2, 0]],
};

function letters(pen: Pen, text: string, c: number, y: number, w: number, h: number, gap: number, o: number) {
  const total = text.length * w + (text.length - 1) * gap, face = dim(CARVED, 1.12), cast: Surf = { s: SURF.dressed, c: 0x6f6a61 };
  const lod = pen.lod;
  if (lod > 0) {
    pen.flat(dim(CARVED, 1.0), c - total / 2, c + total / 2, y, y + h, o + 0.04);
    return;
  }
  [...text].forEach((ch, i) => {
    const x = c - total / 2 + i * (w + gap);
    for (const L of GLYPH[ch]) for (let j = 0; j + 3 < L.length; j += 2) {
      const s0 = x + L[j] * w, y0 = y + L[j + 1] * h, s1 = x + L[j + 2] * w, y1 = y + L[j + 3] * h;
      if (!lod) { pen.lod = 1; pen.stroke(cast, s0 + 0.025, y0 - 0.04, s1 + 0.025, y1 - 0.04, 0.075, o, o + 0.01); }
      pen.lod = lod; pen.stroke(face, s0, y0, s1, y1, 0.07, o, o + 0.06);
    }
  });
}

function recess(k: MassSite, P: Plan, e: Edge) {
  const pen = new Pen(k, e), d = k.doors[0];
  if (!d) return;
  const c = d.s, a = c - HALF, b = c + HALF, foot = d.ground + d.rise - pen.y, head = foot + d.h;
  const t1 = head + 1.05, t2 = t1 + 1.75, t3 = t2 + 0.95;
  const o = 0.08, ALU: Surf = { s: SURF.plain, c: 0x98a1ac }, DARK: Surf = { s: SURF.glass, c: 0x15191c };
  const pane = (key: string, s0: number, s1: number, lo: number, hi: number, sill: number) => {
    const w = Math.round((s1 - s0) * 100) / 100, h = Math.round((hi - lo) * 100) / 100;
    const id = glassId(k, key, P.win, { floorH: 3.6, sill, h, w, cols: 1, frameW: 0.03, frame: ALU.c, lift: 0, glass: 0x1c2328, lit: 1.0 });
    k.m.paint(ALU, id, 3.4).wall(e, s0, s1, pen.y + lo, pen.y + hi, (3.4 - w) / 2 + 3.4 * 4, sill, o);
  };
  const f = o + 0.05;
  if (k.lod > 0) {
    const strip = (key: string, lo: number, hi: number, sill: number) => {
      const w = 2 * HALF, h = Math.round((hi - lo) * 100) / 100;
      const id = glassId(k, key, P.win, { floorH: 3.6, sill, h, w, cols: 5, frameW: 0.08, frame: ALU.c, lift: 0, glass: 0x1c2328, lit: 1.0 });
      k.m.paint(ALU, id, 5).wall(e, a, b, pen.y + lo, pen.y + hi, (5 - w) / 2 + 20, sill, o);
    };
    strip('doors', foot, head, 0.2); strip('lights', t2, t3, 1.6);
    pen.flat(DARK, a, b, head, t1, o);
    pen.flat(PALE, a, b, t3, OPEN, o);
    pen.flat(ALU, a, b, head - 0.07, head + 0.09, o + 0.03);
    if (k.lod > 1) { pen.flat(CARVED, a, b, t1, t2, f); return; }
    const leaf = (2 * HALF - 0.9) / 3;
    for (const s of [a + 0.03, a + 0.45, a + 0.45 + leaf, b - 0.45 - leaf, b - 0.45, b - 0.03]) pen.bar(ALU, s, 0.1, foot, t1, o + 0.01);
    pen.flat(ALU, a, b, t1 - 0.07, t1, o + 0.03);
    pen.flat(ALU, a + 0.45, b - 0.45, foot, foot + 0.24, o + 0.03);
    for (let i = 1; i < 5; i++) pen.bar(ALU, a + (i * 2 * HALF) / 5, 0.08, t3, OPEN, o);
    pen.rail(ALU, a, b, t3, 0.1, o);
    pen.flat(CARVED, a, b, t1, t2, f);
    pen.flat(dim(CARVED, 1.04), a, b, t2 - 0.14, t2, f + 0.05);
    pen.flat(dim(CARVED, 0.9), c - 1.12, c + 1.12, t1 + 0.05, t2 - 0.16, f + 0.01);
    letters(pen, 'LEAL', c, t1 + 0.9, 0.3, 0.56, 0.14, f + 0.005);
    letters(pen, 'SCHOOL', c, t1 + 0.18, 0.25, 0.56, 0.11, f + 0.005);
    return;
  }
  pen.flat(PALE, a, b, t3, OPEN, o);
  pen.flat(DARK, a, b, head, t1, o);
  for (let i = 0; i < 5; i++) pane('t2', a + (i * 2 * HALF) / 5, a + ((i + 1) * 2 * HALF) / 5, t2, t3, 1.6);
  const side = 0.45, leaf = (2 * HALF - 2 * side) / 3;
  const posts = [a, a + side, a + side + leaf, a + side + 2 * leaf, b - side, b];
  for (let i = 0; i < 5; i++) pane(i === 0 || i === 4 ? 'side' : 'door', posts[i], posts[i + 1], foot, head, 0.2);
  const member = (s0: number, s1: number, lo: number, hi: number, d = 0.06) => pen.block(ALU, s0, s1, lo, hi, o, o + d);
  for (const s of posts) member(Math.max(a, s - 0.05), Math.min(b, s + 0.05), foot, t1, 0.08);
  member(a, b, head - 0.06, head + 0.1, 0.1);
  member(a, b, t1 - 0.07, t1);
  for (let i = 1; i < 4; i++) {
    const s0 = posts[i] + 0.05, s1 = posts[i + 1] - 0.05;
    pen.rail(ALU, s0, s1, foot + 0.12, 0.24, o);
    pen.rail(ALU, s0, s1, head - 0.12, 0.12, o);
    pen.bar(ALU, s0 + 0.05, 0.1, foot, head, o); pen.bar(ALU, s1 - 0.05, 0.1, foot, head, o);
    pen.block(dim(ALU, 0.75), s1 - 0.2, s1 - 0.16, foot + 0.85, foot + 1.35, o, o + 0.09);
  }
  for (let i = 0; i <= 5; i++) { const s = Math.min(b - 0.04, Math.max(a + 0.04, a + (i * 2 * HALF) / 5)); pen.bar(ALU, s, 0.08, t2, OPEN, o); }
  pen.rail(ALU, a, b, t3, 0.1, o);
  pen.block(CARVED, a, b, t1, t2, 0, f);
  pen.block(dim(CARVED, 1.04), a, b, t2 - 0.14, t2, f, f + 0.07);
  pen.flat(dim(CARVED, 0.9), c - 1.12, c + 1.12, t1 + 0.05, t2 - 0.16, f + 0.005);
  letters(pen, 'LEAL', c, t1 + 0.9, 0.3, 0.56, 0.14, f + 0.005);
  letters(pen, 'SCHOOL', c, t1 + 0.18, 0.25, 0.56, 0.11, f + 0.005);
  for (const dir of [-1, 1]) {
    const X = (x: number) => c + dir * x, span = (x0: number, x1: number): [number, number] => (dir > 0 ? [X(x0), X(x1)] : [X(x1), X(x0)]);
    pen.block(dim(CARVED, 1.06), ...span(1.12, 1.26), t1 + 0.05, t2 - 0.14, f, f + 0.06);
    pen.flat(dim(CARVED, 0.82), ...span(1.34, 2.04), t1 + 0.12, t2 - 0.26, f + 0.005);
    const m = 1.69, R = dim(CARVED, 1.08), st = (x0: number, y0: number, x1: number, y1: number, w = 0.07) => pen.stroke(R, X(m + x0), t1 + y0 * 1.1, X(m + x1), t1 + y1 * 1.1, w, f, f + 0.05);
    st(0, 0.2, 0, 1.15, 0.09);
    for (const s of [-1, 1]) {
      st(0, 0.95, s * 0.18, 1.12); st(s * 0.18, 1.12, s * 0.27, 0.98); st(s * 0.27, 0.98, s * 0.2, 0.88); st(s * 0.2, 0.88, s * 0.15, 0.96, 0.05);
      st(0, 0.45, s * 0.24, 0.72, 0.1); st(0, 0.25, s * 0.22, 0.45, 0.09);
    }
  }
}

function pavilion(k: MassSite, e: Edge) {
  const pen = new Pen(k, e), top = 12.0, out = 0.3, skin = 0.08;
  const pier = 3.8, inner = 3.4, shoulder = 9.7, crown = 10.6;
  if (k.lod > 1) {
    pen.flat(STONE, -pier, -HALF, -0.5, shoulder, out); pen.flat(STONE, HALF, pier, -0.5, shoulder, out);
    pen.flat(STONE, -inner, inner, OPEN - 0.24, crown, skin);
  }
  for (const dir of k.lod > 1 ? [] : [-1, 1]) {
    const S = (x0: number, x1: number): [number, number] => (dir > 0 ? [x0, x1] : [-x1, -x0]);
    pen.fluted(...S(HALF, pier), -0.5, shoulder, 1.5, 8.7, dir * 2.95, 4, 0, out);
    pen.block(STONE, ...S(HALF, inner), shoulder, crown, 0, skin, false);
    if (k.lod < 2) pen.block(BAND, ...S(pier, PAV + 0.04), 8.75, 9.1, 0, 0.04);
    if (k.lod === 0) pen.flat(dim(BAND, 0.7), ...S(pier, PAV + 0.04), 8.89, 8.96, 0.06);
    pen.block(STONE, ...S(HALF - 0.1, HALF), 0.5, OPEN, -0.35, out - 0.08, false);
    pen.block(dim(STONE, 0.95), ...S(HALF - 0.18, HALF), 0.5, OPEN, -0.7, -0.35, false);
    const [x, , z] = pen.p(dir * 2.75, 0, out + 0.7), g = k.groundY(x, z), n = 10;
    if (k.lod) {
      k.m.paint(CARVED).box(x, g - 0.5, z, 0.8, 1.05, 0.8, e.tx, e.tz);
      k.m.paint(IRON).box(x, g + 0.55, z, 0.1, 1.87, 0.1, e.tx, e.tz, 3);
      k.m.paint(LAMP).box(x, g + 2.42, z, 0.2, 0.4, 0.2, e.tx, e.tz, 3);
      k.m.paint(IRON).box(x, g + 2.82, z, 0.24, 0.12, 0.24, e.tx, e.tz);
      continue;
    }
    k.m.paint(CARVED).box(x, g - 0.5, z, 0.8, 1.05, 0.8, e.tx, e.tz);
    k.m.paint(IRON).cyl(x, g + 0.55, z, 0.06, 0.045, 1.75, n);
    k.m.cyl(x, g + 2.3, z, 0.06, 0.13, 0.12, n, false);
    k.m.paint(LAMP).cyl(x, g + 2.42, z, 0.11, 0.11, 0.4, n, false);
    k.m.paint(IRON).cyl(x, g + 2.82, z, 0.15, 0.02, 0.18, n, false);
  }
  if (k.lod < 2) pen.fluted(-HALF, HALF, OPEN, crown, OPEN + 0.4, crown - 0.12, 0, 6, 0, skin, true);
  if (k.lod === 0) {
    pen.block(STONE, -HALF, HALF, OPEN - 0.12, OPEN, -0.35, skin);
    pen.block(dim(STONE, 0.95), -HALF, HALF, OPEN - 0.24, OPEN, -0.7, -0.35);
    pen.block(dim(STONE, 0.92), -HALF, HALF, OPEN - 0.32, OPEN, -RECESS, -0.7);
  } else if (k.lod === 1) {
    pen.flat(STONE, -HALF, HALF, OPEN - 0.24, OPEN, skin);
    pen.lid(dim(STONE, 0.95), -HALF, HALF, OPEN - 0.24, -RECESS, skin, -1);
  }
  if (k.lod === 0) { pen.block(CARVED, -HALF, HALF, OPEN + 0.04, OPEN + 0.24, skin, skin + 0.04); for (let i = 1; i < 21; i++) pen.bar(GROOVE, -HALF + i * 0.2, 0.05, OPEN + 0.06, OPEN + 0.22, skin + 0.04); }
  const back = -5;
  const ring = (c: Surf, lo: number, hi: number, o: number) => {
    const x = PAV + o, f = o, r = back - o;
    pen.flat(c, -x, x, lo, hi, f);
    pen.side(c, -x, lo, hi, r, f, -1); pen.side(c, x, lo, hi, r, f, 1);
    k.m.paint(c, 0, k.gr).faceTo([pen.p(-x, lo, r), pen.p(x, lo, r), pen.p(x, hi, r), pen.p(-x, hi, r)], -e.nx, 0, -e.nz);
    if (k.lod > 0) return;
    for (const [y, d] of [[hi, 1], [lo, -1]]) {
      pen.lid(c, -x, x, y, -0.3, f, d); pen.lid(c, -x, x, y, r, back + 0.3, d);
      pen.lid(c, -x, -PAV + 0.3, y, back + 0.3, -0.3, d); pen.lid(c, PAV - 0.3, x, y, back + 0.3, -0.3, d);
    }
  };
  ring(BAND, 11.3, 11.68, 0.05);
  ring(STONE, 11.68, top + 0.06, 0.07);
}

export default {
  id: 'osm:way/293231596',

  arrange(_city, model, reg) {
    const main = model.detail![0], q = model.masses[0], base = model.base;
    if (model.masses.length !== 5) return;
    const win = { ...main.style.win }, brick = main.style.wall;
    const blank = cloneStyle(main.style);
    blank.win = { ...win, mode: MODE.none };
    reg(main, blank);
    const P: Plan = { groups: [], win, brick };
    for (const w of main.walls) {
      w.style = blank;
      const e = w.e, mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      const front = e.nz > 0.9 && e.len > 30;
      const doors = model.doors!.filter((o) => o.wall === w);
      for (const r of w.runs) {
        if (r.hide > q.y0) continue;
        let a = r.s0 + (front ? 1.1 : 1.4), b = r.s1 - (front ? 1.1 : 1.4);
        for (const o of doors) { const h = o.w / 2 + 1.1; if (o.s < (a + b) / 2) a = Math.max(a, o.s + h); else b = Math.min(b, o.s - h); }
        const L = b - a, pitch = front ? 2.45 : 2.6, ww = 1.7;
        if (front && L > 5 * pitch + ww) {
          const s = (a + b - (5 * pitch + ww)) / 2;
          P.groups.push({ w, a: s, n: 6, pitch, ww, front, seed: Math.abs(Math.round(mx)) % 60 });
          fitOf(w).cuts.push({ s0: s, s1: s + 5 * pitch + ww, y0: base + SILL, y1: base + HEAD });
          continue;
        }
        if (L < ww + 0.5) continue;
        const sets = Math.max(1, Math.round((L + 1.6) / (3 * pitch + 1.4)));
        const n = Math.min(front ? 3 : 4, Math.floor((L - (sets - 1) * 1.4) / sets / pitch + (pitch - ww) / pitch));
        if (n < 1 || (n < 2 && !front)) continue;
        const len = (n - 1) * pitch + ww, gap = sets > 1 ? (L - sets * len) / (sets - 1) : 0;
        for (let i = 0; i < sets; i++) {
          const s = sets > 1 ? a + i * (len + gap) : (a + b - len) / 2;
          P.groups.push({ w, a: s, n, pitch, ww, front, seed: (Math.abs(Math.round(mx + mz)) + i * 7) % 60 });
          fitOf(w).cuts.push({ s0: s, s1: s + len, y0: base + SILL, y1: base + HEAD });
        }
      }
    }
    for (const i of [2, 3, 4]) for (const w of model.detail![i].walls) if (w.e.nz > 0.9) fitOf(w).cuts.push({ s0: 0, s1: w.e.len, y0: base - 3, y1: base + 13, coat: brick, blank: true });
    for (const d of model.doors!) if (d.mass === 1) d.seat = -0.12;
    const lintel = model.detail![2].walls.find((w) => w.e.nz > 0.9);
    if (lintel) P.frame = edgeAB(pt2(lintel.e, lintel.e.len / 2), lintel.e.b);
    plans.set(model, P);
  },

  draw(k) {
    const P = plans.get(k.model);
    if (!P) return;
    if (k.index === 0) for (const g of P.groups) group(k, P, g);
    if (k.index === 1 && k.doors[0]) recess(k, P, k.doors[0].wall.e);
    if (k.index === 2 && P.frame) pavilion(k, P.frame);
  },

  collide(k) {
    const P = plans.get(k.model);
    if (!P?.frame || k.index !== 2) return;
    const e = P.frame, y = k.model.base;
    k.m.ebox(e, -3.8, -HALF, y - 0.5, y + 9.7, 0, 0.3, 1); k.m.ebox(e, HALF, 3.8, y - 0.5, y + 9.7, 0, 0.3, 1);
  },
} satisfies Site;
