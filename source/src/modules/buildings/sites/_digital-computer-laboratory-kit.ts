import { Face, NO, hash, type Q2 } from '../realism/brickwork-kit.ts';
import { MODE, SURF, at, cloneStyle, edgeAB, pt2, shade, type City, type Detail, type Door, type Edge, type Mass, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Style, type Surf, type Wall, type Win, type XZ } from './_api.ts';

export { NO, hash, type Q2 };
export type Span = [number, number];
export const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

export function outside(a: number, b: number, gaps: Span[]): Span[] {
  const out: Span[] = [];
  let t = a;
  for (const [p, q] of [...gaps].sort((x, y) => x[0] - y[0])) {
    if (q <= t) continue;
    if (p >= b) break;
    if (p > t + 0.01) out.push([t, p]);
    t = Math.max(t, q);
  }
  if (b > t + 0.01) out.push([t, b]);
  return out;
}

export const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
export const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
export const off = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;

export interface Grid { a: number; n: number; bw: number; y: number; rows: number; win: Win; id: number }

export type Draw = (k: MassSite) => void;

export class Layout {
  readonly city: City; readonly m: Model; readonly reg: Reg; readonly like: Win;
  readonly draws: Draw[][]; readonly solids: ((b: MeshBuf) => void)[][];
  private ids = new Map<string, number>();
  private count = 0;
  constructor(city: City, m: Model, reg: Reg, like: Win) {
    this.city = city; this.m = m; this.reg = reg; this.like = like;
    this.draws = m.masses.map(() => []); this.solids = m.masses.map(() => []);
  }
  id(w: Win) {
    const key = JSON.stringify(w);
    let i = this.ids.get(key);
    if (i === undefined) this.ids.set(key, (i = this.city.addStyle(w)));
    return i;
  }
  win(w: number, h: number, o: Partial<Win> = {}): Win {
    const L = this.like;
    return {
      mode: MODE.punched, floorH: h + 0.2, w, h, sill: 0.1, recess: 0.25, deep: true, cols: 1, rows: 1, trim: 0x30363c, trimBits: 0,
      frame: 0x2c3034, frameW: 0.07, seed: this.m.seed % 997, lit: 0.45, room: L.room, band: 0, glass: 0x34404a, group: 1,
      shutter: L.shutter, accent: L.accent, lift: 0, fit: 0, uneven: 0, barred: true, base: this.m.base, ...o,
    };
  }
  curtain(n: number, bw: number, rows: number, fh: number, o: Partial<Win> = {}) {
    const win = this.win(bw, fh, { mode: MODE.curtain, floorH: fh, sill: 0, recess: 0.05, deep: false, ...o });
    return { n, bw, rows, win, id: this.id(win) };
  }
  on(i: number, f: Draw) { this.draws[i].push(f); }
  solid(i: number, f: (b: MeshBuf) => void) { this.solids[i].push(f); }
  next() { return this.count++; }
  ground(x: number, z: number) { return this.city.groundY(x, z) - this.m.base; }
  restyle(i: number, edit: (st: Style) => void) {
    const d = this.m.detail![i], st = cloneStyle(d.style);
    st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined;
    st.ground = undefined; st.top = undefined; st.second = undefined; st.glass = undefined;
    st.floors = Math.max(1, st.floors);
    st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false;
    st.feat = new Set(['no_sign', 'no_clutter', 'no_chimney']);
    edit(st);
    d.style = st; this.reg(d, st); d.elements = [];
    for (const w of d.walls) { w.style = st; w.fit = undefined; w.bays = undefined; }
    return st;
  }
  walls(i: number) {
    const q = this.m.masses[i], d = this.m.detail![i];
    return d.walls.filter((w) => w.runs.some((r) => r.hide < q.y1 - 0.5)).map((w) => new Elev(this, i, q, d, w));
  }
}

