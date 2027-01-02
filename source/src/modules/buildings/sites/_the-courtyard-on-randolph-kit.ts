
import type { KitSite as UnloadKitSite } from '../realism/mf-site-kit.ts';
import type { SignSpot } from '../build.ts';
import type { Cut } from '../mesh.ts';
import { depthOf } from '../realism/facades.ts';
import { craftDoor, hideGeneratedDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Rails from '../realism/mf-craft-rails.ts';
import { ALL, B, Brush, L, R, T, type P2 } from '../realism/mf-parts-core.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { at, cloneStyle, edgeAB, MODE, pt2, shade, SURF as S, type CastLight, type City, type Detail, type Door, type Edge, type Mass, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Style, type Surf, type Wall, type Win, type XZ } from './_api.ts';

export { ALL, B, L, R, T, Rails, type Brush, type KitWall, type P2, type SiteKit };
export const paint = (c: number, s: number = S.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const LAMP = paint(0xffd7a0, S.lamp);
export const IRON = paint(0x26282a, S.metal);
const r2 = (v: number) => Math.round(v * 100) / 100;

export type Look = Partial<Win>;
export type Rect = [s0: number, s1: number, h0: number, h1: number];
export interface Opening { s0: number; s1: number; h0: number; h1: number; win: Win; row: number; col: number }
type Draw = (k: MassSite, b: MeshBuf) => void;

export const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export function plain(st: Style) {
  st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined;
  st.ground = st.top = st.second = undefined; st.floors = Math.max(1, st.floors);
  st.bands = false; st.cornice = 0; st.plinthH = 0; st.exact = true; st.trimGiven = true;
  st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice', 'no_chimney', 'no_hvac']);
}

export class Plane {
  readonly e: Edge; readonly base: number;
  constructor(e: Edge, base: number) { this.e = e; this.base = base; }
  get len() { return this.e.len; }
  p(s: number, h: number, o = 0): P3 { return at(this.e, s, this.base + h, o); }
  xz(s: number, o = 0): XZ { return pt2(this.e, s, o); }
  sOf(x: number, z: number) { return (x - this.e.a[0]) * this.e.tx + (z - this.e.a[1]) * this.e.tz; }
  out(o: number) { return new Plane(edgeAB(pt2(this.e, 0, o), pt2(this.e, this.e.len, o)), this.base); }
  across(s: number, o0: number, o1: number, dir: 1 | -1) {
    return new Plane(dir > 0 ? edgeAB(pt2(this.e, s, o1), pt2(this.e, s, o0)) : edgeAB(pt2(this.e, s, o0), pt2(this.e, s, o1)), this.base);
  }
  quad(b: MeshBuf, s0: number, s1: number, h0: number, h1: number, o = 0.02) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) b.wall(this.e, s0, s1, this.base + h0, this.base + h1, s0, h0, o);
  }
  box(b: MeshBuf, s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, open = 0) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && o1 - o0 > 1e-3) b.ebox(this.e, s0, s1, this.base + h0, this.base + h1, o0, o1, open);
  }
  bar(b: MeshBuf, s0: number, s1: number, h0: number, h1: number, d: number, lod = 0) {
    if (lod) return this.quad(b, s0, s1, h0, h1, Math.min(0.05, d));
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) b.relief(this.e, s0, s1, this.base + h0, this.base + h1, d);
  }
  flat(b: MeshBuf, s0: number, s1: number, h: number, o0: number, o1: number, up = 1) {
    b.faceTo([this.p(s0, h, o0), this.p(s1, h, o0), this.p(s1, h, o1), this.p(s0, h, o1)], 0, up, 0);
  }
  prism(b: MeshBuf, pts: XZ[], o0: number, o1: number, back = false) {
    const e = this.e, F = pts.map(([s, h]) => this.p(s, h, o1));
    b.faceTo(F, e.nx, 0, e.nz);
    if (o1 - o0 < 1e-3) return;
    const B = pts.map(([s, h]) => this.p(s, h, o0));
    if (back) b.faceTo(B, -e.nx, 0, -e.nz);
    let cs = 0, ch = 0;
    for (const [s, h] of pts) { cs += s / pts.length; ch += h / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, ds = (pts[i][0] + pts[j][0]) / 2 - cs;
      b.faceTo([B[i], B[j], F[j], F[i]], e.tx * ds, (pts[i][1] + pts[j][1]) / 2 - ch, e.tz * ds);
    }
  }
  strut(b: MeshBuf, sa: number, ha: number, sb: number, hb: number, w: number, o0: number, o1: number) {
    const l = Math.hypot(sb - sa, hb - ha) || 1, u = ((ha - hb) / l) * w / 2, v = ((sb - sa) / l) * w / 2;
    this.prism(b, [[sa + u, ha + v], [sb + u, hb + v], [sb - u, hb - v], [sa - u, ha - v]], o0, o1);
  }
  beam(b: MeshBuf, a: P3, c: P3, w: number) { b.beam(this.p(...a), this.p(...c), w); }
}

