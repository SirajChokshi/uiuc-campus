
import type { KitSite as UnloadKitSite } from '../realism/mf-site-kit.ts';
import { Face, Fitter, doorway, fitOf, type Doorway, type Glazed, type Pane, type Side } from '../fixes/foellinger-kit.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { part } from '../realism/mf-parts-core.ts';
import { site, type KitDoor, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, shade, type City, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Win } from './_api.ts';

export type { Doorway, Face, Pane, Side };
export { faceOn } from '../fixes/foellinger-kit.ts';

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
export const hash = (a: number, b = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

export const NO = { front: 1, back: 2, lo: 4, hi: 8, top: 16, under: 32 };

export class Pen {
  readonly b: MeshBuf; readonly base: number; readonly lod: number; readonly close: boolean; readonly k: MassSite;
  constructor(k: MassSite) { this.b = k.m; this.base = k.model.base; this.lod = k.lod; this.close = k.close; this.k = k; }
  use(s: Surf) { this.b.paint(s); return this; }
  get near() { return this.lod === 0 && this.k.fine; }

  private q(a: P3, b: P3, c: P3, d: P3, x: number, y: number, z: number) { this.b.faceTo([a, b, c, d], x, y, z); }

  slab(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, skip = 0) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const a = this.base + y0, c = this.base + y1;
    if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3 || c - a < 1e-3) return;
    if (!(skip & NO.front)) this.q([x0, a, z1], [x1, a, z1], [x1, c, z1], [x0, c, z1], 0, 0, 1);
    if (!(skip & NO.back)) this.q([x0, a, z0], [x1, a, z0], [x1, c, z0], [x0, c, z0], 0, 0, -1);
    if (!(skip & NO.lo)) this.q([x0, a, z0], [x0, a, z1], [x0, c, z1], [x0, c, z0], -1, 0, 0);
    if (!(skip & NO.hi)) this.q([x1, a, z0], [x1, a, z1], [x1, c, z1], [x1, c, z0], 1, 0, 0);
    if (!(skip & NO.top)) this.q([x0, c, z0], [x1, c, z0], [x1, c, z1], [x0, c, z1], 0, 1, 0);
    if (!(skip & NO.under)) this.q([x0, a, z0], [x1, a, z0], [x1, a, z1], [x0, a, z1], 0, -1, 0);
  }
  flat(x0: number, z0: number, x1: number, z1: number, y: number, up = 1) {
    const h = this.base + y;
    this.q([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], 0, up, 0);
  }
  post(x: number, z: number, w: number, d: number, y0: number, y1: number, skip = NO.under | NO.top) { this.slab(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y0, y1, skip); }
  beam(a: P3, c: P3, w: number) { this.b.beam([a[0], a[1] + this.base, a[2]], [c[0], c[1] + this.base, c[2]], w); }
  cyl(x: number, z: number, y0: number, y1: number, r: number, n = 10, r1 = r, top = true) { this.b.cyl(x, this.base + y0, z, r, r1, y1 - y0, this.lod ? Math.min(n, 6) : n, top); }

  loft(rings: number[][], n = 10) {
    const s = this.b.nv;
    rings.forEach(([x, y, z, rx, rz], j) => {
      const p = rings[Math.max(0, j - 1)], q = rings[Math.min(rings.length - 1, j + 1)];
      const k = ((p[3] + p[4]) - (q[3] + q[4])) / 2 / Math.max(0.02, q[1] - p[1]), l = Math.hypot(1, k);
      for (let i = 0; i <= n; i++) {
        const a = (-i / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
        this.b.v(x + c * rx, this.base + y, z + d * rz, c / l, k / l, d / l, (i / n) * 3, y);
      }
    });
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) {
      const a = s + j * (n + 1) + i, c = a + n + 1;
      this.b.q(a, a + 1, c + 1, c);
    }
  }
  poly(p: P3[], d: P3) { this.b.faceTo(p.map(([x, y, z]) => [x, y + this.base, z] as P3), d[0], d[1], d[2]); }

  face(F: Face, t0: number, t1: number, y0: number, y1: number, o = 0.02) {
    const [s0, s1] = F.span(t0, t1);
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.b.wall(F.e, s0, s1, this.base + y0, this.base + y1, s0, y0, o);
  }
  box(F: Face, t0: number, t1: number, y0: number, y1: number, o0: number, o1: number, skip = NO.back) {
    if (t1 < t0) [t0, t1] = [t1, t0];
    if (t1 - t0 < 1e-3 || y1 - y0 < 1e-3 || o1 - o0 < 1e-3) return;
    const e = F.e, P = (t: number, y: number, o: number) => F.p(t, y, o), g = F.sgn;
    if (!(skip & NO.front)) this.face(F, t0, t1, y0, y1, o1);
    if (!(skip & NO.back)) this.q(P(t0, y0, o0), P(t1, y0, o0), P(t1, y1, o0), P(t0, y1, o0), -e.nx, 0, -e.nz);
    if (!(skip & NO.lo)) this.q(P(t0, y0, o0), P(t0, y0, o1), P(t0, y1, o1), P(t0, y1, o0), -e.tx * g, 0, -e.tz * g);
    if (!(skip & NO.hi)) this.q(P(t1, y0, o0), P(t1, y0, o1), P(t1, y1, o1), P(t1, y1, o0), e.tx * g, 0, e.tz * g);
    if (!(skip & NO.top)) this.q(P(t0, y1, o0), P(t1, y1, o0), P(t1, y1, o1), P(t0, y1, o1), 0, 1, 0);
    if (!(skip & NO.under)) this.q(P(t0, y0, o0), P(t1, y0, o0), P(t1, y0, o1), P(t0, y0, o1), 0, -1, 0);
  }
  rail(F: Face, t0: number, t1: number, y: number, t: number, o0: number, o1: number) { this.box(F, t0, t1, y - t / 2, y + t / 2, o0, o1, NO.back | NO.lo | NO.hi); }
  stile(F: Face, t: number, y0: number, y1: number, w: number, o0: number, o1: number) { this.box(F, t - w / 2, t + w / 2, y0, y1, o0, o1, NO.back | NO.top | NO.under); }
  reveal(F: Face, t0: number, t1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    const e = F.e, P = (t: number, y: number, o: number) => F.p(t, y, o), g = F.sgn;
    if (!(skip & NO.lo)) this.q(P(t0, y0, o0), P(t0, y0, o1), P(t0, y1, o1), P(t0, y1, o0), e.tx * g, 0, e.tz * g);
    if (!(skip & NO.hi)) this.q(P(t1, y0, o0), P(t1, y0, o1), P(t1, y1, o1), P(t1, y1, o0), -e.tx * g, 0, -e.tz * g);
    if (!(skip & NO.top)) this.q(P(t0, y1, o0), P(t1, y1, o0), P(t1, y1, o1), P(t0, y1, o1), 0, -1, 0);
    if (!(skip & NO.under)) this.q(P(t0, y0, o0), P(t1, y0, o0), P(t1, y0, o1), P(t0, y0, o1), 0, 1, 0);
  }
  sheet(F: Face, t0: number, t1: number, y0: number, y1: number, o: number, holes: number[][], back = 0) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]]).filter((v) => v > y0 && v < y1)])].sort((a, b) => a - b);
    for (let j = 0; j + 1 < ys.length; j++) {
      const mid = (ys[j] + ys[j + 1]) / 2;
      let t = t0;
      for (const h of holes.filter((h) => h[2] < mid && h[3] > mid).sort((a, b) => a[0] - b[0])) { this.face(F, t, h[0], ys[j], ys[j + 1], o); t = Math.max(t, h[1]); }
      this.face(F, t, t1, ys[j], ys[j + 1], o);
    }
    for (const h of holes) this.reveal(F, h[0], h[1], h[2], h[3], back, o);
  }
}

