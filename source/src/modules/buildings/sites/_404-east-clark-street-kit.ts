import { outside, union } from '../carve.ts';
import type { Fit, Panel } from '../place.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as P from '../realism/mf-parts.ts';
import { carry, pinOf } from '../realism/mf-palette.ts';
import { ALL, B, L, R, T, hash, hideDoorLamp, isClose, isCol, part, worldPart, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import type { KitDoor, KitWall, Rect, SiteKit } from '../realism/mf-site-kit.ts';
import { hex } from '../style.ts';
import { MODE, SURF, TRIM, material, parseColor, shade, type City, type Door, type Edge, type Mass, type Model, type P3, type Surf, type Wall, type Win } from './_api.ts';

export { ALL, B, L, R, T, TRIM, SURF, hash, hex, isClose, isCol, worldPart, outside, union, type Brush, type P2, type P3, type Surf };
export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const metal = (c: number): Surf => ({ c, s: SURF.metal });
export const stone = (c: number): Surf => ({ c, s: SURF.dressed });
export const concrete = (c = 0xa8a49b): Surf => ({ c, s: SURF.concrete });
export const GLOW = paint(0xffd7a0, SURF.lamp);
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const mat = (id: string, name: string, color: string): Surf => {
  const p = pinOf(name);
  return p ? carry(id, p, parseColor(color)) : material(name, color, { s: SURF.plain, c: 0xa0a0a0 });
};
export const OVER = { over: true };

export type Face = 'N' | 'E' | 'S' | 'W';
export const faceOf = (e: Edge): Face => (Math.abs(e.nz) > Math.abs(e.nx) ? (e.nz > 0 ? 'S' : 'N') : e.nx > 0 ? 'E' : 'W');
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export interface Glaze {
  w: number; h: number; cols?: number; rows?: number; frame?: number; recess?: number; group?: number;
  trim?: number; trimC?: number; lit?: number; frameW?: number; tag?: string; mode?: number; accent?: number;
}
export interface Laid extends Rect { s: number; o: number; g: Glaze; on: Surf; row: number }
interface Coat extends Rect { surf: Surf }
interface Want { c: number; y: number; g: Glaze; n: number; pitch: number; on?: Surf }

const laid = new WeakMap<Wall, Laid[]>();
export const laidOn = (w: KitWall): Laid[] => laid.get(w.raw) ?? [];
const PAD = 0.12;

export class Plan {
  readonly city: City; readonly m: Model; readonly like: Win;
  private ids = new Map<string, number>();
  private n = 0;
  constructor(city: City, m: Model) {
    this.city = city; this.m = m;
    this.like = m.detail![0].style.win;
  }
  each(fn: (f: Sheet) => void, mass?: number) {
    this.m.masses.forEach((q, i) => {
      const d = this.m.detail?.[i];
      if (!d || (mass !== undefined && i !== mass)) return;
      for (const w of d.walls) if (!w.ring && !w.arc && w.runs.length) { const f = new Sheet(this, w, q, i); fn(f); f.commit(); }
    });
  }
  win(g: Glaze, floorH: number, sill: number): [Win, number] {
    const l = this.like, r = (v: number) => Math.round(v * 100) / 100;
    const win: Win = {
      mode: g.mode ?? MODE.punched, floorH: r(floorH), w: g.w, h: g.h, sill: r(sill), recess: g.recess ?? 0.16, deep: true,
      cols: g.cols ?? 1, rows: g.rows ?? 1, barred: true, trimBits: g.trim ?? 0, trim: g.trimC ?? g.frame ?? l.frame,
      frame: g.frame ?? l.frame, frameW: g.frameW ?? 0.07, group: g.group ?? 1, lit: g.lit ?? 0.5,
      seed: l.seed + (this.n % 5) * 3.7, room: l.room, band: 0, glass: l.glass, shutter: l.shutter, accent: g.accent ?? l.accent,
      fit: 1, uneven: 0, base: this.m.base,
    };
    if (win.mode === MODE.curtain) win.lift = -2;
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return [win, id];
  }
  next() { return 100 + this.n++; }
}

export class Sheet {
  readonly p: Plan; readonly w: Wall; readonly q: Mass; readonly mass: number; readonly side: Face; readonly len: number;
  readonly x: number; readonly z: number;
  readonly top: number; readonly crown: number; readonly foot: number;
  readonly doors: Door[];
  private coats: Coat[] = [];
  private list: Laid[] = [];
  private wants: Want[] = [];
  private taken: Rect[] = [];
  constructor(p: Plan, w: Wall, q: Mass, mass: number) {
    this.p = p; this.w = w; this.q = q; this.mass = mass; this.side = faceOf(w.e); this.len = w.e.len;
    this.x = (w.e.a[0] + w.e.b[0]) / 2; this.z = (w.e.a[1] + w.e.b[1]) / 2;
    this.top = q.y1 - p.m.base; this.foot = q.y0 - p.m.base;
    const d = p.m.detail![mass];
    this.crown = this.top + (d.roof.shape === 'flat' ? d.style.parapet : 0);
    this.doors = (p.m.doors ?? []).filter((o) => o.wall === w);
    laid.set(w, this.list);
    if (w.fit) { w.fit.panels = w.fit.panels.filter((c) => c.y1 - q.y0 > 0.2); w.fit.cuts = w.fit.cuts.filter((c) => !(c.coat && c.y1 - q.y0 < 0.2)); }
  }
  s(x: number, z: number) { const e = this.w.e; return (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz; }
  get fit() { return fitOf(this.w); }
  private abs(y: number) { return y + this.p.m.base; }
  private low(y: number) { return this.q.grounded && y <= this.foot + 0.01 ? -1e4 : this.abs(y); }
  surfAt(s: number, y: number): Surf {
    for (let i = this.coats.length - 1; i >= 0; i--) { const c = this.coats[i]; if (s >= c.s0 && s <= c.s1 && y >= c.y0 && y <= c.y1) return c.surf; }
    return this.w.style.wall;
  }
  coat(s0: number, s1: number, y0: number, y1: number, surf: Surf) {
    s0 = Math.max(0, s0); s1 = Math.min(this.len, s1); y1 = Math.min(this.crown, y1);
    if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return this;
    this.coats.push({ s0, s1, y0: y0 <= this.foot + 0.01 ? -1e4 : y0, y1, surf });
    this.fit.cuts.push({ s0, s1, y0: this.low(y0), y1: this.abs(y1), coat: surf, blank: true });
    return this;
  }
  free(s0: number, s1: number, y0: number, y1: number, pad = 0.25) {
    if (s0 < 0.05 || s1 > this.len - 0.05) return false;
    for (const o of this.doors) {
      const head = o.ground + o.rise + o.h - this.p.m.base;
      if (o.s + o.w / 2 + pad > s0 && o.s - o.w / 2 - pad < s1 && y0 < head + pad) return false;
    }
    for (const [a, b] of this.w.taken) if (b + pad > s0 && a - pad < s1 && y0 < 4.1) return false;
    if (!this.w.runs.some((r) => r.s0 <= s0 + 0.01 && r.s1 >= s1 - 0.01 && r.hide - this.p.m.base <= y0 + 0.05)) return false;
    return y1 > y0;
  }
  stack(c: number, y: number, g: Glaze, n = 1, pitch = 3, on?: Surf) {
    this.wants.push({ c, y, g, n, pitch, on });
    return this;
  }
  private same(a: number, b: number, y0: number, y1: number, f: Surf) {
    const eq = (s: Surf) => s.s === f.s && s.c === f.c;
    for (const s of [a + 0.01, (a + b) / 2, b - 0.01]) for (const y of [y0 + 0.01, (y0 + y1) / 2, y1 - 0.01]) if (!eq(this.surfAt(s, y))) return false;
    return !this.coats.some((c) => !eq(c.surf) && c.s0 > a && c.s1 < b && c.y0 < y1 && c.y1 > y0);
  }
  commit() {
    const W = this.wants, box = (k: Want): Rect => ({ s0: k.c - k.g.w / 2 - PAD, s1: k.c + k.g.w / 2 + PAD, y0: k.y - PAD, y1: k.y + (k.n - 1) * k.pitch + k.g.h + PAD });
    const hit = (r: Rect, a: number, b: number, y0: number, y1: number) => r.s0 < b - 0.001 && r.s1 > a + 0.001 && r.y0 < y1 - 0.001 && r.y1 > y0 + 0.001;
    const lay = (k: Want, y: number, n: number, row: number) => {
      const { c, g, pitch } = k, surf = k.on ?? this.surfAt(c, y + g.h / 2);
      const ok = (half: number, lo: number, fh: number) => {
        const a = c - half, b = c + half, hi = lo + n * fh;
        return lo >= this.foot - 0.001 && hi <= this.top + 0.001 && this.free(a, b, lo, hi) && !this.taken.some((r) => hit(r, a, b, lo, hi))
          && !W.some((o) => o !== k && hit(box(o), a, b, lo, hi)) && (k.on !== undefined || this.same(a, b, lo, hi, surf));
      };
      const h0 = g.w / 2 + PAD;
      const fh1 = Math.max(g.h + 2 * PAD, Math.min(3, pitch)), below = Math.min(0.8, Math.max(PAD, (fh1 - g.h) * 0.55));
      const tries: [number, number][] = n > 1 ? [[y - Math.max(PAD, Math.min(0.8, (pitch - g.h) * 0.55, y - this.foot)), pitch], [y - Math.max(PAD, Math.min(pitch - g.h - PAD, n * pitch - (this.top - y))), pitch], [y - PAD, pitch]] : [[y - below, fh1], [y - PAD, g.h + 2 * PAD]];
      for (const [lo, fh] of tries) for (const extra of [0.6, 0.3, 0]) {
        const half = h0 + extra;
        if (!ok(half, lo, fh)) continue;
        const a = c - half, b = c + half, hi = lo + n * fh;
        const [win, id] = this.p.win(g, fh, y - lo), Y0 = this.abs(lo), Y1 = Y0 + n * win.floorH;
        this.taken.push({ s0: a, s1: b, y0: lo, y1: hi });
        this.fit.cuts.push({ s0: a, s1: b, y0: Y0, y1: Y1 });
        this.fit.panels.push({ src: {}, index: this.p.next(), s0: a, s1: b, y0: Y0, y1: Y1, wall: surf, depth: 0, win, id, rows: n, n: 1, bw: b - a, a, base: Y0, pattern: 'punched', blank: false });
        for (let i = 0; i < n; i++) { const v = lo + win.sill + i * win.floorH; this.list.push({ s: c, s0: c - g.w / 2, s1: c + g.w / 2, y0: v, y1: v + g.h, o: 0, g, on: surf, row: row + i }); }
        return true;
      }
      return false;
    };
    for (const k of W) {
      if (lay(k, k.y, k.n, 0) || k.n === 1) continue;
      let i = 0;
      while (i < k.n) {
        let j = k.n - i;
        while (j > 1 && !lay(k, k.y + i * k.pitch, j, i)) j--;
        if (j === 1) lay(k, k.y + i * k.pitch, 1, i);
        i += j;
      }
    }
  }
  block(s0: number, s1: number, y0: number, y1: number, depth: number, surf: Surf, grid?: { g: Glaze; count: number; y: number; rows: number; pitch: number; inset?: number; at?: number }, enter = false): Panel {
    const Y0 = this.abs(y0), Y1 = this.abs(y1);
    const P: Panel = { src: {}, index: this.p.next(), s0, s1, y0: Y0, y1: Y1, wall: surf, depth, id: 0, n: 0, bw: 0, a: s0, base: Y0, rows: 0, pattern: 'none', blank: true };
    if (grid) {
      const inset = grid.inset ?? 0, bw = (s1 - s0 - 2 * inset) / grid.count, pad = Math.max(0.06, Math.min(0.8, (grid.pitch - grid.g.h) * 0.55, grid.y - y0));
      const [win, id] = this.p.win(grid.g, grid.pitch, pad);
      Object.assign(P, { win, id, n: grid.count, bw, a: s0 + inset + (grid.at ?? 0), base: this.abs(grid.y) - win.sill, rows: grid.rows, pattern: 'punched', blank: false });
      for (let r = 0; r < grid.rows; r++) for (let i = 0; i < grid.count; i++) {
        const c = P.a + (i + 0.5) * bw, y = grid.y + r * win.floorH;
        if (y + grid.g.h <= y1 + 0.01) this.list.push({ s: c, s0: c - grid.g.w / 2, s1: c + grid.g.w / 2, y0: y, y1: y + grid.g.h, o: depth, g: grid.g, on: surf, row: r });
      }
    }
    this.taken.push({ s0, s1, y0, y1 });
    this.fit.cuts.push({ s0, s1, y0: depth < 0 ? this.low(y0) : Y0, y1: Y1 });
    if (enter) for (const o of this.doors) if (o.s > s0 && o.s < s1) {
      o.seat = depth; P.entered = true; o.room = depth < 0 ? [s0, s1] : undefined; o.kind = 'flush';
      o.span = Math.max(o.w, Math.min(o.span, 2 * Math.min(o.s - s0, s1 - o.s) - 0.1));
    }
    this.fit.panels.push(P);
    return P;
  }
}

export const spread = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);


export function draw(w: KitWall, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, fn: (g: Brush) => void, over = false, solid?: (g: Brush) => void) {
  return part(w, [s0, s1, y0, y1, o0, o1], over ? OVER : undefined, fn, solid);
}
export function blk(w: KitWall, f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, over = false) {
  if (w.kit.col) return false;
  if (w.kit.lod > 0) return w.face(f, [s0, s1, y0, y1], o1, over ? OVER : undefined);
  return draw(w, s0, s1, y0, y1, o0, o1, (g) => g.use(f).block(s0, s1, y0, y1, o0, o1, 0.008), over);
}
export function groundAt(k: SiteKit, w: KitWall, s: number, o = 0.5) { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); }

