import { SURF, at, mixc, shade, type MeshBuf, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { parseColor } from '../style.ts';
import { Brush, MAT, part } from './mf-parts-core.ts';
import type { KitWall, SiteKit } from './mf-site-kit.ts';
import { SIGN_GLOW } from './mf-craft-signs-glow.ts';
import { extent, layout, type Block, type Layout, type Line, type Placed, type Shape, type Text } from './mf-craft-signs-type.ts';

export type Ink = number | string | Surf;
export const colorOf = (c: Ink | undefined, d: number): number => (c === undefined ? d : typeof c === 'number' ? c : typeof c === 'string' ? parseColor(c) ?? d : c.c);

export function vivid(c: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  if (hi - lo < 24) return c;
  const k = (0.3 * (hi - lo)) / hi, f = (v: number) => Math.round(Math.max(0, v - (lo * k * (hi - v)) / (hi - lo)));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}
export const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
interface Glow extends Surf { glow?: true }
const glowing = (c: number): Glow => ({ c, s: SURF.lamp, glow: true });
export const surfOf = (c: Ink | undefined, d: Surf | number, lit = false): Surf => {
  if (c && typeof c === 'object') return c;
  if (c === undefined && typeof d === 'object') return lit ? glowing(d.c) : d;
  const col = vivid(colorOf(c, typeof d === 'number' ? d : d.c));
  return lit ? glowing(col) : { c: col, s: SURF.plain };
};
export function coat(g: Brush, s: Glow) { g.paint(s); if (s.glow) g.m.style = SIGN_GLOW; return g; }


export interface Frame { readonly sign: true; k: MassSite; e: Edge; base: number; finish: Surf; trim: Surf }
export type On = KitWall | Frame | Brush;

const rawOf = (k: SiteKit | MassSite): MassSite => ('raw' in k ? k.raw : k);
const edge = (x: number, z: number, nx: number, nz: number): Edge => {
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  return { a: [x, z], b: [x + nz, z - nx], len: 1, tx: nz, tz: -nx, nx, nz };
};

export function frame(k: SiteKit | MassSite, e: Edge, base?: number): Frame {
  const r = rawOf(k), st = r.detail.style;
  return { sign: true, k: r, e, base: base ?? r.model.base, finish: st.wall, trim: st.trim };
}

const COMPASS: Record<string, [number, number]> = { N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1], S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1] };
export type Facing = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | number | [number, number] | KitWall;

export function stand(k: SiteKit | MassSite, x: number, z: number, facing: Facing = 'S', y?: number): Frame {
  const r = rawOf(k);
  const d: [number, number] = typeof facing === 'string' ? COMPASS[facing] ?? [0, 1]
    : typeof facing === 'number' ? [Math.sin((facing * Math.PI) / 180), -Math.cos((facing * Math.PI) / 180)]
    : Array.isArray(facing) ? facing : [facing.raw.e.nx, facing.raw.e.nz];
  return frame(r, edge(x, z, d[0], d[1]), y === undefined ? r.groundY(x, z) : r.model.base + y);
}

const isFrame = (o: On): o is Frame => (o as Frame).sign === true;
const isPen = (o: On): o is Brush => o instanceof Brush;
const own = new Brush();
export const finishOf = (o: On): Surf => (isFrame(o) ? o.finish : (isPen(o) ? o.w?.finish : o.finish) ?? MAT.stone);
export const trimOf = (o: On): Surf => (isFrame(o) ? o.trim : (isPen(o) ? o.w?.trim : o.trim) ?? MAT.stone);
export const colliding = (o: On) => (isFrame(o) ? !!o.k.col : isPen(o) ? o.col : !!o.kit.col);
export function groundUnder(o: On, s: number, d: number) {
  if (isPen(o)) return 0;
  if (!isFrame(o) && !o.kit.groundY) return o.bottom ?? 0;
  const k = isFrame(o) ? o.k : o.kit, e = isFrame(o) ? o.e : o.raw.e, p = at(e, s, 0, d);
  return k.groundY(p[0], p[2]) - (isFrame(o) ? o.base : k.model.base);
}