export class Face extends Plane {
  readonly W: Work; readonly i: number; readonly q: Mass; readonly d: Detail; readonly w: Wall;
  readonly top: number; readonly foot: number;
  readonly holes: Opening[] = [];
  readonly keep: Rect[] = [];
  constructor(W: Work, i: number, w: Wall) {
    super(w.e, W.base);
    this.W = W; this.i = i; this.w = w; this.q = W.m.masses[i]; this.d = W.m.detail![i];
    this.top = this.q.y1 - W.base; this.foot = this.q.y0 - W.base;
  }
  get wall() { return this.w.style.wall; }
  g(s: number, o = 0.5) { return this.W.g(...this.xz(s, o)); }
  coat(s0: number, s1: number, h0: number, h1: number, wall: Surf) {
    fitOf(this.w).cuts.push({ s0: Math.max(0, s0), s1: Math.min(this.len, s1), y0: h0 <= this.foot + 0.01 && this.q.grounded ? -1e4 : this.base + h0, y1: this.base + h1, coat: wall, blank: true });
  }
  grid(c: number, w: number, foot: number, sill: number, tall: number, storey: number, rows: number, look: Look, n = 1, pitch = w + 0.2, wall = this.wall) {
    w = r2(w); tall = r2(tall); sill = r2(sill); storey = r2(storey); pitch = r2(pitch);
    const win = this.W.win(w, tall, sill, storey, look, this.q.grounded), id = this.W.id(win);
    const a = c - pitch / 2, y0 = this.base + foot, y1 = y0 + rows * storey, s1 = a + n * pitch, fit = fitOf(this.w);
    fit.cuts.push({ s0: a, s1, y0, y1 });
    fit.panels.push({ src: {}, index: this.W.next(), s0: a, s1, y0, y1, wall, depth: 0, win, id, rows, n, bw: pitch, a, base: y0, pattern: 'punched', blank: false });
    const made: Opening[] = [];
    for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) {
      const m = c + j * pitch, h0 = foot + r * storey + sill;
      made.push({ s0: m - w / 2, s1: m + w / 2, h0, h1: h0 + tall, win, row: r, col: j });
    }
    this.holes.push(...made);
    return made;
  }
  one(c: number, w: number, h: number, tall: number, look: Look, wall = this.wall, pad = 0.06) {
    return this.grid(c, w, h - pad, pad, tall, r2(tall) + 2 * pad, 1, look, 1, r2(w) + 2 * pad, wall)[0];
  }
  free(h0: number, h1: number, s0 = 0, s1 = this.len): [number, number][] {
    const cuts = [...this.holes.map((o): Rect => [o.s0, o.s1, o.h0, o.h1]), ...this.keep].filter((r) => r[2] < h1 && r[3] > h0).sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    let s = s0;
    for (const r of cuts) { if (r[0] > s + 0.01) out.push([s, Math.min(r[0], s1)]); s = Math.max(s, r[1]); if (s >= s1) break; }
    if (s < s1 - 0.01) out.push([s, s1]);
    return out;
  }
  on(f: Draw) { this.W.on(f, this.i); }
}

export interface Entry { o: Door; F: Face; c: number; hw: number; floor: number; head: number; g: number }

export class Work {
  readonly city: City; readonly m: Model; readonly reg: Reg; readonly base: number;
  readonly faces: Face[] = [];
  readonly draws = new Map<number, Draw[]>();
  readonly solids = new Map<number, ((b: MeshBuf) => void)[]>();
  readonly signs: SignSpot[] = [];
  readonly lights: [P3, CastLight][] = [];
  readonly parts: ((k: SiteKit, on: (F: { w: Wall }) => KitWall | undefined) => void)[] = [];
  fit(F: Face, f: (w: KitWall, k: SiteKit) => void) { this.parts.push((k, on) => { const w = on(F); if (w) f(w, k); }); }
  private ids = new Map<string, number>();
  private count = 0;
  constructor(city: City, m: Model, reg: Reg) {
    this.city = city; this.m = m; this.reg = reg; this.base = m.base;
    m.detail!.forEach((d, i) => {
      d.elements = []; d.gables = undefined;
      for (const w of d.walls) {
        const st = cloneStyle(w.style); plain(st); reg(d, st); w.style = st; w.bays = undefined;
        this.faces.push(new Face(this, i, w));
      }
    });
  }
  next() { return this.count++; }
  g(x: number, z: number) { return this.city.groundY(x, z) - this.base; }
  P(x: number, h: number, z: number): P3 { return [x, this.base + h, z]; }
  face(x: number, z: number, part?: number): Face {
    let best = this.faces[0], bd = Infinity;
    for (const F of this.faces) {
      if (part !== undefined && F.q.part !== part) continue;
      const s = Math.max(0, Math.min(F.len, F.sOf(x, z))), [px, pz] = F.xz(s), d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = F; }
    }
    return best;
  }
  win(w: number, h: number, sill: number, floorH: number, look: Look, grounded = true): Win {
    const like = this.m.detail![0].style.win;
    return {
      mode: MODE.punched, recess: 0.16, deep: true, cols: 1, rows: 1, trim: 0xc8bfae, trimBits: 0, frame: 0x3a3632, frameW: 0.06,
      seed: this.m.seed % 997, lit: 0.5, room: like.room, band: 0, glass: 0x323c42, group: 1, shutter: 0, accent: 0, lift: 0, fit: 0, uneven: 0, barred: true,
      ...(grounded ? { base: this.base } : {}), ...look, w, h, sill, floorH,
    };
  }
  id(win: Win) {
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return id;
  }
  pane(F: Plane, s0: number, s1: number, h0: number, h1: number, look: Look, o = 0.02, i = 0) {
    const w = s1 - s0, h = h0 < h1 ? h1 - h0 : 0, win = this.win(r2(w), r2(h), 0, r2(h), { lift: h < 1.6 ? 0.9 : 0.25, deep: false, recess: 0.05, ...look }, false);
    const id = this.id(win), k = this.next(), fill = paint(win.frame);
    this.on((_k, b) => { b.paint(fill, id, w).wall(F.e, s0, s1, this.base + h0, this.base + h1, (k % 13) * w, 0, o); }, i);
  }
  on(f: Draw, i = 0) { const l = this.draws.get(i); if (l) l.push(f); else this.draws.set(i, [f]); }
  solid(f: (b: MeshBuf) => void, i = 0) { const l = this.solids.get(i); if (l) l.push(f); else this.solids.set(i, [f]); }
  both(f: (b: MeshBuf) => void, i = 0) { this.on((_k, b) => f(b), i); this.solid(f, i); }
  sign(F: Plane, text: string, s: number, h: number, w: number, tall: number, fg: number, bg: number, o = 0.05, more: Partial<SignSpot> = {}) {
    const lines = text.split('\n');
    this.signs.push({ text: lines[0], ...(lines.length > 1 ? { lines } : {}), p: F.p(s, h, o), nx: F.e.nx, nz: F.e.nz, w, h: tall, fg, bg, serif: false, lit: false, ...more });
  }
  light(p: P3, l: CastLight = {}) { this.lights.push([p, l]); }
  entry(o: Door, floor: number, w: number, h: number, color: number, leaf: Door['leaf'] = 'glass'): Entry {
    const F = this.faces.find((f) => f.w === o.wall)!;
    o.kind = 'store'; o.rise = Math.max(0.1, this.base + floor - o.ground); o.w = w; o.h = h; o.leaf = leaf; o.color = color; o.ramp = false;
    const fl = o.ground + o.rise - this.base;
    (this.m.terraces ??= []).push({ at: F.xz(o.s, 1), tx: F.e.tx, tz: F.e.tz, hw: 1.5, hd: 1.5, top: this.base + fl });
    F.keep.push([o.s - w / 2 - 0.1, o.s + w / 2 + 0.1, fl - 1, fl + h + 0.1]);
    return { o, F, c: o.s, hw: w / 2, floor: fl, head: fl + h, g: o.ground - this.base };
  }
}

