
import type { Item } from '../furnish.ts';
import { fixture, type Fixture } from '../gen/brands-fixtures.ts';
import type { Side } from '../looks/site.ts';
import type { Stage } from '../looks/stage.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import { KITS, type Kit } from './rule-office-kit.ts';
import { paintLong, paintMain } from './rule-office-paint.ts';
import type { Work } from './rule-office-work.ts';
import { art, type Art } from './rule-workshop-art.ts';
import { cell, type Family } from './stock-atlas.ts';
import { carcass, hangers, lamp, legs, showcase } from './stock-draw.ts';
import { flowers, folds, isLine, plant, shelve, type Line } from './stock-goods.ts';
import { INK, Pen, STEEL, isWood, mixc } from './stock-pen.ts';
import { goodsSheet } from './swap-goods-art.ts';
import { dress, type Trade as Bench } from './swap-goods-bench.ts';
import { Pen as Goods } from './swap-goods-pen.ts';
import { drawMarks, type Chart } from './tpl-c-draw.ts';
import { SIGNS, drawSign, type Sign } from './tpl-civic-signs.ts';
import { picture, type Picture } from './tpl-f-art.ts';
import { Brush, drawShape, fills, shapeSrc, spread, type Shape, type Spread } from './tpl-f-shapes.ts';
import { OUTFITS, type Outfit, type Trade } from './wide-tradeoffice-kit.ts';
import { PAINTS, type Paint } from './wide-tradeoffice-paint.ts';

export const TAG = 'tradeoffice|';
type Size = [number, number, number];
const BRASS = 0xb89450, PAPER = 0xeeeae0;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const hex = (c: number) => c.toString(16).padStart(6, '0');


const FLOOR: Record<string, [number, number, number, number?, number?]> = {
  model: [1.3, 0.85, 0.8, 1.2], brochurerack: [0.95, 1.6, 0.36], pigeon: [1.1, 1.85, 0.4], credenza: [1.3, 0.82, 0.46, 1.3],
  hymnal: [1.0, 1.9, 0.36], medcab: [1.0, 1.9, 0.44], frames: [1.2, 1.9, 0.3], gymrack: [1.2, 1.0, 0.5], towels: [1.0, 1.7, 0.42],
  archive: [1.1, 1.9, 0.44], lockers: [1.0, 1.9, 0.46], radios: [1.1, 0.9, 0.5, 1.4], turnout: [1.2, 1.9, 0.5], safe: [0.8, 1.15, 0.62, 0, 1],
  trophies: [1.2, 2.0, 0.46], donations: [1.1, 1.85, 0.45], rack: [1.1, 1.9, 0.44], pantry: [1.1, 1.9, 0.45], gauges: [1.0, 1.9, 0.4, 0, 1],
  plans: [1.5, 0.9, 0.85, 1.1], seedlings: [1.2, 0.85, 0.6, 1.25], garments: [1.2, 1.65, 0.55], cutting: [1.6, 0.9, 0.85, 1.05],
  jewelcase: [1.1, 1.0, 0.55], samples: [1.2, 1.85, 0.3], guitars: [1.1, 1.6, 0.35], kegs: [0.92, 0.62, 0.46, 0, 1],
  keywall: [1.2, 1.9, 0.36], bench: [1.6, 0.88, 0.8, 1.3],
  bikerack: [1.8, 1.9, 0.4, 0, 1], wheels: [1.1, 1.9, 0.4], reels: [1.2, 1.7, 0.5], lumber: [1.2, 1.7, 0.48], plotter: [1.3, 1.15, 0.6],
  tack: [1.4, 1.8, 0.5, 0, 1], vestments: [1.3, 1.95, 0.55], console: [1.6, 0.78, 0.7, 1.26],
};
export const MODELS: Record<string, [string, string]> = {
  tools: ['custom', 'util_tool_cabinet'], flat: ['cabinet', 'util_flat_file'], parcels: ['custom', 'hd_clutter_shop_stock_boxes'],
  cart: ['custom', 'util_book_cart'], cubbies: ['custom', 'util_cubbies'], toys: ['custom', 'util_toy_shelf'],
};

const item = (src: string, [w, h, d]: Size, y = 0, solid = true, tint = 0): Item => ({ kind: 'custom', src: TAG + src, x: 0, z: 0, y, yaw: 0, w, h, d, solid, tint, room: 0 });

export function fitting(name: string, trade: Trade, line: Line, tint: number, width?: number): Item | null {
  const [piece, detail = ''] = name === 'goods' ? ['rack', line] : name.split(':');
  const s = FLOOR[piece];
  if (!s) return null;
  const [w, h, d, , fixed] = s;
  const W = width === undefined || fixed ? w : Math.round(Math.min(w * 1.3, Math.max(w * 0.75, width)) * 20) / 20;
  return item(`${piece}|${trade}|${detail}`, [W, h, d], 0, true, tint);
}
export const reach = (it: Item) => (it.src?.startsWith(TAG) ? FLOOR[it.src.split('|')[1]]?.[3] || it.h : it.h);
export const known = (name: string) => (name.startsWith('m:') ? name.slice(2) in MODELS : !!fitting(name, 'shop', 'general', 0));

const TALL: Record<string, [number, number]> = {
  cross: [0.5, 0.78], diplomas: [1.25, 0.4], flag: [1.1, 0.6], keys: [0.84, 0.63], brochures: [0.9, 0.68],
  'f:hymns': [0.54, 0.72], 'f:banner': [0.48, 1.2], 'f:jersey': [0.8, 0.91], 'f:honors': [1.3, 0.87], 'f:pennant': [1.1, 0.5],
};
export const knownWall = (name: string) => name in TALL || name in PAINTS || (name.startsWith('s:') ? name.slice(2) in SIGNS : /^[cr]:/.test(name));

