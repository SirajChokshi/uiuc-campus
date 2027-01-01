import type { Building, XZ } from '../../../core/data.ts';
import type { Shop } from '../fittings.ts';
import { at, edgeAB, pt2, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { City, Detail, Door, Ids, Mass, Model, Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import type { Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { eachStep, inSteps } from '../sites/_steps.ts';
import { cloneStyle, MODE, ROOM, type Style, type Win } from '../style.ts';

export interface StyleSite { model: Model; mass: Mass }
export interface MassSite extends Shop {
  model: Model; mass: Mass; detail: Detail; index: number; doors: Door[];
    top: number;
}
export type Reg = (d: Detail, st: Style) => Ids;
export interface Site {
  record?(b: Building): Building | undefined;
  style?(st: Style, at: StyleSite): void;
  arrange?(city: City, m: Model, reg: Reg): void;
  draw?(k: MassSite): void;
  collide?(k: MassSite): void;
}

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const STEEL = paint(0x2c2e30, SURF.metal);
export const LAMP = paint(0xffc98a, SURF.lamp);

export const near = (k: MassSite) => k.lod === 0 && k.fine;

const grounds = new WeakMap<Model, (x: number, z: number) => number>();
export const keepGround = (city: City, m: Model) => grounds.set(m, (x, z) => city.groundY(x, z));
export const groundAt = (m: Model, x: number, z: number) => grounds.get(m)?.(x, z) ?? m.base;

export function own(d: Detail, w: Wall, reg: Reg, edit: (st: Style) => void) {
  const st = cloneStyle(w.style);
  edit(st);
  reg(d, st);
  w.style = st;
  return st;
}
export const blank = (st: Style) => { st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined; };
export function bare(st: Style) {
  blank(st);
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.floors = Math.max(1, st.floors);
}

export function plainWall(st: Style) {
  st.bands = false; st.cornice = 0; st.second = undefined;
  for (const f of ['belt', 'quoins', 'timber', 'cornice', 'bay_window', 'porch', 'canopy', 'chimney', 'dormers']) st.feat.delete(f);
}


export type Dir = 'N' | 'E' | 'S' | 'W';
const NORMAL: Record<Dir, XZ> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const PAD = 0.3;

export const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export class Face {
  readonly e: Edge; readonly base: number; readonly sgn: number; readonly t0: number; readonly t1: number;
  constructor(e: Edge, base: number) {
    this.e = e; this.base = base;
    const ax = Math.abs(e.tx) > Math.abs(e.tz) ? 0 : 1;
    this.sgn = (ax ? e.tz : e.tx) > 0 ? 1 : -1;
    [this.t0, this.t1] = [Math.min(e.a[ax], e.b[ax]), Math.max(e.a[ax], e.b[ax])];
  }
  s(t: number) { return Math.abs(this.e.tx) > Math.abs(this.e.tz) ? (t - this.e.a[0]) / this.e.tx : (t - this.e.a[1]) / this.e.tz; }
  span(a: number, b: number): [number, number] { const p = this.s(a), q = this.s(b); return p < q ? [p, q] : [q, p]; }
  y(h: number) { return this.base + h; }
  p(t: number, h: number, o = 0): P3 { return at(this.e, this.s(t), this.base + h, o); }
  xz(t: number, o = 0): XZ { return pt2(this.e, this.s(t), o); }

  quad(b: MeshBuf, a: number, c: number, h0: number, h1: number, o = 0.02) {
    const [s0, s1] = this.span(a, c);
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) b.wall(this.e, s0, s1, this.y(h0), this.y(h1), s0, this.y(h0), o);
  }
  bar(b: MeshBuf, a: number, c: number, h0: number, h1: number, d = 0.06, flat = false) {
    if (flat) return this.quad(b, a, c, h0, h1, 0.04);
    const [s0, s1] = this.span(a, c);
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) b.relief(this.e, s0, s1, this.y(h0), this.y(h1), d);
  }
  box(b: MeshBuf, a: number, c: number, h0: number, h1: number, o0: number, o1: number, open = 0) {
    const [s0, s1] = this.span(a, c);
    b.ebox(this.e, s0, s1, this.y(h0), this.y(h1), o0, o1, open);
  }
  prism(b: MeshBuf, pts: XZ[], o0: number, o1: number) {
    const e = this.e, P = pts.map(([t, h]) => this.p(t, h, o1));
    b.faceTo(P, e.nx, 0, e.nz);
    if (o1 - o0 < 1e-3) return;
    let ct = 0, ch = 0;
    for (const [t, h] of pts) { ct += t / pts.length; ch += h / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const [ta, ha] = pts[i], [tb, hb] = pts[(i + 1) % pts.length], dt = ((ta + tb) / 2 - ct) * this.sgn;
      b.faceTo([this.p(ta, ha, o0), this.p(tb, hb, o0), P[(i + 1) % pts.length], P[i]], e.tx * dt, (ha + hb) / 2 - ch, e.tz * dt);
    }
  }
  strut(b: MeshBuf, ta: number, ha: number, tb: number, hb: number, w = 0.14, d = 0.06, o0 = 0, flat = false) {
    const l = Math.hypot(tb - ta, hb - ha);
    if (l < 1e-3) return;
    const u = ((ha - hb) / l) * w / 2, v = ((tb - ta) / l) * w / 2;
    this.prism(b, [[ta + u, ha + v], [tb + u, hb + v], [tb - u, hb - v], [ta - u, ha - v]], flat ? d : o0, d);
  }
}

export function faceOn(dir: Dir, line: number, base: number, t0: number, t1: number): Face {
  const [nx, nz] = NORMAL[dir], tx = nz, tz = -nx, L = t1 - t0;
  const a: XZ = nx ? [line, tz > 0 ? t0 : t1] : [tx > 0 ? t0 : t1, line];
  return new Face(edgeAB(a, [a[0] + tx * L, a[1] + tz * L]), base);
}


export interface Glazed { id: number; win: Win; bw: number; n: number; wall: Surf }
export type Pane = Partial<Win> & {
    lights?: number;
};
interface Skin { e: Edge; a: number; y: number; o: number; g: Glazed; k: number }

export class Fitter {
  readonly city: City; readonly m: Model; readonly reg: Reg;
  private ids = new Map<string, number>();
  private count = 0;
  readonly skins = new Map<number, Skin[]>();
  constructor(city: City, m: Model, reg: Reg) { this.city = city; this.m = m; this.reg = reg; }

  mass(part: number) { const i = this.m.masses.findIndex((q) => q.part === part); return { i, q: this.m.masses[i], d: this.m.detail![i] }; }

  wall(part: number, dir: Dir, t?: number): Side | undefined {
    const { i, q, d } = this.mass(part), [nx, nz] = NORMAL[dir];
    let best: Side | undefined;
    for (const w of d?.walls ?? []) {
      if (w.e.nx * nx + w.e.nz * nz < 0.95) continue;
      const f = new Side(this, i, q, d, w);
      if (t !== undefined && (t < f.t0 - 0.01 || t > f.t1 + 0.01)) continue;
      if (!best || w.e.len > best.e.len) best = f;
    }
    return best;
  }

  walls(part: number) { const { i, q, d } = this.mass(part); return (d?.walls ?? []).map((w) => new Side(this, i, q, d, w)); }

  glazed(like: Win, wall: Surf, w: number, h: number, o: Pane = {}, padX = PAD, padY = PAD, n = 1): Glazed {
    const { lights, ...rest } = o;
    const win: Win = {
      mode: MODE.punched, recess: 0.14, cols: 1, rows: 2, trim: like.trim, trimBits: 0, frame: like.frame, frameW: 0.06,
      seed: this.m.seed % 997, lit: like.lit || 0.5, room: like.room ?? ROOM.hall, band: 0, glass: like.glass || 0x2e3a40,
      group: 1, shutter: like.shutter, accent: like.accent, lift: 0, fit: 0, uneven: 0, barred: true,
      ...rest, w, h, sill: padY, floorH: h + 2 * padY,
    };
    if (lights && lights > 1) { win.cols = Math.min(24, win.cols * lights); win.group = 1; }
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, win, bw: w + 2 * padX, n, wall };
  }
  next() { return this.count++; }

  skin(i: number, f: Face, like: Win, wall: Surf, c: number, w: number, h: number, tall: number, o: Pane = {}, out = 0.03, pad = 0.02) {
    const g = this.glazed(like, wall, w, tall, o, pad, pad);
    const list = this.skins.get(i) ?? [];
    this.skins.set(i, list);
    list.push({ e: f.e, a: f.s(c) - g.bw / 2, y: f.y(h) - pad, o: out, g, k: this.next() });
  }
  drawSkins(k: MassSite) {
    for (const s of this.skins.get(k.index) ?? []) drawGlazed(k.m, s.e, s.a, s.y, s.o, s.g, s.k);
  }
}