export const glassAt = (w: KitWall, r: Laid) => r.o - (w.kit.m.facade?.whole ? r.g.recess ?? 0.16 : 0);

export function trimWin(w: KitWall, r: Laid, sill: Surf | null, head: Surf | null, o: { h?: number; d?: number; ext?: number; hh?: number; hd?: number; hext?: number } = {}) {
  if (w.kit.col || w.kit.lod > 0) return;
  const h = o.h ?? 0.1, d = o.d ?? 0.07, e = o.ext ?? 0.04, hh = o.hh ?? 0.1, hd = o.hd ?? 0.03, he = o.hext ?? 0.1;
  const E = Math.max(e, he);
  draw(w, r.s0 - E, r.s1 + E, r.y0 - h, r.y1 + hh, r.o, r.o + d, (g) => {
    if (sill) g.use(sill).block(r.s0 - e, r.s1 + e, r.y0 - h, r.y0, r.o, r.o + d, 0.01);
    if (head) g.use(head).block(r.s0 - he, r.s1 + he, r.y1, r.y1 + hh, r.o, r.o + hd, 0.005);
  });
}
export function casing(w: KitWall, r: Rect & { o?: number }, f: Surf, t = 0.1, d = 0.035) {
  if (w.kit.col || w.kit.lod > 0) return;
  const o = r.o ?? 0;
  draw(w, r.s0 - t, r.s1 + t, r.y0 - t, r.y1 + t, o, o + d, (g) => {
    g.use(f);
    g.block(r.s0 - t, r.s0, r.y0, r.y1, o, o + d, 0, 1, L | R);
    g.block(r.s1, r.s1 + t, r.y0, r.y1, o, o + d, 0, 1, L | R);
    g.block(r.s0 - t, r.s1 + t, r.y1, r.y1 + t, o, o + d, 0);
    g.block(r.s0 - t - 0.03, r.s1 + t + 0.03, r.y0 - 0.07, r.y0, o, o + d + 0.04, 0.008);
  });
}