export function wallPiece(name: string, trade: Trade, k = 1, tint = 0): Item {
  let [w, h] = TALL[name] ?? (name.startsWith('c:') ? [1.0, 0.75] : [1.05, 0.7]);
  if (name.startsWith('s:')) { const [a, b] = SIGNS[name.slice(2) as Sign]; const m = (a > b ? 1.1 : 0.9) / Math.max(a, b); w = a * m; h = b * m; }
  else if (!TALL[name] && name in PAINTS) { const [a, b] = PAINTS[name as Paint]; w = 1.05; h = (1.05 * b) / a; }
  w *= k; h *= k;
  return item(`wall|${trade}|${name}`, [w, h, 0.04], Math.max(1.1, 1.62 - h / 2), false, tint);
}
export const kitOf = (trade: Trade, work?: string): Kit => { const m = OUTFITS[trade].main; return typeof m !== 'string' ? m : KITS[(work && KITS[work as Work] ? work : m) as Work]; };
export const mainPiece = (trade: Trade, work: Work, w: number): Item => { const h = (w * 2) / 3; return item(`main|${trade}|${work}`, [w, h, 0.04], Math.max(1.12, 1.62 - h / 2), false); };
export const longPiece = (trade: Trade, work: Work, o: Item): Item => ({ ...item(`long|${trade}|${work}`, [o.w, o.h, 0.04], o.y, false), x: o.x, z: o.z, yaw: o.yaw, room: o.room });