export function drawGlazed(b: MeshBuf, e: Edge, a: number, y: number, o: number, g: Glazed, k = 0) {
  b.paint(g.wall, g.id, g.bw).wall(e, a, a + g.n * g.bw, y, y + g.win.floorH, (k % 17) * g.bw, 0, o);
}

export class Side extends Face {
  readonly f: Fitter; readonly i: number; readonly q: Mass; readonly d: Detail; readonly w: Wall;
  readonly top: number; readonly foot: number;
  constructor(f: Fitter, i: number, q: Mass, d: Detail, w: Wall) {
    super(w.e, f.m.base);
    this.f = f; this.i = i; this.q = q; this.d = d; this.w = w;
    this.top = q.y1 - f.m.base; this.foot = q.y0 - f.m.base;
  }
  style(edit: (st: Style) => void) { return own(this.d, this.w, this.f.reg, edit); }
  clear(wall?: Surf) { this.style((st) => { bare(st); if (wall) st.wall = wall; }); this.w.bays = undefined; return this; }

  coat(a: number, b: number, h0: number, h1: number, wall: Surf) {
    const [s0, s1] = this.span(Math.max(this.t0, Math.min(a, b)), Math.min(this.t1, Math.max(a, b)));
    const y0 = h0 <= this.foot + 0.01 && this.q.grounded ? -1e4 : this.y(h0);
    fitOf(this.w).cuts.push({ s0, s1, y0, y1: this.y(Math.min(h1, this.top)), coat: wall, blank: true });
  }
  over(t: number) { const [x, z] = this.xz(t, -0.02); return this.d.roof.heightAt(x, z) - this.base; }
  win(c: number, w: number, h: number, tall: number, o: Pane = {}, wall = this.w.style.wall, n = 1, pitch = w + 2 * PAD): Glazed | undefined {
    const like = this.w.style.win, fit = fitOf(this.w), mid = this.s(c);
    let padX = n > 1 ? (pitch - w) / 2 : Math.min(PAD, Math.max(0.02, Math.min(mid, this.e.len - mid) - w / 2));
    if (h + tall > this.top - 0.05) { for (let j = 0; j < n; j++) this.f.skin(this.i, this, like, wall, c + (j - (n - 1) / 2) * pitch, w, h, tall, o); return undefined; }
    let padY = Math.min(PAD, Math.max(0.02, Math.min(h - this.foot, this.top - h - tall)));
    for (const o of fit.panels) {
      const gx = Math.max(o.s0 - (mid + (n * w + (n - 1) * 2 * padX) / 2), mid - (n * w + (n - 1) * 2 * padX) / 2 - o.s1);
      const gy = Math.max(o.y0 - this.y(h + tall), this.y(h) - o.y1);
      if (n === 1 && gy < padY && gx >= 0) padX = Math.min(padX, Math.max(0, gx));
      else if (gx < 0 && gy >= 0) padY = Math.min(padY, Math.max(0, gy));
    }
    const g = this.f.glazed(like, wall, w, tall, { base: this.q.grounded ? this.base : undefined, ...o }, padX, padY, n);
    const a = this.s(c) - (n * g.bw) / 2, s0 = Math.max(0, a), s1 = Math.min(this.e.len, a + n * g.bw), y0 = this.y(h) - padY, y1 = y0 + g.win.floorH;
    fit.cuts.push({ s0, s1, y0, y1 });
    fit.panels.push({ src: {}, index: this.f.next(), s0, s1, y0, y1, wall, depth: 0, win: g.win, id: g.id, rows: 1, n, bw: g.bw, a, base: y0, pattern: 'punched', blank: false });
    return g;
  }
}


