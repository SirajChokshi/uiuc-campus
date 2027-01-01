import { ALL, B, Brush, L, R, T, dim, hash, paint, type P2 } from '../realism/mf-parts-core.ts';
import { craftDoor, type DoorFit, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { frame as craftFrame } from '../realism/mf-craft-rails.ts';
import { carries } from '../realism/mf-palette.ts';
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, SURF, cloneStyle, edgeAB, material, pt2, type Detail, type Door, type Edge, type MassSite, type P3, type Reg, type Style, type Surf, type Wall, type Win } from './_api.ts';

export { ALL, B, L, R, T, dim, hash, paint, type P2 };
export type R4 = [number, number, number, number];
export const CAPPED = 2048;
export const SETBACK = 512;
export const LIT = 1.5;
export const r2 = (v: number) => Math.round(v * 100) / 100;

export const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
export const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
export const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
export const shift = (e: Edge, o: number): Edge => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
export function frame(x: number, z: number, a = 0): Edge { return edgeAB([x, z], [x + Math.cos(a), z - Math.sin(a)]); }
export function cheekOf(e: Edge, s: number, o0: number, o1: number, dir: number): Edge {
  const a = pt2(e, s, o0), b = pt2(e, s, o1);
  return dir > 0 ? edgeAB(b, a) : edgeAB(a, b);
}

export function minus(r: R4, holes: R4[]): R4[] {
  let out: R4[] = [r];
  for (const [a, b, c, d] of holes) {
    const next: R4[] = [];
    for (const q of out) {
      const [s0, s1, y0, y1] = q;
      if (b <= s0 || a >= s1 || d <= y0 || c >= y1) { next.push(q); continue; }
      if (a > s0) next.push([s0, a, y0, y1]);
      if (b < s1) next.push([b, s1, y0, y1]);
      const l = Math.max(a, s0), h = Math.min(b, s1);
      if (c > y0) next.push([l, h, y0, c]);
      if (d < y1) next.push([l, h, d, y1]);
    }
    out = next;
  }
  return out.filter((q) => q[1] - q[0] > 0.005 && q[3] - q[2] > 0.005);
}

export function spans(a: number, b: number, blocked: [number, number][], least = 0.05): [number, number][] {
  const out: [number, number][] = [];
  for (const [p, q] of [...blocked].sort((x, y) => x[0] - y[0])) { if (Math.min(p, b) - a > least) out.push([a, Math.min(p, b)]); a = Math.max(a, q); }
  if (b - a > least) out.push([a, b]);
  return out;
}

export function bare(st: Style, wall: Surf, trim: Surf) {
  st.wall = { ...wall }; st.trim = { ...trim }; st.trimGiven = false;
  st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined; st.glass = undefined;
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false; st.exact = true;
  for (const f of ['no_sign', 'no_clutter', 'no_cornice']) st.feat.add(f);
}
export function restyle(d: Detail, reg: Reg, edit: (st: Style, w?: Wall) => void) {
  const st = cloneStyle(d.style); edit(st); reg(d, st); d.style = st;
  for (const w of d.walls) { const s = cloneStyle(w.style); edit(s, w); reg(d, s); w.style = s; w.bays = undefined; }
}

export interface Pane { id: number; bay: number; u: number; v: number }