export function doorFrame(w: KitWall, d: KitDoor, f: Surf, t = 0.14, depth = 0.2) {
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor + 1.5, d.floor + 2.4, d.o + 0.9);
  draw(w, d.s0 - t, d.s1 + t, d.floor, d.y1 + t, d.o, d.o + depth, (g) => {
    g.use(f);
    g.block(d.s0 - t, d.s0, d.floor, d.y1, d.o, d.o + depth, 0.01, 1, L | R);
    g.block(d.s1, d.s1 + t, d.floor, d.y1, d.o, d.o + depth, 0.01, 1, L | R);
    g.block(d.s0 - t, d.s1 + t, d.y1, d.y1 + t, d.o, d.o + depth, 0.01);
  }, true);
}

export function awning(w: KitWall, s0: number, s1: number, y: number, f: Surf, o: { depth?: number; rise?: number; valance?: number; text?: string; fg?: string; o?: number } = {}) {
  const D = o.depth ?? 1.1, rise = o.rise ?? 0.8, v = o.valance ?? 0.3, z = o.o ?? 0;
  draw(w, s0, s1, y, y + v + rise, z, z + D, (g) => {
    const top: P3[] = [[s0, y + v + rise, z], [s1, y + v + rise, z], [s1, y + v, z + D], [s0, y + v, z + D]];
    g.use(f).face(top, [0, 1, 1]);
    g.front(s0, s1, y, y + v, z + D, 0.92);
    for (const [s, k] of [[s0, -1], [s1, 1]]) g.face([[s, y, z], [s, y, z + D], [s, y + v, z + D], [s, y + v + rise, z]], [k, 0, 0], 0.9);
    g.use(f, 0.6).face(top, [0, -1, -1], 0.7);
    g.q([s0, y, z + D - 0.01], [s1, y, z + D - 0.01], [s1, y + v, z + D - 0.01], [s0, y + v, z + D - 0.01], [0, 0, -1], 0.7);
    for (const [s, k] of [[s0 + 0.01, 1], [s1 - 0.01, -1]]) g.face([[s, y, z], [s, y, z + D], [s, y + v, z + D], [s, y + v + rise, z]], [k, 0, 0], 0.7);
    if (g.hi) {
      g.use(metal(0x2a2a2a)).bar([s0 + 0.03, y + 0.03, z + D - 0.03], [s1 - 0.03, y + 0.03, z + D - 0.03], 0.03);
      for (const s of [s0 + 0.03, s1 - 0.03]) g.bar([s, y + 0.03, z], [s, y + 0.03, z + D - 0.03], 0.03);
      g.use(f, 0.86);
      const n = Math.max(2, Math.round((s1 - s0) / 0.6));
      for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; g.q([s - 0.012, y + v + rise + 0.006, z], [s + 0.012, y + v + rise + 0.006, z], [s + 0.012, y + v + 0.006, z + D], [s - 0.012, y + v + 0.006, z + D], [0, 1, 1]); }
      g.use(f, 0.8).front(s0, s1, y, y + 0.025, z + D + 0.004);
    }
  }, true);
  if (o.text) Signs.lettering(w, o.text, (s0 + s1) / 2, y + v / 2, { o: z + D + 0.004, h: v * 0.62, w: s1 - s0 - 0.2, face: 'sans', style: 'flat', color: o.fg ?? '#f4f4f0', over: true });
}