export class Elev {
  readonly L: Layout; readonly i: number; readonly q: Mass; readonly d: Detail; readonly w: Wall; readonly e: Edge;
  readonly len: number; readonly top: number; readonly crown: number; readonly doors: Door[];
  readonly grids: Grid[] = [];
  readonly dir: 'N' | 'E' | 'S' | 'W';
  constructor(L: Layout, i: number, q: Mass, d: Detail, w: Wall) {
    this.L = L; this.i = i; this.q = q; this.d = d; this.w = w; this.e = w.e; this.len = w.e.len;
    this.top = q.y1 - L.m.base; this.crown = this.top + (d.roof.shape === 'flat' ? d.style.parapet : 0);
    this.doors = L.m.doors!.filter((o) => o.wall === w);
    const e = w.e;
    this.dir = Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N';
  }
  get mid(): XZ { return pt2(this.e, this.len / 2); }
  s(t: number) { const e = this.e; return Math.abs(e.tx) > Math.abs(e.tz) ? (t - e.a[0]) / e.tx : (t - e.a[1]) / e.tz; }
  span(a: number, b: number): Span { const p = this.s(a), q = this.s(b); return p < q ? [p, q] : [q, p]; }
  runs(): [number, number, number][] {
    return this.w.runs.filter((r) => r.hide < this.q.y1 - 0.5).map((r) => [r.s0, r.s1, Math.max(this.q.y0, r.hide) - this.L.m.base]);
  }
  ground(s: number, o = 0.5) { const [x, z] = pt2(this.e, s, o); return this.L.ground(x, z); }
  doorGaps(pad = 0.15): Span[] { return this.doors.map((o) => [o.s - o.w / 2 - pad, o.s + o.w / 2 + pad]); }
  coat(s0: number, s1: number, y0: number, y1: number, c: Surf) {
    const b = this.L.m.base;
    fitOf(this.w).cuts.push({ s0, s1, y0: y0 <= 0.01 ? -1e4 : b + y0, y1: b + y1, coat: c, blank: true });
  }
  grid(c: number, n: number, bw: number, y: number, rows: number, win: Win, wall: Surf = this.w.style.wall): Grid {
    const id = this.L.id(win), a = c - (n * bw) / 2, base = this.L.m.base + y - win.sill, fit = fitOf(this.w);
    const s0 = Math.max(0, a), s1 = Math.min(this.len, a + n * bw), y1 = base + rows * win.floorH;
    fit.cuts.push({ s0, s1, y0: base, y1 });
    fit.panels.push({ src: {}, index: this.L.next(), s0, s1, y0: base, y1, wall, glass: win.glass, depth: 0, win, id, rows, n, bw, a, base, pattern: win.mode === MODE.curtain ? 'curtain' : win.mode === MODE.ribbon ? 'ribbon' : 'punched', blank: false });
    const g = { a, n, bw, y, rows, win, id };
    this.grids.push(g);
    return g;
  }
  row(cs: number[], bw: number, y: number, win: Win) {
    let run: number[] = [];
    const flush = () => { if (run.length) this.grid((run[0] + run[run.length - 1]) / 2, run.length, bw, y, 1, win); run = []; };
    for (const c of cs) {
      const hit = this.doors.some((o) => Math.abs(o.s - c) < o.w / 2 + bw / 2 + 0.2 && y - win.sill < o.ground + o.rise + o.h - this.L.m.base + 0.3);
      if (hit) { flush(); continue; }
      if (run.length && Math.abs(c - run[run.length - 1] - bw) > 0.01) flush();
      run.push(c);
    }
    flush();
  }
}

export function each(g: Grid, f: (c: number, y: number, i: number, r: number) => void) {
  for (let r = 0; r < g.rows; r++) for (let i = 0; i < g.n; i++) f(g.a + (i + 0.5) * g.bw, g.y + r * g.win.floorH, i, r);
}

