import { outside, union } from '../carve.ts';
import type { Fit } from '../place.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as P from '../realism/mf-parts.ts';
import { ALL, B, L, MAT, R, T, dim, hash, hideDoorLamp, isCol, keyOf, paint, part, stamped, type Brush } from '../realism/mf-parts-core.ts';
import type { KitDoor, KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { material } from '../style.ts';
import { MODE, SURF, TRIM, type City, type Door, type Edge, type Model, type P3, type Surf, type Wall, type Win } from './_api.ts';

export { MAT, dim, hash, paint, type Brush };
export type Side4 = 'N' | 'E' | 'S' | 'W';
export const sideOf = (e: Edge): Side4 => (Math.abs(e.nz) > Math.abs(e.nx) ? (e.nz > 0 ? 'S' : 'N') : e.nx > 0 ? 'E' : 'W');
export const mat = (name: string, c: number): Surf => material(name, '#' + c.toString(16).padStart(6, '0'), paint(c));
export const OVER = { over: true };

export interface Kind {
  w: number; h: number;
  mull?: number[]; rail?: number[];
  cols?: number; rows?: number;
  frame?: number; recess?: number; lit?: number;
  casing?: number; trim?: Surf; sill?: 'brick' | 'stone' | 'metal' | 'wood'; head?: 'steel' | 'soldier' | 'stone' | 'cap';
  shutters?: Surf; shutterW?: number;
  bar?: number;
}
export interface Hole { s0: number; s1: number; y0: number; y1: number; o: number; kind: Kind; on: Surf; tag: string; row: number }
interface Col { c: number; y: number; n: number; fh: number; kind: Kind; on?: Surf; tag: string }

const even = (d: number[] = []) => d.every((t, i) => Math.abs(t - (i + 1) / (d.length + 1)) < 0.02);
const native = (k: Kind) => !k.cols && !k.rows && !k.bar && even(k.mull) && even(k.rail);

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const laid = new WeakMap<Wall, Hole[]>();
export const holes = (w: KitWall): Hole[] => laid.get(w.raw) ?? [];

export class Layout {
  private ids = new Map<string, number>();
  private n = 0;
  readonly city: City; readonly m: Model; readonly frame: number; readonly glass: number;
  hand?: (w: Wall, h: Hole) => void;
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
      cols: k.cols ?? (native(k) ? (k.mull?.length ?? 0) + 1 : 1), rows: k.rows ?? (native(k) ? (k.rail?.length ?? 0) + 1 : 1), barred: true, trim: frame, trimBits: (k.rows ?? 0) > 2 && k.rail ? TRIM.rail : 0, frame, frameW: (k.cols ?? 0) > 1 ? 0.045 : 0.07,
      seed: like.seed, lit: k.lit ?? 0.5, room: like.room, band: 0, glass: this.glass, group: 1, shutter: like.shutter, accent: like.accent,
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
        if (!this.w.runs.some((u) => u.s0 <= a + 0.01 && u.s1 >= b - 0.01 && u.hide < this.Y(lo) - 0.1) && !(c.tag === 'over' && this.w.runs.every((u) => u.s1 <= a || u.s0 >= b || u.hide < this.Y(lo) - 0.1))) return false;
        if (this.doors.some((o) => Math.abs(o.s - c.c) < o.w / 2 + k.w / 2 + 0.3 && this.Y(lo) < o.ground + o.rise + o.h + 0.4)) return false;
        return !(this.w.fit?.portals ?? []).some((p) => p.s0 < b && p.s1 > a && p.top > this.Y(lo) - 0.2);
      };
      const mine = c.y + (c.n - 1) * c.fh + k.h, endOf = (o: Col) => o.y + (o.n - 1) * o.fh + o.kind.h;
      let half = Math.min(Math.max(k.w / 2 + 0.15, 1.3), c.c - 0.02, this.L - c.c - 0.02);
      for (const o of this.cols) if (o !== c && o.y < mine + 0.1 && c.y < endOf(o) + 0.1) half = Math.min(half, (Math.abs(o.c - c.c) + (k.w - o.kind.w) / 2) / 2 - 0.002);
      for (const o of this.doors) if (this.Y(c.y) < o.ground + o.rise + o.h + 0.4) half = Math.min(half, Math.abs(o.s - c.c) - o.w / 2 - 0.15);
      for (const p of fit.panels) if (p.depth && p.y0 < this.Y(mine) && p.y1 > this.Y(c.y)) half = Math.min(half, Math.max(p.s0 - c.c, c.c - p.s1) - 0.002);
      const cell = Math.max(q(k.w + 0.09), Math.floor(half * 40 + 1e-6) / 20);
      const s0 = c.c - cell / 2, s1 = c.c + cell / 2, on = c.on ?? this.wall;
      let floor = this.y0, ceil = this.top;
      for (const o of this.cols) if (o !== c && Math.abs(o.c - c.c) < Math.max(cell / 2, 1.3) + Math.max(o.kind.w / 2 + 0.15, 1.3)) {
        if (endOf(o) <= c.y) floor = Math.max(floor, (endOf(o) + c.y) / 2 + 0.005);
        if (o.y >= mine) ceil = Math.min(ceil, (mine + o.y) / 2 - 0.005);
      }
      for (const p of fit.panels) if (p.depth && p.s0 < s1 && p.s1 > s0) {
        const lo = p.y0 - this.lay.m.base, hi = p.y1 - this.lay.m.base;
        if (hi <= c.y) floor = Math.max(floor, hi + 0.005);
        if (lo >= mine) ceil = Math.min(ceil, lo - 0.005);
      }
      const hand = this.lay.hand;
      if (hand) {
        for (let r = 0; r < c.n; r++) if (ok(r)) { const h = { s0: a, s1: b, y0: c.y + r * c.fh, y1: c.y + r * c.fh + k.h, o: 0, kind: k, on, tag: c.tag, row: r }; this.list.push(h); hand(this.w, h); }
        continue;
      }
      const lay = (r: number, e: number, fh: number, sill: number) => {
        const win = this.lay.win(k, fh, sill), lo = c.y + r * c.fh - sill, hi = lo + (e - r) * fh;
        fit.cuts.push({ s0, s1, y0: this.Y(lo), y1: this.Y(hi) });
        fit.panels.push({ src: {}, index: this.lay.next(), s0, s1, y0: this.Y(lo), y1: this.Y(hi), wall: on, depth: 0, win, id: this.lay.id(win), rows: e - r, n: 1, bw: cell, a: s0, base: this.Y(lo), pattern: 'punched', blank: false });
        for (let i = r; i < e; i++) this.list.push({ s0: a, s1: b, y0: c.y + i * c.fh, y1: c.y + i * c.fh + k.h, o: 0, kind: k, on, tag: c.tag, row: i });
      };
      const fh = Math.max(c.fh, q(k.h + 0.1));
      for (let r = 0; r < c.n;) {
        if (!ok(r)) { r++; continue; }
        let e = r + 1;
        while (e < c.n && ok(e)) e++;
        const under = Math.max(0.05, c.y + r * c.fh - floor), over = Math.max(0.05, ceil - (c.y + (e - 1) * c.fh + k.h)), slack = fh - k.h;
        const sill = q(Math.max(0.05, Math.min(Math.floor(under * 100) / 100, Math.max(Math.min(0.5, slack / 2), Math.ceil((slack - over) * 100) / 100))));
        if (slack - sill <= over + 1e-6) lay(r, e, fh, sill);
        else {
          if (e - r > 1) lay(r, e - 1, fh, sill);
          const s2 = q(Math.max(0.05, Math.min(sill, 0.5)));
          lay(e - 1, e, q(s2 + k.h + Math.max(0.05, Math.floor(over * 100) / 100)), s2);
        }
        r = e;
      }
    }
    return this;
  }
}