type Draw = (g: Pen) => void;
type Craft = (k: SiteKit) => void;

export class Build extends Fitter {
  private draws = new Map<number, Draw[]>();
  private solids = new Map<number, Draw[]>();
  readonly crafts: Craft[] = [];
  private ids2 = new Map<string, number>();
  readonly like: Win;
  constructor(city: City, m: Model, reg: Reg) { super(city, m, reg); this.like = { ...m.detail![0].style.win }; }

  on(i: number, f: Draw) { const l = this.draws.get(i); if (l) l.push(f); else this.draws.set(i, [f]); }
  solid(i: number, f: Draw) { const l = this.solids.get(i); if (l) l.push(f); else this.solids.set(i, [f]); }
  both(i: number, f: Draw) { this.on(i, f); this.solid(i, f); }
  craft(f: Craft) { this.crafts.push(f); }
  craftOn(F: Side, f: (w: KitWall) => void) { this.craft((k) => { const w = k.walls.find((q) => q.raw === F.w); if (w) f(w); }); }
  craftAt(D: Doorway, f: (w: KitWall, d: KitDoor) => void) {
    this.craft((k) => { const w = k.walls.find((q) => q.raw === D.o.wall), d = w?.doors.find((q) => Math.abs(q.s - D.o.s) < 0.01); if (w && d) f(w, d); });
  }
  first(i: number, f: Draw) { this.draws.set(i, [f, ...(this.draws.get(i) ?? [])]); }
  draw(k: MassSite) { const l = this.draws.get(k.index); if (l) { const g = new Pen(k); for (const f of l) f(g); } }
  collide(k: MassSite) { const l = this.solids.get(k.index); if (l) { const g = new Pen(k); for (const f of l) f(g); } }
  ground(x: number, z: number) { return this.city.groundY(x, z) - this.m.base; }
  doors(F: Side): Doorway[] { return (this.m.doors ?? []).filter((d) => d.wall === F.w).map((d) => doorway(this.m, d)!); }