export class Pen {
  readonly k: MassSite; readonly m: MeshBuf; readonly e: Edge; readonly F: Face; readonly b: number;
  readonly near: boolean; readonly far: boolean; readonly close: boolean;
  constructor(k: MassSite, e: Edge, o0 = 0) {
    this.k = k; this.m = k.m; this.e = e; this.b = k.model.base;
    this.near = k.lod === 0 && k.fine; this.far = k.lod >= 2; this.close = k.close;
    this.F = new Face(k.m, e); this.F.o0 = o0; this.F.gr = k.gr; this.F.lite = !k.close; this.F.dv = -k.mass.y0;
  }
  on(s: Surf, t = 1) { this.F.paint(s, 0, t); return this; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.b + y, o + this.F.o0); }
  front(s0: number, s1: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.F.front(s0, s1, y0 + this.b, y1 + this.b, this.far ? o + 0.06 : o, k0, k1);
  }
  box(s0: number, s1: number, y0: number, y1: number, d: number, skip = 0, back = 0) {
    if (this.far) return this.front(s0, s1, y0, y1, d);
    if (Math.min(s1 - s0, y1 - y0) > 0.4 || this.close) this.F.block(s0, s1, y0 + this.b, y1 + this.b, d, this.close ? 0.012 : 0, skip, back);
    else this.F.slab(s0, s1, y0 + this.b, y1 + this.b, d, skip, back);
  }
  bar(s0: number, s1: number, y0: number, y1: number, d: number, back = 0) {
    if (!this.near) return this.front(s0, s1, y0, y1, d);
    const tall = y1 - y0 > s1 - s0;
    this.F.slab(s0, s1, y0 + this.b, y1 + this.b, d, tall ? NO.top | NO.bottom : NO.left | NO.right, back);
  }
  quad(a: number[], b: number[], c: number[], d: number[], ds: number, dy: number, dO: number, k0 = 1, k1 = k0) {
    const u = (q: number[]) => [q[0], q[1] + this.b, q[2]];
    this.F.quad(u(a), u(b), u(c), u(d), ds, dy, dO, k0, k1);
  }
  mullion(s0: number, s1: number, y0: number, y1: number, d: number, back: number) {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    if (!this.near) return this.front(s0, s1, y0, y1, d);
    const F = this.F, m = this.m, a = y0 + this.b, b = y1 + this.b, q = 0.35, o = 0.937, k = 0.9;
    F.front(s0, s1, a, b, d);
    if (y1 - y0 > s1 - s0) {
      m.q(F.v(s0, a, back, -q, 0, o, k), F.v(s0, a, d, -q, 0, o, k), F.v(s0, b, d, -q, 0, o, k), F.v(s0, b, back, -q, 0, o, k));
      m.q(F.v(s1, a, d, q, 0, o, k), F.v(s1, a, back, q, 0, o, k), F.v(s1, b, back, q, 0, o, k), F.v(s1, b, d, q, 0, o, k));
    } else {
      m.q(F.v(s0, a, back, 0, -q, o, k), F.v(s1, a, back, 0, -q, o, k), F.v(s1, a, d, 0, -q, o, k), F.v(s0, a, d, 0, -q, o, k));
      m.q(F.v(s0, b, d, 0, q, o, 1), F.v(s1, b, d, 0, q, o, 1), F.v(s1, b, back, 0, q, o, 1), F.v(s0, b, back, 0, q, o, 1));
    }
  }
  cheek(s: number, y0: number, y1: number, a: number, b: number, dir: number, k0 = 0.8, k1 = 0.95) {
    this.quad([s, y0, a], [s, y1, a], [s, y1, b], [s, y0, b], dir, 0, 0, k0, k1);
  }
  lid(s0: number, s1: number, y: number, a: number, b: number, up = 1, k0 = 0.85, k1 = 1) {
    this.quad([s0, y, a], [s1, y, a], [s1, y, b], [s0, y, b], 0, up, 0, k0, k1);
  }
  run(s0: number, s1: number, prof: Q2[], ends = 3) {
    if (s1 - s0 < 0.02) return;
    let top = 0; for (const q of prof) top = Math.max(top, q[0]);
    const y0 = prof[0][1], y1 = prof[prof.length - 1][1];
    if (this.far) return this.front(s0, s1, y0, y1, top);
    const P: Q2[] = this.near || prof.length <= 4 ? prof : [[0, y0], [top, y0], [top, y1 - 0.02], [0, y1]];
    this.F.run(s0, s1, P.map(([o, y]): Q2 => [o, y + this.b]), ends);
  }
  tube(s0: number, s1: number, y: number, o: number, r: number, n = 8) {
    const F = this.F, Y = y + this.b;
    let first = -1;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, ny = -Math.cos(t), no = Math.sin(t), k = 0.82 + 0.2 * ny;
      const v = F.v(s0, Y + ny * r, o + no * r, 0, ny, no, k);
      F.v(s1, Y + ny * r, o + no * r, 0, ny, no, k);
      if (first < 0) first = v;
      if (i) this.m.q(v - 2, v - 1, v + 1, v);
    }
  }
  solid(s: Surf, s0: number, s1: number, y0: number, y1: number, a: number, b: number, open = 0) {
    const o = this.F.o0;
    this.m.paint(s).ebox(this.e, s0, s1, y0 + this.b, y1 + this.b, a + o, b + o, open);
  }
  beam(s: Surf, a: number[], b: number[], w: number) { this.m.paint(s).beam(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), w); }
  poly(s: Surf, pts: number[][], ds: number, dy: number, dO: number) {
    const e = this.e;
    this.m.paint(s).faceTo(pts.map((q) => this.p(q[0], q[1], q[2])), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  }
  glass(g: { id: number; bw: number; win: Win }, s0: number, s1: number, y0: number, y1: number, o: number, u0 = 0, v0 = 0) {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    this.m.paint(S(g.win.frame), g.id, g.bw).wall(this.e, s0, s1, y0 + this.b, y1 + this.b, u0, v0, o + this.F.o0 + (this.far ? 0.06 : 0));
  }
  glassPoly(g: { id: number; bw: number; win: Win }, pts: Q2[], o: number, u: number, v: number) {
    if (pts.length < 3) return;
    const m = this.m, e = this.e, i0 = m.nv;
    let area = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const P = area < 0 ? [...pts].reverse() : pts;
    m.paint(S(g.win.frame), g.id, g.bw);
    for (const [s, y] of P) m.v(...this.p(s, y, o + (this.far ? 0.06 : 0)), e.nx, 0, e.nz, s - u, y - v);
    for (let i = 1; i < P.length - 1; i++) m.tri(i0, i0 + i, i0 + i + 1);
  }
  seat(w: Win) { return this.m.facade?.seat(w) ?? 0; }
  sign(lines: string[], s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, serif = false, lit = false) {
    if (this.k.lod > 0) return;
    this.k.signs.push({ text: lines[0], ...(lines.length > 1 && { lines }), p: this.p(s, y, o), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif, lit });
  }
}

