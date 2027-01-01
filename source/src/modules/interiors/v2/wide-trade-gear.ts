
import type { Item } from '../furnish.ts';
import { Mesher, rgb, shade, type Mat, type UV } from '../mesher.ts';
import type { Sheet } from './rule-workshop-art.ts';
import { cell } from './stock-atlas.ts';
import { legs } from './stock-draw.ts';
import { shelve, type Line } from './stock-goods.ts';
import { Pen, type V } from './stock-pen.ts';
import { drawStock } from './wide-trade-stock.ts';
import { picture, plate, type Picture } from './wide-trade-art.ts';

export type Fitted = Item & { fix?: string };

const STEEL = 0xa8acb0, IRON = 0x6a6e74, DARK = 0x2a2c30, OAK = 0x9a7450, PINE = 0xb89468, WALNUT = 0x6a4a34, RED = 0xa83a32, BLUE = 0x2f5a8a, YELLOW = 0xd0a23a, GREEN = 0x3e6a3a;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

class Brush extends Pen {
  w: number; h: number; d: number; hw: number; hd: number; v: number; sheet: Sheet; scale: number; extra: string;
  constructor(M: Mesher, fine: boolean, it: Item, sheet: Sheet, scale: number, extra: string) {
    super(M, fine, (Math.abs(it.tint) % 12) + 5);
    this.w = it.w; this.h = it.h; this.d = it.d; this.hw = it.w / 2; this.hd = it.d / 2; this.v = Math.abs(it.tint) % 12;
    this.sheet = sheet; this.scale = scale; this.extra = extra;
  }
  cyc<T>(l: readonly T[], i = 0) { return l[Math.abs(this.v + i) % l.length]; }
  img(a: Picture, i = 0) { return picture(this.sheet, a, this.v + i, this.scale); }
  sign(uv: UV, x: number, y: number, z: number, w: number, h: number) { this.pic(uv, x, y, z, w, h, 0xffffff, 'sign', 0.9, 1); }
  lie(uv: UV, x: number, y: number, z: number, w: number, d: number) { this.flat(uv, x, y, z, w, d, 0xffffff, 'sign'); }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint', r = 0.04) {
    if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.box(c, x, y, z, w, h, d, m);
  }
  wrap(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number, c = 0xffffff) {
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, up: V = [0, h, 0], M = this.M;
    M.quad('sign', c, [X1, y + h, Z0], [-w, 0, 0], [0, 0, d], uv);
    M.quad('sign', c, [X1, y, Z0], [-w, 0, 0], up, uv, 0.8, 0.95);
    M.quad('sign', c, [X0, y, Z1], [w, 0, 0], up, uv, 0.8, 0.95);
    M.quad('sign', c, [X1, y, Z1], [0, 0, -d], up, uv, 0.7, 0.85);
    M.quad('sign', c, [X0, y, Z0], [0, 0, d], up, uv, 0.7, 0.85);
  }
  heap(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.M.quad('sign', 0xe0d8c8, [x + w / 2, y, z - d / 2], [-w, 0, 0], [0, h, d / 2], uv, 0.85, 1);
    this.M.quad('sign', 0xe0d8c8, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, h, -d / 2], uv, 0.8, 0.95);
  }
  roll(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'metal', n = 12, cap = c) {
    const b = this.M.buf(m), C = rgb(c), K = rgb(cap), n0 = b.n, seg = this.fine ? n : 6, a0 = x - len / 2, a1 = x + len / 2;
    for (let i = 0; i <= seg; i++) {
      const g = (i / seg) * Math.PI * 2, u = Math.cos(g), s = Math.sin(g);
      this.M.vert(b, a0, y + u * r, z + s * r, 0, u, s, a0, g * r, C); this.M.vert(b, a1, y + u * r, z + s * r, 0, u, s, a1, g * r, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
    }
    for (const [a, e] of [[a0, -1], [a1, 1]]) {
      const o = this.M.vert(b, a, y, z, e, 0, 0, 0, 0, K);
      for (let i = 0; i <= seg; i++) {
        const g = (i / seg) * Math.PI * 2, u = Math.cos(g) * r, s = Math.sin(g) * r;
        this.M.vert(b, a, y + u, z + s, e, 0, 0, u, s, K);
        if (i) { if (e > 0) b.idx.push(o, o + i, o + i + 1); else b.idx.push(o, o + i + 1, o + i); }
      }
    }
  }
  wheel(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'metal', n = 12, cap = c) { this.sub(x, z, Math.PI / 2, () => this.roll(c, 0, y, 0, r, len, m, n, cap)); }
  tyre(x: number, y: number, z: number, r: number, len: number, hub = STEEL) { this.wheel(0x1e1e1e, x, y, z, r, len, 'paint', 14); this.wheel(hub, x, y, z, r * 0.55, len + 0.012, 'paint', 10); }
  bale(x: number, y: number, z: number, w = 0.95, d = 0.46, k = 0) {
    this.wrap(this.img('straw', k), x, y, z, w, 0.36, d, [0xffffff, 0xf0e8d8, 0xe4dcc8][(k + this.v) % 3]);
    if (this.fine) for (const s of [-1, 1]) {
      if (w > d) this.box(0x8a4a2a, x, y + 0.36, z + s * d * 0.25, w, 0.006, 0.015); else this.box(0x8a4a2a, x + s * w * 0.25, y + 0.36, z, 0.015, 0.006, d);
    }
  }
  pail(c: number, x: number, y: number, z: number, r = 0.15, h = 0.32, fill?: number) {
    this.cyl(c, x, y, z, r * 0.8, h, r, 10, 'gloss');
    this.disc(fill ?? shade(c, 0.55), x, y + h + 0.003, z, r * 0.88, 10);
  }
  sack(x: number, y: number, z: number, w = 0.62, d = 0.42, k = 0) {
    this.box(0xa89878, x, y, z, w, 0.15, d, 'fabric');
    this.flat(this.img('feedbag', k), x, y + 0.153, z, w - 0.06, d - 0.06, 0xc8c0b0, 'sign');
  }
  can(x: number, y: number, z: number, s = 1) {
    this.lathe(STEEL, x, y, z, [[0.16 * s, 0], [0.16 * s, 0.4 * s], [0.1 * s, 0.5 * s], [0.1 * s, 0.58 * s], [0.12 * s, 0.6 * s], [0.12 * s, 0.64 * s]], { n: 12, m: 'metal', cap: true });
  }
  coil(c: number, x: number, y: number, z: number, r = 0.2) { this.wheel(c, x, y, z, r, 0.07, 'paint', 14, c); this.wheel(shade(c, 0.7), x, y, z - 0.004, r * 0.82, 0.07, 'paint', 12); this.wheel(0x3a2e24, x, y, z - 0.008, r * 0.6, 0.07, 'paint', 10); }
  carton(x: number, y: number, z: number, w: number, h: number, d: number, k = 0) { this.wrap(this.img('carton', k), x, y, z, w, h, d); }
  rack(rows: number, c = 0x5a6068) {
    const { w, h, d } = this, step = (h - 0.15) / rows, ys: number[] = [];
    legs(this, c, w, d, h, 0.045);
    for (let i = 0; i < rows; i++) { const y = 0.12 + i * step; this.box(0x8a8478, 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.02, 'metal'); ys.push(y); }
    return { ys, step: step - 0.05 };
  }
  casters(w: number, d: number) { for (const i of [-1, 1]) for (const j of [-1, 1]) this.wheel(DARK, i * (w / 2 - 0.08), 0.06, j * (d / 2 - 0.06), 0.06, 0.04, 'paint', 8); }
  gear(c: number, x0: number, x1: number, y: number, r: number, hub: number) {
    const mid = (x0 + x1) / 2;
    this.box(DARK, mid, y - 0.12, 0, x1 - x0, 0.12, 0.9, 'metal');
    for (const x of [x0 + 0.5, x1 - 0.5]) for (const s of [-1, 1]) this.tyre(x, r, s * (this.hd - 0.14), r, 0.24, hub);
    this.rod(c, [x0, y - 0.1, 0], [-this.hw + 0.05, 0.45, 0], 0.09, 'gloss');
    this.box(DARK, -this.hw + 0.3, 0, 0, 0.06, 0.5, 0.06, 'metal');
  }
}

