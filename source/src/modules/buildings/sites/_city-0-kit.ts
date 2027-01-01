


import {
  MODE, SURF, TRIM, mixc, parseColor, pt2, shade,
  type City, type Detail, type Door, type Edge, type Mass, type MassSite, type MeshBuf, type Model, type Reg,
  type Style, type Surf, type Wall, type Win, type XZ, type Zone,
} from './_api.ts';

type Span = [number, number];
type Sec = [number, number];
type Run = Wall['runs'][number];
type Colonnade = NonNullable<Door['cols']>;
export type Paint = Surf | number | string;
export type Walls = Wall | readonly Wall[] | undefined | null;

const S = SURF;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const fin = (v: number | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
const mk = (c: number, s: number = S.plain): Surf => ({ c, s });
const dim = (f: Surf, t: number): Surf => ({ c: shade(f.c, t), s: f.s });
const isBrick = (s: number) => s === S.brick || s === S.brick2 || s === S.brick3 || (s >= S.brick_orange && s <= S.brick_diaper);
const isStone = (s: number) => s === S.stone || s === S.sandstone || s === S.terracotta || s === S.stone_rough || s === S.stone_granite || s === S.dressed;
const isMasonry = (s: number) => isBrick(s) || isStone(s) || s === S.concrete || s === S.block || s === S.block_split || s === S.concrete_board || s === S.concrete_precast;
const isBoard = (s: number) => s === S.siding || s === S.shingle_wood || s === S.wood || s === S.wood_slat || s === S.stucco_timber;
const isMetal = (s: number) => s === S.panel || s === S.panel_composite || s === S.metal || s === S.seam || s === S.metal_corrugated || s === S.panel_ribbed;
const isGlass = (s: number) => s === S.glass || s === S.glass_grid || s === S.panel_translucent;
const isHome = (st: Style) => st.arch === 'house' || st.arch === 'shed';
const isGrand = (st: Style) => st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
const isModern = (st: Style) => st.arch === 'modern' || st.arch === 'tower' || st.arch === 'midcentury' || st.arch === 'brutalist' || st.arch === 'strip' || st.arch === 'utility';
const isPitched = (s: number) => s === S.shingle || s === S.slate || s === S.tile || s === S.seam || s === S.shingle_wood || s === S.copper || s === S.metal_corrugated;
const GLASS = mk(0x2f3a40, S.glass), IRON = mk(0x2c2e30, S.metal);

function paintOf(p: Paint | undefined, d: Surf): Surf {
  if (p === undefined || p === null) return d;
  if (typeof p === 'number') return { c: p, s: d.s };
  if (typeof p === 'string') { const c = parseColor(p); return c === undefined ? d : { c, s: d.s }; }
  return p;
}


export interface Palette {
    trim: Surf;
    stone: Surf;
    wood: Surf;
    steps: Surf;
    deck: Surf;
    base: Surf;
    roof: Surf;
    soffit: Surf;
    iron: Surf;
    wall: Surf;
}

const palettes = new WeakMap<Style, Palette>();
let lastStyle: Style | undefined, lastPalette: Palette | undefined;

export function palette(w: Wall | Style): Palette {
  const st = 'style' in w ? w.style : w;
  if (st === lastStyle) return lastPalette!;
  const had = palettes.get(st);
  if (had) { lastStyle = st; return (lastPalette = had); }
  const wall = isGlass(st.wall.s) ? mk(0x8a8c8c, S.metal) : st.wall;
  let trim: Surf = isGlass(st.trim.s) ? mk(0x5a5e62, S.metal) : { c: st.trim.c, s: st.trim.s };
  if (trim.s === S.wood || trim.s === S.siding) trim = mk(trim.c);
  if (isMasonry(trim.s) && !isBrick(trim.s)) trim = mk(trim.c, S.dressed);
  const home = isHome(st), grand = isGrand(st);
  const stone = isMasonry(trim.s) && !isBrick(trim.s) ? trim : mk(st.trimGiven && lum(trim.c) > 0.45 ? trim.c : mixc(0xcfc6b2, wall.c, 0.12), S.dressed);
  const wood = mk(trim.s === S.dressed && !st.trimGiven && home ? 0xe2ded4 : isBrick(trim.s) ? 0xdcd6c8 : trim.c);
  const steps = grand ? mk(mixc(stone.c, 0x9a968c, 0.35), S.dressed) : mk(mixc(0xa9a59c, st.plinth.c, 0.15), S.concrete);
  const deck = mk(mixc(0x857b70, wood.c, 0.12), S.wood);
  const base = isGlass(st.plinth.s) ? mk(0x8f8b83, S.concrete) : st.plinth;
  const roof = isPitched(st.roof.s) ? st.roof : grand ? mk(0x6d8f80, S.copper) : isModern(st) ? mk(0x55585a, S.membrane) : mk(0x56534f, S.shingle);
  const p: Palette = { trim, stone, wood, steps, deck, base, roof, soffit: mk(shade(wood.c, 0.92)), iron: IRON, wall };
  palettes.set(st, p);
  return p;
}


const F = 1, K = 2, L = 4, R = 8, T = 16, B = 32, RELIEF = F | L | R | T | B, SIDES = F | K | L | R;

const CORNERS = new Float64Array(12);

class Pen {
  m!: MeshBuf;
  raw = false;
  ax = 0; az = 0; tx = 1; tz = 0; nx = 0; nz = 1;
    hand = 1;
    o = 0;
  lod = 0;
  col = false;

  on(k: MassSite, e: Edge, o = 0) {
    if (this.m !== k.m) {
      const m = (this.m = k.m), proto = Object.getPrototypeOf(m);
      this.raw = !!proto && Object.getPrototypeOf(proto) === Object.prototype && !Object.hasOwn(m, 'v') && !Object.hasOwn(m, 'tri') && !Object.hasOwn(m, 'q');
    }
    this.ax = e.a[0]; this.az = e.a[1]; this.tx = e.tx; this.tz = e.tz; this.nx = e.nx; this.nz = e.nz;
    this.hand = e.tx * e.nz - e.tz * e.nx < 0 ? -1 : 1;
    this.o = o; this.col = !!k.col; this.lod = level(k);
    return this;
  }
  use(f: Surf) { const m = this.m; m.col = f.c; m.surf = f.s; m.style = 0; m.bay = 0; return this; }

  v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao: number, u: number, w: number) {
    o += this.o;
    const a = 0.5 + 0.5 * ao, m = this.m, tx = this.tx, tz = this.tz, nx = this.nx, nz = this.nz;
    const x = this.ax + tx * s + nx * o, z = this.az + tz * s + nz * o, X = (tx * ns + nx * no) * a, Y = ny * a, Z = (tz * ns + nz * no) * a;
    const n = m.nv, i = n * 10, f = m.f;
    if (!this.raw || i + 10 > f.length) return m.v(x, y, z, X, Y, Z, u, w);
    f[i] = x; f[i + 1] = y; f[i + 2] = z; f[i + 3] = X; f[i + 4] = Y; f[i + 5] = Z;
    f[i + 6] = u; f[i + 7] = w; f[i + 8] = m.bay; f[i + 9] = m.style;
    const j = n * 4, c = m.c, col = m.col;
    c[j] = (col >> 16) & 255; c[j + 1] = (col >> 8) & 255; c[j + 2] = col & 255; c[j + 3] = m.surf;
    m.nv = n + 1;
    return n;
  }
  q4(a: number, b: number, c: number, d: number) {
    if (this.hand < 0) { const t = b; b = d; d = t; }
    const m = this.m, i = m.ni, x = m.idx;
    if (!this.raw || i + 6 > x.length) { m.q(a, b, c, d); return; }
    x[i] = a; x[i + 1] = b; x[i + 2] = c; x[i + 3] = a; x[i + 4] = c; x[i + 5] = d;
    m.ni = i + 6;
  }
  t3(a: number, b: number, c: number) {
    if (this.hand < 0) { const t = b; b = c; c = t; }
    const m = this.m, i = m.ni, x = m.idx;
    if (!this.raw || i + 3 > x.length) { m.tri(a, b, c); return; }
    x[i] = a; x[i + 1] = b; x[i + 2] = c;
    m.ni = i + 3;
  }

  face4(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, s3: number, y3: number, o3: number,
    ns: number, ny: number, no: number, a0: number, a1: number, a2: number, a3: number, u0: number, w0: number, u1: number, w1: number, u2: number, w2: number, u3: number, w3: number, flip: boolean) {
    const m = this.m, n = m.nv, f = m.f, x = m.idx, q = m.ni;
    if (!this.raw || n * 10 + 40 > f.length || q + 6 > x.length) {
      const a = this.v(s0, y0, o0, ns, ny, no, a0, u0, w0), b = this.v(s1, y1, o1, ns, ny, no, a1, u1, w1), c = this.v(s2, y2, o2, ns, ny, no, a2, u2, w2), d = this.v(s3, y3, o3, ns, ny, no, a3, u3, w3);
      if (flip) this.q4(a, d, c, b); else this.q4(a, b, c, d);
      return;
    }
    const tx = this.tx, tz = this.tz, nx = this.nx, nz = this.nz, ax = this.ax, az = this.az, off = this.o, bay = m.bay, st = m.style;
    const X = tx * ns + nx * no, Z = tz * ns + nz * no;
    let i = n * 10, o = o0 + off, a = 0.5 + 0.5 * a0;
    f[i] = ax + tx * s0 + nx * o; f[i + 1] = y0; f[i + 2] = az + tz * s0 + nz * o; f[i + 3] = X * a; f[i + 4] = ny * a; f[i + 5] = Z * a; f[i + 6] = u0; f[i + 7] = w0; f[i + 8] = bay; f[i + 9] = st;
    i += 10; o = o1 + off; a = 0.5 + 0.5 * a1;
    f[i] = ax + tx * s1 + nx * o; f[i + 1] = y1; f[i + 2] = az + tz * s1 + nz * o; f[i + 3] = X * a; f[i + 4] = ny * a; f[i + 5] = Z * a; f[i + 6] = u1; f[i + 7] = w1; f[i + 8] = bay; f[i + 9] = st;
    i += 10; o = o2 + off; a = 0.5 + 0.5 * a2;
    f[i] = ax + tx * s2 + nx * o; f[i + 1] = y2; f[i + 2] = az + tz * s2 + nz * o; f[i + 3] = X * a; f[i + 4] = ny * a; f[i + 5] = Z * a; f[i + 6] = u2; f[i + 7] = w2; f[i + 8] = bay; f[i + 9] = st;
    i += 10; o = o3 + off; a = 0.5 + 0.5 * a3;
    f[i] = ax + tx * s3 + nx * o; f[i + 1] = y3; f[i + 2] = az + tz * s3 + nz * o; f[i + 3] = X * a; f[i + 4] = ny * a; f[i + 5] = Z * a; f[i + 6] = u3; f[i + 7] = w3; f[i + 8] = bay; f[i + 9] = st;
    const c = m.c, col = m.col, r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255, sf = m.surf;
    for (let j = n * 4, e = j + 16; j < e; j += 4) { c[j] = r; c[j + 1] = g; c[j + 2] = b; c[j + 3] = sf; }
    m.nv = n + 4;
    const sw = flip !== (this.hand < 0), B1 = sw ? n + 3 : n + 1, D1 = sw ? n + 1 : n + 3;
    x[q] = n; x[q + 1] = B1; x[q + 2] = n + 2; x[q + 3] = n; x[q + 4] = n + 2; x[q + 5] = D1;
    m.ni = q + 6;
  }
  front(s0: number, s1: number, y0: number, y1: number, o: number, a0 = 1, a1 = a0, dir = 1) {
    if (!(s1 - s0 > 1e-4 && y1 - y0 > 1e-4)) return;
    this.face4(s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o, 0, 0, dir, a0, a0, a1, a1, s0, y0, s1, y0, s1, y1, s0, y1, dir <= 0);
  }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, dir = 1, a0 = 1, a1 = a0) {
    if (!(s1 - s0 > 1e-4 && o1 - o0 > 1e-4)) return;
    this.face4(s0, y, o0, s0, y, o1, s1, y, o1, s1, y, o0, 0, dir, 0, a0, a1, a1, a0, s0, o0, s0, o1, s1, o1, s1, o0, dir <= 0);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number, a0 = 1, a1 = a0) {
    if (!(o1 - o0 > 1e-4 && y1 - y0 > 1e-4)) return;
    this.face4(s, y0, o1, s, y0, o0, s, y1, o0, s, y1, o1, dir, 0, 0, a1, a0, a0, a1, o1, y0, o0, y0, o0, y1, o1, y1, dir <= 0);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = RELIEF, root = 0.7) {
    if (!(s1 > s0 && y1 > y0 && o1 > o0)) return;
    if (mask & F) this.front(s0, s1, y0, y1, o1);
    if (mask & K) this.front(s0, s1, y0, y1, o0, 0.85, 0.85, -1);
    if (mask & L) this.side(s0, y0, y1, o0, o1, -1, root, 0.95);
    if (mask & R) this.side(s1, y0, y1, o0, o1, 1, root, 0.95);
    if (mask & T) this.flat(s0, s1, y1, o0, o1, 1, Math.max(root, 0.85), 1);
    if (mask & B) this.flat(s0, s1, y0, o0, o1, -1, root * 0.8, 0.8);
  }

  quad(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, s3: number, y3: number, o3: number,
    ds: number, dy: number, dout: number, a = 1, b = a) {
    const ux = s2 - s0, uy = y2 - y0, uz = o2 - o0, vx = s3 - s1, vy = y3 - y1, vz = o3 - o1;
    let ns = uy * vz - uz * vy, ny = uz * vx - ux * vz, no = ux * vy - uy * vx;
    const l = Math.sqrt(ns * ns + ny * ny + no * no);
    if (!(l > 1e-8)) return;
    const flip = ns * ds + ny * dy + no * dout < 0, f = (flip ? -1 : 1) / l;
    ns *= f; ny *= f; no *= f;
    const A = Math.abs(ns), C = Math.abs(ny), D = Math.abs(no);
    const uo = A > C && A > D, vo = C >= A && C >= D;
    this.face4(s0, y0, o0, s1, y1, o1, s2, y2, o2, s3, y3, o3, ns, ny, no, a, a, b, b, uo ? o0 : s0, vo ? o0 : y0, uo ? o1 : s1, vo ? o1 : y1, uo ? o2 : s2, vo ? o2 : y2, uo ? o3 : s3, vo ? o3 : y3, flip);
  }
  tri(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, ds: number, dy: number, dout: number, a = 1) {
    const ux = s1 - s0, uy = y1 - y0, uz = o1 - o0, vx = s2 - s0, vy = y2 - y0, vz = o2 - o0;
    let ns = uy * vz - uz * vy, ny = uz * vx - ux * vz, no = ux * vy - uy * vx;
    const l = Math.sqrt(ns * ns + ny * ny + no * no);
    if (!(l > 1e-8)) return;
    const flip = ns * ds + ny * dy + no * dout < 0, f = (flip ? -1 : 1) / l;
    ns *= f; ny *= f; no *= f;
    const up = Math.abs(ny) > 0.7;
    const i0 = this.v(s0, y0, o0, ns, ny, no, a, s0 + o0, up ? o0 : y0), i1 = this.v(s1, y1, o1, ns, ny, no, a, s1 + o1, up ? o1 : y1), i2 = this.v(s2, y2, o2, ns, ny, no, a, s2 + o2, up ? o2 : y2);
    if (flip) this.t3(i0, i2, i1); else this.t3(i0, i1, i2);
  }

  sweep(s0: number, s1: number, sec: readonly Sec[], cap0 = true, cap1 = true, m0 = 0, m1 = 0, soft = false) {
    if (!(s1 - s0 > 1e-3)) return;
    const n = sec.length;
    let run = 0;
    for (let i = 0; i < n - 1; i++) {
      const p = sec[i], q = sec[i + 1], dout = q[0] - p[0], dup = q[1] - p[1], l = Math.hypot(dout, dup);
      if (l < 1e-5) continue;
      let no = dup / l, ny = -dout / l;
      const down = ny < -0.3 ? 0.78 : 1;
      let ap = (p[0] < 0.005 ? 0.6 : 1) * down, aq = (q[0] < 0.005 ? 0.6 : 1) * down;
      if (soft && !i && dup > 1e-4) {
        no += 0.3; const t = Math.hypot(no, ny); no /= t; ny /= t; ap = 0.85; aq = 1;
      }
      const a0 = s0 - m0 * p[0], a1 = s1 + m1 * p[0], b0 = s0 - m0 * q[0], b1 = s1 + m1 * q[0];
      this.face4(a0, p[1], p[0], a1, p[1], p[0], b1, q[1], q[0], b0, q[1], q[0], 0, ny, no, ap, ap, aq, aq, a0, run, a1, run, b1, run + l, b0, run + l, false);
      run += l;
    }
    if (cap0) this.cheek(s0, sec, -1);
    if (cap1) this.cheek(s1, sec, 1);
  }
  cheek(s: number, sec: readonly Sec[], dir: number, ao = 0.9) {
    const n = sec.length;
    if (n < 3) return;
    if (n <= 4) {
      const i = this.m.nv;
      for (const p of sec) this.v(s, p[1], p[0], dir, 0, 0, ao, p[0], p[1]);
      for (let j = 1; j < n - 1; j++) if (dir < 0) this.t3(i, i + j, i + j + 1); else this.t3(i, i + j + 1, i + j);
      return;
    }
    const ro = Math.min(sec[0][0], sec[n - 1][0]), ry = (sec[0][1] + sec[n - 1][1]) / 2, c = this.v(s, ry, ro, dir, 0, 0, ao, ro, ry);
    for (const p of sec) this.v(s, p[1], p[0], dir, 0, 0, ao, p[0], p[1]);
    for (let j = 0; j < n - 1; j++) if (dir < 0) this.t3(c, c + 1 + j, c + 2 + j); else this.t3(c, c + 2 + j, c + 1 + j);
  }
  poly(pts: readonly Sec[], o: number, ao = 1) {
    const n = pts.length;
    if (n < 3) return;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const i0 = this.m.nv;
    for (const p of pts) this.v(p[0], p[1], o, 0, 0, 1, ao, p[0], p[1]);
    for (let j = 1; j < n - 1; j++) if (area > 0) this.t3(i0, i0 + j, i0 + j + 1); else this.t3(i0, i0 + j + 1, i0 + j);
  }
  prism(pts: readonly Sec[], o0: number, o1: number, skip = -1) {
    this.poly(pts, o1);
    const n = pts.length;
    let cs = 0, cy = 0;
    for (const p of pts) { cs += p[0] / n; cy += p[1] / n; }
    for (let i = 0; i < n; i++) {
      if (i === skip) continue;
      const a = pts[i], b = pts[(i + 1) % n], ds = (a[0] + b[0]) / 2 - cs, dy = (a[1] + b[1]) / 2 - cy;
      this.quad(a[0], a[1], o0, b[0], b[1], o0, b[0], b[1], o1, a[0], a[1], o1, ds, dy, 0, 0.65, dy < 0 ? 0.8 : 0.95);
    }
  }
  band(inner: readonly Sec[], outer: readonly Sec[], d: number, deep = true) {
    for (let i = 0; i < inner.length - 1; i++) {
      const a = inner[i], b = inner[i + 1], c = outer[i + 1], e = outer[i];
      this.quad(a[0], a[1], d, b[0], b[1], d, c[0], c[1], d, e[0], e[1], d, 0, 0, 1);
      if (!deep) continue;
      const ds = (e[0] + c[0] - a[0] - b[0]) / 2, dy = (e[1] + c[1] - a[1] - b[1]) / 2;
      this.quad(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], d, a[0], a[1], d, -ds, -dy, 0, 0.55, 0.8);
      this.quad(e[0], e[1], 0, c[0], c[1], 0, c[0], c[1], d, e[0], e[1], d, ds, dy, 0, 0.7, 0.95);
    }
    const n = inner.length - 1;
    if (deep && n > 0 && Math.hypot(inner[0][0] - inner[n][0], inner[0][1] - inner[n][1]) > 0.01) for (const [i, j] of [[0, 1], [n, n - 1]]) {
      const a = inner[i], b = outer[i], c = inner[j];
      this.quad(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], d, a[0], a[1], d, a[0] - c[0], a[1] - c[1], 0, 0.6);
    }
  }
  bar(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, w: number, h = w, under = true) {
    let ds = s1 - s0, dy = y1 - y0, dout = o1 - o0;
    const l = Math.hypot(ds, dy, dout);
    if (!(l > 1e-4)) return;
    ds /= l; dy /= l; dout /= l;
    let us = -dout, uo = ds, ul = Math.hypot(us, uo);
    if (ul < 1e-3) { us = 1; uo = 0; ul = 1; }
    us /= ul; uo /= ul;
    const vs = dy * uo, vy = dout * us - ds * uo, vo = -dy * us;
    const sg = vy < 0 ? -1 : 1, hw = w / 2, hh = h / 2;
    const c = CORNERS;
    for (let i = 0; i < 4; i++) {
      const u = i === 0 || i === 3 ? hw : -hw, v = (i < 2 ? hh : -hh) * sg;
      c[i * 3] = us * u + vs * v; c[i * 3 + 1] = vy * v; c[i * 3 + 2] = uo * u + vo * v;
    }
    for (let i = 0; i < 4; i++) {
      if (i === 2 && !under) continue;
      const p = i * 3, q = ((i + 1) & 3) * 3, ps = c[p], py = c[p + 1], po = c[p + 2], qs = c[q], qy = c[q + 1], qo = c[q + 2];
      this.quad(s0 + ps, y0 + py, o0 + po, s1 + ps, y1 + py, o1 + po, s1 + qs, y1 + qy, o1 + qo, s0 + qs, y0 + qy, o0 + qo, ps + qs, py + qy, po + qo, i === 2 ? 0.75 : 0.95);
    }
  }
  shaft(s: number, o: number, y0: number, y1: number, r0: number, r1 = r0, n = 8) {
    if (!(y1 > y0)) return;
    const i0 = this.m.nv, tilt = (r0 - r1) / (y1 - y0), l = Math.hypot(1, tilt);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, c = Math.cos(t), z = Math.sin(t);
      this.v(s + c * r0, y0, o + z * r0, c / l, tilt / l, z / l, 0.85, (i / n) * 6.28 * r0, y0);
      this.v(s + c * r1, y1, o + z * r1, c / l, tilt / l, z / l, 0.95, (i / n) * 6.28 * r0, y1);
    }
    for (let i = 0; i < n; i++) this.q4(i0 + i * 2, i0 + i * 2 + 1, i0 + i * 2 + 3, i0 + i * 2 + 2);
  }
}
const P = new Pen();


interface Spend { from: number; cap: number }
const spends = new WeakMap<MassSite, Spend>();

export function allowance(model: Model): [number, number, number] {
  const wall = 4 * Math.sqrt(model.area) * model.height;
  return wall < 500 || (model.b.kind === 'house' && wall < 900) ? [2000, 500, 200] : wall < 1800 ? [8000, 1500, 400] : [16000, 3000, 800];
}

let lastK: MassSite | undefined, lastS: Spend | undefined;
function spend(k: MassSite): Spend {
  if (k === lastK) return lastS!;
  let s = spends.get(k);
  if (!s) spends.set(k, (s = { from: k.m.ni, cap: allowance(k.model)[clamp(k.lod, 0, 2)] }));
  lastK = k; lastS = s;
  return s;
}
export function budget(k: MassSite, tris: number | readonly [number, number, number]) {
  spend(k).cap = typeof tris === 'number' ? tris : tris[clamp(k.lod, 0, 2)];
}
export const spent = (k: MassSite) => (k.m.ni - spend(k).from) / 3;
const used = (k: MassSite) => { const s = spend(k); return s.cap > 0 ? (k.m.ni - s.from) / 3 / s.cap : 2; };

function level(k: MassSite) {
  if (k.col) return 2;
  spend(k);
  return k.lod <= 0 ? (k.fine ? 0 : 1) : k.lod;
}


const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const over = (a0: number, a1: number, b0: number, b1: number) => (a1 < b1 ? a1 : b1) - (a0 > b0 ? a0 : b0) > 0.01;
interface Rect { s0: number; s1: number; y0: number; y1: number }
const meets = (a: Rect, b: Rect) => over(a.s0, a.s1, b.s0, b.s1) && over(a.y0, a.y1, b.y0, b.y1);
const listOf = (w: Walls): readonly Wall[] => (!w ? [] : Array.isArray(w) ? w : [w as Wall]);
const runAt = (w: Wall, s: number): Run | undefined => w.runs.find((r) => s >= r.s0 && s <= r.s1) ?? w.runs[0];

function minus(a: number, b: number, cut: readonly Span[], least = 0.05): Span[] {
  if (!cut.length) return b - a >= least ? [[a, b]] : [];
  const out: Span[] = [];
  let t = a;
  for (const [p, q] of [...cut].sort((x, y) => x[0] - y[0])) {
    if (q <= t) continue;
    if (p >= b) break;
    if (p - t >= least) out.push([t, p]);
    t = Math.max(t, q);
  }
  if (b - t >= least) out.push([t, b]);
  return out;
}