const charts = new WeakMap<object, Map<string, UV>>();
const PROBE = { w: { a: [0, 0], dx: 1, dz: 0 }, n: [0, 1], off: 0, len: 1, at: () => [0, 0] } as unknown as Side;
export function chart(st: Pick<Stage, 'atlas'>, c: Chart): UV | null {
  let m = charts.get(st.atlas);
  if (!m) charts.set(st.atlas, (m = new Map()));
  const had = m.get(c);
  if (had) return had;
  let uv: UV | null = null;
  const atlas = { add: (k: string, w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => (uv = st.atlas.add(k, w, h, f)) };
  drawMarks({ ...st, M: new Mesher(), atlas } as unknown as Stage, [{ s: PROBE, t: 0, y: 0, w: 1, h: 1, chart: c, ink: 0, off: 0 }]);
  if (uv) m.set(c, uv);
  return uv;
}
function paint(st: Stage, k: Paint, tone: number): UV {
  const [w, h, f] = PAINTS[k] as [number, number, (g: CanvasRenderingContext2D, t: number) => void], s = st.low ? 0.5 : 1;
  return st.atlas.add(`tradeoffice|${k}|${tone}`, Math.round(w * s), Math.round(h * s), (g) => { g.scale(s, s); f(g, tone); });
}
function sign(st: Stage, k: Sign): UV {
  const [w, h] = SIGNS[k], s = st.low ? 0.5 : 1;
  return st.atlas.add(`tradeoffice|s|${k}`, Math.round(w * s), Math.round(h * s), (g) => { g.scale(s, s); drawSign(g, w, h, k); });
}
function notes(st: Stage, trade: Trade, work: string, long: boolean): UV {
  const [w, h] = long ? [720, 250] : [480, 320], s = st.low ? 0.5 : 0.85, key = `${long ? 'long' : 'main'}:${trade}:${work}`;
  return st.atlas.add(`tradeoffice|${key}`, Math.round(w * s), Math.round(h * s), (g) => { g.scale(s, s); (long ? paintLong : paintMain)(g, kitOf(trade, work), key); });
}
const scaleOf = (st: Stage) => (st.low ? 0.5 : 1);
const eager = new WeakMap<object, Pick<Stage['atlas'], 'add'>>();
function atOnce(atlas: Stage['atlas']) {
  let a = eager.get(atlas);
  if (!a) eager.set(atlas, (a = { add: (k, w, h, draw) => atlas.add(`C|${k}`, w, h, draw) }));
  return a;
}

function pictureOf(st: Stage, name: string, tone: number, v: number): UV | null {
  const k = name.slice(2);
  if (name.startsWith('c:')) return chart(st, k as Chart);
  if (name.startsWith('s:')) return sign(st, k as Sign);
  if (name.startsWith('r:')) return art(st.atlas, k as Art, v % 2, scaleOf(st));
  if (name.startsWith('f:')) return picture(st.atlas, (k === 'hymns' ? { k } : { k, i: v % 3 }) as Picture, 7, st.low);
  return paint(st, name as Paint, tone);
}


class Hand extends Pen {
  st: Stage; O: Outfit; trade: Trade; w: number; h: number; d: number; v: number; hw: number; hd: number;
  private goods?: Goods;
  constructor(st: Stage, it: Item, trade: Trade) {
    super(new Mesher(), !st.low, (Math.abs(it.tint) % 12) + 2);
    this.st = st; this.trade = trade; this.O = OUTFITS[trade]; this.w = it.w; this.h = it.h; this.d = it.d; this.hw = it.w / 2; this.hd = it.d / 2; this.v = Math.abs(it.tint) % 12;
  }
  get G() { return (this.goods ??= new Goods(this.M, this.fine, goodsSheet(atOnce(this.st.atlas), scaleOf(this.st)), this.v + 3)); }
  cupboard(h: number, c = this.O.wood, top = isWood(c) ? shade(c, 1.12) : 0x9a9c9a) {
    const { w, d, hd } = this, n = Math.max(1, Math.round(w / 0.5)), s = (w - 0.08) / n, z = -hd + 0.04, m: Mat = isWood(c) ? 'wood' : 'paint';
    this.box(INK, 0, 0, 0.02, w - 0.06, 0.08, d - 0.1);
    this.wood(c, 0, 0.08, 0.01, w - 0.03, h - 0.12, d - 0.06);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.08);
      this.plain(shade(c, 0.84), x, 0.13, z - 0.003, s - 0.04, h - 0.22, m);
      this.box(isWood(c) ? BRASS : STEEL, x + (n > 1 ? (i % 2 ? -1 : 1) : 1) * (s / 2 - 0.07), h - 0.3, z - 0.012, 0.018, 0.12, 0.02, 'metal');
    }
    this.box(top, 0, h - 0.04, 0, w, 0.04, d, isWood(top) ? 'wood' : 'gloss');
  }
  table(h: number, c: number, top: number) {
    const { w, d } = this;
    legs(this, c, w - 0.08, d - 0.08, h - 0.05, 0.06);
    this.wood(top, 0, h - 0.05, 0, w, 0.05, d);
    this.wood(shade(c, 0.95), 0, 0.2, 0, w - 0.14, 0.03, d - 0.14);
  }
  steel(rows: number, c = 0x6e747a) {
    const { w, h, d, hw, hd } = this, step = (h - 0.12) / rows, ys: number[] = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.box(c, a * (hw - 0.02), 0, b * (hd - 0.02), 0.04, h, 0.04, 'metal');
    for (let i = 0; i <= rows; i++) { const y = 0.12 + i * step; this.box(shade(c, 1.2), 0, y - 0.03, 0, w, 0.03, d, 'metal'); if (i < rows) ys.push(y); }
    return { ys, step: step - 0.04 };
  }
  shelves(rows: number, base = 0.1, c = this.O.wood) { return carcass(this, c, this.w, this.h, this.d, this.hd, rows, base); }
  books(y: number, room: number, k: number, tint = 0xffffff, f: Family = 'books') {
    const W = this.w - 0.1, H = Math.min(room - 0.03, 0.28), n = Math.max(1, Math.round(W / (H * 2.6))), D = this.d - 0.12;
    this.box(0x3a302a, 0, y, 0.02, W, H * 0.72, D - 0.02);
    for (let i = 0; i < n; i++) this.pic(cell(f, k + i), span(i, n, W), y, 0.02 - D / 2 - 0.002, W / n, H, tint);
  }
  cartons(y: number, room: number, k: number, f: Family = 'carton') {
    const W = this.w - 0.1, n = Math.max(1, Math.round(W / 0.4)), s = W / n;
    for (let i = 0; i < n; i++) if (this.r(i, k) > 0.12) this.pack(cell(f, k + i), span(i, n, W), y, 0, s - 0.04, Math.min(room - 0.04, 0.24 + this.r(i, k + 9) * 0.08), this.d - 0.08, { back: true });
  }
  fileBox(x: number, y: number, z: number, w: number, h: number, d: number) {
    this.box(0xdcd8cc, x, y, z, w, h, d);
    this.pic(paint(this.st, 'files', this.O.tone), x, y, z - d / 2 - 0.003, w, h, 0xffffff, 'sign', 0.85, 1);
  }
  fileRow(y: number, room: number, k: number) {
    const W = this.w - 0.1, n = Math.max(1, Math.round(W / 0.36)), s = W / n;
    for (let i = 0; i < n; i++) if (this.r(i, k) > 0.15) this.fileBox(span(i, n, W), y, 0, s - 0.04, Math.min(room - 0.04, 0.26), this.d - 0.08);
  }
  binders(y: number, room: number, k: number, cols: number[]) {
    const W = this.w - 0.1, n = Math.max(3, Math.floor(W / 0.075)), s = W / n, H = Math.min(room - 0.03, 0.29), D = this.d - 0.12;
    for (let i = 0; i < n; i++) {
      if (this.r(Math.floor(i / 3), k) < 0.12) continue;
      const x = span(i, n, W), c = cols[(Math.floor(i / 4) + k) % cols.length];
      this.box(shade(c, 0.92 + (i % 3) * 0.06), x, y, 0.01, s - 0.006, H, D);
      if (this.fine) this.plain(PAPER, x, y + H * 0.45, 0.01 - D / 2 - 0.003, s * 0.6, H * 0.35);
    }
  }
  stack(x: number, y: number, z: number, n = 3) {
    for (let i = 0; i < n; i++) this.box([0x6a2a26, 0x2a3e5a, 0x3a4e38, 0x8a6a40][(i + this.v) % 4], x + (i % 2) * 0.015, y + i * 0.04, z, 0.26 - i * 0.02, 0.04, 0.2);
  }
  borrow(fix: string) { fixture(this.M, { kind: 'shelf', w: this.w, h: this.h, d: this.d, tint: this.v, fix, x: 0, y: 0, z: 0, yaw: 0, solid: true, room: 0 } as Fixture, this.st.atlas, this.fine, scaleOf(this.st)); }
  shape(s: Shape) {
    const it = { src: shapeSrc(s), x: 0, y: 0, z: 0, yaw: 0, w: this.w, h: this.h, d: this.d, tint: this.v } as Item;
    fills.set(it, { s: 'sports', i: this.v, c: this.O.tone });
    drawShape({ ...this.st, M: this.M }, it);
  }
  hoop(x: number, y: number, z: number, r: number, c = 0x1e1e20, t = 0.035, spoked = true) {
    const n = this.fine ? (spoked ? 20 : 12) : 10, at = (k: number): [number, number, number] => [x + Math.cos((k / n) * 2 * Math.PI) * r, y + Math.sin((k / n) * 2 * Math.PI) * r, z];
    for (let k = 0; k < n; k++) this.rod(c, at(k), at(k + 1), t, 'paint');
    if (!spoked) return;
    for (let k = 0; k < n; k += this.fine ? 2 : 3) this.rod(0xa8acb0, [x, y, z], at(k), 0.008);
    this.box(0x6a6e74, x, y - 0.03, z, 0.06, 0.06, 0.08, 'metal');
  }
  bike(x: number, y: number, z: number, c: number) {
    const P = (u: number, v: number, o = 0): [number, number, number] => [x + u, y + v, z + o];
    this.hoop(x - 0.5, y, z, 0.33); this.hoop(x + 0.5, y, z, 0.33);
    const rear = P(-0.5, 0), crank = P(-0.08, -0.03), seat = P(-0.2, 0.42), head = P(0.32, 0.46), low = P(0.36, 0.32), front = P(0.5, 0);
    for (const [a, b] of [[rear, crank], [rear, seat], [crank, seat], [seat, head], [crank, low], [low, front], [low, head]]) this.rod(c, a, b, 0.035, 'gloss');
    this.rod(INK, seat, P(-0.23, 0.52), 0.025); this.M.soft('paint', INK, x - 0.24, y + 0.51, z, 0.24, 0.05, 0.13, 0.02);
    this.rod(INK, head, P(0.3, 0.56), 0.025); this.rod(INK, P(0.32, 0.56, -0.2), P(0.32, 0.56, 0.12), 0.025);
    this.G.at(x - 0.08, z, Math.PI / 2, () => this.G.roll(0x8a8e92, 0, y - 0.03, 0, 0.09, 0.03, 10));
  }
  lay(k: Spread, y: number, w = this.w - 0.1, d = this.d - 0.1) {
    const m = new Mesher();
    spread(new Brush({ ...this.st, M: m }, this.v + 9), k, w, d, this.v);
    this.M.place(0, y, 0).add(m); this.M.place();
  }
  lie(uv: UV | null, x: number, y: number, z: number, w: number, d: number) { if (uv) this.flat(uv, x, y, z, w, d, 0xffffff, 'sign'); }
}

