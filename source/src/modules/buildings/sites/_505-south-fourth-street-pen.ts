import * as Signs from '../realism/mf-craft-signs.ts';
import { MODE, SURF, at, mixc, pt2, shade, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Surf, type Wall } from './_api.ts';

export type V = [number, number, number];
export interface R { s0: number; s1: number; y0: number; y1: number }

export const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
export const dim = (c: Surf, k: number): Surf => ({ s: c.s, c: shade(c.c, k) });
export const rectAt = (s: number, y: number, w: number, h: number): R => ({ s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h });
export const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export const tint = (c: number, stain: number, t: number, k: number) => shade(mixc(c, stain, clamp(t)), k);
export const GLOW = paint(0xffd29a, SURF.lamp);
export const DARK = paint(0x26272a);

export function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), k = seed * 17.3;
  const p = hash(i + k, j), q = hash(i + 1 + k, j), r = hash(i + k, j + 1), t = hash(i + 1 + k, j + 1);
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}

export function bare(w: Wall) {
  w.fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
}

export function wallAt(model: Model, x: number, z: number): Wall {
  let best = model.detail![0].walls[0], bd = Infinity;
  for (const d of model.detail!) for (const w of d.walls) {
    const dist = Math.hypot((w.e.a[0] + w.e.b[0]) / 2 - x, (w.e.a[1] + w.e.b[1]) / 2 - z);
    if (dist < bd) { bd = dist; best = w; }
  }
  return best;
}

export interface Tone { at(s: number, y: number): number; pitch: number; rows: number[]; cols: number[] }

const COURSES = 1.1;

export function kept(t: Tone): Tone {
  const seen = new Map<number, number>();
  return { ...t, at(s, y) {
    const key = Math.round(s * 100) * 10000 + Math.round(y * 100) + 1000;
    let c = seen.get(key);
    if (c === undefined) seen.set(key, (c = t.at(s, y)));
    return c;
  } };
}

export interface Glaze { w: number; h: number; cols: number; rows: number; frame: number; fw?: number; floorH?: number; sill?: number; bits?: number }