const works = new WeakMap<Model, Work>();
const unloadInner = (o: UnloadKitSite): UnloadKitSite => o;
export function fitted(id: string, build: (W: Work) => void, style?: (st: Style) => void): Site {
  return unloadInner({
    id,
    style(st) { plain(st); style?.(st); },
    arrange(city, m, reg) { const W = new Work(city, m, reg); build(W); works.set(m, W); },
    draw(k) {
      const W = works.get(k.model);
      if (!W) return;
      for (const f of W.draws.get(k.index) ?? []) f(k, k.m);
      if (k.index === 0) for (const s of W.signs) k.signs.push({ ...s });
      if (k.index === 0 && k.lod === 0) for (const [p, l] of W.lights) k.castLight(p, l);
    },
    collide(k) { for (const f of works.get(k.model)?.solids.get(k.index) ?? []) f(k.m); },
    build(k) {
      const W = works.get(k.raw.model);
      if (W) for (const f of W.parts) f(k, (F) => k.walls.find((w) => w.raw === F.w));
    },
  });
}

export class Skin extends Plane {
  readonly W: Work;
  readonly holes: Opening[] = [];
  private cells: (Cut & { id: number; bw: number; k: number; wall?: Surf })[] = [];
  constructor(W: Work, P: Plane) { super(P.e, P.base); this.W = W; }
  one(c: number, w: number, h: number, tall: number, look: Look, wall?: Surf, pad = 0.06) {
    const win = this.W.win(r2(w), r2(tall), pad, r2(r2(tall) + 2 * pad), look, true), bw = r2(win.w + 2 * pad);
    const o: Opening = { s0: c - win.w / 2, s1: c + win.w / 2, h0: h, h1: h + win.h, win, row: 0, col: 0 };
    this.holes.push(o);
    this.cells.push({ s0: c - bw / 2, s1: c + bw / 2, y0: this.base + h - pad, y1: this.base + h - pad + win.floorH, id: this.W.id(win), bw, k: this.W.next(), wall });
    return o;
  }
  fill(b: MeshBuf, wall: Surf, s0: number, s1: number, h0: number, h1: number, far = false) {
    if (far) {
      this.quad(b.paint(wall), s0, s1, h0, h1, 0);
      for (const c of this.cells) if (c.s0 >= s0 - 0.01 && c.s1 <= s1 + 0.01 && c.y0 >= this.base + h0 - 0.01 && c.y1 <= this.base + h1 + 0.01) b.paint(c.wall ?? wall, c.id, c.bw).wall(this.e, c.s0, c.s1, c.y0, c.y1, (c.k % 17) * c.bw, 0, 0.02);
      return;
    }
    b.cuts = { e: this.e, list: this.cells };
    b.paint(wall).wall(this.e, s0, s1, this.base + h0, this.base + h1, s0, h0);
    b.cuts = null;
    b.facade?.fittings();
    for (const c of this.cells) if (c.s0 >= s0 - 0.01 && c.s1 <= s1 + 0.01 && c.y0 >= this.base + h0 - 0.01 && c.y1 <= this.base + h1 + 0.01) b.paint(c.wall ?? wall, c.id, c.bw).wall(this.e, c.s0, c.s1, c.y0, c.y1, (c.k % 17) * c.bw, 0);
    b.facade?.leave();
  }
}

export function open(F: Face, s0: number, s1: number, h0: number, h1: number) {
  fitOf(F.w).cuts.push({ s0, s1, y0: h0 <= F.foot + 0.01 ? -1e4 : F.base + h0, y1: F.base + h1 });
  F.keep.push([s0, s1, h0, h1]);
}

export function cheek(b: MeshBuf, F: Plane, s: number, o0: number, o1: number, h0: number, h1: number, dir: number) {
  b.faceTo([F.p(s, h0, o0), F.p(s, h0, o1), F.p(s, h1, o1), F.p(s, h1, o0)], F.e.tx * dir, 0, F.e.tz * dir);
}