export function dress(w: KitWall, keep?: (h: Hole) => boolean) {
  if (isCol(w)) return;
  const carved = !!w.kit.m.facade?.whole;
  for (const h of holes(w)) {
    if (keep && !keep(h)) continue;
    const k = h.kind, W = k.w, H = k.h, frame = paint(k.frame ?? 0xe8e6e0), trim = k.trim ?? frame, cw = k.casing ?? 0;
    const g0 = carved ? -Math.max(0.1, k.recess ?? 0.14) : 0, own = !native(k);
    const key = keyOf('oe', { own, m: (k.mull ?? []).join(), bw: k.bar, r: (k.rail ?? []).join(), cw, sill: k.sill, head: k.head, g0 }, W, H, frame, trim, h.on);
    stamped(w, key, h.s0, h.y0, [h.s0 - cw, h.s1 + cw, h.y0, h.y1, 0, 0.1], { o: h.o, over: true }, (g) => {
      if (g.hi) {
        g.use(frame);
        const f = g0 + (carved ? 0.09 : 0.025);
        if (own) {
          for (const t of k.mull ?? []) { const x = W * t, hw = (k.bar ?? 0.075) / 2; g.box(x - hw, x + hw, 0, H, g0, f, 0, L | R); }
          for (const t of k.rail ?? []) g.box(0.04, W - 0.04, H * t - 0.03, H * t + 0.03, g0, f - 0.012, 0, B | T);
        }
        if (own && carved && g.close) {
          g.use(frame, 0.94).frame(0, W, 0, H, 0.055, g0 + 0.04, g0, 0.95, ALL, 0.07);
          g.use(frame);
        }
        if (!carved) g.frame(0, W, 0, H, 0.06, 0.03, 0, 1, ALL, 0.06, false);
      } else if (own && k.mull?.length) {
        g.use(frame);
        for (const t of k.mull) g.front(W * t - 0.04, W * t + 0.04, 0, H, 0.02);
      }
      if (cw) {
        g.use(trim);
        if (g.hi) {
          g.box(-cw, 0, 0, H, 0, 0.035, 0.006, L | R); g.box(W, W + cw, 0, H, 0, 0.035, 0.006, L | R);
          g.box(-cw, W + cw, H, H + cw, 0, 0.035, 0.006);
        } else { g.front(-cw, 0, 0, H, 0.03); g.front(W, W + cw, 0, H, 0.03); g.front(-cw, W + cw, H, H + cw, 0.03); }
      }
      const e = cw + 0.03;
      if (k.sill) {
        const s = k.sill === 'brick' ? dim(h.on, 1.05) : k.sill === 'stone' ? MAT.stone : k.sill === 'metal' ? frame : trim;
        const t = k.sill === 'brick' ? 0.11 : k.sill === 'stone' ? 0.1 : 0.05, d = k.sill === 'metal' ? 0.05 : 0.07;
        g.use(s);
        if (g.hi) g.run(-e, W + e, [[carved ? g0 : 0, -t], [d, -t], [d, -0.03], [carved ? g0 + 0.03 : 0, 0.01], [carved ? g0 : 0, 0.01]]);
        else g.front(-e, W + e, -t, 0, d * 0.6);
      }
      if (k.head) {
        const y = H + cw;
        if (k.head === 'steel') { if (g.hi) g.use(paint(0x3a3634, SURF.metal)).box(-0.1, W + 0.1, y, y + 0.07, 0, 0.02, 0); }
        else if (k.head === 'soldier') g.use(h.on, 0.93).box(-0.06, W + 0.06, y, y + 0.21, 0, 0.025, 0.005);
        else if (k.head === 'stone') g.use(MAT.stone).box(-0.1, W + 0.1, y, y + 0.18, 0, 0.04, 0.008);
        else if (g.hi) g.use(trim).box(-cw - 0.03, W + cw + 0.03, y, y + 0.05, 0, 0.07, 0.006);
      }
    });
    if (k.shutters && w.kit.lod > 0) {
      const sw = k.shutterW ?? Math.min(0.6, W / 2), sh = k.shutters;
      w.face(sh, [h.s0 - cw - sw, h.s0 - cw, h.y0, h.y1], h.o + 0.04, OVER); w.face(sh, [h.s1 + cw, h.s1 + cw + sw, h.y0, h.y1], h.o + 0.04, OVER);
    } else if (k.shutters) {
      const sw = k.shutterW ?? 0.4, sh = k.shutters;
      part(w, [h.s0 - cw - sw, h.s1 + cw + sw, h.y0, h.y1, 0, 0.1], OVER, (g) => {
        for (const x of [h.s0 - cw - sw, h.s1 + cw]) {
          g.use(sh).box(x, x + sw, h.y0, h.y1, 0, 0.03, 0);
          g.use(sh, 1.15).frame(x, x + sw, h.y0, h.y1, 0.06, 0.045, 0.03, 1, 15, 0.08, g.close);
          g.use(MAT.dark).poly([[x + sw / 2 - 0.05, h.y1 - 0.3], [x + sw / 2 + 0.05, h.y1 - 0.3], [x + sw / 2, h.y1 - 0.17]], 0.04);
        }
      });
    }
  }
}

