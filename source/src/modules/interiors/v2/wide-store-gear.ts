
import type { Item } from '../furnish.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import { art as shopArt, type Art } from './rule-workshop-art.ts';
import { cell, part, type Family } from './stock-atlas.ts';
import { hangers } from './stock-draw.ts';
import { isLine, shelve } from './stock-goods.ts';
import { Pen as Goods } from './stock-pen.ts';
import type { Cell } from './swap-goods-art.ts';
import { dress, type Trade } from './swap-goods-bench.ts';
import { load, type Load } from './swap-goods-loads.ts';
import { Pen, type V } from './swap-goods-pen.ts';
import { cartons, face, plate, type Face, type Sheet } from './wide-store-art.ts';

export type Fitted = Item & { fix?: string };

const STEEL = 0xa8acb0, IRON = 0x5e636a, DARK = 0x2a2c30, OAK = 0xa87c50, BIRCH = 0xc4a074, RED = 0xa8342a, BLUE = 0x34567e, YELLOW = 0xd0a23a, COPPER = 0xb87848;
const KRAFT: Cell[] = ['card', 'card2', 'plain', 'card4', 'card5', 'card3', 'card', 'plain'];
const TOTES = [0x4a6a94, 0x8a9096, 0x5a7a64, 0x5a5e64, 0xa85a4a, 0x9aa8b4];
const PALE: Partial<Record<Cell, number>> = { white: 0xcfcabc, white2: 0xd4d6d2, archive: 0xb8b0a0, case3: 0xc8c0ac, hazard: 0xc8b8b0 };
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

class Kit extends Pen {
  w: number; h: number; d: number; hw: number; hd: number; v: number; extra: string; atlas: Sheet; scale: number;
  G: Goods;
  constructor(M: Mesher, fine: boolean, it: Item, atlas: Sheet, scale: number, extra: string) {
    const v = Math.abs(it.tint) % 12;
    super(M, fine, cartons(atlas, scale), v * 37 + 11);
    this.w = it.w; this.h = it.h; this.d = it.d; this.hw = it.w / 2; this.hd = it.d / 2; this.v = v; this.extra = extra; this.atlas = atlas; this.scale = scale;
    this.G = new Goods(M, fine, v + 5); this.G.most = 10;
  }
  cyc<T>(l: readonly T[], i = 0) { return l[Math.abs(this.v + i) % l.length]; }
  face(f: Face, i = 0) { return face(this.atlas, f, this.v + i, this.scale); }
  art(a: Art, i = 0) { return shopArt(this.atlas, a, this.v + i, this.scale); }
  sign(uv: UV, x: number, y: number, z: number, w: number, h: number) { this.M.quad('sign', 0xffffff, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv, 0.9, 1); }
  plain(c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]); }
  lid(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  wheel(c: number, x: number, y: number, z: number, r: number, len: number, n = 12, m: Mat = 'paint') { this.at(x, z, Math.PI / 2, () => this.roll(c, 0, y, 0, r, len, n, shade(c, 0.9), m)); }
  tube(c: number, a: V, b: V, r: number, m: Mat = 'metal', n = 8) { this.G.tube(c, a, b, r, m, this.fine ? n : 4); }
  legs(c: number, h: number, t = 0.05, inset = 0, m: Mat = 'metal', w = this.w, d = this.d) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.box(c, i * (w / 2 - t / 2 - inset), 0, j * (d / 2 - t / 2 - inset), t, h, t, m, 'tb');
  }
  casters(w = this.w, d = this.d) { for (const i of [-1, 1]) for (const j of [-1, 1]) this.wheel(DARK, i * (w / 2 - 0.08), 0.05, j * (d / 2 - 0.06), 0.05, 0.04, 8); }
  carton(x: number, y: number, z: number, w: number, h: number, d: number, c: Cell = this.of(KRAFT)) {
    const pale = PALE[c], k = this.of([0xffffff, 0xf0e6da, 0xe2d8cc, 0xf6eee4]);
    if (pale === undefined) { this.pack(c, x, y, z, w, h, d, 'lid', k); return; }
    this.front(c, x, y, z - d / 2, w, h, k);
    this.box(pale, x, y, z + 0.002, w, h, d - 0.004);
    if (this.fine) this.lid(shade(pale, 0.8), x, y + h + 0.002, z, 0.05, d);
  }
  tote(x: number, y: number, z: number, w: number, h: number, d: number, c = this.of(TOTES)) { this.pack('tote', x, y, z, w, h, d, 'tote', c); }
  hardcase(x: number, y: number, z: number, w: number, h: number, d: number, c = this.of([0x4a4c50, 0x6e7658, 0x8a8e92, 0xc8a040])) { this.pack('hard', x, y, z, w, h, d, 'film', c); }
  row(f: Family, x: number, y: number, z: number, w: number, h: number, aspect = 1.7) {
    const n = Math.max(1, Math.round(w / (h * aspect))), s = w / n, k = Math.floor(this.r() * 12);
    for (let i = 0; i < n; i++) {
      const uv = part(cell(f, k + (i >> 1)), 0, 0, Math.min(1, s / (h * aspect)), 1), cx = x + span(i, n, w);
      this.G.pic(uv, cx, y, z, s, h);
      if (this.fine) this.G.pic(uv, cx, y, z + 0.14, s, h, 0x8a8a8a, undefined, 0.7, 0.8);
    }
  }
  boxes(f: Family, x: number, y: number, z: number, w: number, h: number, d: number, bw = 0.2, bh = 0.22) {
    const n = Math.max(1, Math.floor(w / bw)), up = Math.max(1, Math.min(3, Math.floor(h / bh))), s = w / n, k = Math.floor(this.r() * 12);
    for (let j = 0; j < up; j++) for (let i = 0; i < n; i++) {
      if (j && j === up - 1 && this.r() < 0.3) continue;
      this.G.pack(cell(f, k + (i >> 1)), x + span(i, n, w), y + j * bh, z, s - 0.01, Math.min(bh, h) - 0.004, d, { back: true });
    }
  }
  strip(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number, body = 0x3a3c40) {
    const n = Math.max(1, Math.round(w / (h * 1.8))), s = w / n;
    this.box(body, x, y, z + 0.005, w - 0.01, h - 0.01, d - 0.01);
    for (let i = 0; i < n; i++) this.sign(uv, x + span(i, n, w), y, z - d / 2 - 0.002, s, h);
  }
  linen(x: number, y: number, z: number, w: number, h: number, d: number, c = 0xeceae4) {
    const n = Math.max(1, Math.min(this.fine ? 5 : 1, Math.round(h / 0.06))), t = h / n;
    for (let i = 0; i < n; i++) {
      const cc = shade(c, i % 2 ? 0.9 : 1), o = (i % 2) * 0.01;
      this.box(cc, x + o, y + i * t, z, w, t, d, 'fabric', i === n - 1 ? 'b' : 'tb');
      this.M.quad('fabric', cc, [x + o + w / 2, y + i * t, z - d / 2 - 0.003], [-w, 0, 0], [0, t, 0], undefined, 0.7, 1.05);
    }
  }
  pail(x: number, y: number, z: number, c = 0xe4e2dc, r = 0.14, h = 0.34) { this.cyl(c, x, y, z, r * 0.85, h - 0.03, r, 10); this.cyl(shade(c, 0.8), x, y + h - 0.035, z, r + 0.006, 0.035, r + 0.006, 10); }
  jug(x: number, y: number, z: number, c: number, h = 0.28) {
    this.box(c, x, y, z, h * 0.55, h * 0.75, h * 0.45);
    this.cyl(c, x + h * 0.08, y + h * 0.75, z, h * 0.16, h * 0.15, h * 0.08, 6); this.box(this.of([RED, BLUE, 0x2e7a4a]), x + h * 0.08, y + h * 0.9, z, h * 0.16, h * 0.1, h * 0.16);
    if (this.fine) this.plain(0xf0eee6, x, y + h * 0.2, z - h * 0.225 - 0.003, h * 0.34, h * 0.32);
  }
  rolls(x: number, y: number, z: number, w: number, h: number) {
    const n = Math.max(1, Math.floor(w / 0.13)), up = Math.max(1, Math.min(2, Math.floor(h / 0.24)));
    for (let j = 0; j < up; j++) for (let i = 0; i < n; i++) this.cyl(j ? 0xe6e2d8 : 0xd8ccb4, x + span(i, n, n * 0.13), y + j * 0.24, z, 0.06, 0.23, 0.06, 8);
  }
  gauge(x: number, y: number, z: number, r = 0.06) { this.wheel(DARK, x, y, z, r + 0.012, 0.04, 12); this.sign(this.face('dial', Math.floor(x * 10)), x, y - r * 0.75, z - 0.023, r * 1.5, r * 1.5); }
  valve(x: number, y: number, z: number) { this.wheel(RED, x, y, z, 0.08, 0.025, 10); this.wheel(DARK, x, y, z - 0.005, 0.05, 0.025, 8); }
  riser(c: number, x: number, y: number, z: number, r = 0.04, m: Mat = 'paint') {
    if (this.h - y < 0.05) return;
    this.tube(c, [x, y, z], [x, this.h, z], r, m, 10);
    if (this.fine) for (let q = y + 0.5; q < this.h - 0.2; q += 1.6) this.cyl(shade(c, 0.75), x, q, z, r * 1.3, 0.04, r * 1.3, 8, m);
  }
}