export function plate(w: KitWall, text: string, s: number, y: number, W: number, H: number, fg: string, bg: number, o = 0, lit = false) {
  draw(w, s - W / 2, s + W / 2, y - H / 2, y + H / 2, o, o + 0.04, (g) => g.use(paint(bg)).block(s - W / 2, s + W / 2, y - H / 2, y + H / 2, o, o + 0.04, 0.006), true);
  if (w.kit.lod === 0) w.sign(text, s, y, W - 0.06, H - 0.06, { o: o + 0.05, fg, bg: hex(bg), lit, over: true });
}

export function bars(w: KitWall, s0: number, s1: number, y: number, o: number, f: Surf, n = 4, h = 1.0, pitch = 2.4) {
  draw(w, s0, s1, y, y + h, o - 0.03, o + 0.03, (g) => {
    g.use(f);
    const m = g.hi ? n : 2;
    for (let i = 0; i < m; i++) {
      const v = y + h - (i * (h - 0.15)) / m;
      if (g.hi) g.bar([s0, v, o], [s1, v, o], i ? 0.035 : 0.05); else g.front(s0, s1, v - 0.04, v + 0.04, o);
    }
    const k = g.hi ? Math.max(1, Math.round((s1 - s0) / pitch)) : -1;
    for (let i = 0; i <= k; i++) { const s = s0 + ((s1 - s0) * i) / k; if (g.hi) g.bar([s, y, o], [s, y + h, o], 0.05); else g.front(s - 0.04, s + 0.04, y, y + h, o); }
  }, true);
}

