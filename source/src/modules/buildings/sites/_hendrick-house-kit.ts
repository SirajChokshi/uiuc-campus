import { bare, fitOf, Fitter, type Side } from '../fixes/foellinger-kit.ts';
import { ALL, B, Brush, L, R, T, paint, hash, type P2, type Profile } from '../realism/mf-parts-core.ts';
import * as P from '../realism/mf-parts.ts';
import { SiteKit, type KitWall } from '../realism/mf-site-kit.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Craft from '../realism/mf-craft-rails.ts';
import type { GuardOpts, HandrailOpts } from '../realism/mf-craft-rails-guard.ts';
import { MODE, SURF, TRIM, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type Model, type P3, type Reg, type Site, type Style, type Surf, type Win, type XZ } from './_api.ts';

export { P, Craft };
export type { KitWall };
export { ALL, B, L, R, T, paint, hash, MODE, SURF, TRIM, edgeAB, pt2 };
export type { Side, P3, P2, Surf, Edge, Win, Door };
export const SIDES = L | R, SIDES_TOP = L | R | T, LEVELS = B | T;
export const IRON = paint(0x2a2c2e, SURF.metal), STEEL = paint(0xb4b7b9, SURF.metal), PAVING = paint(0xb2ada3, SURF.concrete);
export const GLOW = paint(0xffe6c0, SURF.lamp), DARK = paint(0x1e1f21);