export interface Mount {   o?: number;   over?: boolean;   solid?: boolean }
export type Bounds = [number, number, number, number, number, number];

export function draw(on: On, b: Bounds, m: Mount, paint: (g: Brush) => void, solid?: (g: Brush) => void): boolean {
  if (!b.every(Number.isFinite)) return false;
  const off = m.o ?? 0;
  if (isPen(on)) {
    if (on.col && (!solid || m.solid === false)) return false;
    const was = on.off;
    on.off = was + off;
    try { (on.col ? solid! : paint)(on); } finally { on.off = was; }
    return true;
  }
  if (isFrame(on)) {
    const k = on.k, col = !!k.col;
    if (col && (!solid || m.solid === false)) return false;
    const buf: MeshBuf = k.col ?? k.m, { col: c0, surf, style, bay } = buf;
    own.on(buf, on.e);
    own.base = on.base; own.off = off; own.col = col;
    own.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine || col ? 0 : 1; own.hi = own.lod === 0; own.close = own.hi && !col && k.close !== false;
    buf.style = 0; buf.bay = 0;
    try { (col ? solid! : paint)(own); } finally { buf.col = c0; buf.surf = surf; buf.style = style; buf.bay = bay; }
    return true;
  }
  if (!m.over && b[4] + off < 2.5 && on.storefronts?.some((r) => r.s0 < b[1] - 0.01 && r.s1 > b[0] + 0.01 && r.y0 < b[3] - 0.01 && r.y1 > b[2] + 0.01)) return false;
  return part(on, b, { o: off, over: true, solid: m.solid }, paint, solid);
}

export function turned(g: Brush, s: number, d: number, quarter: 1 | -1 | 2, fn: () => void) {
  const e = g.e, off = g.off, p = at(e, s, 0, d + off);
  const n = quarter === 2 ? edge(p[0], p[2], -e.nx, -e.nz) : edge(p[0], p[2], e.tx * quarter, e.tz * quarter);
  g.e = n; g.off = 0;
  try { fn(); } finally { g.e = e; g.off = off; }
}


interface Map2 { s: number; y: number; turn: number }
const X = (m: Map2, x: number, y: number) => m.s + (m.turn === 0 ? x : -m.turn * y);
const Y = (m: Map2, x: number, y: number) => m.y + (m.turn === 0 ? y : m.turn * x);

interface Put { m: Map2; x: number; y: number; sx: number; sy: number }

export function fill(g: Brush, sh: Shape, p: Put, o: number, ao = 1, dir = 1, dx = 0, dy = 0) {
  const v0 = g.m.nv, { xy, tri } = sh, m = p.m, wind = p.sx < 0 ? -dir : dir;
  for (let i = 0; i < xy.length; i += 2) {
    const x = p.x + dx + xy[i] * p.sx, y = p.y + dy + xy[i + 1] * p.sy;
    g.v(X(m, x, y), Y(m, x, y), o, 0, 0, dir, ao);
  }
  for (let i = 0; i < tri.length; i += 3) if (wind > 0) g.m.tri(v0 + tri[i], v0 + tri[i + 1], v0 + tri[i + 2]); else g.m.tri(v0 + tri[i], v0 + tri[i + 2], v0 + tri[i + 1]);
}