export function slab(b: MeshBuf, q: P3[], t: number, top: Surf, edge: Surf, under: Surf = edge, lod = 0) {
  b.paint(top, FIN.slope).faceTo(q, 0, 1, 0);
  if (lod > 1) return;
  const lo = q.map(([x, y, z]): P3 => [x, y - t, z]);
  let cx = 0, cz = 0;
  for (const p of q) { cx += p[0] / q.length; cz += p[2] / q.length; }
  b.paint(edge);
  q.forEach((p, i) => { const j = (i + 1) % q.length; b.faceTo([p, q[j], lo[j], lo[i]], (p[0] + q[j][0]) / 2 - cx, 0, (p[2] + q[j][2]) / 2 - cz); });
  b.paint(under).faceTo(lo, 0, -1, 0);
}
export function gableRoof(b: MeshBuf, F: Plane, c: number, hw: number, eave: number, rise: number, front: number, back: (h: number) => number, over: number, roof: Surf, trim: Surf, lod: number, t = 0.14) {
  const k = rise / hw, lo = eave - over * k + t, hi = eave + rise + t;
  for (const u of [-1, 1]) {
    const s = c + u * (hw + over);
    slab(b, [F.p(c, hi, back(hi)), F.p(s, lo, back(lo)), F.p(s, lo, front + over), F.p(c, hi, front + over)], t, roof, trim, trim, lod);
  }
}
export function crossEaves(F: Face, s0: number, s1: number) {
  fitOf(F.w).crossings.push([s0, s1]);
  const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
  const off = (p: P3) => (p[0] - F.e.a[0]) * F.e.nx + (p[2] - F.e.a[1]) * F.e.nz;
  F.d.roof = { ...F.d.roof, eaves: F.d.roof.eaves.flatMap((v) => {
    if (v.rake || Math.abs(off(v.q[0])) > 0.3 || Math.abs(off(v.q[1])) > 0.3) return [v];
    const a = F.sOf(v.q[0][0], v.q[0][2]), z = F.sOf(v.q[1][0], v.q[1][2]);
    if (Math.max(a, z) <= s0 || Math.min(a, z) >= s1) return [v];
    const [t0, t1] = [(s0 - a) / (z - a), (s1 - a) / (z - a)].sort((p, q) => p - q);
    const piece = (p: number, q: number) => ({ ...v, q: [mix(v.q[0], v.q[1], p), mix(v.q[0], v.q[1], q), mix(v.q[3], v.q[2], q), mix(v.q[3], v.q[2], p)] });
    return [...(t0 > 0.002 ? [piece(0, t0)] : []), ...(t1 < 0.998 ? [piece(t1, 1)] : [])];
  }) };
}

export const SLAB = paint(0xaaa69d, S.concrete);
type Frame = { readonly e: Edge; readonly base: number };
type Host = Work;
const pen = new Brush();
export function brush(k: MassSite, b: MeshBuf, F: Frame, off = 0): Brush {
  pen.on(b, F.e);
  pen.base = F.base; pen.off = off; pen.col = false;
  pen.lod = k.lod > 0 ? Math.min(2, k.lod) : 0; pen.hi = pen.lod === 0; pen.close = pen.hi && k.close;
  b.style = 0; b.bay = 0;
  return pen;
}
export function craft(W: Host, F: Frame, f: (g: Brush) => void, i = 0, upto = 0, off = 0) {
  W.on((k, b) => { if (k.lod <= upto) f(brush(k, b, F, off)); }, i);
}

export const glassAt = (g: Brush, o: Opening) => (g.m.facade?.whole ? -depthOf(o.win) : 0.004);

export function mullion(g: Brush, o: Opening, at: number, w = 0.05) {
  const d = glassAt(g, o);
  if (d < 0) g.post(at, w, o.h0, o.h1, d + 0.06, d, 0.9, !g.close); else g.front(at - w / 2, at + w / 2, o.h0, o.h1, 0.02);
}
export function transomBar(g: Brush, o: Opening, h: number, t = 0.05) {
  const d = glassAt(g, o);
  if (d < 0) g.rail(h, t, o.s0, o.s1, d + 0.055, d, 0.9, !g.close); else g.front(o.s0, o.s1, h - t / 2, h + t / 2, 0.02);
}
export function sash(g: Brush, s0: number, s1: number, h0: number, h1: number, d: number, w = 0.045) {
  if (d < 0 && g.close) g.frame(s0, s1, h0, h1, w, d + 0.045, d, 0.85);
}

export function ledge(g: Brush, o: Opening, t = 0.1, out = 0.06, ext = 0.05) {
  const a = o.s0 - ext, z = o.s1 + ext, h = o.h0;
  if (!g.hi) { g.front(a, z, h - t, h, 0.04); return; }
  const d = Math.min(0, glassAt(g, o));
  g.run(a, z, [[d, h - t], [out, h - t], [out, h - 0.025], [d, h + 0.005]]);
}
export function flight(W: Host, F: Frame, s0: number, s1: number, land: number, top: number, ground: number, o: { look?: Surf; side?: Surf; from?: number; tread?: number; i?: number; nose?: boolean } = {}) {
  const look = o.look ?? SLAB, side = o.side ?? look, from = o.from ?? 0, t = o.tread ?? 0.32, rise = top - ground, i = o.i ?? 0;
  const n = rise < 0.06 ? 1 : Math.max(1, Math.ceil(rise / 0.175)), r = rise / n, foot = Math.min(ground, top) - 0.8, end = land + (n - 1) * t;
  craft(W, F, (g) => {
    if (g.lod > 1) { g.use(look).q([s0, top, land], [s1, top, land], [s1, ground, end + t], [s0, ground, end + t], [0, 1, 0.5]); if (land - from > 0.1) g.box(s0, s1, foot, top, from, land); return; }
    if (!g.hi && n > 2) { g.use(look).cheek([[from, foot], [end, foot], [end, ground + r / 2], [land, top], [from, top]], s0, s1); return; }
    for (let j = 0; j < n; j++) {
      const y = top - j * r, p = j ? land + (j - 1) * t : from, q = land + j * t;
      if (g.hi && o.nose !== false) {
        g.use(j ? look : side, j ? 0.94 : 1).block(s0, s1, foot, y - 0.045, p, q, 0, 0.95, L | R, 0.8);
        g.use(look).block(s0 - 0.015, s1 + 0.015, y - 0.045, y, p, q + 0.025, 0.012, 1, ALL, 0.95);
      } else g.use(look).block(s0, s1, foot, y, p, q, 0.012, 1, L | R | T, 0.85);
    }
  }, i, 2);
  W.solid((b) => {
    b.ebox(F.e, s0, s1, F.base + foot, F.base + top, from, land, 1);
    if (n < 2) return;
    const P = (s: number, h: number, d: number): P3 => { const [x, z] = pt2(F.e, s, d); return [x, F.base + h, z]; };
    b.faceTo([P(s0, top, land), P(s1, top, land), P(s1, ground, end + t), P(s0, ground, end + t)], 0, 1, 0);
    for (const [s, d] of [[s0, -1], [s1, 1]]) b.faceTo([P(s, foot, land), P(s, top, land), P(s, ground, end + t), P(s, foot, end + t)], F.e.tx * d, 0, F.e.tz * d);
  }, i);
  return n > 1 ? end + t : land;
}
export function pillar(g: Brush, s: number, o: number, h0: number, h1: number, t: number, t1 = t) {
  if (!g.close) {
    if (t === t1) { g.cube(s - t, s + t, h0, h1, o - t, o + t, 0, L | R); return; }
    g.lathe(s, o, [[t * 1.414, h0], [t1 * 1.414, h1]], 4, 1, true, Math.PI / 4); return;
  }
  const ringAt = (r: number, h: number): P3[] => { const c = 0.018; return [[-r + c, -r], [r - c, -r], [r, -r + c], [r, r - c], [r - c, r], [-r + c, r], [-r, r - c], [-r, -r + c]].map(([x, y]): P3 => [s + x, h, o + y]); };
  const A = ringAt(t, h0), C = ringAt(t1, h1);
  for (let j = 0; j < 8; j++) { const n = (j + 1) % 8; g.q(A[j], A[n], C[n], C[j], [(A[j][0] + A[n][0]) / 2 - s, 0, (A[j][2] + A[n][2]) / 2 - o], 0.85, 1); }
}