function inRing(r: readonly XZ[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function inMass(q: Mass, x: number, z: number) {
  const b = q.box;
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !q.poly.length || !inRing(q.poly[0], x, z)) return false;
  for (let i = 1; i < q.poly.length; i++) if (inRing(q.poly[i], x, z)) return false;
  return true;
}
function filled(model: Model, self: Mass | undefined, e: Edge, s: number, y: number, o: number) {
  if (model.masses.length < 2 && self) return false;
  const x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
  for (let i = 0; i < model.masses.length; i++) {
    const q = model.masses[i];
    if (q === self || q.area < 3 || (q.y0 > y && !q.grounded) || !inMass(q, x, z)) continue;
    if (q.y1 > y) return true;
    const h = model.detail?.[i]?.roof.heightAt(x, z);
    if (h !== undefined && h > y) return true;
  }
  return false;
}

export function spaced(s0: number, s1: number, pitch: number, most = 200): number[] {
  const L0 = s1 - s0;
  if (!(L0 > 0) || !(pitch > 0)) return [];
  const n = clamp(Math.round(L0 / pitch), 1, most), out: number[] = [];
  for (let i = 0; i < n; i++) out.push(s0 + ((i + 0.5) * L0) / n);
  return out;
}


const SPECIAL = /chimney|smokestack|silo|spire|steeple|cupola/;
function exposed(k: MassSite, w: Wall) {
  let n = 0;
  for (const r of w.runs) if (r.hide < k.top - 1 && !(r.hide === -Infinity && r.clear < 1)) n += r.s1 - r.s0;
  return n;
}
export interface PickOptions {
    min?: number;
    inner?: boolean;
}
const usable = (k: MassSite, w: Wall, o: PickOptions) => !w.arc && (o.inner || !w.ring) && exposed(k, w) >= fin(o.min, 2);
const minor = (k: MassSite) => SPECIAL.test(k.mass.kind) || k.mass.kind === 'porch';

export function outerWalls(k: MassSite, o: PickOptions = {}): Wall[] {
  return minor(k) ? [] : k.detail.walls.filter((w) => usable(k, w, o));
}
export function frontWall(k: MassSite, o: PickOptions = {}): Wall | undefined {
  const all = outerWalls(k, o);
  const d = k.doors.find((q) => q.main);
  if (d && all.includes(d.wall)) return d.wall;
  let best: Wall | undefined, bs = 0;
  for (const w of all) if (w.front) { const n = exposed(k, w); if (n > bs) { bs = n; best = w; } }
  return best;
}
export function streetWalls(k: MassSite, o: PickOptions = {}): Wall[] {
  const all = outerWalls(k, o), first = frontWall(k, o);
  let out = all.filter((w) => w === first || w.runs.some((r) => r.street && r.s1 - r.s0 >= fin(o.min, 2)));
  if (!out.some((w) => w.runs.some((r) => r.street))) out = all.filter((w) => w.front);
  return out.sort((a, b) => +(b === first) - +(a === first) || +b.front - +a.front || b.e.len - a.e.len);
}
export function frontWalls(k: MassSite, o: PickOptions = {}): Wall[] {
  return outerWalls(k, o).filter((w) => w.front);
}
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function wallsFacing(k: MassSite, side: string, o: PickOptions = {}): Wall[] {
  const i = COMPASS.indexOf(side.toUpperCase());
  if (i < 0) return [];
  const t = (i * Math.PI) / 4, x = Math.sin(t), z = -Math.cos(t);
  return outerWalls(k, o).filter((w) => w.e.nx * x + w.e.nz * z > 0.7);
}
export function mainDoor(k: MassSite): Door | undefined {
  return k.doors.find((d) => d.main) ?? (k.model.doors?.some((d) => d.main) ? undefined : k.doors[0]);
}
export const doorsOn = (k: MassSite, w: Wall): Door[] => k.doors.filter((d) => d.wall === w);


const isCont = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;
const isSingle = (w: Win | undefined): w is Win => !!w && (w.mode === MODE.punched || w.mode === MODE.arched || w.mode === MODE.pointed || w.mode === MODE.round) && w.floorH > 0.1;

function bays(s0: number, s1: number, bay: number, margin: number, win: Win, force = 0): [number, number, number] {
  if (!(bay > 0.05)) return [0, 1, s0];
  const len = s1 - s0, cont = isCont(win), fill = cont || win.mode === MODE.store || win.mode === MODE.parking;
  if (force > 0 && !cont) {
    const each = (len - Math.min(2 * margin, len * 0.1)) / force;
    if (each >= win.w && !(win.fit && force > 1 && each < bay * 0.6)) { const bw = Math.min(each, win.fit ? Math.max(bay, win.w + 0.3) : Infinity); return [force, bw, s0 + (len - bw * force) / 2]; }
  }
  let n = Math.floor((len - 2 * margin) / bay + (cont || win.fit ? 0.5 : 0.25));
  if (n < 1 && len > win.w + (win.fit ? 0.3 : 0.8) && !cont) n = 1;
  if (n < 1 && win.mode === MODE.store && len > 4) n = 1;
  if (n < 1 && cont && len > 2.5) { margin = Math.min(margin, 0.3); n = Math.max(1, Math.round((len - 2 * margin) / bay)); }
  if (n < 1) return [0, bay, s0];
  if (win.fit && n * bay > len + bay * 0.2 && n > 1 && !cont) n--;
  let bw = win.fit ? (n > 1 ? bay : Math.min(bay, len)) : fill ? (len - 2 * margin) / n : n > 1 ? Math.max(win.w + 0.4, Math.min((len - 2 * margin) / n, bay * 1.2)) : Math.min(bay, len);
  if (bw * n > len) bw = len / n;
  return [n, bw, s0 + (len - bw * n) / 2];
}
function forced(w: Wall, r: Run, zone?: Zone) {
  if (!w.bays) return 0;
  const n = zone ? zone.bays ?? 0 : Math.max(0, w.bays);
  if (!n) return 0;
  let best: Run | undefined;
  for (const q of w.runs) if (q.hide === -Infinity && (!best || q.s1 - q.s0 > best.s1 - best.s0)) best = q;
  return best === r ? n : 0;
}
const zoneMargin = (st: Style, z: Zone) => (z.win.mode === MODE.store ? (z.win.fit ? 0.1 : 0.2) : z.win.mode === MODE.curtain ? 0 : z.win.fit ? 0.1 : st.margin || 0.6);
const windowFloor = (r: Run) => (r.hide !== -Infinity || r.clear >= 2.5 ? -Infinity : r.screen?.from ?? Infinity);
const isDressed = (w: Wall, r: Run, taken: boolean) => (w.front || r.street || taken) && w.ring === 0;
function showsZone(m: Model, w: Wall, r: Run, taken: boolean) {
  const g = w.style.ground;
  return !!g && (!(g.frontOnly || g.street) || (isDressed(w, r, taken) && windowFloor(r) !== Infinity && ((w.front || taken || !m.shops.length) || r.s1 - r.s0 < 16)));
}
function kept(m: Model, w: Wall) {
  const f = m.b.facade;
  return w.side !== undefined || (w.style.exact && !!f?.windowStyle && !(f.windowStyle === 'storefront' && (!f.windowWidth || f.windowWidth >= 2.4)));
}
function treatment(m: Model, w: Wall, r: Run, taken: boolean) {
  const st = w.style, g = st.ground;
  if (windowFloor(r) === Infinity) return 'blank';
  if (isDressed(w, r, taken) || (g && !g.frontOnly && !g.street) || kept(m, w)) return 'full';
  return st.arch === 'strip' ? 'blank' : st.arch === 'storefront' ? 'sparse' : 'full';
}
function split(s0: number, s1: number, taken: Span[]): [number, number, boolean][] {
  if (!taken.length) return [[s0, s1, true]];
  const out: [number, number, boolean][] = [];
  let s = s0;
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (b <= s) continue;
    if (a > s + 0.01) out.push([s, a, true]);
    out.push([Math.max(s, a), Math.min(b, s1), false]); s = Math.min(b, s1);
  }
  if (s1 > s + 0.01) out.push([s, s1, true]);
  return out;
}
type Fac = Partial<Model['b']['facade']> | undefined;
const hasWindows = (f: Fac) => !!f && !!(f.windowStyle || f.windowWidth || f.windowHeight || f.bayWidth || f.bays || f.glazing !== undefined);
const BREAKS = new Set<string>(['midcentury', 'modern', 'brutalist', 'georgian']);

export interface Opening extends Rect {
  wall: Wall;
    s: number;
    sill: number;
  width: number; height: number;
    floor: number;
    col: number; cols: number;
    bay: number;
    left: number; right: number;
    below: number; above: number;
    o: number;
    mode: number;
  zone: 'ground' | 'main' | 'top' | 'panel' | 'custom';
    win?: Win;
}

interface Cell extends Rect { win: Win; bay: number; col: number; cols: number; base: number; r0: number; r1: number; o: number; zone: Opening['zone'] }

function clearFloor(win: Win, cover: number, y0: number, yb: number, fh: number) {
  if (!win.keep || !(cover > y0 + 0.01) || !(fh > 0.1) || cover >= yb - 0.01) return undefined;
  if ((cover - y0) / fh - Math.floor((cover - y0) / fh) <= 0.01) return undefined;
  const floor = y0 + Math.floor((cover - y0) / fh) * fh;
  return floor + win.sill >= cover + 0.01 ? floor : undefined;
}

function layCells(m: Model, q: Mass, d: Detail, w: Wall, gone: Rect[] | undefined): Cell[] {
  const out: Cell[] = [];
  const st = w.style, ids = d.ids.get(st);
  if (!ids || w.arc) return out;
  const [wid, gid, tid] = ids;
  const doors: Door[] = [];
  for (const o of m.doors ?? []) if (o.wall === w) doors.push(o);
  const foot = q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0, top = q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0);
  const shift = (w.i * 7 + w.ring * 3) % 50, g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
  const cuts = w.fit?.cuts.filter((c) => !c.coat || c.blank).sort((p, r) => p.y0 - r.y0) ?? [];
  const generic = !hasWindows(m.b.facade) && !hasWindows(m.b.facade?.ground);

  const grid = (here: Door[], zone: Opening['zone'], s0: number, s1: number, ya: number, y0: number, yb: number, fh: number, bay: number, margin: number, win: Win, id: number, force = 0) => {
    if (yb - ya < 0.005 || !id || !win.mode || !(fh > 0.1)) return;
    const fl = clearFloor(win, ya, y0, yb, fh);
    if (fl !== undefined) ya = fl;
    const cont = isCont(win), [n, bw, a] = bays(s0, s1, bay, margin, win, force);
    if (n < 1 || n > 2000) return;
    const b = a + bw * n;
    const yStart = ya > y0 + 0.01 ? Math.min(yb, y0 + Math.ceil((ya - y0) / fh - 0.01) * fh) : ya;
    if (yb - yStart < 0.01) return;
    let yEnd = yb;
    if (Math.abs((yb - y0) / fh - Math.round((yb - y0) / fh)) > 0.01) yEnd = Math.max(yStart, y0 + Math.floor((yb - y0) / fh) * fh);
    if (yEnd - yStart < 0.01) return;
    const cut = new Array<number>(n).fill(yStart), rr = cont ? bw / 2 : win.w / 2;
    for (const o of here) {
      const half = o.kind === 'portico' && !o.cols ? o.span / 2 - 0.5 : o.kind === 'surround' || o.kind === 'arch' ? o.w / 2 + 0.6 : o.w / 2 + 0.15;
      const topY = o.ground + o.rise + o.h + (o.kind === 'portico' ? (o.cols ? 0.5 : 1.2) : o.kind === 'awning' ? 1.4 : o.kind === 'recess' ? 1.2 : o.kind === 'arch' ? o.w / 2 + 0.4 : o.kind === 'surround' ? 1.4 : 0.5);
      if (o.kind === 'store' && win.mode === MODE.store) continue;
      if (topY < yStart + win.sill) continue;
      const upto = Math.min(yEnd, y0 + Math.ceil((topY - win.sill - y0) / fh) * fh);
      for (let i = 0; i < n; i++) if (Math.abs(a + (i + 0.5) * bw - o.s) < half + rr - 0.1) cut[i] = Math.max(cut[i], upto);
    }
    const holes: (Span[] | undefined)[] = [];
    for (const c of cuts) {
      if (c.y0 > yEnd - fh + win.sill + win.h || c.y1 < yStart + win.sill || c.s1 < a || c.s0 > b) continue;
      const upto = Math.min(yEnd, y0 + Math.ceil((c.y1 - win.sill - y0) / fh) * fh);
      const from = y0 + Math.max(0, Math.floor((c.y0 - win.sill - win.h - y0) / fh) + 1) * fh;
      if (from >= upto - 0.01) continue;
      for (let i = 0; i < n; i++) {
        const mid = a + (i + 0.5) * bw;
        if (!(c.s0 < mid + rr - 0.05 && c.s1 > mid - rr + 0.05)) continue;
        if (from <= cut[i] + 0.01) { cut[i] = Math.max(cut[i], upto); continue; }
        const l = (holes[i] ??= []), last = l[l.length - 1];
        if (last && from <= last[1] + 0.01) last[1] = Math.max(last[1], upto); else l.push([from, upto]);
      }
    }
    if (win.mode === MODE.punched && n >= 8 && yb - y0 > fh * 1.5 && BREAKS.has(m.arch) && generic) {
      const per = 4 + (m.seed % 3), c = Math.floor((n - 2) / (per + 1));
      for (let i = 1; i <= c; i++) cut[Math.round((n * i) / (c + 1))] = yEnd;
    }
    const half = Math.min(win.w, bw) / 2;
    if (gone && isSingle(win)) for (let i = 0; i < n; i++) {
      const mid = a + (i + 0.5) * bw;
      for (const c of gone) if (over(c.s0, c.s1, mid - half, mid + half) && over(c.y0, c.y1, cut[i], yEnd)) (holes[i] ??= []).push([y0 + Math.floor((c.y0 - y0 + 0.01) / fh) * fh, Math.min(yEnd, y0 + Math.ceil((c.y1 - y0 - 0.01) / fh) * fh)]);
    }
    for (let p = yStart, row = 0; p < yEnd - 0.01 && row < 400; p = yStart + ++row * fh) {
      let run: Cell | undefined;
      for (let i = 0; i < n; i++) {
        const h = holes[i];
        let open = p >= cut[i] - 0.01 && !h?.some(([u, v]) => p >= u - 0.01 && p < v - 0.01);
        if (open && win.uneven && !h) {
          const hv = ((i * 7919 + Math.round((p - y0) / fh) * 104729 + (shift + 3) * 1299709 + Math.round(win.seed) * 31) >>> 0) % 97;
          if (hv < 30 && n > 1) open = false;
        }
        if (!open) { run = undefined; continue; }
        const lo = p + win.sill, hi = lo + win.h, mid = a + (i + 0.5) * bw;
        if (cont) {
          if (run) { run.s1 = a + (i + 1) * bw; continue; }
          out.push((run = { s0: a + i * bw, s1: a + (i + 1) * bw, y0: lo, y1: hi, win, bay: bw, col: i, cols: n, base: p, r0: s0, r1: s1, o: 0, zone }));
          continue;
        }
        out.push({ s0: mid - half, s1: mid + half, y0: lo, y1: hi, win, bay: bw, col: i, cols: n, base: p, r0: s0, r1: s1, o: 0, zone });
      }
    }
  };

  for (const r of w.runs) {
    let y = q.grounded ? Math.min(foot, r.g0 - 1) : foot;
    const lift = (win: Win, y0: number, ya: number, yb: number) => (q.grounded && r.hide === -Infinity && win.mode !== MODE.none && win.mode !== MODE.parking && r.g1 > y0 + win.sill + 0.35 ? Math.min(yb, Math.max(ya, y0 + Math.ceil((r.g1 - win.sill - 0.35 - y0) / win.floorH) * win.floorH)) : ya);
    if (r.hide > q.y0) {
      if (r.own) { y = Math.max(foot, r.hide - 0.05); if (y >= q.y1 - 0.05) continue; }
      else { y = Math.min(top, r.hide); if (y >= top - 0.01) continue; }
    }
    const here = doors.length ? doors.filter((o) => o.s >= r.s0 && o.s <= r.s1) : doors, taken = w.taken.length ? w.taken.filter(([a, b]) => b > r.s0 && a < r.s1) : w.taken;
    const narrow = windowFloor(r) === Infinity, gap = r.screen && !narrow ? windowFloor(r) : -Infinity, how = treatment(m, w, r, taken.length > 0);
    if (g && y < u0) {
      const useG = showsZone(m, w, r, taken.length > 0), mg = zoneMargin(st, g), fh = g.win.floorH;
      const yg = Math.max(lift(g.win, q.y0, Math.max(y, q.y0), u0), Math.min(u0, gap));
      if (yg < u0) for (const [a, b, free] of split(r.s0, r.s1, taken)) {
        const yc = taken.length ? Math.min(u0, q.y0 + fh) : u0;
        if (!free) continue;
        if (useG) grid(here, 'ground', a, b, yg, q.y0, yc, fh, g.bay, mg, g.win, gid, taken.length ? 0 : forced(w, r, g));
        else if (st.floors > 0 && !narrow && st.floorH <= g.h + 0.01 && kept(m, w)) grid(here, 'main', a, b, yg, q.y0, yc, st.floorH, st.bay, st.margin, st.win, wid);
        else if (st.floors > 0 && !narrow && b - a > 8 && st.floorH <= g.h + 0.01) grid(here, 'main', a, b, yg, q.y0, yc, st.floorH, st.bay * 2.5, 2, st.win, wid);
      }
      if (taken.length && u0 - q.y0 - fh > 0.01 && useG) grid(here, 'ground', r.s0, r.s1, Math.max(yg, q.y0 + fh), q.y0, u0, fh, g.bay, mg, g.win, gid);
      y = u0;
    }
    if (st.floors > 0 && y < uy) {
      const ya0 = Math.max(y, u0);
      let ya = Math.max(lift(st.win, u0, ya0, uy), Math.min(uy, gap));
      if (ya < uy && how !== 'blank') {
        const bay = how === 'sparse' ? st.bay * 2.2 : st.bay;
        if (!g && taken.length && ya <= u0 + 0.01) {
          const y1 = u0 + st.floorH;
          for (const [a, b, free] of split(r.s0, r.s1, taken)) if (free) grid(here, 'main', a, b, ya, u0, Math.min(y1, uy), st.floorH, bay, st.margin, st.win, wid);
          ya = Math.min(y1, uy);
        }
        if (uy - ya > 0.01) grid(here, 'main', r.s0, r.s1, ya, u0, uy, st.floorH, bay, st.margin, st.win, wid, forced(w, r));
      }
      y = uy;
    }
    const t = st.top;
    if (t && y < uy + t.h && how !== 'blank') grid(here, 'top', r.s0, r.s1, Math.max(y, uy, Math.min(uy + t.h, gap)), uy, uy + t.h, t.win.floorH, t.bay, zoneMargin(st, t), t.win, tid, forced(w, r, t));
  }
  const fit = w.fit;
  if (fit) for (const p of fit.panels) {
    const win = p.win;
    if (!win || !p.id || !win.mode || !(win.floorH > 0.1) || !(p.bw > 0.05) || p.n > 2000) continue;
    const deep = Math.abs(p.depth) > 0.01, o = deep ? p.depth : 0, topY = Math.min(p.y1, p.base + p.rows * win.floorH);
    const i0 = deep ? -1 : fit.cuts.findIndex((c) => c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === (p.loft?.from ?? p.y1) && !c.coat);
    const later = deep ? p.holes ?? [] : i0 < 0 ? [] : fit.cuts.slice(i0 + 1).filter((c) => !c.coat || c.blank);
    const half = Math.min(win.w, p.bw) / 2, cont = isCont(win);
    for (let j = 0; j < p.rows && j < 400; j++) {
      const base = p.base + j * win.floorH, lo = base + win.sill, hi = Math.min(topY, lo + win.h);
      if (hi - lo < win.h * 0.8) continue;
      let run: Cell | undefined;
      for (let i = 0; i < p.n; i++) {
        const mid = p.a + (i + 0.5) * p.bw, c: Cell = { s0: cont ? p.a + i * p.bw : mid - half, s1: cont ? p.a + (i + 1) * p.bw : mid + half, y0: lo, y1: hi, win, bay: p.bw, col: i, cols: p.n, base, r0: p.s0, r1: p.s1, o, zone: 'panel' };
        if (c.s0 < p.s0 - 0.02 || c.s1 > p.s1 + 0.02 || later.some((x) => meets(x, c))) { run = undefined; continue; }
        if (p.loft && hi > p.loft.from && !underGable(p.loft.segs, c)) { run = undefined; continue; }
        if (cont && run) { run.s1 = c.s1; continue; }
        out.push(c); run = c;
      }
    }
  }
  return out;
}
function underGable(segs: { s0: number; y0: number; s1: number; y1: number }[], c: Rect) {
  const at = (s: number) => { let y = -Infinity; for (const g of segs) if (s >= g.s0 - 0.01 && s <= g.s1 + 0.01) y = Math.max(y, g.y0 + ((g.y1 - g.y0) * clamp((s - g.s0) / (g.s1 - g.s0), 0, 1))); return y; };
  return at(c.s0) > c.y1 + 0.1 && at(c.s1) > c.y1 + 0.1;
}

interface Gablet { gap: number; th: number; rise: number }
interface Slab { hw: number; cy: number; th: number }
interface Settled { raw: Map<Wall, Cell[]>; gone: Map<Wall, Rect[]>; stoops: Map<Door, Gablet>; slabs: Map<Door, Slab & { c: number }> }
const STOOP: Gablet = { gap: 0.25, th: 0.15, rise: 0.6 };
const lives = (a: string) => a === 'house' || a === 'shed' || a === 'apartment' || a === 'dorm';
const stooped = (o: Door) => o.kind === 'stoop' && lives(o.wall.style.arch);
const settled = new WeakMap<Door[], Settled>();

function stockHood(m: Model, o: Door) {
  const st = o.wall.style, e = o.wall.e, q = m.masses[o.mass];
  const colonnade = o.main && o.depth > 1.8 && !(Array.isArray(m.b.columns) && m.b.columns.length) && (st.feat.has('colonnade') || st.feat.has('columns') || st.feat.has('pilotis'));
  const ends = o.room;
  const hw = Math.min(colonnade ? o.w / 2 + 5 : o.w / 2 + (o.w > 2.5 ? 1.5 : 0.6), Math.max(o.w / 2, ends ? Math.min(o.s - ends[0], ends[1] - o.s) - 0.05 : Math.min(o.s, e.len - o.s))), cy = o.ground + o.rise + o.h + 0.35;
  const th = o.w > 2.5 || colonnade || (o.main && !!m.b.name && st.arch !== 'house' && st.arch !== 'apartment' && q.y1 > cy + 0.8) ? 0.6 : 0.25;
  return { c: o.s, hw, cy, th, colonnade };
}

function settle(m: Model): Settled {
  const doors = m.doors ?? [];
  const had = settled.get(doors);
  if (had) return had;
  const raw = new Map<Wall, Cell[]>();
  const out: Settled = { raw, gone: new Map(), stoops: new Map(), slabs: new Map() };
  settled.set(doors, out);
  const near = (o: Door, r: Rect) => {
    let c = raw.get(o.wall);
    if (!c) raw.set(o.wall, (c = layCells(m, m.masses[o.mass], m.detail![o.mass], o.wall, undefined)));
    const N = { s0: r.s0 - 0.2, s1: r.s1 + 0.2, y0: r.y0 - 0.6, y1: r.y1 + 0.6 };
    return c.filter((x) => meets(x, N) && isSingle(x.win) && (x.zone !== 'panel' || Math.abs(x.o - (o.seat ?? 0)) < 0.3));
  };
  const lip = (c: Cell) => (c.win.trimBits & TRIM.sill ? 0.13 : 0);
  const clear = (o: Door, l: Cell[]) => { const g = l.filter((c) => c.zone !== 'panel'); if (g.length) out.gone.set(o.wall, [...(out.gone.get(o.wall) ?? []), ...g]); };
  for (const o of doors) {
    if (o.wall.arc) continue;
    const head = o.ground + o.rise + o.h;
    if (o.kind === 'recess') {
      const fw = o.wall.style.arch === 'house' ? 0.2 : 0.35, foot = head - o.h;
      clear(o, near(o, { s0: o.s - o.w / 2 - fw, s1: o.s + o.w / 2 + fw, y0: foot, y1: head + fw }).filter((p) => p.y1 > foot + 0.05 && Math.max(Math.max(p.s0 - o.s, o.s - p.s1) - o.w / 2, p.y0 - head) < 0.12));
      continue;
    }
    if (stooped(o) && !o.shade) {
      const hw = o.w / 2 + 0.5;
      const hits = (g: Gablet, l: Cell[], air = 0) => l.filter((p) => {
        const off = Math.max(0, p.s0 - o.s, o.s - p.s1), base = head + g.gap;
        return meets({ s0: o.s - hw, s1: o.s + hw, y0: base, y1: base + g.th + g.rise * (1 - Math.min(1, off / hw)) }, { s0: p.s0, s1: p.s1, y0: p.y0 - (lip(p) + 0.03) * air, y1: p.y1 });
      });
      const panes = near(o, { s0: o.s - hw, s1: o.s + hw, y0: head + 0.25, y1: head + 1 }), hit = hits(STOOP, panes);
      if (!hit.length) continue;
      let done = false;
      if (hit.every((p) => p.y0 > head)) for (const air of [1, 0]) {
        const free = Math.min(...hit.map((p) => p.y0 - (lip(p) + 0.03) * air)) - head - 0.01, gap = Math.min(0.25, Math.max(0.12, free - 0.5));
        const g = { gap, th: 0.12, rise: Math.min(0.6, free - gap - 0.12) };
        if (g.rise >= 0.25 && !hits(g, panes, air).length) { out.stoops.set(o, g); done = true; break; }
      }
      if (!done) clear(o, hit);
      continue;
    }
    const sh = o.shade, st = o.wall.style, docs = Array.isArray(m.b.signs) ? m.b.signs : [];
    let k: Slab & { c: number }, wide: boolean, thick: boolean;
    if (sh) {
      if (sh.kind !== 'canopy') continue;
      k = { c: (sh.s0 + sh.s1) / 2, hw: (sh.s1 - sh.s0) / 2, cy: sh.y, th: sh.fascia };
      const f = o.hood?.fascia;
      wide = true; thick = sh.fascia > 0.5 || f === 0 || (typeof f === 'number' && Number.isFinite(f) && f > 0);
    } else if (o.kind === 'canopy') {
      const h = stockHood(m, o), hung = o.main && docs.some((g) => g?.mount === 'canopy' || g?.mount === 'canopy_top');
      k = h; wide = h.colonnade || hung;
      thick = hung || (h.th > 0.5 && o.main && (docs.length > 0 || (!!m.b.name && !st.feat.has('no_sign') && st.arch !== 'house' && st.arch !== 'shed')));
    } else continue;
    const rect = (x: Slab): Rect => ({ s0: k.c - x.hw, s1: k.c + x.hw, y0: x.cy, y1: x.cy + x.th });
    const found = near(o, rect(k)), panes = sh ? found.filter((p) => p.y0 >= head - 0.1) : found, hit = panes.filter((p) => meets(rect(k), p));
    if (!hit.length) continue;
    const lim = { hw: wide ? k.hw : Math.min(k.hw, o.w / 2 + (thick ? 0.4 : 0.2)), th: thick ? k.th : Math.min(k.th, 0.18), lo: Math.min(k.cy, head + 0.12), hi: k.cy + 0.25 };
    let best: Slab | undefined;
    for (const air of [1, 0]) {
      const blocks = panes.map((p): Rect => ({ s0: p.s0 - 0.08 * air, s1: p.s1 + 0.08 * air, y0: p.y0 - (lip(p) + 0.03) * air, y1: p.y1 + 0.05 * air }));
      let cost = Infinity;
      const offer = (hw: number, cy: number, th: number) => {
        if (hw < lim.hw - 1e-6 || th < lim.th - 1e-6 || cy < lim.lo - 1e-6 || cy > lim.hi + 1e-6) return;
        const price = (k.hw - hw) * 0.5 + Math.abs(k.cy - cy) + (k.th - th) * 1.5;
        if (price < cost && !blocks.some((b) => meets(rect({ hw, cy, th }), b))) { best = { hw, cy, th }; cost = price; }
      };
      for (const hw of [k.hw, ...blocks.map((b) => Math.max(b.s0 - k.c, k.c - b.s1))]) {
        if (hw > k.hw || hw < lim.hw - 1e-6) continue;
        offer(hw, k.cy, k.th);
        for (const b of blocks) if (over(k.c - hw, k.c + hw, b.s0, b.s1)) for (const th of [k.th, lim.th, Math.min(k.th, b.y0 - lim.lo)]) { offer(hw, Math.min(k.cy, b.y0 - th), th); offer(hw, Math.max(k.cy, b.y1), th); }
      }
      if (best) break;
    }
    if (best) out.slabs.set(o, { c: k.c, ...(best as Slab) }); else clear(o, hit);
  }
  return out;
}

export function storeys(k: MassSite, w: Wall): Span[] {
  const st = w.style, out: Span[] = [];
  let y = k.mass.y0;
  const add = (fh: number, n: number) => { for (let i = 0; i < n && i < 400 && fh > 0.5; i++) { out.push([y, y + fh]); y += fh; } };
  if (st.ground) add(st.ground.win.floorH, Math.max(1, Math.round(st.ground.h / st.ground.win.floorH)));
  add(st.floorH, st.floors);
  if (st.top) add(st.top.win.floorH, Math.max(1, Math.round(st.top.h / st.top.win.floorH)));
  if (!out.length) out.push([k.mass.y0, k.mass.y1]);
  return out;
}


type CellarSpec = NonNullable<Model['b']['basements']>[number];
const NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const cellarNum = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : undefined);
const patternOf = (s: unknown) => {
  if (!s || typeof s !== 'string') return '';
  const k = s.toLowerCase();
  return /^(round|circle|circular|oculus|porthole|roundel)$/.test(k) ? 'round' : /point|gothic|lancet/.test(k) ? 'pointed' : /arch|arcade/.test(k) ? 'arched' : /store|shop/.test(k) ? 'storefront'
    : /ribbon|strip_?h|band/.test(k) ? 'ribbon' : /curtain|glass/.test(k) ? 'curtain' : /none|blank|solid/.test(k) ? 'none' : /irregular/.test(k) ? 'irregular' : /vertical/.test(k) ? 'vertical' : /pair/.test(k) ? 'paired' : /group/.test(k) ? 'grouped' : 'other';
};
const lipOf = (w: Win) => (w.trimBits & TRIM.sill ? 0.18 : 0.06) + (w.trimBits & TRIM.surround ? (w.mode === MODE.punched ? 0.11 : 0.2) : 0);
const lidOf = (w: Win) => (w.trimBits & TRIM.keystone ? 0.38 : w.trimBits & TRIM.lintel ? 0.3 : w.trimBits & TRIM.surround ? 0.24 : 0.1);
const CELLAR_BITS: Record<string, number> = { sill: TRIM.sill, lintel: TRIM.lintel, keystone: TRIM.keystone, casing: TRIM.surround, surround: TRIM.surround };
const planned = new WeakMap<Style, Style>();

interface Cellar {
    was?: Win; id: number;
  low: Win; up?: Win; split: number; top: number;
}