type Draw = (k: MassSite) => void;
type Solid = (k: MassSite, col: MeshBuf) => void;
export class Plan extends Fitter {
  readonly draws = new Map<number, Draw[]>();
  readonly solids = new Map<number, Solid[]>();
  on(i: number, f: Draw) { const l = this.draws.get(i); if (l) l.push(f); else this.draws.set(i, [f]); }
  solid(i: number, f: Solid) { const l = this.solids.get(i); if (l) l.push(f); else this.solids.set(i, [f]); }
}

export function planned(ok: (b: Building) => boolean, build: (f: Plan) => void): Pick<Site, 'arrange' | 'draw' | 'collide'> {
  const plans = new WeakMap<Model, Plan>();
  const hooks: Required<Pick<Site, 'arrange' | 'draw' | 'collide'>> = {
    arrange(city, m, reg) {
      if (!ok(m.b)) return;
      keepGround(city, m);
      const p = new Plan(city, m, reg);
      build(p);
      plans.set(m, p);
    },
    draw(k) {
      const p = plans.get(k.model);
      if (!p) return;
      p.drawSkins(k);
      for (const f of p.draws.get(k.index) ?? []) f(k);
    },
    collide(k) { for (const f of plans.get(k.model)?.solids.get(k.index) ?? []) f(k, k.col!); },
  };
  inSteps(hooks.draw, function* (k) { const p = plans.get(k.model); if (p) { p.drawSkins(k); yield* eachStep(p.draws.get(k.index), k); } });
  return hooks;
}