  private id(w: Win) {
    const key = JSON.stringify(w);
    let id = this.ids2.get(key);
    if (id === undefined) this.ids2.set(key, (id = this.city.addStyle(w)));
    return id;
  }
  private win(o: Partial<Win>): Win {
    const L = this.like;
    return { mode: MODE.punched, floorH: 3, w: 1, h: 1, sill: 0, recess: 0.12, cols: 1, rows: 1, trim: L.trim, trimBits: 0, frame: L.frame, frameW: 0.06,
      seed: this.m.seed % 997, lit: 0.45, room: L.room, band: 0, glass: L.glass || 0x2e3a40, group: 1, shutter: L.shutter, accent: L.accent, lift: 0, fit: 0, uneven: 0, barred: true, ...o };
  }
  private lay(F: Side, s0: number, s1: number, y0: number, y1: number, g: Glazed, rows: number, pattern: string) {
    const fit = fitOf(F.w), Y = this.m.base;
    fit.cuts.push({ s0, s1, y0: Y + y0, y1: Y + y1 });
    fit.panels.push({ src: {}, index: this.next(), s0, s1, y0: Y + y0, y1: Y + y1, wall: g.wall, depth: 0, win: g.win, id: g.id, rows, n: g.n, bw: g.bw, a: s0, base: Y + y0, pattern, blank: false });
  }

  row(F: Side, c: number, w: number, y: number, h: number, o: Partial<Win> = {}, n = 1, pitch = w + 0.2, padY = 0.06, wall = F.w.style.wall) {
    const win = this.win({ ...o, w: r2(w), h: r2(h), sill: padY, floorH: r2(h + 2 * padY), base: F.q.grounded ? this.m.base : undefined });
    const g: Glazed = { id: this.id(win), win, bw: pitch, n, wall };
    const [s0, s1] = F.span(c - pitch / 2, c + (n - 0.5) * pitch);
    this.lay(F, s0, s1, y - padY, y - padY + win.floorH, g, 1, 'punched');
    return g;
  }

  curtain(F: Side, t0: number, t1: number, y0: number, y1: number, cols: number, rows: number, o: Partial<Win> = {}) {
    const bw = (t1 - t0) / cols, fh = (y1 - y0) / rows;
    const win = this.win({ mode: MODE.curtain, frameW: 0.05, recess: 0.05, lit: 0.7, ...o, w: r2(bw), h: r2(fh), sill: 0, floorH: fh, lift: o.lift ?? 0 });
    const [s0, s1] = F.span(t0, t1);
    const g: Glazed = { id: this.id(win), win, bw, n: cols, wall: { s: 18, c: win.frame } };
    this.lay(F, s0, s1, y0, y1, g, rows, 'curtain');
    return g;
  }

