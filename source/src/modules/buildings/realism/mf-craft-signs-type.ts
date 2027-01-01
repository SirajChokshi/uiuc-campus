import { ShapeUtils, Vector2 } from 'three';
import { FACES, SYMBOLS, UNITS } from './mf-craft-signs-glyphs.ts';

export type Face = keyof typeof FACES;
export const FACE_NAMES = Object.keys(FACES) as Face[];

export interface Shape {
  xy: Float32Array;
  ends: number[];
  tri: Uint16Array;
}

export interface Glyph { ch: string; adv: number; x0: number; x1: number; y0: number; y1: number; shapes: Shape[] }
interface Font { name: Face; space: number; stem: number; glyphs: Map<string, Glyph>; kern: Map<string, number>; coarse: Map<string, Glyph>[] }

const CODE = new Int16Array(128).fill(-1);
for (let i = 0; i < SYMBOLS.length; i++) CODE[SYMBOLS.charCodeAt(i)] = i;

function reader(s: string) {
  let i = 0;
  const next = () => {
    let z = 0, m = 1;
    for (;;) { const c = CODE[s.charCodeAt(i++)]; if (c < 44) { z += c * m; break; } z += (c - 44) * m; m *= 44; }
    return z & 1 ? -((z + 1) / 2) : z / 2;
  };
  return { next, ch: () => s[i++], more: () => i < s.length };
}

const area = (r: number[]) => { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; };

export function shapeOf(rings: number[][]): Shape | null {
  const R: number[][] = [];
  for (let k = 0; k < rings.length; k++) {
    const r: number[] = [], src = rings[k];
    for (let i = 0; i + 1 < src.length; i += 2) {
      const n = r.length;
      if (n && Math.abs(r[n - 2] - src[i]) + Math.abs(r[n - 1] - src[i + 1]) < 1e-7) continue;
      r.push(src[i], src[i + 1]);
    }
    if (r.length >= 4 && Math.abs(r[0] - r[r.length - 2]) + Math.abs(r[1] - r[r.length - 1]) < 1e-7) r.length -= 2;
    if (r.length < 6) { if (!k) return null; continue; }
    if ((area(r) > 0) !== (k === 0)) { const f: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) f.push(r[i], r[i + 1]); R.push(f); } else R.push(r);
  }
  const V = R.map((r) => { const v: Vector2[] = []; for (let i = 0; i < r.length; i += 2) v.push(new Vector2(r[i], r[i + 1])); return v; });
  const T = ShapeUtils.triangulateShape(V[0], V.slice(1));
  const n = V.reduce((a, v) => a + v.length, 0), xy = new Float32Array(n * 2), ends: number[] = [];
  let o = 0;
  for (const v of V) { for (const q of v) { xy[o * 2] = q.x; xy[o * 2 + 1] = q.y; o++; } ends.push(o); }
  const tri = new Uint16Array(T.length * 3);
  T.forEach(([a, b, c], i) => {
    const cr = (xy[b * 2] - xy[a * 2]) * (xy[c * 2 + 1] - xy[a * 2 + 1]) - (xy[c * 2] - xy[a * 2]) * (xy[b * 2 + 1] - xy[a * 2 + 1]);
    tri[i * 3] = a; tri[i * 3 + 1] = cr < 0 ? c : b; tri[i * 3 + 2] = cr < 0 ? b : c;
  });
  return { xy, ends, tri };
}

export function glyphOf(ch: string, adv: number, shapes: Shape[]): Glyph {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of shapes) for (let i = 0; i < s.xy.length; i += 2) {
    x0 = Math.min(x0, s.xy[i]); x1 = Math.max(x1, s.xy[i]); y0 = Math.min(y0, s.xy[i + 1]); y1 = Math.max(y1, s.xy[i + 1]);
  }
  return shapes.length ? { ch, adv, x0, x1, y0, y1, shapes } : { ch, adv, x0: 0, x1: 0, y0: 0, y1: 0, shapes };
}

const fonts = new Map<Face, Font>();
export function font(name: Face): Font {
  let f = fonts.get(name);
  if (f) return f;
  const [chars, data, kern] = FACES[name] ?? FACES.sans, r = reader(data);
  f = { name, space: r.next() / UNITS, stem: r.next() / UNITS, glyphs: new Map(), kern: new Map(), coarse: [new Map(), new Map()] };
  for (const ch of chars) {
    const adv = r.next() / UNITS, shapes: Shape[] = [];
    for (let n = r.next(); n > 0; n--) {
      const rings: number[][] = [];
      for (let m = r.next(); m > 0; m--) {
        const ring: number[] = [];
        let x = 0, y = 0;
        for (let c = r.next(); c > 0; c--) { x += r.next(); y += r.next(); ring.push(x / UNITS, y / UNITS); }
        rings.push(ring);
      }
      const s = shapeOf(rings);
      if (s) shapes.push(s);
    }
    f.glyphs.set(ch, glyphOf(ch, adv, shapes));
  }
  const k = reader(kern);
  while (k.more()) { const a = k.ch(), b = k.ch(); f.kern.set(a + b, k.next() / UNITS); }
  fonts.set(name, f);
  return f;
}