export const pen = (w: KitWall, draw: (g: Brush) => void, solid?: (g: Brush) => void) => part(w, [0, w.length, 0, w.top, 0, 1], OVER, draw, solid);
export const groundOn = (k: SiteKit, w: KitWall, s: number, o = 0.5) => { const [x, , z] = w.at(s, 0, o); return k.groundAt(x, z); };

export function gaps(w: KitWall, y0: number, y1: number, a = 0, b = w.length, pad = 0.15): [number, number][] {
  const t: [number, number][] = [];
  for (const d of w.doors) if (d.y1 + 0.3 > y0) t.push([d.s0 - pad - 0.2, d.s1 + pad + 0.2]);
  for (const h of holes(w)) if (h.y0 < y1 && h.y1 > y0) t.push([h.s0 - pad, h.s1 + pad]);
  for (const p of w.raw.fit?.portals ?? []) if (p.top - w.kit.model.base > y0) t.push([p.s0 - pad, p.s1 + pad]);
  return outside(a, b, union(t));
}
export function band(w: KitWall, surf: Surf, y0: number, y1: number, d: number, pad = 0.25) {
  pen(w, (g) => {
    g.use(surf);
    for (const r of w.runs) {
      if (r.y0 > y0 + 0.01) continue;
      const t: [number, number][] = w.doors.filter((o) => o.y1 + 0.2 > y0).map((o) => [o.s0 - pad, o.s1 + pad]);
      for (const p of w.raw.fit?.portals ?? []) if (p.top - w.kit.model.base > y0) t.push([p.s0, p.s1]);
      for (const p of w.raw.fit?.panels ?? []) if (p.depth && p.y0 - w.kit.model.base < y1 && p.y1 - w.kit.model.base > y0) t.push([p.s0, p.s1]);
      for (const [a, b] of outside(r.s0, r.s1, union(t))) g.box(a, b, y0, y1, 0, d, 0.008, g.hi ? ALL : B | T);
    }
  });
}
export function corners(w: KitWall, surf: Surf, y0: number, y1: number, cw = 0.12) {
  pen(w, (g) => {
    g.use(surf);
    for (const r of w.runs) {
      const lo = Math.max(y0, r.y0);
      if (r.s0 < 0.05) g.box(-0.025, cw, lo, y1, 0, 0.025, 0, L | R);
      if (r.s1 > w.length - 0.05) g.box(w.length - cw, w.length + 0.025, lo, y1, 0, 0.025, 0, L | R);
    }
  });
}

