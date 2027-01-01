
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Sheet, repack } from './lmperf/landmarks-sheet.ts';
import type { SignQuad, SignSpec } from './kit.ts';

type N = any;
const T: N = TSL;

const FONT = { serif: '600 {s}px Georgia, "Times New Roman", serif', sans: '500 {s}px "Helvetica Neue", Arial, sans-serif', bold: '800 {s}px "Arial Black", Impact, Arial, sans-serif', italic: 'italic 800 {s}px "Arial Black", Arial, sans-serif' };
const fontOf = (f: SignSpec['font'], px: number) => FONT[f ?? 'serif'].replace('{s}', String(px));

export const RAMP = 5;
const GUTTER = 8;
const COARSEST = 16;
const ANISO = 8;
const SIZES = [72, 56, 44, 32, 20];
const DENSITY = 240;

export interface Layout { lines: string[]; w: number; h: number; size: number }

export function layout(text: string, aspect: number, measure: (line: string, px: number) => number): Layout {
  const lines = text.split('\n');
  let h = Math.min(200, 56 * lines.length), w = Math.round(h * aspect);
  if (w > 800) { w = 800; h = Math.max(20, Math.round(w / aspect)); }
  h = Math.round(h); w = Math.max(w, 16);
  let size = Math.floor((h / lines.length) * 0.78);
  const widest = Math.max(...lines.map((l) => measure(l, size)));
  if (widest > w * 0.96) size = Math.floor(size * ((w * 0.96) / widest));
  return { lines, w, h, size: Math.max(1, size) };
}

export function sizeFor(em: number, fill = 0) {
  const want = Math.min(fill > 0.7 ? 32 : fill > 0.45 ? 44 : 72, Math.max(44, em * DENSITY));
  return SIZES.find((s) => s <= want)!;
}

export function field(cover: ArrayLike<number>, w: number, h: number): Uint8Array {
  const n = w * h, t = new Uint16Array(n), o = new Uint8Array(n * 2);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const i = r + x, l = x > 1 ? cover[i - 2] : 0, rr = x < w - 2 ? cover[i + 2] : 0;
      t[i] = l + 4 * (x ? cover[i - 1] : 0) + 6 * cover[i] + 4 * (x < w - 1 ? cover[i + 1] : 0) + rr;
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const v = ((y > 1 ? t[i - 2 * w] : 0) + 4 * (y ? t[i - w] : 0) + 6 * t[i] + 4 * (y < h - 1 ? t[i + w] : 0) + (y < h - 2 ? t[i + 2 * w] : 0)) >> 8;
    const c = cover[i];
    o[i * 2] = c > 200 && v < 150 ? 150 : v;
    o[i * 2 + 1] = c;
  }
  return o;
}

export interface Pen { measure(line: string, font: string): number; draw(l: Layout, font: string, k: number, w: number, h: number): Uint8Array }

export function canvasPen(): Pen {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  return {
    measure(line, font) { g.font = font; return g.measureText(line).width; },
    draw(l, font, k, w, h) {
      if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
      const lh = (l.h * k) / l.lines.length;
      l.lines.forEach((s, i) => g.fillText(s, (l.w * k) / 2, lh * (i + 0.53)));
      const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h);
      for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3];
      return o;
    },
  };
}

interface Span { x: number; w: number }
interface Shelf { y: number; h: number; free: Span[] }
export interface Slot { key: string; x: number; y: number; w: number; h: number; shelf: Shelf; span: number; refs: number; idle: number }

export class SignAtlas {
  readonly size: number;
  readonly sheet: Sheet;
  readonly tex: THREE.DataTexture;
  private pen: Pen;
  private shelves: Shelf[] = [];
  private top = 0;
  private slots = new Map<string, Slot>();
  private clock = 0;
  private most: number;
  private used = 0;
  readonly meshes = new Map<THREE.BufferGeometry, Slot[]>();

  constructor(size = 2048, pen: Pen = canvasPen()) {
    this.size = size; this.pen = pen; this.most = size >= 2048 ? SIZES[0] : 56;
    this.sheet = new Sheet(size);
    const t = (this.tex = this.sheet.tex = new THREE.DataTexture(this.sheet.data, size, this.sheet.rows, THREE.RGFormat, THREE.UnsignedByteType));
    t.name = 'landmarks.signs';
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = ANISO; t.unpackAlignment = 1; t.needsUpdate = true;
  }