function thin(xy: Float32Array, a: number, b: number, tol: number): number[] {
  const n = b - a, X = (i: number) => xy[(a + (i % n)) * 2], Y = (i: number) => xy[(a + (i % n)) * 2 + 1];
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(X(i) - X(0), Y(i) - Y(0)); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = 1;
  const split = (i: number, j: number) => {
    const dx = X(j) - X(i), dy = Y(j) - Y(i), l = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bd = tol;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((X(k) - X(i)) * dy - (Y(k) - Y(i)) * dx) / l; if (d > bd) { bd = d; best = k; } }
    if (best > 0) { keep[best] = 1; split(i, best); split(best, j); }
  };
  split(0, far); split(far, n);
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(X(i), Y(i));
  if (out.length < 6) for (let i = 0; i < n && out.length < 6; i++) if (!keep[i]) return Array.from(xy.subarray(a * 2, b * 2));
  return out;
}

function coarser(f: Font, g: Glyph, level: number): Glyph {
  if (level <= 0 || !g.shapes.length) return g;
  const cache = f.coarse[Math.min(2, level) - 1];
  let c = cache.get(g.ch);
  if (!c) {
    const tol = level === 1 ? 0.022 : 0.05, shapes: Shape[] = [];
    for (const s of g.shapes) {
      const sh = shapeOf(s.ends.map((e, i) => thin(s.xy, i ? s.ends[i - 1] : 0, e, tol)));
      if (sh) shapes.push(sh);
    }
    cache.set(g.ch, (c = { ...g, shapes }));
  }
  return c;
}

const GREEK: Record<string, string> = { Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
const SAME: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '•': '·', '∙': '·', '⋅': '·', '…': '...', '×': 'x' };
const SERIF = new Set<Face>(['serif', 'serifBold', 'italic', 'roman', 'slab']);
export const isSerif = (f: Face) => SERIF.has(f);