export function wallUnit(w: KitWall, s: number, y: number, f: Surf, W = 0.6, H = 0.4, d = 0.25, o = 0) {
  if (w.kit.col || w.kit.lod > 0) return;
  draw(w, s - W / 2, s + W / 2, y - H / 2, y + H / 2, o, o + d, (g) => {
    g.use(f).block(s - W / 2, s + W / 2, y - H / 2, y + H / 2, o, o + d, 0.012);
    g.use(f, 0.45).front(s - W / 2 + 0.05, s + W / 2 - 0.05, y - H / 2 + 0.05, y + H / 2 - 0.05, o + d + 0.004);
    if (g.close) { g.use(f, 0.9); for (let i = 1; i < 5; i++) g.rail(y - H / 2 + 0.05 + (i * (H - 0.1)) / 5, 0.025, s - W / 2 + 0.05, s + W / 2 - 0.05, o + d + 0.015, o + d, 1, true); }
  });
}

export function leaf(w: KitWall, s: number, y: number, f: Surf, trim: Surf, o = 0, W = 0.95, H = 2.1) {
  draw(w, s - W / 2 - 0.08, s + W / 2 + 0.08, y, y + H + 0.08, o, o + 0.08, (g) => {
    const a = s - W / 2, b = s + W / 2;
    g.use(f).front(a, b, y, y + H, o + 0.02);
    if (!g.hi) return;
    g.use(trim);
    g.block(a - 0.08, a, y, y + H, o, o + 0.07, 0, 1, L | R); g.block(b, b + 0.08, y, y + H, o, o + 0.07, 0, 1, L | R); g.block(a - 0.08, b + 0.08, y + H, y + H + 0.08, o, o + 0.07, 0);
    if (g.close) {
      g.use(f, 0.85);
      for (const [p, q] of [[0.25, 0.95], [1.15, 1.9]]) g.front(a + 0.15, b - 0.15, y + p, y + q, o + 0.025);
      g.use(metal(0xb08d4a)).block(b - 0.14, b - 0.08, y + 1, y + 1.06, o + 0.02, o + 0.08, 0);
    }
  });
}

export const all = (w: KitWall, fn: (g: Brush) => void) => part(w, [0, w.length, 0, w.top, 0, 0.1], OVER, fn);
export const solid = (w: KitWall, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => part(w, [s0, s1, y0, y1, o0, o1], OVER, () => {}, (g) => g.solid(s0, s1, y0, y1, o0, o1));

export function between(w: KitWall, s0: number, s1: number, y0: number, y1: number, o = 0, pad = 0.02) {
  const stops = laidOn(w).filter((r) => Math.abs(r.o - o) < 0.01 && r.y0 < y1 && r.y1 > y0).map((r): [number, number] => [r.s0 - pad, r.s1 + pad]);
  return outside(s0, s1, union(stops));
}
export function joint(g: Brush, w: KitWall, f: Surf, s0: number, s1: number, y: number, o = 0, t = 0.03) {
  g.use(f);
  for (const [a, b] of between(w, s0, s1, y - t, y + t, o)) g.front(a, b, y - t / 2, y + t / 2, o + 0.012);
}
export function seam(g: Brush, w: KitWall, f: Surf, s: number, y0: number, y1: number, o = 0, t = 0.03) {
  g.use(f);
  const stops = laidOn(w).filter((r) => Math.abs(r.o - o) < 0.01 && r.s0 < s + t && r.s1 > s - t).map((r): [number, number] => [r.y0, r.y1]);
  for (const [a, b] of outside(y0, y1, union(stops))) g.front(s - t / 2, s + t / 2, a, b, o + 0.012);
}

export function mullions(g: Brush, w: KitWall, r: Laid, f: Surf, ups: number[], rails: number[], t = 0.07) {
  const z = glassAt(w, r), W = r.s1 - r.s0, H = r.y1 - r.y0;
  g.use(f);
  const carved = z < r.o;
  for (const u of ups) { const s = r.s0 + u * W; if (carved) g.post(s, t, r.y0, r.y1, z + 0.07, z); else g.front(s - t / 2, s + t / 2, r.y0, r.y1, r.o + 0.015); }
  for (const v of rails) { const y = r.y0 + v * H; if (carved) g.rail(y, t, r.s0, r.s1, z + 0.065, z); else g.front(r.s0, r.s1, y - t / 2, y + t / 2, r.o + 0.015); }
}

export function pickets(g: Brush, f: Surf, s0: number, o0: number, s1: number, o1: number, y: number, h = 1.02, gap = 0.16) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.1) return;
  const us = (s1 - s0) / len, uo = (o1 - o0) / len;
  g.use(f);
  const line = (v: number, t: number) => {
    if (g.hi) g.bar([s0, v, o0], [s1, v, o1], t);
    else for (const k of [1, -1]) g.q([s0, v - t, o0], [s1, v - t, o1], [s1, v + t, o1], [s0, v + t, o0], [-uo * k, 0, us * k]);
  };
  line(y + h, 0.05); line(y + 0.1, 0.035);
  const n = Math.max(1, Math.round(len / (g.hi ? (g.close ? gap : gap * 1.8) : 1.5)));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, o = o0 + ((o1 - o0) * i) / n, end = i === 0 || i === n;
    if (g.hi && (end || (g.close && gap < 0.14))) g.bar([s, end ? y : y + 0.1, o], [s, y + h, o], end ? 0.05 : 0.022);
    else g.strip(s, y + 0.1, y + h, o, g.hi ? 0.035 : 0.06, -uo, us);
  }
}