  get count() { return this.slots.size; }

  take(s: SignSpec, aspect: number, metres: number): Slot | null {
    const id = `${s.text}|${s.font}|${aspect.toFixed(2)}`;
    const hit = this.slots.get(id);
    if (hit) { if (!hit.refs++) this.used += hit.span * hit.shelf.h; return hit; }
    const l = layout(s.text, aspect, (line, px) => this.pen.measure(line, fontOf(s.font, px)));
    const want = Math.min(this.most, sizeFor((l.size / l.h) * metres, this.used / (this.size * this.size)));
    for (const px of SIZES) {
      if (px > want) continue;
      const k = Math.min(px / l.size, (this.size * 0.75) / l.w, Math.sqrt((this.size * this.size) / 24 / (l.w * l.h)));
      const w = Math.max(4, Math.round(l.w * k)), h = Math.max(4, Math.round(l.h * k));
      const W = w + 2 * GUTTER, H = h + 2 * GUTTER;
      const at = this.place(W, H, this.sheet.rows) ?? this.tidy(W, H) ?? this.place(W, H) ?? this.evict(W, H);
      if (!at) continue;
      const slot: Slot = { key: id, x: at.x + GUTTER, y: at.shelf.y + GUTTER, w, h, shelf: at.shelf, span: at.w, refs: 1, idle: 0 };
      this.write(slot, field(this.pen.draw(l, fontOf(s.font, +(l.size * k).toFixed(2)), k, w, h), w, h));
      this.slots.set(id, slot); this.used += slot.span * slot.shelf.h;
      return slot;
    }
    return null;
  }

  give(s: Slot) { if (--s.refs === 0) { s.idle = ++this.clock; this.used -= s.span * s.shelf.h; } }

  private write(s: Slot, f: Uint8Array) {
    this.sheet.write(s, s.x - GUTTER, s.shelf.y, s.span, s.shelf.h, f, s.w, s.h, GUTTER);
  }

  private place(w: number, h: number, rows = this.size) {
    w = Math.ceil(w / 8) * 8; h = Math.ceil(h / 16) * 16;
    if (w > this.size || h > this.size) return null;
    let best: { shelf: Shelf; i: number } | null = null;
    for (const shelf of this.shelves) {
      if (shelf.h < h || shelf.h > h * 1.5 + 16 || (best && best.shelf.h <= shelf.h)) continue;
      const i = shelf.free.findIndex((q) => q.w >= w);
      if (i >= 0) best = { shelf, i };
    }
    if (!best) {
      if (this.top + h > rows) return null;
      const shelf = { y: this.top, h, free: [{ x: 0, w: this.size }] };
      this.top += h; this.shelves.push(shelf); best = { shelf, i: 0 };
    }
    const q = best.shelf.free[best.i], x = q.x;
    q.x += w; q.w -= w;
    if (!q.w) best.shelf.free.splice(best.i, 1);
    return { shelf: best.shelf, x, w };
  }

  private tidy(w: number, h: number) {
    const live = [...this.slots.values()].filter((s) => s.refs > 0), S = this.size;
    const plan = repack([...live.map((s) => ({ w: s.w + 2 * GUTTER, h: s.h + 2 * GUTTER })), { w, h }], S);
    const grown = this.top + Math.ceil(h / 16) * 16;
    if (!plan || (grown <= S && this.sheet.fitRows(plan.top) >= this.sheet.fitRows(grown))) return null;
    const texels = live.map((s) => this.sheet.read(s, s.x, s.y, s.w, s.h));
    this.sheet.clear(plan.top);
    this.shelves = plan.shelves.map((q) => ({ y: q.y, h: q.h, free: q.x < S ? [{ x: q.x, w: S - q.x }] : [] }));
    this.top = plan.top; this.used = 0;
    this.slots = new Map(live.map((s) => [s.key, s]));
    live.forEach((s, i) => {
      const a = plan.at[i];
      s.shelf = this.shelves[a.shelf]; s.x = a.x + GUTTER; s.y = s.shelf.y + GUTTER; s.span = a.w;
      this.used += s.span * s.shelf.h;
      this.write(s, texels[i]);
    });
    for (const [g, held] of this.meshes) { const uv = g.attributes.uv as THREE.BufferAttribute; held.forEach((s, i) => uv.array.set(corners(s, S), i * 8)); uv.needsUpdate = true; }
    const a = plan.at[live.length];
    return { shelf: this.shelves[a.shelf], x: a.x, w: a.w };
  }