export function plain(text: string) {
  let out = '';
  for (const ch of text) {
    if (GREEK[ch]) out += GREEK[ch];
    else if (SAME[ch]) out += SAME[ch];
    else if (ch >= 'Α' && ch <= 'ω') out += ch.toUpperCase().replace(/./, (c) => GREEK[c] ?? c);
    else if (ch === '·' || ch.charCodeAt(0) < 128) out += ch;
    else if (/\s/.test(ch)) out += ' ';
    else out += ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  return out;
}

function find(f: Font, ch: string, level: number): Glyph | undefined {
  const g = f.glyphs.get(ch) ?? f.glyphs.get(ch.toUpperCase());
  if (g) return coarser(f, g, level);
  const alt = font(f.name === 'bold' || f.name === 'roman' || f.name === 'slab' ? 'serifBold' : 'serif'), h = alt.glyphs.get(ch);
  return h && coarser(alt, h, level);
}

export interface Run { glyphs: { g: Glyph; x: number; i: number; brk: boolean }[];   x0: number; x1: number; y0: number; y1: number }

export function setLine(face: Face, text: string, track = 0, level = 0): Run {
  const f = font(face), run: Run = { glyphs: [], x0: Infinity, x1: -Infinity, y0: 0, y1: 1 };
  let x = 0, prev = '', i = 0, brk = true;
  for (const ch of plain(text)) {
    if (ch === ' ') { x += f.space + track; prev = ''; brk = true; continue; }
    const g = find(f, ch, level);
    if (!g) continue;
    x += f.kern.get(prev + g.ch) ?? 0;
    run.glyphs.push({ g, x, i: i++, brk }); brk = false;
    run.x0 = Math.min(run.x0, x + g.x0); run.x1 = Math.max(run.x1, x + g.x1);
    run.y0 = Math.min(run.y0, g.y0); run.y1 = Math.max(run.y1, g.y1);
    x += g.adv + track; prev = g.ch;
  }
  if (!run.glyphs.length) run.x0 = run.x1 = 0;
  return run;
}

export type Align = 'left' | 'center' | 'right';
export type Text = string | readonly (string | Line)[];
export interface Line { text: string; size?: number; face?: Face; color?: number | string | (number | string)[]; track?: number;   gap?: number }

export interface Layout {
  face?: Face;
  h?: number;
  w?: number;
  box?: number;
  align?: Align;
  track?: number;
  stretch?: number;
  lead?: number;
  justify?: boolean;
  dir?: 'across' | 'stack' | 'up' | 'down';
  caps?: boolean;
}

export interface Placed { g: Glyph; x: number; y: number; sx: number; sy: number; line: number; i: number; color?: Line['color'] }
export interface Block { glyphs: Placed[]; words: { x0: number; x1: number; y0: number; y1: number; line: number }[];   x0: number; x1: number; y0: number; y1: number; cap: number; turn: number; text: string[] }

export function layout(text: Text, o: Layout, level = 0, dflt: Layout = {}): Block {
  const face = o.face ?? dflt.face ?? 'sans', dir = o.dir ?? dflt.dir ?? 'across', align = o.align ?? dflt.align ?? 'center';
  const turned = dir === 'up' || dir === 'down';
  const W = turned ? o.box ?? dflt.box : o.w ?? dflt.w, H = turned ? o.w ?? dflt.w : o.box ?? dflt.box;
  const most = o.h ?? (o.w || o.box ? undefined : dflt.h) ?? (W || H ? Infinity : 0.25);
  const sx = o.stretch ?? dflt.stretch ?? 1, caps = o.caps ?? dflt.caps ?? false;
  let lines: Line[] = (typeof text === 'string' ? text.split('\n') : text).map((l) => (typeof l === 'string' ? { text: l } : l));
  if (dir === 'stack') lines = lines.flatMap((l) => [...plain(l.text)].map((c) => ({ ...l, text: c === ' ' ? '' : c, size: c === ' ' ? 0.4 : l.size })));
  const lead = o.lead ?? dflt.lead ?? (dir === 'stack' ? 1.3 : face === 'script' ? 1.9 : 1.6);
  const rows = lines.map((l) => {
    const t = caps ? l.text.toUpperCase() : l.text, fc = l.face ?? face, tr = l.track ?? o.track ?? dflt.track ?? (fc === 'script' ? 0 : 0.02);
    return { l, t, fc, tr, k: l.size ?? 1, run: setLine(fc, t, tr, level) };
  });
  let y = 0, top = -Infinity, bot = Infinity;
  const base = rows.map((r, i) => {
    if (i) y -= r.k * lead + (r.l.gap ?? 0);
    if (r.run.glyphs.length) { top = Math.max(top, y + r.k); bot = Math.min(bot, y); }
    return y;
  });
  if (top < bot) { top = 1; bot = 0; }
  let cap = most;
  if (H) cap = Math.min(cap, H / (top - bot));
  if (W) for (const r of rows) { const w = (r.run.x1 - r.run.x0) * r.k * sx; if (w > 0) cap = Math.min(cap, W / w); }
  const mid = ((top + bot) / 2) * cap;
  const B: Block = { glyphs: [], words: [], x0: Infinity, x1: -Infinity, y0: bot * cap - mid, y1: top * cap - mid, cap, turn: dir === 'up' ? 1 : dir === 'down' ? -1 : 0, text: rows.map((r) => r.t) };
  rows.forEach((r, i) => {
    let run = r.run;
    if (!run.glyphs.length) return;
    const s = cap * r.k, kx = s * sx;
    if ((o.justify ?? dflt.justify) && W && run.glyphs.length > 1) {
      const gaps = [...plain(r.t)].length - 1;
      run = setLine(r.fc, r.t, r.tr + (W / kx - (run.x1 - run.x0)) / gaps, level);
    }
    const w = (run.x1 - run.x0) * kx, left = align === 'left' ? 0 : align === 'right' ? -w : -w / 2, ox = left - run.x0 * kx, oy = base[i] * cap - mid;
    B.x0 = Math.min(B.x0, left); B.x1 = Math.max(B.x1, left + w);
    let word: Block['words'][number] | undefined;
    for (const { g, x, i: n, brk } of run.glyphs) {
      const gx = ox + x * kx;
      B.glyphs.push({ g, x: gx, y: oy, sx: kx, sy: s, line: i, i: n, color: r.l.color });
      const a = gx + g.x0 * kx, b = gx + g.x1 * kx;
      if (!word || brk) B.words.push((word = { x0: a, x1: b, y0: oy, y1: oy + s, line: i }));
      word.x1 = Math.max(word.x1, b);
    }
  });
  if (!B.glyphs.length) B.x0 = B.x1 = 0;
  return B;
}

export function extent(B: Block) {
  if (!B.turn) return { x0: B.x0, x1: B.x1, y0: B.y0, y1: B.y1 };
  return B.turn > 0 ? { x0: -B.y1, x1: -B.y0, y0: B.x0, y1: B.x1 } : { x0: B.y0, x1: B.y1, y0: -B.x1, y1: -B.x0 };
}