export function wallPack(w: KitWall, s: number, y: number, f: Surf = metal(0x2a2a2a), o = 0) {
  if (w.kit.col || w.kit.lod > 0) return;
  part(w, [s - 0.13, s + 0.13, y - 0.12, y + 0.12, 0, 0.16], { over: true, o }, (g) => {
    g.use(f).cheek([[0, y - 0.08], [0.15, y - 0.08], [0.15, y], [0.06, y + 0.1], [0, y + 0.1]], s - 0.12, s + 0.12);
    g.use(GLOW).block(s - 0.1, s + 0.1, y - 0.11, y - 0.08, 0.03, 0.14, 0, 1, L | R | B);
  });
}

export function condensers(w: KitWall, s: number, back: number, n: number, y: number, rows = 1) {
  const body = paint(0x8d918e, SURF.louver), lid = metal(0xa3a6a3), fan = paint(0x26292b);
  const p = 1.15, len = (n - 1) * p, dep = (rows - 1) * 1.1;
  all(w, (g) => {
    if (!g.hi) { g.use(body).cube(s - 0.36, s + len + 0.36, y, y + 0.95, -back - dep - 0.36, -back + 0.36, 0, L | R | T); return; }
    for (let j = 0; j < rows; j++) {
      const o = -back - j * 1.1;
      g.use(metal(0x6d6f70)).cube(s - 0.5, s + len + 0.5, y, y + 0.15, o - 0.3, o + 0.3, 0, L | R | T);
      for (let i = 0; i < n; i++) {
        const c = s + i * p;
        g.use(body).cube(c - 0.36, c + 0.36, y + 0.15, y + 0.9, o - 0.36, o + 0.36, 0, L | R);
        g.use(lid).cube(c - 0.38, c + 0.38, y + 0.9, y + 0.96, o - 0.38, o + 0.38, 0);
        g.use(fan);
        if (g.close) g.cyl(c, o, y + 0.96, y + 0.975, 0.28, 10);
        else g.q([c - 0.25, y + 0.97, o - 0.25], [c + 0.25, y + 0.97, o - 0.25], [c + 0.25, y + 0.97, o + 0.25], [c - 0.25, y + 0.97, o + 0.25], [0, 1, 0]);
      }
    }
  });
}
export function patch(g: Brush, f: Surf, s0: number, s1: number, b0: number, b1: number, y: number) {
  g.use(f).q([s0, y, -b0], [s1, y, -b0], [s1, y, -b1], [s0, y, -b1], [0, 1, 0]);
}

export function dressDoor(w: KitWall, d: KitDoor, f: Surf, o: { t?: number; depth?: number; leaf?: Surf; glazed?: boolean } = {}) {
  doorFrame(w, d, f, o.t ?? 0.13, o.depth ?? 0.2);
  if (w.kit.lod > 0) return;
  const z = d.o, y = d.floor, wide = d.s1 - d.s0 > 1.4;
  draw(w, d.s0, d.s1, y, d.y1, z, z + 0.2, (g) => {
    g.use(o.leaf ?? f);
    g.frame(d.s0, d.s1, y, d.y1, 0.11, z + 0.14, z + 0.08, 1, ALL, 0.25);
    if (wide) g.post(d.s, 0.14, y, d.y1, z + 0.145, z + 0.08);
    if (o.glazed !== false) g.rail(y + 1.0, 0.09, d.s0 + 0.1, d.s1 - 0.1, z + 0.135, z + 0.08);
    g.use(metal(0xb4b6b8));
    for (const s of wide ? [d.s - 0.13, d.s + 0.13] : [d.s1 - 0.14]) g.bar([s, y + 0.85, z + 0.2], [s, y + 1.25, z + 0.2], 0.03);
    g.block(d.s0, d.s1, y, y + 0.04, z + 0.05, z + 0.22, 0, 1, T);
  }, true);
}