export function downlight(g: Brush, s: number, h: number, o: number, r = 0.08) {
  g.use(paint(0xd8d6d0)).lathe(s, o, [[0, h - 0.01], [r + 0.025, h - 0.01], [r + 0.025, h]], 10);
  g.use(LAMP).lathe(s, o, [[0, h - 0.018], [r, h - 0.018]], 10);
}

export function hood(g: Brush, s: number, h: number, look: Surf, w = 0.16) {
  g.use(look).cheek([[0, h - w * 0.4], [w * 0.7, h - w * 0.4], [0, h + w * 0.5]], s - w / 2, s + w / 2);
}

export function meters(g: Brush, s: number, ground: number, cols: number, rows: number, rise = 3.2) {
  const p = 0.3, a = s - (cols * p) / 2, z = s + (cols * p) / 2, y0 = ground + 0.9, y1 = y0 + rows * 0.42, grey = paint(0x9b9e9f, S.metal);
  if (!g.hi) { g.use(grey, 0.9).box(a, z, y0, y1, 0, 0.14, 0, L | R | T); g.box(a - 0.05, z + 0.05, y1 + 0.12, y1 + 0.36, 0, 0.2, 0, L | R | T); return; }
  g.use(grey, 0.9).box(a, z, y0, y1, 0, 0.14, 0.01);
  g.box(a - 0.05, z + 0.05, y1 + 0.12, y1 + 0.36, 0, 0.2, 0.01);
  for (let i = 0; i < cols; i++) {
    const x = a + (i + 0.5) * p;
    g.use(grey).tube([[x, y1, 0.07], [x, y1 + 0.12, 0.07]], 0.025, 6, false);
    if (i % 2 === 0) g.tube([[x, y1 + 0.36, 0.06], [x, ground + rise, 0.06]], 0.025, 6, false);
    for (let j = 0; j < rows; j++) {
      const y = y0 + 0.21 + j * 0.42;
      g.use(paint(0x8d9aa0, S.glass)).disc(x, y, 0.14, 0.25, 0.085, 10);
    }
  }
  g.use(grey).tube([[a + 0.1, y0, 0.07], [a + 0.1, ground - 0.2, 0.07]], 0.04, 6, false);
}
export const stand = (x: number, z: number, base: number, tx = 1, tz = 0): Frame => ({ e: edgeAB([x, z], [x + tx, z + tz]), base });

export function rails(W: Work, F: Frame, f: (h: Rails.Frame) => void, o: { i?: number; upto?: number; close?: boolean; solid?: boolean } = {}) {
  const i = o.i ?? 0;
  W.on((k) => { if (k.lod <= (o.upto ?? 1) && (!o.close || k.close)) f(Rails.frame(k, F.e, { base: F.base })); }, i);
  if (o.solid !== false) W.solid((b) => f(Rails.frame({ m: b, lod: 0 }, F.e, { base: F.base, solid: true })), i);
}

export function inset(E: Entry, o: DoorOpts, deep = 0.16, reveal: Surf = E.F.wall, floorLook: Surf = SLAB): Rect {
  const { F, c, hw, floor, head } = E, W = F.W;
  const kind = o.kind ?? 'panel', alu = kind === 'storefront', wood = !alu && kind !== 'steel';
  const fw = o.frameW ?? (wood ? 0.08 : 0.06), mw = alu ? Math.max(fw, 0.06) : wood ? 0.1 : fw, bar = alu ? Math.max(fw, 0.07) : 0.1;
  const [sl, sr] = o.sidelights === undefined ? [0, 0] : typeof o.sidelights === 'number' ? [o.sidelights, o.sidelights] : o.sidelights;
  const th = o.transom === undefined ? 0 : typeof o.transom === 'number' ? o.transom : o.transom.h ?? 0.5;
  const a = c - hw - fw - (sl > 0 ? sl + mw : 0), z = c + hw + fw + (sr > 0 ? sr + mw : 0), top = head + fw + (th > 0 ? th + bar : 0);
  const opts = { ...o, kind, frameW: fw, o: -deep };
  if (deep > 0.01) {
    fitOf(F.w).cuts.push({ s0: a, s1: z, y0: F.base + floor - 0.05, y1: F.base + top });
    E.o.seat = -deep; E.o.room = [a, z];
  }
  F.keep.push([a - 0.1, z + 0.1, floor - 1, top + 0.1]);
  const back = typeof o.frame === 'number' ? paint(o.frame) : o.frame ?? (typeof o.color === 'number' ? paint(o.color) : o.color ?? paint(0x4a4a48));
  F.on((k, b) => {
    hideGeneratedDoor(k, E.o, 0.6);
    if (deep > 0.01) {
      const g = brush(k, b, F);
      g.use(reveal).ring(a, z, floor - 0.05, top, 0, 0, -deep, true, 0.95, 0.6, L | R | T, 0.75);
      g.use(back, 0.6).front(a, z, floor - 0.05, top, -deep - 0.004, 0.6);
      g.use(floorLook).q([a, floor, -deep], [z, floor, -deep], [z, floor, 0.001], [a, floor, 0.001], [0, 1, 0], 0.75, 1);
      g.front(a, z, floor - 0.05, floor, 0.001);
    }
    craftDoor(k, E.o, opts);
  });
  return [a, z, floor, top];
}