export const edge = (a: XZ, b: XZ) => edgeAB(a, b);

export function arc(s0: number, s1: number, y: number, rise: number, n: number): Q2[] {
  const hw = (s1 - s0) / 2, c = s0 + hw, R = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, hw / R));
  return Array.from({ length: n + 1 }, (_, i): Q2 => { const t = -A + (2 * A * i) / n; return [c + R * Math.sin(t), y + rise - R + R * Math.cos(t)]; });
}
export function heightOn(pts: Q2[], s: number) {
  for (let i = 1; i < pts.length; i++) if (s <= pts[i][0] + 1e-6) {
    const [a, ya] = pts[i - 1], [b, yb] = pts[i];
    return b - a < 1e-6 ? yb : ya + ((yb - ya) * Math.max(0, s - a)) / (b - a);
  }
  return pts[pts.length - 1][1];
}

export function notices(P: Pen, a: number, b: number, y: number, n: number, o: number) {
  if (!P.near) return;
  const lw = (b - a) / n;
  for (let i = 0; i < n; i++) {
    if (n > 2 && (i === 0 || i === n - 1)) continue;
    const c = a + (i + 0.5) * lw + (i % 2 ? 0.05 : -0.05), Y = y + P.b;
    P.on(S(0xe9e9e4)).F.front(c - 0.1, c + 0.1, Y + 1.45, Y + 1.7, o);
    if (!P.close) continue;
    P.on(S(0x2c4a8a)).F.front(c - 0.08, c + 0.08, Y + 1.63, Y + 1.68, o + 0.004);
    P.on(S(0x8a8c90));
    for (let j = 0; j < 4; j++) P.F.front(c - 0.07, c + (j === 3 ? 0.02 : 0.07), Y + 1.59 - j * 0.035, Y + 1.602 - j * 0.035, o + 0.004);
  }
}

export function reader(P: Pen, s: number, y: number, o = 0) {
  if (!P.near) return;
  P.on(S(0x8d9196)).box(s - 0.07, s + 0.07, y - 0.11, y + 0.11, o + 0.015, 0, o);
  P.on(S(0x1a1b1d)).box(s - 0.045, s + 0.045, y - 0.075, y + 0.075, o + 0.04, 0, o + 0.015);
  P.on(S(0xff3020, SURF.lamp)).front(s - 0.02, s + 0.02, y + 0.04, y + 0.055, o + 0.043);
}