function cellarOf(m: Model, q: Mass, d: Detail, w: Wall): Cellar | undefined {
  const all = m.b.basements;
  if (!Array.isArray(all) || !q.grounded || w.ring || w.arc || w.e.len < 1.5 || /^(canopy|greenhouse|parking)$/.test(m.arch) || !/^(|main|wing|podium|tower|pavilion|addition|other)$/.test(q.kind)) return undefined;
  const fam = (s?: string) => (s ?? '').replace(/^brick_.*/, 'brick');
  if (q.part >= 0 && (q.area < 40 || fam(q.facade.material) !== fam(m.b.facade?.material))) return undefined;
  const done = m.b.provenance?.overridden ?? [];
  if (!done.includes('basements')) {
    if (done.some((x) => /^(parts|levels|groundFloorHeight)$|^facade(\.sides\.[^.]+)?(\.ground)?\.(sillHeight|plinth\.height)$/.test(x))) return undefined;
    if (m.masses.some((o, i) => o.grounded && m.detail![i].walls.some((v) => v.fit?.panels.some((p) => p.win && p.y1 - p.y0 < 2.6 && p.base + p.win.sill < o.y0 + 1.3)))) return undefined;
  }
  const list = all.filter((o) => o && typeof o === 'object').slice(0, 16), round = list.find((o) => o.side === undefined || o.side === 'all');
  const sided: [CellarSpec, number, number][] = [];
  for (const o of list) if (typeof o.side === 'string' && o.side !== 'all') {
    const s = o.side.trim().toLowerCase().replace(/[\s_-]/g, ''), i = Math.max(COMPASS.indexOf(s.toUpperCase()), NAMES.indexOf(s));
    if (i >= 0) sided.push([o, Math.sin((i * Math.PI) / 4), -Math.cos((i * Math.PI) / 4)]);
  }
  const pick = (e: Edge) => {
    let best = round, k = 0.72;
    for (const [o, x, z] of sided) { const v = x * e.nx + z * e.nz; if (v > k) { k = v; best = o; } }
    return best && patternOf(best.windowStyle) !== 'none' && !(/glass|curtain/.test(best.material ?? '') && !/curtain_?wall_?grid/.test(best.material ?? '')) ? best : undefined;
  };
  const o = pick(w.e), open = (r: Run) => r.hide === -Infinity && r.clear >= 2.5;
  if (!o || !w.runs.some(open)) return undefined;
  let sum = 0, len = 0;
  for (const v of d.walls) if (!v.ring && !v.arc && pick(v.e) && v.runs.some((r) => r.hide <= q.y0)) for (const r of v.runs) if (open(r) && r.s1 > r.s0) { sum += ((r.g0 + r.g1) / 2 - q.y0) * (r.s1 - r.s0); len += r.s1 - r.s0; }
  const grade = len ? clamp(sum / len, 0, 0.3) : 0;

  const st = planned.get(w.style) ?? w.style, g = st.ground, zone = g ?? st, Z = zone.win, F0 = g ? Z.floorH : st.floors > 0 ? st.floorH : q.y1 - q.y0;
  if (zone.glass !== undefined || g?.street || !(F0 > 1.8) || Z.mode === MODE.store || Z.mode === MODE.parking || Z.mode === MODE.curtain) return undefined;
  const U = Z.mode !== MODE.none && (g || st.floors > 0) ? Z : undefined;
  if (!U && o === round) return undefined;
  const id = d.ids.get(w.style)?.[g ? 1 : 0] ?? 0;
  if (U && (!id || Math.abs(U.floorH - F0) > 0.01)) return undefined;
  const pat = patternOf(o.windowStyle) || 'punched', group = Math.round(cellarNum(o.groupSize, 1, 6) ?? (pat === 'paired' ? 2 : pat === 'grouped' ? 3 : 1));
  const mode = pat === 'arched' ? MODE.arched : pat === 'pointed' ? MODE.pointed : MODE.punched;
  const width = cellarNum(o.windowWidth, 0.4, 8) ?? (U && !isCont(U) && U.group === group ? clamp(U.w, 0.8, 2 * group + 0.4) : 1.1 * group + (group > 1 ? 0.24 * group : 0));
  let tb = Array.isArray(o.surround) ? o.surround.reduce((t: number, k) => t | (CELLAR_BITS[k] ?? 0), 0) : Z.trimBits & TRIM.sill;
  if (mode !== MODE.punched) tb &= TRIM.sill | TRIM.surround;
  const low: Win = { ...Z, mode, w: width, group, trimBits: tb, frame: parseColor(o.frameColor) ?? Z.frame, uneven: 0 };

  let ceiling = F0;
  if (U) {
    const head = U.sill + U.h, next = g && g.h < F0 + 0.1 ? (st.floors > 0 ? st.win : st.top?.win) : g || st.floors > 1 ? U : st.top?.win;
    ceiling = Math.min(head + 0.5 + Math.max(0, F0 - head - 0.8) * 0.6, F0 - Math.max(0.3, lidOf(U)));
    if (next && (st.bands || (g && !g.frontOnly))) {
      const a = head + (U.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = F0 + next.sill - 0.15;
      if (b - a > 0.12) ceiling = Math.min(ceiling, (a + b) / 2 - Math.min(0.2, (b - a) / 2) - lidOf(U) * 0.8);
    }
    if (!next && (st.cornice > 0 || d.roof.shape !== 'flat')) ceiling = Math.min(ceiling, q.y1 - q.y0 - st.cornice * 1.5 - 0.3);
    for (const b of w.fit?.bands ?? []) if (b.y0 > q.y0 + head - 0.4 && b.y0 < q.y0 + F0 + 0.3) ceiling = Math.min(ceiling, b.y0 - q.y0 - lidOf(U));
  }
  const least = Math.max(0.12, grade + 0.1), s = Math.max(least, typeof o.sillHeight === 'number' && Number.isFinite(o.sillHeight) ? clamp(o.sillHeight, 0.15, 1) : 0.25);
  const cap = typeof o.height === 'number' && Number.isFinite(o.height) && o.height > 0 ? clamp(o.height, 0.6, 2.6) : undefined;
  let h = cellarNum(o.windowHeight, 0.35, 1.5) ?? 0.8;
  if (cap) h = Math.max(Math.min(h, 0.5), Math.min(h, cap - s - 0.1));
  const lid = lidOf(low), usual = cap === undefined ? 0.2 : clamp(cap - s - h, lid, 0.5);
  if (!U) {
    if (!(s + h + usual < Math.min(F0, 6) - 0.3)) return undefined;
    const split = s + h + Math.max(lid, usual);
    return { id, low: { ...low, sill: s, h, floorH: split }, split: q.y0 + split, top: q.y0 + split };
  }
  const top = Math.max(U.sill + U.h, ceiling), lip = lipOf(U), roomy = Math.max(0.42, lip + lid + 0.12), tight = Math.max(0.3, lip + Math.min(lid, 0.14) + 0.04);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (t: number) => { const v = { s: mix(s, Math.max(least, s * 0.6), t), h: mix(h, Math.max(0.35, h * 0.65), t), gap: mix(roomy, tight, t), tall: U.h * mix(1, 0.7, t) }; return { ...v, need: v.s + v.h + v.gap + v.tall }; };
  let v = at(0);
  if (v.need > top) {
    const give = v.need - at(1).need;
    if (v.need - top > give) return undefined;
    v = at((v.need - top) / give);
  }
  const sill = Math.max(U.sill, v.s + v.h + v.gap), gap = sill - v.s - v.h;
  const split = v.s + v.h + clamp(cap === undefined ? gap / 2 : cap - v.s - v.h, Math.min(lid, gap / 2), Math.max(gap / 2, gap - lip));
  if (!Array.isArray(o.surround) && gap < 0.34) low.trimBits &= ~TRIM.sill;
  if (split - v.s - v.h < 0.2) low.trimBits &= ~(TRIM.lintel | TRIM.keystone);
  if (v.s < 0.14) low.trimBits &= ~TRIM.sill;
  return { was: U, id, low: { ...low, sill: v.s, h: v.h, floorH: split }, up: { ...U, floorH: F0 - split, sill: sill - split, h: v.tall }, split: q.y0 + split, top: q.y0 + F0 };
}

const unread = new WeakSet<Wall>();
function overCellar(k: MassSite, w: Wall, cells: Cell[]): Cell[] {
  const q = k.mass, C = cellarOf(k.model, q, k.detail, w);
  unread.delete(w);
  if (!C) return cells;
  const m = k.m as MeshBuf | undefined, lowest = (c: Cell) => c.zone !== 'panel' && c.base <= q.y0 + 0.1;
  if (!m || k.col || k.lod >= 2 || !m.ni || m.facade) {
    unread.add(w);
    return C.up ? cells.filter((c) => !lowest(c)) : cells;
  }
  const known = new Set<number>();
  for (const ids of k.detail.ids.values()) for (const i of ids) known.add(i);
  const e = w.e, f = m.f, B0 = outside(k), raised: Span[] = [], lows: (Rect & { bw: number; u: number })[] = [];
  for (let i = m.ni - 3, gone = 0; i >= 0 && gone < STRAY; i -= 3) {
    const a = m.idx[i] * 10;
    if (f[a] < B0.x0 || f[a] > B0.x1 || f[a + 2] < B0.z0 || f[a + 2] > B0.z1) { gone++; continue; }
    gone = 0;
    const id = f[a + 9], bw = f[a + 8];
    if (!(id > 0) || !(bw > 0) || f[a + 1] > C.top + 0.01 || known.has(id) || f[a + 3] * e.nx + f[a + 5] * e.nz < 0.9 || Math.abs(outOf(e, f[a], f[a + 2])) > 0.01) continue;
    let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let n = 0; n < 3; n++) { const v = m.idx[i + n] * 10, s = along(e, f[v], f[v + 2]); s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, f[v + 1]); y1 = Math.max(y1, f[v + 1]); }
    if (s0 < -0.01 || s1 > e.len + 0.01 || y1 > C.top + 0.01) continue;
    if (y1 <= C.split + 0.01) { if (!lows.some((l) => Math.abs(l.s0 - s0) < 0.005 && Math.abs(l.s1 - s1) < 0.005)) lows.push({ s0, s1, y0, y1, bw, u: along(e, f[a], f[a + 2]) - f[a + 6] }); }
    else if (y0 >= C.split - 0.01) raised.push([s0, s1]);
  }
  const out: Cell[] = [];
  for (const c of cells) {
    const mid = (c.s0 + c.s1) / 2;
    if (C.up && lowest(c) && raised.some(([a, b]) => mid > a && mid < b)) {
      if (c.win !== (w.style.ground?.win ?? w.style.win)) continue;
      const y0 = C.split + C.up.sill;
      out.push({ ...c, win: C.up, y0, y1: y0 + C.up.h, base: C.split });
    } else out.push(c);
  }
  for (const l of lows) {
    const wide = Math.min(C.low.w, l.bw - 0.3);
    let grp = C.low.group;
    while (grp > 1 && wide / grp < 0.6) grp--;
    const win = { ...C.low, w: wide, group: grp }, y0 = q.y0 + win.sill, r = runAt(w, (l.s0 + l.s1) / 2);
    for (let i = Math.floor((l.s0 - l.u) / l.bw + 0.01); l.u + (i + 0.5) * l.bw < l.s1; i++) {
      const mid = l.u + (i + 0.5) * l.bw;
      if (mid > l.s0) out.push({ s0: mid - wide / 2, s1: mid + wide / 2, y0, y1: y0 + win.h, win, bay: l.bw, col: 0, cols: 1, base: q.y0, r0: r?.s0 ?? 0, r1: r?.s1 ?? e.len, o: 0, zone: 'ground' });
    }
  }
  return out;
}

const laid = new WeakMap<Wall, Opening[]>();
function allOpenings(k: MassSite, w: Wall): Opening[] {
  const had = laid.get(w);
  if (had && !(unread.has(w) && !k.col && k.lod < 2)) return had;
  const plan = settle(k.model), gone = plan.gone.get(w);
  let cells = (!gone && plan.raw.get(w)) || layCells(k.model, k.mass, k.detail, w, gone);
  plan.raw.delete(w);
  if (k.model.b.basements?.length) cells = overCellar(k, w, cells);
  cells.sort((a, b) => a.y0 - b.y0 || a.s0 - b.s0);
  const lines = storeys(k, w);
  const out = cells.map((c): Opening => {
    const mid = (c.y0 + c.y1) / 2;
    let floor = 0;
    while (floor < lines.length && !(mid < lines[floor][1])) floor++;
    const fh = c.win.floorH, gap = Math.max(0, (c.bay - (c.s1 - c.s0)) / 2);
    return {
      wall: w, s0: c.s0, s1: c.s1, y0: c.y0, y1: c.y1, s: (c.s0 + c.s1) / 2, sill: c.y0, width: c.s1 - c.s0, height: c.y1 - c.y0, floor, col: c.col, cols: c.cols, bay: c.bay,
      left: c.col === 0 ? Math.max(0, c.s0 - c.r0) : gap, right: c.col === c.cols - 1 || isCont(c.win) ? Math.max(0, c.r1 - c.s1) : gap,
      below: Math.max(0, c.y0 - c.base), above: Math.max(0, c.base + fh - c.y1), o: c.o, mode: c.win.mode, zone: c.zone, win: c.win,
    };
  });
  for (let i = 0; i < out.length;) {
    let j = i + 1;
    while (j < out.length && out[j].y0 - out[i].y0 < 0.01) j++;
    for (let a = i; a < j - 1; a++) {
      const A = out[a], C = out[a + 1];
      if (A.o !== C.o) continue;
      const half = Math.max(0, (C.s0 - A.s1) / 2);
      if (A.col === A.cols - 1 || C.col === 0) { A.right = Math.min(A.right, half); C.left = Math.min(C.left, half); }
    }
    i = j;
  }
  laid.set(w, out);
  return out;
}

export interface WindowFilter {
    floor?: number | readonly number[];
    all?: boolean;
    where?: (w: Opening) => boolean;
}
export function windows(k: MassSite, w: Walls, f: WindowFilter = {}): Opening[] {
  const out: Opening[] = [];
  for (const wall of listOf(w)) for (const o of allOpenings(k, wall)) {
    if (!f.all && !isSingle(o.win)) continue;
    if (f.floor !== undefined && (typeof f.floor === 'number' ? o.floor !== f.floor : !f.floor.includes(o.floor))) continue;
    if (f.where && !f.where(o)) continue;
    out.push(o);
  }
  return out;
}
export function opening(wall: Wall, s0: number, s1: number, y0: number, y1: number, o = 0, mode: number = MODE.punched): Opening {
  return { wall, s0, s1, y0, y1, s: (s0 + s1) / 2, sill: y0, width: s1 - s0, height: y1 - y0, floor: 0, col: 0, cols: 1, bay: s1 - s0 + 1, left: Math.max(0, s0), right: Math.max(0, wall.e.len - s1), below: 1, above: 1, o, mode, zone: 'custom' };
}



interface Block extends Rect {
    d: number;
  kind: 'lane' | 'door' | 'cover' | 'shop' | 'fit' | 'hole' | 'sign';
  door?: Door;
}

interface Prepared {
    free: Map<Door, { s: number; seat: number; v?: number }>;
  city: City;
    was: Map<Door, { kind: Door['kind']; depth: number; span: number; fit?: Door['fit'] }>;
    cornice: Map<Style, number>;
}
const stepless = new WeakSet<Door>();
const wrapped = new WeakSet<object>();
function dropLandings(k: MassSite) {
  for (const d of k.doors) if (stepless.has(d) && d.kind === 'flush') {
    const y = d.ground + d.rise, h = d.w / 2 + 0.4;
    fold(k, d.wall.e, { s0: d.s - h - 0.03, s1: d.s + h + 0.03, y0: d.ground - 1.25, y1: y + 0.03 }, -0.03, 0.83, (c, i) => c[i + 3] === S.concrete || c[i + 3] === S.dressed, k.m.ni);
  }
}
interface Seam { y0: number; y1: number; d: number; walls: Wall[] }
const seams = new WeakMap<Detail, Seam[]>();
const lampless = new WeakSet<Door>();