export function shut(W: Work, F: Frame, c: number, w: number, floor: number, h: number, o: DoorOpts, i = 0) {
  W.on((k) => { craftDoor(k, { e: F.e, base: F.base, s0: c - w / 2, s1: c + w / 2, y0: floor, y1: floor + h }, { keep: true, ...o }); }, i);
}

export function caseWin(g: Brush, o: Rect | Opening, look: Surf, w = 0.1, cap = true) {
  const [s0, s1, h0, h1] = Array.isArray(o) ? o : [o.s0, o.s1, o.h0, o.h1];
  g.use(look);
  if (!g.hi) { g.frame(s0 - w, s1 + w, h0 - w * 0.7, h1 + w, w, 0.04, 0, 1, ALL, w * 0.7, false); return; }
  if (!g.close) { g.frame(s0 - w, s1 + w, h0 - 0.06, h1 + w, w, 0.03, 0, 1, ALL, 0.06, false); return; }
  g.block(s0 - w, s0, h0, h1, 0, 0.028, 0.006, 1, L | R); g.block(s1, s1 + w, h0, h1, 0, 0.028, 0.006, 1, L | R);
  g.block(s0 - w, s1 + w, h1, h1 + w * 1.2, 0, 0.03, 0.006, 1, L | R | B | (cap ? 0 : T));
  if (cap) g.block(s0 - w - 0.025, s1 + w + 0.025, h1 + w * 1.2, h1 + w * 1.2 + 0.035, 0, 0.055, 0.008);
  g.run(s0 - w - 0.03, s1 + w + 0.03, [[0, h0 - 0.055], [0.06, h0 - 0.055], [0.06, h0 - 0.015], [0, h0 + 0.005]]);
  g.block(s0 - w, s1 + w, h0 - 0.14, h0 - 0.055, 0, 0.022, 0, 0.95, L | R | B);
}

export function divide(g: Brush, o: Opening, look: Surf) {
  const d = glassAt(g, o);
  if (d >= 0 || !g.close) return;
  g.use(look);
  if (o.win.cols > 1) mullion(g, o, (o.s0 + o.s1) / 2, 0.06);
  if (o.win.rows > 1) transomBar(g, o, (o.h0 + o.h1) / 2, 0.05);
}

export function laid(W: Work, F: Plane, c: number, w: number, h: number, tall: number, look: Look, trim: Surf, i = 0) {
  const s0 = c - w / 2, s1 = c + w / 2;
  W.pane(F, s0, s1, h, h + tall, look, 0.02, i);
  craft(W, F, (g) => {
    g.use(trim).frame(s0 - 0.1, s1 + 0.1, h - 0.08, h + tall + 0.1, 0.1, g.hi ? 0.07 : 0.05, 0, 1, ALL, 0.08, g.hi);
    if (g.hi) g.ring(s0 - 0.1, s1 + 0.1, h - 0.08, h + tall + 0.1, 0.07, 0, 0, false, 0.9, 0.75);
    if (g.close && (look.rows ?? 1) > 1) g.rail(h + tall / 2, 0.05, s0, s1, 0.045, 0.02, 0.9);
    if (g.close && (look.cols ?? 1) > 1) g.post(c, 0.06, h, h + tall, 0.045, 0.02, 0.9);
  }, i, 1);
}

export function gutter(g: Brush, s0: number, s1: number, h: number, out: number, look: Surf) {
  g.use(look);
  if (!g.hi) { g.front(s0, s1, h - 0.13, h, out + 0.12); return; }
  g.cheek([[out, h - 0.13], [out + 0.08, h - 0.13], [out + 0.13, h - 0.04], [out + 0.13, h], [out, h]], s0, s1, 1, true);
}
export function spout(g: Brush, s: number, h: number, out: number, ground: number, look: Surf) {
  g.use(look);
  const d = 0.06, top = h - 0.1, drop = out > 0.7 ? 0.3 : 0.12, bend = top - drop - Math.min(0.25, out * 0.6);
  if (!g.hi) { g.front(s - 0.04, s + 0.04, ground, bend, d + 0.03); return; }
  const path: P3[] = [[s, top, out + 0.05], [s, top - drop, out + 0.05], [s, bend, d], [s, ground + 0.25, d], [s, ground + 0.1, d + 0.25]];
  for (let j = 0; j + 1 < path.length; j++) g.bar(path[j], path[j + 1], 0.075, 0.06, 1, g.close);
  if (g.close) for (let y = ground + 1.2; y < bend - 0.3; y += 2) g.block(s - 0.05, s + 0.05, y, y + 0.03, 0, d + 0.04, 0, 0.9, L | R | T);
}

export function balusters(g: Brush, a: [number, number], z: [number, number], h: number, look: Surf, tall = 0.95, gap = 0.15, wide = 0.04, lite = false) {
  const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
  if (len < 0.1 || g.lod > 1) return;
  const P = (t: number, y: number): P3 => [a[0] + (z[0] - a[0]) * t, h + y, a[1] + (z[1] - a[1]) * t];
  const ns = -(z[1] - a[1]) / len, no = (z[0] - a[0]) / len;
  g.use(look);
  if (!g.hi) {
    for (const [y0, y1] of [[tall - 0.08, tall], [0.08, 0.14]]) { g.q(P(0, y0), P(1, y0), P(1, y1), P(0, y1), [ns, 0, no]); g.q(P(0, y0), P(1, y0), P(1, y1), P(0, y1), [-ns, 0, -no]); }
  } else { g.bar(P(0, tall - 0.03), P(1, tall - 0.03), 0.12, 0.05); g.bar(P(0, 0.11), P(1, 0.11), 0.07, 0.05); }
  const full = g.close && !lite, n = Math.max(1, Math.round(len / (g.close ? gap : g.hi ? gap * 1.6 : 0.6)));
  for (let j = 0; j < n; j++) {
    const p = P((j + 0.5) / n, 0);
    if (full) g.bar([p[0], h + 0.13, p[2]], [p[0], h + tall - 0.05, p[2]], wide, wide, 0.95);
    else g.strip(p[0], h + 0.13, h + tall - 0.05, p[2], g.close ? wide : wide * 1.3, ns, no);
  }
}

