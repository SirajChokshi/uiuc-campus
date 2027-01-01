import { outside, union } from '../carve.ts';
import type { Fit } from '../place.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { ALL, B, L, MAT, R, T, dim, hash, hideDoorLamp, isCol, paint, part, type Brush } from '../realism/mf-parts-core.ts';
import type { KitDoor, KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { material } from '../style.ts';
import { MODE, SURF, TRIM, type City, type Door, type Edge, type Model, type P3, type Surf, type Wall, type Win } from './_api.ts';

export { ALL, B, L, MAT, R, T, dim, hash, paint, type Brush };
export type Side4 = 'N' | 'E' | 'S' | 'W';
export const sideOf = (e: Edge): Side4 => (Math.abs(e.nz) > Math.abs(e.nx) ? (e.nz > 0 ? 'S' : 'N') : e.nx > 0 ? 'E' : 'W');
export const mat = (name: string, c: number): Surf => material(name, '#' + c.toString(16).padStart(6, '0'), paint(c));
export const OVER = { over: true };

export interface Kind {
  w: number; h: number;
  cols?: number; rows?: number;
  group?: number;
  frame?: number; recess?: number; lit?: number; fw?: number;
  cased?: boolean; sill?: boolean; lintel?: boolean; hung?: boolean; trim?: number;
}
export interface Hole { s0: number; s1: number; y0: number; y1: number; o: number; kind: Kind; on: Surf; tag: string; row: number }
interface Col { c: number; y: number; n: number; fh: number; kind: Kind; on?: Surf; tag: string }

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const laid = new WeakMap<Wall, Hole[]>();
export const holes = (w: KitWall): Hole[] => laid.get(w.raw) ?? [];

export class Layout {
  private ids = new Map<string, number>();
  private n = 0;
  readonly city: City; readonly m: Model; readonly frame: number; readonly glass: number;
  shed = 0.3;
  constructor(city: City, m: Model, frame: number, glass = 0x4a5a64) { this.city = city; this.m = m; this.frame = frame; this.glass = glass; }
  walls(mass = 0) { return (this.m.detail?.[mass]?.walls ?? []).filter((w) => w.runs.some((r) => r.hide < this.m.masses[mass].y1 - 0.5)).map((w) => new Face(this, w, mass)); }
  id(win: Win) {
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return id;
  }
  next() { return this.n++; }
  win(k: Kind, fh: number, sill: number): Win {
    const like = this.m.detail![0].style.win, frame = k.frame ?? this.frame;
    return {
      mode: MODE.punched, floorH: fh, w: k.w, h: k.h, sill, recess: k.recess ?? 0.14, deep: true,
      cols: k.cols ?? 1, rows: k.rows ?? 1, barred: true, trim: k.trim ?? frame, frame, frameW: k.fw ?? 0.07,
      trimBits: (k.cased ? TRIM.surround : 0) | (k.sill ? TRIM.sill : 0) | (k.lintel ? TRIM.lintel : 0) | (k.hung ? TRIM.rail : 0),
      seed: like.seed, lit: k.lit ?? 0.5, room: like.room, band: 0, glass: this.glass, group: k.group ?? 1, shutter: like.shutter, accent: like.accent,
      fit: 0, uneven: 0, base: this.m.base,
    };
  }
}

const q = (v: number) => Math.round(v * 1000) / 1000;

export class Face {
  readonly lay: Layout; readonly w: Wall; readonly mass: number; readonly L: number; readonly side: Side4;
  readonly y0: number; readonly top: number;
  readonly doors: Door[];
  readonly mid: [number, number];
  private cols: Col[] = [];
  private list: Hole[] = [];
  constructor(lay: Layout, w: Wall, mass: number) {
    this.lay = lay; this.w = w; this.mass = mass; this.L = w.e.len; this.side = sideOf(w.e);
    const Q = lay.m.masses[mass];
    this.y0 = Q.y0 - lay.m.base; this.top = Q.y1 - lay.m.base;
    this.doors = (lay.m.doors ?? []).filter((o) => o.wall === w);
    this.mid = [(w.e.a[0] + w.e.b[0]) / 2, (w.e.a[1] + w.e.b[1]) / 2];
    laid.set(w, this.list);
  }
  get wall() { return this.w.style.wall; }
  s(x: number, z: number) { const e = this.w.e; return (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz; }
  near(x: number, z: number, r = 1.5) { return Math.hypot(this.mid[0] - x, this.mid[1] - z) < r; }
  private Y(y: number) { return y + this.lay.m.base; }
  coat(a: number, b: number, surf: Surf, y0 = -1e4, y1 = 1e4) {
    const fit = fitOf(this.w), lo = y0 <= this.y0 ? -1e4 : this.Y(y0), hi = y1 > 1e3 ? 1e4 : this.Y(y1);
    const open = fit.portals.filter((p) => p.top > lo && p.s1 > a && p.s0 < b);
    const s0 = Math.max(0, a), s1 = Math.min(this.L, b);
    for (const [u, v] of outside(s0, s1, union(open.map((p): [number, number] => [p.s0, p.s1])))) fit.cuts.push({ s0: u, s1: v, y0: lo, y1: hi, coat: surf, blank: true });
    for (const p of open) if (p.top < hi) fit.cuts.push({ s0: Math.max(s0, p.s0), s1: Math.min(s1, p.s1), y0: p.top, y1: hi, coat: surf, blank: true });
    return this;
  }
  col(c: number, y: number, kind: Kind, n = 1, fh = 3, on?: Surf, tag = '') { this.cols.push({ c, y, n, fh, kind, on, tag }); return this; }
  row(a: number, b: number, count: number, y: number, kind: Kind, n = 1, fh = 3, on?: Surf, tag = '') {
    for (let i = 0; i < count; i++) this.col(a + ((b - a) * (i + 0.5)) / count, y, kind, n, fh, on, tag);
    return this;
  }
  bay(a: number, b: number, y0: number, y1: number, depth: number, surf: Surf, o: { kind?: Kind; y?: number; rows?: number; fh?: number; count?: number; pitch?: number; c?: number; tag?: string; entered?: boolean } = {}) {
    const fit = fitOf(this.w), k = o.kind, rows = o.rows ?? 1, fh = o.fh ?? 3, count = o.count ?? 1;
    const s0 = this.Y(y0), s1 = this.Y(y1);
    fit.cuts.push({ s0: a, s1: b, y0: y0 <= this.y0 + 0.01 ? -1e4 : s0, y1: s1 });
    const base = { src: {}, index: this.lay.next(), s0: a, s1: b, y0: s0, y1: s1, wall: surf, depth, entered: o.entered };
    if (!k) { fit.panels.push({ ...base, id: 0, rows: 0, n: 0, bw: 1, a, base: s0, pattern: 'none', blank: true }); return this; }
    const c = o.c ?? (a + b) / 2, bw = q(Math.min(Math.floor(((2 * Math.min(c - a, b - c)) / count) * 1000) / 1000, o.pitch ?? 1e9)), start = c - (bw * count) / 2;
    const y = o.y ?? y0 + 0.8, under = y - y0, over = y1 - (y + (rows - 1) * fh + k.h);
    const pitch = rows > 1 ? fh : Math.min(fh, q(under + k.h + over)), slack = pitch - k.h;
    const sill = q(Math.max(0.05, Math.min(under, slack - 0.05, Math.max(Math.min(0.6, slack / 2), slack - over))));
    const grid = (kind: Kind, lo: number, hi: number, at: number, n: number, step: number, sl: number) => {
      const win = this.lay.win(kind, step, sl);
      fit.panels.push({ ...base, index: this.lay.next(), y0: lo, y1: hi, win, id: this.lay.id(win), rows: n, n: count, bw, a: start, base: this.Y(at - sl), pattern: 'punched', blank: false });
    };
    if (rows > 1 && slack - sill > over + 0.005) {
      const cut = y + (rows - 1) * fh - sill;
      grid(k, s0, this.Y(cut), y, rows - 1, fh, sill);
      grid(k, this.Y(cut), s1, cut + sill, 1, q(sill + k.h + over), sill);
    } else grid(k, s0, s1, y, rows, pitch, sill);
    for (let r = 0; r < rows; r++) for (let i = 0; i < count; i++) {
      const x = start + bw * (i + 0.5);
      this.list.push({ s0: x - k.w / 2, s1: x + k.w / 2, y0: y + r * fh, y1: y + r * fh + k.h, o: depth, kind: k, on: surf, tag: o.tag ?? '', row: r });
    }
    return this;
  }
  dry(a = 0, b = this.L) { fitOf(this.w).cuts.push({ s0: a, s1: b, y0: this.Y(this.top + 60), y1: this.Y(this.top + 61) }); return this; }
  done() {
    const fit = fitOf(this.w);
    for (const c of this.cols) {
      const k = c.kind, a = c.c - k.w / 2, b = c.c + k.w / 2;
      if (a < 0.1 || b > this.L - 0.1) continue;
      const ok = (r: number) => {
        const lo = c.y + r * c.fh, hi = lo + k.h;
        if (hi > this.top - 0.08 || lo < this.y0 + 0.05) return false;
        if (!this.w.runs.some((u) => u.s0 <= a + 0.01 && u.s1 >= b - 0.01 && u.hide < this.Y(lo) - 0.1)) return false;
        if (this.doors.some((o) => Math.abs(o.s - c.c) < o.w / 2 + k.w / 2 + 0.3 && this.Y(lo) < o.ground + o.rise + o.h + 0.4)) return false;
        return !(this.w.fit?.portals ?? []).some((p) => p.s0 < b && p.s1 > a && p.top > this.Y(lo) - 0.2);
      };
      const mine = c.y + (c.n - 1) * c.fh + k.h, endOf = (o: Col) => o.y + (o.n - 1) * o.fh + o.kind.h;
      let half = Math.min(k.w / 2 + 0.2, c.c - 0.02, this.L - c.c - 0.02);
      for (const o of this.cols) if (o !== c && o.y < mine + 0.1 && c.y < endOf(o) + 0.1) half = Math.min(half, (Math.abs(o.c - c.c) + (k.w - o.kind.w) / 2) / 2 - 0.002);
      for (const o of this.doors) if (this.Y(c.y) < o.ground + o.rise + o.h + 0.4) half = Math.min(half, Math.abs(o.s - c.c) - o.w / 2 - 0.15);
      for (const p of fit.panels) if (p.depth && p.y0 < this.Y(mine) && p.y1 > this.Y(c.y)) half = Math.min(half, Math.max(p.s0 - c.c, c.c - p.s1) - 0.002);
      const cell = Math.max(q(k.w + 0.09), Math.floor(half * 40 + 1e-6) / 20);
      const s0 = c.c - cell / 2, s1 = c.c + cell / 2, on = c.on ?? this.wall;
      let floor = this.y0, ceil = this.top;
      for (const o of this.cols) if (o !== c && Math.abs(o.c - c.c) < cell / 2 + o.kind.w / 2 + 0.2) {
        if (endOf(o) <= c.y) floor = Math.max(floor, (endOf(o) + c.y) / 2 + 0.005);
        if (o.y >= mine) ceil = Math.min(ceil, (mine + o.y) / 2 - 0.005);
      }
      for (const p of fit.panels) if (p.depth && p.s0 < s1 && p.s1 > s0) {
        const lo = p.y0 - this.lay.m.base, hi = p.y1 - this.lay.m.base;
        if (hi <= c.y) floor = Math.max(floor, hi + 0.005);
        if (lo >= mine) ceil = Math.min(ceil, lo - 0.005);
      }
      const lay = (r: number, e: number, fh: number, sill: number) => {
        const win = this.lay.win(k, fh, sill), lo = c.y + r * c.fh - sill, hi = lo + (e - r) * fh;
        fit.cuts.push({ s0, s1, y0: this.Y(lo), y1: this.Y(hi) });
        fit.panels.push({ src: {}, index: this.lay.next(), s0, s1, y0: this.Y(lo), y1: this.Y(hi), wall: on, depth: 0, win, id: this.lay.id(win), rows: e - r, n: 1, bw: cell, a: s0, base: this.Y(lo), pattern: 'punched', blank: false });
        for (let i = r; i < e; i++) this.list.push({ s0: a, s1: b, y0: c.y + i * c.fh, y1: c.y + i * c.fh + k.h, o: 0, kind: k, on, tag: c.tag, row: i });
      };
      const pad = k.cased || k.sill ? 0.2 : 0.05, fh = Math.max(c.fh, q(k.h + 2 * pad));
      for (let r = 0; r < c.n;) {
        if (!ok(r)) { r++; continue; }
        let e = r + 1;
        while (e < c.n && ok(e)) e++;
        const under = Math.max(0.05, c.y + r * c.fh - floor), over = Math.max(0.05, ceil - (c.y + (e - 1) * c.fh + k.h)), slack = fh - k.h;
        const sill = q(Math.max(0.05, Math.min(Math.floor(under * 100) / 100, Math.max(Math.min(this.lay.shed, slack / 2), Math.ceil((slack - over) * 100) / 100))));
        if (slack - sill <= over + 1e-6) lay(r, e, fh, sill);
        else {
          if (e - r > 1) lay(r, e - 1, fh, sill);
          const s2 = q(Math.max(0.05, Math.min(sill, this.lay.shed)));
          lay(e - 1, e, q(s2 + k.h + Math.max(0.05, Math.floor(over * 100) / 100)), s2);
        }
        r = e;
      }
    }
    return this;
  }
}

export const pen = (w: KitWall, draw: (g: Brush) => void, solid?: (g: Brush) => void) => part(w, [0, w.length, 0, w.top, 0, 1], OVER, draw, solid);
export const groundOn = (k: SiteKit, w: KitWall, s: number, o = 0.5) => { const [x, , z] = w.at(s, 0, o); return k.groundAt(x, z); };
export const footOf = (w: KitWall, s: number) => w.runs.find((r) => r.s0 <= s && r.s1 >= s)?.ground ?? 0;

export function band(g: Brush, w: KitWall, surf: Surf, y0: number, y1: number, d: number, pad = 0.25) {
  if (g.lod > 1) return;
  g.use(surf);
  for (const r of w.runs) {
    if (r.y0 > y0 + 0.01) continue;
    const t: [number, number][] = w.doors.filter((o) => o.y1 + 0.2 > y0).map((o) => [o.s0 - pad, o.s1 + pad]);
    for (const p of w.raw.fit?.panels ?? []) if (p.depth && p.y0 - w.kit.model.base < y1 && p.y1 - w.kit.model.base > y0) t.push([p.s0, p.s1]);
    for (const [a, b] of outside(r.s0, r.s1, union(t))) g.box(a, b, y0, y1, 0, d, 0, g.hi ? B | T : 0);
  }
}
export function corners(g: Brush, w: KitWall, surf: Surf, y0: number, y1: number, cw = 0.12) {
  if (g.lod > 1) return;
  g.use(surf);
  for (const r of w.runs) {
    const lo = Math.max(y0, r.y0);
    if (r.s0 < 0.05) g.box(-0.025, cw, lo, y1, 0, 0.025, 0, L | R);
    if (r.s1 > w.length - 0.05) g.box(w.length - cw, w.length + 0.025, lo, y1, 0, 0.025, 0, L | R);
  }
}

export function door(w: KitWall, d: KitDoor, o: DoorOpts & { lit?: boolean }) {
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor, d.y1 + 0.8);
  if (o.lit ?? d.main) w.castLight(d.s, d.y1 + 0.1, d.o + 1.0, { intensity: 2.2, range: 9 });
  return craftDoor(w, d, { over: true, casing: 'plain', casingW: 0.1, ...o });
}
export const shut = (w: KitWall, s: number, y: number, o: DoorOpts, W = 0.92, H = 2.08) => craftDoor(w, { s0: s - W / 2, s1: s + W / 2, y0: y, y1: y + H }, { over: true, keep: true, solid: false, casing: 'plain', casingW: 0.1, ...o });

export function lamp(g: Brush, s: number, y: number, o = 0, body: Surf = MAT.iron) {
  if (g.lod > 1) return;
  if (g.hi) { g.use(body).box(s - 0.08, s + 0.08, y + 0.1, y + 0.14, o, o + 0.17, 0); g.box(s - 0.08, s + 0.08, y - 0.13, y - 0.1, o, o + 0.17, 0); }
  g.use(MAT.lamp).box(s - 0.065, s + 0.065, y - 0.1, y + 0.1, o, o + 0.155, 0, L | R);
}
export function downlight(g: Brush, s: number, y: number, o: number, r = 0.14) {
  if (g.lod > 1) return;
  g.use(MAT.lamp).q([s - r, y - 0.02, o - r], [s + r, y - 0.02, o - r], [s + r, y - 0.02, o + r], [s - r, y - 0.02, o + r], [0, -1, 0]);
}
export function number(w: KitWall, text: string, s: number, y: number, o = 0, h = 0.18, bg = '#2b2a28', fg = '#f0ece2') {
  const W = Math.max(0.4, text.length * h * 0.75 + 0.12);
  w.sign(text, s, y, W, h * 1.25, { o: o + 0.03, fg, bg, over: true });
}

export function gableRoof(g: Brush, a: number, b: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf, over = 0.2, o0 = 0, flat = 0, open = false) {
  const c = (a + b) / 2, k = rise / ((b - a) / 2 - flat), e = over, yo = y - e * k, f = d + over, t = 0.16;
  g.use(face).poly(flat ? [[a, y - 0.05], [b, y - 0.05], [c + flat, y + rise + 0.04], [c - flat, y + rise + 0.04]] : [[a - 0.03, y - 0.05], [b + 0.03, y - 0.05], [c, y + rise + 0.05]], d - 0.01);
  g.use(trim);
  if (!open) { g.q([a - e, yo, o0], [b + e, yo, o0], [b + e, yo, f], [a - e, yo, f], [0, -1, 0], 0.8); g.front(a - e, b + e, yo - 0.02, y + 0.02, f); }
  if (flat) {
    g.use(roof).q([c - flat, y + rise + t, o0], [c + flat, y + rise + t, o0], [c + flat, y + rise + t, f], [c - flat, y + rise + t, f], [0, 1, 0]);
    g.use(trim).front(c - flat, c + flat, y + rise - 0.03, y + rise + t, f + 0.01);
    g.q([c - flat, y + rise - 0.03, d - 0.02], [c + flat, y + rise - 0.03, d - 0.02], [c + flat, y + rise - 0.03, f], [c - flat, y + rise - 0.03, f], [0, -1, 0], 0.8);
  }
  for (const dir of [-1, 1]) {
    const x = dir < 0 ? a - e : b + e, p = c + dir * flat;
    g.use(roof).q([x, yo + t, o0], [x, yo + t, f], [p, y + rise + t, f], [p, y + rise + t, o0], [dir * k, 1, 0]);
    g.use(trim);
    g.q([x, yo - 0.03, o0], [x, yo - 0.03, f], [x, yo + t, f], [x, yo + t, o0], [dir, 0, 0]);
    g.q([x, yo - 0.03, f + 0.01], [p, y + rise - 0.03, f + 0.01], [p, y + rise + t, f + 0.01], [x, yo + t, f + 0.01], [0, 0, 1]);
    if (g.lod < 2) g.q([x, yo - 0.03, d - 0.02], [x, yo - 0.03, f], [p, y + rise - 0.03, f], [p, y + rise - 0.03, d - 0.02], [-dir * k, -1, 0], 0.8);
  }
}
export function shedRoof(g: Brush, a: number, b: number, y: number, d: number, drop: number, roof: Surf, trim: Surf, t = 0.16) {
  g.use(roof).q([a, y + t, 0], [b, y + t, 0], [b, y - drop + t, d], [a, y - drop + t, d], [0, 1, drop / d]);
  g.use(trim);
  g.q([a, y, 0], [b, y, 0], [b, y - drop, d], [a, y - drop, d], [0, -1, 0], 0.8);
  g.front(a, b, y - drop, y - drop + t, d);
  for (const [x, dir] of [[a, -1], [b, 1]] as const) g.q([x, y, 0], [x, y - drop, d], [x, y - drop + t, d], [x, y + t, 0], [dir, 0, 0]);
}
export function skirt(g: Brush, a: number, b: number, y: number, d: number, rise: number, roof: Surf, trim: Surf, ea = 0, eb = 0) {
  const t = 0.16;
  g.use(roof).q([a, y + t + rise, 0], [b, y + t + rise, 0], [b + eb, y + t, d], [a - ea, y + t, d], [0, d, rise]);
  g.use(trim);
  g.front(a - ea, b + eb, y, y + t, d);
  g.q([a, y, 0], [b, y, 0], [b + eb, y, d], [a - ea, y, d], [0, -1, 0], 0.8);
  if (!ea) g.q([a, y, 0], [a, y, d], [a, y + t, d], [a, y + t + rise, 0], [-1, 0, 0]);
  if (!eb) g.q([b, y, 0], [b, y, d], [b, y + t, d], [b, y + t + rise, 0], [1, 0, 0]);
}
export function post(g: Brush, s: number, o: number, y0: number, y1: number, t: number, surf: Surf) {
  const h = t / 2;
  g.use(surf).cube(s - h, s + h, y0, y1, o - h, o + h, 0, L | R);
  if (g.close) { g.cube(s - h - 0.02, s + h + 0.02, y0, y0 + 0.2, o - h - 0.02, o + h + 0.02, 0, L | R | T); g.cube(s - h - 0.02, s + h + 0.02, y1 - 0.12, y1, o - h - 0.02, o + h + 0.02, 0, L | R | B); }
}
export function slab(g: Brush, surf: Surf, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under?: Surf, sides = ALL) {
  g.use(surf).block(a, b, y0, y1, o0, o1, 0, 1, under ? sides & ~B : sides, 0.85);
  if (under) g.use(under).q([a, y0, o0], [b, y0, o0], [b, y0, o1], [a, y0, o1], [0, -1, 0], 0.8);
}
export function lift(m: Model, o: Door, y: number) { o.ground = m.base + y; o.rise = 0; o.ramp = false; o.kind = 'flush'; }

export function guard(g: Brush, surf: Surf, a: P3, b: P3, o: { h?: number; gap?: number; wood?: boolean; far?: number } = {}) {
  const h = o.h ?? 1.0, wood = !!o.wood, up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  if (g.lod > 1) return;
  g.use(surf);
  g.bar(up(a, h), up(b, h), wood ? 0.13 : 0.05, wood ? 0.05 : 0.04);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
  g.bar(up(a, 0.1), up(b, 0.1), wood ? 0.05 : 0.03, wood ? 0.08 : 0.03);
  const gap = o.gap ?? 0.16, n = Math.max(1, Math.round(len / (g.close ? gap : g.hi ? gap * 1.6 : o.far ?? 1.0)));
  for (let i = 1; i < n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, q = a[2] + (b[2] - a[2]) * t;
    if (wood && g.close) g.use(surf, 0.88 + 0.2 * hash(s, q)).bar([s, y + 0.1, q], [s, y + h, q], 0.04);
    else g.strip(s, y + 0.1, y + h, q, wood ? 0.045 : g.hi ? 0.022 : 0.05, ns, no);
  }
}
export function flight(g: Brush, surf: Surf, tread: Surf, s0: number, y0: number, s1: number, y1: number, o0: number, o1: number) {
  g.use(surf);
  for (const o of [o0, o1]) g.bar([s0, y0 - 0.08, o], [s1, y1 - 0.08, o], 0.05, 0.2, 1, true);
  const n = Math.round((y1 - y0) / 0.19);
  g.use(tread);
  if (g.hi) for (let i = 1; i < n; i++) {
    const t = i / n, s = s0 + (s1 - s0) * t, y = y0 + (y1 - y0) * t, hw = Math.abs(s1 - s0) / n / 2;
    g.block(s - hw, s + hw, y - 0.04, y, o0, o1, 0, 1, g.close ? ALL : T | L | R, 0.9);
  } else g.q([s0, y0, o0], [s1, y1, o0], [s1, y1, o1], [s0, y0, o1], [0, 1, 0]);
  for (const o of [o0, o1]) guard(g, surf, [s0, y0, o], [s1, y1, o], { h: 0.95 });
}
export function wallAC(g: Brush, s: number, y: number, W = 0.62, H = 0.38, d = 0.08, c = 0xcfcac0) {
  if (g.lod > 1) return;
  g.use(paint(c)).box(s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, d, 0);
  g.use(paint(c, SURF.louver), 0.62).front(s - W / 2 + 0.05, s + W / 2 - 0.05, y - H / 2 + 0.05, y + H / 2 - 0.05, d + 0.01);
}
export function spout(g: Brush, s: number, y0: number, y1: number, surf: Surf, o = 0) {
  if (g.lod > 1) return;
  g.use(surf).post(s, 0.09, y0 + 0.15, y1, o + 0.12, o + 0.02, 1, !g.hi);
  if (g.hi) g.bar([s, y0 + 0.25, o + 0.08], [s, y0 + 0.1, o + 0.4], 0.09, 0.09);
}
export function meters(g: Brush, s: number, y: number, n: number, top: number, foot = 0) {
  if (g.lod > 1) return;
  const W = n * 0.3, m = paint(0x8e9294, SURF.metal);
  g.use(m).box(s - W / 2, s + W / 2, y - 0.25, y + 0.25, 0, 0.12, 0);
  g.post(s, 0.05, foot - 0.1, top, 0.07, 0.02, 1, !g.hi);
  if (!g.hi) return;
  g.box(s - 0.08, s + 0.08, top - 0.15, top, 0, 0.14, 0);
  g.use(paint(0xb8c0c2, SURF.glass));
  for (let i = 0; i < n; i++) g.disc(s - W / 2 + 0.15 + i * 0.3, y, 0.12, 0.22, 0.09, g.close ? 8 : 6);
}
export function mailboxes(g: Brush, s: number, y: number, cols: number, rows: number) {
  if (g.lod > 1) return;
  const W = cols * 0.26, H = rows * 0.16, a = s - W / 2, y0 = y - H / 2;
  g.use(MAT.steel).box(a, a + W, y0, y0 + H, 0, 0.16, 0);
  if (!g.hi) return;
  g.use(MAT.dark);
  for (let i = 1; i < cols; i++) g.front(a + i * 0.26 - 0.01, a + i * 0.26 + 0.01, y0, y0 + H, 0.17);
  for (let j = 1; j < rows; j++) g.front(a, a + W, y0 + j * 0.16 - 0.01, y0 + j * 0.16 + 0.01, 0.172);
}
export function fence(k: SiteKit, w: KitWall, pts: [number, number][], h: number, surf: Surf) {
  const ys = pts.map(([s, o]) => groundOn(k, w, s, o));
  pen(w, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], len = Math.hypot(s1 - s0, o1 - o0), n = Math.max(1, Math.round(len / 2.4)), y = Math.min(ys[i], ys[i + 1]);
      g.use(surf, 0.95).bar([s0, y + h / 2 - 0.1, o0], [s1, y + h / 2 - 0.1, o1], 0.05, h + 0.1);
      if (!g.hi) continue;
      g.use(surf).bar([s0, y + h - 0.05, o0], [s1, y + h - 0.05, o1], 0.09, 0.1);
      for (let j = 0; j <= n; j++) { const s = s0 + ((s1 - s0) * j) / n, o = o0 + ((o1 - o0) * j) / n; g.cube(s - 0.07, s + 0.07, y - 0.3, y + h + 0.1, o - 0.07, o + 0.07, 0, L | R | T); }
    }
  }, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], y = ys[i];
      g.solid(Math.min(s0, s1) - 0.05, Math.max(s0, s1) + 0.05, y - 0.3, y + h, Math.min(o0, o1) - 0.05, Math.max(o0, o1) + 0.05);
    }
  });
}
export function chair(g: Brush, s: number, y: number, o: number, c: number) {
  g.use(MAT.iron);
  for (const x of [s - 0.22, s + 0.22]) { g.bar([x, y, o + 0.25], [x, y + 0.85, o - 0.28], 0.025); g.bar([x, y, o - 0.25], [x, y + 0.45, o + 0.22], 0.025); }
  g.use(paint(c));
  for (const dir of [1, -1]) {
    g.q([s - 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.45, o + 0.2], [s - 0.22, y + 0.45, o + 0.2], [0, dir, 0]);
    g.q([s - 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.85, o - 0.28], [s - 0.22, y + 0.85, o - 0.28], [0, 0, dir]);
  }
}
const SEATS = [0x2f4a6a, 0x8a3a30, 0x3e5a44, 0xd8d6d0, 0x33363a];
export function things(g: Brush, s: number, y: number, o: number, seed: number) {
  if (!g.hi) return;
  const h = hash(seed, y * 3.1), c = SEATS[Math.floor(hash(y, seed) * SEATS.length)];
  if (h < 0.3) chair(g, s, y, o, c);
  else if (h < 0.55) { g.use(paint(0x9a5a40)).cyl(s, o, y, y + 0.35, 0.14, 6, 0.19); g.use(MAT.leaf).ball(s, y + 0.55, o, 0.26, 6, 1.1, 3); }
  else if (h < 0.8) { g.use(paint(c)).cube(s - 0.3, s + 0.3, y, y + 0.38, o - 0.2, o + 0.2, 0, L | R); g.use(MAT.white).cube(s - 0.32, s + 0.32, y + 0.38, y + 0.43, o - 0.22, o + 0.22, 0, L | R | T); }
}
export function bike(g: Brush, s: number, y: number, o: number, c: number) {
  if (!g.hi) return;
  const n = g.close ? 10 : 6, r = 0.33;
  g.use(MAT.dark);
  for (const x of [s - 0.52, s + 0.52]) for (let i = 0; i < n; i++) {
    const p = (i / n) * Math.PI * 2, q = ((i + 1) / n) * Math.PI * 2;
    g.bar([x + r * Math.cos(p), y + r + r * Math.sin(p), o], [x + r * Math.cos(q), y + r + r * Math.sin(q), o], 0.035);
  }
  const A: P3 = [s - 0.52, y + r, o], B2: P3 = [s - 0.05, y + 0.3, o], C: P3 = [s - 0.2, y + 0.85, o], D: P3 = [s + 0.38, y + 0.85, o], E: P3 = [s + 0.52, y + r, o];
  g.use(paint(c));
  for (const [p, q] of [[A, B2], [B2, C], [A, C], [C, D], [B2, D], [D, E]] as [P3, P3][]) g.bar(p, q, 0.035);
  g.use(MAT.dark).bar([s - 0.32, y + 0.92, o], [s - 0.1, y + 0.92, o], 0.12, 0.05); g.bar([s + 0.36, y + 0.98, o - 0.28], [s + 0.36, y + 0.98, o + 0.28], 0.03);
}
export { isCol };
export function racks(k: SiteKit, w: KitWall, s: number, o: number, n: number, surf: Surf = MAT.iron) {
  pen(w, (g) => {
    if (!g.hi) return;
    g.use(surf);
    for (let i = 0; i < n; i++) {
      const x = s + i * 0.9, y = groundOn(k, w, x, o);
      g.tube([[x, y - 0.1, o - 0.35], [x, y + 0.7, o - 0.35], [x, y + 0.8, o - 0.25], [x, y + 0.8, o + 0.25], [x, y + 0.7, o + 0.35], [x, y - 0.1, o + 0.35]], 0.025, 5, false);
    }
  });
}
export function handrail(g: Brush, surf: Surf, a: P3, b: P3, h = 0.9) {
  if (g.lod > 1) return;
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  g.use(surf).bar(up(a, h), up(b, h), 0.045);
  if (g.hi) g.bar(up(a, h / 2), up(b, h / 2), 0.03);
  for (const p of [a, b]) g.bar(up(p, -0.1), up(p, h), 0.045);
}
export function coping(g: Brush, w: KitWall, surf: Surf, top: number, h = 0.16, d = 0.05) {
  if (g.lod > 1) return;
  g.use(surf).box(-d, w.length + d, top - h, top + 0.03, -0.25, d, 0);
}
export function baysOn(w: KitWall): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const p of w.raw.fit?.panels ?? []) if (p.depth && p.win && !out.some((b) => b[0] === p.s0)) out.push([p.s0, p.s1, p.depth]);
  return out;
}