export function door(w: KitWall, d: KitDoor, o: { frame: Surf; casing?: Surf; cw?: number; leaf?: Surf; glass?: boolean; lite?: boolean; push?: boolean; more?: DoorOpts }) {
  const glazed = o.glass ?? !o.leaf;
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor, d.y1 + 0.8);
  if (d.main) w.castLight(d.s, glazed ? d.y1 + 0.1 : d.floor + 1.7, d.o + (glazed ? 1.0 : 1.3), { intensity: glazed ? 2.2 : 1.6, range: 8 });
  return craftDoor(w, d, {
    kind: glazed ? 'storefront' : o.lite ? 'glazed' : 'panel', color: o.leaf ?? o.frame, frame: o.frame, over: true,
    casing: o.casing ? 'plain' : 'moulded', casingColor: o.casing ?? o.frame, casingW: o.cw ?? 0.1,
    ...(glazed ? { closer: true, bottom: 0.22, mid: o.push ? 1.02 : 0 } : { handle: 'lever' as const }), ...o.more,
  });
}

export function light(w: KitWall, s: number, y: number, o = 0, body: Surf = MAT.iron) {
  part(w, [s - 0.1, s + 0.1, y - 0.15, y + 0.15, 0, 0.2], { over: true, o }, (g) => {
    if (!g.hi) return;
    g.use(body).box(s - 0.09, s + 0.09, y - 0.14, y + 0.14, 0, 0.04, 0.005);
    g.box(s - 0.08, s + 0.08, y + 0.09, y + 0.13, 0.04, 0.19, 0.005);
    g.box(s - 0.08, s + 0.08, y - 0.13, y - 0.1, 0.04, 0.19, 0.005);
    g.use(MAT.lamp).box(s - 0.065, s + 0.065, y - 0.1, y + 0.09, 0.04, 0.175, 0, L | R);
  });
}
export function downlight(g: Brush, s: number, y: number, o: number, r = 0.14) {
  if (!g.hi) return;
  if (g.close) { g.use(MAT.iron).cyl(s, o, y - 0.025, y, r * 1.1, 10); g.use(MAT.lamp).cyl(s, o, y - 0.07, y - 0.025, r * 0.7, 10, r * 0.9); }
  else g.use(MAT.lamp).box(s - r, s + r, y - 0.03, y, o - r, o + r, 0, L | R | B);
}
export function number(w: KitWall, text: string, s: number, y: number, o = 0, h = 0.2, bg = '#2b2a28', fg = '#f0ece2') {
  const W = Math.max(0.4, text.length * h * 0.75 + 0.12);
  const c = parseInt(bg.slice(1), 16);
  part(w, [s - W / 2, s + W / 2, y - h, y + h, 0, 0.03], { over: true, o }, (g) => g.use(paint(c)).box(s - W / 2 - 0.02, s + W / 2 + 0.02, y - h * 0.7, y + h * 0.7, 0, 0.03, 0.005));
  w.sign(text, s, y, W, h * 1.25, { o: o + 0.04, fg, bg, over: true });
}