function seamsOf(q: Mass, det: Detail): Seam[] {
  const out: Seam[] = [], st = det.style, u0 = q.y0 + (st.ground?.h ?? 0);
  const add = (line: number, lo: Win, hi: Win, h: number, o: number) => {
    if (lo.mode === MODE.none || hi.mode === MODE.none) return;
    const a = line - lo.floorH + lo.sill + lo.h + (lo.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = line + hi.sill - 0.15;
    if (b - a <= 0.12) return;
    const y = (a + b) / 2, t = Math.min(h, b - a);
    out.push({ y0: y - t / 2, y1: y + t / 2 + 0.05, d: o * 1.25 + 0.01, walls: det.walls });
  };
  if (st.win.mode !== MODE.curtain) {
    if (st.ground && st.floors > 0 && !st.ground.frontOnly && !st.ground.street) add(u0, st.ground.win, st.win, 0.4, 0.14);
    if (st.top) add(u0 + st.floors * st.floorH, st.win, st.top.win, 0.3, 0.1);
  }
  for (const w of det.walls) {
    const g = w.style.ground;
    if (g?.street && w.style.floors > 0 && !w.arc) out.push({ y0: q.y0 + g.h - 0.1, y1: q.y0 + g.h + 0.21, d: 0.2, walls: [w] });
  }
  return out;
}

function dropSeams(k: MassSite, list: Seam[]) {
  if (k.col || k.lod > 1) return;
  const { f, c, idx } = k.m, B0 = outside(k);
  for (const sm of list) {
    const t = (sm.walls.length === 1 ? sm.walls[0].style : k.detail.style).trim, r8 = (t.c >> 16) & 255, g8 = (t.c >> 8) & 255, b8 = t.c & 255;
    const lo = sm.y0 - 0.004, hi = sm.y1 + 0.004, one = sm.walls.length === 1 ? sm.walls[0].e : undefined;
    const fits = (v: number) => {
      const i = v * 10, j = v * 4, y = f[i + 1];
      if (y < lo || y > hi || c[j + 3] !== t.s || f[i + 9] > 0 || c[j] > r8 + 2 || c[j + 1] > g8 + 2 || c[j + 2] > b8 + 2 || c[j] < r8 * 0.65 - 3 || c[j + 1] < g8 * 0.65 - 3 || c[j + 2] < b8 * 0.65 - 3) return false;
      if (!one) return true;
      const o = outOf(one, f[i], f[i + 2]), s = along(one, f[i], f[i + 2]);
      return o > -0.01 && o < sm.d && s > -0.01 && s < one.len + 0.01;
    };
    const beside = (i: number) => {
      for (const w of sm.walls) {
        const e = w.e, o = outOf(e, f[i], f[i + 2]);
        if (o < -0.01 || o > sm.d) continue;
        const s = along(e, f[i], f[i + 2]);
        if (s > -0.6 && s < e.len + 0.6) return true;
      }
      return false;
    };
    for (let i = k.m.ni - 3, gone = 0; i >= 0 && gone < STRAY; i -= 3) {
      const p = idx[i] * 10;
      if (f[p] < B0.x0 || f[p] > B0.x1 || f[p + 2] < B0.z0 || f[p + 2] > B0.z1) { gone++; continue; }
      gone = 0;
      const tri = (j: number) => fits(idx[j]) && fits(idx[j + 1]) && fits(idx[j + 2]) && (!!one || (beside(idx[j] * 10) && beside(idx[j + 1] * 10) && beside(idx[j + 2] * 10)));
      if (!tri(i)) continue;
      let j = i, y0 = Infinity, y1 = -Infinity;
      for (; j >= 0 && tri(j); j -= 3) for (let n = 0; n < 3; n++) { const y = f[idx[j + n] * 10 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (Math.abs(y0 - sm.y0) < 0.004 && y1 > sm.y1 - 0.06) for (let n = i; n > j; n -= 3) idx[n + 1] = idx[n + 2] = idx[n];
      i = j + 3;
    }
  }
}

function clearBeforeDraw(model: Model) {
  const b = model.site;
  if (!b || wrapped.has(b.site)) return;
  const inner = b.site, draw = inner.draw;
  const outer: typeof inner = Object.create(inner);
  outer.draw = (k: MassSite) => {
    dropLandings(k);
    const sm = seams.get(k.detail);
    if (sm) dropSeams(k, sm);
    for (const d of k.doors) if (lampless.has(d)) dropLamps(k, d);
    if (k.model.b.basements?.length && k.lod < 2) for (const w of k.detail.walls) allOpenings(k, w);
    draw?.call(inner, k);
  };
  wrapped.add(outer);
  b.site = outer;
}
const prepared = new WeakMap<Model, Prepared>();

const DRIVES = new Set(['primary', 'secondary', 'tertiary', 'residential', 'busway']);
const blocksWay = (r: { bridge?: unknown; tunnel?: unknown; kind: string }) => !r.bridge && !r.tunnel && (DRIVES.has(r.kind) || r.kind === 'service');
function measure(city: City, m: Model, e: Edge, s: number) {
  const [x0, z0] = pt2(e, s, 0), cx = x0 + e.nx * 4.25, cz = z0 + e.nz * 4.25;
  const others: Mass[] = [];
  for (const b of city.near(x0 + e.nx * 4, z0 + e.nz * 4, 10)) if (b.id !== m.id) for (const q of b.masses) if (q.grounded) others.push(q);
  const roads = city.geo.roadsNear(cx, cz, 16 + 3.75, blocksWay).some((h) => h.dist - 3.75 < (h.road.kind === 'service' ? Math.min(1.5, h.road.width / 2) : h.road.width / 2 + 0.3));
  if (!roads && !others.length) return 8;
  for (let d = 0.5; d <= 8; d += 0.5) {
    const x = x0 + e.nx * d, z = z0 + e.nz * d;
    for (const q of others) if (inMass(q, x, z)) return d - 0.5;
    if (roads) for (const h of city.geo.roadsNear(x, z, 16, blocksWay)) {
      const r = h.road;
      if (r.kind === 'service' ? h.dist < Math.min(1.5, r.width / 2) : h.dist < r.width / 2 + 0.3) return d - 0.5;
    }
  }
  return 8;
}

export interface PrepareOptions {
  doors?: 'main' | 'all' | 'none' | ((d: Door) => boolean);
  
 fits?: (k: MassSite, d: Door) => unknown;
  
 noSteps?: boolean | 'all' | ((d: Door) => boolean);
    cornice?: boolean;
    trim?: boolean;
    bands?: boolean;
    noLamp?: boolean | 'all' | ((d: Door) => boolean);
    drop?: readonly string[];
    noSign?: boolean;
}

export function prepare(city: City, model: Model, reg?: Reg, o: PrepareOptions = {}): Door[] {
  const p: Prepared = { free: new Map(), city, was: new Map(), cornice: new Map() };
  prepared.set(model, p);
  const pick = o.doors ?? 'main', out: Door[] = [];
  const doors = model.doors ?? [];
  const main = doors.find((d) => d.main) ?? doors[0];
  for (const d of doors) {
    p.free.set(d, { s: d.s, seat: d.seat ?? 0 });
    const ns = o.noSteps, bare = ns === 'all' || (typeof ns === 'function' && ns(d));
    const want = bare || (typeof pick === 'function' ? pick(d) : pick === 'all' || (pick === 'main' && d === main));
    if (!want || d.kind === 'garage' || d.kind === 'store' || d.wall.arc || d.seat || d.leaf === 'open' || d.leaf === 'overhead' || d.src?.treatment === 'revolving') continue;
    p.was.set(d, { kind: d.kind, depth: d.depth, span: d.span, fit: d.fit });
    const before = { ...d }, cols = model.columns, terraces = model.terraces;
    if (d.cols) { const c = d.cols; if (c.door === d) model.columns = model.columns?.filter((x) => x !== c); d.cols = undefined; }
    const home = lives(d.wall.style.arch);
    if (home || d.kind === 'flush') d.kind = 'flush';
    else { d.kind = 'stoop'; d.depth = 0.8; if (d.src?.treatment === 'stoop') d.src = { ...d.src, treatment: 'flush' }; }
    d.shade = undefined; d.hood = undefined; d.fit = undefined;
    if ((bare || ns === true) && d.rise >= 0.08 && !onDeck(model, d)) {
      const e = d.wall.e;
      model.terraces = [...(terraces ?? []), { at: pt2(e, d.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: d.ground + d.rise }];
      stepless.add(d);
      if (!home) { d.kind = 'stoop'; d.depth = 0; if (d.src?.treatment === 'stoop') d.src = { ...d.src, treatment: 'flush' }; }
    }
    if (o.fits) {
      const forget = () => { settled.delete(doors); laid.delete(d.wall); blocks.delete(d.wall); aheads.delete(d); };
      forget();
      if (!o.fits(dryRun(city, model, d.mass), d)) { Object.assign(d, before); model.columns = cols; model.terraces = terraces; stepless.delete(d); p.was.delete(d); forget(); continue; }
    }
    out.push(d);
  }
  settled.delete(doors);
  let clears = out.some((d) => stepless.has(d) && d.kind === 'flush');
  const nl = o.noLamp;
  if (nl) for (const d of doors) if (nl === 'all' || (typeof nl === 'function' ? nl(d) : out.includes(d))) { lampless.add(d); clears = true; }
  if (o.bands) (model.detail ?? []).forEach((det, i) => { const l = seamsOf(model.masses[i], det); if (l.length) { seams.set(det, l); clears = true; } });
  if (clears || model.b.basements?.length) clearBeforeDraw(model);
  if (o.cornice || o.trim || o.bands || o.drop?.length || o.noSign) for (const det of model.detail ?? []) for (const st of [...det.ids.keys()]) {
    let hold = -1;
    if (model.b.basements?.length) {
      if (!planned.has(st)) planned.set(st, { ...st });
      if (o.trim && det.walls.some((w) => w.style === st && cellarOf(model, model.masses[model.detail!.indexOf(det)], det, w)?.up)) hold = st.ground ? 1 : 0;
    }
    if (o.cornice && st.cornice > 0) { p.cornice.set(st, st.cornice); st.cornice = 0; }
    if (o.bands) { st.bands = false; st.feat = new Set(st.feat); st.feat.delete('belt'); }
    if (o.drop?.length || o.noSign) { st.feat = new Set(st.feat); for (const f of o.drop ?? []) st.feat.delete(f); if (o.noSign) st.feat.add('no_sign'); }
    if (o.trim && reg) {
      const strip = (w: Win): Win => ({ ...w, trimBits: w.trimBits & ~(TRIM.sill | TRIM.lintel | TRIM.keystone | TRIM.surround | TRIM.shutters) });
      const was = det.ids.get(st)!;
      if (hold !== 0) st.win = strip(st.win);
      if (hold !== 1 && st.ground && st.ground.win.mode !== MODE.store) st.ground = { ...st.ground, win: strip(st.ground.win) };
      if (st.top) st.top = { ...st.top, win: strip(st.top.win) };
      const now = reg(det, st);
      if (hold >= 0) { now[hold] = was[hold]; if (!hold && st === det.style) det.winId = was[0]; }
    }
  }
  for (const det of model.detail ?? []) for (const w of det.walls) { laid.delete(w); blocks.delete(w); }
  for (const d of doors) aheads.delete(d);
  return out;
}

function dryRun(city: City, model: Model, index: number): MassSite {
  const sink = { nv: 0, ni: 0, col: 0, surf: 0, style: 0, bay: 0, f: new Float32Array(0), c: new Uint8Array(0), idx: new Uint32Array(0), v: () => 0, tri() {}, q() {} } as unknown as MeshBuf;
  const mass = model.masses[index], detail = model.detail![index];
  const near = { close: true, castLight() {} };
  return { ...near, m: sink, col: null, lod: 0, fine: true,  gr: 0, pane() {}, model, mass, detail, index, doors: model.doors!.filter((x) => x.mass === index),
    top: mass.y1 + (detail.roof.shape === 'flat' ? detail.style.parapet : 0), kit: { id: () => 0 }, signs: [], groundY: (x, z) => city.groundY(x, z) };
}

export const wasDoor = (k: MassSite, d: Door) => prepared.get(k.model)?.was.get(d);

function genSteps(d: Door): [number, number] {
  const h = d.w / 2;
  if (stepless.has(d)) return [0, 0];
  switch (d.kind) {
    case 'garage': case 'store': return [0, 0];
    case 'flush': return [h + 0.4, 0.8];
    case 'stoop': return [h + 0.4, Math.min(1.2, d.depth)];
    case 'recess': return [h + (d.wall.style.arch === 'house' ? 0.2 : 0.35), 1];
    case 'awning': return [h + 0.4, 1];
    case 'vestibule': return [h + 0.6, Math.min(d.depth, 1.4) + 0.4];
    case 'surround': case 'arch': return [h + 1, 1.2];
    case 'canopy': return [h + 0.6, 1.2];
    case 'portico': return [Math.max(h + 0.5, d.span / 2 + 0.2), d.depth + 0.2];
    case 'porch': return [h + 0.4, d.depth];
    default: { const never: never = d.kind; void never; return [h + 0.4, 1]; }
  }
}
function porchSpan(d: Door, r: Run, span = d.span, c?: Colonnade): Span {
  if (c) return [Math.max(r.s0, Math.min(d.s - d.w / 2 - 0.3, c.at[0] - c.r - 0.1)), Math.min(r.s1, Math.max(d.s + d.w / 2 + 0.3, c.at[c.at.length - 1] + c.r + 0.1))];
  const a = Math.max(r.s0 + 0.2, Math.min(d.s - span / 2, r.s1 - 0.2 - span));
  return [a, Math.min(r.s1 - 0.2, a + span)];
}
const covered = (d: Door) => !!d.shade || stooped(d) || d.kind === 'porch' || d.kind === 'portico' || d.kind === 'canopy' || d.kind === 'awning' || d.kind === 'vestibule';

const blocks = new WeakMap<Wall, Block[]>();
function blocksOn(k: MassSite, w: Wall): Block[] {
  const had = blocks.get(w);
  if (had) return had;
  const out: Block[] = [], m = k.model, q = k.mass, st = w.style, e = w.e;
  const add = (kind: Block['kind'], s0: number, s1: number, y0: number, y1: number, d: number, door?: Door) => { out.push({ kind, s0, s1, y0, y1, d, door }); };
  const plan = settle(m);
  for (const d of k.doors) {
    if (d.wall !== w) continue;
    const y = d.ground + d.rise, h = d.w / 2, head = y + d.h, seat = d.seat ?? 0, [sw, land] = genSteps(d);
    const n = d.rise >= 0.08 && sw ? Math.ceil(d.rise / 0.17) : 0;
    add('lane', d.s - h - 0.1, d.s + h + 0.1, d.ground - 1, head, seat + Math.max(2, land + n * 0.32 + 0.8), d);
    const jamb = d.kind === 'surround' || d.kind === 'arch' ? 0.55 : d.kind === 'recess' ? 0.35 : 0.15;
    const up = d.kind === 'surround' ? 1.45 : d.kind === 'arch' ? h + 0.5 : jamb;
    add('door', d.s - h - jamb, d.s + h + jamb, d.ground - 1, head + up, seat + (d.kind === 'recess' ? d.depth : 0.4), d);
    if (n) add('fit', d.s - sw, d.s + sw, d.ground - 1, y + (n >= 4 && sw < 4 ? 0.95 : 0.05), seat + land + n * 0.32, d);
    if (d.ramp && d.rise > 0.1) {
      const right = e.len - d.s >= d.s, from = d.kind === 'porch' || d.kind === 'portico' ? d.span / 2 : h + 0.4, len = Math.min(d.rise * 8, 10);
      add('fit', right ? d.s + from : d.s - from - len, right ? d.s + from + len : d.s - from, d.ground - 1, y + 1, seat + 1.5, d);
    }
    const sh = d.shade, sl = plan.slabs.get(d);
    if (sh) { const cy = sl?.cy ?? sh.y; add('cover', sh.s0, sh.s1, cy, cy + (sl?.th ?? sh.fascia) + (sh.kind === 'awning' ? Math.min(0.9, sh.depth * 0.42) : 0), seat + sh.depth, d); }
    if (stooped(d)) { const g = plan.stoops.get(d) ?? STOOP; add('cover', d.s - h - 0.5, d.s + h + 0.5, head + g.gap, head + g.gap + g.th + g.rise, seat + 1, d); }
    else if (d.kind === 'canopy' && !sh) { const c = sl ?? stockHood(m, d); add('cover', d.s - c.hw, d.s + c.hw, c.cy, c.cy + c.th, seat + d.depth, d); }
    else if (d.kind === 'awning' && !sh) add('cover', d.s - h - 0.4, d.s + h + 0.4, head - 0.1, head + 0.75, seat + d.depth, d);
    else if (d.kind === 'vestibule') add('cover', d.s - h - 0.6, d.s + h + 0.6, d.ground - 1, head + 0.65, seat + Math.min(d.depth, 1.4) + 0.1, d);
    else if (d.kind === 'porch') {
      const r = runAt(w, d.s);
      if (r) { const [a, b] = porchSpan(d, r, d.span, d.cols), cy = d.fit?.ceiling ?? y + Math.min(Math.max(2.7, d.h + 0.3), Math.max(d.h + 0.15, q.y1 - 0.3 - y)); add('cover', a - 0.2, b + 0.2, cy, cy + (d.fit ? d.fit.beam + d.fit.pitch : 1.05), seat + d.depth + 0.2, d); }
    } else if (d.kind === 'portico') {
      const hw = d.span / 2, avail = q.y1 - y, ch = d.cols ? Math.max(d.cols.h, d.h + 0.2) : avail < d.h + 1.6 ? d.h + 0.1 : Math.max(d.h + 0.5, Math.min(avail - 1.2, d.span > 9 ? 8 : d.h + 1.2));
      add('cover', d.s - hw - 0.3, d.s + hw + 0.3, y + ch, y + ch + 1.15 + d.span * 0.2, seat + d.depth + 0.3, d);
    }
  }
  for (const c of m.columns ?? []) if (c.wall === w && !c.door && !c.path && c.at.length) {
    if (!c.out) for (const s of c.at) add('fit', s - c.r, s + c.r, c.y0, c.y0 + c.h, 0.35);
    else add('cover', c.at[0] - c.r - 0.2, c.at[c.at.length - 1] + c.r + 0.2, q.y0 - 1, c.y0 + c.h + 0.9, c.out + c.r + 0.2);
  }
  const shopTop = q.y0 + Math.max(st.ground ? st.ground.win.floorH : st.floorH, 3.6);
  for (const [a, b] of w.taken) add('shop', a, b, q.y0 - 5, shopTop, 2);
  for (const c of m.cover ?? []) {
    if (c.top <= c.bottom || -Math.sin(c.yaw) * e.nx - Math.cos(c.yaw) * e.nz < 0.85 || Math.abs(outOf(e, c.center[0], c.center[1])) > 2) continue;
    const s = along(e, c.center[0], c.center[1]);
    if (s + c.width / 2 > 0 && s - c.width / 2 < e.len) add(c.modelled ? 'shop' : 'sign', s - c.width / 2, s + c.width / 2, c.bottom, c.top, 0.5);
  }
  const f = w.fit;
  if (f) {
    for (const b of f.balconies) add('fit', b.s0, b.s1, b.y - Math.max(0.2, b.thick), b.y + (b.kind === 'balcony' ? Math.min(b.h, 1.2) : b.h), Math.max(0.3, b.depth));
    for (const b of f.shades) add('cover', b.s0, b.s1, b.y, b.y + b.fascia + (b.kind === 'awning' ? Math.min(0.9, b.depth * 0.42) : 0), b.depth);
    for (const b of f.bows) add('fit', b.s0, b.s1, b.y0, b.y1, b.depth);
    for (const b of f.portals) add('hole', b.s0, b.s1, q.y0 - 5, b.top, 2);
    for (const b of f.panels) if (Math.abs(b.depth) > 0.01 || b.glass !== undefined) add(b.depth > 0.01 ? 'fit' : 'hole', b.s0, b.s1, b.y0, b.y1, Math.max(0.1, b.depth));
    for (const b of f.bands) if (b.depth > 0.12) add('fit', b.s0, b.s1, b.y0, b.y1, b.depth);
    for (const b of f.dormers) if (b.kind === 'wall') add('fit', b.s0, b.s1, b.y, b.head + b.rise, 0.3);
  }
  blocks.set(w, out);
  return out;
}

function isFree(k: MassSite, w: Wall, r: Rect, o = 0) {
  for (const b of blocksOn(k, w)) {
    if (o && (b.kind === 'hole' || b.kind === 'fit') && !b.door && b.s0 <= r.s0 + 0.05 && b.s1 >= r.s1 - 0.05 && b.y0 <= r.y0 + 0.05 && b.y1 >= r.y1 - 0.05) continue;
    if (meets(b, r)) return false;
  }
  return true;
}

export function freeSpans(k: MassSite, w: Wall, y0: number, y1: number, o: { s0?: number; s1?: number; windows?: boolean; least?: number } = {}): Span[] {
  if (!w || w.arc) return [];
  const cut: Span[] = [];
  for (const r of w.runs) if (r.hide > y0 + 0.05 || (r.hide === -Infinity && r.clear < 1 && y0 < k.mass.y0 + 3)) cut.push([r.s0, r.s1]);
  for (const b of blocksOn(k, w)) if (over(b.y0, b.y1, y0, y1)) cut.push([b.s0, b.s1]);
  if (o.windows) for (const c of allOpenings(k, w)) if (over(c.y0 - 0.1, c.y1 + 0.1, y0, y1)) cut.push([c.s0 - 0.1, c.s1 + 0.1]);
  return minus(Math.max(0, fin(o.s0, 0)), Math.min(w.e.len, fin(o.s1, w.e.len)), cut, fin(o.least, 0.3));
}

function inLane(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip?: Door) {
  for (const d of k.model.doors ?? []) {
    if (d === skip) continue;
    const y = d.ground + d.rise;
    if (y1 < d.ground + 0.1 || y0 > y + Math.max(2, d.h)) continue;
    const f = d.wall.e, seat = d.seat ?? 0, cx = f.a[0] + f.tx * d.s + f.nx * seat, cz = f.a[1] + f.tz * d.s + f.nz * seat;
    const cs = along(e, cx, cz), co = outOf(e, cx, cz), far = Math.max(s0 - cs, cs - s1, o0 - co, co - o1) - 3;
    if (far > 2.2 + (d.rise >= 0.08 ? Math.max(d.depth, 1.8) + d.rise * 2 : 0) + 1) continue;
    const [sw, land] = genSteps(d), reach = Math.max(2.2, (d.rise >= 0.08 ? land + Math.ceil(d.rise / 0.17) * 0.32 : 0) + 1);
    if (far > reach) continue;
    const hw = Math.max(d.w / 2, Math.min(sw, d.w / 2 + 0.3)) + 0.1;
    if (f.nx * e.nx + f.nz * e.nz > 0.99) { if (over(s0, s1, cs - hw, cs + hw) && over(o0, o1, co, co + reach)) return true; continue; }
    for (let t = 0.2; t <= reach; t += 0.4) for (let u = -1; u <= 1; u++) {
      const x = cx + f.tx * u * hw + f.nx * t, z = cz + f.tz * u * hw + f.nz * t, a = along(e, x, z), b = outOf(e, x, z);
      if (a > s0 - 0.2 && a < s1 + 0.2 && b > o0 - 0.2 && b < o1 + 0.2) return true;
    }
  }
  return false;
}


type Wins = Opening | readonly Opening[] | undefined | null;
function eachWin(k: MassSite, w: Wins, f: (o: Opening) => boolean): number {
  if (!w || k.col || k.lod >= 2) return 0;
  const sp = spend(k), m = k.m, many = k.model.masses.length > 1;
  let n = 0, wall: Wall | undefined, list: Block[] = [], signs: Rect[] | undefined;
  const one = (o: Opening) => {
    if (!o?.wall || o.wall.arc || !(o.width > 0.2 && o.height > 0.2)) return;
    const u = sp.cap > 0 ? (m.ni - sp.from) / 3 / sp.cap : 2;
    if (u > 1.25) return;
    if (o.wall !== wall) { wall = o.wall; list = blocksOn(k, wall); signs = k.signs?.length ? signsOn(k, wall) : undefined; }
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!over(b.s0, b.s1, o.s0 + 0.05, o.s1 - 0.05) || !over(b.y0, b.y1, o.y0 + 0.05, o.y1 - 0.05)) continue;
      if (o.o && (b.kind === 'hole' || b.kind === 'fit') && !b.door && b.s0 <= o.s0 + 0.1 && b.s1 >= o.s1 - 0.1 && b.y0 <= o.y0 + 0.1 && b.y1 >= o.y1 - 0.1) continue;
      return;
    }
    if (many && buried(k, o)) return;
    if (signs) for (const g of signs) if (over(g.s0, g.s1, o.s0 - 0.2, o.s1 + 0.2) && over(g.y0, g.y1, o.y0 - 0.15, o.y1 + 0.25)) return;
    P.on(k, o.wall.e, o.o);
    if (!P.lod && u > 0.85) P.lod = 1;
    const lim = o.zone === 'custom' || o.o ? Infinity : underEave(k, o.wall, o.s0, o.s1);
    headroom = lim > o.y1 - 0.6 ? Math.max(0, lim - o.y1) : Infinity;
    if (f(o)) n++;
    headroom = Infinity;
  };
  if (Array.isArray(w)) for (let i = 0; i < w.length; i++) one(w[i]); else one(w as Opening);
  return n;
}
const burials = new WeakMap<Opening, boolean>();
function buried(k: MassSite, o: Opening) {
  let b = burials.get(o);
  if (b === undefined && o.zone === 'custom') {
    const e = o.wall.e, y = (o.y0 + o.y1) / 2, t = o.o + 0.3;
    return filled(k.model, k.mass, e, o.s0, y, t) || filled(k.model, k.mass, e, o.s, y, t) || filled(k.model, k.mass, e, o.s1, y, t);
  }
  if (b === undefined) {
    const e = o.wall.e, y = (o.y0 + o.y1) / 2, t = o.o + 0.3;
    burials.set(o, (b = filled(k.model, k.mass, e, o.s0, y, t) || filled(k.model, k.mass, e, o.s, y, t) || filled(k.model, k.mass, e, o.s1, y, t)));
  }
  return b;
}
const soffits = new WeakMap<Wall, { s0: number; s1: number; y: number }[]>();
function underEave(k: MassSite, w: Wall, a: number, b: number) {
  let l = soffits.get(w);
  if (!l) {
    l = [];
    const main = k.detail.style, R0 = k.detail.roof, home = main.arch === 'house' || main.arch === 'apartment' || main.arch === 'shed';
    const exposedRafters = main.feat.has('brackets') && (main.arch === 'house' || !main.cornice);
    for (const v of eavesOver(k, w, undefined, true)) {
      if (v.own || v.rake) continue;
      const drop = v.yi0 - v.yo0, boxed = !exposedRafters && main.cornice <= 0 && drop < 0.75;
      l.push({ s0: v.s0, s1: v.s1, y: (boxed ? v.yo0 : v.yi0) - 0.2 - (boxed && home && drop > 0.02 ? 0.14 : 0) });
    }
    if (main.cornice > 0) l.push({ s0: 0, s1: w.e.len, y: (R0.slab ? R0.slab.y0 - 0.05 : R0.shape === 'flat' ? k.top - 0.25 : k.mass.y1 - 0.05) - main.cornice * 1.5 });
    else if (R0.slab) l.push({ s0: 0, s1: w.e.len, y: R0.slab.y0 });
    soffits.set(w, l);
  }
  let y = Infinity;
  for (const q of l) if (over(q.s0, q.s1, a, b)) y = Math.min(y, q.y);
  return y;
}
let headroom = Infinity;
function winTrim(o: Opening, stone = false): Surf {
  const st = o.wall.style, p = palette(st);
  if (stone && !isBoard(st.wall.s) && !isMetal(st.wall.s)) return o.win && !st.trimGiven && lum(o.win.trim) > 0.5 ? mk(o.win.trim, S.dressed) : p.stone;
  if (o.win && isHome(st)) return mk(o.win.trim);
  if (o.win && p.trim.s === S.dressed) return mk(o.win.trim, S.dressed);
  return p.trim;
}
const bits = (o: Opening) => o.win?.trimBits ?? 0;
const flare = (o: Opening) => Math.max(0, Math.min(o.win?.splay ?? 0, (o.bay - o.width) / 2 - 0.02));
const inset = (o: Opening) => ((o.win?.group ?? 1) > 1 ? 0.12 : 0);

function ledge(y0: number, y1: number, d: number, fall: number, drop: number): Sec[] {
  const face = y1 - fall;
  if (d > 0.18 || d < 0.03) return [[0, y0], [d, y0], [d, face], [0, y1]];
  const rise = Math.min(d * 0.7, 0.09), lo = y0 - Math.min(drop, rise * 0.6);
  return [[0, lo], [d, Math.min(lo + rise, y0 + (face - y0) * 0.5)], [d, face], [0, y1]];
}
function under(y: number, y1: number, d: number, fall: number, keep: number, most: number): Sec[] {
  const face = y1 - fall;
  if (d > 0.18) return [[0, y], [d, y], [d, face], [0, y1]];
  const s = Math.min(0.8, most / keep, ((face - y) * 0.5) / (d - keep));
  return [[0, y - keep * s], [d, y + (d - keep) * s], [d, face], [0, y1]];
}

export interface SillOptions {
  kind?: 'stone' | 'wood' | 'brick' | 'metal';
    h?: number; d?: number; ext?: number;
    apron?: boolean;
  color?: Paint;
}
function sillOn(o: Opening, opt: SillOptions, extra = 0) {
  const st = o.wall.style, p = palette(st), gen = !!(bits(o) & TRIM.sill);
  const kind = opt.kind ?? (isBoard(st.wall.s) ? 'wood' : isMetal(st.wall.s) || (isModern(st) && !isMasonry(st.wall.s)) ? 'metal' : 'stone');
  let h = fin(opt.h, kind === 'wood' ? 0.07 : kind === 'metal' ? 0.05 : kind === 'brick' ? 0.16 : 0.13);
  let d = fin(opt.d, kind === 'wood' ? 0.08 : kind === 'metal' ? 0.07 : kind === 'brick' ? 0.07 : 0.12);
  let ext = fin(opt.ext, kind === 'brick' || kind === 'metal' ? 0.03 : 0.1) + extra;
  if (gen) { h = Math.max(h, 0.14); d = Math.max(d, 0.11); ext = Math.max(ext, 0.11); }
  else if (kind !== 'metal') d = Math.max(d, 0.06);
  const fl = flare(o), ins = gen ? 0 : inset(o) - fl, y = o.y0 - fl, top = y + (gen ? 0.02 : 0.01);
  const a = o.s0 + ins - Math.min(ext, o.left + ins), b = o.s1 - ins + Math.min(ext, o.right + ins);
  h = Math.min(h, Math.max(0.05, o.below + 0.3));
  const surf = paintOf(opt.color, kind === 'brick' ? dim(p.wall, 0.93) : kind === 'metal' ? mk(o.win?.frame ?? 0x55585a, S.metal) : kind === 'wood' ? winTrim(o) : winTrim(o, true));
  P.use(surf);
  if (P.lod) { P.front(a, b, y - h, top, d); return; }
  const fall = kind === 'brick' ? h * 0.4 : 0.025;
  const sec = gen ? under(y - 0.135, top, d, fall, 0.09, 0.07) : ledge(y - h, top, d, fall, 0.06);
  P.sweep(a, b, sec, true, true, 0, 0, true);
  if (opt.apron) {
    const ah = Math.min(0.16, Math.max(0.08, o.below - h)) + (y - h - sec[0][1]) * 0.6, i = Math.min(0.06, o.width * 0.1);
    P.box(o.s0 + ins + i, o.s1 - ins - i, y - h - ah, y - h, 0, Math.min(0.05, d * 0.5), F | L | R | B);
  }
}
export function sill(k: MassSite, w: Wins, o: SillOptions = {}) { return eachWin(k, w, (x) => { sillOn(x, o); return true; }); }

export type HeadKind = 'stone' | 'keystone' | 'jack' | 'soldier' | 'cap' | 'hood' | 'pediment' | 'arch' | 'label' | 'none';
export interface HeadOptions {
  kind?: HeadKind;
  h?: number; d?: number; ext?: number;
  color?: Paint;
}

function archPath(cx: number, hw: number, lo: number, hi: number, pointed: boolean, g: number, n: number): Sec[] {
  const out: Sec[] = [];
  if (pointed) {
    const Rr = hw * 1.7, A = Math.acos((Rr - hw) / Rr), spring = Math.max(hi - hw * 1.55, (lo + hi) / 2), sc = (hi - spring) / (Math.sin(A) * Rr), half = n / 2;
    const A2 = Math.acos((Rr - hw) / (Rr + g));
    for (let i = 0; i <= n; i++) {
      const t = (A2 * (i <= half ? i : n - i)) / half, x = Math.max(0, Math.cos(t) * (Rr + g) - (Rr - hw)), y = spring + Math.sin(t) * (Rr + g) * sc;
      out.push([i < half ? cx + x : cx - x, y]);
    }
    return out;
  }
  const rise = Math.min(hw, (hi - lo) * 0.45), Rr = (hw * hw + rise * rise) / (2 * rise), A = Math.min(Math.PI / 2, Math.asin(Math.min(1, hw / Rr)) + (rise < hw ? g / Rr * 0.6 : 0));
  for (let i = 0; i <= n; i++) { const t = A - (2 * A * i) / n; out.push([cx + Math.sin(t) * (Rr + g), hi - Rr + Math.cos(t) * (Rr + g)]); }
  return out;
}
const springOf = (hw: number, lo: number, hi: number, pointed: boolean) => (pointed ? Math.max(hi - hw * 1.55, (lo + hi) / 2) : hi - Math.min(hw, (hi - lo) * 0.45));

function pedimentOn(a: number, b: number, y: number, rise: number, d: number, t: number) {
  const c = (a + b) / 2;
  if (P.lod) { P.tri(a, y, d, b, y, d, c, y + rise, d, 0, 0, 1); P.quad(a, y, 0, c, y + rise, 0, c, y + rise, d, a, y, d, -1, 1, 0); P.quad(b, y, 0, c, y + rise, 0, c, y + rise, d, b, y, d, 1, 1, 0); return; }
  const back = d * 0.55, slope = rise / ((b - a) / 2), inset0 = (t * 1.6) / Math.max(0.2, slope);
  P.tri(a, y, back, b, y, back, c, y + rise, back, 0, 0, 1, 0.7);
  P.box(a, b, y, y + t, 0, d, F | L | R | B | T);
  const tv = t * Math.hypot(1, slope);
  for (const sg of [-1, 1]) {
    const x = sg < 0 ? a : b;
    P.quad(x, y + t * 0.5, d, c, y + rise, d, c, y + rise - tv, d, x + -sg * Math.min(inset0, (b - a) / 4), y + t, d, 0, 0, 1);
    P.quad(x, y + t * 0.5, 0, c, y + rise, 0, c, y + rise, d, x, y + t * 0.5, d, sg * slope, 1, 0, 0.85, 1);
    P.quad(x - sg * Math.min(inset0, (b - a) / 4), y + t, back, c, y + rise - tv, back, c, y + rise - tv, d, x - sg * Math.min(inset0, (b - a) / 4), y + t, d, -sg * slope, -1, 0, 0.5, 0.7);
  }
}
function keystoneOn(c: number, y0: number, y1: number, d: number, w = 0.16) {
  const b = w / 2, u = b + (y1 - y0) * 0.2;
  const pts: Sec[] = [[c - b, y0], [c + b, y0], [c + u, y1], [c - u, y1]];
  if (P.lod) P.poly(pts, d); else P.prism(pts, 0, d, 2);
}

function brow(o: Opening, y0: number, y1: number, d: number, fall: number): Sec[] {
  const b = bits(o);
  const keep = b & TRIM.lintel ? 0.07 : b & TRIM.surround || !o.win || (o.mode !== MODE.punched && o.mode !== MODE.curtain) ? 0 : 0.06;
  return keep ? under(y0, y1, Math.max(d, keep + 0.015), fall, keep, 0.05) : ledge(y0, y1, d, fall, 0.04);
}

const lidded = (a: number, b: number, sec: Sec[]) => { P.sweep(a, b, sec.slice(0, 3), false, false, 0, 0, true); P.cheek(a, sec, -1); P.cheek(b, sec, 1); };

function headOn(o: Opening, opt: HeadOptions, extra = 0) {
  const st = o.wall.style, p = palette(st), gen = !!(bits(o) & TRIM.lintel), fl = flare(o);
  const shaped = o.mode === MODE.arched || o.mode === MODE.pointed;
  let kind = opt.kind ?? (shaped ? 'arch' : isBoard(st.wall.s) ? 'cap' : isModern(st) && !isBrick(st.wall.s) ? 'cap' : 'stone');
  if (kind === 'none' || o.mode === MODE.round) return;
  if (shaped && kind !== 'arch' && kind !== 'label') kind = 'arch';
  const ins = bits(o) & TRIM.lintel ? -fl : inset(o) - fl, a0 = o.s0 + ins, b0 = o.s1 - ins, y = o.y1 + fl;
  const room = Math.max(0.12, o.above + 0.35), cap = headroom - fl;
  if (cap < 0.1 && !shaped) return;
  if (cap < 0.45 && (kind === 'hood' || kind === 'pediment' || (kind === 'arch' && !shaped))) kind = isBoard(st.wall.s) ? 'cap' : 'stone';
  const reach = (e: number): Span => [a0 - Math.min(e, o.left + ins), b0 + Math.min(e, o.right + ins)];
  const masonry = kind === 'soldier' ? dim(p.wall, 0.9) : kind === 'cap' ? winTrim(o) : isBoard(st.wall.s) ? winTrim(o) : winTrim(o, true);
  P.use(paintOf(opt.color, masonry));

  if (kind === 'arch') {
    const n = Math.max(1, o.win?.group ?? 1), gw = o.width / n, gp = n > 1 ? 0.12 : 0, hw = gw / 2 - gp, pointed = o.mode === MODE.pointed;
    const ring = Math.min(fin(opt.h, 0.2), n > 1 ? 0.12 : Math.max(0.08, Math.min(o.left, o.right, room)));
    const d = Math.max(fin(opt.d, 0.08), bits(o) & TRIM.surround ? 0.09 : 0.05), seg = P.lod ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const c = o.s0 + (i + 0.5) * gw;
      if (shaped) {
        const inner = archPath(c, hw, o.y0, o.y1, pointed, 0, seg), outer = archPath(c, hw, o.y0, o.y1, pointed, ring, seg);
        P.band(inner, outer, d, !P.lod);
        if (!P.lod && !pointed) keystoneOn(c, o.y1 - 0.03, o.y1 + ring + 0.05, d + 0.04);
      } else {
        const rise = Math.min(hw * 0.35, room * 0.6), Rr = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, hw / Rr));
        const path = (g: number) => Array.from({ length: seg + 1 }, (_, j): Sec => { const t = A - (2 * A * j) / seg; return [c + Math.sin(t) * (Rr + g), y + rise - Rr + Math.cos(t) * (Rr + g)]; });
        P.band(path(0), path(ring), d, !P.lod);
      }
    }
    return;
  }
  let h = Math.min(fin(opt.h, kind === 'cap' ? 0.16 : kind === 'soldier' ? 0.24 : kind === 'label' ? 0.1 : 0.24), room);
  let d = fin(opt.d, kind === 'cap' ? 0.08 : kind === 'soldier' ? 0.04 : kind === 'hood' || kind === 'pediment' ? 0.2 : 0.09);
  let ext = fin(opt.ext, kind === 'soldier' ? 0.05 : kind === 'cap' ? 0.03 : 0.14) + extra;
  if (gen) { h = Math.max(h, Math.min(0.22, o.above - 0.02)); d = Math.max(d, 0.11); ext = Math.max(ext, 0.14); }
  if (bits(o) & TRIM.keystone) d = Math.max(d, 0.12);
  d = Math.max(d, 0.075);
  const crown = kind === 'cap' ? 0.08 : kind === 'soldier' ? 0.05 : kind === 'keystone' || kind === 'jack' ? 0.06 : kind === 'label' ? 0.04 : kind === 'hood' ? 0.17 - h * 0.4 : 0.01;
  if (h + crown > cap) h = Math.max(0.06, cap - crown);
  const [a, b] = reach(ext);
  if (P.lod) {
    if (kind === 'pediment') pedimentOn(a, b, y + h * 0.6, Math.min(0.4, (b - a) * 0.22, room), d, 0.06);
    P.front(a, b, y, y + h, d);
    if (d > 0.15) P.flat(a, b, y, 0, d, -1, 0.6);
    return;
  }
  switch (kind) {
    case 'stone': case 'keystone':
      P.sweep(a, b, brow(o, y, y + h + 0.01, d, 0.03), true, true, 0, 0, true);
      if (kind === 'keystone') keystoneOn(o.s, y - 0.04, y + h + 0.06, d + 0.05, clamp(o.width * 0.14, 0.14, 0.24));
      break;
    case 'jack': {
      const sp = h * 0.35, [ja, jb] = reach(ext + sp);
      P.prism([[a, y], [b, y], [jb, y + h], [ja, y + h]], 0, d);
      keystoneOn(o.s, y - 0.03, y + h + 0.05, d + 0.04);
      break;
    }
    case 'soldier':
      lidded(a, b, brow(o, y, y + h, d, 0));
      P.use(dim(paintOf(opt.color, masonry), 0.8)).box(a, b, y + h, y + h + 0.05, 0, d + 0.02, F | B);
      break;
    case 'cap': {
      const [ca, cb] = reach(ext + 0.04), body = Math.max(0.06, d - 0.02);
      lidded(a, b, brow(o, y, y + h, body, 0));
      P.sweep(ca, cb, [[0, y + h], [body + 0.05, y + h], [body + 0.05, y + h + 0.04], [0, y + h + 0.08]]);
      break;
    }
    case 'hood': case 'pediment': {
      const fr = Math.max(0.1, h * 0.6), fd = Math.max(0.08, Math.min(0.12, d * 0.5)) + (gen ? 0.03 : 0);
      P.box(a, b, y, y + fr, 0, fd, F | L | R | B);
      if (kind === 'pediment') { pedimentOn(a - 0.06, b + 0.06, y + fr, clamp((b - a) * 0.24, 0.2, Math.max(0.2, Math.min(0.6, room))), d, 0.07); break; }
      const [ha, hb] = reach(ext + 0.08);
      P.sweep(ha, hb, [[0, y + fr], [fd + 0.03, y + fr], [d, y + fr + 0.06], [d, y + fr + 0.13], [0, y + fr + 0.17]]);
      for (const x of [a + 0.06, b - 0.06]) P.sweep(x - 0.05, x + 0.05, [[0, y - 0.22], [fd + 0.02, y - 0.16], [d - 0.03, y + fr], [0, y + fr]]);
      break;
    }
    case 'label': {
      const t = Math.max(0.08, h), yy = y + 0.04, [la, lb] = reach(ext + t);
      P.box(la, lb, yy, yy + t, 0, d, F | L | R | B | T);
      P.box(la, la + t, yy - 0.3, yy, 0, d, F | L | R | B);
      P.box(lb - t, lb, yy - 0.3, yy, 0, d, F | L | R | B);
      break;
    }
    default: { const never: never = kind; void never; }
  }
}
export function head(k: MassSite, w: Wins, o: HeadOptions = {}) { return eachWin(k, w, (x) => { headOn(x, o); return true; }); }

