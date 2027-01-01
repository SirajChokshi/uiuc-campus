import { SURF, isBrick, isStone, type MeshBuf, type Surf } from '../mesh.ts';
import type { Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { ROOM, parseColor, type Style } from '../style.ts';
import { ALL, B, L, R, T } from './facades-mesh.ts';
import { Glazier, LINES, MEMBER, PAINTED, PANE, barsW, carve, empty, glassIn, noise, paint, rowFor, tone, wallBeside, type Box, type Glass } from './mf-craft-windows-core.ts';
import type { CoolerOpts } from './mf-craft-windows-fit.ts';
import type { ShapeOpts } from './mf-craft-windows-tracery.ts';
import type { StoneOpts } from './mf-craft-windows-stone.ts';
import type { SurroundOpts } from './mf-parts-window.ts';
import type { KitWall, Rect } from './mf-site-kit.ts';

export type Grid = [across: number, up: number];
export type Kind = 'fixed' | 'hung' | 'slide' | 'casement' | 'awning';
export type Fill = 'glass' | 'panel' | 'frosted' | 'louvre' | 'spandrel';
export type Look = Surf | number | string;

export interface Light {
  share?: number;
  size?: number;
  kind?: Kind;
  grid?: Grid;
  upper?: Grid; lower?: Grid; rail?: number;
  fill?: Fill; fillSurf?: Look;
  across?: number | Spec[];
  stack?: Spec[];
  bar?: number;
  stone?: boolean;
  ac?: boolean | CoolerOpts;
  blinds?: number;
  ajar?: boolean;
}
export type Spec = number | Light;

export interface WindowOpts extends Omit<Light, 'share' | 'size' | 'ac' | 'ajar' | 'blinds' | 'stone'>, ShapeOpts, StoneOpts {
  lights?: number | Spec[];
  transom?: number | Light;
  low?: number | Light;
  depth?: number;
  mount?: 'cut' | 'open' | 'refit' | 'face';
  o?: number;
  frame?: Look;
  frameW?: number;
  mullion?: number;
  stone?: boolean | Look;
  reveal?: Look;
  splay?: number;
  panelled?: boolean;
  sill?: 'stone' | 'slim' | 'metal' | false;
  casing?: number;
  trim?: Look;
  surround?: SurroundOpts;
  muntin?: number;
  muntinSurf?: Look;
  modelled?: boolean;
  ac?: boolean | number | (CoolerOpts & { chance?: number });
  blinds?: boolean | number;
  blindSurf?: Look;
  blindKind?: 'horizontal' | 'vertical' | 'fine';
  ajar?: number;
  glass?: number | string;
  lit?: number;
  seed?: number;
  joined?: boolean;
  plain?: boolean;
  over?: boolean;
}

export interface Host { k: MassSite; e: Edge; wall?: Wall; style: Style; kit?: KitWall }

export function on(k: MassSite, at: Edge | Wall): Host {
  const wall = 'e' in at ? at : k.detail.walls.find((w) => w.e === at);
  return { k, e: 'e' in at ? at.e : at, wall, style: wall?.style ?? k.detail.style };
}
export const hostOf = (h: KitWall | Host): Host => ('custom' in h ? { k: h.kit, e: h.raw.e, wall: h.raw, style: h.raw.style, kit: h } : (h as Host));

export function look(v: Look | undefined, d: Surf): Surf {
  if (v === undefined) return d;
  if (typeof v === 'number') return paint(v);
  if (typeof v === 'string') return paint(parseColor(v) ?? d.c);
  return v;
}

const masonry = (s: number) => isBrick(s) || isStone(s) || s === SURF.concrete || s === SURF.block || s === SURF.dressed || s === SURF.block_split || s === SURF.concrete_precast || s === SURF.concrete_board;

const pen = new Glazier();

export interface Job {
  P: Glazier; host: Host; r: Box; o: WindowOpts; depth: number;
    g: number; f: number;
  frame: Surf; stone?: Surf; reveal: Surf; wall: Surf; trim: Surf;
  fw: number; mw: number; muntin: number; bars: Surf; ao: number;
  glass: Omit<Glass, 'w' | 'h' | 'bits' | 'cols' | 'rows' | 'frameW' | 'depth'>;
  cell: number; storey: number; seed: number;
  flat: boolean; refit: boolean; cut: boolean;
    kept: number;
    lap: number; cased: number;
}

export function prepare(h: KitWall | Host, at: Rect & { o?: number }, o: WindowOpts, draw: (j: Job) => void, square = false, laid = false): boolean {
  const host = hostOf(h), k = host.k;
  if (k.col) return false;
  const W = at.s1 - at.s0, H = at.y1 - at.y0;
  if (!(W >= 0.15 && H >= 0.15) || !Number.isFinite(W + H)) return false;
  const go = (m: MeshBuf) => {
    const keep = [m.col, m.surf, m.bay, m.style];
    try { draw(job(host, m, at, o, square, laid)); } finally { [m.col, m.surf, m.bay, m.style] = keep; pen.mapped = false; pen.framing = 0; }
  };
  if (host.kit) return host.kit.custom(at.s0, at.s1, at.y0, at.y1, -0.5, 0.05, { over: o.over }, go);
  go(k.m);
  return true;
}

function job(host: Host, m: MeshBuf, at: Rect & { o?: number }, o: WindowOpts, square: boolean, laid: boolean): Job {
  const k = host.k, st = host.style, P = pen, base = k.model.base, off = o.o ?? at.o ?? 0;
  P.on(m, host.e); P.base = base; P.off = off; P.mapped = false; P.ground = k.gr;
  let q = k.lod >= 2 ? 0 : k.lod === 1 || !k.fine ? 1 : k.close ? 3 : 2;
  if (o.plain && q === 3) q = 2;
  P.at(q);
  const r: Box = { s0: at.s0, s1: at.s1, y0: at.y0, y1: at.y1 }, W = r.s1 - r.s0, H = r.y1 - r.y0;
  const wall = st.wall, trim = look(o.trim, st.trim.s === SURF.glass ? paint(0xcfc6b0, SURF.dressed) : st.trim);
  const stone = (o.stone ?? !!o.heads) ? look(typeof o.stone === 'boolean' ? undefined : o.stone, isStone(trim.s) || trim.s === SURF.dressed ? trim : paint(0xcfc6b0, SURF.dressed)) : undefined;
  const frame = look(o.frame, paint(st.win.frame || 0xe4e1d8));
  const mount = o.mount ?? 'cut';
  let depth = Math.max(0.04, Math.min(1.1, o.depth ?? (stone ? 0.26 : masonry(wall.s) ? 0.2 : 0.12)));
  const abs: Box = { s0: r.s0, s1: r.s1, y0: r.y0 + base, y1: r.y1 + base };
  let flat = q < 2 || mount === 'face', lining = wall, refit = false, cut = false, kept = 0;
  if (mount === 'refit') {
    const found = q ? glassIn(m, host.e, abs, off) : undefined;
    if (found !== undefined && found < off - 0.05) {
      depth = off - found; flat = false; refit = true;
      if (!square) carve(m, host.e, abs, found - 0.01, off - 0.005, true);
      else {
        const got = empty(m, host.e, abs, found, off, o.reveal !== undefined || stone ? look(o.reveal, stone ?? lining) : undefined);
        kept = got.kept ?? 0;
        if (got.lining) lining = got.lining;
      }
    } else flat = true;
  } else if (laid && !flat) {
    const got = wallBeside(m, host.e, abs);
    if (got && got.s !== SURF.glass && got.s !== SURF.lamp) lining = got;
  } else if (mount === 'cut' && !flat) {
    const sp = o.shape === 'round' ? 0 : o.splay ?? 0;
    const got = carve(m, host.e, { s0: abs.s0 - sp, s1: abs.s1 + sp, y0: abs.y0, y1: abs.y1 + sp }, off - Math.max(depth, 0.7) - 0.02, off + 0.16, false, off);
    cut = true;
    if (got.surf && got.surf.s !== SURF.glass && got.surf.s !== SURF.lamp) lining = got.surf;
  }
  const stand = Math.min(0.06, depth * 0.45);
  const g = flat ? 0.015 : -depth, f = flat ? 0.03 : g + stand;
  const e = host.e, x = e.a[0] + e.tx * (r.s0 + W / 2), z = e.a[1] + e.tz * (r.s0 + W / 2);
  const seed = Math.floor(noise(Math.round(x * 4), Math.round(z * 4), Math.round(r.y0 * 4) + (o.seed ?? 0) * 7919) * 1e6);
  const tint = typeof o.glass === 'string' ? parseColor(o.glass) ?? 0x2e3a40 : o.glass ?? 0x2e3a40;
  const room = st.win.room ?? ROOM.office;
  const fw = o.joined ? 0 : Math.min(o.frameW ?? (stone ? 0.035 : 0.045), W * 0.15, H * 0.15), cw = o.casing ?? 0;
  const cased = square && cw > 0 && !refit && !flat && !o.joined && !o.splay;
  const jamb = cased && !stone && !masonry(lining.s) ? (o.trim !== undefined ? trim : frame) : stone ?? lining;
  return {
    P, host, r, o, depth, g, f, frame, stone, trim, wall: lining, reveal: look(o.reveal, jamb),
    fw, mw: o.mullion ?? (stone ? 0.14 : 0.06), muntin: o.muntin ?? 0.02, bars: look(o.muntinSurf, frame),
    ao: flat ? 1 : Math.max(0.72, 0.95 - depth * 0.5),
    glass: { frame: frame.c, lit: o.lit ?? (st.win.lit || 0.45), room: room >= 0 && room <= 3 ? room : ROOM.hall, tint },
    cell: 1 + (seed % 40), storey: Math.max(0, Math.min(12, Math.floor((r.y0 - 0.5) / 3.2))), seed, flat, refit, cut, kept, lap: cased ? Math.min(0.012, cw * 0.3, fw * 0.4) : 0, cased: o.sill === false ? ALL : L | R | T,
  };
}

export function pane(j: Job, r: Box, grid?: Grid, whole = true, edge = false, bits = 0, g = j.g) {
  const [c, n] = grid ?? [1, 1], bars = c * n > 1;
  const mode = j.flat && !edge ? 0 : edge ? PANE | PAINTED : bars ? PANE | PAINTED | LINES : PANE;
  const fw = bars ? barsW(j.muntin, c, n) : edge ? j.fw / 1.3 : 0.04;
  const row = rowFor(j.host.k.kit, { ...j.glass, frame: bars ? j.bars.c : j.frame.c, w: r.s1 - r.s0, h: r.y1 - r.y0, depth: whole ? j.depth : Math.min(j.depth, 0.1), bits: mode | bits, cols: c, rows: n, frameW: bars && edge ? Math.max(fw, j.fw / 1.6) : fw, trim: j.reveal.c });
  if (!row.id) { j.P.use(paint(0x2a3236, SURF.glass)).front(r.s0, r.s1, r.y0, r.y1, g); return; }
  j.P.glaze(row, r, j.frame, j.cell, j.storey).front(r.s0, r.s1, r.y0, r.y1, g, 1, whole ? 0.9 : 1);
}

export function member(j: Job, s: Surf = j.frame) {
  const P = j.P;
  if (j.flat || P.tier < 2) return P.use(s);
  const r = j.r, row = s.s === SURF.plain ? rowFor(j.host.k.kit, { ...j.glass, lit: 0.4, tint: 0x2e3a40, room: 0, w: r.s1 - r.s0, h: r.y1 - r.y0, depth: Math.max(0.1, -j.f), bits: PANE | MEMBER, cols: 1, rows: 1, frameW: 0.04 }) : undefined;
  if (row?.id) P.glaze(row, r, s, 0, 0); else P.use(s);
  P.framing = j.ao;
  return P;
}

export const CASING = 0.025;

export function outside(j: Job) {
  const { P, r, o, g } = j, q = P.tier;
  if (j.refit || q === 0) return;
  const cw = o.casing ?? 0, sp = o.splay ?? 0, a = r.s0 - sp, b = r.s1 + sp, top = r.y1 + sp;
  const trim = o.trim !== undefined ? j.trim : j.stone ?? (cw ? j.frame : j.trim);
  if (cw > 0) {
    P.use(trim);
    const d = CASING, l = j.lap;
    if (l > 0) {

      const foot = j.cased & B ? l : 0, lip = foot ? cw * 0.6 : 0;
      P.ring(a + l, b - l, r.y0 + foot, top - l, d, -(cw + l), d, false, 1, 1, j.cased, 1, -(lip + foot));
      if (q === 3) P.ring(a - cw, b + cw, r.y0 - lip, top + cw, d, -0.008, 0, false, 0.95, 0.85, j.cased, 0.9);
    } else if (q === 3) {
      P.block(a - cw, a, r.y0, top, 0, d, 0.006, 1, L | R); P.block(b, b + cw, r.y0, top, 0, d, 0.006, 1, L | R);
      P.block(a - cw, b + cw, top, top + cw, 0, d + 0.004, 0.006, 1, ALL);
    } else { P.front(a - cw, a, r.y0, top, d); P.front(b, b + cw, r.y0, top, d); P.front(a - cw, b + cw, top, top + cw, d); }
  }
  const kind = o.sill ?? (o.joined ? false : j.stone || masonry(j.wall.s) ? 'stone' : cw ? 'slim' : false);
  if (!kind) return;
  const s = kind === 'metal' && o.trim === undefined ? tone(j.frame, 0.95) : o.trim === undefined && kind === 'slim' ? j.frame : trim;
  const h = kind === 'stone' ? 0.1 : kind === 'slim' ? 0.06 : 0.035, d = kind === 'stone' ? 0.06 : kind === 'slim' ? 0.05 : 0.04, e = cw + (kind === 'stone' ? 0.05 : 0.02);
  P.use(s);
  if (q === 1) { P.front(a - e, b + e, r.y0 - h, r.y0, 0.03); return; }
  const back = j.flat ? 0 : g;
  if (q === 3) P.run(a - e, b + e, [[0, r.y0 - h], [d, r.y0 - h], [d, r.y0 - h * 0.35], [d - 0.01, r.y0 - h * 0.25], [0, r.y0]], true);
  else P.run(a - e, b + e, [[0, r.y0 - h], [d, r.y0 - h], [d, r.y0 - h * 0.3], [0, r.y0]], true);
  if (back < 0) P.quad([r.s0, r.y0 + 0.004, 0, r.s1, r.y0 + 0.004, 0, r.s1, r.y0 + 0.012, back, r.s0, r.y0 + 0.012, back], 0, 1, 0.1, 1, 0.8);
}