export class Pen extends Brush {
  k!: MassSite;
  carved = false;
  static of(k: MassSite, e: Edge) {
    const g = new Pen();
    g.k = k; g.on(k.m, e); g.base = k.model.base; g.col = !!k.col;
    g.lod = g.col ? 0 : k.lod === 0 && !k.fine ? 1 : k.lod; g.hi = g.lod === 0; g.close = g.hi && k.close && !g.col;
    g.carved = !!k.m.facade?.whole;
    return g;
  }
  private shared?: SiteKit;
  get kit() { return (this.shared ??= new SiteKit(this.k)); }
  part(fn: (w: KitWall) => void) {
    if (this.col || this.k.lod > 1) return;
    const w = this.kit.walls.find((q) => q.raw.e === this.e);
    if (!w) return;
    const c = this.m.col, sf = this.m.surf;
    fn(w);
    this.paint(c, sf);
  }
  to(e: Edge) { this.e = e; return this; }
  W(s: number, y: number, o = 0): P3 { const e = this.e; return [e.a[0] + e.tx * s + e.nx * o, y + this.base, e.a[1] + e.tz * s + e.nz * o]; }
  lid(s0: number, s1: number, y: number, o0: number, o1: number, up = 1, ao = 1) { this.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0, ao); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number, ao = 1) { this.quad([s, y0, o0, s, y0, o1, s, y1, o1, s, y1, o0], dir, 0, 0, ao); }
  back(s0: number, s1: number, y0: number, y1: number, o: number, ao = 0.9) { this.quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, ao); }
  glaze(s0: number, s1: number, y0: number, y1: number, o: number, win: Win) {
    if (this.col) return;
    const c = this.m.col, sf = this.m.surf;
    this.k.pane(this.e, s0, s1, y0 + this.base, y1 + this.base, o, win, MODE.punched);
    this.paint(c, sf);
  }
  skin(s0: number, y0: number, o: number, G: Skin, n: number, rows: number, shift = 0) {
    if (this.col || !G.id) return;
    const c = this.m.col, sf = this.m.surf;
    this.m.paint(G.wall, G.id, G.pitch);
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * G.floorH + this.base;
      this.m.wall(this.e, s0, s0 + n * G.pitch, y, y + G.floorH, ((shift + r * 5) % 17) * G.pitch, 0, o);
    }
    this.paint(c, sf);
  }
  sign(text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, serif = false, lit = false) {
    if (this.col || this.k.lod > 0) return;
    this.k.signs.push({ text, p: this.W(s, y, o), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif, lit });
  }
  letters(text: string, s: number, y: number, o: number, w: number, h: number, fg: number, wall: number, serif = false, depth = 0.04) {
    if (this.col || this.k.lod > 0) return;
    const lines = text.split('\n');
    this.k.signs.push({ text: lines[0], ...(lines.length > 1 ? { lines } : {}), p: this.W(s, y, o + 0.03 + depth), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg: wall, serif, lit: false, bare: { depth, layers: depth ? 3 : 0, markColor: 0xe9e6df, shadow: shade(wall, 0.5) } });
  }
  mass(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = SIDES_TOP, bev = 0.012) {
    if (this.col) this.solid(s0, s1, y0, y1, o0, o1); else this.block(s0, s1, y0, y1, o0, o1, bev, 1, sides);
  }
  free(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = SIDES_TOP, bev = 0.012) {
    if (this.col) this.solid(s0, s1, y0, y1, o0, o1); else this.cube(s0, s1, y0, y1, o0, o1, bev, sides);
  }
  deck(s0: number, s1: number, y: number, o0: number, o1: number, foot = y - 2) {
    if (this.col) this.solid(s0, s1, foot, y, o0, o1); else this.cube(s0, s1, foot, y, o0, o1, 0.015, SIDES_TOP);
  }
  get at() { return Craft.frame(this.k, this.e); }
  railing(path: P3[], o: GuardOpts = {}, solid = true) { Craft.guard(this.at, path, { h: 1.0, surf: IRON, solid, ...o }); }
  handrail(path: P3[], o: HandrailOpts = {}) { Craft.handrail(this.at, path, { surf: IRON, ...o }); }
  slopeS(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, foot: number) {
    this.quad([s0, y0, o0, s1, y1, o0, s1, y1, o1, s0, y0, o1], 0, 1, 0);
    this.quad([s0, foot, o1, s1, foot, o1, s1, y1, o1, s0, y0, o1], 0, 0, 1, 0.75, 1);
    this.quad([s0, foot, o0, s1, foot, o0, s1, y1, o0, s0, y0, o0], 0, 0, -1, 0.75, 1);
    this.side(s0, foot, y0, o0, o1, s0 < s1 ? -1 : 1, 0.9); this.side(s1, foot, y1, o0, o1, s0 < s1 ? 1 : -1, 0.9);
  }
  slopeO(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, foot: number) {
    this.quad([s0, y0, o0, s1, y0, o0, s1, y1, o1, s0, y1, o1], 0, 1, 0);
    this.quad([s0, foot, o0, s0, foot, o1, s0, y1, o1, s0, y0, o0], -1, 0, 0, 0.75, 1);
    this.quad([s1, foot, o0, s1, foot, o1, s1, y1, o1, s1, y0, o0], 1, 0, 0, 0.75, 1);
    this.front(s0, s1, foot, y1, o1, 0.8, 1);
  }
  flight(s0: number, s1: number, top: number, low: number, o0: number, tread = 0.34) {
    const n = Math.max(1, Math.ceil((top - low) / 0.17 - 0.01)), r = (top - low) / n, end = o0 + (n - 1) * tread;
    if (n === 1) return o0;
    if (this.col) { this.slopeO(s0, s1, top, low - 0.03, o0, end + tread, low - 1); return end; }
    if (this.lod > 1) { this.slopeO(s0, s1, top, low, o0, end + tread, low - 1); return end; }
    for (let i = 1; i < n; i++) {
      const y = top - i * r, a = o0 + (i - 1) * tread, b = o0 + i * tread;
      if (!this.hi) { this.block(s0, s1, low - 1, y, a, b, 0, 1, SIDES_TOP, 0.8); continue; }
      this.block(s0, s1, low - 1, y - 0.04, a, b, 0, 0.9, SIDES, 0.75);
      this.block(s0 - 0.015, s1 + 0.015, y - 0.04, y, a, b + 0.025, 0.01, 1, ALL, 0.9);
    }
    return end;
  }
  course(s0: number, s1: number, sec: Profile, e0 = 0, e1 = 0) {
    if (s1 - s0 < 0.01) return;
    const S = this.lod > 1 ? sec : this.sec(sec);
    const at = (i: number, a: number, b: number): P3 => [i ? s1 + e1 * Math.max(0, a) : s0 - e0 * Math.max(0, a), b, a];
    this.sweep(2, S, at, () => [0, 0, 1], () => [0, 1, 0]);
    if (this.lod < 2) {
      if (!e0) this.endCap(S, (a, b) => at(0, a, b), [-1, 0, 0]);
      if (!e1) this.endCap(S, (a, b) => at(1, a, b), [1, 0, 0]);
    }
  }
}

export interface Grid { w: number; h: number; pitch: number; floorH: number; sill: number; look: Partial<Win>; wall?: Surf }
export interface Skin { id: number; w: number; pitch: number; floorH: number; wall: Surf }
type Job = (g: Pen) => void;

