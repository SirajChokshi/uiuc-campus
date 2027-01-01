import type { Building, XZ } from '../../../core/data.ts';
import { at, edgeAB, pt2, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { City, Detail, Door, Ids, Mass, Model, Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import type { Edge } from '../poly.ts';
import { cloneStyle, MODE, ROOM, type Style, type Win } from '../style.ts';

export interface MassSite { m: MeshBuf; lod: number; fine: boolean; gr: number;   top: number }
type Reg = (d: Detail, st: Style) => Ids;
export interface Site {
  style?(st: Style, at: { model: Model; mass: Mass }): void;
  arrange?(city: City, m: Model, reg: Reg): void;
  draw?(m: Model, index: number, k: MassSite): void;
  collide?(m: Model, index: number, col: MeshBuf): void;
}

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const LAMP = paint(0xffc98a, SURF.lamp);

export const near = (k: MassSite) => k.lod === 0 && k.fine;

const grounds = new WeakMap<Model, (x: number, z: number) => number>();
const keepGround = (city: City, m: Model) => grounds.set(m, (x, z) => city.groundY(x, z));
export const groundAt = (m: Model, x: number, z: number) => grounds.get(m)?.(x, z) ?? m.base;

function own(d: Detail, w: Wall, reg: Reg, edit: (st: Style) => void) {
  const st = cloneStyle(w.style);
  edit(st);
  reg(d, st);
  w.style = st;
  return st;
}
const blank = (st: Style) => { st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined; };
function bare(st: Style) {
  blank(st);
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.floors = Math.max(1, st.floors);
}

export type Dir = 'N' | 'E' | 'S' | 'W';
const NORMAL: Record<Dir, XZ> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const PAD = 0.3;

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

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
}

export function faceOn(dir: Dir, line: number, base: number, t0: number, t1: number): Face {
  const [nx, nz] = NORMAL[dir], tx = nz, tz = -nx, L = t1 - t0;
  const a: XZ = nx ? [line, tz > 0 ? t0 : t1] : [tx > 0 ? t0 : t1, line];
  return new Face(edgeAB(a, [a[0] + tx * L, a[1] + tz * L]), base);
}


export interface Glazed { id: number; win: Win; bw: number; n: number; wall: Surf }
export type Pane = Partial<Win>;

export class Fitter {
  readonly city: City; readonly m: Model; readonly reg: Reg;
  private ids = new Map<string, number>();
  private count = 0;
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
    const win: Win = {
      mode: MODE.punched, recess: 0.14, cols: 1, rows: 2, trim: like.trim, trimBits: 0, frame: like.frame, frameW: 0.06,
      seed: this.m.seed % 997, lit: like.lit || 0.5, room: like.room ?? ROOM.hall, band: 0, glass: like.glass || 0x2e3a40,
      group: 1, shutter: like.shutter, accent: like.accent, lift: 0, fit: 0, uneven: 0, barred: true,
      ...o, w, h, sill: padY, floorH: h + 2 * padY,
    };
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, win, bw: w + 2 * padX, n, wall };
  }
  next() { return this.count++; }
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
  win(c: number, w: number, h: number, tall: number, o: Pane = {}, wall = this.w.style.wall, n = 1, pitch = w + 2 * PAD): Glazed | undefined {
    const like = this.w.style.win, fit = fitOf(this.w), mid = this.s(c);
    let padX = n > 1 ? (pitch - w) / 2 : Math.min(PAD, Math.max(0.02, Math.min(mid, this.e.len - mid) - w / 2));
    if (h + tall > this.top - 0.05) return undefined;
    let padY = Math.min(PAD, Math.max(0.02, Math.min(h - this.foot, this.top - h - tall)));
    for (const o of fit.panels) {
      const gx = Math.max(o.s0 - (mid + (n * w + (n - 1) * 2 * padX) / 2), mid - (n * w + (n - 1) * 2 * padX) / 2 - o.s1);
      const gy = Math.max(o.y0 - this.y(h + tall), this.y(h) - o.y1);
      if (n === 1 && gy < padY && gx >= 0) padX = Math.min(padX, Math.max(0, gx));
      else if (gx < 0 && gy >= 0) padY = Math.min(padY, Math.max(0, gy));
    }
    const g = this.f.glazed(like, wall, w, tall, { base: this.q.grounded ? this.base : undefined, ...o }, padX, padY, n);
    const a = mid - (n * g.bw) / 2, s0 = Math.max(0, a), s1 = Math.min(this.e.len, a + n * g.bw), y0 = this.y(h) - padY, y1 = y0 + g.win.floorH;
    fit.cuts.push({ s0, s1, y0, y1 });
    fit.panels.push({ src: {}, index: this.f.next(), s0, s1, y0, y1, wall, depth: 0, win: g.win, id: g.id, rows: 1, n, bw: g.bw, a, base: y0, pattern: 'punched', blank: false });
    return g;
  }
}


type Draw = (k: MassSite) => void;
type Solid = (col: MeshBuf) => void;
export class Plan extends Fitter {
  readonly draws = new Map<number, Draw[]>();
  readonly solids = new Map<number, Solid[]>();
  on(i: number, f: Draw) { const l = this.draws.get(i); if (l) l.push(f); else this.draws.set(i, [f]); }
  solid(i: number, f: Solid) { const l = this.solids.get(i); if (l) l.push(f); else this.solids.set(i, [f]); }
}

export function planned(ok: (b: Building) => boolean, build: (f: Plan) => void): Pick<Site, 'arrange' | 'draw' | 'collide'> {
  const plans = new WeakMap<Model, Plan>();
  return {
    arrange(city, m, reg) {
      if (!ok(m.b)) return;
      keepGround(city, m);
      const p = new Plan(city, m, reg);
      build(p);
      plans.set(m, p);
    },
    draw(m, index, k) { for (const f of plans.get(m)?.draws.get(index) ?? []) f(k); },
    collide(m, index, col) { for (const f of plans.get(m)?.solids.get(index) ?? []) f(col); },
  };
}

export interface Doorway { o: Door; f: Face; c: number; floor: number; head: number; i: number }
export function doorway(m: Model, o: Door | undefined = m.doors?.find((d) => d.main)): Doorway | undefined {
  if (!o) return undefined;
  const e = o.wall.e, f = new Face(e, m.base), floor = o.ground + o.rise - m.base;
  return { o, f, c: Math.abs(e.tx) > Math.abs(e.tz) ? e.a[0] + e.tx * o.s : e.a[1] + e.tz * o.s, floor, head: floor + o.h, i: o.mass };
}

export function stretches(F: Side): [number, number, number][] {
  const e = F.e, ax = Math.abs(e.tx) > Math.abs(e.tz) ? 0 : 1, d = ax ? e.tz : e.tx;
  return F.w.runs.filter((r) => r.hide < F.q.y1 - 0.3 && r.clear > 1.5).map((r) => {
    const a = e.a[ax] + d * r.s0, z = e.a[ax] + d * r.s1;
    return [Math.min(a, z), Math.max(a, z), Math.max(F.foot, r.hide - F.base)];
  });
}

export const along = (a: number, z: number, n: number) => Array.from({ length: n }, (_, j) => a + ((z - a) * (j + 0.5)) / n);