export interface CasingOptions { width?: number; d?: number;   closed?: boolean; color?: Paint }
function casingOn(o: Opening, opt: CasingOptions, withHead = true): number {
  const gen = !!(bits(o) & TRIM.surround), fl = flare(o), ins = inset(o) - fl;
  const cw = Math.min(Math.max(fin(opt.width, isHome(o.wall.style) ? 0.12 : 0.15), gen ? 0.12 : 0), Math.max(0.04, Math.min(o.left, o.right) + ins));
  const d = Math.max(fin(opt.d, 0.06), gen ? 0.085 : 0.03);
  P.use(paintOf(opt.color, winTrim(o)));
  const n = Math.max(1, o.win?.group ?? 1), gw = o.width / n, gp = n > 1 ? 0.12 : 0;
  if (o.mode === MODE.round) {
    const seg = P.lod ? 8 : 12, c = (o.y0 + o.y1) / 2, ring = (g: number) => Array.from({ length: seg + 1 }, (_, i): Sec => { const t = (i / seg) * Math.PI * 2; return [o.s + Math.cos(t) * (o.width / 2 + g), c + Math.sin(t) * (o.height / 2 + g)]; });
    P.band(ring(0), ring(cw), d, !P.lod);
    return cw;
  }
  if (o.mode === MODE.arched || o.mode === MODE.pointed) {
    const pt = o.mode === MODE.pointed;
    for (let i = 0; i < n; i++) {
      const c = o.s0 + (i + 0.5) * gw, hw = gw / 2 - gp, sp = springOf(hw, o.y0, o.y1, pt), w = n > 1 ? Math.min(cw, 0.12) : cw;
      jambs(c - hw, c + hw, o.y0, sp, w, d);
      if (withHead) P.band(archPath(c, hw, o.y0, o.y1, pt, 0, P.lod ? 4 : 8), archPath(c, hw, o.y0, o.y1, pt, w, P.lod ? 4 : 8), d, !P.lod);
    }
    return cw;
  }
  const a = o.s0 + ins, b = o.s1 - ins, lo = o.y0 - fl, hi = o.y1 + fl;
  jambs(a, b, lo, hi, cw, d);
  if (!P.lod) for (let i = 1; i < n; i++) if (ins > 0) P.box(o.s0 + i * gw - gp, o.s0 + i * gw + gp, lo, hi, 0, d, F | L | R);
  if (withHead && headroom - fl >= 0.05) { const t = Math.min(cw * 1.2, Math.max(0.06, o.above + 0.2), headroom - fl); if (P.lod) P.front(a - cw, b + cw, hi, hi + t, d); else P.box(a - cw, b + cw, hi, hi + t, 0, d); }
  if (opt.closed) { if (P.lod) P.front(a - cw, b + cw, lo - cw, lo, d); else P.box(a - cw, b + cw, lo - cw, lo, 0, d); }
  return cw;
}
function jambs(a: number, b: number, lo: number, hi: number, w: number, d: number) {
  if (P.lod) { P.front(a - w, a, lo, hi, d); P.front(b, b + w, lo, hi, d); return; }
  P.box(a - w, a, lo, hi, 0, d, F | L | R);
  P.box(b, b + w, lo, hi, 0, d, F | L | R);
}
export function casing(k: MassSite, w: Wins, o: CasingOptions = {}) { return eachWin(k, w, (x) => { casingOn(x, o); return true; }); }

export interface SurroundOptions {
    sill?: SillOptions['kind'] | SillOptions | false;
    head?: HeadKind | HeadOptions | false;
    casing?: boolean | number | CasingOptions;
  apron?: boolean;
    shutters?: boolean | Paint;
  color?: Paint;
}
export function surround(k: MassSite, w: Wins, o: SurroundOptions = {}) {
  return eachWin(k, w, (x) => {
    const st = x.wall.style, shaped = x.mode === MODE.arched || x.mode === MODE.pointed || x.mode === MODE.round;
    const wantC = o.casing ?? (isBoard(st.wall.s) || shaped || isGrand(st) && !isBrick(st.wall.s));
    const hd: HeadOptions | null = o.head === false || o.head === 'none' ? null : typeof o.head === 'object' ? { color: o.color, ...o.head } : { kind: o.head, color: o.color };
    let cw = 0;
    if (wantC) {
      const c: CasingOptions = typeof wantC === 'object' ? { color: o.color, ...wantC } : { width: typeof wantC === 'number' ? wantC : undefined, color: o.color, closed: o.sill === false };
      cw = casingOn(x, c, !hd || x.mode === MODE.round);
    }
    if (o.sill !== false && x.mode !== MODE.round) sillOn(x, typeof o.sill === 'object' ? { color: o.color, apron: o.apron, ...o.sill } : { kind: o.sill, color: o.color, apron: o.apron }, cw);
    if (hd) headOn(x, shaped && hd.kind === undefined && cw ? { ...hd, h: Math.max(cw, 0.14) } : hd, cw);
    if (o.shutters && !shaped) shuttersOn(x, cw, o.shutters === true ? undefined : o.shutters);
    return true;
  });
}
function shuttersOn(o: Opening, off: number, c?: Paint) {
  const sw = Math.min(o.width * 0.5, 0.5, Math.min(o.left, o.right) - off - 0.05);
  if (sw < 0.22) return;
  const st = o.wall.style, col = o.win?.shutter || st.doorColor || 0x2f3b33, d = bits(o) & TRIM.shutters ? 0.08 : 0.05;
  P.use(paintOf(c, mk(col, S.louver)));
  for (const a of [o.s0 - off - sw, o.s1 + off]) { if (P.lod) P.front(a, a + sw, o.y0, o.y1, d); else P.box(a, a + sw, o.y0, o.y1, 0, d, F | L | R | T); }
}


const mitre = (e: Edge, next: Edge) => (next.nx * e.tx + next.nz * e.tz) / Math.max(0.35, 1 + e.nx * next.nx + e.nz * next.nz);

const nextTo = new WeakMap<Wall, [Wall, Wall]>();
function neighbours(k: MassSite, w: Wall): [Wall, Wall] {
  const had = nextTo.get(w);
  if (had) return had;
  const ring = k.detail.walls.filter((x) => x.ring === w.ring), n = ring.length;
  for (let i = 0; i < n; i++) nextTo.set(ring[i], [ring[(i + n - 1) % n], ring[(i + 1) % n]]);
  return nextTo.get(w) ?? [ring[n - 2], ring[0]];
}

interface RunOpts { s0?: number; s1?: number;   returns?: number }
function runAlong(k: MassSite, walls: Walls, y0: number, y1: number, o: RunOpts, gaps: (w: Wall) => Span[], sec: readonly Sec[], more?: (a: number, b: number) => void, soft = false) {
  const list = listOf(walls).filter((w) => w && !w.arc), set = new Set(list);
  const spans = new Map<Wall, Span[]>();
  for (const w of list) {
    const cut: Span[] = gaps(w);
    for (const r of w.runs) if (r.hide > y0 + 0.1) cut.push([r.s0, r.s1]);
    for (const b of blocksOn(k, w)) if (b.kind !== 'sign' && over(b.y0, b.y1, y0, y1) && !(b.kind === 'fit' && b.d < 0.2)) cut.push([b.s0, b.s1]);
    const one = list.length === 1;
    spans.set(w, minus(one ? Math.max(0, fin(o.s0, 0)) : 0, one ? Math.min(w.e.len, fin(o.s1, w.e.len)) : w.e.len, cut, 0.4));
  }
  const touches = (w: Wall, end: boolean) => { const l = spans.get(w); return !!l?.length && (end ? l[l.length - 1][1] > w.e.len - 0.01 : l[0][0] < 0.01); };
  let n = 0;
  for (const w of list) {
    const [prev, next] = neighbours(k, w), e = w.e;
    for (const [a, b] of spans.get(w)!) {
      let m0 = 0, m1 = 0, c0 = true, c1 = true;
      const back = fin(o.returns, 0);
      const ends: [Wall, boolean][] = [];
      if (a < 0.01 && prev && prev !== w) {
        const mm = -mitre(e, prev.e);
        if (set.has(prev) && touches(prev, true)) { m0 = mm; c0 = false; }
        else if (mm < 0) { m0 = mm; c0 = false; }
        else if (back > 0 && mm > 0.3 && prev.e.len > back + 0.2 && !set.has(prev)) { m0 = mm; c0 = false; ends.push([prev, true]); }
      }
      if (b > e.len - 0.01 && next && next !== w) {
        const mm = mitre(e, next.e);
        if (set.has(next) && touches(next, false)) { m1 = mm; c1 = false; }
        else if (mm < 0) { m1 = mm; c1 = false; }
        else if (back > 0 && mm > 0.3 && next.e.len > back + 0.2 && !set.has(next)) { m1 = mm; c1 = false; ends.push([next, false]); }
      }
      for (const [nb, atEnd] of ends) {
        if (nb.runs.some((r) => r.hide > y0 + 0.1 && (atEnd ? r.s1 > nb.e.len - 0.01 : r.s0 < 0.01))) { if (atEnd) { m0 = 0; c0 = true; } else { m1 = 0; c1 = true; } continue; }
        P.on(k, nb.e);
        if (atEnd) P.sweep(nb.e.len - back, nb.e.len, sec, true, false, 0, mitre(nb.e, e), soft); else P.sweep(0, back, sec, false, true, -mitre(nb.e, e), 0, soft);
      }
      P.on(k, e);
      P.sweep(a, b, sec, c0, c1, m0, m1, soft);
      more?.(a, b);
      n++;
    }
  }
  return n;
}
const throughGaps = (w: Wall): Span[] => (w.fit ? [...w.fit.crests.filter((g) => g.back > 0).map((g): Span => [g.s0, g.s1]), ...w.fit.crossings, ...w.fit.dormers.filter((g) => g.kind === 'wall').map((g): Span => [g.s0, g.s1])] : []);

export interface CorniceOptions extends RunOpts {
  kind?: 'plain' | 'classic' | 'dentil' | 'modillion' | 'bracket' | 'corbel' | 'modern';
    y?: number;
    h?: number; d?: number;
    pitch?: number;
  color?: Paint;
}
export function cornice(k: MassSite, walls: Walls, o: CorniceOptions = {}): number {
  const list = listOf(walls);
  if (k.col || !list.length) return 0;
  const st = list[0].style, main = k.detail.style, p = palette(st), flat = k.detail.roof.shape === 'flat', lod = level(k);
  const kind = o.kind ?? (isModern(st) ? 'modern' : st.arch === 'classical' ? 'modillion' : st.arch === 'georgian' ? 'dentil' : st.arch === 'storefront' ? 'bracket' : isGrand(st) ? 'classic' : 'plain');
  const gen = main.cornice > 0 ? main.cornice : st.cornice, was = prepared.get(k.model)?.cornice.get(main) ?? 0;
  let d = fin(o.d, kind === 'modern' ? 0.12 : kind === 'corbel' ? 0.18 : kind === 'plain' ? 0.3 : clamp(was || 0.45, 0.35, 0.6));
  let h = fin(o.h, kind === 'modern' ? 0.4 : kind === 'bracket' ? d * 2 : d * 1.6);
  let top = fin(o.y, k.detail.roof.slab ? k.detail.roof.slab.y0 - 0.05 : flat ? k.top + 0.06 : k.mass.y1 - 0.02);
  if (gen > 0 && o.y === undefined) {
    top = (k.detail.roof.slab ? k.detail.roof.slab.y0 - 0.05 : flat ? k.top - 0.25 : k.mass.y1 - 0.05) + 0.03;
    d = Math.max(d, gen + 0.05); h = Math.max(h, gen * 1.5 + 0.08);
  }
  h = Math.min(h, Math.max(0.15, (k.top - k.mass.y0) * 0.4));
  const y = top - h, surf = paintOf(o.color, kind === 'corbel' ? p.wall : kind === 'modern' ? (isMetal(p.trim.s) ? p.trim : mk(p.trim.c, S.metal)) : kind === 'bracket' && st.arch === 'storefront' ? p.wood : isMasonry(st.wall.s) ? p.stone : p.trim);
  const at = (u: number, v: number): Sec => [u * d, y + v * h];
  const wrap = gen > 0 && o.y === undefined, fr = wrap ? Math.max(0.1, gen * 0.3) / d : 0.12;
  let sec: Sec[], bed = 0.55;
  if (lod >= 2) sec = [at(0, 0.3), at(1, 0.6), at(1, 1)];
  else if (lod === 1) sec = kind === 'modern' ? [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] : [at(0, 0), at(Math.max(fr, 0.25), 0.1), at(1, 0.6), at(1, 1), at(0, 1.03)];
  else switch (kind) {
    case 'modern': sec = [at(0, 0), at(0.8, 0), at(1, 0.05), at(1, 1), at(0, 1.04)]; break;
    case 'corbel': sec = [at(0, 0), at(0.33, 0), at(0.33, 0.33), at(0.66, 0.33), at(0.66, 0.66), at(1, 0.66), at(1, 1), at(0, 1.05)]; break;
    case 'plain': sec = [at(0, 0), at(Math.max(fr, 0.2), 0), at(Math.max(fr, 0.2), 0.35), at(0.75, 0.55), at(0.85, 0.6), at(0.85, 0.85), at(1, 0.92), at(1, 1), at(0, 1.05)]; break;
    case 'classic': case 'dentil': case 'modillion': case 'bracket': {
      bed = kind === 'bracket' ? 0.68 : 0.58;
      const f2 = Math.max(fr, 0.14);
      sec = [at(0, 0), at(f2 + 0.06, 0.02), at(f2 + 0.06, 0.08), at(f2, 0.1), at(f2, bed - 0.14), at(f2 + 0.12, bed - 0.04), at(f2 + 0.14, bed), at(0.84, bed), at(0.84, 0.84), at(0.94, 0.9), at(1, 0.96), at(1, 1), at(0, 1.05)];
      break;
    }
    default: { const never: never = kind; void never; return 0; }
  }
  if (wrap && lod === 0) sec = sec.map(([u, v], i): Sec => (i === 0 || i === sec.length - 1 ? [u, v] : [Math.max(u, v > top - gen * 0.4 ? gen + 0.03 : v > top - gen * 0.75 ? gen * 0.65 + 0.03 : 0.12), v]));
  P.on(k, list[0].e).use(surf);
  const total = list.reduce((t, w) => t + w.e.len, 0);
  return runAlong(k, list, y, top, { returns: 0.6, ...o }, (w) => (o.y === undefined ? throughGaps(w) : []), sec, (a, b) => {
    if (lod) return;
    const yb = y + bed * h, f2 = Math.max(fr, 0.14) * d;
    const thin = Math.max(1, total / 60);
    if (kind === 'dentil') {
      const pitch = Math.max(0.16, fin(o.pitch, 0.26)) * thin, t = Math.min(0.12, h * 0.16), hw = Math.min(0.07, pitch * 0.27);
      for (const s of spaced(a + 0.1, b - 0.1, pitch, 160)) P.box(s - hw, s + hw, yb - t, yb, f2, f2 + d * 0.3, F | L | R | B, 0.5);
    } else if (kind === 'modillion') {
      const pitch = Math.max(0.4, fin(o.pitch, 0.65)) * thin, t = Math.min(0.2, h * 0.25);
      for (const s of spaced(a + 0.2, b - 0.2, pitch, 100)) P.sweep(s - 0.08, s + 0.08, [[f2, yb - t], [f2 + d * 0.15, yb - t], [d * 0.78, yb - t * 0.45], [d * 0.78, yb]]);
    } else if (kind === 'bracket') {
      const pitch = Math.max(0.8, fin(o.pitch, 1.6)) * thin, t = h * 0.75;
      for (const s of spaced(a + 0.15, b - 0.15, pitch, 80)) P.sweep(s - 0.07, s + 0.07, [[f2, yb - t], [f2 + 0.06, yb - t], [f2 + d * 0.3, yb - t * 0.4], [d * 0.8, yb - t * 0.15], [d * 0.8, yb]]);
    }
  });
}

export interface CourseOptions extends RunOpts {
    y: number;
  h?: number; d?: number; color?: Paint;
    avoid?: boolean;
}
export function course(k: MassSite, walls: Walls, o: CourseOptions): number {
  const list = listOf(walls);
  if (k.col || k.lod >= 2 || !list.length || !Number.isFinite(o?.y)) return 0;
  const st = list[0].style, p = palette(st), h = fin(o.h, 0.22), d = fin(o.d, 0.08), y0 = o.y - h / 2, y1 = o.y + h / 2;
  P.on(k, list[0].e).use(paintOf(o.color, isMasonry(st.wall.s) ? p.stone : p.trim));
  const sec: Sec[] = level(k) ? [[d, y0], [d, y1]] : ledge(y0, y1 + 0.01, d, Math.min(0.04, Math.max(0, h) * 0.4), 0.06);
  return runAlong(k, list, y0, y1, o, (w) => {
    const cut: Span[] = [];
    if (o.avoid !== false) for (const c of allOpenings(k, w)) if (over(c.y0, c.y1, y0, y1)) cut.push([c.s0 - 0.05, c.s1 + 0.05]);
    return cut;
  }, sec, undefined, !level(k));
}

export interface PilasterOptions {   at: readonly number[]; y0?: number; y1?: number; width?: number; d?: number; kind?: 'plain' | 'classic' | 'brick'; color?: Paint }
function pilasterOn(s: number, y0: number, y1: number, w: number, d: number, kind: 'plain' | 'classic' | 'brick') {
  const h = w / 2;
  if (P.lod) { P.front(s - h, s + h, y0, y1, d); if (d > 0.2) { P.side(s - h, y0, y1, 0, d, -1); P.side(s + h, y0, y1, 0, d, 1); } return; }
  if (kind === 'plain') { P.box(s - h, s + h, y0, y1, 0, d, F | L | R); return; }
  const base = Math.min(0.35, (y1 - y0) * 0.12), cap = Math.min(0.25, (y1 - y0) * 0.08), g = kind === 'brick' ? 0.03 : 0.05;
  P.box(s - h - g, s + h + g, y0, y0 + base, 0, d + g, F | L | R | T);
  P.box(s - h, s + h, y0 + base, y1 - cap, 0, d, F | L | R);
  P.box(s - h - g * 0.6, s + h + g * 0.6, y1 - cap, y1 - cap * 0.45, 0, d + g * 0.6, F | L | R | B);
  P.box(s - h - g * 1.4, s + h + g * 1.4, y1 - cap * 0.45, y1, 0, d + g * 1.4, F | L | R | B);
}
export function pilasters(k: MassSite, w: Wall, o: PilasterOptions): number {
  if (!w || w.arc || k.col || k.lod >= 2 || !o?.at) return 0;
  const st = w.style, p = palette(st), kind = o.kind ?? (isGrand(st) ? 'classic' : 'plain');
  const wd = fin(o.width, 0.45), d = fin(o.d, 0.12), y0 = fin(o.y0, k.mass.y0 + (st.plinthH > 0.15 ? st.plinthH : 0)), y1 = fin(o.y1, k.mass.y1 - (k.detail.style.cornice * 1.5 || 0.3));
  if (!(y1 - y0 > 0.5)) return 0;
  P.on(k, w.e).use(paintOf(o.color, kind === 'brick' ? p.wall : isMasonry(st.wall.s) ? p.stone : p.trim));
  let n = 0;
  for (const s of o.at) {
    const r = { s0: s - wd / 2, s1: s + wd / 2, y0: y0 + 0.1, y1: y1 - 0.1 };
    if (!isFree(k, w, r) || allOpenings(k, w).some((c) => meets(c, r)) || (runAt(w, s)?.hide ?? 0) > y0 + 0.1) continue;
    pilasterOn(s, y0, y1, wd, d, kind); n++;
  }
  return n;
}
export function piers(k: MassSite, w: Wall): number[] {
  const all = windows(k, w);
  if (!all.length) return [];
  const top = all[all.length - 1].y0, row = all.filter((c) => Math.abs(c.y0 - top) < 0.05), out: number[] = [];
  row.forEach((c, i) => {
    const prev = row[i - 1];
    if (!prev) out.push(Math.max(0.25, c.s - c.bay / 2));
    else if (c.s0 - prev.s1 < c.bay * 1.5) out.push((prev.s1 + c.s0) / 2);
    if (i === row.length - 1) out.push(Math.min(w.e.len - 0.25, c.s + c.bay / 2));
  });
  return out;
}

export interface QuoinOptions { end?: 'left' | 'right' | 'both'; y0?: number; y1?: number; long?: number; short?: number; h?: number; color?: Paint }
export function quoins(k: MassSite, w: Wall, o: QuoinOptions = {}): number {
  if (!w || w.arc || k.col || k.lod >= 2) return 0;
  const st = w.style, p = palette(st), [prev, next] = neighbours(k, w);
  const y0 = fin(o.y0, k.mass.y0 + Math.max(0, st.plinthH)), y1 = fin(o.y1, k.mass.y1 - Math.max(0.4, k.detail.style.cornice * 1.5));
  const lg = fin(o.long, 0.6), sh = fin(o.short, 0.35), h = Math.max(fin(o.h, 0.4), (y1 - y0) / 40), d = 0.05;
  P.on(k, w.e).use(paintOf(o.color, p.stone));
  let n = 0;
  for (const right of [false, true]) {
    if ((o.end === 'left' && right) || (o.end === 'right' && !right)) continue;
    const nb = right ? next : prev, mm = right ? mitre(w.e, nb.e) : -mitre(w.e, nb.e);
    if (mm < 0.3 || (runAt(w, right ? w.e.len : 0)?.hide ?? 0) > y0 + 0.1) continue;
    const L0 = w.e.len;
    if (P.lod) { const a = right ? L0 - sh : 0; P.front(a, a + sh, y0, y1, d); n++; continue; }
    for (let y = y0, i = 0; y + h <= y1 + 0.01; y += h, i++) {
      const len = i % 2 ? sh : lg, a = right ? L0 - len : -d, b = right ? L0 + d : len;
      if (!isFree(k, w, { s0: a, s1: b, y0: y, y1: y + h }) || allOpenings(k, w).some((c) => meets(c, { s0: a, s1: b, y0: y, y1: y + h }))) continue;
      P.box(a, b, y, y + h - 0.04, 0, d, F | T | B | (right ? L : R));
    }
    n++;
  }
  return n;
}


interface Eave { s0: number; s1: number; t0: number; t1: number; d: number; yi0: number; yi1: number; yo0: number; yo1: number; rake: boolean; own: boolean }

const eaveCache = new WeakMap<Wall, { want: number | undefined; list: Eave[] }>();
function eavesOver(k: MassSite, w: Wall, want: number | undefined, real = false): Eave[] {
  const had = eaveCache.get(w);
  if (had && (real || had.want === want)) return had.list;
  if (real) return findEaves(k, w, want, true);
  const list = findEaves(k, w, want, false);
  eaveCache.set(w, { want, list });
  return list;
}
function findEaves(k: MassSite, w: Wall, want: number | undefined, real: boolean): Eave[] {
  const R0 = k.detail.roof, e = w.e, out: Eave[] = [];
  if (R0.shape === 'dome' || R0.shape === 'round' || R0.variant === 'conical' || R0.variant === 'sawtooth') return out;
  for (const v of R0.eaves) {
    if (v.inner) continue;
    let A = v.q[0], Bq = v.q[1], C = v.q[2], D = v.q[3];
    const ox = (C[0] + D[0] - A[0] - Bq[0]) / 2, oz = (C[2] + D[2] - A[2] - Bq[2]) / 2, d = ox * e.nx + oz * e.nz;
    if (d < 0.05) continue;
    const lx = C[0] - D[0], lz = C[2] - D[2], ll = Math.sqrt(lx * lx + lz * lz);
    if (d < 0.05 || ll < 0.3 || Math.abs((lx * e.tx + lz * e.tz) / ll) < 0.97) continue;
    if (Math.abs(outOf(e, A[0], A[2])) > 0.3 || Math.abs(outOf(e, Bq[0], Bq[2])) > 0.3) continue;
    if (along(e, A[0], A[2]) > along(e, Bq[0], Bq[2])) { const t = A, u = C; A = Bq; Bq = t; C = D; D = u; }
    const s0 = along(e, A[0], A[2]), s1 = along(e, Bq[0], Bq[2]);
    if (Math.min(s1, e.len) - Math.max(s0, 0) < Math.min(0.5, (s1 - s0) * 0.5)) continue;
    const rake = v.rake || Math.abs(C[1] - D[1]) > 0.05;
    const ev: Eave = { s0, s1, t0: along(e, D[0], D[2]), t1: along(e, C[0], C[2]), d, yi0: A[1], yi1: Bq[1], yo0: D[1], yo1: C[1], rake, own: false };
    if (rake) out.push(ev);
    else for (const [a, b] of minus(s0, s1, throughGaps(w), 0.5)) out.push({ ...ev, s0: a, s1: b, t0: a > s0 ? a : ev.t0, t1: b < s1 ? b : ev.t1 });
  }
  if (out.length || R0.slab || real) return out;
  const d = clamp(fin(want, 0.4), 0.1, 1.2), y = R0.shape === 'flat' ? k.top : R0.eave;
  const gaps = throughGaps(w);
  for (const g of R0.walls) {
    if (g.e.nx * e.nx + g.e.nz * e.nz < 0.95 || Math.abs(outOf(e, g.e.a[0], g.e.a[1])) > 0.4) continue;
    const pts = g.pts.map((q): Sec => [along(e, q[0], q[2]), q[1]]);
    const cs = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
    for (let i = 0; i < pts.length; i++) {
      let a = pts[i], b = pts[(i + 1) % pts.length];
      if (a[0] > b[0]) [a, b] = [b, a];
      const ds = b[0] - a[0];
      if (ds < 0.3 || Math.max(a[1], b[1]) < y + 0.2 || b[1] < y - 0.1 || a[1] + ((b[1] - a[1]) * (cs - a[0])) / ds < cy) continue;
      if (b[0] < 0.2 || a[0] > e.len - 0.2) continue;
      gaps.push([a[0], b[0]]);
      if ((runAt(w, (a[0] + b[0]) / 2)?.hide ?? 0) > y - 0.3) continue;
      out.push({ s0: a[0], s1: b[0], t0: a[0], t1: b[0], d: Math.min(d, 0.35), yi0: a[1], yi1: b[1], yo0: a[1], yo1: b[1], rake: true, own: true });
    }
  }
  for (const r of w.runs) {
    if (r.hide > y - 0.3) continue;
    for (const [a, b] of minus(r.s0, r.s1, gaps, 1)) {
      if (R0.shape !== 'flat') {
        const H = (o: number) => { const [x, z] = pt2(e, (a + b) / 2, o); return R0.heightAt(x, z); };
        const near = H(-0.3), far = H(-1.3);
        if (!(far - near > 0.1) || near - (far - near) * 0.3 > y + 0.3) continue;
      }
      out.push({ s0: a, s1: b, t0: a, t1: b, d, yi0: y, yi1: y, yo0: y - 0.05, yo1: y - 0.05, rake: false, own: true });
    }
  }
  return out;
}