export function roofSlab(b: MeshBuf, q: P3[], t: number, top: Surf, edge: Surf, under: Surf = edge) {
  b.paint(top).faceTo(q, 0, 1, 0);
  const lo = q.map(([x, y, z]): P3 => [x, y - t, z]);
  let cx = 0, cz = 0;
  for (const p of q) { cx += p[0] / q.length; cz += p[2] / q.length; }
  b.paint(edge);
  for (let i = 0; i < q.length; i++) {
    const j = (i + 1) % q.length;
    b.faceTo([q[i], q[j], lo[j], lo[i]], (q[i][0] + q[j][0]) / 2 - cx, 0, (q[i][2] + q[j][2]) / 2 - cz);
  }
  b.paint(under).faceTo(lo, 0, -1, 0);
}

export function gableRoof(b: MeshBuf, f: Face, c: number, hw: number, h: number, rise: number, o0: number, o1: number, t: number, roof: Surf, edge: Surf) {
  for (const k of [-1, 1]) roofSlab(b, [f.p(c, h + rise + t, o0), f.p(c + k * hw, h + t, o0), f.p(c + k * hw, h + t, o1), f.p(c, h + rise + t, o1)], t, roof, edge);
}

export function buttress(b: MeshBuf, f: Face, c: number, w: number, h0: number, h1: number, d0: number, d1: number, slope = 0.5) {
  const a = c - w / 2, z = c + w / 2, e = f.e;
  b.faceTo([f.p(a, h1, d1), f.p(z, h1, d1), f.p(z, h1 + slope, 0), f.p(a, h1 + slope, 0)], e.nx, 1, e.nz);
  b.faceTo([f.p(a, h0, d0), f.p(z, h0, d0), f.p(z, h1, d1), f.p(a, h1, d1)], e.nx, 0, e.nz);
  for (const [t, k] of [[a, -1], [z, 1]]) {
    const s = k * f.sgn;
    b.faceTo([f.p(t, h0, 0), f.p(t, h0, d0), f.p(t, h1, d1), f.p(t, h1 + slope, 0)], e.tx * s, 0, e.tz * s);
  }
}

export function archHead(b: MeshBuf, f: Face, a: number, c: number, h0: number, rise: number, h1: number, o0: number, o1: number, n = 8, pointed = false) {
  const mid = (a + c) / 2, hw = (c - a) / 2;
  const H = (t: number) => {
    const u = Math.min(1, Math.abs(t - mid) / hw);
    if (pointed) return h0 + rise * (u < 0.55 ? 1 - 0.22 * (u / 0.55) : 0.78 * Math.sqrt(Math.max(0, 1 - ((u - 0.55) / 0.45) ** 2)));
    const R = (hw * hw + rise * rise) / (2 * rise);
    return h0 + rise - R + Math.sqrt(Math.max(0, R * R - (t - mid) ** 2));
  };
  const e = f.e;
  for (let i = 0; i < n; i++) {
    const p = a + ((c - a) * i) / n, q = a + ((c - a) * (i + 1)) / n, hp = H(p), hq = H(q);
    b.faceTo([f.p(p, hp, o1), f.p(q, hq, o1), f.p(q, h1, o1), f.p(p, h1, o1)], e.nx, 0, e.nz);
    b.faceTo([f.p(p, hp, o0), f.p(q, hq, o0), f.p(q, h1, o0), f.p(p, h1, o0)], -e.nx, 0, -e.nz);
    b.faceTo([f.p(p, hp, o0), f.p(q, hq, o0), f.p(q, hq, o1), f.p(p, hp, o1)], 0, -1, 0);
  }
  return H;
}

export function mullions(b: MeshBuf, f: Face, c: number, w: number, h: number, tall: number, n: number, t = 0.12, d = 0.08, frame = t, flat = false) {
  const a = c - w / 2, z = c + w / 2, each = w / n;
  if (frame > 0) {
    f.bar(b, a - frame, z + frame, h - frame, h, d, flat); f.bar(b, a - frame, z + frame, h + tall, h + tall + frame, d, flat);
    f.bar(b, a - frame, a, h, h + tall, d, flat); f.bar(b, z, z + frame, h, h + tall, d, flat);
  }
  for (let i = 1; i < n; i++) f.bar(b, a + i * each - t / 2, a + i * each + t / 2, h, h + tall, d, flat);
}

export function stack(b: MeshBuf, x: number, z: number, sx: number, sz: number, y0: number, y1: number, body: Surf, cap: Surf) {
  b.paint(body).box(x, y0, z, sx, y1 - y0 - 0.2, sz);
  b.paint(cap).box(x, y1 - 0.2, z, sx + 0.16, 0.2, sz + 0.16, 1, 0, 0);
}

