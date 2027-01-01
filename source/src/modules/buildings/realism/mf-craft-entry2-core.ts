import { SURF, at, edgeAB, isBrick, isStone, pt2, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import type { Style } from '../style.ts';
import { FINISH, joinery, type Finish as Coat } from './fvl/porch-kit/finish.ts';
import { Lathe } from './fvl/porch-kit/mesh.ts';
import { coat, stone } from './fvl/porch-kit/parts.ts';
import { Tool } from './mf-craft-garage-core.ts';
import { Draw, Frame as RailFrame } from './mf-craft-rails-core.ts';
import { B, L, MAT, R, T, paint, type P2 } from './mf-parts-core.ts';
import type { KitWall, Opts } from './mf-site-kit.ts';
import { FIN } from './roofwork-kit.ts';

export { B, L, MAT, R, T, paint, type P2, type P3, type Surf };

export type Finish = number | Surf;
export type Sides = 'both' | 'left' | 'right' | 'none';

export interface EntryFrame { readonly entry: true; readonly k: MassSite; readonly e: Edge; readonly base: number; readonly wall?: Wall; readonly style: Style; readonly kit?: KitWall }
export type Host = KitWall | EntryFrame;

export interface Common {
    surf?: Finish;
    o?: number;
    solid?: boolean;
}

export function entryFrame(k: MassSite, on: Edge | Wall, base = k.model.base): EntryFrame {
  const wall = 'runs' in on ? on : k.detail.walls.find((w) => w.e === on);
  return { entry: true, k, e: 'runs' in on ? on.e : on, base, wall, style: wall?.style ?? k.detail.style };
}
export const frameOf = (h: Host): EntryFrame => ('entry' in h ? h : { entry: true, k: h.kit, e: h.raw.e, base: h.kit.model.base, wall: h.raw, style: h.raw.style, kit: h });

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const fin = (f: Finish | undefined, d: Surf, s: number = SURF.plain): Surf => (f === undefined ? d : typeof f === 'number' ? paint(f, s) : f);
export const tone = (s: Surf, k: number): Surf => paint(shade(s.c, k), s.s);
export const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
export const masonry = (s: Surf) => isBrick(s.s) || isStone(s.s) || s.s === SURF.block || s.s === SURF.block_split;
export const onSide = (w: Sides, side: -1 | 1) => w === 'both' || w === (side < 0 ? 'left' : 'right');
export const opts = <O extends object>(v: boolean | O | undefined, dflt = false): O | null => (v === undefined ? (dflt ? ({} as O) : null) : v === false ? null : v === true ? ({} as O) : v);

export type Manner = 'classic' | 'home' | 'cast' | 'modern';
export function mannerOf(m: Model, st: Style): Manner {
  const style = (m.b.style ?? '').toLowerCase();
  if (st.arch === 'house' && !/apartment|flats|midcentury/.test(style)) return 'home';
  if (/gothic|tudor|romanesque|colonial|victorian|georgian|classic|deco|revival/.test(style) || st.arch === 'gothic' || st.arch === 'georgian' || st.arch === 'classical') return 'classic';
  if (/modern|contemp|international|brutal/.test(style) || st.arch === 'modern' || st.arch === 'brutalist' || st.arch === 'tower') return 'modern';
  const year = m.b.yearBuilt ?? 0;
  return year && year < 1945 ? 'classic' : year >= 1995 ? 'modern' : 'cast';
}
export function trimFor(st: Style, how: Manner): Surf {
  const t = st.trim, given = st.trimGiven && !isBrick(t.s);
  if (how === 'classic') return given && t.s !== SURF.metal ? paint(t.c, SURF.dressed) : isStone(st.wall.s) ? paint(shade(st.wall.c, 1.08), SURF.dressed) : MAT.stone;
  if (how === 'home') return paint(t.s === SURF.metal && !given ? 0xe4e0d6 : t.c);
  if (given) return t.s === SURF.wood ? paint(t.c) : t;
  return how === 'modern' ? paint(0x3a3d40, SURF.metal) : paint(0xc8c2b6, SURF.concrete);
}
export const roofFor = (f: EntryFrame): Surf => (f.k.detail.roof.shape === 'flat' ? paint(0x5a5a5a, SURF.shingle) : f.style.roof);

export function groundAt(f: EntryFrame, s: number, o = 0.5) { const p = pt2(f.e, s, o); return f.k.groundY(p[0], p[1]) - f.base; }

export const turn = (e: Edge, s: number, o: number, ds: number, dout: number): Edge => edgeAB(pt2(e, s, o), pt2(e, s + ds, o + dout));

class KitPen extends Lathe {
  base = 0;
  override v(u: number, y: number, w: number, nu: number, ny: number, nw: number, ao = 1, tu?: number, tv?: number) { return super.v(u, y + this.base, w, nu, ny, nw, ao, tu, tv); }
  override paint(f: Surf, tag = 0, ground = 0) { return super.paint(f, tag, ground ? ground + this.base : 0); }
}
export const coatOf = (s: Surf): Coat => joinery(s) ?? { f: s, tag: 0 };
export const boardsOf = (s: Surf): Coat => (joinery(s) ? { f: paint(s.c), tag: FINISH.floor } : { f: s, tag: 0 });

export class Pen extends Tool {
  f!: EntryFrame;
  dim: ((s: number, y: number, o: number) => number) | null = null;
  private grain = 0;
  private kit = new KitPen();
  private iron = new Draw();

  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    if (this.dim) ao *= this.dim(s, y, o);
    if (this.grain && u === undefined) {
      const g = this.grain;
      u = g === 1 ? s : g === 2 ? y : o;
      w = g === 1 ? (Math.abs(ny) > 0.7 ? o : y) : g === 2 ? s + o : s + y;
    }
    return super.v(s, y, o, ns, ny, no, ao, u, w);
  }
  override paint(s: Surf | number, surf = 0) { this.grain = 0; return super.paint(s, surf); }
  wood(s: Surf, grain = 1) {
    const c = coatOf(s);
    this.paint(c.f); this.m.style = c.tag; this.grain = c.tag ? grain : 0;
    return this;
  }
  boards(s: Surf, grain = 3, boarded = true) {
    if (!boarded) return this.wood(s, grain);
    const c = boardsOf(s);
    this.paint(c.f); this.m.style = c.tag; this.grain = c.tag ? grain : 0;
    return this;
  }
  cover(s: Surf, pts: P3[]) {
    const e = this.e;
    this.paint(s);
    this.m.style = s.s === SURF.shingle || s.s === SURF.slate ? FIN.slope : 0;
    this.m.faceTo(pts.map((p) => at(e, p[0], p[1] + this.base, p[2] + this.off)), 0, 1, 0);
    this.m.style = 0;
  }
  soffit(s0: number, s1: number, y: number, o0: number, o1: number, a = 0.7, b = 0.95) {
    if (s1 - s0 < 1e-3 || o1 - o0 < 1e-3) return;
    this.lit([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], [0, -0.85, 0.55], [0, -1, 0], a, b);
  }
  downlight(s: number, y: number, o: number, r = 0.08, glow: Surf = MAT.lamp) {
    if (!this.hi) return;
    if (this.close) this.use(paint(0xd8d6d0)).lathe(s, o, [[r, y - 0.008], [r * 1.3, y - 0.008]], 10);
    this.use(glow).lathe(s, o, [[0, y - 0.012], [r, y - 0.012]], this.close ? 10 : 6);
  }

  latheKit(s?: Surf): Lathe {
    const e = this.off ? turn(this.e, 0, this.off, 1, 0) : this.e, K = this.kit, d = this.dim;
    K.on(this.m, e); K.base = this.base;
    if (d) K.shade = (a, y, o) => d(a, y - this.base, o);
    if (s) { const c = coatOf(s); if (c.tag) coat(K, c); else stone(K, s); }
    return K;
  }
  metal(): Draw {
    const e = this.off ? turn(this.e, 0, this.off, 1, 0) : this.e;
    this.m.style = this.m.bay = 0;
    return this.iron.begin(new RailFrame(this.m, e, this.base, this.lod, this.close, this.col));
  }
  turned(s: number, o: number, ds: number, dout: number, fn: () => void) {
    const e = this.e, off = this.off, d = this.dim;
    this.on(this.m, turn(e, s, o + off, ds, dout)); this.off = 0; this.dim = null;
    try { fn(); } finally { this.on(this.m, e); this.off = off; this.dim = d; }
  }
}