export function landing(w: KitWall, d: KitDoor, W: number, len: number, f: Surf = concrete()) {
  const a = d.s - W / 2, b = d.s + W / 2, y = d.floor;
  draw(w, a, b, y - 0.6, y, d.o, d.o + len, (g) => g.use(f).block(a, b, y - 0.6, y + 0.01, d.o, d.o + len, 0.01, 1, L | R | T), true, (g) => g.solid(a, b, y - 0.6, y, d.o, d.o + len));
}

export function backDoor(w: KitWall, s: number, y: number, f: Surf, trim: Surf) {
  Garage.serviceDoor(w, s, { kind: 'lite', surf: f, frame: trim, y, rise: 0.15, lamp: true });
}

export function roofBits(k: SiteKit, w: KitWall, deep: number, tone = 0x8e9194) {
  const y = w.top, len = w.length;
  all(w, (g) => {
    patch(g, paint(tone, SURF.membrane), len * 0.2, len * 0.8, deep * 0.5 - 0.35, deep * 0.5 + 0.35, y + 0.015);
    const h = len * 0.3;
    g.use(metal(0x9a9d9e)).cube(h - 0.5, h + 0.5, y, y + 0.4, -deep * 0.5 - 1.9, -deep * 0.5 - 0.7, 0.01, L | R | T);
    if (!g.hi) return;
    g.use(paint(0x3a3c3e));
    for (let i = 0; i < 6; i++) g.cyl(len * (0.15 + 0.14 * i), -deep * (i % 2 ? 0.25 : 0.78), y, y + 0.45, 0.06, 6);
    g.use(paint(0x2a2a2a));
    for (const s of [len * 0.35, len * 0.7]) g.cyl(s, -deep * 0.62, y, y + 0.06, 0.18, 8, 0.1);
  });
  if (k.lod === 0) { const [x, , z] = w.at(len * 0.62, 0, -deep * 0.35); P.roofVent(k, x, z, { kind: 'mushroom', along: w, y, h: 0.6 }); }
}

const FLAMINGO: Signs.Mark = { color: 0xe0307f, layers: [
  { pts: [[0.1, 0.42], [0.3, 0.36], [0.5, 0.42], [0.58, 0.55], [0.48, 0.66], [0.3, 0.66], [0.16, 0.56]] },
  { pts: [[0.44, 0.6], [0.56, 0.58], [0.5, 0.74], [0.5, 0.84], [0.56, 0.9], [0.5, 0.98], [0.42, 0.94], [0.41, 0.8]] },
  { pts: [[0.5, 0.98], [0.6, 0.97], [0.66, 0.88], [0.56, 0.9]] },
  { pts: [[0.33, 0.4], [0.37, 0.4], [0.37, 0], [0.33, 0]] },
  { pts: [[0.36, 0.38], [0.4, 0.38], [0.48, 0.2], [0.36, 0.14], [0.35, 0.18], [0.43, 0.21]] },
] };

export function smile(w: KitWall, s: number, y: number, k = 1, addr = '') {
  const W = 1.3 * k, H = 1.15 * k, pink = 0xe0307f, o = 0.065;
  draw(w, s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.08, (g) => {
    g.use(paint(0xf1f1ee)).block(s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.06, 0.01);
    g.use(paint(pink)).front(s - W / 2, s + W / 2, y - H / 2, y - H / 2 + 0.22 * k, o);
  });
  Signs.lettering(w, 'smile', s - 0.2 * k, y + 0.27 * k, { o, h: 0.2 * k, w: 0.72 * k, face: 'bold', style: 'flat', color: [0x3d7fc4, 0xe8a020, 0x6aa83a, 0xe0307f, 0x8a4fb0] });
  Signs.mark(w, FLAMINGO, s + 0.38 * k, y + 0.1 * k, 0.72 * k, { o });
  if (addr) Signs.lettering(w, addr, s - 0.2 * k, y - 0.08 * k, { o, h: 0.1 * k, w: 0.72 * k, face: 'sans', style: 'flat', color: 0x55585c });
  Signs.lettering(w, 'smilestudentliving.com', s, y - H / 2 + 0.11 * k, { o: o + 0.002, h: 0.06 * k, w: W - 0.15 * k, face: 'sans', style: 'flat', color: 0xffffff });
}

export function stripEdges(g: Brush, w: KitWall, f: Surf, tag: string, y0: number, y1: number, gap = 0.1) {
  g.use(f);
  for (const r of laidOn(w)) if (r.g.tag === tag && r.row === 0) for (const s of [r.s0 - gap - 0.08, r.s1 + gap]) {
    if (g.hi) g.block(s, s + 0.08, y0, y1, 0, 0.04, 0, 1, L | R); else g.front(s, s + 0.08, y0, y1, 0.03);
  }
}