type Draw = (p: Brush) => void;
type Gear = [string, V, Draw, ('hang' | 'flat')?];
const board = (a: Picture, c = WALNUT, w = 1.2): Gear => ['board', [w, +(w / 1.5).toFixed(2), 0.04], (p) => {
  p.box(c, 0, 0, 0, p.w, p.h, p.d, 'wood'); p.sign(p.img(a), 0, 0.04, -p.hd - 0.003, p.w - 0.08, p.h - 0.08);
}, 'hang'];
const stocked = (lines: Line[], c: number): Gear => ['shelf', [1.8, 2.0, 0.5], (p) => {
  const { ys, step } = p.rack(4, c);
  ys.forEach((y, i) => shelve(p, lines[(i + p.v) % lines.length], p.v * 7 + i, p.w - 0.12, y, -p.hd + 0.02, p.d - 0.06, step));
}];

export const KIT = {
  bales: ['hay_stack', [2.0, 1.44, 1.0], (p) => {
    const rows = Math.max(1, Math.round(p.h / 0.36));
    for (let j = 0; j < rows; j++) {
      const y = j * 0.36, last = j === rows - 1 && rows > 1;
      if (j % 2) { for (let i = 0; i < 4; i++) if (!last || i < 3 - (p.v % 2)) p.bale(span(i, 4, p.w), y, 0, 0.48, 0.96, i + j); }
      else for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) if (!last || i + k < 2) p.bale((i - 0.5) * 1.0 + (k ? 0.02 : -0.02), y, (k - 0.5) * 0.49, 0.96, 0.47, i + j + k);
    }
  }],
  roundbale: ['hay_stack', [1.5, 1.5, 1.3], (p) => {
    p.wheel(0xa88a48, 0, 0.75, 0, 0.75, 1.25, 'fabric', 18, 0xb89a58);
    const uv = p.img('straw'), b = p.M.buf('sign'), C = rgb(0xffffff), cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2;
    for (const e of [-1, 1]) {
      const z = e * 0.63, o = p.M.vert(b, 0, 0.75, z, 0, 0, e, cu, cv, C);
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
        p.M.vert(b, x * 0.73, 0.75 + y * 0.73, z, 0, 0, e, cu + (x * (uv[2] - uv[0])) / 3, cv + (y * (uv[3] - uv[1])) / 2, C);
        if (i) { if (e > 0) b.idx.push(o, o + i, o + i + 1); else b.idx.push(o, o + i + 1, o + i); }
      }
    }
  }],
  bunk: ['crates', [2.6, 0.75, 0.75], (p) => {
    const { w, d } = p;
    for (const x of [-1.1, 0, 1.1]) for (const s of [-1, 1]) p.box(WALNUT, x, 0, s * 0.3, 0.09, 0.75, 0.09, 'wood');
    p.box(OAK, 0, 0.3, 0, w, 0.06, d - 0.1, 'wood');
    for (const s of [-1, 1]) { p.box(OAK, 0, 0.34, s * (p.hd - 0.08), w, 0.3, 0.04, 'wood'); p.box(OAK, s * (p.hw - 0.03), 0.34, 0, 0.04, 0.3, d - 0.14, 'wood'); }
    p.lie(p.img('fodder'), 0, 0.56, 0, w - 0.1, d - 0.2);
    p.heap(p.img('fodder', 1), 0, 0.56, 0, w - 0.1, 0.1, d - 0.2);
  }],
  trough: ['crates', [2.0, 0.65, 0.8], (p) => {
    p.lathe(0x9a9ea2, 0, 0, 0, [[1, 0], [1, 0.6], [1.02, 0.62], [1.02, 0.65]], { n: 14, m: 'metal', sz: 0.4 });
    if (p.fine) for (const y of [0.18, 0.38]) p.lathe(0x80848a, 0, y, 0, [[1.008, 0], [1.008, 0.03]], { n: 14, m: 'metal', sz: 0.4 });
    p.disc(0x4a6068, 0, 0.56, 0, 0.97, 14, 'gloss', 0.4);
  }],
  feedcart: ['crates', [1.5, 1.05, 0.8], (p) => {
    const c = p.cyc([0x8a3a2e, GREEN, BLUE, 0x8a6a48]);
    for (const s of [-1, 1]) p.tyre(-0.1, 0.2, s * 0.36, 0.2, 0.07);
    p.box(DARK, 0.45, 0, 0, 0.05, 0.35, 0.5, 'metal');
    p.box(c, -0.1, 0.35, 0, 1.15, 0.08, 0.64);
    for (const s of [-1, 1]) { p.box(c, -0.1, 0.4, s * 0.31, 1.15, 0.5, 0.03); p.box(c, -0.1 + s * 0.56, 0.4, 0, 0.03, 0.5, 0.64); p.tube(IRON, [0.46, 0.8, s * 0.25], [0.72, 1.0, s * 0.25], 0.015); }
    p.tube(DARK, [0.72, 1.0, -0.26], [0.72, 1.0, 0.26], 0.02, 'paint');
    p.lie(p.img('fodder'), -0.1, 0.82, 0, 1.1, 0.6);
    p.heap(p.img('fodder', 1), -0.1, 0.82, 0, 1.1, 0.14, 0.6);
  }],
  feedstack: ['crates', [1.3, 0.95, 1.0], (p) => {
    p.box(0x8a6c48, 0, 0, 0, p.w, 0.12, p.d, 'wood');
    for (let j = 0; j < 5; j++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      if (j === 4 && i + k > 1) continue;
      const x = (i - 0.5) * 0.64 + (j % 2) * 0.02, z = (k - 0.5) * 0.47, y = 0.12 + j * 0.155;
      if (j >= 3) p.sack(x, y, z); else p.box(shade(0xa89878, 0.92 + ((i + j + k) % 3) * 0.05), x, y, z, 0.62, 0.15, 0.45, 'fabric');
      if (!k) p.pic(p.img('feedbag'), x, y + 0.02, z - 0.228, 0.5, 0.11, 0xc8c0b0, 'sign', 0.85, 1);
    }
  }],
  grainbin: ['cabinet', [1.6, 1.1, 0.8], (p) => {
    p.box(OAK, 0, 0, 0, p.w, 0.85, p.d - 0.04, 'wood');
    for (let i = 0; i < 4; i++) p.plain(WALNUT, 0, 0.2 + i * 0.2, -p.hd + 0.017, p.w, 0.012);
    p.M.quad('wood', WALNUT, [p.hw + 0.03, 0.85, -p.hd - 0.02], [-(p.w + 0.06), 0, 0], [0, 0.22, p.d + 0.02]);
    p.box(OAK, 0, 0.85, p.hd - 0.04, p.w, 0.22, 0.04, 'wood');
    for (const s of [-1, 1]) { p.box(OAK, s * (p.hw - 0.02), 0.85, 0.18, 0.04, 0.12, 0.4, 'wood'); p.box(DARK, s * 0.4, 0.8, -p.hd, 0.12, 0.04, 0.04, 'metal'); }
    p.pic(p.img('feedbag'), 0, 0.35, -p.hd + 0.014, 0.45, 0.3, 0xc8c0b0, 'sign', 0.85, 1);
  }],
  cans: ['crates', [1.3, 0.7, 0.5], (p) => { for (let i = 0; i < 3; i++) p.can(span(i, 3, 1.2), 0, (i % 2) * 0.08 - 0.04, i === 1 ? 0.85 : 1.05); }],
  pails: ['crates', [1.0, 0.65, 0.5], (p) => {
    const C = [0x2f5a8a, 0xa83a32, 0x2a2a2a, 0xd8d4c8, 0x3e6a48];
    p.pail(p.cyc(C), -0.32, 0, 0, 0.16, 0.34, 0xa89458); p.pail(p.cyc(C, 1), 0.02, 0, 0.06, 0.16, 0.34, 0x4a6068);
    for (let i = 0; i < 4; i++) p.pail(p.cyc(C, 2), 0.34, i * 0.08, -0.04, 0.15, 0.32);
  }],
  feeder: ['crates', [0.8, 1.3, 0.7], (p) => {
    p.box(0x8a8e92, 0, 0, 0, 0.8, 0.25, 0.7, 'metal'); p.lie(p.img('fodder'), 0, 0.253, 0, 0.74, 0.64);
    p.lathe(STEEL, 0, 0.3, 0, [[0.14, 0], [0.36, 0.35], [0.36, 0.95]], { n: 4, m: 'metal', mid: 0.125 });
    p.box(0x8a8e92, 0, 1.25, 0, 0.56, 0.05, 0.56, 'metal');
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(IRON, i * 0.2, 0.25, j * 0.2, 0.03, 0.4, 0.03, 'metal');
  }],
  barnshelf: ['shelf', [1.8, 1.9, 0.5], (p) => {
    legs(p, WALNUT, p.w, p.d, p.h, 0.07);
    for (let j = 0; j < 4; j++) {
      const y = 0.15 + j * 0.48; p.box(OAK, 0, y - 0.04, 0, p.w, 0.04, p.d, 'wood');
      const k = (j + p.v) % 4;
      if (k === 0) for (let i = 0; i < 4; i++) p.pail(p.of([0x2f5a8a, 0xa83a32, 0x2a2a2a, 0xd8d4c8], i, j), span(i, 4, 1.6), y, 0, 0.15, 0.3);
      else if (k === 1) for (let i = 0; i < 2; i++) for (let q = 0; q < 2; q++) { p.box(0xa89878, span(i, 2, 1.6), y + q * 0.16, 0, 0.7, 0.155, 0.4, 'fabric'); p.pic(p.img('feedbag', i), span(i, 2, 1.6), y + q * 0.16 + 0.02, -0.203, 0.5, 0.11, 0xc8c0b0, 'sign', 0.85, 1); }
      else if (k === 2) for (let i = 0; i < 6; i++) { const x = span(i, 6, 1.6), c = p.of([0xd8d4c8, 0x6a8aa0, 0xa8642a, 0x5a7a5a], i, j); p.box(c, x, y, 0, 0.16, 0.24, 0.12); p.cyl(c, x, y + 0.24, 0, 0.04, 0.06, 0.04, 6); p.plain(0xe8e0c8, x, y + 0.07, -0.063, 0.12, 0.1); }
      else for (let i = 0; i < 3; i++) { p.box(p.of([0x7a2a26, 0x2a3e6a, 0x3a5a40], i), span(i, 3, 1.6), y, 0, 0.48, 0.2, 0.38, 'fabric'); p.lie(p.img('blanket', i), span(i, 3, 1.6), y + 0.203, 0, 0.46, 0.36); }
    }
  }],
  tack: ['board', [1.8, 1.2, 0.2], (p) => {
    p.box(WALNUT, 0, 1.0, p.hd - 0.02, p.w, 0.16, 0.04, 'wood');
    for (let i = 0; i < 5; i++) {
      const x = span(i, 5, p.w - 0.1), z = p.hd - 0.1, k = (i + p.v) % 3, c = p.of([0x5a3420, 0x2a201a, 0x8a2a24, 0x2a4a7a, 0x7a4a2a], i);
      p.box(PINE, x, 1.06, z, 0.04, 0.04, 0.14, 'wood');
      if (k === 0) p.coil(p.of([0xc8b088, 0x8a2a24, 0x3a5a7a], i, 2), x, 0.84, z, 0.2);
      else {
        for (const s of [-1, 1]) p.rod(c, [x, 1.08, z], [x + s * 0.1, 0.55, z], 0.03, 'paint');
        p.box(c, x, 0.55, z, 0.22, 0.035, 0.03); p.box(c, x, 0.85, z, 0.12, 0.03, 0.03); p.box(STEEL, x, 0.5, z, 0.16, 0.02, 0.02, 'metal');
        if (k === 2) for (const s of [-1, 1]) p.rod(c, [x + s * 0.08, 0.52, z], [x + s * 0.03, 0.05, z], 0.018, 'paint');
      }
    }
  }, 'hang'],
  blankets: ['board', [1.8, 1.0, 0.2], (p) => {
    p.roll(WALNUT, 0, 0.95, 0, 0.03, p.w, 'wood', 8);
    for (const s of [-1, 1]) p.box(DARK, s * 0.85, 0.93, 0.05, 0.03, 0.04, 0.1, 'metal');
    for (let i = 0; i < 2; i++) { const x = (i - 0.5) * 0.85, h = 0.8 + i * 0.1; p.box(0x4a3a34, x, 0.98 - h, 0, 0.78, h, 0.08, 'fabric'); p.sign(p.img('blanket', i), x, 1.0 - h, -0.043, 0.76, h - 0.04); }
  }, 'hang'],
  saddles: ['cabinet', [1.6, 1.5, 0.7], (p) => {
    for (const s of [-1, 1]) {
      const x = s * 0.4;
      for (const j of [-1, 1]) p.box(WALNUT, x, 0, j * 0.25, 0.07, 1.0, 0.07, 'wood');
      p.box(OAK, x, 0.98, 0, 0.2, 0.08, 0.65, 'wood');
      p.box(p.cyc([0x7a2a26, 0x2a3e6a, 0x3a5a40], s + 1), x, 0.75, 0, 0.5, 0.33, 0.6, 'fabric');
      const c = p.cyc([0x6a3a20, 0x8a5a30, 0x3a2418], s + 1);
      p.ball(c, x, 1.12, 0, 0.24, 0.1, 0.3, 'gloss', 10); p.box(c, x, 1.1, 0.25, 0.36, 0.14, 0.06, 'gloss'); p.cyl(c, x, 1.15, -0.22, 0.04, 0.12, 0.05, 8, 'gloss');
      for (const e of [-1, 1]) { p.box(c, x + e * 0.27, 0.6, -0.02, 0.03, 0.5, 0.22, 'gloss'); p.box(STEEL, x + e * 0.29, 0.5, -0.05, 0.05, 0.1, 0.12, 'metal'); }
    }
  }],
  hayrack: ['board', [1.6, 0.8, 0.45], (p) => {
    p.box(WALNUT, 0, 0, p.hd - 0.02, p.w, 0.8, 0.04, 'wood');
    p.wrap(p.img('straw'), 0, 0.15, 0.08, p.w - 0.15, 0.6, 0.22);
    p.box(OAK, 0, 0.7, -p.hd + 0.03, p.w, 0.07, 0.06, 'wood'); p.box(OAK, 0, 0, p.hd - 0.1, p.w, 0.07, 0.12, 'wood');
    for (let i = 0; i < 9; i++) { const x = span(i, 9, p.w); p.rod(PINE, [x, 0.05, p.hd - 0.1], [x, 0.72, -p.hd + 0.03], 0.035, 'wood'); }
  }, 'hang'],
  hose: ['board', [0.7, 0.9, 0.25], (p) => {
    const c = p.cyc([0x3e6a48, 0xa83a32, 0xc8a030, 0x2a2a2a]);
    p.box(IRON, 0, 0.45, p.hd - 0.02, 0.3, 0.4, 0.04, 'metal');
    p.coil(c, 0, 0.6, 0, 0.28); p.wheel(IRON, 0, 0.6, -0.02, 0.08, 0.1);
    p.tube(c, [0.26, 0.6, 0], [0.26, 0.1, 0], 0.02, 'paint'); p.cyl(0xc4a050, 0.26, 0, 0, 0.025, 0.1, 0.025, 8, 'metal');
  }, 'hang'],
  fan: ['board', [1.0, 1.0, 0.3], (p) => { p.box(0x8a8e92, 0, 0, 0, 1, 1, 0.3, 'metal'); p.sign(p.img('fan'), 0, 0.06, -0.153, 0.88, 0.88); }, 'hang'],
  herd: board('herd'),
  bedding: ['hay_stack', [3.0, 0.02, 3.0], (p) => {
    const uv = p.img('bed'), b = p.M.buf('sign'), C = rgb(0xf0e8d8), n = 28, cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2;
    const o = p.M.vert(b, 0, 0.015, 0, 0, 1, 0, cu, cv, C);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, k = 0.86 + p.r(i % n) * 0.14, x = Math.cos(a) * k, z = Math.sin(a) * k;
      p.M.vert(b, x * p.hw, 0.015, z * p.hd, 0, 1, 0, cu + (x * (uv[2] - uv[0])) / 2, cv + (z * (uv[3] - uv[1])) / 2, C, 0.85);
      if (i) b.idx.push(o, o + i + 1, o + i);
    }
  }, 'flat'],
  stall: ['partition', [1.25, 1.5, 2.6], (p) => {
    const { w, h, hw, hd } = p, g = -hd + 0.6, C = 0x9a968c;
    p.box(C, 0, 0, -hd + 0.3, w, 0.2, 0.6, 'paint');
    p.box(C, 0, 0.2, -hd + 0.05, w, 0.22, 0.1, 'paint'); p.box(C, 0, 0.2, g - 0.05, w, 0.3, 0.1, 'paint');
    p.lie(p.img('fodder'), 0, 0.34, -hd + 0.3, w, 0.42);
    p.heap(p.img('fodder', 1), 0, 0.34, -hd + 0.3, w, 0.1, 0.42);
    p.box(shade(C, 0.9), 0, 0, (g + hd) / 2, w, 0.12, hd - g, 'paint');
    p.lie(p.img('bed'), 0, 0.125, (g + hd) / 2, w - 0.06, hd - g - 0.1);
    p.box(IRON, -hw + 0.03, 0.45, g, 0.06, h - 0.45, 0.06, 'metal');
    p.box(STEEL, 0, h - 0.06, g, w, 0.06, 0.06, 'metal'); p.box(STEEL, 0, 0.65, g, w, 0.05, 0.05, 'metal');
    for (const s of [-0.14, 0.14]) p.box(0xb89a48, s, 0.7, g, 0.04, h - 0.76, 0.04);
    const e = hd - 0.3;
    p.box(STEEL, -hw + 0.03, 1.05, (g + e) / 2, 0.05, 0.05, e - g, 'metal'); p.box(STEEL, -hw + 0.03, 0.12, e, 0.05, 0.93, 0.05, 'metal');
    p.box(STEEL, -hw + 0.03, 0.6, (g + e) / 2, 0.04, 0.04, e - g, 'metal');
    p.pail(DARK, hw - 0.2, 0.55, g + 0.15, 0.12, 0.12, 0x4a6068);
  }],
  hogpen: ['partition', [2.52, 1.1, 2.52], (p) => {
    const { w, d, hw, hd } = p, c = p.cyc([0x3d6a8a, 0x5a7a5a, 0x8a8e92]);
    p.top(0x6a6660, 0, 0.02, 0, w - 0.05, d - 0.05, 'paint');
    for (let i = 0; i < 10; i++) p.top(0x3a3836, span(i, 10, w - 0.2), 0.024, 0.5, 0.04, 1.3);
    for (const s of [-1, 1]) {
      p.box(c, s * (hw - 0.03), 0.05, 0, 0.05, 0.6, d, 'gloss'); p.box(c, 0, 0.05, s * (hd - 0.03), w, 0.6, 0.05, 'gloss');
      for (const y of [0.8, 1.02]) { p.box(STEEL, s * (hw - 0.03), y, 0, 0.04, 0.04, d, 'metal'); p.box(STEEL, 0, y, s * (hd - 0.03), w, 0.04, 0.04, 'metal'); }
      for (const j of [-1, 1]) p.box(IRON, s * (hw - 0.04), 0, j * (hd - 0.04), 0.07, 1.1, 0.07, 'metal');
    }
    p.box(STEEL, -0.6, 0, -hd + 0.3, 0.7, 0.9, 0.45, 'metal'); p.lie(p.img('fodder'), -0.6, 0.903, -hd + 0.3, 0.62, 0.38);
    p.box(0x3a3a3a, 0.6, 0.02, 0.5, 0.9, 0.02, 0.9);
    p.box(IRON, hw - 0.3, 1.6, 0.5, 0.6, 0.03, 0.03, 'metal'); p.box(IRON, hw - 0.04, 1.1, 0.5, 0.04, 0.53, 0.04, 'metal');
    p.cyl(STEEL, hw - 0.6, 1.4, 0.5, 0.16, 0.18, 0.05, 10, 'metal'); p.ball(0xe05020, hw - 0.6, 1.4, 0.5, 0.07, 0.05, 0.07, 'paint', 6);
    p.plain(0xeeeae0, 0.5, 0.3, -hd - 0.0, 0.3, 0.22);
  }],

  wagon: ['machine', [4.2, 2.2, 2.0], (p) => {
    const x0 = -1.2, x1 = 2.05, mid = (x0 + x1) / 2, L = x1 - x0;
    p.gear(p.cyc([RED, GREEN, 0x8a8e92]), x0, x1, 0.8, 0.36, p.cyc([YELLOW, 0xd8d4c8, RED]));
    p.box(PINE, mid, 0.8, 0, L, 0.08, 1.95, 'wood');
    for (const s of [-0.9, 0, 0.9]) p.box(WALNUT, x0 + 0.05, 0.88, s, 0.08, 1.3, 0.08, 'wood');
    for (const y of [1.4, 2.05]) p.box(OAK, x0 + 0.05, y, 0, 0.06, 0.12, 1.9, 'wood');
    const rows = 2 + (p.v % 2);
    for (let j = 0; j < rows; j++) for (let i = 0; i < 3; i++) {
      if (j === rows - 1 && i === 2) continue;
      for (let k = 0; k < 4; k++) if (k === 0 || k === 3 || j >= rows - 2) p.bale(x0 + 0.65 + i * 1.0, 0.88 + j * 0.36, span(k, 4, 1.92), 0.97, 0.47, i + j + k);
      if (j < rows - 2) p.box(0x8a6c34, x0 + 0.65 + i * 1.0, 0.88 + j * 0.36, 0, 0.95, 0.36, 0.96);
    }
  }],
  gravity: ['machine', [3.8, 2.4, 2.0], (p) => {
    const c = p.cyc([0x8a3a30, 0x3e5e3e, 0xa8642a, 0x3a5470]), x0 = -1.0, x1 = 1.85, mid = (x0 + x1) / 2;
    p.gear(DARK, x0, x1, 0.75, 0.36, 0xd8d4c8);
    p.box(c, mid, 0.75, 0, 1.0, 0.3, 0.8, 'gloss');
    p.sub(mid, 0, 0, () => p.lathe(shade(c, 0.85), 0, 1.0, 0, [[0.7, 0], [1.98, 0.66]], { n: 4, m: 'paint', mid: 0.125, sz: 0.69 }));
    p.box(c, mid, 1.65, 0, 2.85, 0.7, 1.95, 'gloss');
    p.box(0xd8d4c8, mid, 2.0, 0, 2.87, 0.1, 1.97); p.box(shade(c, 0.8), mid, 2.33, 0, 2.9, 0.06, 2.0, 'gloss');
    p.lie(p.img('fodder'), mid, 2.393, 0, 2.7, 1.8);
    for (const x of [-1.0, 0, 1.0]) p.box(shade(c, 0.8), mid + x, 1.65, 0, 0.06, 0.7, 1.99, 'gloss');
    p.box(DARK, mid, 0.8, -0.5, 0.5, 0.08, 0.4, 'metal');
  }],
  sprayer: ['machine', [3.6, 1.9, 1.9], (p) => {
    const c = p.cyc([GREEN, RED, BLUE]), x0 = -0.9, x1 = 1.6;
    p.box(c, 0.35, 0.6, 0, 2.5, 0.12, 1.1, 'gloss');
    for (const s of [-1, 1]) p.tyre(0.5, 0.42, s * 0.78, 0.42, 0.3, YELLOW);
    p.rod(c, [x0, 0.65, 0], [-p.hw + 0.05, 0.45, 0], 0.1, 'gloss'); p.box(DARK, -p.hw + 0.3, 0, 0, 0.06, 0.5, 0.06, 'metal');
    p.roll(0xe0dcc8, 0.3, 1.3, 0, 0.58, 1.5, 'gloss', 16);
    for (const s of [-1, 1]) p.ball(0xe0dcc8, 0.3 + s * 0.75, 1.3, 0, 0.2, 0.58, 0.58, 'gloss', 12);
    for (const x of [-0.15, 0.75]) p.roll(DARK, x, 1.3, 0, 0.59, 0.06, 'metal', 16);
    p.cyl(DARK, 0.3, 1.86, 0, 0.18, 0.06, 0.18, 10);
    for (const s of [-1, 1]) { for (const y of [1.0, 1.35]) p.box(c, 0.4, y, s * 0.7, 2.6, 0.05, 0.05, 'gloss'); for (let i = 0; i < 6; i++) p.box(c, -0.85 + i * 0.5, 1.0, s * 0.7, 0.04, 0.38, 0.04, 'gloss'); }
    p.box(c, x1 + 0.1, 0.6, 0, 0.1, 1.0, 1.2, 'gloss');
  }],
  trailer: ['machine', [3.6, 1.3, 1.9], (p) => {
    const c = p.cyc([0x2a2c30, 0x8a8e92, 0x8a3a2e]);
    p.box(c, 0.4, 0.5, 0, 2.7, 0.1, 1.6, 'metal'); p.top(PINE, 0.4, 0.603, 0, 2.6, 1.5, 'wood');
    for (const s of [-1, 1]) {
      p.tyre(0.6, 0.3, s * 0.84, 0.3, 0.2); p.box(c, 0.6, 0.64, s * 0.84, 0.8, 0.04, 0.24, 'metal');
      p.rod(c, [-0.95, 0.55, s * 0.6], [-p.hw + 0.1, 0.5, 0], 0.08);
      for (const y of [0.8, 1.0]) p.box(c, 0.4, y, s * 0.78, 2.7, 0.05, 0.05, 'metal');
      for (let i = 0; i < 4; i++) p.box(c, -0.9 + i * 0.87, 0.6, s * 0.78, 0.05, 0.45, 0.05, 'metal');
    }
    p.box(c, 1.73, 0.6, 0, 0.05, 0.7, 1.6, 'metal'); p.box(DARK, -p.hw + 0.4, 0, 0, 0.06, 0.52, 0.06, 'metal');
    p.box(0x8a6a48, 0.0, 0.6, 0.2, 0.9, 0.5, 0.7, 'wood'); p.soft(p.cyc([0x2f5a8a, 0x3e6a48]), 1.0, 0.6, -0.2, 0.7, 0.45, 0.6, 'gloss');
  }],

  jack: ['machine', [0.7, 1.25, 1.6], (p) => {
    const c = p.cyc([0xc86a20, RED, 0x2f5a8a, YELLOW]);
    for (const s of [-1, 1]) { p.box(c, s * 0.25, 0.03, 0.15, 0.16, 0.06, 1.2, 'gloss'); p.roll(DARK, s * 0.25, 0.04, 0.65, 0.04, 0.1, 'paint', 6); }
    p.box(c, 0, 0.05, -0.5, 0.66, 0.3, 0.12, 'gloss'); p.box(c, 0, 0.15, -0.62, 0.2, 0.4, 0.18, 'gloss');
    p.roll(DARK, 0, 0.1, -0.62, 0.1, 0.14, 'paint', 10);
    p.rod(DARK, [0, 0.5, -0.65], [0, 1.1, -0.78], 0.04); p.box(DARK, 0, 1.1, -0.78, 0.3, 0.04, 0.04, 'metal'); p.box(DARK, 0, 1.22, -0.78, 0.3, 0.03, 0.04);
    for (const s of [-1, 1]) p.box(DARK, s * 0.14, 1.1, -0.78, 0.03, 0.14, 0.04);
  }],
  empties: ['crates', [1.2, 1.1, 1.0], (p) => {
    const n = 5 + (p.v % 4);
    for (let i = 0; i < n; i++) {
      const y = i * 0.14, o = (p.r(i) - 0.5) * 0.06, c = shade(0xa88860, 0.85 + p.r(i, 1) * 0.25);
      for (let k = 0; k < 3; k++) p.box(shade(c, 0.8), o + span(k, 3, 1.2), y, 0, 0.1, 0.1, 1.0, 'wood');
      p.box(c, o, y + 0.1, 0, 1.2, 0.035, 1.0, 'wood');
    }
  }],
  cage: ['crates', [1.0, 1.8, 0.8], (p) => {
    p.casters(p.w, p.d); p.box(p.cyc([BLUE, IRON, 0xc86a20]), 0, 0.12, 0, p.w, 0.06, p.d, 'metal');
    p.wrap(p.img('mesh'), 0, 0.18, 0, p.w - 0.04, 1.2, p.d - 0.04);
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(STEEL, i * (p.hw - 0.02), 0.18, j * (p.hd - 0.02), 0.04, 1.62, 0.04, 'metal');
    for (const j of [-1, 1]) p.box(STEEL, 0, 1.76, j * (p.hd - 0.02), p.w, 0.04, 0.04, 'metal');
    for (const i of [-1, 1]) p.box(STEEL, i * (p.hw - 0.02), 1.76, 0, 0.04, 0.04, p.d, 'metal');
  }],
  flatcart: ['crates', [1.6, 1.2, 0.8], (p) => {
    p.casters(1.5, 0.75); p.box(p.cyc([BLUE, 0x3e6a48, IRON]), 0, 0.12, 0, 1.5, 0.08, 0.75, 'metal');
    for (const s of [-1, 1]) p.box(IRON, -0.73, 0.2, s * 0.33, 0.04, 0.85, 0.04, 'metal');
    p.box(IRON, -0.73, 1.02, 0, 0.04, 0.04, 0.7, 'metal');
    p.carton(-0.3, 0.2, 0, 0.6, 0.45, 0.6, 0); p.carton(0.35, 0.2, 0.02, 0.55, 0.4, 0.55, 1);
    p.carton(-0.3, 0.65, 0, 0.45, 0.35, 0.45, 2);
  }],
  shipdesk: ['workbench', [1.6, 1.4, 0.75], (p) => {
    p.box(0x5a6470, 0, 0, 0, p.w, 1.0, p.d - 0.05, 'metal'); p.box(PINE, 0, 1.0, 0, p.w, 0.05, p.d, 'wood');
    for (let i = 0; i < 4; i++) p.plain(0x3a4048, -0.4, 0.25 + i * 0.2, -p.hd + 0.022, 0.7, 0.015);
    p.box(DARK, -0.3, 1.05, 0.15, 0.06, 0.12, 0.06); p.box(DARK, -0.3, 1.12, 0.15, 0.5, 0.3, 0.04); p.sign(p.img('dock'), -0.3, 1.14, 0.127, 0.46, 0.26);
    p.box(DARK, -0.3, 1.05, -0.12, 0.42, 0.02, 0.15); p.box(0xd8d8d0, 0.45, 1.05, 0.1, 0.25, 0.2, 0.28, 'gloss'); p.top(0xf0f0ec, 0.4, 1.054, -0.2, 0.3, 0.22);
  }],
  dockboard: board('dock', IRON, 1.6), caution: board('caution', DARK, 0.75),

  autorack: stocked(['auto', 'oil', 'auto', 'spares'], 0xa83a32),
  medrack: stocked(['care', 'rx', 'care'], 0x8a8e92),
  chest: ['cabinet', [1.6, 1.5, 0.65], (p) => {
    const c = p.cyc([0xa82a24, 0x2a2c30, 0x1f4a8a, 0x2e6a44]);
    p.casters(1.5, 0.6); p.box(c, 0, 0.12, 0, 1.6, 0.85, 0.62, 'gloss'); p.box(DARK, 0, 0.97, 0, 1.6, 0.03, 0.64);
    p.box(c, -0.3, 1.0, 0.1, 0.95, 0.5, 0.4, 'gloss');
    for (let j = 0; j < 6; j++) for (const s of [-1, 1]) { p.plain(shade(c, 0.6), s * 0.39, 0.2 + j * 0.125, -0.313, 0.72, 0.012); p.plain(STEEL, s * 0.39, 0.27 + j * 0.125, -0.316, 0.66, 0.02, 'metal'); }
    for (let j = 0; j < 4; j++) p.plain(STEEL, -0.3, 1.08 + j * 0.1, -0.103, 0.85, 0.018, 'metal');
    p.tray(cell('knobs', p.v), 0.5, 1.0, -0.05, 0.4, 0.04, 0.3);
  }],
  toolcart: ['cabinet', [0.9, 1.0, 0.5], (p) => {
    const c = p.cyc([0xa82a24, 0x1f4a8a, 0x2a2c30]);
    p.casters(0.85, 0.48); legs(p, c, 0.85, 0.48, 0.95, 0.04);
    for (const y of [0.2, 0.85]) p.box(c, 0, y, 0, 0.85, 0.06, 0.48, 'gloss');
    p.box(c, 0, 0.7, 0, 0.8, 0.15, 0.45, 'gloss'); p.tray(cell('knobs', p.v), -0.15, 0.91, 0, 0.4, 0.03, 0.3);
    p.cyl(0x2a5aa0, 0.25, 0.91, 0, 0.04, 0.2, 0.04, 8, 'gloss'); p.pack(cell('parts', p.v), 0, 0.26, 0, 0.5, 0.3, 0.35, { back: true });
  }],
  changer: ['machine', [1.1, 1.9, 1.0], (p) => {
    const c = p.cyc([0xa82a24, 0x1f4a8a]);
    p.box(c, 0, 0, -0.1, 0.85, 0.85, 0.75, 'gloss'); p.cyl(STEEL, 0, 0.85, -0.12, 0.32, 0.06, 0.32, 14, 'metal');
    p.cyl(0x1e1e1e, 0, 0.91, -0.12, 0.33, 0.2, 0.33, 16); p.disc(STEEL, 0, 1.113, -0.12, 0.2, 12, 'metal');
    p.box(c, 0.1, 0, 0.38, 0.25, 1.9, 0.22, 'gloss'); p.box(c, 0.1, 1.65, 0.05, 0.14, 0.14, 0.7, 'gloss'); p.cyl(STEEL, 0.1, 1.15, -0.25, 0.03, 0.5, 0.03, 8, 'metal');
    p.roll(0xd8d4c8, -0.48, 0.5, 0, 0.1, 0.1, 'gloss'); p.box(DARK, 0.5, 0.4, -0.1, 0.06, 0.3, 0.4);
  }],
  oildrain: ['machine', [0.6, 1.6, 0.6], (p) => {
    p.casters(0.5, 0.5); p.cyl(p.cyc([0xa82a24, YELLOW, 0x3a3e44]), 0, 0.1, 0, 0.25, 0.75, 0.25, 12, 'gloss');
    p.cyl(STEEL, 0, 0.85, 0, 0.04, 0.5, 0.04, 8, 'metal'); p.cyl(DARK, 0, 1.35, 0, 0.08, 0.2, 0.28, 12);
  }],
  lube: ['machine', [1.8, 1.7, 0.8], (p) => {
    p.box(YELLOW, 0, 0, 0, 1.8, 0.2, 0.8, 'gloss');
    for (let i = 0; i < 3; i++) {
      const x = span(i, 3, 1.75), c = p.cyc([0x2f5a8a, 0x2a2c30, 0x8a3a2a, 0x3e6a48], i);
      p.cyl(c, x, 0.2, 0, 0.27, 0.88, 0.27, 14, 'gloss'); p.cyl(shade(c, 0.8), x, 0.6, 0, 0.278, 0.03, 0.278, 14, 'gloss');
      p.plain(0xe8e0c8, x, 0.7, -0.275, 0.22, 0.18); p.cyl(STEEL, x + 0.1, 1.08, 0, 0.03, 0.5, 0.03, 6, 'metal'); p.box(DARK, x + 0.1, 1.58, 0, 0.14, 0.1, 0.14);
    }
  }],
  tyrerack: ['shelf', [2.4, 2.0, 0.7], (p) => {
    for (const s of [-1, 1]) for (const j of [-1, 1]) p.box(BLUE, s * 1.17, 0, j * 0.3, 0.06, 2.0, 0.06, 'metal');
    for (let j = 0; j < 3; j++) {
      const y = 0.1 + j * 0.66;
      for (const k of [-1, 1]) p.box(0xd8661e, 0, y, k * 0.2, 2.34, 0.06, 0.05, 'metal');
      const n = j === 2 ? 6 + (p.v % 3) : 9;
      for (let i = 0; i < n; i++) p.roll(0x222222, -1.0 + i * 0.25, y + 0.33, 0, 0.32, 0.22, 'paint', 10, 0x181818);
    }
  }],
  glassrack: ['rack', [2.0, 1.6, 1.0], (p) => {
    p.box(0x3a4a5a, 0, 0, 0, 2.0, 0.15, 1.0, 'metal'); p.box(0x3a4a5a, 0, 0.15, 0, 1.8, 1.4, 0.06, 'metal');
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = s * (0.1 + i * 0.09); p.box(0x1e2226, 0, 0.15, z, 1.6, 1.0, 0.03); p.box(0x6a848c, 0, 0.22, z, 1.46, 0.86, 0.036, 'gloss'); }
  }],
  gurney: ['crates', [0.7, 0.95, 2.0], (p) => {
    p.casters(0.6, 1.8);
    for (const s of [-1, 1]) { p.rod(YELLOW, [s * 0.25, 0.12, -0.8], [s * 0.25, 0.75, 0.8], 0.04, 'gloss'); p.rod(YELLOW, [s * 0.25, 0.12, 0.8], [s * 0.25, 0.75, -0.8], 0.04, 'gloss'); p.box(STEEL, s * 0.32, 0.9, 0, 0.03, 0.03, 1.0, 'metal'); }
    p.box(YELLOW, 0, 0.75, 0, 0.6, 0.05, 1.95, 'gloss'); p.box(0x2a3a5a, 0, 0.8, 0, 0.56, 0.1, 1.9, 'fabric'); p.box(0xe8e8e4, 0, 0.9, 0.7, 0.4, 0.08, 0.3, 'fabric');
    for (const z of [-0.4, 0.2]) p.box(0xd8601e, 0, 0.9, z, 0.58, 0.01, 0.06);
  }],
  jobboard: board('jobs', DARK, 1.5),
  plate: ['board', [2.4, 0.48, 0.04], (p) => {
    const [bg, fg, text] = p.extra.split(','), b = parseInt(bg, 16);
    p.box(shade(b, 0.7), 0, 0, 0, p.w, p.h, p.d);
    p.sign(plate(p.sheet, text ?? '', b, parseInt(fg, 16), p.scale), 0, 0.01, -p.hd - 0.003, p.w - 0.02, p.h - 0.02);
  }, 'hang'],
} satisfies Record<string, Gear>;
export type Kit = keyof typeof KIT;

