import type { KitSite as UnloadKitSite } from '../realism/mf-site-kit.ts';
import type { Fit } from '../place.ts';
import { JOINT, joints } from '../realism/brickwork-kit.ts';
import { Brush, hash, type P2 } from '../realism/mf-parts-core.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type City, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Surf, type Wall, type Win, type XZ } from './_api.ts';

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });

const brush = new Brush();

export function dome(g: Brush, s: number, o: number, y: number, r: number, rim: Surf, lamp: Surf) {
  g.use(rim).lathe(s, o, [[r, y - 0.035], [r + 0.02, y - 0.03], [r + 0.02, y]], 14);
  const p: P2[] = g.close ? [[0, y - 0.035 - r * 0.55], [r * 0.45, y - 0.035 - r * 0.48], [r * 0.8, y - 0.035 - r * 0.3], [r, y - 0.035]] : [[0, y - 0.035 - r * 0.5], [r, y - 0.035]];
  g.use(lamp).lathe(s, o, p, 14);
}

export function lever(g: Brush, s: number, y: number, o: number, dir: number, f: Surf) {
  g.use(f);
  if (!g.close) { g.block(Math.min(s, s + dir * 0.12), Math.max(s, s + dir * 0.12), y - 0.015, y + 0.015, o, o + 0.06, 0); return; }
  g.disc(s, y, o, o + 0.012, 0.035, 12);
  g.tube([[s, y, o], [s, y, o + 0.06], [s + dir * 0.02, y, o + 0.07], [s + dir * 0.13, y, o + 0.07]], 0.011, 8);
  g.disc(s, y + 0.16, o, o + 0.014, 0.03, 10);
}

export function strutPts(a: XZ, c: XZ, w: number): XZ[] {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]), u = ((a[1] - c[1]) / l) * w / 2, v = ((c[0] - a[0]) / l) * w / 2;
  return [[a[0] + u, a[1] + v], [c[0] + u, c[1] + v], [c[0] - u, c[1] - v], [a[0] - u, a[1] - v]];
}

export class Pen {
  readonly b: MeshBuf; readonly e: Edge; readonly Y: number; readonly lod: number; readonly gr: number;
  masonry = false;
  close = false;
  k?: MassSite;
  like?: Win;
  constructor(b: MeshBuf, e: Edge, Y: number, lod: number, gr = 0) { this.b = b; this.e = e; this.Y = Y; this.lod = lod; this.gr = gr; }