const FILES = [0x2a3e5a, 0x3a3c40, 0x6a2a26, 0x2e4a3a, 0x8a8478];

const DRAW: Record<string, (H: Hand, detail: string) => void> = {
  model(H) {
    const { w, h, d } = H;
    H.table(h, 0x5a4636, 0xe4e0d8);
    H.stack(-w * 0.2, 0.23, 0); H.stack(w * 0.22, 0.23, 0.05, 2);
    H.box(0x8a9a78, 0, h, 0, w - 0.2, 0.02, d - 0.18);
    H.box(0xa8a8a2, 0, h + 0.02, -d * 0.26, w - 0.22, 0.004, 0.1);
    const block = (x: number, z: number, bw: number, bh: number, bd: number, c: number) => {
      H.box(c, x, h + 0.02, z, bw, bh, bd);
      for (let y = 0.05; y < bh - 0.03; y += 0.06) H.box(0x6a7884, x, h + 0.02 + y, z, bw + 0.004, 0.025, bd + 0.004);
    };
    block(-w * 0.12, 0.08, w * 0.42, 0.22, d * 0.28, 0xece6da); block(w * 0.2, 0.04, w * 0.2, 0.32, d * 0.4, 0xc8a088);
    for (let i = 0; i < 6; i++) H.ball(0x5a7a4a, span(i, 6, w - 0.3), h + 0.06, -d * 0.14, 0.03, 0.035, 0.03, 'paint', 6);
  },
  brochurerack(H) {
    const { w, h, hd } = H, base = 0.7;
    H.cupboard(base);
    H.wood(shade(H.O.wood, 0.8), 0, base, hd - 0.02, w, h - base, 0.04);
    const n = Math.max(3, Math.round(w / 0.2)), s = (w - 0.08) / n;
    for (let j = 0; j < 3; j++) {
      const y = base + 0.06 + j * 0.28;
      for (let i = 0; i < n; i++) if (H.r(i, j) > 0.1) H.lean(cell(j === 1 ? 'novel' : 'greet', H.v * 3 + i + j * 5), span(i, n, w - 0.08), y, hd - 0.12, s - 0.03, 0.23, 0.07);
      H.box(0x8a8e92, 0, y - 0.015, hd - 0.09, w - 0.04, 0.015, 0.1, 'metal');
      H.box(0x8a8e92, 0, y, hd - 0.135, w - 0.04, 0.06, 0.012, 'metal');
    }
  },
  pigeon(H) {
    const { w, h, d, hd } = H, base = 0.85, c = H.O.wood;
    H.cupboard(base);
    const D = d - 0.08, { ys, step } = carcass(H, c, w, h, D, hd, 4, base), n = Math.max(3, Math.round(w / 0.26)), s = (w - 0.08) / n;
    for (let i = 1; i < n; i++) H.wood(c, -w / 2 + 0.04 + i * s, base, hd - D / 2, 0.018, h - base - 0.04, D - 0.04);
    ys.forEach((y, j) => {
      for (let i = 0; i < n; i++) {
        const q = H.r(i, j + 3), x = span(i, n, w - 0.08), z = hd - D / 2;
        if (q < 0.15) continue;
        if (q < 0.65) H.box(q < 0.4 ? 0xd4bc8a : PAPER, x, y, z, s - 0.06, 0.03 + q * 0.12, D - 0.1);
        else for (let k = 0; k < 3; k++) H.box([H.O.tone, 0xd4bc8a, 0x8a3a30, 0x3a5a7a][(k + i + j) % 4], x + (k - 1) * 0.06, y, z, 0.045, step - 0.03, D - 0.1);
      }
    });
  },
  credenza(H) {
    const { w, h } = H;
    H.cupboard(h);
    if (H.trade === 'church' || H.trade === 'sacristy' || H.trade === 'jewish' || H.trade === 'faith') { H.lay('altar', h, w); return; }
    if (H.trade === 'muslim' || H.trade === 'ward') { flowers(H, -w * 0.3, h, 0, 0.42, H.v, true); H.stack(w * 0.18, h, 0); return; }
    lamp(H, -w * 0.32, h, 0.02, H.v % 2 ? 1 : 3);
    H.stack(w * 0.02, h, 0);
    plant(H, w * 0.32, h, 0, 0.4, H.v);
  },
  hymnal(H) {
    const { ys, step } = H.shelves(5);
    const cols = H.trade === 'church' || H.trade === 'ward' ? [0x6a2428, 0x24365a, 0x2e4a34] : [0x24365a, 0x2e4a34, 0x5a3a24];
    ys.forEach((y, j) => {
      if (j === 0) H.fileRow(y, step, j);
      else if (j === 2) H.binders(y, step * 0.85, j, cols);
      else H.books(y, step, H.v + j, 0xd8c8b8);
    });
  },
  medcab(H) {
    const { w, h, d, hd } = H, base = 0.85;
    H.cupboard(base, 0xd8dcd8, 0x8a9aa4);
    const D = d - 0.1, { ys, step } = carcass(H, 0xd4d8d6, w, h, D, hd, 3, base);
    ys.forEach((y, i) => {
      if (i === 0 && H.trade !== 'vet') H.binders(y, step, i + H.v, [0xd8c8a0, 0x5a8aa8, 0xc87a6a, 0x7aa888]);
      else shelve(H, i === 0 ? 'pets' : 'rx', H.v * 7 + i, w - 0.12, y, hd - D + 0.02, D - 0.06, step);
    });
    H.box(0xd4d8d6, 0, base, hd - D + 0.01, 0.03, h - base, 0.02);
  },
  frames(H) { H.borrow(`framewall~frames~${hex(H.O.wood)}`); },
  gymrack(H) {
    const { w, d, hw } = H, n = Math.max(3, Math.floor((w - 0.1) / 0.26));
    for (const s of [-1, 1]) H.box(0x2e3034, s * (hw - 0.03), 0, 0, 0.05, 0.85, d - 0.1, 'metal');
    for (const y of [0.35, 0.75]) H.box(0x3a3c40, 0, y, 0, w - 0.06, 0.04, d - 0.14, 'metal');
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.12), r = 0.05 + i * 0.008;
      H.G.at(x, 0, Math.PI / 2, () => { H.G.roll(STEEL, 0, 0.39 + r, 0, 0.015, 0.24, 6); for (const e of [-1, 1]) H.G.roll(0x26282a, e * 0.1, 0.39 + r, 0, r, 0.07, 6); });
      if (H.trade === 'coach') H.ball(0xc8642a, x, 0.79 + 0.11, 0, 0.11, 0.11, 0.11, 'paint', 10);
      else H.ball([0x3e5a7a, 0x8a3e36, 0x4a6a54, 0x4a4a4e][(i + H.v) % 4], x, 0.79 + 0.09, 0, 0.09, 0.09, 0.09, 'paint', 10);
    }
    H.G.roll(H.trade === 'coach' ? 0xd8602a : 0x5a4a8a, -w * 0.2, 0.08, 0, 0.08, w * 0.45, 10);
    H.G.roll(0x3a7a8a, w * 0.22, 0.08, 0.05, 0.08, w * 0.4, 10);
  },
  towels(H) {
    const { ys, step } = H.shelves(4), n = Math.max(2, Math.round(H.w / 0.42)), s = (H.w - 0.1) / n;
    ys.forEach((y, j) => {
      if (j === 2 && H.trade === 'salon') { shelve(H, 'beauty', H.v, H.w - 0.12, y, -H.hd + 0.02, H.d - 0.06, step); return; }
      for (let i = 0; i < n; i++) {
        const c = (i + j) % 3 ? 0xf0eee8 : mixc(H.O.tone, 0xffffff, 0.45), L = 3 + ((i + j + H.v) % 2);
        for (let k = 0; k < L; k++) H.pack(cell('knit'), span(i, n, H.w - 0.1) + (k % 2) * 0.008, y + k * 0.055, 0, s - 0.06, 0.052, H.d - 0.12, { c: shade(c, 0.94 + (k % 2) * 0.06) });
      }
    });
  },
  archive(H) {
    const { ys, step } = isWood(H.O.wood) ? H.shelves(5) : H.steel(5);
    ys.forEach((y, j) => (j === 2 || j === 3 ? H.binders(y, step, j + H.v, FILES) : H.fileRow(y, step, j)));
  },
  lockers(H) {
    const { w, h, d, hd } = H, n = Math.max(2, Math.round(w / 0.34)), s = w / n, c = mixc(H.O.tone, 0x8a8e92, 0.45);
    H.box(INK, 0, 0, 0.02, w - 0.02, 0.1, d - 0.04);
    H.box(shade(c, 0.8), 0, 0.1, 0, w, h - 0.1, d);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w), z = -hd - 0.003;
      H.plain(c, x, 0.13, z, s - 0.03, h - 0.16);
      for (let k = 0; k < 4; k++) { H.plain(0x24262a, x, h - 0.3 + k * 0.04, z - 0.003, s * 0.5, 0.015); H.plain(0x24262a, x, 0.25 + k * 0.04, z - 0.003, s * 0.5, 0.015); }
      H.box(STEEL, x - s * 0.3, 0.95, z - 0.01, 0.025, 0.12, 0.02, 'metal');
      H.plain(PAPER, x, h - 0.42, z - 0.003, 0.1, 0.05);
    }
  },
  radios(H) {
    const { w, h, hd } = H;
    H.cupboard(h, 0x5a6068, 0x3a3c40);
    const n = Math.max(3, Math.floor(w / 2 / 0.1)), x0 = -w * 0.22;
    H.box(INK, x0, h, 0, n * 0.1 + 0.04, 0.06, 0.16);
    for (let i = 0; i < n; i++) {
      if ((i + H.v) % 5 === 4) continue;
      const x = x0 + span(i, n, n * 0.1);
      H.box(0x1e2024, x, h + 0.04, 0, 0.06, 0.16, 0.04); H.box(0x1e2024, x + 0.015, h + 0.2, 0, 0.012, 0.12, 0.012);
      H.plain(0x3aa050, x, h + 0.02, -0.083, 0.02, 0.015, 'glow');
    }
    const mx = w * 0.24, mw = Math.min(0.5, w * 0.44);
    H.box(INK, mx, h, hd - 0.18, 0.18, 0.02, 0.14); H.box(INK, mx, h, hd - 0.16, 0.04, 0.14, 0.03);
    H.box(0x141416, mx, h + 0.12, hd - 0.18, mw, mw * 0.64, 0.03, 'gloss');
    H.glow(cell('laptop', H.v), mx, h + 0.135, hd - 0.198, mw - 0.03, mw * 0.64 - 0.03, 0.7);
  },
  turnout(H) {
    const { w, h, d, hd } = H, c = 0x6a2a24, n = Math.max(2, Math.round(w / 0.6)), s = w / n;
    H.box(shade(c, 0.7), 0, 0, hd - 0.015, w, h, 0.03);
    for (let i = 0; i <= n; i++) H.box(c, -w / 2 + 0.015 + (i * (w - 0.03)) / n, 0, 0, 0.03, h, d);
    for (const y of [0.4, 1.55, h - 0.03]) H.box(c, 0, y, 0, w, 0.03, d);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w), tan = 0xa88a50;
      const cw = Math.min(0.36, s - 0.24);
      H.M.soft('fabric', tan, x, 0.74, 0.02, cw, 0.7, 0.2, 0.05);
      for (const e of [-1, 1]) { H.M.soft('fabric', shade(tan, 0.9), x + e * (cw / 2 + 0.04), 0.86, 0.02, 0.1, 0.54, 0.16, 0.04); H.box(0xc8c048, x + e * (cw / 2 + 0.04), 0.94, 0.02, 0.105, 0.04, 0.165); }
      for (const y of [0.82, 1.14]) H.box(0xc8c048, x, y, 0.02, cw + 0.006, 0.04, 0.206);
      H.plain(0x4a3e2a, x, 0.76, -0.085, 0.02, 0.66);
      H.box(0x2a2a2a, x, 1.44, 0.02, 0.03, 0.11, 0.03);
      H.lathe(i % 2 ? 0xd8b020 : 0x1e1e20, x, 1.58, 0, [[0.17, 0], [0.17, 0.015], [0.12, 0.03], [0.11, 0.12], [0.06, 0.18], [0.001, 0.19]], { n: 12, m: 'gloss', sz: 1.15 });
      for (const e of [-1, 1]) H.box(0x1e1e20, x + e * 0.08, 0.02, 0, 0.12, 0.32, 0.26);
    }
  },
  safe(H) { H.borrow('rw:safe'); },
  trophies(H) { H.shape('cabinet'); },
  bikerack(H) {
    const { w, h, hd } = H, c = [0xc8402e, 0x2a6aa8, 0x2e8a6a, 0xd8a020][H.v % 4], z = hd - 0.14;
    H.wood(shade(H.O.wood, 0.9), 0, 0, hd - 0.015, w, h, 0.03);
    H.wood(H.O.wood, 0, 0, 0, w - 0.1, 0.42, H.d - 0.04);
    for (let i = 0; i < 3; i++) {
      const x = span(i, 3, w - 0.3);
      H.lathe([c, 0xe8e8e4, 0x2a2c30][(i + H.v) % 3], x, 0.42, -0.02, [[0.11, 0], [0.11, 0.04], [0.08, 0.1], [0.001, 0.13]], { n: 10, m: 'gloss', sz: 1.25 });
    }
    H.bike(0, 1.02, z, c);
    for (const s of [-0.1, 0.2]) H.rod(INK, [s, 1.36, hd - 0.03], [s, 1.36, z - 0.04], 0.025);
  },
  wheels(H) {
    const { w, h, d, hd } = H, base = 0.8;
    H.cupboard(base);
    H.wood(shade(H.O.wood, 0.85), 0, base, hd - 0.02, w, h - base, 0.04);
    for (const s of [-1, 1]) H.hoop(s * w * 0.22, base + 0.62, hd - 0.1 - (s > 0 ? 0.07 : 0), 0.32);
    for (let i = 0; i < 3; i++) H.pack(cell('carton', H.v + i), span(i, 3, w - 0.1), base, 0, (w - 0.1) / 3 - 0.06, 0.18, d - 0.16, { back: true });
  },
  reels(H) {
    const { w, h, d, hw } = H, cols = [0xe8e8e0, 0x26282a, 0xc83a2a, 0xd8a820, 0x2e6a3a, 0xb8733a];
    for (const s of [-1, 1]) { H.box(0x4a5058, s * (hw - 0.03), 0, 0, 0.05, h, 0.06, 'metal'); H.box(0x4a5058, s * (hw - 0.03), 0, 0, 0.05, 0.05, d, 'metal'); }
    for (let j = 0; j < 3; j++) {
      const y = 0.3 + j * 0.55, r = 0.24 - j * 0.03, n = 3 + (j > 1 ? 1 : 0), s = (w - 0.14) / n;
      H.rod(STEEL, [-hw + 0.03, y, 0], [hw - 0.03, y, 0], 0.03);
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w - 0.14), L = s - 0.08;
        H.G.roll(cols[(i + j * 2 + H.v) % 6], x, y, 0, r * 0.78, L, 12);
        for (const e of [-1, 1]) H.G.roll(0xb08a5a, x + e * (L / 2), y, 0, r, 0.025, 12, 0x9a7650, 'wood');
      }
    }
  },
  lumber(H) { H.shape('lumber'); },
  plotter(H) { H.shape('plotter'); },
  tack(H) {
    const { w, h, hd } = H, leather = 0x6a3e22;
    H.wood(0x8a6a48, 0, 0, hd - 0.02, w, h, 0.04);
    for (let i = 1; i < 6; i++) H.plain(0x6a4e34, -w / 2 + (i * w) / 6, 0, hd - 0.043, 0.012, h);
    const x = -w * 0.2;
    H.wood(0x5a3e28, x, 0.95, 0, 0.08, 0.08, H.d - 0.06);
    H.rod(0x5a3e28, [x, 0.6, hd - 0.04], [x, 0.95, -hd + 0.1], 0.05, 'wood');
    H.M.soft('fabric', 0x8a2e2a, x, 0.84, 0, 0.46, 0.22, 0.4, 0.08);
    H.M.soft('paint', leather, x, 1.0, 0, 0.42, 0.14, 0.42, 0.06);
    H.M.soft('paint', shade(leather, 1.15), x, 1.1, 0.17, 0.36, 0.14, 0.08, 0.03);
    H.cyl(shade(leather, 1.15), x, 1.12, -0.15, 0.04, 0.1, 0.05, 8);
    for (const s of [-1, 1]) { H.M.soft('paint', leather, x + s * 0.24, 0.66, 0, 0.04, 0.42, 0.22, 0.02); H.box(STEEL, x + s * 0.27, 0.52, -0.02, 0.05, 0.1, 0.12, 'metal'); }
    for (let i = 0; i < 2; i++) {
      const rx = w * 0.14 + i * 0.27, c = [0xc8b080, 0x2e5a8a][(i + H.v) % 2];
      for (let k = 0; k < 3; k++) H.hoop(rx, 1.3 - k * 0.015, hd - 0.08 - k * 0.03, 0.13 - k * 0.012, c, 0.022, false);
      H.rod(INK, [rx, 1.43, hd - 0.04], [rx, 1.43, hd - 0.18], 0.025);
    }
    for (let i = 0; i < 3; i++) H.M.soft('fabric', i % 2 ? 0xc8b48a : 0xb8a47a, w * 0.22 + (i % 2) * 0.03, i * 0.15, -0.02, 0.5, 0.15, 0.36, 0.06);
    H.cyl(0x9a9ea2, x, 0, -0.02, 0.14, 0.34, 0.17, 12, 'metal');
  },
  vestments(H) {
    const { w, h, d, hw, hd } = H, c = H.O.wood, base = 0.5;
    H.cupboard(base);
    H.wood(shade(c, 0.75), 0, base, hd - 0.02, w, h - base, 0.04);
    for (const s of [-1, 1]) H.wood(c, s * (hw - 0.025), base, 0, 0.05, h - base, d);
    H.wood(c, 0, h - 0.06, 0, w, 0.06, d);
    H.rod(BRASS, [-hw + 0.05, h - 0.16, 0], [hw - 0.05, h - 0.16, 0], 0.025);
    const cols = [0xf0ece0, 0x3e6a44, 0x5a3a6a, 0x9a2e2a, 0xc8a050, 0xf0ece0], n = Math.max(6, Math.floor((w - 0.12) / (H.fine ? 0.09 : 0.16)));
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.14), k = shade(cols[(Math.floor(i / 2) + H.v) % 6], i % 2 ? 0.9 : 1), drop = (i % 3) * 0.05;
      H.M.soft('fabric', k, x, base + 0.12 + drop, 0, 0.07, h - base - 0.36 - drop, d - 0.12, 0.03);
      H.box(0xc8a050, x, base + 0.2 + drop, -hd + 0.058, 0.072, 0.04, 0.01);
      H.box(INK, x, h - 0.24, 0, 0.015, 0.08, 0.015);
    }
  },
  console(H) {
    const { w, h, d, hd } = H;
    for (const s of [-1, 1]) H.box(0x4a5058, s * (w / 2 - 0.22), 0, 0.02, 0.4, h - 0.04, d - 0.1, 'metal');
    H.box(0x3a3e44, 0, 0.2, hd - 0.06, w - 0.8, h - 0.24, 0.03);
    H.box(0x8a8e92, 0, h - 0.04, 0, w, 0.04, d);
    const mw = (w - 0.16) / 3;
    for (let i = 0; i < 3; i++) {
      const x = span(i, 3, w - 0.1), z = hd - 0.16;
      H.box(INK, x, h, z, 0.05, 0.12, 0.04);
      H.box(0x141416, x, h + 0.1, z, mw - 0.02, 0.36, 0.03, 'gloss');
      if (i === 1) H.pic(art(H.st.atlas, 'panel', H.v, scaleOf(H.st)), x, h + 0.115, z - 0.018, mw - 0.05, 0.33, 0xffffff, 'sign', 1, 1);
      else H.glow(cell('laptop', H.v + i), x, h + 0.115, z - 0.018, mw - 0.05, 0.33, 0.7);
    }
    H.box(0x2a2c30, 0, h, -hd + 0.16, 0.44, 0.02, 0.15);
    H.box(0xd8b020, w * 0.36, h, -hd + 0.16, 0.2, 0.06, 0.14);
    H.cyl(0xc82a20, w * 0.36, h + 0.06, -hd + 0.16, 0.03, 0.03, 0.03, 8);
  },
  donations(H) {
    const { ys, step } = H.steel(4);
    ys.forEach((y, j) => (j === 0 ? H.cartons(y, step, j) : shelve(H, (['household', 'general', 'snacks'] as Line[])[(j + H.v) % 3], H.v + j, H.w - 0.1, y, -H.hd + 0.02, H.d - 0.06, step)));
  },
  rack(H, detail) {
    const l: Line = isLine(detail) ? detail : 'general', open = !isWood(H.O.wood) && H.O.wood !== 0xdcdcd6;
    const rows = l === 'moving' || l === 'fabric' ? 4 : 5, { ys, step } = open ? H.steel(rows) : H.shelves(rows);
    ys.forEach((y, j) => {
      if (l === 'moving' || (j === 0 && l !== 'fabric')) H.cartons(y, step, j + H.v);
      else shelve(H, l, H.v * 7 + j, H.w - 0.12, y, -H.hd + 0.02, H.d - 0.06, step);
    });
  },
  pantry(H) {
    const { ys, step } = H.steel(4, 0x9a9ea2);
    ys.forEach((y, j) => (j === 0 ? H.cartons(y, step, j) : shelve(H, (['sauces', 'rice', 'general'] as Line[])[(j + H.v) % 3], H.v + j, H.w - 0.1, y, -H.hd + 0.02, H.d - 0.06, step)));
  },
  gauges(H) {
    const { w, h, d, hd } = H, c = 0x8a9298;
    H.box(INK, 0, 0, 0.02, w - 0.04, 0.1, d - 0.04); H.box(c, 0, 0.1, 0, w, h - 0.1, d);
    H.plain(shade(c, 0.7), 0, 0.15, -hd - 0.003, 0.015, 0.8);
    H.pic(art(H.st.atlas, 'panel', H.v, scaleOf(H.st)), 0, 1.15, -hd - 0.004, 0.84, 0.56, 0xffffff, 'sign', 0.9, 1);
    H.box(STEEL, 0.08, 0.55, -hd - 0.012, 0.02, 0.14, 0.02, 'metal');
  },
  plans(H) {
    const { w, h, d } = H;
    H.table(h, 0x4a4c50, 0xc8b090);
    const k: Spread = H.trade === 'print' ? 'proofs' : H.trade === 'art' ? 'sketch' : 'model';
    if (H.trade === 'grow') { H.lie(chart(H.st, 'fields'), -w * 0.2, h + 0.004, 0, 0.7, 0.52); plant(H, w * 0.25, h, 0.1, 0.35, H.v); plant(H, w * 0.38, h, -0.15, 0.28, H.v + 2); }
    else H.lay(k, h);
    H.pack(cell('carton', H.v), -w * 0.22, 0.23, 0, 0.45, 0.3, d - 0.3, { back: true });
  },
  seedlings(H) {
    const { w, h, d } = H, n = Math.max(2, Math.round(w / 0.4));
    H.table(h, 0x6a7078, 0xa88a64);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.1);
      if (i % 2) { plant(H, x, h, 0, 0.38, H.v + i); continue; }
      H.box(0x26282a, x, h, 0, 0.34, 0.06, d - 0.16);
      for (let k = 0; k < 4; k++) H.cross(cell('sprig', k + H.v), x + (k % 2 ? 0.08 : -0.08), h + 0.05, k < 2 ? -0.1 : 0.1, 0.16, 0.14, k);
    }
    H.pack(cell('garden', H.v), -w * 0.2, 0.23, 0, 0.4, 0.35, d - 0.24, { back: true });
  },
  garments(H) {
    const { w, h, d, hw } = H;
    for (const s of [-1, 1]) { H.tube(INK, [s * (hw - 0.03), 0, 0], [s * (hw - 0.03), h, 0], 0.016); H.box(INK, s * (hw - 0.03), 0, 0, 0.03, 0.03, d, 'metal'); }
    H.tube(INK, [-hw + 0.03, h - 0.02, 0], [hw - 0.03, h - 0.02, 0], 0.016);
    hangers(H, w - 0.2, h - 0.02, d, H.v, undefined, true);
  },
  cutting(H) {
    const { w, h, d } = H;
    H.table(h, H.O.wood, 0xc8a880);
    H.lie(art(H.st.atlas, 'mat', 0, scaleOf(H.st)), 0, h + 0.004, 0, w - 0.2, d - 0.15);
    H.lay('cloth', h + 0.005);
    for (const s of [-1, 1]) folds(H, s * w * 0.22, 0.23, 0, 0.4, 0.2, d - 0.35, s > 0 ? 0x6a7a94 : 0xa86a44, H.v + s);
  },
  jewelcase(H) { showcase(H, 'jewelry', H.v, H.w, H.h, H.d, H.O.wood); },
  samples(H) { H.borrow(`boards~crafts~${hex(H.O.wood)}`); },
  guitars(H) { H.borrow(`guitars~gear~${hex(H.O.wood)}`); },
  kegs(H) { H.borrow('bar:kegs:000000,000000'); },
  keywall(H) { H.borrow(`keywall~cartons~${hex(0x8a6444)}`); },
  bench(H, detail) {
    const t = detail as Bench, { w, h, d } = H;
    H.table(h, 0x4a4e54, 0xb08a5e);
    H.pack(cell('carton', H.v), -w * 0.22, 0.23, 0, 0.45, 0.3, d - 0.3, { back: true });
    dress(H.G, t, H.v, h, w - 0.2, d - 0.16);
  },
};