export function kit(what: Kit, room: number, tint = 0, extra = '', size?: V): Fitted {
  const [kind, s, , how] = KIT[what] as Gear, [w, h, d] = size ?? s;
  return { kind, src: `wt_${what}`, x: 0, z: 0, y: how === 'hang' ? 1.2 : 0, yaw: 0, w, h, d, solid: !how, tint: Math.abs(tint) % 12, room, fix: extra ? `wt:${what}:${extra}` : `wt:${what}` };
}

export function drawTrade(M: Mesher, it: Fitted, sheet: Sheet, fine = true, scale = 1): boolean {
  if (!it.fix?.startsWith('wt:')) return false;
  if (it.fix.startsWith('wt:stock:')) return drawStock(M, it, sheet, fine, scale);
  const [, what, extra = ''] = it.fix.split(':');
  if (!Object.hasOwn(KIT, what)) return false;
  const m = new Mesher();
  (KIT[what as Kit] as Gear)[2](new Brush(m, fine, it, sheet, scale, extra));
  const one = new Mesher();
  for (const [mat, b] of m.bufs) {
    const to = one.buf(mat === 'metal' || mat === 'gloss' || mat === 'fabric' ? 'paint' : mat), o = to.n, k = mat === 'metal' ? 0.85 : 1;
    for (const v of b.pos) to.pos.push(v);
    for (const v of b.nor) to.nor.push(v);
    for (const v of b.uv) to.uv.push(v);
    for (const v of b.col) to.col.push(v * k);
    for (const i of b.idx) to.idx.push(i + o);
  }
  M.add(one);
  return true;
}