export class Pen extends Brush {
  k: MassSite;
  constructor(k: MassSite) {
    super();
    this.k = k; this.on(k.m, k.detail.walls[0].e);
    this.base = k.model.base; this.col = !!k.col;
    this.lod = k.col ? 0 : k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1;
    this.hi = this.lod === 0; this.close = this.hi && k.close && !this.col;
    k.m.style = 0; k.m.bay = 0;
  }
  at(e: Edge, off = 0) { this.e = e; this.off = off; return this; }
  ground(s: number, o = 0.5) { const [x, z] = pt2(this.e, s, o + this.off); return this.k.groundY(x, z) - this.base; }
  gy(x: number, z: number) { return this.k.groundY(x, z) - this.base; }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, dir = 1, ao = 1, ao1 = ao) { this.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, dir, 0, ao, ao1); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number, ao = 1, ao1 = ao) { this.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], dir, 0, 0, ao, ao1); }
  back(s0: number, s1: number, y0: number, y1: number, o: number, ao = 0.9) { this.quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, ao); }
  blk(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, ao = 1) { this.block(s0, s1, y0, y1, o0, o1, 0, ao, sides, 0.8); }
  free(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, ao = 1) { this.block(s0, s1, y0, y1, o0, o1, 0, ao, sides, 0.95); this.back(s0, s1, y0, y1, o0, ao * 0.9); }
  reveal(s0: number, s1: number, y0: number, y1: number, o: number, g: number, sides = ALL) { this.ring(s0, s1, y0, y1, o, 0, g, true, 0.85, 0.55, sides, 0.7); }
  spot(s: number, y: number, o: number, r: number, n = 8, dir = -1) {
    const p: P3[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push([s + Math.cos(a) * r, y, o + Math.sin(a) * r]); }
    this.face(p, [0, dir, 0]);
  }
  glass(g: Pane, s0: number, s1: number, y0: number, y1: number, o: number, wall: Surf = BACKING) {
    if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
    this.m.paint(wall, g.id, g.bay).wall(this.e, s0, s1, this.base + y0, this.base + y1, s0 + g.u, y0 + g.v, o + this.off || 1e-4);
    this.m.style = 0; this.m.bay = 0;
  }
  weathered(s0: number, s1: number, y0: number, y1: number, o: number, foot: number, k = 0.72, rise = 0.7) {
    const a = Math.max(y0, foot - 0.3), b = Math.min(y1, foot + rise);
    if (!this.hi || b - a < 0.05) { this.front(s0, s1, y0, y1, o); return; }
    this.front(s0, s1, y0, a, o, k); this.front(s0, s1, a, b, o, k, 1); this.front(s0, s1, b, y1, o);
  }
  erase(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, keep?: (surf: number) => boolean) {
    const m = this.m, f = m.f, e = this.e, c = m.c;
    const inside = (i: number) => {
      const q = i * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[q + 1] - this.base;
      return s > s0 && s < s1 && y > y0 && y < y1 && o > o0 && o < o1;
    };
    const cs = (s0 + s1) / 2, co = (o0 + o1) / 2, cx = e.a[0] + e.tx * cs + e.nx * co, cz = e.a[1] + e.tz * cs + e.nz * co, far = Math.hypot(s1 - s0, o1 - o0) / 2;
    for (let t = m.ni - 3, stop = Math.max(0, m.ni - 60000); t >= stop; t -= 3) {
      const a = m.idx[t];
      if (Math.abs(f[a * 10] - cx) > far || Math.abs(f[a * 10 + 2] - cz) > far) continue;
      if (keep?.(c[a * 4 + 3])) continue;
      if (inside(a) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = a;
    }
  }
}
const BACKING: Surf = { c: 0x3a4044, s: SURF.plain };

export function finish(id: string, name: string, fb: Surf): Surf {
  const s = material(name, `#${fb.c.toString(16).padStart(6, '0')}`, fb);
  return carries(id, s.s) ? s : fb;
}

export function glaze(k: MassSite, tag: string, base: Win, o: Partial<Win>): number {
  const w: Win = { ...base, mode: MODE.punched, recess: 0.04, cols: 1, rows: 1, trimBits: 0, frameW: 0.05, band: 0, group: 1, lift: 0, uneven: 0, sill: 0, base: k.model.base, shutter: 0, ...o };
  delete w.slab; delete w.splay; delete w.deep; delete w.keep; delete w.cut;
  w.trim = o.trim ?? w.frame; w.accent = o.accent ?? w.frame;
  return k.kit.id(`${tag}|${w.mode}|${w.floorH}|${w.w}|${w.h}|${w.sill}|${w.cols}|${w.rows}|${w.frame}|${w.frameW}|${w.lit}|${w.seed}|${w.trimBits}|${w.accent}|${w.glass}|${w.lift}|${w.recess}`, w);
}

