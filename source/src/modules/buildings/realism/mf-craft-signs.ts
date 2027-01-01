
import { SURF, mixc, shade, type Surf } from '../mesh.ts';
import { ALL, MAT, type Brush, type P2 } from './mf-parts-core.ts';
import { bounds, coat, colliding, colorOf, draw, fill, finishOf, groundUnder, here, letters, lift, lum, set, sides, surfOf, trimOf, turned, type Ink, type LetterOpts, type Mount, type On } from './mf-craft-signs-draw.ts';
import { emblem, type Mark } from './mf-craft-signs-marks.ts';
import { layout, shapeOf, type Face, type Layout, type Line, type Shape, type Text } from './mf-craft-signs-type.ts';

export { frame, stand, type Cut, type Facing, type Frame, type Ink, type LetterOpts, type On } from './mf-craft-signs-draw.ts';
export type { Layer, Mark, MarkKind } from './mf-craft-signs-marks.ts';
export type { Align, Face, Line, Text } from './mf-craft-signs-type.ts';

const ink = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const contrast = (c: number) => (lum(c) > 0.55 ? 0x22262b : 0xf4f3ee);


export function measure(text: Text, o: Layout = {}) {
  const B = layout(text, o), w = B.x1 - B.x0, h = B.y1 - B.y0;
  return B.turn ? { w: h, h: w, cap: B.cap } : { w, h, cap: B.cap };
}

export function lettering(on: On, text: Text, s: number, y: number, o: LetterOpts = {}): boolean {
  if (colliding(on)) return false;
  const B = layout(text, o);
  if (!B.glyphs.length) return false;
  const wall = finishOf(on);
  return draw(on, bounds(B, s, y, 0, (o.gap ?? 0) + (o.depth ?? 0.1)), o, (g) => letters(g, set(g, text, o), s, y, 0, o, wall));
}

export interface InscriptionOpts extends LetterOpts {
  stone?: Surf;
  dots?: boolean;
  tablet?: number;
  pad?: number;
}

export function inscription(on: On, text: Text, s: number, y: number, o: InscriptionOpts = {}): boolean {
  if (colliding(on)) return false;
  const stone = o.stone ?? (o.on && typeof o.on === 'object' ? o.on : trimOf(on));
  const dot = (t: string) => (o.dots ? t.trim().replace(/\s+/g, ' · ') : t);
  const body: Text = typeof text === 'string' ? text.split('\n').map(dot) : text.map((l) => (typeof l === 'string' ? dot(l) : { ...l, text: dot(l.text) }));
  const opt: LetterOpts = { face: 'serif', caps: true, track: 0.08, lead: 1.65, ...o, style: 'carved', on: o.on ?? stone };
  const B = layout(body, opt);
  if (!B.glyphs.length) return false;
  const b = bounds(B, s, y, 0, (o.tablet ?? 0) + 0.02), pad = o.tablet ? o.pad ?? B.cap * 0.8 : 0;
  b[0] -= pad; b[1] += pad; b[2] -= pad; b[3] += pad;
  return draw(on, b, o, (g) => {
    if (o.tablet) g.use(stone).box(b[0], b[1], b[2], b[3], 0, o.tablet, 0.01);
    letters(g, set(g, body, opt), s, y, o.tablet ?? 0, opt, stone);
  });
}


function tones(m: Mark, c0: number, c1: number, lit = false): Surf[] {
  const o = typeof m === 'string' ? { kind: m } : m;
  const [a, b] = o.kind === 'blockI' ? [0xe84a27, 0xffffff] : [c0, c1];
  const A = surfOf(o.color, a, lit), B = surfOf(o.color2, b, lit);
  return [A, B, surfOf(o.color3, o.kind === 'towers' ? ink(mixc(B.c, 0xffffff, 0.55)) : A, lit)];
}

function stamp(g: Brush, m: Mark, s: number, y: number, h: number, o: number, T3: Surf[], depth = 0) {
  const E = emblem(m, g.hi), step = g.hi ? 0.002 : 0.006;
  for (const l of E.layers) {
    const p = here(s + l.x * h, y + l.y * h, l.k * h), d = o + depth + l.tone * step;
    coat(g, T3[l.tone]);
    fill(g, l.sh, p, d);
    if (depth > 0 && g.close && !l.tone) { g.paint(shade(T3[0].c, 0.8), T3[0].s === SURF.lamp ? SURF.plain : T3[0].s); sides(g, l.sh, p, o - lift(g), d, 0.3); }
  }
}