export function porchPost(g: Brush, s: number, o: number, h0: number, h1: number, look: Surf, t = 0.09) {
  g.use(look);
  pillar(g, s, o, h0, h1, t);
  if (!g.hi) return;
  const u = t + 0.025;
  g.cube(s - u, s + u, h0, h0 + 0.22, o - u, o + u, 0.01, L | R | T);
  g.cube(s - u, s + u, h1 - 0.1, h1, o - u, o + u, 0.01, L | R | B);
}

export function cooler(g: Brush, s: number, h: number, o: number, pad = true, w = 0.4) {
  const body = paint(0x9a9c98), y = h + (pad ? 0.08 : 0.1);
  if (g.lod > 1) return;
  if (pad) g.use(SLAB).cube(s - w - 0.1, s + w + 0.1, h - 0.3, y, o - w - 0.1, o + w + 0.1, 0, L | R | T);
  g.use(paint(0x6f7270, S.louver)).cube(s - w, s + w, y, y + 0.75, o - w, o + w, 0, L | R);
  g.use(body).cube(s - w - 0.015, s + w + 0.015, y + 0.75, y + 0.8, o - w - 0.015, o + w + 0.015, 0.01, ALL);
  if (!g.hi) return;
  g.use(paint(0x2a2c2d)).lathe(s, o, [[w * 0.75, y + 0.81], [0, y + 0.81]], 10);
  if (!g.close) return;
  g.use(body);
  for (const u of [-1, 1]) for (const v of [-1, 1]) g.cube(s + u * (w - 0.03) - 0.04, s + u * (w - 0.03) + 0.04, y, y + 0.75, o + v * (w - 0.03) - 0.04, o + v * (w - 0.03) + 0.04, 0, L | R);
  g.cube(s - 0.2, s + 0.2, y + 0.3, y + 0.6, o + w, o + w + 0.012, 0);
  if (pad && o > 0.5) {
    g.use(paint(0x2c2c2c)).tube([[s + 0.25, y + 0.2, o - w], [s + 0.25, y + 0.2, 0.08], [s + 0.25, h + 0.7, 0.08], [s + 0.25, h + 0.7, 0]], 0.03, 6, false);
    g.use(paint(0x8e9192, S.metal)).box(s - 0.35, s - 0.15, h + 1.0, h + 1.3, 0, 0.1);
  }
}

export function roomUnit(g: Brush, o: Opening, shift = 0) {
  const c = (o.s0 + o.s1) / 2 + shift, d = Math.min(0, glassAt(g, o)), y = o.h0 + 0.02, body = paint(0xc9c6bc);
  g.use(body).box(c - 0.3, c + 0.3, y, y + 0.38, d, 0.36, 0.015);
  if (!g.hi) return;
  g.use(paint(0x55585a, S.louver)).front(c - 0.26, c + 0.26, y + 0.04, y + 0.34, 0.365);
  if (g.close) { g.use(IRON); for (const u of [-0.22, 0.22]) g.bar([c + u, y - 0.3, 0], [c + u, y, 0.3], 0.025); }
}

export function porchLight(g: Brush, s: number, h: number, body = IRON, o = 0) {
  if (!g.hi) { g.use(LAMP).front(s - 0.07, s + 0.07, h - 0.1, h + 0.1, o + 0.1); return; }
  g.use(body).box(s - 0.06, s + 0.06, h - 0.12, h + 0.12, o, o + 0.03, 0.008);
  g.bar([s, h, o + 0.03], [s, h, o + 0.14], 0.03);
  g.use(LAMP).lathe(s, o + 0.17, [[0.05, h - 0.13], [0.075, h + 0.1]], 6, 1, true);
  g.use(body).lathe(s, o + 0.17, [[0, h - 0.18], [0.06, h - 0.13]], 6, 1, true);
  g.lathe(s, o + 0.17, [[0.1, h + 0.1], [0.02, h + 0.19], [0, h + 0.23]], 6, 1, true);
  if (g.close) for (let j = 0; j < 6; j++) { const t = (j / 6) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t); g.bar([s + x * 0.052, h - 0.13, o + 0.17 + z * 0.052], [s + x * 0.077, h + 0.1, o + 0.17 + z * 0.077], 0.012); }
}

export function mailbox(g: Brush, s: number, h: number, look = IRON) {
  g.use(look).cheek([[0, h - 0.16], [0.1, h - 0.16], [0.1, h + 0.1], [0.06, h + 0.16], [0, h + 0.16]], s - 0.17, s + 0.17);
  if (g.close) g.use(paint(0x111111)).front(s - 0.12, s + 0.12, h + 0.06, h + 0.08, 0.103);
}

export function mailbank(g: Brush, s: number, h: number, cols: number, rows: number) {
  const alu = paint(0xa9a8a2, S.metal), w = cols * 0.14, t = rows * 0.13, a = s - w / 2;
  g.use(alu, 0.75).box(a - 0.03, a + w + 0.03, h - 0.03, h + t + 0.03, 0, 0.18, 0.01);
  if (!g.close) return;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = a + i * 0.14, y = h + j * 0.13;
    g.use(alu).front(x + 0.008, x + 0.132, y + 0.008, y + 0.122, 0.184);
    g.use(paint(0x2a2a2a)).front(x + 0.1, x + 0.115, y + 0.055, y + 0.075, 0.187);
  }
}