export function gableRoof(g: Brush, a: number, b: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf, over = 0.2, o0 = 0) {
  const c = (a + b) / 2, k = rise / ((b - a) / 2), e = over, yo = y - e * k, f = d + over;
  g.use(face).slab([[a, y], [b, y], [c, y + rise]], d - 0.1, d, true);
  g.use(trim).face([[a - e, yo, o0], [b + e, yo, o0], [b + e, yo, f], [a - e, yo, f]], [0, -1, 0], 0.8);
  g.use(trim).face([[a - e, yo, d], [b + e, yo, d], [b, y, d], [a, y, d]], [0, 0, 1]);
  for (const [x, dir] of [[a - e, -1], [b + e, 1]] as const) {
    g.use(roof).q([x, yo + 0.12, o0], [x, yo + 0.12, f], [c, y + rise + 0.12, f], [c, y + rise + 0.12, o0], [dir * k, 1, 0]);
    g.use(trim);
    g.q([x, yo, o0], [x, yo, f], [x, yo + 0.12, f], [x, yo + 0.12, o0], [dir, 0, 0]);
    g.face([[x, yo - 0.04, f], [c, y + rise - 0.04, f], [c, y + rise + 0.13, f], [x, yo + 0.13, f]], [0, 0, 1]);
    g.q([x, yo - 0.04, d], [x, yo - 0.04, f], [c, y + rise - 0.04, f], [c, y + rise - 0.04, d], [-dir * k, -1, 0], 0.8);
    g.face([[x, yo - 0.04, d], [x, yo - 0.04, f], [x, yo + 0.1, f], [x, yo + 0.1, d]], [dir, 0, 0]);
  }
}
export function shedRoof(g: Brush, a: number, b: number, y: number, d: number, drop: number, roof: Surf, trim: Surf, t = 0.16) {
  g.use(roof).q([a, y + t, 0], [b, y + t, 0], [b, y - drop + t, d], [a, y - drop + t, d], [0, 1, drop / d]);
  g.use(trim);
  g.q([a, y, 0], [b, y, 0], [b, y - drop, d], [a, y - drop, d], [0, -1, 0], 0.8);
  g.front(a, b, y - drop, y - drop + t, d);
  for (const [x, dir] of [[a, -1], [b, 1]] as const) g.face([[x, y, 0], [x, y - drop, d], [x, y - drop + t, d], [x, y + t, 0]], [dir, 0, 0]);
}
export function post(g: Brush, s: number, o: number, y0: number, y1: number, t: number, surf: Surf) {
  const h = t / 2;
  g.use(surf).cube(s - h, s + h, y0, y1, o - h, o + h, 0.01, L | R);
  if (g.hi) { g.cube(s - h - 0.025, s + h + 0.025, y0, y0 + 0.2, o - h - 0.025, o + h + 0.025, 0.01, L | R | T); g.cube(s - h - 0.025, s + h + 0.025, y1 - 0.12, y1, o - h - 0.025, o + h + 0.025, 0.01, L | R | B); }
}
export function racks(k: SiteKit, w: KitWall, s: number, o: number, n: number, surf: Surf = MAT.iron) {
  if (k.lod) return;
  pen(w, (g) => {
    g.use(surf);
    for (let i = 0; i < n; i++) {
      const x = s + i * 0.9, y = groundOn(k, w, x, o);
      const pts: P3[] = [[x, y - 0.1, o - 0.35], [x, y + 0.7, o - 0.35], [x, y + 0.82, o - 0.25], [x, y + 0.82, o + 0.25], [x, y + 0.7, o + 0.35], [x, y - 0.1, o + 0.35]];
      g.tube(pts, 0.025, 6, false);
    }
  });
}
export function slab(g: Brush, surf: Surf, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under?: Surf) {
  g.use(surf).box(a, b, y0, y1, o0, o1, 0.01, under ? L | R | T : ALL);
  if (under) g.use(under).q([a, y0, o0], [b, y0, o0], [b, y0, o1], [a, y0, o1], [0, -1, 0], 0.8);
}
export function seatIn(f: Face, o: Door, depth: number) {
  const p = f.w.fit?.panels.find((x) => x.depth === depth && x.s0 <= o.s && x.s1 >= o.s);
  if (!p) return;
  p.entered = true; o.seat = depth; o.room = [p.s0, p.s1]; o.kind = 'flush';
  o.span = Math.max(o.w, Math.min(o.span, 2 * Math.min(o.s - p.s0, p.s1 - o.s) - 0.1));
}
export function fence(k: SiteKit, w: KitWall, pts: [number, number][], h: number, surf: Surf) {
  const ys = pts.map(([s, o]) => groundOn(k, w, s, o));
  pen(w, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], len = Math.hypot(s1 - s0, o1 - o0), n = Math.max(1, Math.round(len / 2)), y = Math.min(ys[i], ys[i + 1]);
      g.use(surf, 0.95).bar([s0, y + h / 2, o0], [s1, y + h / 2, o1], 0.05, h - 0.15);
      if (!g.hi) continue;
      g.use(surf).bar([s0, y + h - 0.05, o0], [s1, y + h - 0.05, o1], 0.09, 0.1);
      g.bar([s0, y + 0.14, o0], [s1, y + 0.14, o1], 0.08, 0.12);
      if (g.close) {
        const ns = -(o1 - o0) / len, no = (s1 - s0) / len;
        g.use(surf, 0.8);
        for (const side of [-1, 1]) for (let t = 0.15; t < len - 0.1; t += 0.15) {
          const s = s0 + ((s1 - s0) * t) / len + ns * 0.03 * side, o = o0 + ((o1 - o0) * t) / len + no * 0.03 * side, ts = (no * 0.008), to = -ns * 0.008;
          g.q([s - ts, y + 0.2, o - to], [s + ts, y + 0.2, o + to], [s + ts, y + h - 0.1, o + to], [s - ts, y + h - 0.1, o - to], [ns * side, 0, no * side]);
        }
        g.use(surf);
      }
      for (let j = 0; j <= n; j++) { const s = s0 + ((s1 - s0) * j) / n, o = o0 + ((o1 - o0) * j) / n; g.cube(s - 0.07, s + 0.07, y - 0.3, y + h + 0.1, o - 0.07, o + 0.07, 0.01); }
    }
  }, (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, o0] = pts[i], [s1, o1] = pts[i + 1], y = ys[i];
      g.solid(Math.min(s0, s1) - 0.05, Math.max(s0, s1) + 0.05, y - 0.3, y + h, Math.min(o0, o1) - 0.05, Math.max(o0, o1) + 0.05);
    }
  });
}
export function pickets(g: Brush, surf: Surf, a: P3, b: P3, h = 1.05, gap = 0.16) {
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  g.use(surf);
  g.bar(up(a, h), up(b, h), 0.055, 0.04, 1, g.hi);
  if (g.lod > 1) return;
  g.bar(up(a, 0.1), up(b, 0.1), 0.035, 0.035);
  if (g.hi) {
    const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.8));
    for (let i = 0; i <= m; i++) { const t = i / m, p: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; g.bar(p, up(p, h), 0.045); }
  }
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (g.close ? gap : g.hi ? gap * 2 : 1.2)));
  const ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, o = a[2] + (b[2] - a[2]) * t;
    if (g.close) g.bar([s, y + 0.1, o], [s, y + h, o], 0.018); else g.strip(s, y + 0.1, y + h, o, g.hi ? 0.035 : 0.06, ns, no);
  }
}
export function flight(g: Brush, surf: Surf, tread: Surf, s0: number, y0: number, s1: number, y1: number, o0: number, o1: number) {
  g.use(surf);
  for (const o of [o0, o1]) g.bar([s0, y0 - 0.1, o], [s1, y1 - 0.1, o], 0.06, 0.25, 1, true);
  const n = Math.round((y1 - y0) / 0.18);
  g.use(tread);
  if (g.hi) for (let i = 1; i < n; i++) {
    const t = i / n, s = s0 + (s1 - s0) * t, y = y0 + (y1 - y0) * t, hw = Math.abs(s1 - s0) / n / 2;
    g.cube(s - hw, s + hw, y - 0.04, y, o0, o1, 0);
  } else g.q([s0, y0, o0], [s1, y1, o0], [s1, y1, o1], [s0, y0, o1], [0, 1, 0]);
  for (const o of [o0, o1]) pickets(g, surf, [s0, y0, o], [s1, y1, o], 0.95);
}
export function unitDoor(g: Brush, s: number, y: number, leaf: Surf, trim: Surf, o = 0) {
  g.use(trim).box(s - 0.56, s + 0.56, y, y + 2.18, o, o + 0.04, 0, L | R | T);
  g.use(leaf).front(s - 0.46, s + 0.46, y, y + 2.08, o + 0.05);
  if (!g.close) return;
  g.use(leaf, 0.88);
  for (const x of [s - 0.34, s + 0.06]) for (const [lo, hi] of [[0.25, 0.95], [1.15, 1.9]]) g.front(x, x + 0.28, y + lo, y + hi, o + 0.056);
  g.use(MAT.steel).box(s + 0.3, s + 0.42, y + 1.0, y + 1.03, o + 0.05, o + 0.11, 0);
}