export function mark(on: On, m: Mark, s: number, y: number, h: number, o: Mount & { color?: Ink; color2?: Ink; depth?: number; lit?: boolean } = {}): boolean {
  if (colliding(on)) return false;
  const E = emblem(m), w = (h * E.aspect) / 2, wall = finishOf(on).c, c = colorOf(o.color, contrast(wall));
  return draw(on, [s - w, s + w, y - h / 2, y + h / 2, 0, (o.depth ?? 0) + 0.02], o, (g) => {
    if (g.lod > 1 && h < 1) return;
    const t = tones(m, c, colorOf(o.color2, contrast(c)), o.lit);
    if (o.color !== undefined) t[0] = surfOf(o.color, c, o.lit);
    if (o.color2 !== undefined) t[1] = surfOf(o.color2, c, o.lit);
    stamp(g, m, s, y, h, lift(g), t, g.hi ? o.depth ?? 0 : 0);
  });
}


export interface Band { text?: Text; bg?: Ink; fg?: Ink; h?: number; face?: Face; mark?: Mark }

export interface Content {
  text?: Text;
  bg?: Ink;
  fg?: Ink;
  face?: Face;
  size?: number;
  align?: Layout['align'];
  track?: number;
  lead?: number;
  stretch?: number;
  dir?: Layout['dir'];
  caps?: boolean;
  pad?: number;
  mark?: Mark;
  markAt?: 'left' | 'top' | 'right' | 'over';
  head?: Band;
  foot?: Band;
  rule?: Ink | boolean;
  style?: LetterOpts['style'];
  lit?: boolean;
}

const asContent = (c: Text | Content): Content => (typeof c === 'string' || Array.isArray(c) ? { text: c as Text } : (c as Content));
const merged = (c: Text | Content, o: Content, d: Content = {}): Content => ({ ...d, ...asContent(c), ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) });
const lay = (c: Content): Layout => ({ face: c.face, h: c.size, align: c.align, track: c.track, lead: c.lead, stretch: c.stretch, dir: c.dir, caps: c.caps });