const pen = new Pen();

export function emit(f: EntryFrame, o: Common | undefined, draw: (g: Pen) => void, solid?: (g: Pen) => void): boolean {
  const k = f.k, col = !!k.col;
  if (col && (!solid || o?.solid === false)) return false;
  const run = (m: MeshBuf) => {
    const c = m.col, s = m.surf;
    pen.on(m, f.e);
    pen.f = f; pen.w = (f.kit ?? stand(f)) as KitWall; pen.base = f.base; pen.off = o?.o ?? 0; pen.col = col; pen.dim = null;
    pen.lod = col ? 0 : k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; pen.hi = pen.lod === 0; pen.close = pen.hi && !col && k.close === true;
    m.style = m.bay = 0;
    try { (col ? solid! : draw)(pen); } finally { m.col = c; m.surf = s; m.style = m.bay = 0; }
  };
  if (f.kit) return f.kit.custom(0, 0, 0, 0, 0, 0, { over: true, solid: true }, run);
  run(k.col ?? k.m);
  return true;
}

function stand(f: EntryFrame): KitWall {
  const k = f.k, m = k.col ?? k.m;
  return {
    kit: k, raw: { e: f.e, style: f.style }, finish: f.style.wall, trim: f.style.trim, storefronts: [], doors: [],
    custom: (_a: number, _b: number, _c: number, _d: number, _e: number, _f: number, o: Opts | undefined, draw: (b: MeshBuf, base: number) => void) => {
      if (k.col && !o?.solid) return false;
      draw(m, f.base); m.style = m.bay = 0; return true;
    },
  } as unknown as KitWall;
}
export const fixtures = (f: EntryFrame): KitWall => f.kit ?? stand(f);

export function archLine(c: number, half: number, y: number, rise: number, n: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI * (1 - i / n); out.push([c + half * Math.cos(t), y + rise * Math.sin(t)]); }
  return out;
}