type Stroke = XZ[] | { c: [number, number, number, number, number, number] };
const GLYPHS: Record<string, Stroke[]> = {
  'Π': [[[0.15, 0], [0.15, 0.95]], [[0.85, 0], [0.85, 0.95]], [[0.05, 0.95], [0.95, 0.95]]],
  'Β': [[[0.2, 0], [0.2, 1]], { c: [0.5, 0.74, 0.3, 0.21, -0.25, 0.25] }, [[0.2, 0.95], [0.5, 0.95]], [[0.2, 0.53], [0.55, 0.53]], { c: [0.55, 0.29, 0.33, 0.24, -0.25, 0.25] }, [[0.2, 0.05], [0.55, 0.05]]],
  'Φ': [[[0.5, 0], [0.5, 1]], { c: [0.5, 0.52, 0.48, 0.27, 0, 1] }],
  'Α': [[[0.05, 0], [0.5, 1], [0.95, 0]], [[0.22, 0.35], [0.78, 0.35]]],
  'Ο': [{ c: [0.5, 0.5, 0.45, 0.47, 0, 1] }],
  'Δ': [[[0.05, 0.05], [0.5, 1], [0.95, 0.05], [0.05, 0.05]]],
  'Χ': [[[0.1, 0], [0.9, 1]], [[0.1, 1], [0.9, 0]]],
  'Ω': [{ c: [0.5, 0.55, 0.42, 0.42, -0.15, 0.65] }, [[0, 0.05], [0.35, 0.05], [0.26, 0.2]], [[1, 0.05], [0.65, 0.05], [0.74, 0.2]]],
  'Γ': [[[0.2, 0], [0.2, 0.95], [0.9, 0.95]]],
};