  turn(a: XZ, c: XZ) { const q = new Pen(this.b, edgeAB(pt2(this.e, a[0], a[1]), pt2(this.e, c[0], c[1])), this.Y, this.lod, this.gr); q.masonry = this.masonry; q.close = this.close; q.k = this.k; q.like = this.like; return q; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, y + this.Y, o); }
  use(f: Surf, tag = 0, ground = false) { this.b.paint(f, tag, ground ? this.gr : 0); return this; }

  brush(f: Surf, k = 1): Brush {
    const g = brush;
    g.on(this.b, this.e); g.base = this.Y; g.off = 0; g.col = false;
    g.lod = this.lod; g.hi = this.lod === 0; g.close = this.lod === 0 && this.close;
    return g.use(f, k);
  }
  stripDoor(c: number, w: number, y: number, h: number, colors: number[]): number {
    if (this.lod > 1) return 0;
    const { f, c: col, idx } = this.b, e = this.e, s0 = c - w / 2 - 0.6, s1 = c + w / 2 + 0.6;
    const inside = (i: number) => {
      const q = i * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, v = f[q + 1] - this.Y;
      return s > s0 && s < s1 && v > y - 0.02 && v < y + h + 0.3 && o > -0.01 && o < 0.3;
    };
    let n = 0;
    for (let t = this.b.ni - 3, stop = Math.max(0, this.b.ni - 60000); t >= stop; t -= 3) {
      const a = idx[t], j = a * 4, sf = col[j + 3];
      if (sf !== SURF.lamp && !colors.includes((col[j] << 16) | (col[j + 1] << 8) | col[j + 2])) continue;
      if (inside(a) && inside(idx[t + 1]) && inside(idx[t + 2])) { idx[t + 1] = idx[t + 2] = a; n++; }
    }
    return n ? 0.012 : 0.19;
  }
  poly(pts: P3[], d: P3) { this.b.faceTo(pts, d[0], d[1], d[2]); }
  face(pts: P3[], d: P3 = [0, 0, 1]) {
    const e = this.e;
    this.b.faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
  }
  front(s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.b.wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o || 1e-4);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
    this.face([[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [k, 0, 0]);
  }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, k = 1) {
    this.face([[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], [0, k, 0]);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 'b') {
    const w = s1 - s0, h = y1 - y0, d = o1 - o0;
    if (w < 1e-3 || h < 1e-3 || d < 1e-3) return;
    if (this.lod > 0 && d < 0.09) { this.front(s0, s1, y0, y1, o0 + Math.max(d, 0.03)); return; }
    if (!skip.includes('f')) this.front(s0, s1, y0, y1, o1);
    if (!skip.includes('b')) this.face([[s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0]], [0, 0, -1]);
    if (!skip.includes('l')) this.side(s0, y0, y1, o0, o1, -1);
    if (!skip.includes('r')) this.side(s1, y0, y1, o0, o1, 1);
    if (!skip.includes('t')) this.flat(s0, s1, y1, o0, o1, 1);
    if (!skip.includes('u')) this.flat(s0, s1, y0, o0, o1, -1);
  }
  slab(pts: XZ[], o0: number, o1: number, back = false) {
    const F = pts.map(([s, y]): P3 => [s, y, o1]);
    this.face(F);
    if (this.lod > 0 || o1 - o0 < 0.005) return;
    if (back) this.face(pts.map(([s, y]): P3 => [s, y, o0]), [0, 0, -1]);
    let cs = 0, cy = 0;
    for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    pts.forEach(([s, y], i) => {
      const [t, z] = pts[(i + 1) % pts.length];
      this.face([[s, y, o0], [t, z, o0], [t, z, o1], [s, y, o1]], [(s + t) / 2 - cs, (y + z) / 2 - cy, 0]);
    });
  }
  beam(a: P3, c: P3, w: number) { this.b.beam(this.p(...a), this.p(...c), w); }
  soldiers(s0: number, s1: number, y0: number, y1: number, o: number, d = 0.012) {
    if (s1 - s0 < 0.05) return;
    const b = this.b, f = o + (this.lod ? 0.03 : d), pitch = (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 0.0677));
    if (this.masonry) b.style = joints(JOINT.brick, pitch);
    b.wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, 0, y0, f);
    b.style = 0;
    if (this.lod === 0) { this.flat(s0, s1, y1, o, f, 1); this.flat(s0, s1, y0, o, f, -1); }
  }
  roof(f: Surf, pts: P3[]) { this.use(f, this.lod < 2 ? FIN.slope : 0).face(pts, [0, 1, 0]); }

  both(s0: number, s1: number, y0: number, y1: number, o: number) {
    this.front(s0, s1, y0, y1, o);
    this.face([[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], [0, 0, -1]);
  }
  sheet(pts: P3[], d: P3) { this.face(pts, d); this.face(pts, [-d[0], -d[1], -d[2]]); }
  seat(g: Glass) { const z = this.b.facade?.seat(g.win) ?? 0; return z < 0 ? z - 0.05 : 0; }
  pane(s0: number, s1: number, y0: number, y1: number, o: number, frame: number, lit = 0.8, cols = 1) {
    const k = this.k!, L = this.like!, w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
    const id = k.kit.id(`own${w}|${h}|${frame}|${L.room}|${cols}|${lit}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows: 1, trim: frame, trimBits: 0, frame, frameW: 0.05, seed: 3, lit, room: L.room, band: 0, glass: L.glass || 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
    this.b.paint(paint(frame), id, s1 - s0).wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, 0, 0, o || 1e-4);
  }
  light(s: number, y: number, o: number, intensity = 1.5, range = 8) { this.k!.castLight(this.p(s, y, o), { intensity, range }); }
  text(text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, o2: { serif?: boolean; lit?: boolean; bare?: boolean; lines?: string[]; font?: 'mono' | 'condensed' | 'script' } = {}) {
    const k = this.k!;
    if (k.lod > 0) return;
    k.signs.push({
      text, p: this.p(s, y, o + 0.015), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif: !!o2.serif, lit: !!o2.lit,
      ...(o2.lines ? { lines: o2.lines } : {}), ...(o2.font ? { font: o2.font } : {}),
      ...(o2.bare ? { bare: { depth: 0, layers: 0, markColor: fg, shadow: shade(bg, 0.5) } } : {}),
    });
  }
}

export interface Glass { id: number; win: Win; bw: number; n: number; wall: Surf }
type Draw = (P: Pen) => void;
type Solid = (P: Pen) => void;
type Part = (w: KitWall, k: SiteKit) => void;

export interface Side {
  i: number; d: Detail; w: Wall; e: Edge; L: number; top: number; fit: Fit;
  draws: Draw[]; solids: Solid[]; parts: Part[];
}

export class Plan {
  readonly city: City; readonly m: Model; readonly Y: number; readonly like: Win; readonly brick: Surf;
  readonly sides: Side[] = [];
  readonly parts: ((k: SiteKit) => void)[] = [];
  look: Partial<Win> = {};
  private ids = new Map<string, number>();
  private count = 0;
  constructor(city: City, m: Model) {
    this.city = city; this.m = m; this.Y = m.base;
    const st = m.detail![0].style;
    this.like = st.win; this.brick = st.wall;
  }
  side(i: number, nx: number, nz: number, near?: XZ): Side {
    const d = this.m.detail![i];
    const dist = (w: Wall) => (near ? Math.hypot((w.e.a[0] + w.e.b[0]) / 2 - near[0], (w.e.a[1] + w.e.b[1]) / 2 - near[1]) : -w.e.len);
    const w = d.walls.filter((q) => q.e.nx * nx + q.e.nz * nz > 0.9).sort((a, b) => dist(a) - dist(b))[0];
    const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
    const S: Side = { i, d, w, e: w.e, L: w.e.len, top: this.m.masses[i].y1 - this.Y, fit, draws: [], solids: [], parts: [] };
    this.sides.push(S);
    return S;
  }
  s(S: Side, t: number) { return Math.abs(S.e.tx) > 0.5 ? (t - S.e.a[0]) / S.e.tx : (t - S.e.a[1]) / S.e.tz; }
  ground(S: Side, s: number, o = 0.3) { const [x, z] = pt2(S.e, s, o); return this.city.groundY(x, z) - this.Y; }
  xz(S: Side, s: number, o = 0) { return pt2(S.e, s, o); }

  glass(w: number, h: number, padX: number, sill: number, floorH: number, n = 1, o: Partial<Win> = {}, wall = this.brick): Glass {
    const L = this.like;
    const win: Win = {
      mode: MODE.punched, floorH, w, h, sill, recess: 0.14, deep: true, cols: 1, rows: 1, trim: L.trim, trimBits: 0,
      frame: L.frame, frameW: 0.06, seed: L.seed, lit: L.lit, room: L.room, band: 0, glass: L.glass || 0x2e3a40,
      group: 1, shutter: L.frame, accent: L.frame, lift: 0, fit: 0, uneven: 0, barred: true, base: this.Y, ...this.look, ...o,
    };
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, win, bw: w + 2 * padX, n, wall };
  }

  stack(S: Side, c: number, w: number, h: number, y: number, rows = 1, pitch = h + 1, o: Partial<Win> = {}, n = 1, gap = 0.2, wall = this.brick): Glass {
    const lw = (w - gap * (n - 1)) / n, padX = n > 1 ? gap / 2 : Math.min(0.12, Math.max(0.01, Math.min(c, S.L - c) - w / 2));
    const under = Math.min(0.5, (pitch - h) / 2, Math.max(0.05, y));
    const g = this.glass(lw, h, padX, under, pitch, n, o, wall);
    const a = c - (g.bw * n) / 2, base = y - under, Y = this.Y;
    const s0 = Math.max(0, a), s1 = Math.min(S.L, a + g.bw * n), y1 = Math.min(S.top, base + rows * pitch);
    S.fit.cuts.push({ s0, s1, y0: base + Y, y1: y1 + Y });
    S.fit.panels.push({ src: {}, index: (this.count++ * 7) % 20, s0, s1, y0: base + Y, y1: y1 + Y, wall, depth: 0, win: g.win, id: g.id, rows, n, bw: g.bw, a, base: base + Y, pattern: 'punched', blank: false });
    return g;
  }
  proud(S: Side, s0: number, s1: number, y0: number, y1: number, depth: number, c: number, w: number, h: number, y: number, o: Partial<Win> = {}): Glass {
    const under = Math.min(0.4, y - y0), g = this.glass(w, h, 0.1, under, Math.min(y1, y + h + 0.3) - (y - under), 1, o), Y = this.Y;
    S.fit.cuts.push({ s0, s1, y0: y0 + Y, y1: y1 + Y });
    S.fit.panels.push({ src: {}, index: (this.count++ * 7) % 20, s0, s1, y0: y0 + Y, y1: y1 + Y, wall: this.brick, depth, win: g.win, id: g.id, rows: 1, n: 1, bw: g.bw, a: c - g.bw / 2, base: y - under + Y, pattern: 'punched', blank: false });
    return g;
  }
  terrace(o: Door) {
    const e = o.wall.e;
    (this.m.terraces ??= []).push({ at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top: o.ground + o.rise });
  }
}

export const doorColors = (o: Door) => [o.color, o.wall.style.trim.c, shade(o.wall.style.trim.c, 0.8), 0x2e3033];

export function flight(P: Pen, s0: number, s1: number, o: number, top: number, g: number, n: number, T: number, f: Surf) {
  const r = (top - g) / n, end = o + (n - 1) * T;
  if (n < 2) return;
  if (P.lod > 0) {
    P.use(f).face([[s0, top, o], [s1, top, o], [s1, g + r / 2, end], [s0, g + r / 2, end]], [0, 1, 0]);
    P.front(s0, s1, g - 0.6, g + r / 2, end);
    for (const [s, k] of [[s0, -1], [s1, 1]]) P.face([[s, g - 0.6, o], [s, g - 0.6, end], [s, g + r / 2, end], [s, top, o]], [k, 0, 0]);
    return;
  }
  const G = P.brush(f);
  for (let i = 1; i < n; i++) {
    const y = top - i * r, a = o + (i - 1) * T, b = a + T;
    G.use(f, 0.93).block(s0, s1, g - 0.6, y - 0.035, a, b, 0, 1, 7);
    G.use(f, 1.05).cheek([[a, y - 0.04], [b + 0.015, y - 0.04], [b + 0.025, y - 0.03], [b + 0.025, y - 0.01], [b + 0.015, y], [a, y]], s0 - 0.01, s1 + 0.01);
  }
}
export function flightSolid(P: Pen, s0: number, s1: number, o: number, top: number, g: number, n: number, T: number) {
  const end = o + n * T;
  P.face([[s0, top, o], [s1, top, o], [s1, g, end], [s0, g, end]], [0, 1, 0]);
  for (const [s, k] of [[s0, -1], [s1, 1]]) P.face([[s, g - 0.5, o], [s, top, o], [s, g, end], [s, g - 0.5, end]], [k, 0, 0]);
}

function leafAt(G: Brush, p: P3, n: P3, size: number, turn: number, ao: number, fine: boolean) {
  const l = Math.hypot(n[0], n[1], n[2]) || 1, nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  let tx = -nz, tz = nx;
  const tl = Math.hypot(tx, tz);
  if (tl < 0.1) { tx = 1; tz = 0; } else { tx /= tl; tz /= tl; }
  const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
  const c = Math.cos(turn), s = Math.sin(turn);
  const Lx = (tx * c + bx * s) * size, Ly = by * s * size, Lz = (tz * c + bz * s) * size;
  const Bx = (bx * c - tx * s) * size * 0.8, By = by * c * size * 0.8, Bz = (bz * c - tz * s) * size * 0.8;
  const m = G.m, i = m.nv, u = turn * 0.7;
  const shape = fine ? LEAF6 : LEAF4;
  for (const [a, b] of shape) {
    const k = (a * 0.2 + Math.abs(b) * -0.15) * size;
    G.v(p[0] + Lx * a + Bx * b + nx * k, p[1] + Ly * a + By * b + ny * k, p[2] + Lz * a + Bz * b + nz * k, nx, ny, nz, ao, u + a * size, u * 1.3 + b * size);
  }
  for (let j = 1; j < shape.length - 1; j++) m.tri(i, i + j, i + j + 1);
}
const LEAF4: P2[] = [[-1, 0], [0, -1], [1, 0], [0, 1]];
const LEAF6: P2[] = [[-0.8, 0], [-0.7, -0.8], [0.2, -0.9], [1, 0], [0.2, 0.9], [-0.7, 0.8]];

export function planting(P: Pen, s0: number, s1: number, o0: number, o1: number, y: number, h: number, leaf: Surf, bloom?: Surf, seed = 1, trail = 0, lip = 0.1) {
  if (P.lod > 1) return;
  const L = s1 - s0, D = o1 - o0, G = P.brush(leaf), m = G.m;
  const top = (u: number, v: number) => y + h * (0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v)), 0.5)) * (0.9 + 0.1 * Math.sin(u * 9 + v * 5 + seed));
  const nu = P.lod ? 3 : Math.max(4, Math.round(L / 0.25)), nv = P.lod ? 2 : 4, i0 = m.nv;
  G.use(leaf, P.lod ? 0.85 : 0.6);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, nx = (u - 0.5) * 1.2, nz = (v - 0.5) * 1.2, l = Math.hypot(nx, 1, nz);
    const edge = i === 0 || j === 0 || i === nu || j === nv;
    G.v(s0 + u * L, edge ? y - 0.02 : top(u, v) - 0.02, o0 + v * D, nx / l, 1 / l, nz / l, 0.8, u * L, v * D);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = i0 + j * (nu + 1) + i; m.q(a, a + nu + 1, a + nu + 2, a + 1); }
  if (P.lod) return;
  const fine = P.close, size = fine ? 0.07 : 0.11, count = Math.round(((L * D) / (size * size)) * (fine ? 1.1 : 0.8));
  for (let i = 0; i < count; i++) {
    const u = hash(seed, i), v = hash(i + 0.5, seed), q = hash(seed * 7 + i, 3), q2 = hash(q, i);
    G.use(leaf, 0.72 + 0.4 * q);
    leafAt(G, [s0 + u * L, top(u, v) + 0.01 + 0.04 * q2, o0 + v * D], [(u - 0.5) * 1.6 + (q - 0.5) * 0.6, 1, (v - 0.5) * 1.6 + (q2 - 0.5) * 0.6], size * (0.8 + 0.4 * q), q * 40, 0.7 + 0.3 * q2, fine);
  }
  if (bloom) {
    const k = Math.max(2, Math.round(L / 0.4));
    for (let i = 0; i < k; i++) {
      const u = 0.1 + (0.8 * (i + 0.5)) / k, v = 0.25 + 0.25 * hash(i, seed + 5), base = top(u, v);
      for (let j = 0; j < (fine ? 14 : 7); j++) {
        const a = j * 2.4 + i, r = 0.13 * Math.sqrt((j + 0.5) / (fine ? 14 : 7)), up = 0.1 - r * 0.5;
        G.use(bloom, 0.8 + 0.4 * hash(i, j));
        leafAt(G, [s0 + u * L + Math.cos(a) * r, base + 0.04 + up, o0 + v * D + Math.sin(a) * r], [Math.cos(a) * r * 6, 1, Math.sin(a) * r * 6], 0.04, a, 1, fine);
      }
    }
  }
  if (trail > 0) {
    const k = Math.round(L / (size * 0.9));
    for (let i = 0; i < k; i++) {
      const u = (i + hash(i, seed)) / k, x = s0 + u * L;
      const len = trail * (0.2 + 0.8 * (0.5 + 0.3 * Math.sin(x * 2.3 + seed * 3) + 0.2 * Math.sin(x * 6.1))) * (0.55 + 0.45 * hash(seed, i + 40));
      for (let d = -lip - 0.05; d < len; d += size * 0.9) {
        const q = hash(i + d * 10, seed), q2 = hash(d * 7, i + seed), over = d < 0;
        G.use(leaf, 0.82 + 0.28 * q);
        const p: P3 = over ? [x, y + 0.07 - 0.03 * (1 + d / lip), o1 + lip + d] : [x + (q2 - 0.5) * 0.06, y + 0.03 - d, o1 + lip + 0.04 + 0.05 * q2 * (1 - d / trail)];
        leafAt(G, p, over ? [(q - 0.5) * 0.6, 1, 0.5] : [(q - 0.5) * 1.2, 0.3 + 0.6 * q2, 1], size * (1 - (0.35 * Math.max(0, d)) / trail), fine ? -Math.PI / 2 + (q - 0.5) * 1.2 : q * 6, 0.9, fine);
      }
    }
  }
}

const plans = new WeakMap<Model, Plan>();
const unloadInner = (o: UnloadKitSite): UnloadKitSite => o;
export function built(id: string, ok: (m: Model) => boolean, lay: (p: Plan) => void) {
  return unloadInner({
    id,
    arrange(city, m, reg) {
      if (!m.detail?.length || !ok(m)) return;
      const p = new Plan(city, m);
      lay(p);
      for (const d of m.detail) {
        for (const st of new Set([d.style, ...d.walls.map((w) => w.style)])) {
          st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined;
          st.ground = st.top = st.second = undefined; st.bands = false; st.cornice = 0;
          reg(d, st);
        }
        for (const w of d.walls) w.bays = undefined;
      }
      plans.set(m, p);
    },
    build(k) {
      const p = plans.get(k.raw.model);
      if (!p) return;
      for (const S of p.sides) if (S.parts.length) { const w = k.walls.find((q) => q.raw === S.w); if (w) for (const f of S.parts) f(w, k); }
      for (const f of p.parts) f(k);
    },
    draw(k) {
      const p = plans.get(k.model);
      if (!p) return;
      const b: MeshBuf = k.m, coarse = b.coarse;
      b.coarse = false;
      for (const S of p.sides) {
        if (S.i !== k.index || !S.draws.length) continue;
        const P = new Pen(b, S.e, k.model.base, k.fine ? k.lod : Math.max(1, k.lod), k.gr);
        P.masonry = !!k.bw; P.close = !!k.close; P.k = k; P.like = p.like;
        for (const f of S.draws) f(P);
      }
      b.coarse = coarse;
    },
    collide(k) {
      const p = plans.get(k.model);
      if (!p) return;
      for (const S of p.sides) if (S.i === k.index && S.solids.length) { const P = new Pen(k.m, S.e, k.model.base, 0); for (const f of S.solids) f(P); }
    },
  });
}