export function lift(m: Model, o: Door, y: number) { o.ground = m.base + y; o.rise = 0; o.ramp = false; o.kind = 'flush'; }

export function mass(g: Brush, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under = false) {
  g.block(a, b, y0, y1, o0, o1, 0, 1, under ? ALL : L | R | T, 0.85);
}

export function skirt(g: Brush, a: number, b: number, y: number, d: number, rise: number, roof: Surf, trim: Surf, ea = 0, eb = 0) {
  const t = 0.16;
  g.use(roof).q([a, y + t + rise, 0], [b, y + t + rise, 0], [b + eb, y + t, d], [a - ea, y + t, d], [0, d, rise]);
  g.use(trim);
  g.front(a - ea, b + eb, y, y + t, d);
  g.q([a, y, 0], [b, y, 0], [b + eb, y, d], [a - ea, y, d], [0, -1, 0], 0.8);
  if (!ea) g.face([[a, y, 0], [a, y, d], [a, y + t, d], [a, y + t + rise, 0]], [-1, 0, 0]);
  if (!eb) g.face([[b, y, 0], [b, y, d], [b, y + t, d], [b, y + t + rise, 0]], [1, 0, 0]);
}

export function woodRail(g: Brush, surf: Surf, a: P3, b: P3, h = 0.95, gap = 0.14) {
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]];
  g.use(surf);
  g.bar(up(a, h), up(b, h), 0.14, 0.05, 1, true);
  if (g.lod > 1) return;
  g.bar(up(a, h - 0.07), up(b, h - 0.07), 0.05, 0.09);
  g.bar(up(a, 0.12), up(b, 0.12), 0.05, 0.09);
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (g.close ? gap : g.hi ? gap * 1.4 : 0.6)));
  const ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
  for (let i = 1; i < n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, o = a[2] + (b[2] - a[2]) * t;
    if (g.close) g.use(surf, 0.86 + 0.24 * hash(s, o)).bar([s, y + 0.12, o], [s, y + h - 0.08, o], 0.04); else g.strip(s, y + 0.12, y + h - 0.08, o, 0.05, ns, no);
  }
}

export function sideSteps(g: Brush, surf: Surf, s0: number, y0: number, s1: number, y1: number, o0: number, o1: number) {
  const n = Math.max(2, Math.round((y0 - y1) / 0.18));
  g.use(surf);
  for (let i = 1; i < n; i++) {
    const p = s0 + ((s1 - s0) * (i - 1)) / (n - 1), q = s0 + ((s1 - s0) * i) / (n - 1), y = y0 - ((y0 - y1) * i) / n;
    g.cube(Math.min(p, q), Math.max(p, q), y - 0.05, y, o0, o1, 0);
    g.use(surf, 0.85).cube(q - 0.015, q + 0.015, y - (y0 - y1) / n, y - 0.05, o0, o1, 0);
    g.use(surf);
  }
  g.cube(s0 - 0.015, s0 + 0.015, y0 - (y0 - y1) / n, y0 - 0.05, o0, o1, 0);
  for (const o of [o0, o1]) g.bar([s0, y0 - 0.15, o], [s1, y1, o], 0.05, 0.25, 1, true);
}