function frame(M: Mesher, uv: UV, x: number, y: number, w: number, h: number, d: number, c: number, rim = 0.035, m: Mat = isWood(c) ? 'wood' : 'paint') {
  M.box(m, c, x, y - rim, 0, w + rim * 2, h + rim * 2, d);
  M.quad('sign', 0xffffff, [x + w / 2, y, -d / 2 - 0.004], [-w, 0, 0], [0, h, 0], uv);
}

function hung(st: Stage, it: Item, piece: string, trade: Trade, detail: string) {
  const M = st.M, { w, h, d } = it, O = OUTFITS[trade], v = Math.abs(it.tint) % 12;
  M.place(it.x, it.y, it.z, it.yaw);
  if (piece === 'main' || piece === 'long') {
    const K = kitOf(trade, detail), board = piece === 'long' || K.face === 'board';
    frame(M, notes(st, trade, detail, piece === 'long'), 0, 0, w, h, d, board ? 0xa8acb0 : K.plain ? 0x2e2e30 : 0x4a3424, board ? 0.025 : 0.04, board ? 'metal' : 'wood');
    if (board) M.box('metal', 0xa8acb0, 0, -0.025, -d / 2 - 0.03, w * 0.8, 0.02, 0.06);
    return;
  }
  if (detail === 'cross') {
    const t = w * 0.2;
    M.box('wood', 0x5a3a24, 0, 0, 0, t, h, d); M.box('wood', 0x5a3a24, 0, h * 0.62, -0.002, w, t, d);
    return;
  }
  if (detail === 'diplomas') {
    const uv = paint(st, 'diploma', O.tone), one = (w - 0.14) / 2;
    for (const s of [-1, 1]) frame(M, uv, s * (w - one) / 2, 0, one, h, d, 0x3a2a20, 0.03);
    return;
  }
  const uv = pictureOf(st, detail, O.tone, v);
  if (!uv) return;
  if (detail === 'f:banner') {
    M.quad('sign', 0xffffff, [w / 2, 0, -d / 2], [-w, 0, 0], [0, h, 0], uv);
    M.box('metal', BRASS, 0, h - 0.01, 0, w + 0.12, 0.025, 0.03);
    return;
  }
  const dark = detail === 's:cams' || detail === 'xray' || detail === 'r:panel' || detail === 'keys' || !isWood(O.wood);
  frame(M, uv, 0, 0, w, h, d, dark ? 0x2e2e30 : 0x4a3424, detail === 'flag' ? 0.025 : 0.035);
}

export function drawPieces(st: Stage, items: Item[]) {
  const made = new Map<string, Mesher>();
  for (const it of items) {
    if (it.kind !== 'custom' || it.model || !it.src?.startsWith(TAG)) continue;
    const [, piece, trade, detail = ''] = it.src.split('|') as [string, string, Trade, string];
    if (!OUTFITS[trade]) continue;
    if (piece === 'wall' || piece === 'main' || piece === 'long') { hung(st, it, piece, trade, detail); continue; }
    const draw = DRAW[piece];
    if (!draw) continue;
    const key = `${it.src}|${it.w}|${it.h}|${it.d}|${it.tint}`;
    let m = made.get(key);
    if (!m) { const H = new Hand(st, it, trade); draw(H, detail); made.set(key, (m = H.M)); }
    st.M.place(it.x, it.y, it.z, it.yaw).add(m);
  }
  st.M.place();
}