export function mat(g: Brush, s: number, h: number, o = 0.15) {
  g.use(paint(0x3a3029)).block(s - 0.42, s + 0.42, h, h + 0.015, o, o + 0.5, 0.005, 1, L | R | T);
}

export function chimney(W: Work, x: number, z: number, h0: number, h1: number, look: Surf, w = 0.7, d = 0.6, i = 0) {
  W.on((k, b) => {
    b.paint(look).box(x, W.base + h0, z, w, h1 - h0, d);
    if (k.lod > 1) return;
    b.paint(dim(look, 0.92)).box(x, W.base + h1 - 0.3, z, w + 0.08, 0.16, d + 0.08, 1, 0, 0);
    b.paint(paint(0xa8a398, S.concrete)).box(x, W.base + h1, z, w + 0.1, 0.08, d + 0.1, 1, 0, 0);
    if (!k.lod) b.paint(paint(0x8a5a44)).box(x, W.base + h1 + 0.08, z, 0.26, 0.18, 0.26);
  }, i);
}

export function shed(b: MeshBuf, F: Plane, s0: number, s1: number, d: number, hi: number, lo: number, roof: Surf, trim: Surf, lod: number, t = 0.14, from = 0) {
  slab(b, [F.p(s0, hi + t, from), F.p(s1, hi + t, from), F.p(s1, lo + t, d), F.p(s0, lo + t, d)], t, roof, trim, trim, lod);
}

export function hipShed(b: MeshBuf, F: Plane, s0: number, s1: number, d: number, lo: number, rise: number, roof: Surf, trim: Surf, lod: number, t = 0.14) {
  const r = Math.min(d, (s1 - s0) / 2 - 0.01), A = F.p(s0, lo + t, 0), Bq = F.p(s1, lo + t, 0), C = F.p(s1, lo + t, d), D = F.p(s0, lo + t, d), E = F.p(s0 + r, lo + t + rise, 0), G = F.p(s1 - r, lo + t + rise, 0);
  b.paint(roof, FIN.slope);
  b.faceTo([D, C, G, E], 0, 1, 0); b.faceTo([A, D, E], 0, 1, 0); b.faceTo([Bq, C, G], 0, 1, 0);
  if (lod > 1) return;
  b.paint(trim);
  F.quad(b, s0, s1, lo, lo + t, d); cheek(b, F, s0, 0, d, lo, lo + t, -1); cheek(b, F, s1, 0, d, lo, lo + t, 1);
  F.flat(b, s0, s1, lo, 0, d, -1);
}

export const roofOn = (F: Face, s: number, o: number) => F.d.roof.heightAt(...F.xz(s, o)) - F.base;

export function rescale(W: Work, look: Surf, ku: number, kv: number) {
  const xs = W.faces.map((F) => F.e.a[0]), zs = W.faces.map((F) => F.e.a[1]);
  const x0 = Math.min(...xs) - 0.5, x1 = Math.max(...xs) + 0.5, z0 = Math.min(...zs) - 0.5, z1 = Math.max(...zs) + 0.5;
  [0].forEach((i) => W.on((_k, b) => {
    const f = b.f, c = b.c, r = (look.c >> 16) & 255, g = (look.c >> 8) & 255, bl = look.c & 255;
    for (let v = 0; v < b.nv; v++) {
      const j = v * 4, q = v * 10;
      if (c[j + 3] !== look.s || c[j] !== r || c[j + 1] !== g || c[j + 2] !== bl || f[q + 9] !== 0 || f[q] < x0 || f[q] > x1 || f[q + 2] < z0 || f[q + 2] > z1) continue;
      f[q + 6] *= ku; f[q + 7] *= kv;
    }
  }, i));
}

export function joinRoof(F: Face, c: number, hw: number, rise: number, pitch: number, roof: Surf, wall: Surf, ends: [boolean, boolean] = [false, false]) {
  const E = F.top, lift = 0.02, meet = (h: number) => -(h - E) / pitch - 0.3;
  crossEaves(F, c - hw, c + hw);
  const off = (p: P3) => (p[0] - F.e.a[0]) * F.e.nx + (p[2] - F.e.a[1]) * F.e.nz;
  for (const d of F.W.m.detail!) if (d !== F.d) d.roof = { ...d.roof, eaves: d.roof.eaves.map((v) => (v.rake ? v : { ...v, q: v.q.map((p): P3 => { const o = off(p), s = F.sOf(p[0], p[2]); return o < 0 && o > -1.5 && Math.abs(s - c) < hw + 1.5 ? [p[0] - F.e.nx * o, p[1], p[2] - F.e.nz * o] : p; }) })) };
  F.on((_k, b) => {
    const hi = E + rise + lift;
    b.paint(roof, FIN.slope);
    for (const u of [-1, 1]) b.faceTo([F.p(c, hi, meet(hi)), F.p(c + u * hw, E + lift, 0.05), F.p(c, hi, 0.05)], F.e.tx * u * 0.3, 1, F.e.tz * u * 0.3);
    b.paint(wall);
    ends.forEach((on, j) => {
      if (!on) return;
      const u = j ? 1 : -1, s = c + u * (hw + 0.005), run = rise / pitch;
      b.faceTo([F.p(s, E - 0.05, 0), F.p(s, E - 0.05, -run), F.p(s, E + rise, -run)], F.e.tx * u, 0, F.e.tz * u);
    });
  });
}

export function spread(F: Face, to: number) {
  const fit = fitOf(F.w), p = fit.panels[fit.panels.length - 1], c = fit.cuts.find((c) => !c.coat && c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === p.y1)!;
  p.s0 = c.s0 = Math.min(p.s0, to); p.s1 = c.s1 = Math.max(p.s1, to);
  const inside = fit.cuts.filter((o) => o !== c && !o.coat && o.s0 >= p.s0 && o.s1 <= p.s1 && o.y0 < p.y1 && o.y1 > p.y0);
  fit.cuts = [...fit.cuts.filter((o) => !inside.includes(o)), ...inside];
}