export interface EavesOptions {
    d?: number;
    fascia?: number;
    frieze?: number;
    brackets?: 'none' | 'corbel' | 'knee' | 'rafter' | 'paired';
    pitch?: number;
    rakes?: boolean;
  color?: Paint; soffit?: Paint; bracketColor?: Paint;
}
export function eaves(k: MassSite, walls: Walls, o: EavesOptions = {}): number {
  if (k.col || k.lod >= 2 || minor(k)) return 0;
  let n = 0;
  for (const w of listOf(walls)) {
    if (!w || w.arc) continue;
    const st = w.style, p = palette(st), main = k.detail.style;
    const trim = paintOf(o.color, isHome(main) || main.arch === 'apartment' ? p.wood : p.trim), under = paintOf(o.soffit, mk(shade(trim.c, 0.9)));
    const kind = o.brackets ?? 'none';
    for (const v of eavesOver(k, w, o.d)) {
      if (v.rake && o.rakes === false) continue;
      const low = Math.min(v.yo0, v.yo1) - 0.3;
      if (low < k.mass.y0 + 4 && blocksOn(k, w).some((q) => (q.kind === 'shop' || q.kind === 'lane') && over(q.s0, q.s1, v.s0, v.s1) && q.y1 > low - (q.kind === 'lane' ? 0.2 : 0))) continue;
      P.on(k, w.e);
      const extra = v.own || o.fascia !== undefined || o.soffit !== undefined;
      const fh = v.own ? fin(o.fascia, 0.22) : extra ? Math.max(0.24, fin(o.fascia, 0.26)) : 0.2, lod = P.lod;
      const fo = v.own ? v.d : v.d - 0.01;
      if (v.rake) {
        if (!v.own) {
          if (v.d > 0.15 && !lod) { P.use(trim); const t = 0.05, u = 0.44, l = 0.54; P.quad(v.s0, v.yi0 - l, t, v.s1, v.yi1 - l, t, v.s1, v.yi1 - u, t, v.s0, v.yi0 - u, t, 0, 0, 1); P.quad(v.s0, v.yi0 - l, 0, v.s1, v.yi1 - l, 0, v.s1, v.yi1 - l, t, v.s0, v.yi0 - l, t, 0, -1, 0, 0.6); }
          else if (v.d > 0.15) P.use(trim).quad(v.s0, v.yi0 - 0.54, 0.05, v.s1, v.yi1 - 0.54, 0.05, v.s1, v.yi1 - 0.44, 0.05, v.s0, v.yi0 - 0.44, 0.05, 0, 0, 1);
          n++; continue;
        }
        const drop = fh, top = 0.03, out = v.d;
        P.use(trim).quad(v.t0, v.yo0 - drop, out, v.t1, v.yo1 - drop, out, v.t1, v.yo1 + top, out, v.t0, v.yo0 + top, out, 0, 0, 1);
        if (!lod) {
          P.use(under).quad(v.s0, v.yi0 - drop, 0, v.s1, v.yi1 - drop, 0, v.t1, v.yo1 - drop, out, v.t0, v.yo0 - drop, out, 0, -1, 0, 0.55, 0.8);
          if (v.own) P.use(p.roof).quad(v.s0, v.yi0 + top, 0, v.s1, v.yi1 + top, 0, v.t1, v.yo1 + top, out, v.t0, v.yo0 + top, out, 0, 1, 0);
        }
        n++; continue;
      }
      const yo = v.yo0, yb = yo - fh, a = Math.max(v.s0, 0), b = Math.min(v.s1, w.e.len);
      if (extra) {
        P.use(trim).quad(v.t0, yb, fo, v.t1, yb, fo, v.t1, yo - (v.own ? 0 : 0.12), fo, v.t0, yo - (v.own ? 0 : 0.12), fo, 0, 0, 1, 1, 0.85);
        if (v.own) P.use(p.roof).quad(v.s0, v.yi0 + 0.02, 0, v.s1, v.yi1 + 0.02, 0, v.t1, yo, fo, v.t0, yo, fo, 0, 1, 0);
        P.use(under).quad(v.s0, yb, 0, v.s1, yb, 0, v.t1, yb, fo, v.t0, yb, fo, 0, -1, 0, 0.55, 0.85);
        if (!lod) {
          P.use(trim);
          const ti = v.own ? v.yi0 : yo - 0.12;
          if (v.own || Math.abs(v.t0 - v.s0) < 0.01) P.quad(v.s0, yb, 0, v.t0, yb, fo, v.t0, yo, fo, v.s0, ti, 0, -1, 0, 0);
          if (v.own || Math.abs(v.t1 - v.s1) < 0.01) P.quad(v.s1, yb, 0, v.t1, yb, fo, v.t1, yo, fo, v.s1, ti, 0, 1, 0, 0);
        }
      }
      n++;
      P.use(trim);
      let clear = 1.2;
      for (const c of allOpenings(k, w)) if (over(c.s0, c.s1, a, b) && c.y1 < yb + 0.3) clear = Math.min(clear, yb - c.y1 - 0.05);
      const fr = Math.min(fin(o.frieze, 0.24), clear);
      if (fr > 0.06) for (const [x0, x1] of freeSpans(k, w, yb - fr, yb, { s0: a, s1: b })) P.box(x0, x1, yb - fr, yb, 0, 0.045, lod ? F : F | B, 0.6);
      if (lod || kind === 'none' || fo < 0.2) continue;
      P.use(paintOf(o.bracketColor, trim));
      const pitch = Math.max(0.4, fin(o.pitch, kind === 'rafter' ? 0.6 : kind === 'knee' ? 3 : kind === 'paired' ? 2.4 : 1.2)) * Math.max(1, (b - a) / 30);
      const reach = fo - 0.06;
      for (const c of spaced(a + 0.2, b - 0.2, pitch, 60)) for (const s of kind === 'paired' ? [c - 0.16, c + 0.16] : [c]) {
        const t = kind === 'rafter' ? 0.12 : kind === 'knee' ? Math.min(0.8, reach * 1.2) : clamp(reach, 0.3, 0.6);
        const r = { s0: s - 0.1, s1: s + 0.1, y0: yb - t, y1: yb };
        if (!isFree(k, w, r) || (kind !== 'rafter' && allOpenings(k, w).some((q) => meets(q, r)))) continue;
        if (kind === 'rafter') P.box(s - 0.035, s + 0.035, yb - t, yb, 0, fo - 0.02, F | L | R | B, 0.6);
        else if (kind === 'knee') {
          P.box(s - 0.05, s + 0.05, yb - t, yb, 0, 0.1, F | L | R | B);
          P.box(s - 0.05, s + 0.05, yb - 0.1, yb, 0.1, reach, F | L | R | B);
          P.bar(s, yb - t + 0.12, 0.08, s, yb - 0.08, reach * 0.75, 0.08);
        } else P.sweep(s - 0.06, s + 0.06, [[0, yb - t], [0.08, yb - t], [reach * 0.45, yb - t * 0.4], [reach, yb - 0.1], [reach, yb]]);
      }
    }
  }
  return n;
}


export type RailKind = 'picket' | 'iron' | 'bars' | 'cross' | 'solid' | 'baluster' | 'cable';
export type FloorPt = [number, number, number];

function railOn(A: FloorPt, C: FloorPt, kind: RailKind, h: number, pitch: number, ends = true) {
  const ds = C[0] - A[0], dout = C[2] - A[2], len = Math.hypot(ds, dout);
  if (!(len > 0.25)) return;
  const us = ds / len, uo = dout / len, ns = -uo, no = us;
  const at = (t: number, up: number): FloorPt => [A[0] + ds * t, A[1] + (C[1] - A[1]) * t + up, A[2] + dout * t];
  const strip = (t0: number, t1: number, lo: number, hi: number, both = true, ao = 0.95) => {
    const as = A[0] + ds * t0, ay = A[1] + (C[1] - A[1]) * t0 + lo, ao0 = A[2] + dout * t0;
    const bs = A[0] + ds * t1, by = A[1] + (C[1] - A[1]) * t1 + lo, bo = A[2] + dout * t1;
    P.quad(as, ay, ao0, bs, by, bo, bs, by + hi - lo, bo, as, ay + hi - lo, ao0, ns, 0, no, ao);
    if (both) P.quad(as, ay, ao0, bs, by, bo, bs, by + hi - lo, bo, as, ay + hi - lo, ao0, -ns, 0, -no, ao * 0.85);
  };
  const beam = (up: number, w: number, t: number, under = false) => { const a = at(0, up), b = at(1, up); P.bar(a[0], a[1], a[2], b[0], b[1], b[2], w, t, under); };
  const post = (t: number, w: number, top = h) => { const a = at(t, 0); P.box(a[0] - w / 2, a[0] + w / 2, a[1] - 0.02, a[1] + top, a[2] - w / 2, a[2] + w / 2, SIDES, 0.9); };
  if (P.col) { strip(0, 1, 0, h); return; }
  if (P.lod >= 2) return;
  if (P.lod === 1) {
    if (kind === 'solid' || kind === 'baluster') strip(0, 1, 0, h, true, 0.85);
    else { strip(0, 1, h - 0.1, h); strip(0, 1, 0.1, 0.18); }
    return;
  }
  const posts = Math.max(1, Math.round(len / pitch));
  const pw = kind === 'iron' || kind === 'cable' ? 0.05 : kind === 'baluster' ? 0.24 : 0.09;
  if (kind !== 'solid') for (let i = ends ? 0 : 1; i <= (ends ? posts : posts - 1); i++) post(i / posts, pw, kind === 'baluster' ? h : h + 0.02);
  switch (kind) {
    case 'picket': case 'iron': case 'baluster': {
      const iron = kind === 'iron', stone = kind === 'baluster';
      beam(h - (stone ? 0.07 : 0.03), stone ? 0.26 : iron ? 0.05 : 0.1, stone ? 0.14 : 0.06);
      const lo = iron ? 0.1 : 0.12;
      if (stone) beam(0.07, 0.24, 0.14); else beam(lo, iron ? 0.03 : 0.06, iron ? 0.03 : 0.06);
      const gap = Math.max(stone ? 0.24 : iron ? 0.14 : 0.16, len / 60), n = Math.max(1, Math.round(len / gap)), hw = (stone ? 0.07 : iron ? 0.014 : 0.024) / len;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        if (stone) { const a = at(t, 0), mid = a[1] + h * 0.42; P.shaft(a[0], a[2], a[1] + 0.14, mid, 0.05, 0.075, 5); P.shaft(a[0], a[2], mid, a[1] + h - 0.14, 0.075, 0.04, 5); }
        else strip(t - hw, t + hw, lo, h - 0.05);
      }
      break;
    }
    case 'bars': case 'cable': {
      beam(h - 0.03, 0.09, 0.06);
      const n = kind === 'cable' ? 6 : 3;
      for (let i = 1; i <= n; i++) { const up = (h * i) / (n + 1); if (kind === 'cable') strip(0, 1, up, up + 0.015); else beam(up, 0.04, 0.08); }
      break;
    }
    case 'cross': {
      beam(h - 0.03, 0.1, 0.06); beam(0.12, 0.06, 0.06);
      const n = Math.max(1, Math.round(len / 1.1));
      for (let i = 0; i < n; i++) for (const [u, v] of [[0.14, h - 0.06], [h - 0.06, 0.14]]) {
        const a = at(i / n, u), b = at((i + 1) / n, v);
        P.quad(a[0], a[1] - 0.04, a[2], b[0], b[1] - 0.04, b[2], b[0], b[1] + 0.04, b[2], a[0], a[1] + 0.04, a[2], ns, 0, no);
        P.quad(a[0], a[1] - 0.04, a[2], b[0], b[1] - 0.04, b[2], b[0], b[1] + 0.04, b[2], a[0], a[1] + 0.04, a[2], -ns, 0, -no, 0.85);
      }
      break;
    }
    case 'solid': beam(h / 2, 0.2, h); beam(h, 0.26, 0.06); break;
    default: { const never: never = kind; void never; }
  }
}
const railSurf = (st: Style, kind: RailKind) => { const p = palette(st); return kind === 'iron' || kind === 'cable' ? p.iron : kind === 'baluster' ? p.stone : kind === 'solid' ? p.wall : p.wood; };
const railKind = (st: Style): RailKind => (isHome(st) ? 'picket' : isGrand(st) ? 'baluster' : 'iron');

export interface RailOptions {   path: readonly FloorPt[]; kind?: RailKind; h?: number;   pitch?: number; color?: Paint }
export function railing(k: MassSite, w: Wall, o: RailOptions): number {
  if (!w || w.arc || !o?.path || o.path.length < 2 || (k.lod >= 2 && !k.col)) return 0;
  const kind = o.kind ?? railKind(w.style), h = clamp(fin(o.h, 0.95), 0.3, 2);
  P.on(k, w.e).use(paintOf(o.color, railSurf(w.style, kind)));
  let n = 0;
  for (let i = 1; i < o.path.length; i++) {
    const A = o.path[i - 1], C = o.path[i], len = Math.hypot(C[0] - A[0], C[2] - A[2]);
    if (!(len > 0.25) || !Number.isFinite(A[1] + C[1])) continue;
    const steps0 = Math.min(200, Math.ceil(len / 0.25)), cut: Span[] = [];
    const at = (t: number): FloorPt => [A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t, A[2] + (C[2] - A[2]) * t];
    const lanes = inLane(k, w.e, Math.min(A[0], C[0]) - 0.12, Math.max(A[0], C[0]) + 0.12, Math.min(A[1], C[1]), Math.max(A[1], C[1]) + h, Math.min(A[2], C[2]) - 0.12, Math.max(A[2], C[2]) + 0.12);
    if (lanes || w.taken.length) for (let j = 0; j < steps0; j++) {
      const t = (j + 0.5) / steps0, s = A[0] + (C[0] - A[0]) * t, y = A[1] + (C[1] - A[1]) * t, q = A[2] + (C[2] - A[2]) * t;
      if ((lanes && inLane(k, w.e, s - 0.12, s + 0.12, y, y + h, q - 0.12, q + 0.12)) || (w.taken.length && y < k.mass.y0 + 3.6 && w.taken.some(([a, b]) => s > a && s < b))) cut.push([(j / steps0) * len, ((j + 1) / steps0) * len]);
    }
    for (const [a, b] of minus(0, len, cut, 0.3)) { railOn(at(a / len), at(b / len), kind, h, fin(o.pitch, 2)); n++; }
  }
  return n;
}


function flight(a: number, b: number, o0: number, from: number, top: number, ground: number, n: number, tread: number, foot: number, surf: Surf, riser?: Surf, nosing = false) {
  const r = (top - ground) / n, end = o0 + (n - 1) * tread;
  P.use(surf);
  if (P.col) {
    P.flat(a, b, top, from, o0);
    P.quad(a, top, o0, b, top, o0, b, ground, end + tread, a, ground, end + tread, 0, 1, 0);
    const sec: Sec[] = [[from, foot], [end + tread, foot], [end + tread, ground], [o0, top], [from, top]];
    P.cheek(a, sec, -1); P.cheek(b, sec, 1);
    return end;
  }
  if (P.lod >= 2) {
    P.quad(a, top, from, b, top, from, b, ground, end + tread * 0.5, a, ground, end + tread * 0.5, 0, 1, 0);
    return end;
  }
  if (P.lod === 1 && n > 2) {
    P.flat(a, b, top, from, o0);
    P.quad(a, top, o0, b, top, o0, b, ground + r / 2, end, a, ground + r / 2, end, 0, 1, 0.3);
    P.front(a, b, foot, ground + r / 2, end);
    const sec: Sec[] = [[from, foot], [end, foot], [end, ground + r / 2], [o0, top], [from, top]];
    P.cheek(a, sec, -1); P.cheek(b, sec, 1);
    return end;
  }
  for (let i = 0; i < n; i++) {
    const y = top - i * r, f0 = i ? o0 + (i - 1) * tread : from, f1 = o0 + i * tread;
    P.use(surf).flat(a, b, y, f0, f1, 1, 0.8, 1);
    P.side(a, foot, y, f0, f1, -1, 0.85); P.side(b, foot, y, f0, f1, 1, 0.85);
    const lo = i === n - 1 ? foot : y - r;
    if (nosing && !P.lod && n <= 12) {
      P.front(a, b, y - 0.035, y, f1 + 0.025);
      P.flat(a, b, y, f1, f1 + 0.025);
      P.use(riser ?? dim(surf, 0.9)).front(a, b, lo, y - 0.035, f1, 0.8, 0.6);
    } else P.use(riser ?? dim(surf, 0.93)).front(a, b, lo, y, f1, 0.75, 0.95);
  }
  return end;
}

type OpenKind = 'metal' | 'wood';
const openSurf = (kind: OpenKind, w: Wall): Surf => (kind === 'metal' ? mk(0x6d7276, S.metal) : palette(w).deck);
function openFlight(a: number, b: number, o0: number, from: number, top: number, ground: number, n: number, tread: number, surf: Surf, frame: Surf) {
  const r = (top - ground) / n, end = o0 + (n - 1) * tread;
  if (P.col) {
    P.flat(a, b, top, from, o0);
    P.quad(a, top, o0, b, top, o0, b, ground, end + tread, a, ground, end + tread, 0, 1, 0);
    return end;
  }
  P.use(surf);
  if (P.lod >= 2) { P.quad(a, top, from, b, top, from, b, ground, end + tread * 0.5, a, ground, end + tread * 0.5, 0, 1, 0); return end; }
  const t = 0.05;
  if (o0 - from > 0.05) {
    P.box(a, b, top - 0.12, top, from, o0, P.lod ? F | L | R | T : F | L | R | T | B, 0.85);
    P.use(frame);
    for (const s of [a + 0.06, b - 0.06]) P.box(s - 0.04, s + 0.04, ground - 0.3, top - 0.12, o0 - 0.1, o0 - 0.02, P.lod ? F | L | R : SIDES, 0.9);
  }
  P.use(surf);
  if (P.lod) P.quad(a, top - r * 0.5, o0, b, top - r * 0.5, o0, b, ground + r * 0.5, end, a, ground + r * 0.5, end, 0, 1, 0.3);
  else for (let i = 1; i < n; i++) { const y = top - i * r; P.box(a, b, y - t, y, o0 + (i - 1) * tread, o0 + i * tread, F | T, 0.8); }
  P.use(frame);
  for (const s of [a + 0.03, b - 0.03]) {
    if (P.lod) { const q = (dir: number) => P.quad(s, top - 0.2, o0, s, ground - 0.1, end, s, ground + 0.08, end, s, top, o0, dir, 0, 0); q(s < (a + b) / 2 ? -1 : 1); }
    else P.bar(s, top - 0.1, o0, s, ground + 0.02, end + 0.05, 0.06, 0.2);
  }
  return end;
}

export interface StepsOptions {
  s0: number; s1: number;
    top: number;
    ground?: number;
    out?: number; landing?: number;
  tread?: number;
  rails?: 'both' | 'left' | 'right' | 'none'; rail?: RailKind; railColor?: Paint;
    cheeks?: boolean;
    nosing?: boolean;
    open?: OpenKind;
  color?: Paint;
}
export interface Flight { s0: number; s1: number; top: number; landing: number; end: number }

function lowest(k: MassSite, e: Edge, a: number, b: number, o: number) {
  const x = e.a[0] + e.nx * o, z = e.a[1] + e.nz * o, c = (a + b) / 2;
  return Math.min(k.groundY(x + e.tx * a, z + e.tz * a), k.groundY(x + e.tx * c, z + e.tz * c), k.groundY(x + e.tx * b, z + e.tz * b));
}
function flanks(w: Wall, a: number, b: number, from: number, o0: number, end: number, top: number, ground: number, foot: number, o: { rails?: StepsOptions['rails']; rail?: RailKind; railColor?: Paint; cheeks?: boolean }, surf: Surf, dflt: boolean) {
  const st = w.style, p = palette(st);
  const kind = o.rail ?? (isGrand(st) ? 'iron' : railKind(st));
  const which = o.rails ?? (dflt && top - ground > 0.55 ? 'both' : 'none');
  for (const sg of [-1, 1]) {
    const edge = sg < 0 ? a : b;
    const x = edge - sg * 0.08;
    if (o.cheeks && !P.col && P.lod < 2) {
      const c0 = sg < 0 ? a - 0.35 : b, c1 = c0 + 0.35, up = 0.35, endc = end + 0.1, low = ground + up + 0.15, high = top + up;
      const body = isMasonry(st.wall.s) ? p.wall : p.steps, cap = isMasonry(st.wall.s) ? p.stone : surf;
      const sec: Sec[] = [[from, foot], [endc, foot], [endc, low], [o0, high], [from, high]];
      P.use(body);
      P.cheek(c0, sec, -1, 0.85); P.cheek(c1, sec, 1, 0.85);
      P.front(c0, c1, foot, low, endc);
      const x0 = c0 - 0.03, x1 = c1 + 0.03, t = 0.08;
      P.use(cap);
      P.flat(x0, x1, high + t, from, o0);
      P.quad(x0, high + t, o0, x1, high + t, o0, x1, low + t, endc + 0.03, x0, low + t, endc + 0.03, 0, 1, 0.3);
      if (!P.lod) {
        P.box(x0, x1, high, high + t, from, o0, L | R, 0.9);
        for (const [x, dir] of [[x0, -1], [x1, 1]]) P.quad(x, high, o0, x, low, endc + 0.03, x, low + t, endc + 0.03, x, high + t, o0, dir, 0, 0, 0.9);
        P.front(x0, x1, low, low + t, endc + 0.03);
      }
    }
    if (which === 'none' || (which === 'left' && sg > 0) || (which === 'right' && sg < 0)) continue;
    P.use(paintOf(o.railColor, railSurf(st, kind)));
    if (o0 - from > 0.5) railOn([x, top, Math.max(from, 0) + 0.1], [x, top, o0], kind, 0.9, 3, false);
    railOn([x, top, o0], [x, ground + 0.17, Math.max(o0 + 0.3, end)], kind, 0.9, 3, true);
  }
}

function openStairs(w: Wall, a: number, b: number, o0: number, from: number, top: number, ground: number, n: number, tread: number, kind: OpenKind, o: { rails?: StepsOptions['rails']; rail?: RailKind; railColor?: Paint; color?: Paint }) {
  const surf = paintOf(o.color, openSurf(kind, w)), frame = dim(surf, 0.85);
  const end = openFlight(a, b, o0, from, top, ground, n, tread, surf, frame);
  const rail = o.rail ?? (kind === 'metal' ? 'iron' : 'picket');
  flanks(w, a, b, from, o0, end, top, ground, ground, { rails: o.rails ?? (top - ground > 0.4 ? 'both' : 'none'), rail, railColor: o.railColor ?? (kind === 'metal' ? frame : undefined) }, surf, true);
  return end;
}

export function steps(k: MassSite, w: Wall, o: StepsOptions): Flight | null {
  if (!w || w.arc || !o || !(o.s1 - o.s0 > 0.5) || !Number.isFinite(o.top)) return null;
  const from = fin(o.out, 0), o0 = from + Math.max(0, fin(o.landing, 0.6)), tread = clamp(fin(o.tread, 0.3), 0.22, 0.6);
  const guess = Number.isFinite(o.ground) ? o.ground! : lowest(k, w.e, o.s0, o.s1, o0 + 1);
  const rise = o.top - guess;
  if (!(rise >= 0.08) || rise > 5) return null;
  const n = Math.ceil(rise / 0.18), end = o0 + (n - 1) * tread;
  if (w.taken.some(([a, b]) => over(a, b, o.s0, o.s1)) || filled(k.model, k.mass, w.e, (o.s0 + o.s1) / 2, o.top, end)) return null;
  const surf = paintOf(o.color, palette(w).steps), foot = Math.max(Math.min(guess, lowest(k, w.e, o.s0, o.s1, end)) - 0.5, k.model.base - 5.5);
  P.on(k, w.e);
  if (o.open) { openStairs(w, o.s0, o.s1, o0, from, o.top, guess, n, tread, o.open, o); return { s0: o.s0, s1: o.s1, top: o.top, landing: o0, end }; }
  flight(o.s0, o.s1, o0, from, o.top, guess, n, tread, foot, surf, undefined, o.nosing);
  flanks(w, o.s0, o.s1, from, o0, end, o.top, guess, foot, o, surf, true);
  return { s0: o.s0, s1: o.s1, top: o.top, landing: o0, end };
}

function dressable(k: MassSite, d: Door | undefined | null): d is Door {
  if (!d || !d.wall || d.wall.arc || d.kind === 'garage' || d.leaf === 'open' || d.leaf === 'overhead' || d.src?.treatment === 'revolving') return false;
  if (d.wall.taken.some(([a, b]) => over(a, b, d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3))) return false;
  return !blocksOn(k, d.wall).some((b) => b.kind === 'shop' && over(b.s0, b.s1, d.s - d.w / 2, d.s + d.w / 2) && b.y0 < d.ground + d.rise + d.h);
}
const terraced = (k: MassSite, d: Door) => !stepless.has(d) && onDeck(k.model, d);
const onDeck = (m: Model, d: Door) => {
  const [x, z] = pt2(d.wall.e, d.s, 1), y = d.ground + d.rise;
  return !!m.terraces?.some((t) => { const dx = x - t.at[0], dz = z - t.at[1]; return Math.abs(dx * t.tx + dz * t.tz) < t.hw && Math.abs(-dx * t.tz + dz * t.tx) < t.hd + 0.5 && (t.top === undefined || Math.abs(t.top - y) < 0.6); });
};
const aheads = new WeakMap<Door, number>();
function ahead(k: MassSite, d: Door) {
  const had = aheads.get(d);
  if (had !== undefined) return had;
  const p = prepared.get(k.model), f = p?.free.get(d);
  let free: number;
  if (f) free = f.v ??= measure(p!.city, k.model, d.wall.e, f.s) - f.seat;
  else { const r = runAt(d.wall, d.s); free = Math.min(8, r && r.clear < 20 ? r.clear : 8); }
  for (let t = 0.5; t < free; t += 0.5) if (filled(k.model, k.mass, d.wall.e, d.s, d.ground + d.rise + 1, t + (d.seat ?? 0))) { free = t - 0.5; break; }
  aheads.set(d, free);
  return free;
}
function sideRoom(k: MassSite, d: Door, y0: number, y1: number, deep: boolean): Span {
  const w = d.wall, r = runAt(w, d.s), ends = d.room;
  let a = Math.max(r?.s0 ?? 0, ends?.[0] ?? 0), b = Math.min(r?.s1 ?? w.e.len, ends?.[1] ?? w.e.len);
  for (const q of blocksOn(k, w)) {
    if (q.door === d || !over(q.y0, q.y1, y0, y1)) continue;
    if (!deep && (q.kind === 'sign' || (q.kind === 'fit' && q.door))) continue;
    if (q.kind === 'sign') continue;
    if ((q.s0 + q.s1) / 2 < d.s) a = Math.max(a, Math.min(d.s - d.w / 2, q.s1 + 0.1)); else b = Math.min(b, Math.max(d.s + d.w / 2, q.s0 - 0.1));
  }
  return [a, b];
}