export function wallAC(g: Brush, s: number, y: number, d = 0.06) {
  const deep = d > 0.15 ? 0.4 : d;
  g.use(paint(0xcfcac0)).box(s - 0.33, s + 0.33, y - 0.21, y + 0.21, 0, deep, 0.015);
  if (!g.hi) return;
  g.use(paint(0x6e6a64));
  for (let i = 0; i < 4; i++) { const x = s - 0.24 + i * 0.14; g.front(x, x + 0.07, y - 0.15, y + 0.15, deep + 0.01); }
}

export function halfDoor(g: Brush, s: number, y: number, leaf: Surf, trim: Surf, o = 0) {
  unitDoor(g, s, y, leaf, trim, o);
  if (g.lod < 2) g.use(MAT.glass).front(s - 0.28, s + 0.28, y + 1.15, y + 1.9, o + 0.06);
}

export function entryHood(g: Brush, c: number, hw: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf) {
  gableRoof(g, c - hw, c + hw, y, d, rise, roof, face, trim, 0.15);
  g.use(trim).front(c - hw, c + hw, y - 0.18, y, d);
  if (g.lod > 1) return;
  g.box(c - hw, c + hw, y - 0.18, y, d - 0.12, d - 0.005, 0);
  if (g.hi) {
    g.use(trim, 1.04).box(c - hw - 0.02, c + hw + 0.02, y - 0.05, y, d - 0.12, d + 0.03, 0.008);
    g.use(trim);
  }
  for (const x of [c - hw + 0.1, c + hw - 0.1]) {
    g.box(x - 0.06, x + 0.06, y - 0.18, y, 0, d - 0.12, 0);
    g.bar([x, y - 0.8, 0.02], [x, y - 0.15, d - 0.25], 0.1);
    g.box(x - 0.06, x + 0.06, y - 0.95, y - 0.18, 0, 0.1, 0);
  }
  downlight(g, c, y - 0.1, d / 2);
}
export function sideLight(w: KitWall, a: number, b: number, y0: number, y1: number, frame: Surf, hex: string) {
  w.pane(a, b, y0, y1, 0.03, { frame: hex, shape: 'punched', over: true });
  pen(w, (g) => { g.use(frame).frame(a - 0.07, b + 0.07, y0 - 0.07, y1 + 0.07, 0.09, 0.12, 0); g.ring(a - 0.07, b + 0.07, y0 - 0.07, y1 + 0.07, 0.12, 0, 0, false); if (g.hi) g.rail(y0 + 0.8, 0.06, a, b, 0.1, 0); });
}

export function leader(w: KitWall, s: number, surf: Surf, over = 0.4, y0?: number, y1?: number, splash = true) {
  const m = w.kit.model, e = w.raw.e;
  let top = y1 ?? w.top - 0.3, out = over + 0.08;
  if (y1 === undefined) for (const { q, rake } of m.detail?.[w.mass]?.roof.eaves ?? []) {
    if (rake) continue;
    const S = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
    if (Math.abs(O(q[0])) > 0.1 || Math.abs(O(q[1])) > 0.1 || s < Math.min(S(q[0]), S(q[1])) - 0.1 || s > Math.max(S(q[0]), S(q[1])) + 0.1) continue;
    top = q[3][1] - m.base - 0.18; out = O(q[3]) + 0.09; break;
  }
  const foot = y0 ?? (w.runs.find((r) => r.s0 <= s && r.s1 >= s)?.ground ?? w.bottom);
  P.downspout(w, s, { kind: 'box', out, y0: foot, y1: top, surf, over: true });
  if (splash && w.kit.lod === 0) pen(w, (g) => g.use(MAT.concrete).box(s - 0.15, s + 0.15, foot - 0.2, foot + 0.05, 0.1, 0.7, 0.01));
}