type Fill = 'cartons' | 'cases' | 'paper' | 'files' | 'binders' | 'med' | 'totes' | 'hard' | 'sacks' | 'feed' | 'linen' | 'scrubs' | 'clean' | 'rolls' | 'cans' | 'jars' | 'jugs' | 'oils' | 'bottles' | 'beer'
  | 'drinks' | 'produce' | 'dairy' | 'bins' | 'pails' | 'balls' | 'mats' | 'books' | 'parcels' | 'hazard' | 'vials' | 'gear' | 'paint' | 'mail' | 'cloth' | `=${Family}`;

export const HOLDS = {
  general: { frame: 0x6a7078, rows: [['cartons', 'totes'], ['cartons', 'clean', 'totes'], ['totes', 'paper', 'cartons'], ['cartons', 'rolls']] },
  house: { frame: 0x7a7e84, rows: [['totes', 'cartons'], ['totes', 'clean', 'cartons'], ['linen', 'totes', 'rolls'], ['cartons', 'totes']] },
  office: { frame: 0x8a8e92, rows: [['paper', 'files'], ['files', 'binders'], ['binders', '=stationery', 'files'], ['files', 'cartons']] },
  archive: { frame: 0x7c8288, rows: [['files'], ['files', 'books'], ['books', 'files'], ['files']] },
  school: { frame: 0x5a6a7a, rows: [['paper', 'totes'], ['books', 'binders', '=stationery'], ['totes', 'books'], ['cartons', 'totes']] },
  church: { frame: 0x8a6a4a, rows: [['totes', 'cartons'], ['books', 'totes', 'cartons'], ['books', 'totes', 'binders'], ['cartons', 'totes']] },
  food: { frame: STEEL, rows: [['sacks', 'cases'], ['cases', 'cans', 'jugs'], ['cans', 'jars', 'cases'], ['cases', 'cartons']] },
  cold: { frame: STEEL, rows: [['produce', 'cases'], ['produce', 'dairy'], ['dairy', 'produce', 'totes'], ['cases']] },
  bar: { frame: STEEL, rows: [['beer', 'cases'], ['beer', 'bottles'], ['bottles', 'drinks'], ['cases', 'cartons']] },
  grocery: { frame: 0x34567e, rows: [['cases', 'drinks'], ['cases', 'cans', 'drinks'], ['=snack', 'cases', '=household'], ['cartons', 'cases']] },
  care: { frame: STEEL, rows: [['med'], ['med', 'scrubs', 'totes'], ['med', '=remedy', 'linen'], ['med', 'rolls']] },
  lab: { frame: 0x7c8288, rows: [['jugs', 'med'], ['vials', 'med', 'totes'], ['=remedy', 'vials', 'cartons'], ['cartons', 'med']] },
  chem: { frame: 0x8a7a3a, rows: [['hazard', 'jugs'], ['jugs', 'vials'], ['hazard', 'vials'], ['hazard']] },
  gear: { frame: 0x5a6068, rows: [['hard', 'totes'], ['hard', 'gear', 'totes'], ['totes', 'bins', 'hard'], ['cartons', 'hard']] },
  tech: { frame: 0x3a3e44, rows: [['=techwide', 'cartons'], ['=tech', 'hard', 'bins'], ['=tech', 'totes'], ['cartons']] },
  parts: { frame: 0x34567e, rows: [['pails', 'cartons'], ['bins', '=hardware', 'oils'], ['=parts', 'bins', '=tool'], ['cartons', '=bulb']] },
  auto: { frame: 0x8a3a30, rows: [['oils', 'pails'], ['=parts', 'oils', 'cartons'], ['=parts', 'bins'], ['cartons']] },
  farm: { frame: 0x6a5a48, rows: [['feed', 'pails'], ['feed', 'jugs', 'oils'], ['=garden', 'totes', 'jugs'], ['cartons', 'totes']] },
  sport: { frame: 0x2e4a78, rows: [['mats', 'totes'], ['balls', 'totes'], ['balls', 'cloth', 'totes'], ['totes', 'cartons']] },
  linen: { frame: STEEL, rows: [['linen', 'rolls'], ['linen'], ['linen', 'clean'], ['linen', 'rolls']] },
  salon: { frame: 0xb8b4ac, rows: [['linen', 'cartons'], ['linen', '=cosmetic'], ['=cosmetic', 'linen', '=soap'], ['cartons', 'linen']] },
  janitor: { frame: 0x6a7078, rows: [['clean', 'pails'], ['clean', 'rolls'], ['rolls', 'clean', '=household'], ['rolls', 'cartons']] },
  art: { frame: 0x8a6a4a, rows: [['pails', 'totes'], ['paint', 'totes', '=brush'], ['paint', '=brush', 'books'], ['cartons']] },
  music: { frame: 0x4a4e54, rows: [['hard'], ['hard', 'books'], ['books', 'hard', '=strings'], ['hard', 'cartons']] },
  mail: { frame: 0x5a6068, rows: [['parcels'], ['parcels', 'mail'], ['parcels', 'mail'], ['parcels']] },
  retail: { frame: 0x5a6068, rows: [['cartons'], ['cartons', 'totes'], ['cartons'], ['cartons']] },
  cloth: { frame: 0x4a4e54, rows: [['cartons', 'totes'], ['cloth'], ['cloth', 'cartons'], ['cartons']] },
} satisfies Record<string, { frame: number; rows: Fill[][] }>;
export type Holds = keyof typeof HOLDS;