export function pane(g: Pen, tag: string, base: Win, s0: number, s1: number, y0: number, y1: number, o: number, x: Partial<Win> = {}) {
  const w = s1 - s0, h = y1 - y0;
  if (w < 0.1 || h < 0.1) return;
  const W = w <= 3.4 ? 3.4 : w <= 7 ? 7 : 14, H = h <= 3 ? 3 : h <= 5 ? 5 : 10;
  const id = glaze(g.k, tag, base, { w: W, h: H, floorH: H + 0.4, sill: 0.1, lit: LIT, seed: 3, frameW: 0.06, ...x, cols: 1 });
  g.glass({ id, bay: W, u: -s0 + (W - w) / 2, v: -y0 + 0.1 }, s0, s1, y0, y1, o);
}

export const sillOf = (o: Door, base: number) => o.ground + o.rise - base;

export function clearDoor(g: Pen, o: Door) {
  if (g.lod > 1 || g.col) return;
  g.at(o.wall.e);
  const y = sillOf(o, g.base), a = o.s - o.w / 2, b = o.s + o.w / 2;
  g.erase(a - 0.35, b + 0.6, y - 0.02, y + o.h + 0.2, -0.02, 0.3, (s) => s === SURF.concrete);
  if (o.rise < 0.08) g.erase(a - 0.35, b + 0.35, y - 1.05, y + 0.1, -0.02, 0.65, (s) => s !== SURF.concrete);
}

export function doors(g: Pen, s0: number, s1: number, y0: number, y1: number, fr: Surf, o: DoorOpts = {}): DoorFit | null {
  return craftDoor(g.k, { e: g.e, s0, s1, y0, y1 }, { kind: 'storefront', inside: true, color: fr, frame: fr, o: 0.02 + g.off, closer: true, ...o });
}

export function notice(g: Pen, s: number, y: number, o: number, c = 0xe4e2da, w = 0.2, h = 0.26) {
  if (!g.close) return;
  g.use(paint(c)).front(s - w / 2, s + w / 2, y - h / 2, y + h / 2, o + 0.006);
  g.use(paint(0x6d7276));
  for (let i = 0; i < 3; i++) g.front(s - w * 0.34, s + w * (i === 2 ? 0.1 : 0.34), y + h * (0.2 - i * 0.2), y + h * (0.2 - i * 0.2) + 0.018, o + 0.01);
}

export function reader(g: Pen, s: number, y: number, o: number) {
  if (!g.hi) return;
  g.use(paint(0x26282b)).box(s - 0.05, s + 0.05, y - 0.08, y + 0.08, o, o + 0.035, 0.008);
  g.use(paint(0x9fd0a8, SURF.lamp)).front(s - 0.015, s + 0.015, y + 0.035, y + 0.05, o + 0.04);
}

export const host = (g: Pen) => craftFrame(g.k, g.e);

export class Plan {
  draws: ((g: Pen) => void)[][]; solids: ((g: Pen) => void)[][];
  parts: ((k: SiteKit, on: (w: Wall) => KitWall | undefined) => void)[] = [];
  constructor(n: number) { this.draws = Array.from({ length: n }, () => []); this.solids = Array.from({ length: n }, () => []); }
  part(w: Wall, f: (w: KitWall) => void) { this.parts.push((_, on) => { const q = on(w); if (q) f(q); }); }
  build(k: SiteKit) { const on = new Map(k.walls.map((q) => [q.raw, q])); for (const f of this.parts) f(k, (w) => on.get(w)); }
  add(i: number, e: Edge, f: (g: Pen) => void, off = 0) { this.draws[i].push((g) => f(g.at(e, off))); }
  block(i: number, e: Edge, f: (g: Pen) => void) { this.solids[i].push((g) => f(g.at(e))); }
  solid(i: number, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.solids[i].push((g) => g.at(e).solid(s0, s1, y0, y1, o0, o1)); }
}