export function letters(b: MeshBuf, f: Face, text: string, c: number, h: number, size: number, gap = 0.3, down = false, flat = false) {
  const list = [...text], W = size * 0.78, step = down ? size * 1.35 : W + size * gap;
  list.forEach((ch, i) => {
    const mid = (i - (list.length - 1) / 2) * step;
    const X = (u: number) => c + f.sgn * ((down ? 0 : mid) + (u - 0.5) * W), Y = (v: number) => h + v * size - (down ? mid : 0);
    for (const g of GLYPHS[ch] ?? []) {
      let pts: XZ[];
      if (Array.isArray(g)) pts = g;
      else {
        const [cx, cy, rx, ry, a0, a1] = g.c, n = Math.max(4, Math.round((a1 - a0) * 12));
        pts = Array.from({ length: n + 1 }, (_, j): XZ => { const t = (a0 + ((a1 - a0) * j) / n) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
      }
      for (let j = 0; j + 1 < pts.length; j++) f.strut(b, X(pts[j][0]), Y(pts[j][1]), X(pts[j + 1][0]), Y(pts[j + 1][1]), size * 0.12, 0.05, 0, flat);
    }
  });
}


export interface Doorway { o: Door; f: Face; c: number; floor: number; head: number; i: number }
export function doorway(m: Model, o: Door | undefined = m.doors?.find((d) => d.main)): Doorway | undefined {
  if (!o) return undefined;
  const e = o.wall.e, f = new Face(e, m.base), floor = o.ground + o.rise - m.base;
  return { o, f, c: Math.abs(e.tx) > Math.abs(e.tz) ? e.a[0] + e.tx * o.s : e.a[1] + e.tz * o.s, floor, head: floor + o.h, i: o.mass };
}

export function doorframe(f: Plan, D: Doorway, look: Surf, half: number) {
  const head = D.head + 0.05;
  f.on(D.i, (k) => {
    if (k.lod > 1) return;
    const b = k.m.paint(look), { f: F, c } = D, flat = k.lod > 0;
    for (const s of [-1, 1]) F.bar(b, c + s * half, c + s * (half + 0.2), D.floor, head, 0.1, flat);
    F.bar(b, c - half - 0.2, c + half + 0.2, head, head + 0.25, 0.1, flat);
    F.bar(b, c - half - 0.3, c + half + 0.3, head + 0.25, head + 0.37, 0.2, flat);
  });
}

export function both(f: Plan, i: number, shape: (b: MeshBuf) => void) { f.on(i, (k) => shape(k.m)); f.solid(i, (_k, col) => shape(col)); }

export interface Dress {
    pane: Pane; look: Surf;   t?: number; d?: number;   transom?: number;
    shutters?: Surf;   sill?: number;
}
export type Light = [c: number, w: number, h0: number, h1: number, n?: number];
export function lights(f: Plan, F: Side, list: Light[], D: Dress, wall = F.w.style.wall) {
  const t = D.t ?? 0.1, d = D.d ?? 0.06;
  for (const [c, w, h0, h1, n = 1] of list) F.win(c, w, h0, h1 - h0, { ...D.pane, lights: n }, wall);
  f.on(F.i, (k) => {
    if (k.lod > 1) return;
    const b = k.m, flat = k.lod > 0;
    for (const [c, w, h0, h1, n = 1] of list) {
      b.paint(D.look);
      mullions(b, F, c, w, h0, h1 - h0, flat ? 1 : n, t * 0.9, d, t, flat);
      if (D.sill && !flat) F.bar(b, c - w / 2 - t - 0.05, c + w / 2 + t + 0.05, h0 - t, h0 - 0.01, D.sill);
      if (D.transom && !flat) F.bar(b, c - w / 2, c + w / 2, h1 - D.transom - t / 2, h1 - D.transom + t / 2, d);
      if (D.shutters) { b.paint(D.shutters); for (const s of [-1, 1]) F.bar(b, c + s * (w / 2 + t), c + s * (w * 0.95 + t), h0, h1, 0.05, flat); }
    }
  });
}

export function profileRoof(f: Plan, i: number, axis: 0 | 1, prof: XZ[], over = 0, overEnds: [number, number] = [over, over], surf?: Surf) {
  const q = f.m.masses[i], d = f.m.detail![i], base = f.m.base, B = q.box;
  const [a0, a1] = axis ? [B.minX, B.maxX] : [B.minZ, B.maxZ];
  const P = (a: number, t: number, h: number): P3 => (axis ? [a, base + h, t] : [t, base + h, a]);
  const H = (t: number) => {
    let j = 0;
    while (j < prof.length - 2 && t > prof[j + 1][0]) j++;
    const [t0, h0] = prof[j], [t1, h1] = prof[j + 1];
    return h0 + ((h1 - h0) * (t - t0)) / (t1 - t0);
  };
  const eave = q.y1, foot = eave - base;
  const R: RoofPlan = { shape: 'gabled', lopsided: true, eave, top: base + Math.max(...prof.map((p) => p[1])), faces: [], walls: [], flat: [], flatY: eave, ridges: [], eaves: [], box: d.roof.box, heightAt: (x, z) => base + H(axis ? z : x) };
  const peak = prof.reduce((m, p) => (p[1] > m[1] ? p : m));
  R.ridges.push([P(a0, peak[0], peak[1]), P(a1, peak[0], peak[1])]);
  for (let j = 0; j + 1 < prof.length; j++) {
    const [t0, h0] = prof[j], [t1, h1] = prof[j + 1];
    R.faces.push([P(a0, t0, h0), P(a1, t0, h0), P(a1, t1, h1), P(a0, t1, h1)]);
    [a0, a1].forEach((a, end) => {
      const o = overEnds[end];
      if (o <= 0) return;
      const b = a + (end ? o : -o);
      R.eaves.push({ q: [P(a, t0, h0), P(a, t1, h1), P(b, t1, h1), P(b, t0, h0)], rake: true });
    });
  }
  if (over > 0) for (const [j, s] of [[0, -1], [prof.length - 1, 1]]) {
    const [t, h] = prof[j], u = t + s * over, g = H(u);
    R.eaves.push({ q: [P(a0, t, h), P(a1, t, h), P(a1, u, g), P(a0, u, g)], rake: false });
  }
  for (const { e } of d.walls) {
    const ta = e.a[axis], tb = e.b[axis];
    const cuts = [ta, ...prof.map((p) => p[0]).filter((t) => (t - ta) * (t - tb) < -1e-6).sort((m, n) => (m - n) * (tb - ta)), tb];
    for (let j = 0; j + 1 < cuts.length; j++) {
      const h0 = H(cuts[j]), h1 = H(cuts[j + 1]);
      if (Math.max(h0, h1) - foot < 0.01) continue;
      const len = tb - ta, on = (u: number, y: number): P3 => [e.a[0] + (e.b[0] - e.a[0]) * u, y, e.a[1] + (e.b[1] - e.a[1]) * u];
      const [u0, u1] = Math.abs(len) > 1e-6 ? [(cuts[j] - ta) / len, (cuts[j + 1] - ta) / len] : [0, 1];
      const pts = [on(u0, eave), on(u1, eave), on(u1, base + h1), on(u0, base + h0)];
      R.walls.push({ e, pts, surf });
    }
  }
  d.roof = R; d.gables = undefined;
  return H;
}

const TREAD = 0.32;
export function flightOut(f: Plan, i: number, F: Face, c: number, w: number, o: number, top: number, g: number, look: Surf, rail?: Surf) {
  const rise = top - g;
  if (rise < 0.08) return o;
  const n = Math.ceil(rise / 0.17), r = rise / n, end = o + (n - 1) * TREAD;
  f.on(i, (k) => {
    const b = k.m.paint(look);
    if (k.lod > 1) {
      b.faceTo([F.p(c - w / 2, top, o), F.p(c + w / 2, top, o), F.p(c + w / 2, g, end + TREAD), F.p(c - w / 2, g, end + TREAD)], 0, 1, 0);
      return;
    }
    for (let j = 1; j < n; j++) F.box(b, c - w / 2, c + w / 2, g - 0.6, top - j * r, o + (j - 1) * TREAD, o + j * TREAD, 1);
    if (!rail || rise < 0.5) return;
    b.paint(rail);
    for (const s of [-1, 1]) {
      const t = c + s * (w / 2 - 0.08);
      b.beam(F.p(t, top + 0.9, o - 0.1), F.p(t, g + r + 0.9, end), 0.05);
      b.beam(F.p(t, top, o - 0.1), F.p(t, top + 0.9, o - 0.1), 0.04);
      b.beam(F.p(t, g, end), F.p(t, g + r + 0.9, end), 0.04);
    }
  });
  f.solid(i, (_k, col) => {
    const a = c - w / 2, z = c + w / 2, out = end + TREAD;
    col.faceTo([F.p(a, top, o), F.p(z, top, o), F.p(z, g, out), F.p(a, g, out)], 0, 1, 0);
    for (const [t, s] of [[a, -1], [z, 1]]) col.faceTo([F.p(t, g - 0.5, o), F.p(t, top, o), F.p(t, g, out), F.p(t, g - 0.5, out)], F.e.tx * s * F.sgn, 0, F.e.tz * s * F.sgn);
  });
  return end + TREAD;
}

export interface TerraceLook { wall: Surf; cap: Surf; floor: Surf;   lip?: number; rail?: Surf; back?: number }
export function terrace(f: Plan, D: Doorway, a: number, z: number, out: number, w: number, L: TerraceLook) {
  const { f: F, c, floor, i } = D, lip = L.lip ?? 0.15, th = 0.3, back = L.back ?? 0;
  const e = F.e;
  (f.m.terraces ??= []).push({ at: F.xz(c, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top: F.y(floor) });
  f.on(i, (k) => {
    const b = k.m;
    F.box(b.paint(L.floor), a + 0.05, z - 0.05, floor - 2, floor - 0.005, back, out - 0.05, 1);
    for (const [p, q] of [[a, c - w / 2], [c + w / 2, z]]) {
      F.box(b.paint(L.wall), p, q, floor - 2, floor + lip, out - th, out, 1);
      F.box(b.paint(L.cap), p - 0.03, q + 0.03, floor + lip, floor + lip + 0.08, out - th - 0.03, out + 0.04);
    }
    for (const [p, top] of [[a, a + th], [z - th, z]]) {
      F.box(b.paint(L.wall), p, top, floor - 2, floor + lip, back, out - th, 1);
      F.box(b.paint(L.cap), p - 0.03, top + 0.03, floor + lip, floor + lip + 0.08, back, out - th);
    }
  });
  f.solid(i, (_k, col) => F.box(col, a, z, floor - 2, floor, back, out, 1));
  const [x, zz] = F.xz(c, out + 1.5);
  return flightOut(f, i, F, c, w, out, floor, groundAt(f.m, x, zz) - F.base, paint(0xa8a49c, SURF.concrete), L.rail ?? STEEL);
}

export function railing(b: MeshBuf, F: Face, a: number, z: number, h: number, o: number, lod: number, tall = 1) {
  F.box(b, a, z, h + tall - 0.05, h + tall, o - 0.03, o + 0.03, lod ? 1 : 0);
  if (lod > 1) return;
  F.box(b, a, z, h + 0.1, h + 0.14, o - 0.02, o + 0.02);
  const step = lod ? 1.5 : 0.16, n = Math.max(1, Math.round(Math.abs(z - a) / step));
  for (let j = 0; j <= n; j++) { const t = a + ((z - a) * j) / n; F.box(b, t - 0.012, t + 0.012, h, h + tall, o - 0.012, o + 0.012, 3); }
}

export function urn(b: MeshBuf, [x, z]: XZ, y: number, look: Surf) {
  b.paint(look).cyl(x, y, z, 0.16, 0.1, 0.25, 10);
  b.cyl(x, y + 0.25, z, 0.14, 0.32, 0.45, 12);
  b.cyl(x, y + 0.7, z, 0.35, 0.35, 0.08, 12);
  b.paint(paint(0x4d6a34, SURF.foliage)).cyl(x, y + 0.78, z, 0.3, 0.05, 0.55, 8);
}

export function stretches(F: Side): [number, number, number][] {
  const e = F.e, ax = Math.abs(e.tx) > Math.abs(e.tz) ? 0 : 1, d = ax ? e.tz : e.tx;
  return F.w.runs.filter((r) => r.hide < F.q.y1 - 0.3 && r.clear > 1.5).map((r) => {
    const a = e.a[ax] + d * r.s0, z = e.a[ax] + d * r.s1;
    return [Math.min(a, z), Math.max(a, z), Math.max(F.foot, r.hide - F.base)];
  });
}

export const along = (a: number, z: number, n: number) => Array.from({ length: n }, (_, j) => a + ((z - a) * (j + 0.5)) / n);

export function rows(f: Plan, F: Side, pitch: number, w: number, list: [number, number][], o: Pane, n = 1, wall = F.w.style.wall) {
  const doors = (f.m.doors ?? []).filter((d) => d.wall === F.w).map((d) => doorway(f.m, d)!);
  return stretches(F).flatMap(([a, z, floor]) => {
    const count = Math.max(Math.abs(z - a) > w + 1 ? 1 : 0, Math.floor(Math.abs(z - a) / pitch + 0.2));
    if (!count) return [];
    const cs = along(a, z, count).map((c) => Math.round(c * 100) / 100);
    for (const [h0, h1] of list) {
      if (h0 < floor + 0.15 || h1 > F.top - 0.1) continue;
      const free = cs.filter((c) => !doors.some((d) => Math.abs(d.c - c) < w / 2 + d.o.w / 2 + 0.4 && h0 < d.head + 0.3));
      if (free.length === cs.length && cs.length > 1) F.win((cs[0] + cs[cs.length - 1]) / 2, w, h0, h1 - h0, { ...o, lights: n }, wall, cs.length, Math.round(((z - a) / count) * 100) / 100);
      else for (const c of free) F.win(c, w, h0, h1 - h0, { ...o, lights: n }, wall);
    }
    return [{ a, z, floor, cs }];
  });
}

export function brace(b: MeshBuf, F: Face, ta: number, ha: number, tb: number, hb: number, bow: number, w = 0.18, d = 0.06, flat = false) {
  const n = flat ? 2 : 5, L = Math.hypot(tb - ta, hb - ha), pt = (u: number): XZ => { const k = (4 * u * (1 - u) * bow) / L; return [ta + (tb - ta) * u - (hb - ha) * k, ha + (hb - ha) * u + (tb - ta) * k]; };
  for (let j = 0; j < n; j++) { const p = pt(j / n), q = pt((j + 1) / n); F.strut(b, p[0], p[1], q[0], q[1], w, d, 0, true); }
}

export function bayEdges(F: Face, plan: XZ[]): { pts: XZ[]; edges: Edge[] } {
  const pts = plan.map(([t, o]) => F.xz(t, o));
  if (F.sgn < 0) pts.reverse();
  return { pts, edges: pts.slice(1).map((p, j) => edgeAB(pts[j], p)) };
}

export function portico(f: Plan, D: Doorway, cs: number[], out: number, ceil: number, r: number, look: Surf, deck: Surf) {
  const { f: F, floor, i, c } = D, a = Math.min(...cs) - 0.6, z = Math.max(...cs) + 0.6, top = ceil + 0.7;
  (f.m.terraces ??= []).push({ at: F.xz(c, 1), tx: F.e.tx, tz: F.e.tz, hw: 1.5, hd: 1.5, top: F.y(floor) });
  both(f, i, (b) => F.box(b.paint(deck), a - 0.2, z + 0.2, floor - 1.5, floor, 0, out + r + 0.3, 1));
  flightOut(f, i, F, c, z - a + 0.4, out + r + 0.3, floor, groundAt(f.m, ...F.xz(c, out + 1.5)) - F.base, deck);
  f.solid(i, (_k, col) => { for (const t of cs) F.box(col, t - r, t + r, floor, ceil, out - r, out + r, 1); });
  f.on(i, (k) => {
    const b = k.m.paint(look), n = k.lod ? 6 : 14, H = ceil - floor;
    for (const t of cs) {
      const [x, y, zz] = F.p(t, floor, out);
      b.cyl(x, y, zz, r * 1.35, r * 1.25, 0.2, n);
      b.cyl(x, y + 0.2, zz, r, r * 0.84, H - 0.5, n, false);
      b.cyl(x, y + H - 0.3, zz, r * 0.9, r * 1.3, 0.18, n, false);
      b.box(x, y + H - 0.12, zz, r * 2.7, 0.12, r * 2.7, 1, 0, 2);
      if (!k.lod) F.bar(b, t - r, t + r, floor, ceil, 0.12);
    }
    F.box(b, a + 0.1, z - 0.1, ceil, top - 0.2, 0, out + r + 0.1);
    F.box(b, a - 0.1, z + 0.1, top - 0.2, top, 0, out + r + 0.3);
  });
  return top;
}