function fill(K: Kit, what: Fill, x: number, y: number, w: number, H: number, d: number, z = -K.hd + 0.04 + d / 2) {
  const front = z - d / 2 + 0.02;
  const each = (bw: number, f: (cx: number, s: number, i: number) => void) => { const n = Math.max(1, Math.round(w / bw)); for (let i = 0; i < n; i++) f(x + span(i, n, w), w / n, i); };
  const stack = (c: Cell | undefined, bw: number, bh: number) => each(bw, (cx, s) => {
    if (K.r() < 0.07) return;
    const cellOf = c ?? K.of(KRAFT), dd = Math.min(d, K.in(0.32, 0.45)), zz = z - d / 2 + dd / 2 + K.r() * 0.03;
    const two = H > bh * 1.25 && K.r() < 0.6, h = two ? Math.min(bh, H / 2) * K.in(0.85, 1) : Math.min(H, Math.max(bh, H * K.in(0.7, 0.95)));
    K.carton(cx, y, zz, s - K.in(0.02, 0.06), h, dd, cellOf);
    if (two) K.carton(cx + K.in(-0.02, 0.02), y + h, zz, s - K.in(0.06, 0.12), Math.min(H - h, h), dd - 0.04, c ?? K.of(KRAFT));
  });
  if (what[0] === '=') { const f = what.slice(1) as Family; K.boxes(f, x, y, front + 0.13, w, H, 0.24, f === 'techwide' ? 0.36 : 0.2, f === 'techwide' ? 0.24 : 0.24); return; }
  switch (what as Exclude<Fill, `=${string}`>) {
    case 'cartons': return stack(undefined, K.of([0.36, 0.42, 0.5]), 0.28);
    case 'parcels': return each(0.38, (cx, s) => {
      if (K.r() < 0.2) return;
      const h = Math.min(H, K.in(0.14, 0.34)), dd = Math.min(d, K.in(0.25, 0.42));
      K.carton(cx, y, front + dd / 2, s - K.in(0.03, 0.1), h, dd, K.r() < 0.2 ? 'case3' : undefined);
      if (H - h > 0.2 && K.r() < 0.4) K.carton(cx, y + h, front + 0.14, s * 0.6, 0.15, 0.24);
    });
    case 'mail': return each(0.45, (cx, s) => { K.tote(cx, y, z, s - 0.05, 0.16, d - 0.04, 0xe8e6e0); for (let i = 0; i < 3; i++) K.box(K.of([0xf2f0e8, 0xd8b888, 0xc8d4e0]), cx + (i - 1) * 0.1, y + 0.16, z, 0.03, 0.1, d - 0.14); });
    case 'cases': return stack(K.of<Cell>(['case1', 'case2', 'case4', 'card2']), 0.42, 0.26);
    case 'paper': return stack('white', 0.45, 0.25);
    case 'files': return stack('archive', 0.33, 0.26);
    case 'med': return stack('white2', 0.4, 0.26);
    case 'hazard': return stack('hazard', 0.45, 0.3);
    case 'beer': return K.boxes('beercase', x, y, z, w, H, d - 0.06, 0.4, 0.2);
    case 'totes': { const c = K.of(TOTES); return each(0.52, (cx, s) => { if (K.r() > 0.1) K.tote(cx, y, z, s - 0.04, Math.min(H, 0.32), d, K.r() < 0.7 ? c : K.of(TOTES)); }); }
    case 'hard': return each(0.55, (cx, s) => { const c = K.of([0x3a3c40, 0x6e7658, 0x8a8e92, 0xc8a040]), h = Math.min(H, 0.22); K.hardcase(cx, y, z, s - 0.05, h, d - 0.02, c); if (H > h + 0.2) K.hardcase(cx, y + h, z, s - 0.12, 0.18, d - 0.08, 0x3a3c40); });
    case 'gear': return each(0.5, (cx, s) => { const h = Math.min(H - 0.05, 0.28); K.soft(K.of([0xa83a2a, 0x2e5a9a, 0x5a6a5a]), cx, y, z, s - 0.08, h, d - 0.06, 0.04); K.box(0xd8d6d0, cx, y + h, z, s - 0.07, 0.05, d - 0.05); });
    case 'sacks': case 'feed': return each(0.6, (cx, s) => { const c: Cell = what === 'sacks' ? 'sack3' : K.of<Cell>(['sack', 'sack2']); for (let j = 0; j < Math.max(1, Math.min(2, Math.floor(H / 0.16))); j++) K.sack(c, cx, y + j * 0.15, z, s - 0.05, 0.15, d - 0.04); });
    case 'linen': return each(0.36, (cx, s) => K.linen(cx, y, z, s - 0.04, Math.min(H, K.in(0.2, 0.32)), d - 0.06));
    case 'scrubs': return each(0.36, (cx, s) => K.linen(cx, y, z, s - 0.04, Math.min(H, 0.26), d - 0.06, K.of([0x6a9ab0, 0x7aa89a, 0x8a9ac0])));
    case 'cloth': return each(0.34, (cx, s) => K.linen(cx, y, z, s - 0.05, Math.min(H, K.in(0.18, 0.3)), d - 0.08, K.of([0x34445e, 0xd8d2c4, 0x7a443c, 0x5c6a54, 0x34343a, 0xb89a74])));
    case 'binders': return K.strip(K.face('binders', Math.floor(K.r() * 4)), x, y, front + 0.14, w - 0.04, Math.min(H, 0.3), 0.26);
    case 'bins': return K.strip(K.face('bins', Math.floor(K.r() * 4)), x, y, z, w - 0.03, Math.min(H, 0.36), d - 0.04);
    case 'books': return each(0.7, (cx, s, i) => { K.box(0x3a302a, cx, y, front + 0.13, s - 0.03, 0.2, 0.22); K.G.pic(cell('books', i + K.v), cx, y, front + 0.015, s - 0.02, Math.min(H, 0.27)); });
    case 'clean': return each(0.5, (cx, s) => { if (K.r() < 0.5) K.row('jugs', cx, y, front, s, Math.min(H, 0.28)); else for (let i = 0; i < 2; i++) K.jug(cx + span(i, 2, s * 0.9), y, front + 0.1, K.of([0xe0ded8, 0x3a6aa8, 0x5a9a6a, 0xc8a040]), Math.min(H, 0.28)); });
    case 'cans': return each(0.5, (cx, s) => { for (let i = 0; i < 3; i++) for (let j = 0; j < (H > 0.34 ? 2 : 1); j++) K.G.lathe(0xffffff, cx + span(i, 3, s), y + j * 0.17, front + 0.08, [[0.075, 0], [0.075, 0.17]], { n: 8, uv: cell('label', K.v + Math.floor(cx * 3)), top: cell('lid') }); });
    case 'jars': { K.row('cans', x, y, front, w, 0.14, 2.5); return K.row('cans', x, y + 0.15, front + 0.02, w, 0.14, 2.5); }
    case 'oils': return K.row('oils', x, y, front, w, Math.min(H, 0.32), 1.5);
    case 'bottles': return K.row('bottles', x, y, front, w, Math.min(H, 0.32), 1.5);
    case 'drinks': return K.row('drinks', x, y, front, w, Math.min(H, 0.28));
    case 'dairy': return K.row('dairy', x, y, front, w, Math.min(H, 0.28));
    case 'vials': return K.row('vials', x, y, front, w, Math.min(H, 0.24), 2);
    case 'rolls': return each(0.45, (cx, s) => { if (K.r() < 0.5) K.rolls(cx, y, front + 0.1, s, H); else K.carton(cx, y, z, s - 0.04, Math.min(H, 0.3), d - 0.06, 'card2'); });
    case 'jugs': { const c = K.of([0xe8e6e0, 0x3a6aa8, 0xd8c040, 0x5a9a6a]); return each(0.22, (cx) => K.jug(cx, y, front + 0.1, c, Math.min(H, 0.3))); }
    case 'pails': { const c = K.of([0xe4e2dc, 0xd86a20, 0x3a64a0, 0x8a8e92]); return each(0.34, (cx) => K.pail(cx, y, z, c, 0.14, Math.min(H, 0.34))); }
    case 'paint': return each(0.22, (cx, _s, i) => { K.G.lathe(0xffffff, cx, y, front + 0.1, [[0.085, 0], [0.085, 0.19]], { n: 10, uv: cell('paintcan', i + K.v), mid: 0.25, top: cell('lid') }); });
    case 'produce': return each(0.5, (cx, s) => { const c = K.of([0x2e5a8a, 0x3a6a44, 0x8a3a2e, 0x3a3c40]); K.box(c, cx, y, z, s - 0.05, 0.18, d - 0.04); K.G.flat(cell('veg', Math.floor(K.r() * 6)), cx, y + 0.184, z, s - 0.1, d - 0.09); });
    case 'balls': { const c = K.of([0xc0682a, 0xd8d4c8, 0x7a4028, 0xc8b040]); return each(0.26, (cx) => { K.ball(c, cx, y + 0.12, front + 0.13, 0.12, 0.12, 0.12, 10); }); }
    case 'mats': return each(0.2, (cx) => K.wheel(K.of([0x4a6a9a, 0x7a5a8a, 0x4a8a7a, 0x3a3c40]), cx, y + 0.09, z, 0.09, d, 10));
    default: { const never: never = what as never; return never; }
  }
}

function shelving(K: Kit) {
  const [name, line] = K.extra.split('/'), H = (HOLDS as Record<string, { frame: number; rows: Fill[][] }>)[name] ?? HOLDS.general;
  const { w, h, d } = K, rows = Math.max(3, Math.round((h - 0.1) / 0.42)), step = (h - 0.12) / rows, wire = H.frame === STEEL, m: Mat = H.frame === 0x8a6a4a || H.frame === 0x6a5a48 ? 'wood' : 'metal';
  K.legs(H.frame, h, wire ? 0.03 : 0.045, 0, m);
  if (K.fine && !wire) K.rod(H.frame, [-K.hw + 0.03, 0.15, K.hd - 0.02], [K.hw - 0.03, h - 0.1, K.hd - 0.02], 0.018, m);
  for (let j = 0; j < rows; j++) {
    const y = 0.12 + j * step;
    K.box(wire ? 0x8e9296 : shade(H.frame, 1.15), 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.02, m, '');
    if (line && isLine(line) && j > 0 && j < rows - 1) { shelve(K.G, line, K.v * 7 + j, w - 0.12, y, -K.hd + 0.02, d - 0.06, step - 0.05, false, true); continue; }
    const opts = H.rows[Math.min(3, Math.floor((j * 4) / rows))], a = K.of(opts), b = K.of(opts), room = step - 0.07, W = w - 0.12, D = Math.min(0.46, d - 0.08);
    if (a === b || W < 1.2) fill(K, a, 0, y, W, room, D);
    else { fill(K, a, -W / 4, y, W / 2 - 0.02, room, D); fill(K, b, W / 4, y, W / 2 - 0.02, room, D); }
  }
}

const PILES: Record<string, Fill> = { office: 'paper', archive: 'files', school: 'paper', care: 'med', lab: 'med', food: 'cases', grocery: 'cases', cold: 'cases', chem: 'hazard', gear: 'hard', music: 'hard', sport: 'totes', house: 'totes', church: 'totes', farm: 'feed', tech: 'cartons' };
const LOADS: Record<string, Load[]> = {
  general: ['cartons', 'mixed', 'totes', 'crate'], house: ['totes', 'mixed'], office: ['paper', 'files'], archive: ['files', 'books'], school: ['paper', 'totes'], church: ['totes', 'cartons'],
  food: ['cases', 'cases', 'wrapped', 'sacks'], cold: ['cases', 'totes'], bar: ['cases', 'wrapped'], grocery: ['cases', 'wrapped', 'cartons'], care: ['medical', 'medical', 'paper'], lab: ['medical', 'cartons', 'totes'],
  chem: ['hazard', 'drums', 'hazard'], gear: ['hard', 'crate', 'totes'], tech: ['cartons', 'units', 'wrapped'], parts: ['cartons', 'crate', 'units', 'mixed'], auto: ['cartons', 'drums', 'mixed'],
  farm: ['sacks', 'sacks', 'crate'], sport: ['totes', 'hard', 'rolls'], linen: ['totes', 'paper'], salon: ['cartons', 'totes'], janitor: ['paper', 'totes'], art: ['crate', 'sheets', 'cartons'],
  music: ['hard', 'crate'], mail: ['mixed', 'cartons'], retail: ['cartons', 'mixed', 'wrapped'], cloth: ['cartons', 'totes'],
};
export const BENCH: Record<string, Trade> = {
  general: 'packing', house: 'linen', office: 'archive', archive: 'archive', school: 'packing', church: 'packing', food: 'food', cold: 'food', bar: 'food', grocery: 'food', care: 'care', lab: 'chem', chem: 'chem',
  gear: 'gear', tech: 'electric', parts: 'general', auto: 'metal', farm: 'farm', sport: 'sport', linen: 'linen', salon: 'linen', janitor: 'linen', art: 'wood', music: 'gear', mail: 'packing', retail: 'packing', cloth: 'packing',
};