const SEATS = [0x2f4a6a, 0x8a3a30, 0x3e5a44, 0xd8d6d0, 0x33363a];
function chair(g: Brush, s: number, y: number, o: number, c: number) {
  g.use(MAT.iron);
  for (const x of [s - 0.22, s + 0.22]) { g.bar([x, y, o + 0.25], [x, y + 0.85, o - 0.28], 0.02); g.bar([x, y, o - 0.25], [x, y + 0.5, o + 0.22], 0.02); }
  g.use(paint(c));
  g.q([s - 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.45, o + 0.2], [s - 0.22, y + 0.45, o + 0.2], [0, 1, 0]);
  g.q([s - 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.42, o - 0.2], [s + 0.22, y + 0.85, o - 0.28], [s - 0.22, y + 0.85, o - 0.28], [0, 0.2, 1]);
}
export function furnish(g: Brush, a: number, b: number, y: number, o0: number, o1: number, seed: number) {
  if (!g.close) return;
  const h = hash(seed, y * 3.1), c = SEATS[Math.floor(hash(y, seed) * SEATS.length)], o = (o0 + o1) / 2;
  if (h < 0.2) return;
  if (h < 0.65) {
    chair(g, a + 0.45, y, o, c);
    if (h < 0.5) chair(g, b - 0.45, y, o + 0.05, c);
    if (b - a > 2.2) { g.use(MAT.iron).cyl((a + b) / 2, o, y, y + 0.5, 0.02, 5); g.use(paint(0x6a6660)).cyl((a + b) / 2, o, y + 0.5, y + 0.53, 0.25, 10); }
  } else if (h < 0.82) {
    g.use(paint(0x9a5a40)).cyl(b - 0.35, o, y, y + 0.35, 0.14, 8, 0.19);
    g.use(MAT.leaf).ball(b - 0.35, y + 0.55, o, 0.26, 7, 1.1, 4);
    g.use(paint(0x5a6a78)).cube(a + 0.15, a + 0.75, y, y + 0.4, o - 0.2, o + 0.2, 0.02);
    g.use(paint(0x3a4650)).cube(a + 0.13, a + 0.77, y + 0.4, y + 0.44, o - 0.22, o + 0.22, 0.01);
  } else chair(g, b - 0.5, y, o, c);
}
export function board(w: KitWall, text: string, s: number, y: number, W: number, H: number, fg: string, bg: string, o = 0) {
  const c = parseInt(bg.slice(1), 16);
  part(w, [s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.04], { over: true, o }, (g) => g.use(paint(c)).box(s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.03, 0.004));
  w.sign(text, s, y, W - 0.04, H - 0.04, { o: o + 0.04, fg, bg, over: true });
}
export function coping(w: KitWall, surf: Surf, y = w.crown, h = 0.1, d = 0.04) {
  pen(w, (g) => { g.use(surf); for (const r of w.runs) g.box(r.s0 <= 0.01 ? -d : r.s0, r.s1 >= w.length - 0.01 ? w.length + d : r.s1, y - h, y + 0.03, -0.25, d, 0.006); });
}
export function garage(g: Brush, a: number, b: number, y: number, top: number, depth: number) {
  const o = -depth + 0.03;
  g.use(paint(0x5e5a54, SURF.concrete));
  g.front(a, b, y - 0.6, top, o);
  g.q([a + 0.03, y - 0.6, o], [a + 0.03, y - 0.6, -0.05], [a + 0.03, top, -0.05], [a + 0.03, top, o], [1, 0, 0], 0.9);
  g.q([b - 0.03, y - 0.6, o], [b - 0.03, y - 0.6, -0.05], [b - 0.03, top, -0.05], [b - 0.03, top, o], [-1, 0, 0], 0.9);
  g.use(paint(0x4a4844, SURF.concrete)).q([a, top - 0.02, o], [b, top - 0.02, o], [b, top - 0.02, -0.05], [a, top - 0.02, -0.05], [0, -1, 0]);
}
const footOf = (w: KitWall, s: number) => w.runs.find((r) => r.s0 <= s && r.s1 >= s)?.ground ?? 0;
export function serviceDoor(w: KitWall, s: number, leaf: Surf, trim: Surf, lit = true) {
  Garage.serviceDoor(w, s, { kind: 'lite', surf: leaf, frame: trim, canopy: 0.9, cast: lit, reader: true, over: true });
}
export function services(w: KitWall, y: number, surf: Surf = paint(0xd8d4cc), most = 2) {
  if (w.kit.lod) return;
  const free = gaps(w, y - 0.3, y + 0.3, 0.8, w.length - 0.8, 0.45).filter(([a, b]) => b - a > 0.4).sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
  for (const [a, b] of free.slice(0, most)) P.vent(w, (a + b) / 2, y, { kind: 'hood', width: 0.24, surf, over: true });
  const low = gaps(w, 0.2, 0.9, 1, w.length - 1, 0.5).find(([a, b]) => b - a > 1);
  if (low) pen(w, (g) => { const x = (low[0] + low[1]) / 2, f = footOf(w, x); g.use(MAT.brass).box(x - 0.03, x + 0.03, f + 0.5, f + 0.56, 0, 0.12, 0); g.use(MAT.steel).box(x + 0.3, x + 0.55, f + 0.4, f + 0.65, 0, 0.1, 0.01); g.box(x + 0.41, x + 0.44, f - 0.1, f + 0.4, 0, 0.05, 0); });
}

export function joinEll(m: Model, main: number, ell: number) {
  const M = m.detail![main], d = m.detail![ell], r = d.roof, [p, q] = r.ridges[0];
  const shared = d.walls.find((w) => w.runs.every((u) => u.hide >= r.eave - 0.01))!.e;
  const out = (v: P3) => (v[0] - shared.a[0]) * shared.nx + (v[2] - shared.a[1]) * shared.nz;
  const run = (r.top - r.eave) / ((M.roof.top - M.roof.eave) / M.roof.box.hw) + 0.2;
  const push = (v: P3): P3 => (out(v) > -0.2 ? [v[0] + shared.nx * run, v[1], v[2] + shared.nz * run] : v);
  d.roof = { ...r, faces: r.faces.map((f) => f.map(push)), ridges: [[push(p), push(q)]], walls: r.walls.filter((w) => w.e.nx * shared.nx + w.e.nz * shared.nz < 0.9) };
}