  private evict(w: number, h: number) {
    const idle = [...this.slots.values()].filter((s) => s.refs === 0).sort((a, b) => a.idle - b.idle);
    for (const s of idle) {
      this.slots.delete(s.key); this.sheet.forget(s);
      const F = s.shelf.free;
      F.push({ x: s.x - GUTTER, w: s.span }); F.sort((a, b) => a.x - b.x);
      for (let i = F.length - 1; i > 0; i--) if (F[i - 1].x + F[i - 1].w === F[i].x) { F[i - 1].w += F[i].w; F.splice(i, 1); }
      while (this.shelves.length && this.shelves[this.shelves.length - 1].free[0]?.w === this.size) this.top = this.shelves.pop()!.y;
      const at = this.place(w, h);
      if (at) return at;
    }
    return null;
  }
}

export function signNodes(atlas: SignAtlas): { color: N; rgb: N } {
  const S = atlas.size, st: N = T.uv();
  let dx: N = T.dFdx(st).toVar(), dy: N = T.dFdy(st).toVar();
  const a = T.length(dx).mul(S).toVar(), b = T.length(dy).mul(S).toVar();
  const long = T.max(T.max(a, b), 1e-4).toVar(), tap = T.max(T.min(a, b), long.div(ANISO)).toVar();
  const fit = T.min(T.float(COARSEST).div(long), 1).toVar();
  dx = dx.mul(fit); dy = dy.mul(fit);
  const on = (v: N) => atlas.sheet.fit(v);
  const t = T.texture(atlas.tex, on(st)).grad(on(dx), on(dy)).toVar();
  const edge = t.x.sub(0.5).mul(RAMP).div(T.max(tap, 0.05)).add(0.5).clamp(0, 1);
  const ink = T.mix(edge, t.y.mul(1.25).min(1), T.smoothstep(0.8, 2, tap)).toVar();
  const fg: N = T.attribute('ink', 'vec3'), bg: N = T.attribute('back', 'vec4');
  const rgb = T.mix(fg, T.mix(bg.rgb, fg, ink), bg.w).toVar();
  return { rgb, color: T.vec4(rgb, T.max(ink, bg.w)) };
}

const corners = (s: Slot, S: number) => { const u0 = s.x / S, u1 = (s.x + s.w) / S, v1 = s.y / S, v0 = (s.y + s.h) / S; return [u0, v0, u1, v0, u1, v1, u0, v1]; };

const lin = (c: number) => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; };

export function signMesh(signs: SignQuad[], atlas: SignAtlas) {
  const pos: number[] = [], uvs: number[] = [], glow: number[] = [], ink: number[] = [], back: number[] = [], idx: number[] = [], held: Slot[] = [];
  const S = atlas.size;
  for (const s of signs) {
    if (!Number.isFinite(s.aspect) || s.aspect <= 0) continue;
    const [p, , , q] = s.p;
    let slot: Slot | null;
    try { slot = atlas.take(s.spec, s.aspect, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); } catch (e) { for (const h of held) atlas.give(h); throw e; }
    if (!slot) continue;
    held.push(slot);
    const o = pos.length / 3, fg = lin(s.spec.fg ?? 0x2a2622), bg = s.spec.bg != null ? [...lin(s.spec.bg), 1] : [0, 0, 0, 0];
    for (const v of s.p) { pos.push(...v); glow.push(s.spec.glow ?? 0); ink.push(...fg); back.push(...bg); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  for (const s of held) uvs.push(...corners(s, S));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
  g.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3));
  g.setAttribute('back', new THREE.Float32BufferAttribute(back, 4));
  g.setIndex(idx); g.computeVertexNormals();
  if (held.length) atlas.meshes.set(g, held);
  g.addEventListener('dispose', () => { atlas.meshes.delete(g); for (const s of held.splice(0)) atlas.give(s); });
  return g;
}