type Draw = (K: Kit) => void;
type Gear = [string, V, Draw, number?];

export const GEAR = {
  shelf: ['shelf', [1.8, 2.0, 0.55], shelving],
  pile: ['crates', [1.1, 0.9, 0.6], (K) => {
    const what = PILES[K.extra] ?? 'cartons';
    if (what === 'totes' || what === 'hard') {
      const c = K.of(TOTES);
      for (const s of [-1, 1]) for (let j = 0; j < (s < 0 ? 3 : 2); j++) { if (what === 'totes') K.tote(s * 0.27, j * 0.3, 0, 0.52, 0.3, 0.42, c); else K.hardcase(s * 0.27, j * 0.26, 0, 0.52, 0.26, 0.42, 0x3a3c40); }
      return;
    }
    if (what === 'feed') { for (let j = 0; j < 4; j++) for (const s of [-1, 1]) if (j < 3 || s < 0) K.sack(K.cyc<Cell>(['sack', 'sack2']), s * 0.27, j * 0.15, 0, 0.52, 0.16, 0.42); return; }
    const c: Cell | undefined = what === 'paper' ? 'white' : what === 'files' ? 'archive' : what === 'med' ? 'white2' : what === 'hazard' ? 'hazard' : what === 'cases' ? K.of<Cell>(['case1', 'case2', 'case4']) : undefined;
    K.carton(-0.25, 0, 0, 0.56, 0.4, 0.5, c); K.carton(0.28, 0, 0.03, 0.46, 0.34, 0.44, c);
    K.carton(-0.24, 0.4, 0.02, 0.46, 0.32, 0.42, c);
    if (K.v % 2) K.carton(0.27, 0.34, 0.02, 0.36, 0.26, 0.34, c); else K.carton(-0.22, 0.72, 0, 0.3, 0.18, 0.3, c);
  }],
  load: ['crates', [1.2, 1.2, 1.0], (K) => load(K, K.cyc(LOADS[K.extra] ?? LOADS.general), 0, 0, K.w, K.h, K.d)],
  racking: ['rack', [2.7, 2.9, 1.1], (K) => {
    const { w, h, d, hw, hd } = K, holds = LOADS[K.extra] ?? LOADS.general;
    for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(0x2c5596, a * (hw - 0.045), 0, b * (hd - 0.045), 0.09, h, 0.09);
    if (K.fine) for (const a of [-1, 1]) for (let j = 0; j < 2; j++) K.rod(0x2c5596, [a * (hw - 0.045), j * 1.45 + 0.15, hd - 0.08], [a * (hw - 0.045), (j + 1) * 1.45 - 0.15, -hd + 0.08], 0.04);
    for (const b of [-1, 1]) K.box(0xd8661e, 0, 1.33, b * (hd - 0.03), w - 0.18, 0.12, 0.05, 'paint', '');
    for (let j = 0; j < 2; j++) for (const i of [-1, 1]) if (K.r() > 0.1) load(K, K.of(holds), i * 0.65, j * 1.45, 1.2, K.in(0.8, 1.2), d - 0.1);
  }],
  locker: ['cabinet', [0.92, 1.85, 0.5], (K) => {
    const c = K.cyc([0x9a9a90, 0x7a8088, 0xa89c88, 0x6a7a70]), { w, h, d, hd } = K;
    K.box(c, 0, 0, 0, w, h, d);
    K.plain(shade(c, 0.6), 0, 0, -hd - 0.003, w, 0.08);
    for (const s of [-1, 1]) {
      const x = (s * w) / 4;
      K.M.quad('paint', shade(c, 1.06), [x + w / 4 - 0.02, 0.1, -hd - 0.004], [-(w / 2 - 0.04), 0, 0], [0, h - 0.14, 0], undefined, 0.85, 1);
      K.box(DARK, s * 0.06, 0.95, -hd - 0.015, 0.025, 0.14, 0.03, 'paint', '');
      if (K.fine) for (let i = 0; i < 4; i++) { K.plain(shade(c, 0.55), x, 1.5 + i * 0.05, -hd - 0.007, 0.24, 0.02); K.plain(shade(c, 0.55), x, 0.25 + i * 0.05, -hd - 0.007, 0.24, 0.02); }
    }
    K.front('paper', -w / 4, 1.25, -hd - 0.008, 0.14, 0.1);
  }],
  chest: ['cabinet', [0.95, 1.1, 0.5], (K) => {
    const c = K.cyc([0x9a3028, 0x2e4a78, 0x3a3e44]), { w, h, d, hd } = K;
    K.casters(); K.box(c, 0, 0.1, 0, w, h - 0.1, d, 'paint', ''); K.lid(DARK, 0, h + 0.003, 0, w - 0.04, d - 0.04);
    for (let i = 0; i < 6; i++) { const y = 0.16 + i * 0.15; K.plain(shade(c, 1.12), 0, y, -hd - 0.003, w - 0.08, 0.13); K.plain(STEEL, 0, y + 0.1, -hd - 0.006, w - 0.12, 0.02); }
  }],
  table: ['workbench', [1.8, 0.9, 0.85], (K) => {
    const t = BENCH[K.extra] ?? 'packing', steel = /^(food|cold|care|lab|chem|bar)$/.test(K.extra);
    K.legs(IRON, K.h - 0.05, 0.06, 0.06);
    K.box(steel ? STEEL : BIRCH, 0, K.h - 0.05, 0, K.w, 0.05, K.d, steel ? 'metal' : 'wood', '');
    K.box(IRON, 0, 0.18, 0, K.w - 0.2, 0.03, K.d - 0.2, 'metal', '');
    fill(K, PILES[K.extra] ?? 'cartons', -0.2, 0.21, K.w - 0.8, 0.36, 0.42, 0);
    dress(K, t, K.v, K.h, K.w - 0.2, K.d - 0.16);
  }],
  cart: ['crates', [1.0, 0.95, 0.6], (K) => {
    const c = K.cyc([0x3a3e44, 0x7a8088, 0x2e4a78]);
    K.casters(); K.box(c, 0, 0.12, 0, K.w, 0.05, K.d, 'paint', ''); K.box(c, 0, 0.68, 0, K.w, 0.05, K.d, 'paint', '');
    for (const i of [-1, 1]) for (const j of [-1, 1]) K.box(c, i * (K.hw - 0.03), 0.1, j * (K.hd - 0.03), 0.04, 0.65, 0.04);
    for (const j of [-1, 1]) K.rod(IRON, [K.hw - 0.02, 0.72, j * 0.22], [K.hw + 0.04, 0.95, j * 0.22], 0.03, 'metal');
    K.rod(IRON, [K.hw + 0.04, 0.95, -0.22], [K.hw + 0.04, 0.95, 0.22], 0.03, 'metal');
    fill(K, PILES[K.extra] ?? 'cartons', 0, 0.73, K.w - 0.1, 0.3, 0.4);
    fill(K, 'totes', 0, 0.17, K.w - 0.15, 0.3, 0.4);
  }],
  dolly: ['crates', [0.6, 1.3, 0.6], (K) => {
    const c = K.cyc([RED, BLUE, 0xc8a02a]);
    for (const s of [-1, 1]) { K.rod(c, [s * 0.2, 0.02, 0.12], [s * 0.2, 1.28, 0.26], 0.035); K.roll(DARK, s * 0.25, 0.13, 0.2, 0.13, 0.07, 12, 0x8a8e92); }
    for (const y of [0.4, 0.8, 1.26]) K.rod(c, [-0.2, y, 0.12 + y * 0.11], [0.2, y, 0.12 + y * 0.11], 0.03);
    K.box(IRON, 0, 0, -0.08, 0.44, 0.02, 0.4, 'metal');
    K.carton(0, 0.02, -0.1, 0.46, 0.36, 0.38); K.carton(0, 0.38, -0.1, 0.4, 0.3, 0.34);
  }],
  ladder: ['crates', [0.65, 1.8, 0.8], (K) => {
    const c = K.cyc([0xd8a820, 0xd86a20]);
    for (const s of [-1, 1]) { K.rod(c, [s * 0.28, 0, -0.38], [s * 0.18, 1.75, -0.05], 0.05); K.rod(c, [s * 0.28, 0, 0.38], [s * 0.18, 1.75, 0.05], 0.04); }
    for (let i = 1; i < 6; i++) { const t = i / 6; K.box(STEEL, 0, t * 1.75, -0.38 + t * 0.33, 0.56 - t * 0.2, 0.025, 0.09, 'metal', ''); }
    K.box(DARK, 0, 1.74, 0, 0.42, 0.06, 0.18, 'paint', '');
  }],
  chairs: ['crates', [1.8, 1.6, 0.8], (K) => {
    const c = K.cyc([0x6a5a4a, 0x5a6068, 0x3a4a6a, 0x8a7a64]);
    K.casters(); K.box(IRON, 0, 0.1, 0, K.w, 0.05, K.d, 'metal', '');
    for (const s of [-1, 1]) K.box(IRON, s * (K.hw - 0.03), 0.1, 0, 0.04, 1.5, 0.04, 'metal');
    K.box(IRON, 0, 1.56, 0, K.w, 0.04, 0.04, 'metal', '');
    const n = K.fine ? 16 : 6;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const x = span(i, n, K.w - 0.16), t = K.fine ? 0.05 : 0.22;
      K.box(shade(c, i % 2 ? 0.9 : 1.05), x, 1.2, s * 0.2, t, 0.22, 0.38, 'paint', '');
      K.box(shade(c, 0.85), x + 0.02, 0.72, s * 0.2, t, 0.4, 0.38, 'paint', '');
      if (K.fine) for (const e of [-1, 1]) K.box(IRON, x, 0.35, s * 0.2 + e * 0.18, 0.025, 1.1, 0.025, 'metal', 'tb');
    }
  }],
  tables: ['crates', [1.9, 1.7, 0.9], (K) => {
    K.casters(); K.box(IRON, 0, 0.1, 0, K.w - 0.2, 0.06, K.d, 'metal', '');
    for (const s of [-1, 1]) K.box(IRON, s * 0.5, 0.1, 0, 0.05, 1.2, 0.05, 'metal');
    const n = K.fine ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const z = span(i, n, K.d - 0.2);
      if (K.v % 2) K.wheel(i % 2 ? 0xb08a5e : 0xa07c54, 0, 0.92, z, 0.76, 0.05, 20, 'wood');
      else K.box(i % 2 ? 0xc8c0b0 : 0xb8b0a0, 0, 0.2, z, 1.8, 0.76, 0.06);
    }
  }],
  household: ['crates', [1.6, 1.5, 0.7], (K) => {
    K.soft(0xd8d4c8, -0.3, 0, 0.2, 0.95, 1.5, 0.24, 0.06, 'fabric');
    K.plain(0x8a94a4, -0.3, 0.7, 0.077, 0.9, 0.06, 'fabric');
    const c = K.cyc([0x2e4a78, 0x8a2e2a, 0x2a2c30, 0x3e6a5a]);
    K.soft(c, 0.5, 0.04, 0.1, 0.48, 0.72, 0.3, 0.05); K.box(DARK, 0.5, 0.76, 0.15, 0.2, 0.2, 0.03);
    K.carton(-0.35, 0, -0.14, 0.6, 0.45, 0.4); K.tote(-0.35, 0.45, -0.14, 0.52, 0.3, 0.38);
  }],
  mopsink: ['sink', [1.5, 1.7, 0.7], (K) => {
    const x = -0.4;
    K.box(0xb8b4aa, x, 0, 0, 0.65, 0.28, 0.65); K.lid(0x7a7872, x, 0.283, 0, 0.52, 0.52);
    K.box(STEEL, x, 0.28, K.hd - 0.01, 0.65, 0.9, 0.02, 'metal');
    K.box(STEEL, x, 0.85, K.hd - 0.06, 0.22, 0.05, 0.08, 'metal'); K.tube(0x3a6a4a, [x, 0.85, K.hd - 0.1], [x + 0.1, 0.35, 0.1], 0.015, 'paint');
    K.box(IRON, 0.38, 1.35, K.hd - 0.03, 0.7, 0.06, 0.05, 'metal');
    for (let i = 0; i < 3; i++) {
      const bx = 0.14 + i * 0.24;
      K.tube([0x2e5a9a, 0xc09a68, 0xa8342a][i], [bx, 0.15, K.hd - 0.1], [bx, 1.65, K.hd - 0.08], 0.015, 'paint', 6);
      if (i === 1) K.box(0x3a3c40, bx, 0.05, K.hd - 0.12, 0.24, 0.12, 0.08); else K.cyl(0xd8d4c8, bx, 0.02, K.hd - 0.12, 0.11, 0.25, 0.04, 8, 'fabric');
    }
  }],
  bucket: ['crates', [0.9, 1.0, 0.5], (K) => {
    K.soft(0xe0b020, -0.2, 0.08, 0, 0.42, 0.32, 0.36, 0.05); K.lid(0x6a7a80, -0.2, 0.403, 0, 0.34, 0.28);
    K.box(0xc89a18, -0.3, 0.4, 0.05, 0.2, 0.2, 0.3); K.tube(0x2e5a9a, [-0.12, 0.3, 0], [-0.05, 1.45, 0.1], 0.015, 'paint', 6);
    for (const i of [-1, 1]) for (const j of [-1, 1]) K.wheel(DARK, -0.2 + i * 0.15, 0.04, j * 0.13, 0.04, 0.03, 6);
    K.M.quad('paint', 0xe8c020, [0.42, 0, -0.15], [-0.3, 0, 0], [0, 0.62, 0.15]); K.M.quad('paint', 0xd8b018, [0.12, 0, 0.15], [0.3, 0, 0], [0, 0.62, -0.15]);
    K.M.quad('paint', DARK, [0.33, 0.3, -0.082], [-0.12, 0, 0], [0, 0.14, 0.034]);
  }],
  janitor: ['crates', [1.2, 1.1, 0.6], (K) => {
    K.casters(); K.box(0x3a3e44, 0, 0.1, 0, K.w, 0.06, K.d, 'paint', '');
    K.soft(0xd8b020, -0.32, 0.3, 0, 0.48, 0.7, 0.5, 0.05, 'fabric');
    for (const i of [0, 1]) for (const j of [-1, 1]) K.box(0x3a3e44, i * 0.56, 0.1, j * 0.27, 0.04, 0.9, 0.04);
    for (const y of [0.55, 0.95]) { K.box(0x3a3e44, 0.28, y, 0, 0.6, 0.04, K.d, 'paint', ''); }
    K.row('jugs', 0.28, 0.59, -0.2, 0.5, 0.28); K.rolls(0.28, 0.99, 0, 0.5, 0.24);
  }],
  refuse: ['crates', [1.6, 1.15, 0.85], (K) => {
    for (const s of [-1, 1]) {
      const c = s < 0 ? 0x2e5a9a : K.cyc([0x3e5a44, 0x4a4e54, 0x3e6a4a]), x = s * 0.4;
      K.soft(c, x, 0.08, 0, 0.62, 0.95, 0.7, 0.06); K.soft(shade(c, 0.85), x, 1.03, -0.01, 0.68, 0.07, 0.78, 0.04);
      K.plain(0xe8e6e0, x, 0.6, -0.354, 0.3, 0.2);
      for (const i of [-1, 1]) K.roll(DARK, x + i * 0.3, 0.12, 0.3, 0.12, 0.06, 10);
    }
  }],
  hamper: ['crates', [1.1, 0.95, 0.7], (K) => {
    K.casters(); K.box(IRON, 0, 0.12, 0, K.w, 0.04, K.d, 'metal', '');
    K.soft(K.cyc([0xc8b898, 0x3a5a8a, 0x6a7a6a]), 0, 0.25, 0, K.w - 0.04, 0.65, K.d - 0.04, 0.08, 'fabric');
    for (const i of [-1, 1]) for (const j of [-1, 1]) K.box(STEEL, i * (K.hw - 0.02), 0.12, j * (K.hd - 0.02), 0.03, 0.8, 0.03, 'metal');
    for (let i = 0; i < 4; i++) K.ball(i % 2 ? 0xeceae4 : 0xdcdad2, span(i, 4, 0.8), 0.9, (i % 2) * 0.15 - 0.07, 0.18, 0.1, 0.2, 8, 'fabric');
  }],
  maid: ['crates', [1.4, 1.3, 0.6], (K) => {
    K.casters(); K.box(0x6a5a4a, 0.15, 0.1, 0, 1.0, 0.05, K.d, 'paint', '');
    for (const s of [-0.35, 0.65]) K.box(0x6a5a4a, s, 0.1, 0, 0.04, 1.0, K.d);
    for (const y of [0.15, 0.6]) { if (y > 0.2) K.box(0x6a5a4a, 0.15, y - 0.03, 0, 1.0, 0.03, K.d, 'paint', ''); for (let i = 0; i < 3; i++) K.linen(span(i, 3, 0.95) + 0.15, y, 0, 0.28, 0.3, 0.45); }
    K.box(0x6a5a4a, 0.15, 1.05, 0, 1.04, 0.04, K.d, 'paint', ''); K.boxes('soap', 0.15, 1.09, 0, 0.8, 0.2, 0.3, 0.2, 0.14);
    K.soft(0x8a7a64, -0.53, 0.3, 0, 0.32, 0.75, 0.5, 0.06, 'fabric');
  }],
  ballcage: ['crates', [1.0, 1.1, 0.7], (K) => {
    K.casters(); K.box(IRON, 0, 0.15, 0, K.w, 0.03, K.d, 'metal', '');
    for (const i of [-1, 1]) for (const j of [-1, 1]) K.box(IRON, i * (K.hw - 0.02), 0.1, j * (K.hd - 0.02), 0.03, 1.0, 0.03, 'metal');
    for (const y of [0.45, 0.75, 1.08]) { for (const j of [-1, 1]) K.box(IRON, 0, y, j * (K.hd - 0.01), K.w, 0.02, 0.02, 'metal', ''); for (const i of [-1, 1]) K.box(IRON, i * (K.hw - 0.01), y, 0, 0.02, 0.02, K.d, 'metal', ''); }
    const c = K.cyc([0xc8682a, 0xe8e6e0, 0xd8c040]);
    for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) for (const j of [-1, 1]) if (k < 2 || i !== 1) K.ball(shade(c, 0.9 + ((i + k) % 3) * 0.07), span(i, 3, 0.85), 0.31 + k * 0.25, j * 0.15, 0.13, 0.13, 0.13, 8);
  }],
  gymmats: ['crates', [1.8, 0.8, 1.0], (K) => {
    const c = K.cyc([0x2e4a8a, 0x8a2e2e, 0x2e6a5a]);
    for (let i = 0; i < 6; i++) K.soft(shade(c, i % 2 ? 0.88 : 1), -0.2 + (i % 2) * 0.02, i * 0.1, 0, 1.35, 0.1, 0.95, 0.04);
    for (let i = 0; i < 4; i++) K.cyl(0xe86a1a, 0.7, i * 0.06, -0.2, 0.14, 0.4, 0.03, 10);
    K.cyl(0xe86a1a, 0.7, 0, 0.25, 0.14, 0.4, 0.03, 10);
  }],
  flammable: ['cabinet', [1.1, 1.65, 0.5], (K) => {
    K.box(0xd8a820, 0, 0.05, 0, K.w, K.h - 0.05, K.d); K.box(DARK, 0, 0, 0, K.w - 0.1, 0.05, K.d - 0.1);
    K.plain(0x6a5010, 0, 0.1, -K.hd - 0.003, 0.012, K.h - 0.15);
    K.sign(K.face('flammable'), -0.27, 1.15, -K.hd - 0.005, 0.46, 0.16); K.sign(K.face('flammable'), 0.27, 1.15, -K.hd - 0.005, 0.46, 0.16);
    for (const s of [-1, 1]) K.box(STEEL, s * 0.06, 0.8, -K.hd - 0.015, 0.025, 0.16, 0.03, 'metal', '');
  }],
  cylinders: ['crates', [1.3, 1.6, 0.4], (K) => {
    K.box(IRON, 0, 1.0, K.hd - 0.02, K.w, 0.08, 0.04, 'metal', '');
    for (let i = 0; i < 4; i++) {
      const x = span(i, 4, K.w), c = K.cyc([0x3e6a48, 0x2a2c30, 0x34567e, 0x8a8e92, 0x7a3a2a], i);
      K.G.lathe(c, x, 0, 0, [[0.115, 0], [0.115, 1.3], [0.09, 1.4], [0.04, 1.46]], { n: 10, m: 'paint' });
      K.cyl(STEEL, x, 1.45, 0, 0.045, 0.14, 0.04, 8, 'metal'); K.plain(0xe8e6e0, x, 0.8, -0.118, 0.1, 0.12);
    }
    K.rod(STEEL, [-K.hw, 1.05, -0.13], [K.hw, 1.05, -0.13], 0.015, 'metal');
  }],
  freezer: ['fridge', [0.9, 1.98, 0.85], (K) => {
    K.soft(0xe4e4e0, 0, 0.06, 0.02, K.w, K.h - 0.06, K.d - 0.04, 0.03);
    K.sign(K.face('louvre'), 0, 0.1, -K.hd + 0.037, K.w - 0.15, 0.28);
    K.box(0xd8d8d4, 0, 0.45, -K.hd + 0.03, K.w - 0.06, 1.48, 0.04);
    K.box(IRON, K.hw - 0.12, 1.0, -K.hd - 0.01, 0.04, 0.4, 0.05, 'metal', '');
    K.front('gauge', -0.1, 1.5, -K.hd + 0.006, 0.24, 0.16); K.plain(BLUE, 0, 1.8, -K.hd + 0.006, K.w - 0.1, 0.06);
  }],
  kegs: ['crates', [1.4, 1.3, 0.55], (K) => {
    K.legs(IRON, 0.7, 0.04); for (const y of [0.08, 0.7]) K.box(IRON, 0, y - 0.04, 0, K.w, 0.04, K.d, 'metal', '');
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
      if (j && i === K.v % 3) continue;
      const x = span(i, 3, K.w - 0.05), y = j ? 0.7 : 0.08;
      K.cyl(STEEL, x, y, 0, 0.2, 0.58, 0.2, 14, 'metal');
      for (const q of [0.15, 0.4]) K.cyl(0x8a8e92, x, y + q, 0, 0.207, 0.03, 0.207, 14, 'metal');
      K.cyl(DARK, x, y + 0.58, 0, 0.04, 0.02, 0.04, 8);
    }
  }],
  garments: ['clothes_rack', [1.5, 1.65, 0.6], (K) => {
    K.casters(K.w, 0.5); for (const s of [-1, 1]) { K.box(STEEL, s * (K.hw - 0.05), 0.1, 0, 0.03, 1.55, 0.03, 'metal'); K.box(STEEL, s * (K.hw - 0.05), 0.1, 0, 0.04, 0.03, 0.55, 'metal', ''); }
    K.box(STEEL, 0, 1.62, 0, K.w - 0.08, 0.03, 0.03, 'metal', '');
    hangers(K.G, K.w - 0.25, 1.6, 0.5, K.v);
  }],
  canvases: ['crates', [1.8, 1.8, 0.9], (K) => {
    K.box(OAK, 0, 0, 0, K.w, 0.12, K.d, 'wood'); K.box(OAK, 0, 1.75, 0, K.w, 0.05, K.d, 'wood', '');
    const n = 7;
    for (let i = 0; i <= n; i++) for (const j of [-1, 1]) K.box(BIRCH, -K.hw + (i * K.w) / n, 0.1, j * (K.hd - 0.03), 0.03, 1.68, 0.03, 'wood');
    for (let i = 0; i < n; i++) {
      if (K.r() < 0.2) continue;
      const x = span(i, n, K.w), h = K.in(0.8, 1.5), d = K.in(0.6, 0.85);
      K.box(0xe4dcc8, x, 0.12, 0, 0.04, h, d, 'fabric');
      K.M.quad('sign', 0xffffff, [x + 0.024, 0.14, d / 2 - 0.02], [0, 0, -(d - 0.04)], [0, h - 0.04, 0], K.art(i % 2 ? 'sketch' : 'glaze', i));
    }
  }],
  roadcases: ['crates', [1.5, 1.2, 0.7], (K) => {
    const one = (x: number, y: number, w: number, h: number, d: number) => {
      K.box(0x26282c, x, y, 0, w, h, d, 'paint', '');
      for (const q of [0, h - 0.03]) K.box(STEEL, x, y + q, 0, w + 0.01, 0.03, d + 0.01, 'metal', '');
      for (const s of [-1, 1]) { K.box(STEEL, x + s * (w / 2 - 0.01), y, -d / 2 + 0.01, 0.03, h, 0.03, 'metal'); K.plain(STEEL, x + s * w * 0.25, y + h * 0.6, -d / 2 - 0.004, 0.08, 0.1, 'metal'); }
    };
    K.casters(K.w, K.d); one(-0.35, 0.1, 0.75, 0.6, 0.65); one(-0.35, 0.7, 0.7, 0.45, 0.6); one(0.4, 0.1, 0.65, 0.95, 0.6);
  }],
  deposit: ['cabinet', [1.5, 2.0, 0.6], (K) => {
    K.box(0x7a7e82, 0, 0, 0, K.w, K.h, K.d, 'metal');
    for (const s of [-1, 1]) K.sign(K.face('deposit', s + 1), s * 0.36, 0.15, -K.hd - 0.004, 0.7, 1.8);
  }],
  unit: ['cabinet', [2.4, 2.4, 1.2], (K) => {
    K.box(0xb8b6b0, 0, 0, 0.03, K.w, K.h, K.d - 0.06, 'metal');
    for (const s of [-1, 1]) K.box(0xc8c6c0, s * (K.hw - 0.1), 0, -K.hd + 0.03, 0.2, K.h, 0.06, 'metal');
    K.box(0xa8a6a0, 0, K.h - 0.3, -K.hd + 0.03, K.w - 0.4, 0.3, 0.06, 'metal', '');
    K.sign(face(K.atlas, 'rollup', +K.extra || 0, K.scale), 0, 0, -K.hd + 0.056, K.w - 0.4, K.h - 0.3);
    K.sign(plate(K.atlas, `UNIT ${100 + K.v * 7 + 3}`, 0xf0eee6, 0x222222, K.scale), 0, K.h - 0.22, -K.hd - 0.004, 0.6, 0.12);
  }],

   
  sorter: ['cabinet', [1.8, 1.9, 0.7], (K) => {
    const c = K.cyc([OAK, 0x8a6a4a, 0x6a7078]), m: Mat = c === 0x6a7078 ? 'paint' : 'wood';
    K.box(c, 0, 0, 0.05, K.w, 0.88, K.d - 0.1, m);
    for (let i = 0; i < 3; i++) { K.plain(shade(c, 0.85), span(i, 3, K.w - 0.06), 0.12, -K.hd + 0.097, 0.52, 0.68, m); K.box(STEEL, span(i, 3, K.w - 0.06) + 0.2, 0.6, -K.hd + 0.085, 0.02, 0.12, 0.02, 'metal', ''); }
    K.box(0xd8d0c0, 0, 0.88, 0, K.w, 0.04, K.d, 'paint', '');
    const z = K.hd - 0.17, y0 = 1.05, H = K.h - y0;
    K.box(shade(c, 0.55), 0, y0, K.hd - 0.01, K.w, H, 0.02, m);
    const cols = 6, rows = 5, cw = K.w / cols, rh = H / rows;
    for (let i = 0; i <= cols; i++) K.box(c, -K.hw + i * cw, y0, z, 0.02, H, 0.34, m, 'tb');
    for (let j = 0; j <= rows; j++) K.box(c, 0, y0 + j * rh - 0.01, z, K.w, 0.02, 0.34, m, '');
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = -K.hw + (i + 0.5) * cw, y = y0 + j * rh + 0.01;
      if (K.fine) K.plain(0xf0eee6, x, y - 0.018, z - 0.173, 0.1, 0.016);
      if (K.r() < 0.6) K.box(K.of([0xf2f0e8, 0xd8b888, 0xe8e4d8, 0xc8d4e0]), x, y, z - 0.02, 0.22, K.in(0.02, 0.09), 0.28);
    }
    K.box(0xd8b888, -0.4, 0.92, -0.15, 0.3, 0.04, 0.24); K.carton(0.45, 0.92, -0.15, 0.36, 0.22, 0.28);
  }],
  mailcart: ['crates', [1.2, 1.0, 0.75], (K) => {
    K.casters(); K.box(OAK, 0, 0.12, 0, K.w, 0.06, K.d, 'wood', '');
    K.soft(K.cyc([0xd8d0bc, 0xc8a878, 0x4a6a94]), 0, 0.3, 0, K.w - 0.04, 0.6, K.d - 0.04, 0.06, 'fabric');
    for (const i of [-1, 1]) for (const j of [-1, 1]) K.box(STEEL, i * (K.hw - 0.02), 0.15, j * (K.hd - 0.02), 0.03, 0.8, 0.03, 'metal');
    K.carton(-0.25, 0.86, 0, 0.45, 0.2, 0.4); K.carton(0.25, 0.86, 0.05, 0.35, 0.14, 0.3, 'case3');
  }],

   
  boiler: ['machine', [1.8, 2.8, 1.2], (K) => {
    const c = K.cyc([0x7a4a40, 0x4a6078, 0x56705f, 0x7a8088]);
    K.box(0x8a8884, 0, 0, 0, K.w, 0.1, K.d, 'concrete');
    K.box(c, -0.15, 0.1, 0, 1.3, 1.55, 1.0); K.box(shade(c, 0.7), -0.15, 1.65, 0, 1.34, 0.05, 1.04, 'paint', '');
    for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) K.box(shade(c, 0.8), -0.15 + s * 0.655, 0.2, -0.4 + i * 0.2, 0.02, 1.35, 0.03); K.box(shade(c, 0.75), -0.15 + s * 0.62, 0.1, -0.505, 0.06, 1.55, 0.02); }
    K.box(shade(c, 0.8), -0.15, 0.25, -0.505, 1.0, 0.9, 0.02);
    K.sign(K.face('louvre'), -0.15, 0.35, -0.518, 0.6, 0.3);
    K.box(0x8a8e92, -0.15, 1.25, -0.53, 0.5, 0.28, 0.06); K.front('gauge', -0.15, 1.28, -0.563, 0.36, 0.22);
    K.wheel(DARK, -0.15, 0.9, -0.54, 0.16, 0.06, 14); K.wheel(0x8a4a20, -0.15, 0.9, -0.575, 0.06, 0.01, 10);
    K.riser(STEEL, -0.3, 1.65, 0.1, 0.16, 'metal');
    K.riser(0xc8c4b8, 0.7, 0.6, -0.2, 0.06); K.riser(0x8a9098, 0.7, 0.9, 0.25, 0.06); K.cyl(0x9a4a40, 0.7, 1.9, -0.2, 0.064, 0.12, 0.064, 10); K.cyl(0x4a6a90, 0.7, 1.9, 0.25, 0.064, 0.12, 0.064, 10);
    K.tube(0xc8c4b8, [0.5, 0.6, -0.2], [0.7, 0.6, -0.2], 0.06, 'paint'); K.tube(0x8a9098, [0.5, 0.9, 0.25], [0.7, 0.9, 0.25], 0.06, 'paint');
    K.roll(0x2e6a4a, 0.7, 1.2, -0.2, 0.1, 0.3, 10); K.valve(0.7, 1.6, -0.3); K.gauge(0.3, 1.4, -0.53);
  }],
  tank: ['machine', [0.9, 2.8, 0.9], (K) => {
    const c = K.cyc([0xd8d6cc, 0x8a9098, 0xc8c0b0, 0x5a7088]);
    K.cyl(0x8a8884, 0, 0, 0, 0.44, 0.08, 0.44, 16, 'concrete');
    K.G.most = 14; K.G.lathe(c, 0, 0.08, 0, [[0.38, 0], [0.38, 1.6], [0.34, 1.7], [0.2, 1.76], [0.01, 1.78]], { n: 14, m: 'paint' });
    for (const y of [0.5, 1.3]) K.cyl(shade(c, 0.8), 0, y, 0, 0.385, 0.03, 0.385, 14);
    K.plain(0xe0c040, 0, 0.95, -0.386, 0.18, 0.22); K.plain(BLUE, 0, 1.45, -0.386, 0.22, 0.1); K.box(DARK, 0, 0.3, -0.39, 0.18, 0.16, 0.06);
    K.riser(COPPER, -0.18, 1.8, 0, 0.025, 'metal'); K.riser(COPPER, 0.18, 1.8, 0, 0.025, 'metal'); K.riser(STEEL, 0, 1.8, 0.12, 0.07, 'metal');
    K.cyl(RED, -0.18, 2.0, 0, 0.035, 0.1, 0.035, 8); K.cyl(BLUE, 0.18, 2.0, 0, 0.035, 0.1, 0.035, 8);
  }],
  pumps: ['machine', [2.0, 2.8, 1.1], (K) => {
    K.box(0x8a8884, 0, 0, 0, K.w, 0.12, K.d, 'concrete');
    const c = K.cyc([0x4a6a90, 0x4a6a58, 0x8a5048]);
    for (const s of [-1, 1]) {
      const z = s * 0.27;
      K.box(IRON, 0, 0.12, z, 1.4, 0.1, 0.36, 'metal');
      K.roll(c, 0.3, 0.45, z, 0.17, 0.55, 14); K.roll(YELLOW, -0.08, 0.45, z, 0.1, 0.2, 10);
      K.roll(shade(c, 0.8), -0.35, 0.45, z, 0.22, 0.22, 14);
      K.riser(s < 0 ? 0xc8c4b8 : 0x6a8098, -0.35, 0.6, z, 0.07);
      K.tube(0xd8d4c8, [-0.46, 0.45, z], [-0.8, 0.45, z], 0.07, 'paint', 10); K.riser(s < 0 ? 0x6a8098 : 0xc8c4b8, -0.8, 0.4, z, 0.07);
      K.cyl(DARK, -0.35, 1.1, z, 0.1, 0.12, 0.1, 10); K.valve(-0.35, 1.16, z - 0.14); K.gauge(-0.8, 1.4, z - 0.1);
    }
    K.box(0x8a9094, 0.85, 1.0, 0, 0.25, 0.5, 0.2); K.box(IRON, 0.85, 0.1, 0, 0.06, 0.9, 0.06, 'metal'); K.front('gauge', 0.85, 1.2, -0.104, 0.18, 0.18);
  }],
  chiller: ['machine', [3.0, 2.8, 1.4], (K) => {
    const c = K.cyc([0x3e6a5a, 0x34567e, 0x6a7078]);
    K.box(0x8a8884, 0, 0, 0, K.w, 0.1, K.d, 'concrete');
    for (const s of [-1, 1]) { K.roll(0x3a3e44, 0, 0.55, s * 0.33, 0.32, 2.6, 16, 0x5a6068); for (const x of [-1, 1]) K.box(IRON, x, 0.1, s * 0.33, 0.1, 0.3, 0.5, 'metal'); }
    K.roll(c, 0.2, 1.3, 0.2, 0.3, 1.4, 16); K.ball(c, -0.5, 1.3, 0.2, 0.15, 0.3, 0.3, 12);
    for (const x of [-0.3, 0.7]) K.box(IRON, x, 0.8, 0.2, 0.1, 0.3, 0.4, 'metal');
    K.box(0xb8bcc0, -0.9, 0.95, -0.5, 0.8, 0.7, 0.3); K.front('laptop', -0.95, 1.2, -0.654, 0.4, 0.28); K.wheel(RED, -0.62, 1.3, -0.66, 0.04, 0.03, 8);
    for (const x of [1.1, -1.2]) { K.riser(0xd8d4c8, x, 0.8, 0.33, 0.12); K.cyl(0x2e5a9a, x, 1.9, 0.33, 0.125, 0.15, 0.125, 10); }
    K.gauge(0.2, 1.0, -0.66); K.gauge(0.5, 1.0, -0.66);
  }],
  duct: ['board', [1.2, 1.0, 0.8], (K) => {
    K.box(0xa4a8ac, 0, 0, 0, K.w, K.h, K.d, 'metal', 'tb');
    for (let y = 0.05; y < K.h; y += 0.9) K.box(0x84888c, 0, y, 0, K.w + 0.04, 0.04, K.d + 0.04, 'metal', '');
  }, 2.1],
  manifold: ['machine', [2.4, 2.8, 0.4], (K) => {
    for (const x of [-1, 1]) K.box(IRON, x, 0, K.hd - 0.03, 0.05, Math.min(K.h, 2.6), 0.05, 'metal');
    const C = [0x9a4a40, 0x4a6a90, 0xc8c4b8, 0xb89a50];
    for (let i = 0; i < 4; i++) {
      const y = 0.7 + i * 0.4, r = i === 2 ? 0.08 : 0.045;
      K.roll(C[(i + K.v) % 4], 0, y, 0.05, r, K.w, 10);
      const x = -0.7 + i * 0.45;
      K.roll(DARK, x, y, 0.05, r + 0.03, 0.12, 10); K.valve(x, y, -0.1);
      if (i % 2) K.gauge(x + 0.3, y + 0.14, -0.02);
    }
    K.riser(COPPER, 1.1, 0.7, 0.05, 0.03, 'metal'); K.riser(0xd8d4c8, -1.1, 1.5, 0.05, 0.07);
  }],
  switchgear: ['machine', [2.4, 2.8, 0.8], (K) => {
    const H = Math.min(2.2, K.h), n = Math.max(1, Math.round(K.w / 0.8)), s = K.w / n;
    K.box(0x7e8488, 0, 0.08, 0, K.w, H - 0.08, K.d); K.box(DARK, 0, 0, 0, K.w - 0.04, 0.08, K.d - 0.04);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, K.w);
      K.sign(K.face('switchgear', i), x, 0.1, -K.hd - 0.004, s - 0.02, H - 0.14);
      for (const o of [-0.15, 0, 0.15]) K.riser(STEEL, x + o, H, 0.1, 0.03, 'metal');
    }
    K.M.quad('sign', 0xffffff, [K.hw, 0.012, -K.hd - 0.9], [-K.w, 0, 0], [0, 0, 0.1], K.face('stripes'));
  }],
  transformer: ['machine', [1.1, 1.4, 0.8], (K) => {
    K.box(0x7e8488, 0, 0.05, 0, K.w, K.h - 0.1, K.d); K.box(0x6a7074, 0, K.h - 0.05, 0, K.w + 0.04, 0.05, K.d + 0.04, 'paint', '');
    K.sign(K.face('louvre'), 0, 0.15, -K.hd - 0.004, 0.8, 0.35); K.sign(K.face('louvre'), 0, 0.95, -K.hd - 0.004, 0.8, 0.3);
    K.sign(face(K.atlas, 'caution', 0, K.scale), 0, 0.58, -K.hd - 0.004, 0.24, 0.3);
  }],
  netrack: ['server_rack', [0.7, 2.8, 0.8], (K) => {
    K.box(DARK, 0, 0, 0, K.w, 0.06, K.d);
    for (const s of [-1, 1]) K.box(0x3a3e44, s * (K.hw - 0.03), 0, 0, 0.05, 2.1, 0.3, 'metal');
    K.box(0x1e2024, 0, 0.1, 0, K.w - 0.1, 1.95, 0.5);
    K.sign(K.face('patch'), 0, 0.12, -0.254, K.w - 0.1, 1.9);
    K.M.quad('sign', 0xaaaaaa, [-K.hw + 0.05, 0.12, 0.254], [K.w - 0.1, 0, 0], [0, 1.9, 0], K.face('patch', 1));
    K.box(0x3a3e44, 0, 2.05, 0, K.w, 0.05, 0.3, 'metal', '');
    if (K.h > 2.3) { K.box(0xd8b020, 0, 2.3, 0, K.w, 0.08, 0.3, 'paint', ''); K.box(0x3a7ad0, 0, 2.1, 0.05, 0.12, 0.2, 0.1); }
  }],
  crac: ['machine', [1.6, 2.0, 0.9], (K) => {
    K.box(0xc8c8c2, 0, 0, 0, K.w, K.h, K.d);
    for (const s of [-1, 1]) { K.sign(K.face('louvre'), s * 0.38, 1.45, -K.hd - 0.004, 0.6, 0.4); K.sign(K.face('louvre'), s * 0.38, 0.15, -K.hd - 0.004, 0.6, 0.4); }
    K.plain(0x8a8a84, 0, 0.05, -K.hd - 0.004, 0.012, 1.9); K.front('laptop', -0.4, 0.95, -K.hd - 0.005, 0.25, 0.18);
    K.plain(BLUE, 0.4, 1.05, -K.hd - 0.005, 0.4, 0.06);
  }],
  ups: ['machine', [0.8, 1.9, 0.9], (K) => {
    K.box(0x34383e, 0, 0, 0, K.w, K.h, K.d);
    K.front('laptop', 0, 1.35, -K.hd - 0.004, 0.3, 0.2); K.plain(0x4ac870, 0, 1.25, -K.hd - 0.004, 0.3, 0.02, 'glow');
    for (let i = 0; i < 8; i++) K.plain(0x1a1c1e, 0, 0.2 + i * 0.1, -K.hd - 0.004, 0.6, 0.05);
  }],

   
  plate: ['board', [1.5, 0.3, 0.03], (K) => {
    const [bg, fg, text] = K.extra.split(','), b = parseInt(bg, 16) || DARK;
    K.box(shade(b, 0.7), 0, 0, 0, K.w, K.h, K.d, 'paint', '');
    K.sign(plate(K.atlas, text ?? 'STORAGE', b, parseInt(fg, 16) || 0xffffff, K.scale), 0, 0.005, -K.hd - 0.003, K.w - 0.01, K.h - 0.01);
  }, 2.15],
  notices: ['board', [1.2, 0.8, 0.03], (K) => { K.box(0x8a8e92, 0, 0, 0, K.w, K.h, K.d, 'metal', ''); K.sign(K.face('notices'), 0, 0.03, -K.hd - 0.003, K.w - 0.06, K.h - 0.06); }, 1.2],
  caution: ['board', [0.3, 0.38, 0.01], (K) => K.sign(face(K.atlas, 'caution', +K.extra || 0, K.scale), 0, 0, -K.hd - 0.003, K.w, K.h), 1.4],
  log: ['board', [0.5, 0.34, 0.02], (K) => { K.sign(K.face('log'), -0.12, 0, -K.hd, 0.24, 0.32); K.sign(K.face('log', 1), 0.14, 0.02, -K.hd, 0.22, 0.3); }, 1.35],
  extinguisher: ['board', [0.3, 0.9, 0.18], (K) => {
    K.cyl(0xc0201a, 0, 0, 0, 0.075, 0.45, 0.075, 12); K.cyl(0xc0201a, 0, 0.45, 0, 0.075, 0.06, 0.03, 12);
    K.box(DARK, 0, 0.51, 0, 0.14, 0.05, 0.04); K.plain(0xf0eee6, 0, 0.15, -0.078, 0.09, 0.14);
    K.tube(DARK, [0.05, 0.5, 0], [0.1, 0.15, -0.03], 0.012, 'paint', 5);
    K.sign(plate(K.atlas, 'FIRE EXTINGUISHER', 0xb82a22, 0xffffff, K.scale), 0, 0.72, K.hd - 0.005, 0.4, 0.08);
  }, 0.9],
  firstaid: ['board', [0.45, 0.4, 0.14], (K) => {
    K.box(0xeeeee8, 0, 0, 0, K.w, K.h, K.d, 'paint', '');
    K.plain(0x2e8a4a, 0, 0.17, -K.hd - 0.003, 0.2, 0.06); K.plain(0x2e8a4a, 0, 0.1, -K.hd - 0.004, 0.06, 0.2);
  }, 1.3],
} satisfies Record<string, Gear>;
export type Piece = keyof typeof GEAR;