export function gsr(w: KitWall, text: string, s: number, y: number, W = 1.6, H = 0.9) {
  const green = 0x1f4d3a;
  draw(w, s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.06, (g) => {
    g.use(paint(green)).block(s - W / 2, s + W / 2, y - H / 2, y + H / 2, 0, 0.05, 0.008);
    g.use(paint(0xf2f2ee)).front(s - W / 2, s + W / 2, y - H / 2, y - H * 0.22, 0.055);
    g.front(s - W / 2, s + W / 2, y + H * 0.32, y + H / 2, 0.055);
  }, true);
  if (w.kit.lod === 0) {
    w.sign(text, s, y + H * 0.05, W - 0.1, H * 0.5, { o: 0.06, fg: '#f2f2ee', bg: hex(green), over: true });
    w.sign('217-356-8750', s, y - H * 0.36, W - 0.1, H * 0.26, { o: 0.065, fg: '#1f4d3a', bg: '#f2f2ee', over: true });
  }
}

export function jsm(w: KitWall, text: string, s: number, y: number, o = 0) {
  draw(w, s - 0.75, s + 0.75, y - 0.5, y + 0.5, o, o + 0.08, (g) => {
    g.use(paint(0xf2f2ee)).block(s - 0.75, s + 0.75, y - 0.5, y + 0.5, o, o + 0.05, 0.01);
    g.use(paint(0x2f6b45)).front(s - 0.75, s + 0.75, y + 0.15, y + 0.5, o + 0.055);
    g.use(paint(0x9cc23c)).disc(s, y + 0.2, o + 0.05, o + 0.065, 0.36, 16);
  }, true);
  if (w.kit.lod === 0) {
    w.sign('JSM', s, y + 0.2, 0.5, 0.24, { o: o + 0.08, fg: '#ffffff', bg: '#9cc23c', over: true });
    w.sign(text, s, y - 0.32, 1.3, 0.26, { o: o + 0.065, fg: '#3a3a3a', bg: '#f2f2ee', over: true });
  }
}

export interface DoorLook {
  kind: 'grid' | 'lite' | 'slot' | 'panel' | 'store';
  leaf: Surf; frame?: Surf; cols?: number; rows?: number; side?: -1 | 1; knob?: number; t?: number; depth?: number;
  more?: DoorOpts;
}

export function doorway(w: KitWall, d: KitDoor, o: DoorLook) {
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor + 1.5, d.floor + 2.4, d.o + 0.9);
  const base: DoorOpts = { color: o.leaf, frame: o.frame ?? o.leaf, metal: o.knob, sidelights: o.side ? (o.side < 0 ? [0.3, 0] : [0, 0.3]) : undefined, base: 0.3, casing: 'plain', casingW: Math.min(0.12, o.t ?? 0.1) };
  let look: DoorOpts;
  switch (o.kind) {
    case 'grid': look = { kind: 'glazed', lights: [o.cols ?? 3, o.rows ?? 3] }; break;
    case 'lite': look = { kind: 'steel', lights: [1, 1], handle: 'lever', closer: true }; break;
    case 'slot': look = { kind: 'steel', lights: [1, 2], handle: 'pull' }; break;
    case 'panel': look = { kind: 'panel' }; break;
    case 'store': look = { kind: 'storefront', mid: 1.0, casing: 'none' }; break;
    default: { const never: never = o.kind; throw new Error(never); }
  }
  return craftDoor(w, d, { ...base, ...look, ...o.more });
}

export function entryLight(w: KitWall, d: KitDoor, out = 1.6) {
  w.castLight(d.s, d.floor + 1.7, Math.max(0, d.o) + out, { intensity: 1.0, range: 7 });
}

export function balconySet(g: Brush, s: number, y: number, o: number, seed: number) {
  if (!g.hi) return;
  const pick = hash(seed, 7), tone = paint([0x2f4f6f, 0x7a2f2a, 0x3d5a3a, 0x333333, 0xb8b4aa][Math.floor(hash(seed, 3) * 5)]);
  const chair = (c: number) => {
    g.use(tone).cube(c - 0.25, c + 0.25, y + 0.4, y + 0.44, o - 0.22, o + 0.22, 0);
    g.cube(c - 0.25, c + 0.25, y + 0.44, y + 0.88, o - 0.25, o - 0.21, 0);
    if (g.close) { g.use(metal(0x2a2a2a)); for (const k of [-0.23, 0.23]) { g.bar([c + k, y, o + 0.22], [c + k, y + 0.62, o - 0.2], 0.02); g.bar([c + k, y, o - 0.22], [c + k, y + 0.62, o + 0.2], 0.02); g.bar([c + k, y + 0.62, o - 0.22], [c + k, y + 0.62, o + 0.22], 0.04); } }
  };
  if (pick < 0.3) return;
  chair(s - 0.45);
  if (pick > 0.55) chair(s + 0.45);
  else {
    g.use(paint(0x5b6b7a)).cube(s + 0.15, s + 0.75, y, y + 0.4, o - 0.2, o + 0.2, 0.01);
    g.use(paint(0x3c4a58)).cube(s + 0.13, s + 0.77, y + 0.4, y + 0.45, o - 0.22, o + 0.22, 0);
  }
}