export class Lay extends Fitter {
  private styles = new Map<string, number>();
  readonly like: Win;
  readonly jobs: { i: number; e: Edge; f: Job; solid: boolean }[] = [];
  constructor(city: City, m: Model, reg: Reg) { super(city, m, reg); this.like = { ...m.detail![0].style.win }; }
  ground(e: Edge, s: number, o = 0.5) { return this.city.groundY(...pt2(e, s, o)) - this.m.base; }
  groundAt(x: number, z: number) { return this.city.groundY(x, z) - this.m.base; }
  on(i: number, e: Edge, f: Job, solid = false) { this.jobs.push({ i, e, f, solid }); }
  world(i: number, f: Job, solid = false) { this.on(i, WORLD, f, solid); }
  styleId(w: Win) {
    const key = JSON.stringify(w);
    let id = this.styles.get(key);
    if (id === undefined) this.styles.set(key, (id = this.city.addStyle(w)));
    return id;
  }
  private win(G: Grid, grounded: boolean): Win {
    const A = this.like;
    return {
      ...A, mode: MODE.punched, recess: 0.18, deep: true, cols: 1, rows: 1, trimBits: 0, frameW: 0.06,
      seed: this.m.seed % 997, lit: 0.5, band: 0, glass: A.glass || 0x2e3a40, group: 1,
      lift: 0, fit: 0, uneven: 0, barred: true, keep: undefined, splay: undefined, slab: undefined, base: grounded ? this.m.base : undefined,
      ...G.look, w: G.w, h: G.h, sill: G.sill, floorH: G.floorH,
    };
  }
  glazing(G: Grid, wall: Surf): Skin { return { id: this.styleId(this.win(G, false)), w: G.w, pitch: G.pitch, floorH: G.floorH, wall }; }
  grid(F: Side, s0: number, y0: number, n: number, rows: number, G: Grid) {
    if (n < 1 || rows < 1) return;
    const win = this.win(G, F.q.grounded);
    const fit = fitOf(F.w), s1 = s0 + n * G.pitch, a = this.m.base + y0, b = a + rows * G.floorH;
    fit.cuts.push({ s0, s1, y0: a, y1: b });
    fit.panels.push({ src: {}, index: this.next(), s0, s1, y0: a, y1: b, wall: G.wall ?? F.w.style.wall, depth: 0, win, id: this.styleId(win), rows, n, bw: G.pitch, a: s0, base: a, pattern: 'punched', blank: false });
  }
  one(F: Side, c: number, y: number, w: number, h: number, look: Partial<Win>, wall?: Surf, pad = 0.08) {
    const px = Math.max(0.05, Math.min(pad, Math.min(c, F.e.len - c) - w / 2));
    this.grid(F, c - w / 2 - px, y - pad, 1, 1, { w, h, pitch: w + 2 * px, floorH: h + 2 * pad, sill: pad, look, wall });
  }
  coat(F: Side, s0: number, s1: number, y0: number, y1: number, wall: Surf) {
    fitOf(F.w).cuts.push({ s0, s1, y0: y0 <= 0.01 ? -1e4 : this.m.base + y0, y1: this.m.base + y1, coat: wall, blank: true });
  }
  strip(edit?: (st: Style) => void) {
    for (const d of this.m.detail!) {
      d.elements = [];
      for (const w of d.walls) w.fit = undefined;
    }
    for (const q of this.m.masses) for (const F of this.walls(q.part)) F.style((st) => { bare(st); edit?.(st); });
    for (const d of this.m.detail!) { bare(d.style); edit?.(d.style); this.reg(d, d.style); for (const w of d.walls) w.bays = undefined; }
  }
  doorsOn(F: Side) { return (this.m.doors ?? []).filter((o) => o.wall === F.w); }
  plainDoor(o: Door, frame: number) {
    o.kind = 'store'; o.ramp = false; o.hood = undefined; o.shade = undefined; o.color = frame;
  }
  recess(F: Side, o: Door, s0: number, s1: number, top: number, depth: number, wall: Surf) {
    const fit = fitOf(F.w), y1 = this.m.base + top;
    fit.cuts.push({ s0, s1, y0: -1e4, y1 });
    fit.panels.push({ src: {}, index: this.next(), s0, s1, y0: F.q.y0, y1, wall, depth: -depth, id: 0, rows: 0, n: 0, bw: 1, a: s0, base: F.q.y0, pattern: 'none', blank: true, entered: true });
    o.seat = -depth; o.room = [s0, s1];
  }
  floor(o: Door) { return o.ground + o.rise - this.m.base; }
}

export function minus(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let x = a;
  for (const [p, q] of [...gaps].sort((u, v) => u[0] - v[0])) {
    if (q <= x || p >= b) continue;
    if (p > x) out.push([x, p]);
    x = Math.max(x, q);
  }
  if (b > x) out.push([x, b]);
  return out;
}