export function gear(what: Piece, room: number, tint = 0, extra = '', size?: V): Fitted {
  const [kind, s, , hang] = GEAR[what] as Gear, [w, h, d] = size ?? s;
  return { kind, src: `ws_${what}`, x: 0, z: 0, y: hang ?? 0, yaw: 0, w, h, d, solid: hang === undefined, tint: Math.abs(tint) % 12, room, fix: extra ? `ws:${what}:${extra}` : `ws:${what}` };
}

export function drawStores(M: Mesher, it: Fitted, atlas: Sheet, fine = true, scale = 1): boolean {
  if (!it.fix?.startsWith('ws:')) return false;
  const [, what, extra = ''] = it.fix.split(':');
  if (!Object.hasOwn(GEAR, what)) return false;
  const m = new Mesher();
  (GEAR[what as Piece] as Gear)[2](new Kit(m, fine, it, atlas, scale, extra));
  const into = m.buf('paint');
  for (const k of ['wood', 'fabric', 'gloss', 'concrete', 'glow', 'metal'] as Mat[]) {
    const b = m.bufs.get(k);
    if (!b) continue;
    const o = into.n;
    for (const v of b.pos) into.pos.push(v);
    for (const v of b.nor) into.nor.push(v);
    for (const v of b.uv) into.uv.push(v);
    for (const v of b.col) into.col.push(v);
    for (const i of b.idx) into.idx.push(o + i);
    m.bufs.delete(k);
  }
  for (const [k, b] of m.bufs) M.bufs.set(k, b);
  return true;
}