function block(g: Brush, text: Text | undefined, x0: number, x1: number, y0: number, y1: number, o: number, c: Content, fg: Ink, bg: Surf, fillH = 0.8) {
  if (text === undefined || x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
  const L = { ...lay(c), w: x1 - x0, box: (y1 - y0) * (c.dir && c.dir !== 'across' ? 1 : fillH) };
  const B = set(g, text, L), a = c.align ?? 'center';
  const x = c.dir === 'up' || c.dir === 'down' || a === 'center' ? (x0 + x1) / 2 : a === 'left' ? x0 : x1;
  letters(g, B, x, (y0 + y1) / 2, o, { style: c.style ?? 'flat', color: fg, lit: c.lit, on: bg, shadow: false }, bg);
}

function band(g: Brush, b: Band, x0: number, x1: number, y0: number, y1: number, o: number, c: Content, bg: Surf, fg: number) {
  const back = b.bg === undefined ? bg : surfOf(b.bg, bg, c.lit), col = colorOf(b.fg, b.bg === undefined ? fg : contrast(back.c)), h = y1 - y0, pad = Math.min(h * 0.3, (x1 - x0) * 0.07);
  let d = o;
  if (b.bg !== undefined) { d = o + lift(g) * 0.6; coat(g, back).front(x0, x1, y0, y1, d); }
  let a = x0 + pad;
  if (b.mark) {
    const E = emblem(b.mark), mh = h * 0.62, mw = mh * E.aspect;
    stamp(g, b.mark, a + mw / 2, (y0 + y1) / 2, mh, d + lift(g), tones(b.mark, col, back.c, c.lit));
    a += mw + pad * 0.8;
  }
  block(g, b.text, a, x1 - pad, y0, y1, d, { face: b.face ?? c.face ?? 'bold', lit: c.lit, align: b.mark ? 'left' : 'center', track: c.track }, b.fg ?? col, back, 0.5);
}

function print(g: Brush, c: Content, x0: number, x1: number, y0: number, y1: number, o: number, bg: Surf) {
  const fg = colorOf(c.fg, contrast(bg.c)), H = y1 - y0, W = x1 - x0;
  let lo = y0, hi = y1;
  if (c.head) { hi -= H * (c.head.h ?? 0.22); band(g, c.head, x0, x1, hi, y1, o, c, bg, fg); }
  if (c.foot) { lo += H * (c.foot.h ?? 0.18); band(g, c.foot, x0, x1, y0, lo, o, c, bg, fg); }
  const short = Math.min(W, H), pad = short * (c.pad ?? 0.1);
  if (c.rule && g.hi) {
    const i = pad * 0.4, t = Math.max(0.004, short * 0.012);
    coat(g, surfOf(c.rule === true ? fg : c.rule, fg)).ring(x0 + i, x1 - i, lo + i, hi - i, o + lift(g) * 0.6, t, o + lift(g) * 0.6, true);
  }
  let a = x0 + pad, b = x1 - pad, p = lo + pad * 0.8, q = hi - pad * 0.8;
  if (c.mark) {
    const E = emblem(c.mark), where = c.markAt ?? (W > H * 1.3 ? 'left' : 'top'), k = (typeof c.mark === 'object' && c.mark.size) || 1, T3 = tones(c.mark, fg, bg.c, c.lit), d = o + lift(g);
    if (where === 'over') {
      const h = Math.min(H * 0.5, ((b - a) * 0.7) / E.aspect) * k;
      stamp(g, c.mark, (a + b) / 2, hi, h, d + lift(g), T3); p = lo + pad * 0.6; q = hi - h / 2 - pad * 0.2;
    } else if (c.text === undefined) { const h = Math.min(q - p, (b - a) / E.aspect) * k; stamp(g, c.mark, (a + b) / 2, (p + q) / 2, h, d, T3); return; }
    else if (where === 'top') {
      const h = Math.min((q - p) * 0.42, ((b - a) * 0.7) / E.aspect) * k;
      stamp(g, c.mark, (a + b) / 2, q - h / 2, h, d, T3); q -= h + pad * 0.5;
    } else {
      const h = Math.min((q - p) * 0.8, ((b - a) * 0.3) / E.aspect) * k, w = h * E.aspect;
      if (where === 'left') { stamp(g, c.mark, a + w / 2, (p + q) / 2, h, d, T3); a += w + pad * 0.8; } else { stamp(g, c.mark, b - w / 2, (p + q) / 2, h, d, T3); b -= w + pad * 0.8; }
    }
  }
  block(g, c.text, a, b, p, q, o, c, c.fg ?? fg, bg, 0.86);
}


export type PlaqueKind = 'bronze' | 'brass' | 'steel' | 'stone' | 'enamel' | 'number';
export interface PlaqueOpts extends Content, Mount { kind?: PlaqueKind; w?: number; h?: number; depth?: number }

const PLAQUES: Record<PlaqueKind, { rim: Surf; field: Surf; fg: number; face: Face; style: LetterOpts['style'] }> = {
  bronze: { rim: ink(0x8a6a3e, SURF.metal), field: ink(0x3a2c1e), fg: 0xb8965a, face: 'serifBold', style: 'raised' },
  brass: { rim: ink(0xc2a05a, SURF.metal), field: ink(0xb8964e, SURF.metal), fg: 0x2e2416, face: 'serif', style: 'flat' },
  steel: { rim: ink(0xa9adb0, SURF.metal), field: ink(0xb4b8bb, SURF.metal), fg: 0x24272a, face: 'sans', style: 'flat' },
  stone: { rim: MAT.stone, field: MAT.stone, fg: shade(MAT.stone.c, 0.7), face: 'serif', style: 'carved' },
  enamel: { rim: ink(0x1f2f4a), field: ink(0x1f2f4a), fg: 0xf2f0e8, face: 'serif', style: 'flat' },
  number: { rim: ink(0x1d1e20), field: ink(0x1d1e20), fg: 0xe9e4d6, face: 'sans', style: 'flat' },
};

export function plaque(on: On, content: Text | Content, s: number, y: number, o: PlaqueOpts = {}): boolean {
  if (colliding(on)) return false;
  const kind = o.kind ?? 'bronze', K = PLAQUES[kind], c: Content = merged(content, o, { face: K.face, style: K.style });
  const stacked = c.dir === 'stack';
  let W = o.w, H = o.h;
  if (W === undefined || H === undefined) {
    const m = measure(c.text ?? 'M', { ...lay(c), h: o.size ?? (kind === 'number' ? 0.12 : 0.05) }), pad = kind === 'number' ? m.cap * 0.9 : m.cap * 2.4;
    W ??= Math.max(m.w + pad, kind === 'number' ? 0.2 : 0.4); H ??= Math.max(m.h + pad, kind === 'number' ? 0.16 : 0.28);
  }
  const x0 = s - W / 2, x1 = s + W / 2, y0 = y - H / 2, y1 = y + H / 2, D = o.depth ?? (kind === 'stone' ? 0.04 : 0.018);
  const field = c.bg !== undefined ? surfOf(c.bg, K.field) : kind === 'stone' ? trimOf(on) : K.field;
  const rim = c.bg !== undefined || kind === 'stone' ? field : K.rim;
  const fg = c.fg ?? (kind === 'stone' ? shade(field.c, 0.72) : c.bg !== undefined ? contrast(field.c) : K.fg);
  const body: Content = { ...c, fg, pad: c.pad ?? (stacked ? 0.22 : kind === 'number' ? 0.2 : 0.16), caps: c.caps ?? kind === 'stone', rule: c.rule ?? kind === 'enamel' };
  return draw(on, [x0, x1, y0, y1, 0, D], o, (g) => {
    if (g.lod > 1) return;
    const r = Math.min(0.03, Math.min(W!, H!) * 0.06);
    if (kind === 'bronze' && g.hi) {
      coat(g, rim).box(x0, x1, y0, y1, 0, D, 0.005);
      coat(g, field).front(x0 + r, x1 - r, y0 + r, y1 - r, D + 0.003);
      print(g, body, x0, x1, y0, y1, D + 0.003, field);
    } else {
      coat(g, field).box(x0, x1, y0, y1, 0, D, 0.005);
      print(g, body, x0, x1, y0, y1, D, field);
    }
    if (g.close && (kind === 'brass' || kind === 'steel' || kind === 'number')) {
      const i = Math.min(0.025, Math.min(W!, H!) * 0.09);
      g.paint(shade(field.c, 0.6), SURF.metal);
      for (const x of [x0 + i, x1 - i]) for (const v of [y0 + i, y1 - i]) g.disc(x, v, D, D + 0.004, Math.min(0.007, i * 0.35), 6);
    }
  });
}


export interface BoardOpts extends Content, Mount {
  depth?: number;
  frame?: Ink;
  lamps?: number;
  round?: number;
}

function rounded(x0: number, x1: number, y0: number, y1: number, r: number, n = 4): P2[] {
  const p: P2[] = [];
  [[x1 - r, y0 + r, -1], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2]].forEach(([x, y, q]) => {
    for (let i = 0; i <= n; i++) { const a = ((q + i / n) * Math.PI) / 2; p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  });
  return p;
}

export function board(on: On, content: Text | Content, s: number, y: number, w: number, h: number, o: BoardOpts = {}): boolean {
  if (colliding(on)) return false;
  const c: Content = merged(content, o), bg = surfOf(c.bg, 0xf1f0eb, c.lit), D = o.depth ?? 0.02;
  const x0 = s - w / 2, x1 = s + w / 2, y0 = y - h / 2, y1 = y + h / 2, f = o.frame !== undefined ? Math.min(0.04, Math.min(w, h) * 0.04) : 0;
  return draw(on, [x0, x1, y0, y1 + (o.lamps ? 0.3 : 0), 0, D], o, (g) => {
    if (g.lod > 1 && w * h < 2) return;
    if (o.round && g.hi) coat(g, bg).slab(rounded(x0, x1, y0, y1, o.round), 0, D);
    else coat(g, bg).box(x0, x1, y0, y1, 0, D, 0.004);
    if (f && g.lod < 2) {
      coat(g, surfOf(o.frame, MAT.dark));
      if (g.hi) g.frame(x0, x1, y0, y1, f, D + 0.012, D - 0.002); else g.ring(x0, x1, y0, y1, D + 0.01, f, D + 0.01, true);
    }
    print(g, c, x0 + f, x1 - f, y0 + f, y1 - f, D, bg);
    if (o.lamps && g.hi) for (let i = 0; i < o.lamps; i++) {
      const x = x0 + (w * (i + 0.5)) / o.lamps, t = y1 + 0.16;
      g.use(MAT.iron).box(x - 0.04, x + 0.04, t - 0.04, t + 0.04, 0, 0.02, 0);
      g.bar([x, t, 0.02], [x, t + 0.06, 0.22], 0.02);
      g.cube(x - 0.07, x + 0.07, t + 0.02, t + 0.08, 0.18, 0.28, 0.01);
      g.use(MAT.lamp).quad([x - 0.06, t + 0.017, 0.19, x + 0.06, t + 0.017, 0.19, x + 0.06, t + 0.017, 0.27, x - 0.06, t + 0.017, 0.27], 0, -1, 0);
    }
  });
}

export interface LeasingOpts extends BoardOpts {
  name: string;
  brand?: Ink;
  accent?: Ink;
  headline?: string;
  lines?: string[];
  contact?: string;
}

export function leasing(on: On, s: number, y: number, w: number, h: number, o: LeasingOpts): boolean {
  const brand = colorOf(o.brand, 0x1f4e8c), accent = colorOf(o.accent, lum(brand) < 0.45 ? mixc(brand, 0x101418, 0.35) : shade(brand, 0.7)), bg = colorOf(o.bg, 0xf3f2ee);
  const fg = colorOf(o.fg, mixc(brand, 0x15171a, 0.55)), wide = w > h * 1.25;
  const rows: Line[] = [
    ...(wide ? [{ text: o.name, face: o.face ?? 'bold', color: brand, size: 1.25 }] : []),
    { text: o.headline ?? 'NOW LEASING', face: 'bold', color: fg, size: 1, gap: wide ? 0.3 : 0 },
    ...(o.lines ?? ['Apartments available', 'Tours daily']).map((t, i): Line => ({ text: t, face: 'sans', color: fg, size: 0.62, gap: i ? 0 : 0.25 })),
  ];
  const m = o.mark ?? { kind: 'house' as const, color: accent, color2: bg };
  const c: Content = {
    bg, fg, text: rows, lead: 1.55, pad: 0.09,
    ...(wide ? { mark: m, markAt: 'left' as const, align: 'left' as const, head: { bg: brand, h: 0.07 } } : { head: { text: o.name, bg: brand, h: 0.24, mark: o.mark ?? { kind: 'house' as const, color: 0xffffff, color2: brand } } }),
    ...(o.contact !== '' ? { foot: { text: o.contact ?? '217-555-0142', bg: accent, h: 0.17 } } : {}),
  };
  return board(on, c, s, y, w, h, { ...o, face: undefined });
}


export interface BladeOpts extends Content, Mount {
  gap?: number;
  depth?: number;
  frame?: Ink;
  hang?: 'bracket' | 'mount';
  back?: Text | Content;
  point?: boolean;
}

export function blade(on: On, content: Text | Content, s: number, y: number, w: number, h: number, o: BladeOpts = {}): boolean {
  if (colliding(on)) return false;
  const tall = h > w * 1.6, c: Content = merged(content, o, { face: 'bold', dir: tall ? 'stack' : 'across', caps: tall });
  const other: Content = o.back ? { ...c, text: undefined, ...asContent(o.back), dir: c.dir === 'up' ? 'down' : c.dir === 'down' ? 'up' : c.dir } : c.dir === 'up' || c.dir === 'down' ? { ...c, dir: c.dir === 'up' ? 'down' : 'up' } : c;
  const bg = surfOf(c.bg, 0x1e2a3a, c.lit), rim = surfOf(o.frame, MAT.iron), gap = o.gap ?? 0.15, D = (o.depth ?? (tall ? 0.14 : 0.06)) / 2;
  const y0 = y - h / 2, y1 = y + h / 2, hang = o.hang ?? (tall ? 'mount' : 'bracket'), f = Math.min(0.05, Math.min(w, h) * 0.06), tip = o.point ? Math.min(h * 0.4, w * 0.3) : 0;
  return draw(on, [s - D, s + D, y0, y1, 0, gap + w], o, (g) => {
    if (g.lod > 1 && h < 2) return;
    coat(g, rim);
    if (hang === 'bracket') {
      const t = y1 + 0.12;
      g.bar([s, t, 0], [s, t, gap + w + 0.06], 0.035, 0.035, 1, true);
      if (g.hi) {
        g.box(s - 0.04, s + 0.04, t - 0.3, t + 0.06, 0, 0.015, 0);
        g.bar([s, t - 0.26, 0.01], [s, t, gap + 0.12], 0.02);
        for (const d of [gap + w * 0.15, gap + w * 0.85]) g.bar([s, y1, d], [s, t, d], 0.015);
      }
    } else for (const v of [y0 + h * 0.12, y1 - h * 0.12]) g.cube(s - 0.04, s + 0.04, v - 0.05, v + 0.05, 0, gap, 0);
    for (const q of [1, -1] as const) turned(g, s, gap + w / 2, q, () => {
      const out = -q, a = -w / 2, b = w / 2, body: P2[] = tip ? [[a, y0], [b - tip, y0], [b, y], [b - tip, y1], [a, y1]].map(([x, v]): P2 => [x * out, v]) : [];
      const i0 = a + (out < 0 ? tip : 0) + f, i1 = b - (out > 0 ? tip : 0) - f;
      coat(g, rim);
      if (tip) g.slab(body, 0, D); else g.box(a, b, y0, y1, 0, D, 0.01, ALL);
      coat(g, bg).front(i0, i1, y0 + f, y1 - f, D + lift(g) * 0.6);
      print(g, q > 0 ? c : other, i0, i1, y0 + f, y1 - f, D + lift(g) * 0.6, bg);
    });
  });
}


interface Spot { s?: number; o?: number;   y?: number;   twoSided?: boolean; back?: Text | Content }

export interface PostSignOpts extends Content, Mount, Spot {
  w?: number; h?: number;
  clear?: number;
  posts?: Ink;
  mount?: 'between' | 'behind' | 'one';
  frame?: Ink;
}

function spot(on: On, o: Spot & Mount) {
  const s = o.s ?? 0, d = o.o ?? 0;
  return { s, d, y: o.y ?? groundUnder(on, s, d), m: { over: o.over, solid: o.solid } as Mount };
}

export function postSign(on: On, content: Text | Content, o: PostSignOpts = {}): boolean {
  const { s, d, y, m } = spot(on, o), c: Content = merged(content, o), back: Content = o.back ? { ...c, text: undefined, ...asContent(o.back) } : c;
  const W = o.w ?? 1.4, H = o.h ?? 0.9, hw = W / 2, y0 = y + (o.clear ?? 0.75), y1 = y0 + H, mount = o.mount ?? 'between';
  const bg = surfOf(c.bg, 0x1f2a3a, c.lit), post = surfOf(o.posts, 0x2b2d30), rim = o.frame !== undefined ? surfOf(o.frame, post) : post;
  const two = (o.twoSided ?? true) && mount === 'between', P = 0.035, D = 0.025, f = o.frame !== undefined ? 0.035 : 0;
  const z = mount === 'between' ? d : d + P + D;
  return draw(on, [s - hw - P, s + hw + P, y, y1, d - 0.1, d + 0.12], m, (g) => {
    if (g.lod > 1) return;
    coat(g, post);
    const xs = mount === 'one' ? [s] : mount === 'between' ? [s - hw - P, s + hw + P] : [s - hw * 0.7, s + hw * 0.7];
    for (const x of xs) g.cube(x - P, x + P, y - 0.3, mount === 'between' ? y1 + 0.03 : y1 - 0.05, d - P, d + P, 0.005);
    coat(g, f ? rim : bg).cube(s - hw, s + hw, y0, y1, z - D, z + D, 0.004);
    const face = (cc: Content, x: number, zz: number) => {
      let q = zz + D;
      if (f) { q += lift(g) * 0.6; coat(g, bg).front(x - hw + f, x + hw - f, y0 + f, y1 - f, q); }
      print(g, cc, x - hw + f, x + hw - f, y0 + f, y1 - f, q, bg);
    };
    face(c, s, z);
    if (two) turned(g, s, z, 2, () => face(back, 0, 0));
  }, (g) => g.solid(s - hw - P, s + hw + P, y - 0.3, y1, d - 0.08, d + 0.1));
}

export const ILLINI = { blue: 0x13294b, orange: 0xe84a27 };

export interface CampusSignOpts extends PostSignOpts {
  address?: string;
  kind?: 'blue' | 'classic';
}

export function campusSign(on: On, name: string | string[], o: CampusSignOpts = {}): boolean {
  const classic = o.kind === 'classic', W = o.w ?? 1.5, H = o.h ?? 1.0;
  let rows = typeof name === 'string' ? name.split('\n') : name;
  if (rows.length === 1 && rows[0].length > 16) {
    const ws = rows[0].split(' ');
    let best = 1, bd = Infinity;
    for (let i = 1; i < ws.length; i++) { const dd = Math.abs(ws.slice(0, i).join(' ').length - rows[0].length / 2); if (dd < bd) { bd = dd; best = i; } }
    if (ws.length > 1) rows = [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
  }
  const text: Line[] = rows.map((t) => ({ text: classic ? t.toUpperCase() : t, face: 'bold' as Face }));
  if (o.address) text.push({ text: o.address, face: 'sans', size: 0.55, gap: 0.9 });
  const c: Content = classic
    ? { bg: 0x1b1b1c, fg: 0xf2f0ea, text, size: H * 0.11, lead: 1.5, head: { text: 'University of Illinois', bg: 0x1d3f8f, fg: 0xffffff, h: 0.2, face: 'bold' } }
    : { bg: ILLINI.blue, fg: 0xffffff, text, size: H * 0.1, lead: 1.55, head: { text: 'University of Illinois', bg: 0x0f2240, fg: 0xffffff, h: 0.22, face: 'sans', mark: { kind: 'blockI', color: 0xff5f05, color2: 0xffffff } } };
  return postSign(on, c, { w: W, h: H, frame: 0x2a2c2f, posts: 0x2a2c2f, clear: 0.8, ...o });
}

export type MonumentKind = 'masonry' | 'panel' | 'pylon' | 'letters';
export interface MonumentOpts extends Content, Mount, Spot {
  kind?: MonumentKind;
  w?: number; h?: number; depth?: number;
  surf?: Surf | Ink;
  cap?: Surf | Ink;
}

export function monument(on: On, content: Text | Content, o: MonumentOpts = {}): boolean {
  const { s, d, y, m } = spot(on, o), kind = o.kind ?? 'masonry', c: Content = merged(content, o);
  const back: Content = o.back ? { ...c, text: undefined, ...asContent(o.back) } : c, two = o.twoSided ?? true;
  const W = o.w ?? (kind === 'pylon' ? 1.2 : kind === 'letters' ? 2.4 : 2.8), H = o.h ?? (kind === 'pylon' ? 3.2 : kind === 'letters' ? 1.5 : 1.5);
  const D = (o.depth ?? (kind === 'masonry' ? 0.45 : kind === 'letters' ? 0.4 : 0.3)) / 2, hw = W / 2;
  const body = surfOf(o.surf, kind === 'masonry' ? finishOf(on) : kind === 'letters' ? 0xe8e6e0 : 0x2c2f33);
  const cap = surfOf(o.cap, kind === 'masonry' ? trimOf(on) : kind === 'letters' ? body : MAT.concrete);
  const both = (g: Brush, fn: (cc: Content, x: number, z: number) => void) => { fn(c, s, d); if (two) turned(g, s, d, 2, () => fn(back, 0, 0)); };
  const top = y + H;
  return draw(on, [s - hw, s + hw, y, top, d - D, d + D], m, (g) => {
    switch (kind) {
      case 'masonry': {
        const plinth = 0.22, lid = 0.12, bg = surfOf(c.bg, cap, c.lit), mx = Math.min(0.3, W * 0.1), my = Math.min(0.2, H * 0.13);
        coat(g, cap).cube(s - hw - 0.04, s + hw + 0.04, y - 0.4, y + plinth, d - D - 0.04, d + D + 0.04, 0.015);
        coat(g, body).cube(s - hw, s + hw, y + plinth, top - lid, d - D, d + D, 0.01);
        coat(g, cap).cube(s - hw - 0.06, s + hw + 0.06, top - lid, top, d - D - 0.06, d + D + 0.06, 0.02);
        both(g, (cc, x, z) => {
          const a = x - hw + mx, b = x + hw - mx, p = y + plinth + my, q = top - lid - my;
          coat(g, bg).box(a, b, p, q, z + D, z + D + 0.03, 0.008);
          print(g, { face: 'serif', style: c.bg === undefined ? 'carved' : 'raised', ...cc, fg: cc.fg ?? (c.bg === undefined ? shade(bg.c, 0.62) : undefined) }, a, b, p, q, z + D + 0.03, bg);
        });
        break;
      }
      case 'panel': case 'pylon': {
        const bg = surfOf(c.bg, body, c.lit), foot = kind === 'pylon' ? 0.3 : 0.15;
        coat(g, cap).cube(s - hw - 0.05, s + hw + 0.05, y - 0.4, y + foot, d - D - 0.05, d + D + 0.05, 0.01);
        coat(g, body).cube(s - hw, s + hw, y + foot, top, d - D, d + D, 0.012);
        both(g, (cc, x, z) => {
          let q = z + D;
          const p = kind === 'pylon' ? y + H * 0.35 : y + foot;
          if (c.bg !== undefined || c.lit) { q += lift(g) * 0.6; coat(g, bg).front(x - hw + 0.02, x + hw - 0.02, p + 0.02, top - 0.02, q); }
          print(g, { style: 'raised', ...cc }, x - hw, x + hw, p, top, q, bg);
        });
        break;
      }
      case 'letters': {
        const plinth = Math.min(0.45, H * 0.3), col = surfOf(c.fg, body);
        coat(g, cap).cube(s - hw, s + hw, y - 0.4, y + plinth, d - D, d + D, 0.015);
        const L: Layout = { face: c.face ?? 'slab', track: c.track ?? 0.04, stretch: c.stretch, caps: true, w: W - 0.1, box: H - plinth };
        const B = set(g, c.text ?? '', L), t = Math.min(D * 0.7, Math.max(0.06, B.cap * 0.14));
        letters(g, B, s, y + plinth + (B.y1 - B.y0) / 2 - 0.01, d - t, { style: 'channel', depth: t * 2, gap: 0, color: c.lit ? col.c : col, side: ink(shade(col.c, 0.92), col.s), twoSided: true, keep: 0.2, lit: c.lit }, cap);
        if (g.lod > 0 && g.lod < 2) turned(g, s, d, 2, () => letters(g, { ...B, glyphs: B.glyphs.map((q) => ({ ...q, x: -q.x, sx: -q.sx })) }, 0, y + plinth + (B.y1 - B.y0) / 2, t, { style: 'flat', color: col, keep: 0.2 }, cap));
        break;
      }
      default: { const never: never = kind; return never; }
    }
  }, (g) => g.solid(s - hw, s + hw, y - 0.4, top, d - D, d + D));
}

export function openSign(on: On, text: Text, s: number, y: number, o: LetterOpts & { rail?: Ink | false; legs?: number } = {}): boolean {
  if (colliding(on)) return false;
  const opt: LetterOpts = { face: 'bold', style: 'channel', twoSided: true, keep: 0.25, ...o }, B = layout(text, opt);
  if (!B.glyphs.length) return false;
  const b = bounds(B, s, y, -0.1, 0.15), legs = o.legs ?? 0;
  return draw(on, [b[0], b[1], b[2] - legs, b[3], b[4], b[5]], o, (g) => {
    const t = Math.max(0.03, B.cap * 0.05);
    if (o.rail !== false && g.lod < 2) {
      coat(g, surfOf(o.rail, MAT.iron));
      for (const v of [b[2] + B.cap * 0.2, b[3] - B.cap * 0.2]) g.cube(b[0], b[1], v - t / 2, v + t / 2, -t, 0, 0);
      if (legs > 0) for (const x of [b[0] + (b[1] - b[0]) * 0.2, b[1] - (b[1] - b[0]) * 0.2]) g.cube(x - t / 2, x + t / 2, b[2] - legs, b[3] - B.cap * 0.2, -t * 2, -t, 0);
    }
    letters(g, set(g, text, opt), s, y, 0, { ...opt, gap: opt.gap ?? 0.001 }, finishOf(on));
  });
}

export function shape(on: On, pts: [number, number][], o: Mount & { color?: Ink; depth?: number; holes?: [number, number][][]; lit?: boolean } = {}): boolean {
  if (colliding(on)) return false;
  const sh: Shape | null = shapeOf([pts.flat(), ...(o.holes ?? []).map((h) => h.flat())]);
  if (!sh) return false;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), c = surfOf(o.color, 0xffffff, o.lit);
  return draw(on, [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), 0, (o.depth ?? 0) + 0.01], o, (g) => {
    const d = Math.max(o.depth ?? 0, lift(g)), p = here(0, 0);
    coat(g, c); fill(g, sh, p, d);
    if (o.depth && g.hi) sides(g, sh, p, 0, d, 0.2);
  });
}