export interface StoopOptions { width?: number; landing?: number; rails?: StepsOptions['rails']; rail?: RailKind; railColor?: Paint; cheeks?: boolean; nosing?: boolean;   open?: OpenKind;   replaceRails?: boolean; color?: Paint }
export function stoop(k: MassSite, d: Door | undefined | null, o: StoopOptions = {}): Flight | null {
  if (!dressable(k, d) || d.rise < 0.08 || d.kind === 'store' || d.kind === 'porch' || d.kind === 'portico' || d.kind === 'vestibule' || terraced(k, d)) return null;
  if (stepless.has(d)) {
    const y = d.ground + d.rise, [lo, hi] = sideRoom(k, d, d.ground, y + 1, true), n = Math.ceil(d.rise / 0.18), tread = 0.3, hw = Math.max(d.w / 2 + 0.1, fin(o.width, d.w + 0.5) / 2);
    const a = Math.min(d.s - d.w / 2, Math.max(lo, d.s - hw)), b = Math.max(d.s + d.w / 2, Math.min(hi, d.s + hw));
    const land = Math.max(0.4, Math.min(fin(o.landing, 1.1), ahead(k, d) - (n - 1) * tread - 0.2));
    P.on(k, d.wall.e);
    let end: number;
    if (o.open) end = openStairs(d.wall, a, b, land, 0, y, d.ground, n, tread, o.open, o);
    else {
      const surf = paintOf(o.color, palette(d.wall).steps), foot = Math.max(Math.min(d.ground, lowest(k, d.wall.e, a, b, land + n * tread)) - 0.6, k.model.base - 5.5);
      end = flight(a, b, land, 0, y, d.ground, n, tread, foot, surf, undefined, o.nosing);
      flanks(d.wall, a, b, 0, land, end, y, d.ground, foot, o, surf, true);
    }
    return { s0: a, s1: b, top: y, landing: land, end };
  }
  const w = d.wall, seat = d.seat ?? 0, y = d.ground + d.rise, [gw, gl] = genSteps(d);
  const n = Math.ceil(d.rise / 0.17), tread = 0.32, run = (n - 1) * tread;
  const [lo, hi] = sideRoom(k, d, d.ground, y + 1, true);
  const want = Math.max(gw + 0.06, fin(o.width, d.w + 1.3) / 2);
  const a = Math.min(d.s - gw - 0.04, Math.max(lo, d.s - want)), b = Math.max(d.s + gw + 0.04, Math.min(hi, d.s + want));
  const land = Math.max(gl + 0.04, Math.min(fin(o.landing, gl + 0.2), ahead(k, d) - run - 0.3));
  const surf = paintOf(o.color, palette(w).steps), foot = Math.max(Math.min(d.ground, lowest(k, w.e, a, b, seat + land + run)) - 0.6, k.model.base - 5.5);
  const top = y + 0.015;
  P.on(k, w.e, seat);
  const end = flight(a, b, land, 0, top, d.ground + 0.015, n, tread, foot, surf, undefined, o.nosing);
  const cheeks = !!o.cheeks && !d.ramp && a - 0.35 >= lo - 0.1 && b + 0.35 <= hi + 0.1;
  const swap = o.replaceRails ?? (!!o.rails && o.rails !== 'none' && (d.s - gw - a > 0.2 || b - d.s - gw > 0.2));
  if (swap && !k.lod && n >= 4 && gw < 4) fold(k, w.e, { s0: d.s - gw, s1: d.s + gw, y0: d.ground, y1: y + 1 }, seat, seat + gl + run + 0.1, (c, i) => c[i + 3] === S.metal && Math.abs(c[i] - 0x2e) < 12 && Math.abs(c[i + 2] - 0x33) < 12);
  flanks(w, a, b, 0, land, end, top, d.ground, foot, { ...o, cheeks, rails: d.ramp ? 'none' : o.rails }, surf, n === 3);
  return { s0: a, s1: b, top, landing: land, end };
}


function ceilingOver(k: MassSite, d: Door, a: number, b: number, windowsToo = true) {
  const head0 = d.ground + d.rise + d.h;
  let lim = k.detail.roof.shape === 'flat' ? k.top - 0.25 : k.mass.y1 - 0.3;
  if (k.detail.style.cornice > 0) lim = Math.min(lim, (k.detail.roof.shape === 'flat' ? k.top - 0.25 : k.mass.y1) - k.detail.style.cornice * 1.5 - 0.05);
  if (windowsToo) for (const c of allOpenings(k, d.wall)) if (c.y0 > head0 - 0.1 && over(c.s0, c.s1, a, b) && Math.abs(c.o - (d.seat ?? 0)) < 0.3) lim = Math.min(lim, c.y0 - 0.18);
  for (const q of blocksOn(k, d.wall)) if (q.door !== d && q.y0 > head0 - 0.1 && over(q.s0, q.s1, a, b) && q.kind !== 'sign') lim = Math.min(lim, q.y0 - 0.05);
  return lim;
}
function jambRoom(k: MassSite, d: Door): number {
  const y = d.ground + d.rise, [lo, hi] = sideRoom(k, d, y, y + d.h, false);
  let a = lo, b = hi;
  for (const c of allOpenings(k, d.wall)) {
    if (!over(c.y0, c.y1, y, y + d.h) || Math.abs(c.o - (d.seat ?? 0)) > 0.3 || !isSingle(c.win)) continue;
    if (c.s < d.s) a = Math.max(a, c.s1 + 0.12); else b = Math.min(b, c.s0 - 0.12);
  }
  return Math.max(0, Math.min(d.s - a, b - d.s) - d.w / 2);
}
interface Face extends Rect { d: number; bg: number }
function outside(k: MassSite) {
  const b = k.model.box;
  return { x0: b.minX - 15, x1: b.maxX + 15, z0: b.minZ - 15, z1: b.maxZ + 15 };
}
const STRAY = 4000;
function fold(k: MassSite, e: Edge, r: Rect, o0: number, o1: number, ok: (c: Uint8Array, i: number) => boolean, end = spend(k).from) {
  if (k.col || k.lod > 1) return;
  const m = k.m, f = m.f, idx = m.idx, [cx, cz] = pt2(e, (r.s0 + r.s1) / 2, (o0 + o1) / 2), rad = Math.hypot(r.s1 - r.s0, o1 - o0) / 2 + 0.05;
  const B0 = outside(k);
  for (let i = end - 3, gone = 0, hit = -1; i >= 0 && gone < STRAY && (hit < 0 || hit - i < 3000); i -= 3) {
    const v0 = idx[i], q = v0 * 10;
    if (f[q] < B0.x0 || f[q] > B0.x1 || f[q + 2] < B0.z0 || f[q + 2] > B0.z1) { gone++; continue; }
    gone = 0;
    if (f[q + 1] < r.y0 || f[q + 1] > r.y1 || Math.abs(f[q] - cx) > rad || Math.abs(f[q + 2] - cz) > rad || f[q + 9] !== 0 || !ok(m.c, v0 * 4)) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = idx[i + j] * 10, s = along(e, f[v], f[v + 2]), o = outOf(e, f[v], f[v + 2]);
      inside = s > r.s0 && s < r.s1 && o > o0 && o < o1 && f[v + 1] > r.y0 && f[v + 1] < r.y1;
    }
    if (inside) { idx[i + 1] = idx[i + 2] = v0; hit = i; }
  }
}
function dropBoard(k: MassSite, e: Edge, s: number, y: number, o: number, hw: number, hh: number, bg: number) {
  const m = k.m, f = m.f, c = m.c, R8 = (bg >> 16) & 255, G8 = (bg >> 8) & 255, B8 = bg & 255;
  const near = (v: number, t: number) => Math.abs(v - t) < 40, B0 = outside(k);
  for (let i = m.ni - 3, gone = 0; i >= 0 && gone < STRAY; i -= 3) {
    const v0 = m.idx[i], p = v0 * 10;
    if (f[p] < B0.x0 || f[p] > B0.x1 || f[p + 2] < B0.z0 || f[p + 2] > B0.z1) { gone++; continue; }
    gone = 0;
    if (c[v0 * 4 + 3] !== S.plain || !near(c[v0 * 4], R8) || !near(c[v0 * 4 + 1], G8) || !near(c[v0 * 4 + 2], B8)) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const q = m.idx[i + j] * 10, x = f[q], z = f[q + 2], oo = outOf(e, x, z);
      inside = Math.abs(f[q + 1] - y) < hh + 0.06 && oo > o - 0.45 && oo < o + 0.01 && Math.abs(along(e, x, z) - s) < hw + 0.06 && f[q + 9] === 0;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = v0;
  }
}
const signRects = new WeakMap<MassSite, Map<Wall, Rect[]>>();
function signsOn(k: MassSite, w: Wall): Rect[] {
  let per = signRects.get(k);
  if (!per) signRects.set(k, (per = new Map()));
  const had = per.get(w);
  if (had) return had;
  const out: Rect[] = [], e = w.e;
  per.set(w, out);
  if (k.signs) for (const g of k.signs) {
    if (g.nx * e.nx + g.nz * e.nz < 0.9 || Math.abs(outOf(e, g.p[0], g.p[2])) > 0.6) continue;
    const s = along(e, g.p[0], g.p[2]);
    out.push({ s0: s - g.w / 2, s1: s + g.w / 2, y0: g.p[1] - g.h / 2, y1: g.p[1] + g.h / 2 });
  }
  return out;
}
function liftSigns(k: MassSite, d: Door, r: Rect, depth: number, face?: Face) {
  if (k.col || k.lod || !k.signs?.length) return;
  const w = d.wall, e = w.e, seat = d.seat ?? 0;
  signRects.delete(k);
  const recorded = Array.isArray(k.model.b.signs) && k.model.b.signs.length > 0;
  for (let i = k.signs.length - 1; i >= 0; i--) {
    const g = k.signs[i];
    if (g.nx * e.nx + g.nz * e.nz < 0.9) continue;
    const s = along(e, g.p[0], g.p[2]), o = outOf(e, g.p[0], g.p[2]) - seat;
    const here = { s0: s - g.w / 2, s1: s + g.w / 2, y0: g.p[1] - g.h / 2, y1: g.p[1] + g.h / 2 };
    if (o > depth + 0.02 || o < -0.2) continue;
    const beside = Math.abs(s - d.s) < 6 && Math.abs(s - d.s) > d.w / 2;
    const sunk = beside && w.runs.some((q) => q.hide > here.y0 && over(q.s0, q.s1, here.s0 + 0.1, here.s1 - 0.1));
    const crowds = sunk || (beside && allOpenings(k, w).some((c) => meets(here, { s0: c.s0 - 0.2, s1: c.s1 + 0.2, y0: c.y0 - 0.2, y1: c.y1 + 0.2 })));
    if (!crowds && !meets(r, here)) continue;
    const old = { s, y: g.p[1], o: o + seat, hw: g.w / 2, hh: g.h / 2, bg: g.bg };
    const letters = (g as { bare?: { depth: number } }).bare;
    const drop = () => { if (!letters) dropBoard(k, e, old.s, old.y, old.o, old.hw, old.hh, old.bg); };
    const put = (cs: number, cy: number, co: number, gw: number, gh: number, back: boolean) => {
      drop();
      if (letters) { co = back ? 0.03 + letters.depth : co + letters.depth; back = false; }
      const [x, z] = pt2(e, cs, seat + co);
      g.p = [x, cy, z]; g.w = gw; g.h = gh;
      if (back) P.on(k, e, seat).use(mk(g.bg)).box(cs - gw / 2 - 0.03, cs + gw / 2 + 0.03, cy - gh / 2 - 0.03, cy + gh / 2 + 0.03, 0, co - 0.01);
    };
    const need = (g.lines?.length ? Math.max(...g.lines.map((l) => l.length)) : g.text.length) * 0.1;
    const bare = (cs: number, cy: number, gw: number, gh: number) => {
      const q = { s0: cs - gw / 2 - 0.1, s1: cs + gw / 2 + 0.1, y0: cy - gh / 2 - 0.1, y1: cy + gh / 2 + 0.1 };
      return q.s0 > 0.1 && q.s1 < e.len - 0.1 && q.y1 < k.mass.y1 - 0.1 - k.detail.style.cornice * 1.5
        && !allOpenings(k, w).some((c) => meets(q, { s0: c.s0 - 0.15, s1: c.s1 + 0.15, y0: c.y0 - 0.2, y1: c.y1 + 0.3 }))
        && !blocksOn(k, w).some((b) => b.door !== d && meets(b, q))
        && !(sunk && w.runs.some((u) => u.hide > q.y0 && over(u.s0, u.s1, q.s0, q.s1)));
    };
    if (face && face.y1 - face.y0 >= 0.26 && face.s1 - face.s0 >= Math.max(1.2, need * 0.8)) {
      const gh = Math.min(g.h, face.y1 - face.y0 - 0.04), gw = Math.min(g.w, face.s1 - face.s0 - 0.1);
      g.bg = face.bg; g.fg = lum(face.bg) > 0.5 ? 0x2a2622 : 0xf0f0f0;
      put((face.s0 + face.s1) / 2, (face.y0 + face.y1) / 2, face.d + 0.015, gw, gh, false);
      continue;
    }
    let done = false;
    for (const [gw, gh] of [[g.w, g.h], [Math.max(need * 1.2, g.w * 0.7), Math.max(0.32, g.h * 0.7)], [Math.max(1.4, need), 0.32]]) {
      const cy = r.y1 + 0.15 + gh / 2;
      if (bare(d.s, cy, gw, gh)) { put(d.s, cy, 0.13, gw, gh, true); done = true; break; }
    }
    if (!done) for (const [gw, gh] of [[Math.min(g.w, 1.8), Math.min(g.h, 0.6)], [1.2, 0.45]]) {
      if (gw < need * 0.5) continue;
      search: for (const off of [0.3, 0.8, 1.5, 2.5]) for (const sg of [-1, 1]) {
        const cs = sg < 0 ? r.s0 - off - gw / 2 : r.s1 + off + gw / 2, cy = d.ground + d.rise + 1.6;
        if (bare(cs, cy, gw, gh)) { put(cs, cy, 0.13, gw, gh, true); done = true; break search; }
      }
      if (done) break;
    }
    if (done) continue;
    if (!sunk && !meets(r, here)) continue;
    if (sunk && recorded && !meets(r, here)) continue;
    if (!recorded) { drop(); k.signs.splice(i, 1); } else put(s, g.p[1], depth + 0.03, g.w, g.h, true);
  }
}
function dropLamp(k: MassSite, d: Door) {
  if (k.col || k.lod || (d.kind !== 'flush' && d.kind !== 'stoop')) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8, seat = d.seat ?? 0;
  const [cx, cz] = pt2(e, s, seat + 0.12);
  const B0 = outside(k);
  for (let i = m.ni - 3, gone = 0, hit = -1; i >= 0 && gone < STRAY && (hit < 0 || hit - i < 300); i -= 3) {
    const q = m.idx[i] * 10;
    if (f[q] < B0.x0 || f[q] > B0.x1 || f[q + 2] < B0.z0 || f[q + 2] > B0.z1) { gone++; continue; }
    gone = 0;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf !== S.lamp && sf !== S.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, oo = outOf(e, f[v], f[v + 2]) - seat;
      inside = Math.abs(along(e, f[v], f[v + 2]) - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && oo > -0.03 && oo < 0.28;
    }
    if (inside) { m.idx[i + 1] = m.idx[i + 2] = m.idx[i]; hit = i; }
  }
}
function dropLamps(k: MassSite, d: Door) {
  if (k.col || k.lod || d.wall.arc) return;
  const h = d.w / 2, y = d.ground + d.rise;
  let at: Span[];
  switch (d.kind) {
    case 'flush': case 'stoop': at = [[h + 0.45, 1.8]]; break;
    case 'porch': at = [[h + 0.4, 1.8]]; break;
    case 'surround': at = [[-h - 0.85, 2], [h + 0.85, 2]]; break;
    case 'arch': at = [[-h - 0.9, 2.1], [h + 0.9, 2.1]]; break;
    case 'portico': at = [[-h - 0.7, 2.2], [h + 0.7, 2.2]]; break;
    default: return;
  }
  const seat = d.seat ?? 0;
  for (const [u, v] of at) fold(k, d.wall.e, { s0: d.s + u - 0.12, s1: d.s + u + 0.12, y0: y + v - 0.03, y1: y + v + 0.39 }, seat - 0.03, seat + 0.28, (c, i) => c[i + 3] === S.lamp || c[i + 3] === S.metal, k.m.ni);
}
function lampOn(s: number, y: number, o: number) {
  P.use(IRON).box(s - 0.1, s + 0.1, y + 0.3, y + 0.36, o, o + 0.24, F | L | R | T | B);
  P.use(mk(0xffc98a, S.lamp)).box(s - 0.08, s + 0.08, y, y + 0.3, o + 0.04, o + 0.2, F | L | R | B, 1);
}

export interface TransomOptions { kind?: 'rect' | 'fan'; h?: number;   lights?: number; color?: Paint; glass?: Paint }
function transomOn(a: number, b: number, y: number, h: number, kind: 'rect' | 'fan', lights: number, frame: Surf, glass: Surf, d: number) {
  const c = (a + b) / 2, hw = (b - a) / 2, g = 0.12;
  if (kind === 'fan') {
    const seg = P.lod ? 4 : 8, arc = (grow: number) => Array.from({ length: seg + 1 }, (_, i): Sec => { const t = (i / seg) * Math.PI; return [c + Math.cos(t) * (hw + grow), y + Math.sin(t) * (h + grow)]; });
    P.use(glass).poly(arc(0), g, 0.8);
    P.use(frame);
    if (!P.lod) {
      for (let i = 1; i < 5; i++) { const t = (i / 5) * Math.PI; P.bar(c, y, g + 0.02, c + Math.cos(t) * hw, y + Math.sin(t) * h, g + 0.02, 0.035, 0.035, false); }
      P.box(a, b, y, y + 0.12, 0, d, F | T | B);
    }
    return;
  }
  P.use(glass).front(a, b, y, y + h, g, 0.9, 0.6);
  if (P.lod) return;
  P.use(frame).box(a, b, y, y + 0.13, 0, d, F | T | B);
  for (let i = 1; i < lights; i++) { const s = a + ((b - a) * i) / lights; P.box(s - 0.025, s + 0.025, y + 0.13, y + h, g, g + 0.04, F | L | R); }
}
export function transom(k: MassSite, d: Door | undefined | null, o: TransomOptions = {}): number | null {
  if (!dressable(k, d) || k.col || k.lod >= 2 || d.kind === 'surround' || d.kind === 'arch' || covered(d)) return null;
  const y = d.ground + d.rise + d.h, a = d.s - d.w / 2, b = d.s + d.w / 2, kind = o.kind ?? 'rect';
  const h = Math.min(fin(o.h, kind === 'fan' ? d.w / 2 : 0.5), ceilingOver(k, d, a, b) - y - 0.12);
  if (h < 0.3) return null;
  const frame = paintOf(o.color, palette(d.wall).trim);
  P.on(k, d.wall.e, d.seat ?? 0);
  transomOn(a, b, y, h, kind, fin(o.lights, Math.max(2, Math.round(d.w / 0.45))), frame, paintOf(o.glass, GLASS), 0.2);
  P.use(frame);
  if (kind === 'fan') {
    const seg = P.lod ? 4 : 8, arc = (g: number) => Array.from({ length: seg + 1 }, (_, i): Sec => { const t = (i / seg) * Math.PI; return [d.s + Math.cos(t) * (d.w / 2 + g), y + Math.sin(t) * (h + g)]; });
    P.band(arc(0), arc(0.14), 0.21, !P.lod);
  } else {
    jambs(a, b, y, y + h, 0.13, 0.21);
    if (P.lod) P.front(a - 0.13, b + 0.13, y + h, y + h + 0.12, 0.21); else P.box(a - 0.13, b + 0.13, y + h, y + h + 0.12, 0, 0.21);
  }
  return y + h;
}

export interface EntranceOptions {
  kind?: 'casing' | 'pilaster' | 'column' | 'arch' | 'pointed' | 'modern';
    head?: 'cornice' | 'pediment' | 'plain' | 'none';
    transom?: boolean | 'rect' | 'fan' | number;
    sidelights?: boolean | number;
    width?: number; d?: number;
    lamp?: boolean;
  color?: Paint;
}
export function entrance(k: MassSite, d: Door | undefined | null, o: EntranceOptions = {}): number | null {
  const dark = !!d && (o.lamp === false || lampless.has(d));
  if (d && o.lamp === false && d.wall) dropLamps(k, d);
  if (!dressable(k, d) || d.kind === 'surround' || d.kind === 'arch' || d.kind === 'vestibule' || d.kind === 'recess' || d.kind === 'store') return null;
  const w = d.wall, st = w.style, p = palette(st), y = d.ground + d.rise, top0 = y + d.h;
  let kind = o.kind ?? (st.arch === 'gothic' ? 'pointed' : isGrand(st) ? 'pilaster' : isModern(st) ? 'modern' : isHome(st) ? 'casing' : 'pilaster');
  let free = jambRoom(k, d);
  if (free < 0.13) return null;
  const sl = o.sidelights && kind !== 'arch' && kind !== 'pointed' ? Math.min(typeof o.sidelights === 'number' ? o.sidelights : 0.4, free - 0.3) : 0;
  const side = sl >= 0.25 ? sl : 0;
  free -= side;
  const a = d.s - d.w / 2 - side, b = d.s + d.w / 2 + side;
  const jw = clamp(Math.min(fin(o.width, kind === 'casing' ? 0.18 : kind === 'modern' ? 0.2 : kind === 'column' ? 0.4 : 0.34), free), 0.13, 1);
  const dep = clamp(fin(o.d, kind === 'casing' ? 0.21 : kind === 'column' ? 0.5 : kind === 'modern' ? 0.35 : 0.28), 0.2, 0.8);
  const lim = covered(d) ? top0 + 0.12 : ceilingOver(k, d, a - jw, b + jw), avail = lim - top0;
  const surf = paintOf(o.color, kind === 'modern' ? mk(shade(p.trim.c, 0.6), S.metal) : kind === 'casing' || isHome(st) ? p.wood : isMasonry(st.wall.s) ? p.stone : p.trim);
  const arched = kind === 'arch' || kind === 'pointed';
  if (arched && avail < d.w / 2 * (kind === 'pointed' ? 1.3 : 0.8) + jw * 0.8) kind = 'pilaster';
  P.on(k, w.e, d.seat ?? 0).use(surf);
  const lod = P.lod;

  if (kind === 'arch' || kind === 'pointed') {
    const pt = kind === 'pointed', hw = d.w / 2, rise = Math.min(pt ? hw * 1.5 : hw, avail - jw), crown = top0 + rise;
    if (k.col) return crown + jw;
    const lo = crown - Math.max(rise / 0.45, hw * 3.2);
    const path = (g: number, seg: number): Sec[] => {
      if (!pt) return Array.from({ length: seg + 1 }, (_, i): Sec => { const t = (i / seg) * Math.PI; return [d.s + Math.cos(t) * (hw + g), top0 + Math.sin(t) * (rise + g)]; });
      return archPath(d.s, hw, lo, crown, true, g, seg);
    };
    const sp = pt ? springOf(hw, lo, crown, true) : top0;
    if (lod >= 2) { P.poly(path(jw, 4), dep); return crown + jw; }
    const seg = lod ? 6 : 10, inner = path(0, seg);
    P.use(GLASS).poly(inner, 0.12, 0.75);
    P.use(surf);
    if (lod) { P.band(inner, path(jw, seg), dep, false); jambs(a, b, y, sp, jw, dep); }
    else {
      P.band(inner, path(jw * 0.5, seg), dep * 0.75);
      P.band(path(jw * 0.5, seg), path(jw, seg), dep);
      jambs(a, b, y, sp, jw * 0.5, dep * 0.75); jambs(a - jw * 0.5, b + jw * 0.5, y, sp, jw * 0.5, dep);
      for (const sg of [-1, 1]) { const c = d.s + sg * (hw + jw / 2); P.box(c - jw / 2 - 0.04, c + jw / 2 + 0.04, sp - 0.12, sp + 0.02, 0, dep + 0.05); P.box(c - jw / 2 - 0.03, c + jw / 2 + 0.03, y, y + 0.3, 0, dep + 0.04, F | L | R | T); }
      P.box(a, b, top0, top0 + 0.14, 0, 0.22, F | T | B);
      if (!pt) keystoneOn(d.s, crown - 0.05, crown + jw + 0.08, dep + 0.06, 0.26);
      if (jw > 0.3 && !dark) { dropLamp(k, d); lampOn(b + jw / 2, y + 1.75, dep); }
    }
    liftSigns(k, d, { s0: a - jw, s1: b + jw, y0: y, y1: crown + jw }, dep);
    return crown + jw;
  }

  let headK = o.head ?? (kind === 'casing' || kind === 'modern' ? 'plain' : 'cornice');
  if (avail < 0.3) headK = 'none';
  const hh = headK === 'none' ? Math.min(0.14, Math.max(0, avail)) : Math.min(headK === 'plain' ? 0.22 : 0.5, avail);
  let th = 0;
  const tk = o.transom === 'fan' ? 'fan' : 'rect';
  if (o.transom) { th = Math.min(typeof o.transom === 'number' ? o.transom : tk === 'fan' ? d.w / 2 : 0.5, avail - hh); if (th < 0.3) th = 0; }
  const yt = top0 + th, A = a - jw, Bq = b + jw;
  const pr = headK === 'pediment' ? Math.min((Bq - A) * 0.25, avail - th - hh) : 0;
  if (headK === 'pediment' && pr < 0.25) headK = 'cornice';
  const crown = yt + hh + (headK === 'pediment' ? pr : 0);
  if (k.col) { if (dep > 0.3) { P.box(A, a, y, yt, 0, dep, F | L | R); P.box(b, Bq, y, yt, 0, dep, F | L | R); } return crown; }
  if (lod >= 2) { if (headK !== 'none') P.front(A, Bq, yt, yt + hh, dep + 0.05); return crown; }
  if (th) { transomOn(a, b, top0, th, tk, Math.max(2, Math.round(d.w / 0.45)), surf, GLASS, Math.min(dep, 0.22)); if (tk === 'fan') P.use(surf).front(a, b, top0, yt, 0.11, 0.8); }
  if (side) for (const [x0, x1, mx] of [[a, a + side, a + side - 0.08], [b - side, b, b - side]]) {
    P.use(GLASS).front(x0, x1, y + 0.45, top0, 0.12, 0.9, 0.7);
    P.use(surf);
    if (lod) P.front(x0, x1, y, y + 0.45, 0.14);
    else { P.box(x0, x1, y, y + 0.45, 0, 0.16, F | T); P.box(mx, mx + 0.08, y, top0, 0, 0.2, F | L | R); }
  }
  P.use(surf);
  if (kind === 'pilaster') for (const c of [a - jw / 2, b + jw / 2]) pilasterOn(c, y, yt, jw, dep, 'classic');
  else if (kind === 'column') for (const c of [a - jw / 2, b + jw / 2]) {
    const r = Math.min(jw / 2 - 0.03, 0.2), co = Math.max(r + 0.05, dep - r);
    P.box(c - jw / 2, c + jw / 2, y, yt, 0, 0.2, lod ? F : F | L | R);
    columnOn(c, co, y, yt, r);
  } else jambs(a, b, y, yt, jw, dep);
  if (!lod && !dark && (jw > 0.3 || side) && (d.kind === 'flush' || d.kind === 'stoop')) { dropLamp(k, d); if (jw > 0.25) lampOn(b + jw / 2, y + 1.75, dep); else lampOn(b + jw + 0.15, y + 1.75, 0); }
  P.use(surf);
  let face: Face | undefined;
  if (hh > 0.03) {
    const out = headK === 'plain' || headK === 'none' ? dep + 0.02 : dep + 0.14;
    face = headK === 'plain' ? { s0: A, s1: Bq, y0: yt, y1: yt + hh, d: out, bg: surf.c } : { s0: A, s1: Bq, y0: yt, y1: yt + hh * 0.6, d: dep + 0.02, bg: surf.c };
    if (lod) { P.front(A, Bq, yt, yt + hh, out); if (out > 0.25) P.flat(A, Bq, yt, 0, out, -1, 0.6); }
    else if (headK === 'plain' || headK === 'none') P.box(A - 0.02, Bq + 0.02, yt, yt + hh, 0, out);
    else P.sweep(A - 0.1, Bq + 0.1, [[0, yt], [dep + 0.02, yt], [dep + 0.02, yt + hh * 0.6], [out, yt + hh * 0.75], [out, yt + hh], [0, yt + hh + 0.03]]);
    if (headK === 'pediment') pedimentOn(A - 0.1, Bq + 0.1, yt + hh, pr, out, 0.1);
  }
  liftSigns(k, d, { s0: A - 0.1, s1: Bq + 0.1, y0: y, y1: crown }, dep + 0.14, face);
  return crown;
}