export function exposed(f: Lay, F: Side, y: number): { s0: number; s1: number; c0: number; c1: number }[] {
  const Y = f.m.base + y, out: { s0: number; s1: number; c0: number; c1: number }[] = [];
  const ws = F.d.walls.filter((w) => w.ring === F.w.ring), n = ws.length, i = ws.indexOf(F.w);
  const convex = (a: Edge, b: Edge) => (a.tx * b.nx + a.tz * b.nz > 0.5 ? 1 : 0);
  const open = (k: number, end: boolean) => {
    const w = ws[(k + n) % n];
    return w.runs.some((r) => r.hide < Y && (end ? r.s1 > w.e.len - 0.05 : r.s0 < 0.05));
  };
  for (const r of F.w.runs) {
    if (r.hide >= Y) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.s1 - r.s0) < 0.05) last.s1 = r.s1; else out.push({ s0: r.s0, s1: r.s1, c0: 0, c1: 0 });
  }
  for (const r of out) {
    if (r.s0 < 0.05 && open(i - 1, true)) r.c0 = convex(ws[(i + n - 1) % n].e, F.e);
    if (r.s1 > F.e.len - 0.05 && open(i + 1, false)) r.c1 = convex(F.e, ws[(i + 1) % n].e);
  }
  return out;
}

export function leaves(g: Pen, o: Door, frame: Surf, more: DoorOpts = {}) {
  if (g.col) return;
  const c = g.m.col, sf = g.m.surf;
  craftDoor(g.k, o, o.leaf === 'metal' ? { kind: 'steel', color: frame, ...more } : { kind: 'storefront', color: frame, mid: 1.0, kick: true, frameW: 0.08, depth: 0.14, ...more });
  g.paint(c, sf);
}

export function wallPack(g: Pen, s: number, y: number, o = 0) {
  g.part((w) => { P.sconce(w, s, y + 0.12, { kind: 'box', size: 1.3, o, over: true }); });
}

export function reader(g: Pen, s: number, y: number, o = 0) {
  if (g.col || !g.hi) return;
  g.use(DARK).block(s - 0.045, s + 0.045, y + 1.05, y + 1.19, o, o + 0.03, 0.006);
  g.use(STEEL).block(s - 0.065, s + 0.065, y + 0.84, y + 0.97, o, o + 0.015, 0.004);
  if (g.close) {
    g.use(paint(0xff3020, SURF.lamp)).front(s - 0.008, s + 0.008, y + 1.165, y + 1.178, o + 0.034);
    g.use(paint(0x2f5fa8)).disc(s, y + 0.905, o + 0.015, o + 0.022, 0.042, 12);
  }
}

export function louvre(g: Pen, s0: number, s1: number, y0: number, y1: number, surf: Surf, o = 0) {
  if (g.col || g.lod > 1) return;
  g.use(paint(surf.c, SURF.louver)).front(s0, s1, y0, y1, o + 0.02);
  if (!g.hi) return;
  g.use(surf).frame(s0 - 0.04, s1 + 0.04, y0 - 0.04, y1 + 0.04, 0.05, o + 0.06, o, 1, ALL, 0.05, true);
  if (g.close) for (let y = y0 + 0.06; y < y1 - 0.03; y += 0.08) g.quad([s0, y - 0.03, o + 0.05, s1, y - 0.03, o + 0.05, s1, y + 0.03, o + 0.02, s0, y + 0.03, o + 0.02], 0, 0.5, 1, 0.9);
}

export function roofFan(g: Pen, x: number, z: number, y: number, r = 0.35) {
  if (g.col || g.k.lod > 1) return;
  const c = g.m.col, sf = g.m.surf;
  P.roofVent(g.kit, x, z, { y, h: r * 2.2, kind: hash(x, z) < 0.25 ? 'stack' : 'mushroom' });
  g.paint(c, sf);
}

export function roofUnit(g: Pen, x: number, z: number, y: number, w = 2.4, d = 1.4, h = 1.2) {
  if (g.col || g.k.lod > 1) return;
  const c = g.m.col, sf = g.m.surf;
  P.rooftopUnit(g.kit, x, z, { y, width: w, depth: d, h });
  g.paint(c, sf);
}

export const WORLD: Edge = edgeAB([0, 0] as XZ, [1, 0] as XZ);

export function laid(id: string, style: (st: Style) => void, build: (f: Lay) => void): Site {
  const plans = new WeakMap<Model, Lay>();
  const run = (k: MassSite, solid: boolean) => {
    const p = plans.get(k.model);
    if (!p) return;
    const g = Pen.of(k, WORLD);
    for (const j of p.jobs) if (j.i === k.index && (!solid || j.solid)) j.f(g.to(j.e));
  };
  return {
    id,
    style(st) {
      st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false; st.trimGiven = false;
      st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice', 'no_hvac']);
      style(st);
    },
    arrange(city, m, reg) { if (!m.detail?.length) return; const f = new Lay(city, m, reg); build(f); plans.set(m, f); },
    draw: (k) => run(k, false),
    collide: (k) => run(k, true),
  };
}