export function sides(g: Brush, sh: Shape, p: Put, o0: number, o1: number, tilt = 0, a0 = 0.7, a1 = 0.95) {
  const { xy } = sh, m = p.m, t = m.turn;
  let a = 0;
  for (const b of sh.ends) {
    const n = b - a;
    for (let i = 0; i < n; i++) {
      const i0 = (a + i) * 2, i1 = (a + ((i + 1) % n)) * 2;
      const x0 = p.x + xy[i0] * p.sx, y0 = p.y + xy[i0 + 1] * p.sy, x1 = p.x + xy[i1] * p.sx, y1 = p.y + xy[i1 + 1] * p.sy;
      let nx = y1 - y0, ny = x0 - x1;
      const l = Math.hypot(nx, ny);
      if (l < 1e-6) continue;
      const k = 1 / (l * Math.hypot(1, tilt));
      nx *= k; ny *= k;
      const ns = t === 0 ? nx : -t * ny, nu = t === 0 ? ny : t * nx, no = tilt * l * k, d = nu < -0.3 ? 0.8 : 1;
      const s0 = X(m, x0, y0), u0 = Y(m, x0, y0), s1 = X(m, x1, y1), u1 = Y(m, x1, y1);
      g.m.q(g.v(s0, u0, o0, ns, nu, no, a0 * d), g.v(s1, u1, o0, ns, nu, no, a0 * d), g.v(s1, u1, o1, ns, nu, no, a1 * d), g.v(s0, u0, o1, ns, nu, no, a1 * d));
    }
    a = b;
  }
}

function lip(g: Brush, sh: Shape, p: Put, o: number, reach: number) {
  const { xy } = sh, m = p.m, t = m.turn, drop = (x: number, y: number): [number, number] => (t === 0 ? [x, y - reach] : [x - t * reach, y]);
  let a = 0;
  for (const b of sh.ends) {
    const n = b - a;
    for (let i = 0; i < n; i++) {
      const i0 = (a + i) * 2, i1 = (a + ((i + 1) % n)) * 2;
      const x0 = p.x + xy[i0] * p.sx, y0 = p.y + xy[i0 + 1] * p.sy, x1 = p.x + xy[i1] * p.sx, y1 = p.y + xy[i1 + 1] * p.sy;
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const ns = t === 0 ? -dy / l : (-t * dx) / l, nu = t === 0 ? dx / l : (-t * dy) / l;
      if (nu > -0.35) continue;
      const A = drop(x0, y0), B = drop(x1, y1);
      g.m.q(g.v(X(m, x0, y0), Y(m, x0, y0), o, ns * 0.5, nu * 0.5, 0.866, 0.35), g.v(X(m, x1, y1), Y(m, x1, y1), o, ns * 0.5, nu * 0.5, 0.866, 0.35),
        g.v(X(m, B[0], B[1]), Y(m, B[0], B[1]), o, ns * 0.5, nu * 0.5, 0.866, 0.6), g.v(X(m, A[0], A[1]), Y(m, A[0], A[1]), o, ns * 0.5, nu * 0.5, 0.866, 0.6));
    }
    a = b;
  }
}

export type Cut = 'flat' | 'raised' | 'channel' | 'carved';
export interface LetterOpts extends Layout, Mount {
  style?: Cut;
  color?: Ink | Ink[];
  side?: Ink;
  depth?: number;
  gap?: number;
  on?: Ink;
  shadow?: boolean;
  lit?: boolean;
  twoSided?: boolean;
  keep?: number;
}

export const lift = (g: Brush) => (g.hi ? 0.006 : 0.02);

const pick = (c: Ink | Ink[] | Line['color'] | undefined, i: number): Ink | undefined => (Array.isArray(c) ? c[i % c.length] : c);