function columnOn(s: number, o: number, y0: number, y1: number, r: number) {
  if (P.col) { P.box(s - r, s + r, y0, y1, o - r, o + r, SIDES); return; }
  if (P.lod) { P.shaft(s, o, y0, y1, r, r * 0.88, 6); return; }
  const q = r * 1.25, bh = r * 0.9;
  P.box(s - q, s + q, y0, y0 + bh * 0.6, o - q, o + q, SIDES | T, 0.9);
  P.shaft(s, o, y0 + bh * 0.6, y0 + bh, r * 1.15, r, 10);
  P.shaft(s, o, y0 + bh, y1 - bh, r, r * 0.86, 10);
  P.shaft(s, o, y1 - bh, y1 - bh * 0.5, r * 0.86, r * 1.15, 10);
  P.box(s - q, s + q, y1 - bh * 0.5, y1, o - q, o + q, SIDES | B, 0.9);
}


type RoofKind = 'hip' | 'shed' | 'gable' | 'flat';
function roofOn(kind: RoofKind, a: number, b: number, d: number, y: number, rise: number, cover: Surf, face: Surf, trim: Surf, lip = false) {
  const c = (a + b) / 2, lod = P.lod;
  if (kind === 'flat' || rise < 0.05) { P.use(cover).flat(a, b, y, 0, d); return; }
  P.use(cover);
  if (lip && !lod && kind !== 'gable') {
    P.use(trim).front(a, b, y - 0.12, y, d);
    if (kind === 'hip') { P.side(a, y - 0.12, y, 0, d, -1); P.side(b, y - 0.12, y, 0, d, 1); }
    P.use(cover);
  }
  if (kind === 'hip') {
    const i = Math.min((b - a) / 2 - 0.05, d * 0.9);
    P.quad(a, y, d, b, y, d, b - i, y + rise, 0, a + i, y + rise, 0, 0, 1, 0.3);
    P.tri(a, y, d, a + i, y + rise, 0, a, y, 0, -0.3, 1, 0);
    P.tri(b, y, d, b - i, y + rise, 0, b, y, 0, 0.3, 1, 0);
  } else if (kind === 'shed') {
    P.quad(a, y, d, b, y, d, b, y + rise, 0, a, y + rise, 0, 0, 1, 0.3);
    P.use(face).tri(a, y, 0, a, y, d, a, y + rise, 0, -1, 0, 0);
    P.tri(b, y, 0, b, y, d, b, y + rise, 0, 1, 0, 0);
  } else {
    P.quad(a, y, 0, a, y, d, c, y + rise, d, c, y + rise, 0, -0.5, 1, 0);
    P.quad(b, y, 0, b, y, d, c, y + rise, d, c, y + rise, 0, 0.5, 1, 0);
    const back = lod ? d : d - 0.12;
    P.use(face).tri(a, y, back, b, y, back, c, y + rise, back, 0, 0, 1, 0.8);
    if (!lod) {
      P.use(trim);
      const t = 0.18, sl = rise / ((b - a) / 2), tv = t * Math.hypot(1, sl);
      for (const sg of [-1, 1]) {
        const x = sg < 0 ? a : b;
        P.quad(x, y - tv * 0.6, d, c, y + rise - tv * 0.6, d, c, y + rise + 0.01, d, x, y + 0.01, d, 0, 0, 1);
        P.quad(x, y - tv * 0.6, back, c, y + rise - tv * 0.6, back, c, y + rise - tv * 0.6, d, x, y - tv * 0.6, d, -sg, -1, 0, 0.6);
      }
    }
  }
}

export interface HoodOptions {
  kind?: RoofKind | 'canopy';
  width?: number; depth?: number;
    y?: number;
  color?: Paint; roof?: Paint;
}
export function hood(k: MassSite, d: Door | undefined | null, o: HoodOptions = {}): number | null {
  if (!dressable(k, d) || k.col || covered(d)) return null;
  const w = d.wall, st = w.style, p = palette(st), head0 = d.ground + d.rise + d.h;
  let kind = o.kind ?? (isHome(st) ? 'gable' : isModern(st) || st.arch === 'apartment' || st.arch === 'storefront' ? 'canopy' : 'shed');
  const [lo, hi] = sideRoom(k, d, head0, head0 + 0.8, true);
  const hw = Math.min(fin(o.width, d.w + (kind === 'canopy' ? (d.main && k.model.b.name ? 2.2 : 1.6) : 1.1)) / 2, Math.max(d.w / 2 + 0.1, Math.min(d.s - lo, hi - d.s)));
  const a = d.s - hw, b = d.s + hw, dep = Math.min(fin(o.depth, kind === 'canopy' ? 1.4 : 1), Math.max(0.5, ahead(k, d)));
  const lim = ceilingOver(k, d, a, b);
  const named = kind === 'canopy' && d.main && !!k.model.b.name && !isHome(st) && !st.feat.has('no_sign') && !k.model.named;
  const th = kind === 'canopy' ? (named ? 0.36 : 0.2) : 0.16;
  const y = Math.max(head0 + 0.12, Math.min(fin(o.y, head0 + 0.3), Math.max(head0 + 0.12, lim - th)));
  if (y + th > lim + 0.15 && o.y === undefined) return null;
  if (y + th > lim + 0.4) return null;
  let rise = kind === 'gable' ? Math.min(hw * 0.7, 1.2) : kind === 'flat' || kind === 'canopy' ? 0 : Math.min(0.5, dep * 0.4);
  rise = Math.min(rise, lim - y - th);
  if (kind === 'gable' && rise < 0.3) { kind = 'shed'; rise = Math.min(0.35, lim - y - th); }
  if (rise < 0.12 && kind !== 'canopy') { kind = 'flat'; rise = 0; }
  const trim = paintOf(o.color, kind === 'canopy' ? mk(isMetal(p.trim.s) ? p.trim.c : 0x3a3d40, S.metal) : isHome(st) ? p.wood : p.trim);
  P.on(k, w.e, d.seat ?? 0).use(trim);
  const e = y + th;
  if (P.lod >= 2) { if (kind === 'canopy' || kind === 'flat') P.flat(a, b, e, 0, dep); else roofOn(kind, a, b, dep, e, rise, paintOf(o.roof, p.roof), trim, trim); return e + rise; }
  P.box(a, b, y, e, 0, dep, F | L | R | B | (kind === 'canopy' ? T : 0), 0.6);
  if (kind !== 'canopy') roofOn(kind, a - 0.05, b + 0.05, dep + 0.05, e, rise, paintOf(o.roof, kind === 'flat' ? mk(0x55585a, S.membrane) : p.roof), trim, trim);
  if (!P.lod) {
    if (kind === 'canopy') {
      if (lim > e + 0.9) for (const s of [a + 0.25, b - 0.25]) P.use(IRON).bar(s, e, dep - 0.15, s, e + 0.8, 0, 0.03);
      P.use(mk(0xffd9a0, S.lamp)).flat(d.s - hw * 0.4, d.s + hw * 0.4, y - 0.01, dep * 0.45, dep * 0.6, -1);
    } else if (hw - d.w / 2 > 0.2) {
      P.use(trim);
      const t = Math.min(0.7, dep * 0.7);
      for (const s of [a + 0.1, b - 0.1]) {
        P.box(s - 0.05, s + 0.05, y - t, y, 0, 0.1, F | L | R | B);
        P.bar(s, y - t + 0.1, 0.08, s, y - 0.02, dep * 0.7, 0.08);
      }
    }
  }
  liftSigns(k, d, { s0: a, s1: b, y0: y - 0.1, y1: e + rise }, dep, kind === 'canopy' ? { s0: a, s1: b, y0: y, y1: e, d: dep, bg: trim.c } : undefined);
  return e + rise;
}


export interface PorchOptions {
    width?: number; s0?: number; s1?: number;
  depth?: number;
    height?: number;
  roof?: RoofKind | 'none';
    rise?: number;
    gable?: boolean;
  posts?: 'square' | 'round' | 'paired' | 'craftsman';
    spacing?: number;
  rail?: RailKind | 'none';
    stair?: number;
    nosing?: boolean;
    open?: OpenKind;
  color?: Paint; roofColor?: Paint; deck?: Paint; base?: Paint; steps?: Paint;
}
export interface Porch { s0: number; s1: number; depth: number; floor: number; ceiling: number; top: number }

function postOn(kind: NonNullable<PorchOptions['posts']>, s: number, o: number, y0: number, y1: number, surf: Surf, base: Surf) {
  P.use(surf);
  if (P.col) { P.box(s - 0.12, s + 0.12, y0, y1, o - 0.12, o + 0.12, SIDES); return; }
  if (P.lod >= 2) return;
  if (kind === 'round') { columnOn(s, o, y0, y1, 0.13); return; }
  if (P.lod) { P.box(s - 0.09, s + 0.09, y0, y1, o - 0.09, o + 0.09, F | L | R, 0.9); return; }
  if (kind === 'craftsman') {
    const q = 0.24, t = y0 + 0.95;
    P.use(base).box(s - q, s + q, y0, t, o - q, o + q, SIDES, 0.9);
    P.use(surf).box(s - q - 0.03, s + q + 0.03, t, t + 0.07, o - q - 0.03, o + q + 0.03, SIDES | T | B, 0.9);
    const r0 = 0.17, r1 = 0.1, b0 = t + 0.07;
    P.quad(s - r0, b0, o + r0, s + r0, b0, o + r0, s + r1, y1, o + r1, s - r1, y1, o + r1, 0, 0, 1);
    P.quad(s - r0, b0, o - r0, s + r0, b0, o - r0, s + r1, y1, o - r1, s - r1, y1, o - r1, 0, 0, -1, 0.8);
    P.quad(s - r0, b0, o - r0, s - r0, b0, o + r0, s - r1, y1, o + r1, s - r1, y1, o - r1, -1, 0, 0);
    P.quad(s + r0, b0, o - r0, s + r0, b0, o + r0, s + r1, y1, o + r1, s + r1, y1, o - r1, 1, 0, 0);
    return;
  }
  for (const c of kind === 'paired' ? [s - 0.14, s + 0.14] : [s]) {
    const r = kind === 'paired' ? 0.07 : 0.09;
    P.box(c - r, c + r, y0, y1, o - r, o + r, SIDES, 0.9);
    P.box(c - r - 0.03, c + r + 0.03, y0, y0 + 0.25, o - r - 0.03, o + r + 0.03, SIDES | T, 0.9);
    P.box(c - r - 0.03, c + r + 0.03, y1 - 0.12, y1, o - r - 0.03, o + r + 0.03, SIDES | B, 0.9);
  }
}

export function porch(k: MassSite, d: Door | undefined | null, o: PorchOptions = {}): Porch | null {
  if (!dressable(k, d) || covered(d) || d.seat || d.ramp || terraced(k, d) || !k.mass.grounded) return null;
  if (d.kind !== 'flush' && d.kind !== 'stoop') return null;
  const w = d.wall, st = w.style, p = palette(st), was = wasDoor(k, d), r = runAt(w, d.s);
  if (!r) return null;
  const y = d.ground + d.rise, floor = y + 0.015, n = d.rise >= 0.08 ? Math.ceil(d.rise / 0.17) : 0, tread = 0.32, run = Math.max(0, n - 1) * tread;
  const dep = Math.min(fin(o.depth, was && (was.kind === 'porch' || was.kind === 'portico') ? was.depth : 2.3), ahead(k, d) - run - 0.2, 6);
  if (dep < 1.2) return null;
  let [lo, hi] = sideRoom(k, d, d.ground, y + 3, true);
  lo += 0.1; hi -= 0.1;
  let a: number, b: number;
  if (o.s0 !== undefined || o.s1 !== undefined) { a = fin(o.s0, lo); b = fin(o.s1, hi); }
  else if (o.width === undefined && was?.kind === 'porch') [a, b] = porchSpan(d, r, was.span);
  else { const wd = fin(o.width, was?.kind === 'portico' ? was.span : Math.min(hi - lo, Math.max(4, d.w + 3))); a = clamp(d.s - wd / 2, lo, Math.max(lo, hi - wd)); b = a + wd; }
  const sw = Math.max(d.w / 2 + 0.45, fin(o.stair, d.w + 1) / 2);
  a = Math.max(lo, Math.min(a, d.s - sw - 0.2)); b = Math.min(hi, Math.max(b, d.s + sw + 0.2));
  const blocked = (s: number) => filled(k.model, k.mass, w.e, s, y + 1.2, 0.6) || filled(k.model, k.mass, w.e, s, y + 1.2, dep) || inLane(k, w.e, s - 0.1, s + 0.1, y, y + 2, 0.1, dep, d);
  for (let s = d.s - sw; s > a; s -= 0.5) if (blocked(Math.max(a, s - 0.5))) { a = s; break; }
  for (let s = d.s + sw; s < b; s += 0.5) if (blocked(Math.min(b, s + 0.5))) { b = s; break; }
  const pk = o.posts ?? (isGrand(st) ? 'round' : /craft|bungalow|prairie/i.test(k.model.b.style ?? '') ? 'craftsman' : 'square');
  const inset0 = pk === 'craftsman' ? 0.3 : pk === 'round' ? 0.22 : 0.16, po = dep - inset0;
  const pa = a + inset0 + (pk === 'paired' ? 0.12 : 0), pb = b - inset0 - (pk === 'paired' ? 0.12 : 0);
  const pr0 = pk === 'paired' || pk === 'craftsman' ? 0.25 : 0.15;
  if (pa + pr0 > d.s - d.w / 2 - 0.02 || pb - pr0 < d.s + d.w / 2 + 0.02) return null;
  const sa = Math.max(a, d.s - sw), sb = Math.min(b, d.s + sw);

  let kind: RoofKind | 'none' = o.roof ?? (isGrand(st) ? 'gable' : isModern(st) ? 'flat' : 'hip');
  const lim = Math.min(ceilingOver(k, d, a, b), k.mass.y1 + (k.detail.roof.shape === 'flat' ? 0 : 0.1));
  const head0 = y + d.h, tight = k.mass.y1 - head0 < 0.6, beam = tight ? 0.18 : 0.24;
  let ceil = Math.min(y + fin(o.height, Math.max(2.6, d.h + 0.35)), lim - beam - (kind === 'flat' ? 0 : 0.3));
  ceil = Math.max(ceil, head0 + (tight ? 0.02 : 0.1));
  let rise = kind === 'flat' || kind === 'none' ? 0 : fin(o.rise, kind === 'gable' ? Math.min((b - a) * 0.22, 1.8) : Math.min(0.9, dep * 0.35));
  if (kind === 'gable') {
    const c = (a + b) / 2, hw = (b - a) / 2 + 0.2;
    const [gx, gz] = pt2(w.e, c, -0.2), above = k.detail.roof.shape === 'flat' ? k.top : Math.max(k.mass.y1, k.detail.roof.heightAt(gx, gz) || 0);
    rise = Math.min(rise, Math.max(0, above - 0.1 - ceil - beam));
    for (const q of allOpenings(k, w)) if (q.y0 > head0 - 0.1 && over(q.s0, q.s1, a, b)) { const off = Math.max(0, q.s0 - c, c - q.s1); rise = Math.min(rise, (q.y0 - 0.15 - ceil - beam) / Math.max(0.25, 1 - off / hw)); }
    if (rise < 0.5) { kind = 'hip'; rise = 0.7; }
  }
  if (kind === 'hip' || kind === 'shed') {
    const cap = tight && lim >= k.mass.y1 - 0.31 ? k.mass.y1 - 0.05 : lim;
    rise = Math.min(rise, cap - ceil - beam); if (rise < 0.15) { kind = 'flat'; rise = 0; }
  }
  if (kind !== 'none' && ceil + beam > k.top + 0.15) return null;

  const trim = paintOf(o.color, isGrand(st) ? p.stone : isModern(st) ? p.trim : p.wood), deck = paintOf(o.deck, isHome(st) ? p.deck : p.steps);
  const base = paintOf(o.base, p.base), stepS = paintOf(o.steps, isHome(st) ? deck : p.steps);
  const foot = Math.max(Math.min(d.ground, lowest(k, w.e, a, b, dep), lowest(k, w.e, a, b, 0.3)) - 0.6, k.model.base - 5.5);
  P.on(k, w.e);
  const lod = P.lod;
  if (P.col) P.box(a, b, foot, floor, 0, dep, F | L | R | T);
  else if (lod >= 2) { if (d.rise > 0.3) P.use(base).front(a, b, foot, floor, dep); }
  else {
    P.use(deck).flat(a, b, floor, 0, dep, 1, 0.7, 0.95);
    const edge = n && !(lod && n > 2) ? minus(a, b, [[sa, sb]], 0.001) : [[a, b] as Span];
    if (lod) { P.use(base).box(a, b, foot, floor, 0, dep, L | R); for (const [x0, x1] of edge) P.front(x0, x1, foot, floor, dep); }
    else {
      P.use(base).box(a + 0.03, b - 0.03, foot, floor - 0.16, 0, dep - 0.03, F | L | R, 0.8);
      P.use(trim).box(a, b, floor - 0.16, floor, 0, dep, L | R, 0.9);
      for (const [x0, x1] of edge) P.front(x0, x1, floor - 0.16, floor, dep);
    }
  }
  if (n) flight(sa, sb, dep, dep, floor, d.ground + 0.015, n, tread, foot, stepS, isHome(st) && !o.steps ? trim : undefined, o.nosing);

  const bay = Math.max(sw + pr0, d.w / 2 + pr0 + clamp(dep * 0.45, 0.7, 1.3));
  const la = d.s - bay, lb = d.s + bay;
  const gap = Math.max(1.5, fin(o.spacing, 3));
  const posts: number[] = [];
  const fill = (u: number, v: number) => { const m = Math.max(1, Math.ceil((v - u) / gap)); for (let i = 0; i <= m; i++) posts.push(u + ((v - u) * i) / m); };
  const left = la - pa > 0.9, right = pb - lb > 0.9;
  if (left) fill(pa, la); else posts.push(pa);
  if (right) fill(lb, pb); else posts.push(pb);

  const rk = o.rail ?? (d.rise > 0.3 && !isGrand(st) ? railKind(st) : 'none');
  if (rk !== 'none' && (lod < 2 || P.col)) {
    P.use(rk === 'picket' || rk === 'bars' || rk === 'cross' ? trim : railSurf(st, rk));
    const ends = kind === 'none';
    if (left || (sa - pr0 - pa > 0.7 && ends)) railOn([pa, floor, po], [left ? la : sa - pr0, floor, po], rk, 0.9, gap, ends);
    if (right || (pb - sb - pr0 > 0.7 && ends)) railOn([right ? lb : sb + pr0, floor, po], [pb, floor, po], rk, 0.9, gap, ends);
    railOn([pa, floor, 0.05], [pa, floor, po], rk, 0.9, gap, false);
    railOn([pb, floor, 0.05], [pb, floor, po], rk, 0.9, gap, false);
    if (n >= 4 && !P.col) for (const s of [sa + 0.06, sb - 0.06]) railOn([s, floor, dep], [s, d.ground + 0.17, dep + run], rk === 'solid' || rk === 'baluster' ? 'iron' : rk, 0.9, 3, true);
  }
  const res: Porch = { s0: a, s1: b, depth: dep, floor, ceiling: ceil, top: ceil + beam + rise };
  if (kind === 'none') return { ...res, ceiling: floor, top: floor };
  for (const s of posts) if (Math.abs(s - d.s) >= d.w / 2 + pr0 && !inLane(k, w.e, s - pr0, s + pr0, floor, ceil, po - pr0, po + pr0, d)) postOn(pk, s, po, floor, ceil, trim, base);
  if (P.col) return res;
  const eave = ceil + beam, cover = paintOf(o.roofColor, kind === 'flat' ? mk(0x55585a, S.membrane) : p.roof);
  if (lod < 2) {
    P.use(trim).box(a - 0.02, b + 0.02, ceil, eave, 0, dep + 0.02, F | L | R, 0.8);
    P.use(p.soffit).flat(a - 0.02, b + 0.02, ceil, 0, dep + 0.02, -1, 0.5, 0.75);
    if (!lod) P.use(trim).box(a - 0.06, b + 0.06, eave - 0.07, eave, 0, dep + 0.06, F | L | R | B, 0.7);
  }
  const ov = kind === 'flat' ? 0.06 : 0.2;
  if (ov > 0.1 && lod === 0) P.use(p.soffit).flat(a - ov, b + ov, eave - (kind === 'gable' ? 0.005 : 0.12), 0, dep + ov, -1, 0.6, 0.75);
  roofOn(kind, a - ov, b + ov, dep + ov, eave, rise, cover, isGrand(st) ? trim : p.wall, trim, true);
  if (o.gable && (kind === 'hip' || kind === 'shed')) {
    const gw = Math.min(sw + 0.6, d.s - a, b - d.s);
    let gr = Math.min(gw * 0.65, rise + 0.5);
    for (const q of allOpenings(k, w)) if (q.y0 > head0 - 0.1 && over(q.s0, q.s1, d.s - gw, d.s + gw)) gr = Math.min(gr, q.y0 - 0.15 - eave);
    if (gw > 0.8 && gr > 0.35) roofOn('gable', d.s - gw, d.s + gw, dep + ov + 0.02, eave, gr, cover, p.wall, trim);
  }
  liftSigns(k, d, { s0: a, s1: b, y0: ceil - 0.3, y1: eave + rise }, dep + ov, { s0: a, s1: b, y0: ceil, y1: eave, d: dep + 0.06, bg: trim.c });
  return res;
}

export interface BalconyOptions {
    s0: number; s1: number; y: number;
  depth?: number; rail?: RailKind; railColor?: Paint; color?: Paint;
    brackets?: boolean;
}
export function balcony(k: MassSite, w: Wall, o: BalconyOptions): boolean {
  if (!w || w.arc || !o || !(o.s1 - o.s0 > 0.8) || !Number.isFinite(o.y)) return false;
  const { s0, s1, y } = o, dep = clamp(fin(o.depth, 1.3), 0.4, 3), st = w.style, p = palette(st);
  if (!isFree(k, w, { s0, s1, y0: y - 0.3, y1: y + 1.1 }) || (runAt(w, (s0 + s1) / 2)?.hide ?? 0) > y - 0.3) return false;
  if ([s0 + 0.2, (s0 + s1) / 2, s1 - 0.2].some((s) => filled(k.model, k.mass, w.e, s, y + 0.5, dep))) return false;
  const kind = o.rail ?? railKind(st);
  P.on(k, w.e).use(paintOf(o.color, p.steps));
  if (P.lod >= 2 && !P.col) { P.front(s0, s1, y - 0.18, y, dep); P.flat(s0, s1, y, 0, dep); return true; }
  P.box(s0, s1, y - 0.18, y, 0, dep);
  if (o.brackets && !P.lod) for (const s of [s0 + 0.3, s1 - 0.3]) P.sweep(s - 0.08, s + 0.08, [[0, y - 0.7], [0.1, y - 0.7], [dep * 0.7, y - 0.18], [0, y - 0.18]]);
  P.use(paintOf(o.railColor, railSurf(st, kind)));
  const a = s0 + 0.06, b = s1 - 0.06, f = dep - 0.06;
  railOn([a, y, f], [b, y, f], kind, 1, 2.5);
  railOn([a, y, 0.02], [a, y, f], kind, 1, 2.5, false);
  railOn([b, y, 0.02], [b, y, f], kind, 1, 2.5, false);
  return true;
}

export interface CanopyOptions {
    s0: number; s1: number; y: number;
  depth?: number;
    h?: number;
    rods?: boolean; posts?: number;
  color?: Paint; under?: Paint; postColor?: Paint;
}
export function canopy(k: MassSite, w: Wall, o: CanopyOptions): number {
  if (!w || w.arc || !o || !Number.isFinite(o.y) || !(o.s1 - o.s0 > 0.5)) return 0;
  const st = w.style, p = palette(st), y = o.y, h = clamp(fin(o.h, 0.4), 0.1, 1.5), dep = clamp(fin(o.depth, 1.8), 0.4, 6);
  const cut: Span[] = w.taken.map(([a, b]): Span => [a, b]);
  for (const r of w.runs) if (r.hide > y) cut.push([r.s0, r.s1]);
  for (const b of blocksOn(k, w)) if (b.kind !== 'sign' && over(b.y0, b.y1, y, y + h)) cut.push([b.s0, b.s1]);
  const face = paintOf(o.color, isMetal(p.trim.s) ? p.trim : mk(shade(p.trim.c, 0.85), S.metal));
  let n = 0;
  for (const [a, b] of minus(Math.max(0, o.s0), Math.min(w.e.len, o.s1), cut, 1)) {
    if ([a + 0.3, (a + b) / 2, b - 0.3].some((s) => filled(k.model, k.mass, w.e, s, y, dep * 0.8))) continue;
    P.on(k, w.e);
    n++;
    if (!P.col) {
      P.use(face);
      if (P.lod >= 2) { P.front(a, b, y, y + h, dep); P.flat(a, b, y + h, 0, dep); continue; }
      P.box(a, b, y, y + h, 0, dep, F | L | R | T, 0.8);
      P.use(paintOf(o.under, mk(0xbdbab2))).flat(a, b, y, 0, dep, -1, 0.55, 0.8);
      if (!P.lod) {
        P.use(dim(face, 0.8)).box(a - 0.03, b + 0.03, y + h - 0.06, y + h + 0.02, 0, dep + 0.03, F | L | R | T, 0.9);
        if (o.rods && !o.posts && y + h + 1 < k.top) for (const s of spaced(a, b, 3, 12)) P.use(IRON).bar(s, y + h, dep - 0.2, s, y + h + Math.min(1.2, dep * 0.6), 0, 0.04);
      }
    }
    if (o.posts && k.mass.grounded) {
      const m = Math.max(1, Math.round((b - a - 0.6) / Math.max(1.5, o.posts)));
      P.use(paintOf(o.postColor, IRON));
      for (let i = 0; i <= m; i++) {
        const s = a + 0.3 + ((b - a - 0.6) * i) / m, [x, z] = pt2(w.e, s, dep - 0.25), g = k.groundY(x, z);
        if (!(y - g > 1.8) || inLane(k, w.e, s - 0.15, s + 0.15, g, y, dep - 0.4, dep - 0.1)) continue;
        P.box(s - 0.1, s + 0.1, Math.max(g - 0.4, k.model.base - 5.5), y, dep - 0.35, dep - 0.15, SIDES, 0.9);
      }
    }
    for (const d of k.doors) if (d.wall === w && d.main && d.s > a && d.s < b) liftSigns(k, d, { s0: a, s1: b, y0: y - 0.1, y1: y + h }, dep, { s0: d.s - Math.min(d.s - a, b - d.s), s1: d.s + Math.min(d.s - a, b - d.s), y0: y, y1: y + h - 0.06, d: dep, bg: face.c });
  }
  return n;
}