  glass(bw: number, fh: number, o: Partial<Win> = {}): Glazed {
    const win = this.win({ mode: MODE.curtain, frameW: 0.05, recess: 0.05, lit: 0.6, ...o, w: r2(bw), h: r2(fh), sill: 0, floorH: fh, lift: o.lift ?? 0 });
    return { id: this.id(win), win, bw, n: 1, wall: { s: 18, c: win.frame } };
  }
}

export function glaze(g: Pen, F: Face, G: Glazed, t0: number, t1: number, y0: number, y1: number, o = 0.02, seed = 0) {
  const [s0, s1] = F.span(t0, t1);
  g.b.paint(G.wall, G.id, G.bw).wall(F.e, s0, s1, g.base + y0, g.base + y1, (seed % 13) * G.bw, 0, o);
}

export function open(F: Side): [number, number, number][] {
  const e = F.e, ax = Math.abs(e.tx) > Math.abs(e.tz) ? 0 : 1, d = ax ? e.tz : e.tx;
  return F.w.runs.filter((r) => r.hide < F.q.y1 - 0.2 && !(r.own && r.clear < 0.5)).map((r) => {
    const a = e.a[ax] + d * r.s0, z = e.a[ax] + d * r.s1;
    return [Math.min(a, z), Math.max(a, z), Math.max(F.foot, r.hide - F.base)] as [number, number, number];
  }).sort((a, b) => a[0] - b[0]);
}
export const dirOf = (F: Face) => (F.e.nx > 0.7 ? 'E' : F.e.nx < -0.7 ? 'W' : F.e.nz > 0 ? 'S' : 'N');
export const lineOf = (F: Face) => (Math.abs(F.e.nx) > 0.7 ? F.e.a[0] : F.e.a[1]);
export const spread = (a: number, z: number, n: number) => Array.from({ length: n }, (_, j) => a + ((z - a) * (j + 0.5)) / n);

export function leaves(B: Build, D: Doorway, frame: Surf, surround: Surf = frame, depth = 0.3, jamb = 0.14, o: DoorOpts = {}) {
  const steel = D.o.leaf === 'metal';
  const opts: DoorOpts = steel ? { kind: 'steel', frame: frame.c, kick: true, closer: true, ...o } : { kind: 'storefront', color: frame.c, frame: frame.c, ...o };
  B.first(D.i, (g) => { craftDoor(g.k, D.o, opts); });
  B.craftAt(D, (w, d) => part(w, [d.s0 - jamb - 0.06, d.s1 + jamb + 0.06, d.floor, d.y1 + jamb + 0.06, 0, depth], { over: true }, (g) => {
    const s0 = d.s0 - 0.06, s1 = d.s1 + 0.06, y = d.floor, y1 = d.y1 + 0.06;
    g.use(surround);
    g.box(s0 - jamb, s0, y - 0.2, y1, 0, depth); g.box(s1, s1 + jamb, y - 0.2, y1, 0, depth);
    g.box(s0 - jamb, s1 + jamb, y1, y1 + jamb, 0, depth);
  }));
}

const all = new WeakMap<Model, Build>();
const unloadInner = (o: UnloadKitSite): UnloadKitSite => o;
export function built(id: string, ok: (m: Model) => boolean, make: (b: Build) => void, style?: Site['style']): Site {
  return unloadInner({
    id,
    style: style && ((st, at) => { if (ok(at.model)) style(st, at); }),
    arrange(city, m, reg) { if (!ok(m)) return; const b = new Build(city, m, reg); make(b); all.set(m, b); },
    draw(k) { all.get(k.model)?.draw(k); },
    collide(k) { all.get(k.model)?.collide(k); },
    build(k) { for (const f of all.get(k.raw.model)?.crafts ?? []) f(k); },
  });
}