export function letters(g: Brush, B: Block, s: number, y: number, o: number, opt: LetterOpts, behind: Surf) {
  if (!B.glyphs.length) return;
  const style = opt.style ?? 'raised', m: Map2 = { s, y, turn: B.turn }, carved = style === 'carved';
  const wall = surfOf(opt.on, behind);
  const base = carved ? shade(wall.c, 0.78) : lum(wall.c) > 0.5 ? 0x2a2724 : 0xf0eee8;
  const ink = (c: Ink | undefined): Surf => {
    if (carved) return { c: c === undefined ? base : colorOf(c, base), s: wall.s === SURF.glass || wall.s === SURF.lamp ? SURF.plain : wall.s };
    return surfOf(c, base, opt.lit);
  };
  const cap = B.cap, deep = style === 'channel', solid = style === 'raised' || deep;
  const depth = solid ? opt.depth ?? (deep ? Math.min(0.12, Math.max(0.03, cap * 0.14)) : Math.min(0.03, Math.max(0.006, cap * 0.05))) : 0;
  const gap = solid ? opt.gap ?? (deep ? Math.min(0.03, cap * 0.04) : 0) : 0;
  const front = o + (solid ? Math.max(gap + depth, lift(g)) : lift(g));

  if (g.lod > 0) {
    const keep = opt.keep ?? (g.lod > 1 ? 1.2 : 0.25);
    if (cap >= keep) {
      for (const q of B.glyphs) { coat(g, ink(pick(q.color ?? opt.color, q.i))); for (const sh of q.g.shapes) fill(g, sh, { ...q, m }, front); }
    } else if (cap >= (g.lod > 1 ? 0.6 : 0.07)) {
      for (const w of B.words) {
        const c = ink(pick(B.glyphs.find((q) => q.line === w.line)?.color ?? opt.color, 0)), h = (w.y1 - w.y0) * 0.22;
        coat(g, opt.lit ? glowing(shade(c.c, 0.7)) : { c: mixc(c.c, wall.c, 0.5), s: SURF.plain });
        const a = [X(m, w.x0, w.y0 + h), Y(m, w.x0, w.y0 + h)], b = [X(m, w.x1, w.y1 - h), Y(m, w.x1, w.y1 - h)];
        g.front(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), front);
      }
    }
    return;
  }

  const put = (q: Placed): Put => ({ m, x: q.x, y: q.y, sx: q.sx, sy: q.sy });
  if (solid && g.close && (opt.shadow ?? opt.on !== undefined) && !opt.twoSided) {
    const reach = Math.min(cap * 0.06, (gap + depth) * 0.8 + cap * 0.012);
    g.paint(shade(wall.c, 0.62), wall.s === SURF.glass ? SURF.plain : wall.s);
    for (const q of B.glyphs) for (const sh of q.g.shapes) fill(g, sh, put(q), o + 0.003, 0.8, 1, B.turn ? -B.turn * reach : reach * 0.35, B.turn ? B.turn * reach * 0.35 : -reach);
  }
  for (const q of B.glyphs) {
    const c = ink(pick(q.color ?? opt.color, q.i)), p = put(q);
    if (carved) {
      coat(g, c);
      for (const sh of q.g.shapes) fill(g, sh, p, front, 0.6);
      if (g.close && q.sy > 0.06) { g.paint(shade(c.c, 0.66), c.s); for (const sh of q.g.shapes) lip(g, sh, p, front + 0.002, q.sy * 0.045); }
      continue;
    }
    coat(g, c);
    for (const sh of q.g.shapes) {
      fill(g, sh, p, front);
      if (opt.twoSided && solid) fill(g, sh, p, o + gap, 1, -1);
    }
    if (solid && ((g.close && (deep || q.sy >= 0.06)) || (deep && cap > 0.3))) {
      g.paint(opt.side !== undefined ? surfOf(opt.side, c.c) : { c: shade(c.c, deep ? 0.7 : 0.85), s: c.s === SURF.lamp ? SURF.plain : c.s });
      for (const sh of q.g.shapes) sides(g, sh, p, o + gap, front, deep ? 0.15 : 0.5, gap > 0 ? 0.85 : 0.7);
    }
  }
}

export const detail = (g: Brush) => (g.close ? 0 : g.hi ? 1 : 2);

export function set(g: Brush, text: Text, o: Layout, dflt: Layout = {}) {
  const B = layout(text, o, detail(g), dflt);
  return g.close && (B.cap < 0.07 || B.glyphs.length > 60) ? layout(text, o, 1, dflt) : B;
}

export function bounds(B: Block, s: number, y: number, o0: number, o1: number): Bounds {
  const e = extent(B);
  return [s + e.x0, s + e.x1, y + e.y0, y + e.y1, o0, o1];
}
export const here = (s: number, y: number, k = 1, ky = k): Put => ({ m: { s, y, turn: 0 }, x: 0, y: 0, sx: k, sy: ky });