export class Pen {
  k: MassSite; m: MeshBuf; e: Edge; Y: number; lod: number; near: boolean; close: boolean;
  constructor(k: MassSite, e: Edge) {
    this.k = k; this.m = k.m; this.e = e; this.Y = k.model.base; this.lod = k.col ? 1 : k.lod;
    this.near = this.lod === 0; this.close = this.near && k.close;
  }
  P(s: number, y: number, o = 0): P3 { return at(this.e, s, y + this.Y, o); }
  ground(s: number, o = 0.4) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z) - this.Y; }
  rect(c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.paint(c).wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o);
  }
  q(c: Surf, pts: V[], d: V) {
    const e = this.e;
    this.m.paint(c).faceTo(pts.map(([s, y, o]) => this.P(s, y, o)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
  }
  flat(c: Surf, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.q(c, [[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], [0, up, 0]); }
  cheek(c: Surf, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.q(c, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [dir, 0, 0]); }
  box(c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 'k') {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.rect(c, s0, s1, y0, y1, o1);
    if (!skip.includes('l')) this.cheek(c, s0, y0, y1, o0, o1, -1);
    if (!skip.includes('r')) this.cheek(c, s1, y0, y1, o0, o1, 1);
    if (!skip.includes('t')) this.flat(c, s0, s1, y1, o0, o1, 1);
    if (!skip.includes('b')) this.flat(c, s0, s1, y0, o0, o1, -1);
    if (!skip.includes('k')) this.q(c, [[s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0]], [0, 0, -1]);
  }
  reveal(c: Surf, r: R, b: number, o = 0) {
    this.cheek(c, r.s0, r.y0, r.y1, b, o, 1); this.cheek(c, r.s1, r.y0, r.y1, b, o, -1);
    this.flat(c, r.s0, r.s1, r.y0, b, o, 1); this.flat(c, r.s0, r.s1, r.y1, b, o, -1);
  }
  glaze(r: R, o: number, g: Glaze, wall: Surf, seed = 0) {
    const q = (v: number) => Math.round(v * 100) / 100, win = this.k.detail.style.win;
    const w = q(g.w), h = q(g.h), fh = q(g.floorH ?? g.h), sill = q(g.sill ?? 0), fw = g.fw ?? 0.05, bits = g.bits ?? 0;
    const id = this.k.kit.id(`b509|${w}|${h}|${fh}|${sill}|${g.cols}|${g.rows}|${g.frame}|${fw}|${bits}`, {
      mode: MODE.punched, floorH: fh, w, h, sill, recess: 0.06, cols: g.cols, rows: g.rows, trim: g.frame, trimBits: bits,
      frame: g.frame, frameW: fw, seed: 11, lit: 0.45, room: win.room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, barred: true,
      ...(g.floorH ? {} : { lift: h < 1.6 ? 0.9 : 0.25 }),
    });
    if (!id) { this.k.pane(this.e, r.s0, r.s1, r.y0 + this.Y, r.y1 + this.Y, o, { ...win, frame: g.frame }, g.cols > 1 ? undefined : MODE.punched); return; }
    const bw = r.s1 - r.s0;
    this.m.paint(wall, id, bw).wall(this.e, r.s0, r.s1, r.y0 + this.Y, r.y1 + this.Y, bw * (Math.floor(seed) % 37), sill + fh * (1 + (Math.floor(seed / 7) % 5)), o);
  }
  piece(c: Surf, a: number, b: number, lo: number, t0: number, t1: number, o: number, tone?: Tone, gr = 0) {
    if (b - a < 1e-3 || Math.max(t0, t1) - lo < 1e-3) return;
    const m = this.m, e = this.e;
    m.paint(c, 0, gr);
    if (!tone || !this.near) {
      const v0 = m.nv;
      m.wall(e, a, b, lo + this.Y, t0 + this.Y, a, lo, o, t1 + this.Y);
      for (let i = v0 * 10; i < m.nv * 10; i += 10) { m.f[i + 6] *= COURSES; m.f[i + 7] *= COURSES; }
      return;
    }
    const low = Math.min(t0, t1), parts = Math.max(1, Math.round((b - a) / tone.pitch)), extra = tone.cols.filter((c) => c > a + 0.15 && c < b - 0.15);
    const xs = [a, ...extra];
    for (let i = 1; i < parts; i++) { const x = a + ((b - a) * i) / parts; if (!extra.some((c) => Math.abs(c - x) < 0.3)) xs.push(x); }
    xs.push(b); xs.sort((p, q) => p - q);
    const n = xs.length;
    const ys = [lo, ...tone.rows.filter((y) => y > lo + 0.15 && y < low - 0.15)], rows = ys.length + 1, v0 = m.nv;
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const s = xs[i], y = j < ys.length ? ys[j] : t0 + ((t1 - t0) * (s - a)) / (b - a);
      m.col = tone.at(s, y);
      m.v(e.a[0] + e.tx * s + e.nx * o, y + this.Y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, s * COURSES, y * COURSES);
    }
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < n; i++) { const v = v0 + j * n + i; m.q(v, v + 1, v + n + 1, v + n); }
  }
  skin(c: Surf, s0: number, s1: number, lo: number, top: (s: number) => number, holes: R[], o = 0, tone?: Tone, gr = 0) {
    const list = [...holes].sort((p, q) => p.s0 - q.s0 || p.y0 - q.y0);
    let s = s0;
    for (let i = 0; i < list.length;) {
      const { s0: a, s1: b } = list[i];
      this.piece(c, s, a, lo, top(s), top(a), o, tone, gr);
      let y = lo;
      for (; i < list.length && Math.abs(list[i].s0 - a) < 1e-3; i++) { this.piece(c, a, b, y, list[i].y0, list[i].y0, o, tone, gr); y = list[i].y1; }
      this.piece(c, a, b, y, top(a), top(b), o, tone, gr);
      s = b;
    }
    this.piece(c, s, s1, lo, top(s), top(s1), o, tone, gr);
  }
  folds(xs: number[], y0: number, y1: number, o: number, col: (i: number, j: number) => number) {
    const m = this.m, e = this.e, v0 = m.nv, x = e.a[0] + e.nx * o, z = e.a[1] + e.nz * o;
    m.paint(paint(0xffffff));
    xs.forEach((s, i) => {
      const t = i === xs.length - 1 ? 0.006 : 0;
      m.col = col(i, 0); m.v(x + e.tx * s, y0 + this.Y, z + e.tz * s, e.nx, 0, e.nz, s, y0);
      m.col = col(i, 1); m.v(x + e.tx * s, y1 + this.Y, z + e.tz * s, e.nx + e.tx * t, 0, e.nz + e.tz * t, s, y1);
      if (i) { const v = v0 + i * 2; m.q(v - 2, v, v + 1, v - 1); }
    });
  }
  boards(c: Surf, s0: number, s1: number, y0: number, y1: number, o: number, pitch = 0.15) {
    if (!this.close) { this.rect(c, s0, s1, y0, y1, o); return; }
    const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n, xs: number[] = [], ks: number[] = [];
    for (let i = 0; i < n; i++) { xs.push(s0 + i * w, s0 + i * w + 0.03); ks.push(0.8, 0.97 + 0.06 * hash(i, y0)); }
    xs.push(s1); ks.push(0.9);
    this.folds(xs, y0, y1, o, (i, j) => shade(c.c, ks[i] * (j ? 1 : 0.95)));
  }
  lamp(body: Surf, s: number, y: number, o = 0, k = 1) {
    if (!this.near) return;
    const w = 0.06 * k, h = 0.11 * k, d = o + 0.12 * k;
    if (!this.close) { this.rect(GLOW, s - w, s + w, y - h, y + h, o + 0.05); return; }
    this.box(GLOW, s - w, s + w, y - h, y + h, o, d, 'ktb');
    for (const [lo, hi] of [[y + h, y + h + 0.04 * k], [y - h - 0.04 * k, y - h]]) this.box(body, s - w - 0.015, s + w + 0.015, lo, hi, o, d + 0.015);
  }
  vent(c: Surf, s: number, y: number) {
    if (!this.near) return;
    this.box(c, s - 0.06, s + 0.06, y - 0.06, y + 0.06, 0, 0.05, this.close ? 'k' : 'klrtb');
    if (this.close) this.rect(dim(c, 0.45), s - 0.045, s + 0.045, y - 0.05, y - 0.02, 0.054);
  }
  letters(text: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, flat = false) {
    if (!this.near) return;
    Signs.lettering(Signs.frame(this.k, this.e), text, s, y, { face: flat ? 'sans' : 'bold', h, w, color: fg, o, ...(flat ? { style: 'flat' as const } : { on: bg }) });
  }
  light(s: number, y: number, o: number, intensity: number, range: number) { this.k.castLight(this.P(s, y, o), { color: 0xffd29a, intensity, range }); }
}
