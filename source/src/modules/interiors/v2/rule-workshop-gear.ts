import type { Item } from '../furnish.ts';
import { Mesher, rgb, shade, type Mat, type UV } from '../mesher.ts';
import { shared } from './adopt-on.ts';
import { art, signArt, type Art, type Sheet } from './rule-workshop-art.ts';
import { GOODS_MAT, cell, part } from './stock-atlas.ts';
import { body, carcass, gadget, legs } from './stock-draw.ts';
import { labelled, plant, shelve, type Line } from './stock-goods.ts';
import { Pen, type V } from './stock-pen.ts';

export type Fitted = Item & { fix?: string };

const STEEL = 0xb4b8bc, IRON = 0x6a6e74, DARK = 0x2a2c30, OAK = 0xa87c50, BIRCH = 0xc4a074, WALNUT = 0x6a4630, BRASS = 0xc4a050, GOLD = 0xd8b050;
const GREEN = 0x5d7a68, BLUE = 0x3d5a78, RED = 0xa83a32, YELLOW = 0xd0a23a, CLAY = 0xa8785a;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

class Brush extends Pen {
  w: number; h: number; d: number; hw: number; hd: number; v: number; sheet: Sheet; scale: number; extra: string;
  constructor(M: Mesher, fine: boolean, it: Item, sheet: Sheet, scale: number, extra: string) {
    super(M, fine, (Math.abs(it.tint) % 12) + 3);
    this.w = it.w; this.h = it.h; this.d = it.d; this.hw = it.w / 2; this.hd = it.d / 2; this.v = Math.abs(it.tint) % 12;
    this.sheet = sheet; this.scale = scale; this.extra = extra; this.most = 16;
  }
  cyc<T>(l: readonly T[], i = 0) { return l[Math.abs(this.v + i) % l.length]; }
  art(a: Art, i = 0) { return art(this.sheet, a, this.v + i, this.scale); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint', r = 0.04) {
    if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.box(c, x, y, z, w, h, d, m);
  }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  roll(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'metal', n = 14, r1 = r) {
    const b = this.M.buf(m), C = rgb(c), n0 = b.n, seg = this.fine ? n : 6, a0 = x - len / 2, a1 = x + len / 2;
    for (let i = 0; i <= seg; i++) {
      const g = (i / seg) * Math.PI * 2, u = Math.cos(g), s = Math.sin(g);
      this.M.vert(b, a0, y + u * r, z + s * r, 0, u, s, a0, g * r, C); this.M.vert(b, a1, y + u * r1, z + s * r1, 0, u, s, a1, g * r, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
    }
    for (const [a, rr, e] of [[a0, r, -1], [a1, r1, 1]]) {
      const o = this.M.vert(b, a, y, z, e, 0, 0, 0, 0, C);
      for (let i = 0; i <= seg; i++) {
        const g = (i / seg) * Math.PI * 2, u = Math.cos(g) * rr, s = Math.sin(g) * rr;
        this.M.vert(b, a, y + u, z + s, e, 0, 0, u, s, C);
        if (i) { if (e > 0) b.idx.push(o, o + i, o + i + 1); else b.idx.push(o, o + i + 1, o + i); }
      }
    }
  }
  wheel(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'metal', n = 14) { this.sub(x, z, Math.PI / 2, () => this.roll(c, 0, y, 0, r, len, m, n)); }
  tyre(x: number, y: number, z: number, r: number, len: number, hub = STEEL) { this.wheel(0x1e1e1e, x, y, z, r, len, 'paint', 16); this.wheel(hub, x, y, z, r * 0.55, len + 0.01, 'paint', 12); }
  both(uv: UV, x: number, y: number, z: number, w: number, h: number, t: number, m: Mat = 'sign', c = 0xffffff) {
    this.pic(uv, x, y, z - t / 2 - 0.003, w, h, c, m, 0.9, 1);
    this.M.quad(m, c, [x - w / 2, y, z + t / 2 + 0.003], [w, 0, 0], [0, h, 0], uv, 0.9, 1);
  }
  sign(uv: UV, x: number, y: number, z: number, w: number, h: number) { this.pic(uv, x, y, z, w, h, 0xffffff, 'sign', 0.9, 1); }
  lie(uv: UV, x: number, y: number, z: number, w: number, d: number) { this.flat(uv, x, y, z, w, d, 0xffffff, 'sign'); }
  drawers(c: number, x: number, y: number, z: number, w: number, h: number, n: number, pull = BRASS, m: Mat = 'wood') {
    const s = h / n;
    for (let i = 0; i < n; i++) {
      this.box(shade(c, 1.08), x, y + i * s + 0.008, z - 0.008, w, s - 0.016, 0.016, m);
      if (this.fine) this.box(pull, x, y + (i + 0.5) * s - 0.01, z - 0.024, Math.min(0.14, w * 0.4), 0.02, 0.016, 'metal');
    }
  }
  bench(top: number, frame = 0x3a4a5a, lid = BIRCH, shelf = true) {
    const { w, d } = this;
    legs(this, frame, w - 0.12, d - 0.12, top - 0.05, 0.07);
    this.box(lid, 0, top - 0.05, 0, w, 0.05, d, lid === STEEL ? 'metal' : 'wood');
    this.box(frame, 0, top - 0.13, -d / 2 + 0.1, w - 0.2, 0.08, 0.03, frame === WALNUT || frame === OAK ? 'wood' : 'metal');
    if (shelf) this.box(shade(lid, 0.8), 0, 0.18, 0, w - 0.2, 0.03, d - 0.2, lid === STEEL ? 'metal' : 'wood');
  }
  backboard(top: number, uv: UV, frame = DARK, m: Mat = 'sign') {
    const { w, h, hd } = this, H = h - top - 0.04;
    for (const s of [-1, 1]) this.box(frame, s * (this.hw - 0.03), top, hd - 0.03, 0.05, H + 0.04, 0.05, 'metal');
    this.box(0x6a5a48, 0, top, hd - 0.012, w - 0.1, H, 0.024);
    const n = Math.max(1, Math.round(w / (H * 1.5))), s = (w - 0.12) / n;
    for (let i = 0; i < n; i++) this.pic(uv, span(i, n, w - 0.12), top + 0.02, hd - 0.027, s, H - 0.04, 0xffffff, m, 0.9, 1);
    this.box(frame, 0, h - 0.04, hd - 0.16, w, 0.04, 0.32, 'metal');
    this.box(0xb8a888, 0, h - 0.06, hd - 0.24, w - 0.3, 0.02, 0.05, 'glow');
    return hd - 0.03;
  }
  lamp(x: number, y: number, z: number, dx = 0.2, c = DARK) {
    this.cyl(c, x, y, z, 0.07, 0.02, 0.06, 10, 'metal');
    this.tube(c, [x, y, z], [x, y + 0.42, z + 0.06], 0.012);
    this.tube(c, [x, y + 0.42, z + 0.06], [x + dx, y + 0.46, z - 0.18], 0.012);
    this.cyl(c, x + dx, y + 0.36, z - 0.18, 0.1, 0.11, 0.035, 12, 'gloss');
    this.cyl(0xc8b088, x + dx, y + 0.355, z - 0.18, 0.085, 0.006, 0.085, 12, 'glow');
  }
  rack(rows: number, c = 0x5a6068, board = 0x8a8478) {
    const { w, h, d } = this, step = (h - 0.15) / rows, ys: number[] = [];
    legs(this, c, w, d, h, 0.045);
    for (let i = 0; i < rows; i++) { const y = 0.12 + i * step; this.box(board, 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.02, 'metal'); ys.push(y); }
    if (this.fine) { this.rod(c, [-this.hw + 0.03, 0.15, this.hd - 0.02], [this.hw - 0.03, h - 0.1, this.hd - 0.02], 0.02); }
    return { ys, step: step - 0.05 };
  }
  carton(x: number, y: number, z: number, w = 0.4, h = 0.3, d = 0.34, k = 0) { this.pack(cell('carton', this.v + k), x, y, z, w, h, d, { back: true }); }
  tote(c: number, x: number, y: number, z: number, w = 0.5, h = 0.28, d = 0.36) { this.soft(c, x, y, z, w, h, d, 'gloss', 0.03); this.box(shade(c, 0.8), x, y + h - 0.03, z, w + 0.02, 0.03, d + 0.02, 'gloss'); }
  bucket(c: number, x: number, y: number, z: number, r = 0.15, h = 0.36, fill?: number) {
    this.cyl(c, x, y, z, r * 0.82, h, r, 12, 'gloss'); this.cyl(shade(c, 0.9), x, y + h - 0.03, z, r + 0.008, 0.03, r + 0.008, 12, 'gloss');
    if (fill !== undefined) this.disc(fill, x, y + h + 0.003, z, r * 0.9, 12);
  }
  sack(uv: UV, x: number, y: number, z: number, w = 0.6, h = 0.16, d = 0.42, c = 0xa88a5e) {
    this.soft(c, x, y, z, w, h, d, 'fabric', 0.07);
    this.flat(uv, x, y + h + 0.003, z, w - 0.12, d - 0.12, 0xffffff, 'sign');
  }
  pallet(w = this.w, d = this.d) {
    for (let i = 0; i < 3; i++) this.box(0x8a6c48, span(i, 3, w), 0, 0, 0.1, 0.1, d, 'wood');
    for (let i = 0; i < 5; i++) this.box(0xa88860, 0, 0.1, span(i, 5, d), w, 0.025, d / 5 - 0.03, 'wood');
    return 0.125;
  }
  pot(x: number, y: number, z: number, h: number, k: number, raw = false) {
    const s = this.n(k, 1) % 4, r = h * (s === 3 ? 0.75 : 0.36);
    const prof: [number, number][] = s === 0 ? [[r * 0.6, 0], [r, h * 0.35], [r * 0.8, h * 0.65], [r * 0.4, h * 0.85], [r * 0.5, h]]
      : s === 1 ? [[r * 0.75, 0], [r * 0.85, h * 0.6], [r * 0.5, h * 0.88], [r * 0.55, h]]
      : s === 2 ? [[r * 0.8, 0], [r, h * 0.5], [r * 0.95, h]] : [[r * 0.45, 0], [r * 0.8, h * 0.2], [r, h * 0.5]];
    const top = prof[prof.length - 1];
    if (raw) this.lathe(shade(this.of([CLAY, 0xb8a890, 0x8a6a58, 0xc8b8a0], k >> 2), 1), x, y, z, prof, { n: 10, m: 'paint' });
    else this.lathe(0xffffff, x, y, z, prof, { n: 10, uv: cell('glaze', this.n(k, 2)) });
    this.disc(raw ? 0x6a5040 : 0x2a2420, x, y + top[1] - 0.008, z, top[0] * 0.92, 8);
  }
  flatOf(x: number, y: number, z: number, k: number, w = 0.5, d = 0.28) {
    this.box(0x26282a, x, y, z, w, 0.06, d, 'gloss'); this.top(0x3e2c20, x, y + 0.063, z, w - 0.03, d - 0.03);
    const n = this.fine ? 4 : 2;
    for (let i = 0; i < n; i++) for (let j = 0; j < (this.fine ? 2 : 1); j++) this.cross(cell('sprig', (k + i) % 4), x + span(i, n, w - 0.04), y + 0.05, z + (this.fine ? (j - 0.5) * d * 0.5 : 0), 0.16, 0.12 + (k % 3) * 0.03, i + j, 2);
  }
  pots(x: number, y: number, z: number, n = 5, c = 0xb8683e, r = 0.08) { for (let i = 0; i < n; i++) this.cyl(shade(c, i % 2 ? 0.92 : 1), x, y + i * 0.04, z, r * 0.7, 0.12, r, 10); this.disc(0x4a2c20, x, y + (n - 1) * 0.04 + 0.123, z, r * 0.85, 10); }
  jar(c: number, x: number, y: number, z: number, r = 0.05, h = 0.14, lid = 0x8a8c90) {
    this.cyl(c, x, y, z, r, h, r, 8, 'gloss'); this.cyl(lid, x, y + h, z, r * 1.04, 0.025, r * 1.04, 8, 'metal');
    if (this.fine) this.plain(0xeeeae0, x, y + h * 0.3, z - r - 0.003, r * 1.2, h * 0.4);
  }
  gas(c: number, x: number, z: number, h = 1.3, r = 0.11) {
    this.lathe(c, x, 0, z, [[r, 0], [r, h - 0.15], [r * 0.8, h - 0.06], [r * 0.35, h]], { n: 12 });
    this.cyl(BRASS, x, h, z, 0.03, 0.1, 0.03, 8, 'metal');
    if (this.fine) this.wheel(0xe8e8e0, x + 0.06, h + 0.08, z - 0.03, 0.035, 0.02, 'paint', 8);
  }
  toolbox(c: number, x: number, y: number, z: number, w = 0.42) {
    this.box(c, x, y, z, w, 0.13, 0.2, 'gloss'); this.box(shade(c, 0.85), x, y + 0.13, z, w, 0.04, 0.15, 'gloss');
    this.box(STEEL, x, y + 0.17, z, w * 0.4, 0.02, 0.02, 'metal'); this.top(DARK, x, y + 0.132, z, w + 0.004, 0.204);
    for (const s of [-1, 1]) this.plain(STEEL, x + s * w * 0.3, y + 0.1, z - 0.103, 0.03, 0.04, 'metal');
  }
  crate(x: number, y: number, z: number, w = 0.6, h = 0.4, d = 0.45, c = 0xa88458) {
    this.box(shade(c, 0.6), x, y, z, w - 0.03, h - 0.01, d - 0.03, 'wood');
    const n = Math.max(2, Math.round(h / 0.13));
    for (let i = 0; i < n; i++) this.box(shade(c, 0.92 + (i % 2) * 0.1), x, y + (i * h) / n, z, w, h / n - 0.025, d, 'wood');
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.box(shade(c, 0.85), x + i * (w / 2 - 0.03), y, z + j * (d / 2 - 0.03), 0.07, h, 0.07, 'wood');
    this.top(shade(c, 0.95), x, y + h + 0.002, z, w - 0.02, d - 0.02, 'wood');
  }
  vise(x: number, y: number, z: number, c = BLUE) {
    this.cyl(c, x, y, z, 0.09, 0.05, 0.08, 10, 'gloss'); this.box(c, x, y + 0.05, z, 0.12, 0.1, 0.24, 'gloss');
    this.box(STEEL, x, y + 0.13, z - 0.1, 0.15, 0.04, 0.03, 'metal'); this.box(STEEL, x, y + 0.13, z - 0.03, 0.15, 0.04, 0.03, 'metal');
    this.box(STEEL, x, y + 0.02, z - 0.15, 0.015, 0.18, 0.015, 'metal');
  }
  framed(uv: UV, c = WALNUT, m: Mat = 'sign') {
    this.box(c, 0, 0, 0, this.w, this.h, this.d, 'wood');
    this.pic(uv, 0, 0.04, -this.hd - 0.003, this.w - 0.08, this.h - 0.08, 0xffffff, m, 0.92, 1);
  }
}

type Draw = (p: Brush) => void;
type Gear = [string, V, Draw, 'hang'?];

const machine = (p: Brush) => p.cyc([GREEN, BLUE, 0x6a7a5a, 0x5a7088]);

const stocked = (lines: Line[], c = 0x5a6068): Gear => ['shelf', [1.8, 2.0, 0.5], (p) => {
  const { ys, step } = p.rack(4, c);
  ys.forEach((y, i) => shelve(p, lines[(i + p.v) % lines.length], p.v * 7 + i, p.w - 0.12, y, -p.hd + 0.02, p.d - 0.06, step));
}];
const hung = (a: Art, c = WALNUT, w = 1.2): Gear => ['board', [w, +(w / 1.5).toFixed(2), 0.04], (p) => p.framed(p.art(a), c), 'hang'];

const station = (a: Art | 'bench', frame: number, lid: number, on: (p: Brush, y: number) => void, below?: (p: Brush) => void): Gear => ['workbench', [1.8, 1.75, 0.75], (p) => {
  const y = 0.9;
  p.bench(y, frame, lid);
  if (a === 'bench') p.backboard(y, cell('bench', p.v), frame, GOODS_MAT); else p.backboard(y, p.art(a), frame);
  if (below) below(p); else { p.carton(-0.45, 0.21, 0); p.tote(p.cyc([BLUE, RED, 0x5a6a5a]), 0.4, 0.21, 0); }
  on(p, y);
}];

const island = (frame: number, lid: number, on: (p: Brush, y: number) => void, below?: (p: Brush) => void, size: V = [2.0, 0.9, 1.0]): Gear => ['workbench', size, (p) => {
  p.bench(p.h, frame, lid);
  if (below) below(p); else { p.carton(-0.45, 0.21, 0, 0.5, 0.35, 0.4); p.tote(p.cyc([0x3d5a78, 0x8a4a3a, 0x5a6a5a]), 0.4, 0.21, 0.05, 0.55, 0.3, 0.4); }
  on(p, p.h);
}];

export const GEAR = {
  goldsmith: ['workbench', [1.5, 1.85, 0.7], (p) => {
    const { w, h, d, hw, hd } = p, y = 0.95, c = p.cyc([0x7a5236, 0x6a4630, 0x8a6040]);
    for (const s of [-1, 1]) { p.box(c, s * (hw - 0.2), 0, 0.02, 0.38, y - 0.05, d - 0.06, 'wood'); p.drawers(c, s * (hw - 0.2), 0.06, -hd + 0.05, 0.33, y - 0.14, 6); }
    p.box(shade(c, 0.8), 0, 0, hd - 0.03, w - 0.7, y - 0.05, 0.03, 'wood');
    p.box(0x9a9ea2, 0, y - 0.3, -0.05, w - 0.8, 0.04, d - 0.1, 'metal'); p.top(0xb89a60, 0, y - 0.257, -0.08, 0.3, 0.2, 'metal');
    p.box(BIRCH, 0, y - 0.05, 0, w, 0.05, d, 'wood');
    p.box(0xd0b088, 0, y - 0.06, -hd - 0.07, 0.1, 0.04, 0.16, 'wood');
    p.box(c, 0, y, hd - 0.015, w, h - y, 0.03, 'wood');
    for (const s of [-1, 1]) p.box(c, s * (hw - 0.02), y, hd - 0.13, 0.04, h - y, 0.26, 'wood');
    p.box(c, 0, h - 0.05, hd - 0.16, w + 0.04, 0.05, 0.32, 'wood');
    p.box(0xc0a878, 0, h - 0.07, hd - 0.24, w - 0.3, 0.02, 0.05, 'glow');
    p.sign(p.art('fine'), 0, y + 0.28, hd - 0.034, w - 0.5, h - y - 0.36);
    p.box(c, 0, y + 0.24, hd - 0.12, w - 0.08, 0.03, 0.22, 'wood');
    for (let i = 0; i < 8; i++) p.jar(p.of([GOLD, 0xc8ccd0, 0x2a6a8a, 0x9a2a3a, 0x2a7a5a, 0xe8e0d0], i, 4), span(i, 8, w - 0.2), y, hd - 0.12, 0.045, 0.12 + (i % 3) * 0.02, BRASS);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.box(i % 2 ? 0x2a3040 : 0x5a2a30, s * (hw - 0.14), y + 0.3 + i * 0.16, hd - 0.12, 0.18, 0.1, 0.16, 'fabric');
    p.tray(cell('jewels', p.v), -0.45, y, -0.1, 0.36, 0.025, 0.27);
    p.box(STEEL, 0.05, y, -0.12, 0.12, 0.025, 0.12, 'metal'); p.cyl(GOLD, 0.05, y + 0.025, -0.12, 0.025, 0.012, 0.025, 10, 'metal');
    p.roll(STEEL, 0.3, y + 0.02, -0.2, 0.02, 0.3, 'metal', 8, 0.006);
    p.soft(0x3a3e44, 0.52, y, 0.02, 0.16, 0.14, 0.2, 'gloss');
    p.tube(DARK, [0.52, y + 0.1, -0.08], [0.35, y + 0.03, -0.05], 0.01, 'paint');
    p.box(0xd8d0c0, 0.28, y, 0.08, 0.14, 0.03, 0.14, 'stone');
    p.lamp(-0.15, y, 0.08, 0.18, BRASS);
  }],
  safe: ['cabinet', [0.85, 1.3, 0.75], (p) => {
    const { w, h, d, hd } = p, c = p.cyc([0x2e3a34, 0x2a2c30, 0x4a2a28]);
    p.box(DARK, 0, 0, 0, w - 0.06, 0.08, d - 0.06, 'metal');
    p.soft(c, 0, 0.08, 0.02, w, h - 0.08, d - 0.04, 'gloss', 0.04);
    p.box(shade(c, 1.25), 0, 0.18, -hd + 0.03, w - 0.18, h - 0.3, 0.03, 'gloss');
    for (const [x, y, a, b] of [[0, 0.24, w - 0.3, 0.012], [0, h - 0.2, w - 0.3, 0.012], [-(w - 0.3) / 2, 0.24, 0.012, h - 0.43], [(w - 0.3) / 2, 0.24, 0.012, h - 0.43]]) p.plain(BRASS, x, y, -hd + 0.012, a, b, 'metal');
    p.wheel(BRASS, 0, h * 0.68, -hd + 0.005, 0.07, 0.03); p.wheel(DARK, 0, h * 0.68, -hd - 0.012, 0.045, 0.01, 'gloss');
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; p.rod(BRASS, [0, h * 0.45, -hd - 0.02], [Math.cos(a) * 0.13, h * 0.45 + Math.sin(a) * 0.13, -hd - 0.02], 0.02); }
    for (const y of [0.35, h - 0.45]) p.cyl(BRASS, -w / 2 + 0.1, y, -hd + 0.02, 0.02, 0.14, 0.02, 8, 'metal');
  }],
  jewelcase: ['display_case', [1.4, 2.0, 0.45], (p) => {
    const { w, h, d, hd } = p, c = 0x5a3c2a;
    body(p, c, w, 0.8, d, 0x2a2a30);
    p.box(0x2e3a44, 0, 0.8, hd - 0.02, w, h - 0.8, 0.04, 'fabric');
    for (const s of [-1, 1]) p.box(c, s * (p.hw - 0.025), 0.8, 0, 0.05, h - 0.8, d, 'wood');
    p.box(c, 0, h - 0.1, 0, w, 0.1, d, 'wood'); p.box(0xc0a878, 0, h - 0.12, -hd + 0.08, w - 0.2, 0.02, 0.04, 'glow');
    for (let j = 0; j < 3; j++) {
      const y = 0.8 + j * 0.37;
      if (j) p.box(BRASS, 0, y - 0.02, 0, w - 0.1, 0.02, d - 0.08, 'metal');
      for (let i = 0; i < 4; i++) {
        const x = span(i, 4, w - 0.15);
        if ((i + j) % 2) { p.box(0x1e2236, x, y, -0.12, 0.28, 0.02, 0.1); p.lean(cell('jewels', i + j + p.v), x, y + 0.02, -0.14, 0.28, 0.16, 0.14); }
        else { p.box(0x1e1e22, x, y, 0.02, 0.12, 0.03, 0.1); p.pic(cell('bust', (i + j) % 3), x, y + 0.02, 0, 0.22, 0.3); }
      }
    }
    p.M.quad('glass', 0xffffff, [p.hw - 0.05, 0.8, -hd + 0.01], [-(w - 0.1), 0, 0], [0, h - 0.9, 0]);
  }],
  polisher: ['machine', [1.3, 1.5, 0.7], (p) => {
    const y = 0.85;
    body(p, 0x6a4630, p.w, y, p.d, 0x8a8e92);
    p.box(0x5a6068, 0, y, p.hd - 0.05, p.w, 0.6, 0.1, 'metal'); p.box(0x5a6068, 0, y + 0.55, 0.05, p.w, 0.08, p.d - 0.1, 'metal');
    for (const s of [-1, 1]) p.box(0x5a6068, s * (p.hw - 0.03), y, 0.05, 0.06, 0.55, p.d - 0.1, 'metal');
    p.box(DARK, 0, y, 0, 0.2, 0.12, 0.2, 'metal'); p.roll(BLUE, 0, y + 0.22, 0, 0.11, 0.3, 'gloss');
    p.roll(STEEL, 0, y + 0.22, 0, 0.015, 0.8, 'metal', 6);
    p.roll(0xe8dcc0, -0.32, y + 0.22, 0, 0.1, 0.06, 'fabric'); p.roll(0xc8a070, 0.32, y + 0.22, 0, 0.1, 0.06, 'fabric');
    p.box(0xc0a878, 0, y + 0.53, -0.1, p.w - 0.4, 0.02, 0.05, 'glow');
  }],
  gemtable: island(WALNUT, 0x8a6040, (p, y) => {
    for (const q of [0, 2]) {
      p.side(q);
      for (let i = 0; i < 3; i++) p.tray(cell(i === 1 ? 'watches' : 'jewels', p.v + i + q), span(i, 3, 1.5), y, -0.22, 0.4, 0.025, 0.3);
    }
    p.side(0);
    for (const s of [-1, 1]) { p.box(0x1e1e22, s * 0.6, y, 0, 0.14, 0.03, 0.1); p.cross(cell('bust', s > 0 ? 0 : 1), s * 0.6, y + 0.02, 0, 0.24, 0.32, 0, 1); }
    p.lamp(0, y, 0.05, 0.15, BRASS);
  }, (p) => { for (let i = 0; i < 4; i++) p.box(p.of([0x2a3040, 0x5a2a30, 0x2e4a3a], i), span(i, 4, 1.4), 0.21, 0, 0.3, 0.14, 0.4, 'fabric'); }, [1.8, 0.9, 0.9]),
  sketch: hung('sketch', BRASS, 0.9),

  farmbench: station('tools', 0x6a4630, 0xa87c50, (p, y) => {
    p.vise(0.65, y, -0.2, RED);
    p.toolbox(0x8a3a30, -0.55, y, 0.05);
    p.cyl(IRON, 0.05, y, -0.1, 0.14, 0.04, 0.14, 14, 'metal'); p.cyl(DARK, 0.05, y + 0.04, -0.1, 0.05, 0.01);
    labelled(p, 'paintcan', 0.35, y, 0.18, 0.08, 0.18, 3, STEEL); labelled(p, 'paintcan', -0.15, y, 0.2, 0.08, 0.18, 5, STEEL);
    p.roll(0x8a5a3a, -0.3, y + 0.03, -0.22, 0.03, 0.35, 'metal', 8);
  }, (p) => { p.soft(RED, -0.5, 0.21, 0, 0.3, 0.4, 0.2, 'gloss'); p.bucket(0x8a8e92, 0.05, 0.21, 0); p.tote(0x3e6a3a, 0.5, 0.21, 0, 0.45, 0.3); }),
  farmrack: stocked(['oil', 'garden', 'auto', 'builder'], 0x6a5a48),
  longtools: ['shelf', [1.6, 1.8, 0.35], (p) => {
    const { w, hd } = p;
    p.box(0x8a6a48, 0, 0.2, hd - 0.02, w, 1.5, 0.04, 'wood');
    p.box(WALNUT, 0, 1.15, hd - 0.1, w, 0.06, 0.14, 'wood'); p.box(WALNUT, 0, 0, 0, w, 0.08, p.d, 'wood');
    for (let i = 0; i < 7; i++) {
      const x = span(i, 7, w - 0.1), k = (i + p.v) % 4, z = 0.0;
      p.tube(k === 3 ? 0x3e6a3a : 0xc09a68, [x, 0.3, z - 0.05], [x, 1.65, z + 0.06], 0.018, 'wood');
      if (k === 0) { p.box(IRON, x, 0.08, z - 0.06, 0.2, 0.26, 0.02, 'metal'); p.box(DARK, x, 1.62, z + 0.06, 0.12, 0.03, 0.03); }
      else if (k === 1) { p.box(0x3e6a3a, x, 1.6, z + 0.06, 0.2, 0.03, 0.03, 'metal'); for (let t = 0; t < 6; t++) p.box(IRON, x - 0.09 + t * 0.036, 1.6, z - 0.0, 0.012, 0.012, 0.1, 'metal'); }
      else if (k === 2) for (let t = 0; t < 4; t++) p.tube(IRON, [x - 0.08 + t * 0.053, 0.1, z - 0.08], [x - 0.08 + t * 0.053, 0.34, z - 0.05], 0.008);
      else { p.box(IRON, x, 0.1, z - 0.1, 0.16, 0.1, 0.015, 'metal'); p.box(IRON, x, 0.2, z - 0.08, 0.02, 0.12, 0.06, 'metal'); }
    }
  }],
  feed: ['crates', [1.2, 0.95, 1.0], (p) => {
    const y0 = p.pallet();
    for (let j = 0; j < 5; j++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      if (j === 4 && i + k > (p.v % 2)) continue;
      const x = (i - 0.5) * 0.58, z = (k - 0.5) * 0.48, y = y0 + j * 0.16;
      p.sack(p.art('burlap'), x, y, z, 0.56, 0.155, 0.46); if (!k && p.fine) p.sign(part(p.art('burlap'), 0, 0.3, 1, 0.7), x, y + 0.03, z - 0.233, 0.4, 0.09);
    }
  }],
  plough: ['machine', [2.2, 1.2, 1.2], (p) => {
    const c = p.cyc([0x3e6a3a, 0xa83a2a, 0xc8782a, 0x2f5a8a]);
    for (const z of [-0.3, 0.3]) p.box(c, 0, 0.62, z, p.w - 0.1, 0.1, 0.1, 'gloss');
    for (const x of [-0.9, 0, 0.9]) p.box(c, x, 0.62, 0, 0.1, 0.1, 0.7, 'gloss');
    for (const s of [-1, 1]) { p.rod(c, [s * 0.4, 0.7, -0.3], [0, 1.15, -0.4], 0.07, 'gloss'); }
    p.rod(c, [0, 1.15, -0.4], [0, 0.7, 0.3], 0.07, 'gloss');
    for (const z of [-0.3, 0.3]) { p.roll(DARK, 0, 0.3, z, 0.03, p.w - 0.3, 'metal', 6); for (let i = 0; i < 8; i++) p.roll(0x8a8e92, span(i, 8, p.w - 0.4), 0.3, z, 0.26, 0.02, 'metal', 14, 0.2); for (const s of [-0.6, 0.6]) p.box(c, s, 0.3, z, 0.06, 0.32, 0.06, 'gloss'); }
  }],
  crates: ['crates', [1.3, 1.3, 1.1], (p) => {
    const y = p.pallet();
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      if (j === 2 && (i + k + p.v) % 3) continue;
      p.crate((i - 0.5) * 0.63, y + j * 0.38, (k - 0.5) * 0.53, 0.6, 0.37, 0.5, p.of([0xa88458, 0x9a7a54, 0xb89468], i + j, k));
    }
  }],
  pushmower: ['machine', [1.2, 1.0, 0.6], (p) => {
    const c = p.cyc([0x8a3a30, 0x4a6a44, 0xa8642a, 0x3a3e44]);
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.tyre(-0.25 + i * 0.22, 0.09, j * 0.26, 0.09, 0.05, 0x8a8a84);
    p.lathe(c, -0.25, 0.1, 0, [[0.27, 0], [0.26, 0.08], [0.18, 0.14], [0.12, 0.15]], { n: 16, m: 'gloss', cap: true });
    p.cyl(0x5a5e64, -0.25, 0.24, 0, 0.11, 0.1, 0.11, 12, 'metal'); p.cyl(DARK, -0.25, 0.34, 0, 0.12, 0.06, 0.1, 12, 'gloss'); p.cyl(c, -0.25, 0.4, 0, 0.06, 0.01, 0.06, 10);
    p.soft(0x3a3a3a, 0.2, 0.2, 0, 0.38, 0.22, 0.32, 'fabric');
    for (const j of [-1, 1]) p.tube(0x4a4e54, [-0.05, 0.2, j * 0.2], [0.58, 0.95, j * 0.2], 0.012);
    p.tube(DARK, [0.58, 0.95, -0.2], [0.58, 0.95, 0.2], 0.016, 'paint'); p.tube(0x4a4e54, [0.4, 0.74, -0.2], [0.4, 0.74, 0.2], 0.01);
  }],
  engine: ['machine', [1.3, 1.2, 0.8], (p) => {
    const st = 0x7a3a32; p.box(st, 0, 0.08, 0, 1.0, 0.07, 0.08, 'gloss'); for (const x of [-0.45, 0.4]) p.box(st, x, 0.08, 0, 0.08, 0.07, 0.7, 'gloss');
    for (const x of [-0.45, 0.4]) for (const s of [-1, 1]) p.wheel(DARK, x, 0.05, s * 0.32, 0.05, 0.04, 'paint', 8);
    p.box(st, 0.4, 0.1, 0, 0.08, 0.75, 0.08, 'gloss'); p.roll(st, 0.3, 0.8, 0, 0.05, 0.25, 'gloss', 8);
    p.soft(0x5a5e62, -0.1, 0.6, 0, 0.6, 0.35, 0.34, 'metal', 0.03); p.box(DARK, -0.1, 0.48, 0, 0.5, 0.12, 0.28, 'metal');
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) p.tube(0x6a5444, [-0.32 + i * 0.15, 0.88, s * 0.17], [-0.3 + i * 0.13, 0.68, s * 0.24], 0.025);
    for (const s of [-1, 1]) p.roll(0x6a5444, -0.1, 0.68, s * 0.24, 0.035, 0.5, 'metal', 8);
    for (const s of [-1, 1]) { p.soft(p.cyc([0x8a4a34, 0x4a5e74, 0x4e6448]), -0.1, 0.93, s * 0.13, 0.56, 0.09, 0.13, 'gloss', 0.03); }
    p.cyl(STEEL, -0.1, 0.95, 0, 0.14, 0.1, 0.14, 14, 'metal'); p.roll(DARK, -0.43, 0.75, 0, 0.1, 0.05, 'metal');
  }],
  welder: ['machine', [0.9, 1.5, 0.7], (p) => {
    for (const s of [-1, 1]) p.wheel(0x1e1e1e, 0.2, 0.14, s * 0.3, 0.14, 0.06, 'paint');
    p.box(DARK, -0.05, 0.12, 0, 0.7, 0.05, 0.5, 'metal');
    p.soft(p.cyc([0x2f5d9a, RED]), -0.12, 0.3, 0, 0.55, 0.42, 0.36, 'gloss', 0.03);
    for (const x of [-0.35, 0.1]) p.box(DARK, x, 0.17, 0, 0.04, 0.13, 0.4, 'metal');
    p.sign(p.art('panel'), -0.12, 0.42, -0.184, 0.3, 0.2);
    p.gas(0x3a6a48, 0.3, 0.05, 1.35, 0.1);
    p.wheel(DARK, -0.12, 0.5, 0.22, 0.15, 0.06, 'paint');
  }],
  compressor: ['machine', [1.3, 1.0, 0.55], (p) => {
    const c = p.cyc([RED, 0x2f5d9a, 0x3a3e44]);
    p.roll(c, 0, 0.38, 0, 0.24, 1.0, 'gloss', 16); for (const s of [-1, 1]) p.ball(c, s * 0.5, 0.38, 0, 0.1, 0.24, 0.24, 'gloss', 12);
    for (const s of [-1, 1]) p.tyre(0.4, 0.12, s * 0.24, 0.12, 0.06);
    p.box(DARK, -0.4, 0, 0, 0.06, 0.2, 0.3, 'metal');
    p.box(DARK, 0, 0.6, 0, 0.7, 0.04, 0.3, 'metal'); p.roll(0x3a3e44, -0.15, 0.76, 0, 0.12, 0.3); p.box(IRON, 0.2, 0.64, 0, 0.18, 0.28, 0.2, 'metal');
    p.wheel(0xe8e8e0, 0.35, 0.75, -0.16, 0.05, 0.03, 'paint', 10);
  }],
  drums: ['crates', [1.3, 0.95, 0.7], (p) => {
    for (const s of [-1, 1]) {
      const c = p.cyc([0x2f5a8a, 0x8a3a2a, 0x3e6a48, 0x4a4e54], s + 1), x = s * 0.32;
      p.cyl(c, x, 0, 0, 0.29, 0.9, 0.29, 16, 'gloss');
      for (const y of [0.3, 0.6, 0.88]) p.cyl(shade(c, 0.8), x, y, 0, 0.3, 0.03, 0.3, 16, 'gloss');
      p.plain(0xe8e0c8, x, 0.38, -0.295, 0.2, 0.16);
    }
  }],
  farmtable: island(0x6a4630, 0x9a7450, (p, y) => {
    p.vise(0.8, y, -0.35, 0x7a3a32);
    p.cyl(0x262626, -0.5, y, 0.08, 0.26, 0.13, 0.26, 18); p.cyl(0x8a8478, -0.5, y + 0.13, 0.08, 0.15, 0.008, 0.15, 14, 'metal'); p.cyl(DARK, -0.5, y + 0.138, 0.08, 0.05, 0.01, 0.05, 10);
    p.box(0x5a5e62, 0.15, y, 0.12, 0.26, 0.16, 0.22, 'metal'); p.cyl(0x6a6e74, 0.15, y + 0.16, 0.12, 0.09, 0.04, 0.09, 12, 'metal'); p.roll(STEEL, 0.36, y + 0.08, 0.12, 0.025, 0.18, 'metal', 8);
    p.cyl(IRON, -0.05, y, -0.22, 0.11, 0.03, 0.11, 16, 'metal'); p.cyl(DARK, -0.05, y + 0.03, -0.22, 0.04, 0.01); p.cyl(0x8a6a4a, 0.2, y, -0.12, 0.08, 0.03, 0.08, 14, 'metal');
    p.roll(0x8a5a3a, 0.3, y + 0.02, -0.36, 0.02, 0.6, 'metal', 8); p.top(0x8a4a3a, -0.6, y + 0.004, -0.32, 0.25, 0.18, 'fabric');
    p.toolbox(0x8a3a30, 0.72, y, 0.28, 0.4); p.tray(cell('knobs', p.v), 0.5, y, -0.08, 0.26, 0.03, 0.18);
  }, (p) => { p.sack(p.art('burlap'), -0.45, 0.21, 0); p.sack(p.art('burlap'), -0.45, 0.37, 0); p.bucket(0x8a8e92, 0.3, 0.21, 0.1); p.crate(0.65, 0.21, -0.05, 0.45, 0.32, 0.4); }),
  tyres: ['crates', [0.8, 0.9, 0.8], (p) => { for (let i = 0; i < 3 + (p.v % 2); i++) { p.cyl(0x222222, (i % 2) * 0.03, i * 0.22, 0, 0.36, 0.21, 0.36, 16); p.disc(0x0e0e0e, (i % 2) * 0.03, i * 0.22 + 0.213, 0, 0.2, 12); } }],
  barrow: ['crates', [1.4, 0.7, 0.7], (p) => {
    p.tyre(-0.5, 0.2, 0, 0.2, 0.1);
    p.lathe(p.cyc([0x3e6a48, 0xa83a2a, 0x8a8e92]), -0.1, 0.32, 0, [[0.25, 0], [0.4, 0.3]], { n: 8, m: 'gloss', sz: 0.8 }); p.disc(0x3e2c20, -0.1, 0.58, 0, 0.36, 8, 'paint', 0.8);
    for (const s of [-1, 1]) { p.tube(0xb08a58, [-0.5, 0.2, s * 0.1], [0.68, 0.62, s * 0.28], 0.02, 'wood'); p.tube(DARK, [0.15, 0.42, s * 0.2], [0.2, 0, s * 0.22], 0.015); }
  }],

  potting: ['workbench', [2.0, 1.7, 0.8], (p) => {
    const { w, d, hd } = p, y = 0.9;
    p.bench(y, 0x7a5a3a, 0xa88458);
    for (const s of [-1, 1]) p.box(0x8a6a48, s * (p.hw - 0.02), y, 0, 0.04, 0.15, d, 'wood');
    p.box(0x8a6a48, 0, y, hd - 0.02, w, 0.8, 0.04, 'wood'); p.box(0x8a6a48, 0, y + 0.5, hd - 0.15, w, 0.03, 0.28, 'wood');
    p.box(0x8a6a48, -0.45, y, -hd + 0.02, 1.0, 0.12, 0.04, 'wood'); p.box(0x8a6a48, 0.05, y, 0, 0.04, 0.12, d, 'wood');
    p.lie(art(p.sheet, 'soil', 0, p.scale), -0.47, y + 0.08, 0, 0.98, d - 0.1);
    p.pots(-0.3, y + 0.08, -0.15, 1); plant(p, -0.7, y + 0.08, 0.05, 0.3, p.v);
    p.flatOf(0.5, y, -0.12, p.v); p.pots(0.25, y, 0.2); p.pots(0.75, y, 0.2, 4, 0x2a2c2e);
    for (let i = 0; i < 6; i++) plant(p, span(i, 6, w - 0.2), y + 0.53, hd - 0.15, 0.26 + (i % 2) * 0.06, p.v * 5 + i);
    p.pack(cell('garden', p.v), -0.5, 0.21, 0, 0.5, 0.4, 0.4); p.pack(cell('garden', p.v + 1), 0.05, 0.21, 0, 0.45, 0.35, 0.4); p.bucket(0x3e6a48, 0.6, 0.21, 0);
  }],
  growrack: ['shelf', [1.6, 2.0, 0.6], (p) => {
    const { ys, step } = p.rack(4, 0x8a8e92, 0x9a9ea2);
    ys.forEach((y, j) => {
      for (let i = 0; i < 3; i++) p.flatOf(span(i, 3, p.w - 0.1), y, 0, i + j + p.v, 0.46, 0.4);
      p.box(0xa898b0, 0, y + step - 0.03, 0, p.w - 0.2, 0.03, 0.08, 'glow');
    });
    p.box(0x9a9ea2, 0, p.h - 0.03, 0, p.w, 0.03, p.d, 'metal');
  }],
  gardenrack: stocked(['garden', 'plants', 'garden'], 0x4a6a50),
  seedlings: island(0x6a7078, 0x9a9ea2, (p, y) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { if ((i + j + p.v) % 5 === 4) plant(p, span(i, 4, 1.9), y, span(j, 3, 0.95), 0.35, i + j); else p.flatOf(span(i, 4, 1.9), y, span(j, 3, 0.95), i + j * 2 + p.v, 0.44, 0.28); } },
    (p) => { p.pack(cell('garden', p.v), -0.5, 0.21, 0, 0.5, 0.4, 0.4, { back: true }); p.pots(0.3, 0.21, 0, 6, 0xb8683e, 0.12); p.pots(0.6, 0.21, 0.1, 5, 0x2a2c2e, 0.12); }, [2.0, 0.85, 1.05]),
  soilbin: ['crates', [1.2, 0.9, 0.9], (p) => {
    p.box(0x8a6a48, 0, 0, 0, p.w, 0.8, p.d, 'wood');
    for (const y of [0.25, 0.5]) p.box(0x6a4e34, 0, y, 0, p.w + 0.01, 0.02, p.d + 0.01, 'wood');
    p.lie(art(p.sheet, 'soil', 0, p.scale), 0, 0.804, 0, p.w - 0.08, p.d - 0.08);
    p.tube(0xc09a68, [0.2, 0.8, 0], [0.5, 1.3, 0.2], 0.018, 'wood');
  }],
  botany: hung('botany'),
  prepbench: ['workbench', [1.8, 1.7, 0.75], (p) => {
    const { w, hd } = p, y = 0.9;
    body(p, 0x8a8478, w, y, p.d, 0x3a3c40);
    for (const s of [-1, 1]) p.box(IRON, s * (p.hw - 0.04), y, hd - 0.04, 0.04, 0.8, 0.04, 'metal');
    for (const k of [0.42, 0.76]) p.box(0x9a9ea2, 0, y + k, hd - 0.14, w, 0.03, 0.28, 'metal');
    for (let i = 0; i < 12; i++) { const c = p.of([0x6a4a30, 0x8a6a48, 0xc8a050, 0x7a7a48, 0x5a4030], i >> 1); p.jar(c, span(i, 12, w - 0.2), y + 0.45, hd - 0.14, 0.05, 0.16); }
    for (let i = 0; i < 9; i++) p.soft(0xb8946a, span(i, 9, w - 0.2), y + 0.79, hd - 0.14, 0.14, 0.2, 0.1, 'fabric', 0.02);
    for (let i = 0; i < 4; i++) p.cyl(i % 2 ? BRASS : shade(BRASS, 0.85), -0.6, y + i * 0.06, -0.05, 0.12, 0.058, 0.12, 14, 'metal');
    p.disc(0x6a4a30, -0.6, y + 0.245, -0.05, 0.1, 12);
    p.box(0xd8d8d0, -0.15, y, -0.1, 0.22, 0.07, 0.28, 'gloss'); p.cyl(STEEL, -0.15, y + 0.07, -0.08, 0.08, 0.01, 0.08, 12, 'metal');
    for (let i = 0; i < 2; i++) { p.box(STEEL, 0.25 + i * 0.38, y, -0.08, 0.34, 0.04, 0.4, 'metal'); p.lie(art(p.sheet, 'soil', (p.v + i) % 2 ? 1 : 0, p.scale), 0.25 + i * 0.38, y + 0.043, -0.08, 0.3, 0.36); }
  }],
  samplerack: ['shelf', [1.8, 2.0, 0.5], (p) => {
    const { ys, step } = p.rack(5, 0x6a7078, 0x9a9ea2);
    ys.forEach((y, j) => {
      const k = (j + p.v) % 3;
      if (k === 0) for (let i = 0; i < 10; i++) p.jar(p.of([0x6a4a30, 0x8a6a48, 0xc8a050, 0x7a7a48], i + j * 3), span(i, 10, p.w - 0.15), y, -0.1, 0.06, 0.2);
      else if (k === 1) for (let i = 0; i < 8; i++) { p.soft(0xb8946a, span(i, 8, p.w - 0.15), y, -0.05, 0.17, Math.min(0.26, step), 0.14, 'fabric', 0.02); p.plain(0xf0ece0, span(i, 8, p.w - 0.15), y + 0.08, -0.124, 0.1, 0.07); }
      else for (let i = 0; i < 3; i++) p.tote(p.of([0x4a6a8a, 0x6a7a5a, 0x8a8a84], i + j), span(i, 3, p.w - 0.15), y, 0, 0.5, Math.min(0.24, step - 0.03), 0.38);
    });
  }],
  dryer: ['machine', [1.1, 1.7, 0.8], (p) => {
    legs(p, IRON, p.w - 0.1, p.d - 0.1, 0.4, 0.06);
    p.soft(0xc8c8c0, 0, 0.4, 0.02, p.w, 1.3, p.d - 0.04, 'gloss', 0.03);
    p.box(0xa8aaa6, -0.1, 0.5, -p.hd + 0.03, p.w - 0.4, 1.1, 0.03, 'metal'); p.plain(0x2a2a28, -0.1, 0.85, -p.hd + 0.012, 0.4, 0.4, 'gloss');
    p.box(DARK, 0.18, 0.95, -p.hd, 0.03, 0.25, 0.04, 'metal');
    p.sign(p.art('panel'), p.hw - 0.14, 1.2, -p.hd + 0.036, 0.2, 0.14);
  }],
  preptable: island(0x6a7078, STEEL, (p, y) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = span(i, 4, 1.8), z = (j - 0.5) * 0.46, k = (i + j + p.v) % 4;
      if (k === 3) { for (let q = 0; q < 4; q++) p.jar(p.of([0x6a4a30, 0xc8a050, 0x7a7a48], q + i), x + (q % 2 - 0.5) * 0.16, y, z + ((q >> 1) - 0.5) * 0.16, 0.05, 0.15); continue; }
      if (k === 2) { if (p.extra === 'fruit') p.tray(cell('fruit', i + p.v), x, y, z, 0.38, 0.06, 0.3); else for (let q = 0; q < 3; q++) p.soft(0xb8946a, x + (q - 1) * 0.13, y, z, 0.11, 0.2, 0.1, 'fabric', 0.02); continue; }
      p.box(0x8a8e92, x, y, z, 0.4, 0.04, 0.34, 'metal'); p.lie(art(p.sheet, 'soil', p.extra === 'rock' ? 3 : k, p.scale), x, y + 0.043, z, 0.36, 0.3);
    }
  }, (p) => { p.tote(0x4a6a8a, -0.45, 0.21, 0); p.sack(p.art('burlap'), 0.4, 0.21, 0); }),
  cores: ['shelf', [1.8, 1.9, 0.6], (p) => {
    const { ys } = p.rack(5, 0x5a6068);
    ys.forEach((y, j) => { for (let i = 0; i < 2; i++) { const x = span(i, 2, p.w - 0.1); p.box(0xb8946a, x, y, 0, 0.8, 0.1, 0.5, 'wood'); for (let k = 0; k < 4; k++) p.roll(p.of([0x8a8478, 0xa89a84, 0x6a645a, 0x9a7a64], k + j + i), x, y + 0.13, span(k, 4, 0.44), 0.045, 0.74, 'stone', 8); } });
  }],
  rocksaw: ['machine', [1.3, 1.4, 0.8], (p) => {
    legs(p, BLUE, 1.1, 0.6, 0.8, 0.07); p.box(BLUE, 0, 0.75, 0, p.w, 0.2, p.d, 'gloss'); p.top(0x4a5a5a, 0, 0.953, 0, p.w - 0.1, p.d - 0.1, 'gloss');
    p.wheel(STEEL, 0.1, 1.12, 0.05, 0.22, 0.01, 'metal', 18); p.box(YELLOW, 0.1, 1.15, 0.05, 0.5, 0.22, 0.1, 'gloss');
    p.roll(DARK, 0.1, 1.12, 0.25, 0.1, 0.25); p.roll(0x9a9080, -0.3, 1.02, -0.1, 0.07, 0.4, 'stone', 10);
  }],

  mill: ['machine', [1.5, 2.2, 1.3], (p) => {
    const c = machine(p);
    p.box(c, 0, 0, 0.15, 0.7, 0.12, 0.95); p.soft(c, 0, 0.12, 0.35, 0.42, 1.5, 0.5, 'paint', 0.08); p.cyl(DARK, 0, 0.9, 0.62, 0.1, 0.3, 0.1, 10, 'metal'); p.cyl(c, 0, 1.55, 0.35, 0.24, 0.1, 0.24, 16);
    p.soft(shade(c, 0.9), 0, 0.6, -0.12, 0.36, 0.35, 0.5); p.cyl(STEEL, 0, 0.12, -0.17, 0.05, 0.5, 0.05, 10, 'metal'); p.box(STEEL, 0, 0.15, 0.07, 0.3, 1.3, 0.03, 'metal');
    p.wheel(DARK, 0, 0.75, -0.4, 0.08, 0.06); p.box(STEEL, 0, 0.95, -0.22, p.w - 0.1, 0.1, 0.3, 'metal');
    if (p.fine) for (const z of [-0.3, -0.22, -0.14]) p.top(DARK, 0, 1.053, z, p.w - 0.15, 0.015);
    p.box(0x55585c, 0.1, 1.05, -0.22, 0.3, 0.12, 0.16, 'metal');
    p.soft(c, 0, 1.62, 0.12, 0.35, 0.25, 1.0); p.soft(c, 0, 1.5, -0.27, 0.3, 0.45, 0.32);
    p.cyl(STEEL, 0, 1.3, -0.27, 0.05, 0.2, 0.05, 10, 'metal'); p.cyl(DARK, 0, 1.95, -0.27, 0.13, 0.25);
    p.roll(DARK, p.hw - 0.03, 1.0, -0.22, 0.1, 0.04); p.rod(STEEL, [0.15, 1.65, -0.27], [0.35, 1.45, -0.37]);
    p.box(DARK, -0.45, 1.6, 0.1, 0.3, 0.18, 0.06); p.plain(0x902020, -0.45, 1.65, 0.066, 0.2, 0.08, 'glow'); p.rod(DARK, [-0.2, 1.7, 0.3], [-0.45, 1.7, 0.12]);
  }],
  lathe: ['machine', [2.2, 1.4, 0.8], (p) => {
    const c = machine(p), { w, hw, d } = p;
    for (const s of [-1, 1]) { p.soft(c, s * (hw - 0.3), 0.06, 0, 0.5, 0.64, 0.5); p.box(DARK, s * (hw - 0.3), 0, 0, 0.56, 0.06, 0.56); p.plain(shade(c, 0.8), s * (hw - 0.3), 0.15, -0.254, 0.36, 0.42); }
    p.box(shade(c, 0.7), 0, 0.25, 0.2, w - 1, 0.45, 0.05); p.roll(STEEL, 0.25, 0.8, -0.22, 0.02, w - 0.8, 'metal', 8);
    p.box(0x8a8e92, 0, 0.68, 0, w, 0.05, d - 0.1, 'metal'); p.box(STEEL, 0.1, 0.85, 0, w - 0.3, 0.12, 0.35, 'metal'); p.box(c, 0.1, 0.73, 0, w - 0.3, 0.12, 0.35);
    p.soft(c, -hw + 0.35, 0.85, 0, 0.65, 0.5, 0.5);
    for (let i = 0; i < 3; i++) p.wheel(DARK, -hw + 0.18 + i * 0.17, 1.1, -0.26, 0.04, 0.03, 'gloss', 8);
    p.roll(STEEL, -hw + 0.74, 1.15, 0, 0.13, 0.13); p.roll(0xc8b080, -0.0, 1.15, 0, 0.03, 0.6, 'metal', 8);
    p.box(c, 0, 0.8, -0.22, 0.45, 0.22, 0.12); p.wheel(STEEL, -0.1, 0.9, -0.3, 0.07, 0.03); p.box(0x55585c, 0, 0.97, -0.05, 0.3, 0.08, 0.4, 'metal'); p.box(DARK, 0, 1.05, -0.12, 0.12, 0.1, 0.12, 'metal');
    p.soft(c, hw - 0.4, 0.97, 0, 0.3, 0.25, 0.25); p.roll(STEEL, hw - 0.62, 1.15, 0, 0.02, 0.15, 'metal', 8, 0.04);
    p.box(shade(c, 1.1), 0.2, 0.75, 0.3, w - 0.9, 0.5, 0.02); p.box(YELLOW, -hw + 0.75, 1.3, 0, 0.2, 0.03, 0.3);
  }],
  drill: ['machine', [0.6, 1.8, 0.8], (p) => {
    const c = machine(p);
    p.box(c, 0, 0, 0.02, 0.42, 0.05, 0.65); p.cyl(c, 0, 0.05, 0.2, 0.08, 0.06, 0.06, 12); p.cyl(STEEL, 0, 0.1, 0.2, 0.04, 1.4, 0.04, 10, 'metal');
    p.cyl(IRON, 0, 0.95, -0.1, 0.18, 0.035, 0.18, 16, 'metal'); p.box(c, 0, 0.86, 0.1, 0.08, 0.1, 0.28); p.cyl(c, 0, 0.84, 0.2, 0.06, 0.14, 0.06, 10);
    p.box(c, 0, 1.48, 0.05, 0.18, 0.14, 0.5); p.cyl(c, 0, 1.44, -0.15, 0.09, 0.18, 0.09, 12); p.box(shade(c, 0.9), 0, 1.62, 0.08, 0.22, 0.1, 0.62, 'gloss');
    p.cyl(DARK, 0, 1.4, 0.36, 0.08, 0.22, 0.08, 12, 'metal'); p.cyl(STEEL, 0, 1.3, -0.15, 0.025, 0.14, 0.025, 8, 'metal'); p.cyl(DARK, 0, 1.24, -0.15, 0.015, 0.06, 0.03, 8, 'metal');
    p.plain(0xc8a020, 0, 1.5, -0.244, 0.08, 0.05);
    for (const a of [0, 2.1, 4.2]) p.rod(STEEL, [0.11, 1.53, -0.1], [0.16, 1.53 + Math.cos(a) * 0.17, -0.1 + Math.sin(a) * 0.17], 0.015);
  }],
  saw: ['machine', [1.7, 1.0, 1.1], (p) => {
    const c = p.cyc([0xa8a8a0, GREEN, 0x8a8e90, 0x8a5a48]);
    p.soft(c, -0.2, 0, 0, 0.65, 0.85, 0.65); p.wheel(DARK, -0.2, 0.5, -0.35, 0.1, 0.05); p.box(0x9a9ea2, 0, 0.85, 0, p.w, 0.05, p.d, 'metal');
    for (const s of [-1, 1]) p.box(DARK, p.hw - 0.1, 0, s * 0.4, 0.05, 0.85, 0.05, 'metal');
    p.roll(0xd0d0d0, -0.2, 0.86, 0, 0.13, 0.008, 'metal', 16); p.box(0xc8ccd0, 0.25, 0.9, 0, 0.08, 0.08, p.d, 'metal'); p.box(DARK, 0, 0.8, -p.hd, p.w, 0.06, 0.04, 'metal');
    p.box(BIRCH, -0.5, 0.9, -0.1, 0.4, 0.02, 0.8, 'wood'); p.plain(0xc02020, -0.4, 0.65, -0.33, 0.1, 0.1, 'gloss');
  }],
  bandsaw: ['machine', [0.9, 1.9, 0.7], (p) => {
    const c = machine(p);
    p.soft(c, -0.1, 0, 0, 0.55, 0.85, 0.45); p.box(c, -0.3, 0.85, 0, 0.16, 0.7, 0.2);
    p.wheel(c, 0.12, 1.65, 0, 0.24, 0.2, 'paint', 16); p.box(c, -0.12, 1.5, 0, 0.5, 0.3, 0.2);
    p.box(STEEL, 0.15, 0.9, 0, 0.55, 0.04, 0.55, 'metal'); p.box(0xd0d0d0, 0.3, 0.94, 0, 0.012, 0.6, 0.012, 'metal');
  }],
  laser: ['machine', [1.4, 1.1, 0.9], (p) => {
    p.box(0x3a3e44, 0, 0, 0, p.w - 0.1, 0.75, p.d - 0.1); p.soft(0xd0d2d0, 0, 0.75, 0, p.w, 0.3, p.d, 'gloss'); p.top(0x8a4a18, -0.1, 1.054, -0.05, p.w - 0.5, p.d - 0.3, 'gloss');
    p.plain(0xc86a2a, 0, 0.82, -p.hd - 0.004, p.w - 0.1, 0.06); p.plain(0x3a6a90, p.hw - 0.2, 0.92, -p.hd - 0.004, 0.2, 0.08, 'glow');
  }],
  router: ['machine', [2.6, 1.4, 1.7], (p) => {
    const { w, d, hd } = p;
    legs(p, BLUE, w - 0.1, d - 0.1, 0.75, 0.1); p.box(BLUE, 0, 0.7, 0, w, 0.15, d, 'metal'); p.box(0xb89a70, 0, 0.85, 0, w - 0.1, 0.04, d - 0.2, 'wood');
    for (const s of [-1, 1]) p.box(0xc8ccd0, 0.3, 0.8, s * (hd - 0.05), 0.3, 0.6, 0.08, 'metal');
    p.box(0xc8ccd0, 0.3, 1.2, 0, 0.15, 0.2, d, 'metal'); p.box(DARK, 0.18, 1.1, 0.2, 0.1, 0.3, 0.25, 'metal'); p.cyl(STEEL, 0.1, 1.0, 0.2, 0.05, 0.3, 0.05, 10, 'metal');
  }],
  printers: ['shelf', [1.8, 1.85, 0.6], (p) => {
    legs(p, 0x4a4e54, p.w, p.d, p.h, 0.05);
    for (let j = 0; j < 3; j++) {
      const y = 0.15 + j * 0.58; p.box(IRON, 0, y, 0, p.w, 0.03, p.d, 'metal');
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.57, c = p.of([0xd86a20, 0x2f6ab0, 0x3a9a5a, 0xe0e0e0, 0xc03030], i, j);
        p.box(0x30343a, x, y + 0.03, 0, 0.46, 0.08, 0.46); p.box(0x30343a, x, y + 0.11, 0.21, 0.46, 0.36, 0.04); p.box(0x30343a, x, y + 0.45, 0, 0.46, 0.04, 0.46);
        for (const s of [-1, 1]) p.box(0x30343a, x + s * 0.215, y + 0.11, -0.21, 0.03, 0.34, 0.03);
        p.cyl(c, x, y + 0.11, 0, 0.08, 0.08 + p.r(i, j + 5) * 0.12, 0.05, 10, 'gloss'); p.plain(0x3070b0, x + 0.1, y + 0.05, -0.233, 0.1, 0.04, 'glow');
        p.box(0x9098a0, x, y + 0.43, -0.15, 0.3, 0.015, 0.02, 'glow');
      }
    }
  }],
  bars: ['rack', [2.6, 2.0, 0.7], (p) => {
    for (const x of [-1, 0, 1]) { p.box(BLUE, x * (p.hw - 0.3), 0, p.hd - 0.08, 0.1, p.h, 0.1, 'metal'); p.box(BLUE, x * (p.hw - 0.3), 0, 0, 0.1, 0.08, p.d, 'metal'); for (let j = 0; j < 4; j++) p.box(0xd87020, x * (p.hw - 0.3), 0.35 + j * 0.42, 0, 0.06, 0.06, p.d - 0.1, 'metal'); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const l = p.w - p.r(i, j) * 0.5, y = 0.41 + j * 0.42, z = -p.hd + 0.12 + i * 0.12; if (j === 2) p.box(0x7a7e84, 0, y, z, l, 0.08, 0.08, 'metal'); else p.roll(i % 2 ? STEEL : p.cyc([IRON, 0xb87848]), 0, y + 0.04, z, 0.04, l, 'metal', 8); }
  }],
  lumber: ['rack', [2.6, 2.0, 0.7], (p) => {
    for (const x of [-1, 0, 1]) { p.box(0x4a4e54, x * (p.hw - 0.3), 0, p.hd - 0.08, 0.1, p.h, 0.1, 'metal'); for (let j = 0; j < 4; j++) p.box(0x4a4e54, x * (p.hw - 0.3), 0.3 + j * 0.45, 0, 0.06, 0.06, p.d - 0.1, 'metal'); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) p.box(p.of([BIRCH, 0xa88058, 0xd0b088, 0x7a5236, 0xb88a5a], j, k + i), (p.r(i, j * 3 + k) - 0.5) * 0.2, 0.36 + j * 0.45 + k * 0.05, -p.hd + 0.12 + i * 0.18, p.w - 0.2 - p.r(k, i + j) * 0.4, 0.045, 0.16, 'wood');
  }],
  sheets: ['rack', [1.6, 1.6, 0.9], (p) => {
    p.box(0x4a4e54, 0, 0, 0, p.w, 0.12, p.d, 'metal');
    for (const s of [-1, 1]) p.box(0x4a4e54, s * 0.6, 0.12, 0, 0.05, 1.3, 0.05, 'metal');
    const clear = p.extra === 'clear';
    for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, k = i % 3, c = clear ? [0xc8d4d8, 0x5a6e84, 0xdcdcd6, 0x8a5a50, 0x4a4c50, 0xb8a478][(i + p.v) % 6] : [BIRCH, 0xb08a5a, 0xd0b088][k]; p.box(c, (k - 1) * 0.05, 0.12, s * (0.08 + k * 0.1), p.w - 0.15 - k * 0.1, 1.4 - k * 0.2, 0.03, clear ? 'gloss' : 'wood'); }
  }],
  dust: ['machine', [1.2, 2.1, 0.7], (p) => {
    p.box(DARK, 0, 0.05, 0, p.w, 0.06, p.d, 'metal');
    p.cyl(0xd8d4c8, 0.25, 0.15, 0, 0.28, 0.9, 0.28, 14, 'gloss'); p.cyl(GREEN, 0.25, 1.05, 0, 0.3, 0.3, 0.3, 14, 'gloss');
    p.lathe(0xe0d8c4, 0.25, 1.35, 0, [[0.29, 0], [0.3, 0.4], [0.24, 0.65], [0.05, 0.72]], { n: 14, m: 'fabric' });
    p.cyl(GREEN, -0.35, 0.3, 0, 0.22, 0.3, 0.22, 14, 'gloss'); p.cyl(DARK, -0.35, 0.6, 0, 0.12, 0.3, 0.12, 12); p.tube(GREEN, [-0.3, 0.45, 0], [0.0, 1.2, 0], 0.08, 'gloss', 8);
  }],
  woodtable: island(WALNUT, BIRCH, (p, y) => {
    const c = p.cyc([0x8a5a38, 0xb88a5a, 0x6a4630]);
    for (let i = 0; i < 5; i++) p.box(shade(c, 0.9 + (i % 3) * 0.1), -0.45, y + 0.02, (i - 2) * 0.13, 0.9, 0.035, 0.125, 'wood');
    for (const x of [-0.75, -0.2]) { p.wheel(DARK, x, y + 0.012, 0, 0.012, 0.9, 'metal', 6); for (const s of [-1, 1]) p.box(0xc86a20, x, y, s * 0.35, 0.04, 0.09, 0.05); }
    for (let i = 0; i < 4; i++) p.box(shade(c, 1 + i * 0.05), 0.5, y + i * 0.03, 0.1 + (i % 2) * 0.03, 0.8, 0.028, 0.2, 'wood');
    p.cyl(0xe8e0c8, 0.3, y, -0.3, 0.04, 0.18, 0.04, 8, 'gloss'); p.cyl(0xd87020, 0.3, y + 0.18, -0.3, 0.02, 0.05, 0.005, 6);
    p.box(0x3a3e44, 0.7, y, -0.3, 0.25, 0.06, 0.07, 'metal');
    labelled(p, 'paintcan', 0.2, y, 0.36, 0.08, 0.18, 3, STEEL); labelled(p, 'paintcan', 0.4, y, 0.38, 0.08, 0.18, 5, STEEL);
    p.cyl(0x4a4e54, 0.75, y, 0.36, 0.07, 0.09, 0.05, 10, 'gloss');
  }, (p) => { for (let i = 0; i < 5; i++) p.box(p.of([BIRCH, OAK, 0xd0b088], i), 0, 0.21 + i * 0.04, (i % 2) * 0.05, 1.6, 0.035, 0.5, 'wood'); }),
  makertable: island(0x3a4a5a, BIRCH, (p, y) => {
    p.lie(p.art('blueprint'), 0.45, y + 0.004, -0.15, 0.6, 0.4);
    gadget(p, -0.1, y, 0.25, p.v, 'laptop');
    const k = p.v % 3, x = -0.55;
    if (k === 0) { p.top(0x3a5a6a, x, y + 0.004, -0.1, 0.6, 0.45); p.tray(cell('circuit', p.v), x, y + 0.005, -0.12, 0.3, 0.02, 0.22); p.box(0x3a4a6a, x - 0.15, y, 0.3, 0.16, 0.11, 0.16); p.rod(DARK, [x + 0.15, y + 0.02, 0.05], [x + 0.25, y + 0.08, 0.1], 0.02, 'paint'); for (let i = 0; i < 3; i++) p.cyl(0x8a8e92, x + 0.1 + i * 0.08, y, 0.32, 0.03, 0.06 + i * 0.03, 0.03, 10, 'metal'); }
    else if (k === 1) { p.box(0x3a3e44, x, y, -0.1, 0.4, 0.12, 0.3, 'metal'); p.flat(cell('circuit', p.v), x, y + 0.124, -0.1, 0.34, 0.25); p.box(0xb8b4a8, x, y, 0.28, 0.34, 0.2, 0.22); p.glow(cell('scope', p.v), x, y + 0.01, 0.166, 0.32, 0.18, 0.6); }
    else for (const j of [-1, 1]) { p.rod(BIRCH, [x - 0.35, y + 0.01, j * 0.12], [x + 0.35, y + 0.01, j * 0.12], 0.02, 'wood'); p.rod(BIRCH, [x - 0.2, y + 0.25, j * 0.12], [x + 0.2, y + 0.25, j * 0.12], 0.02, 'wood'); for (let i = 0; i < 4; i++) p.rod(BIRCH, [x - 0.35 + i * 0.175, y + (i % 2 ? 0.25 : 0.01), j * 0.12], [x - 0.175 + i * 0.175, y + (i % 2 ? 0.01 : 0.25), j * 0.12], 0.015, 'wood'); }
    p.tray(cell('circuit', p.v + 1), 0.6, y, 0.28, 0.3, 0.02, 0.22); p.vise(-0.05, y, -0.38);
  }),
  chassis: ['machine', [2.6, 1.25, 1.6], (p) => {
    const c = p.cyc([0xd86a20, 0x2f4f8a, 0xc8ccd0]);
    for (const s of [-1, 1]) p.box(RED, s * 0.5, 0, 0, 0.08, 0.38, 0.8, 'metal');
    for (const j of [-1, 1]) {
      const z = j * 0.35, T = (a: V, b: V, t = 0.025) => p.tube(c, a, b, t, 'gloss');
      T([-1.15, 0.45, z * 0.6], [-0.4, 0.38, z]); T([-0.4, 0.38, z], [1.0, 0.38, z]); T([-1.15, 0.65, z * 0.6], [-0.4, 0.8, z]); T([-0.4, 0.8, z], [0.3, 0.8, z]); T([0.3, 0.8, z], [1.0, 0.7, z]);
      T([0.3, 0.38, z], [0.3, 1.2, z * 0.7], 0.03); T([0.3, 1.2, z * 0.7], [1.0, 0.7, z]); T([-0.4, 0.38, z], [-0.4, 0.8, z]); T([1.0, 0.38, z], [1.0, 0.7, z]); T([-1.15, 0.45, z * 0.6], [-1.15, 0.65, z * 0.6]); T([0.3, 0.38, z], [1.0, 0.7, z]);
      for (const x of [-0.9, 0.85]) { p.tyre(x, 0.5, j * 0.66, 0.26, 0.22); p.rod(DARK, [x, 0.5, z], [x, 0.5, j * 0.6]); }
    }
    for (const [x, y, z] of [[-0.4, 0.38, 0.35], [1.0, 0.38, 0.35], [-0.4, 0.8, 0.35], [0.3, 1.2, 0.245]]) p.tube(DARK, [x, y, -z], [x, y, z], 0.025);
    p.box(DARK, 0, 0.4, 0, 0.4, 0.1, 0.4); p.soft(IRON, 0.65, 0.42, 0, 0.35, 0.3, 0.35, 'metal');
  }],
  partsrack: stocked(['builder', 'tools', 'spares', 'builder']),
  techbench: station('bench', 0x4a4e54, BIRCH, (p, y) => {
    p.top(0x3a5a6a, -0.1, y + 0.004, -0.1, 0.7, 0.4); p.tray(cell('circuit', p.v), -0.1, y + 0.005, -0.1, 0.3, 0.02, 0.22);
    p.box(0xb8b4a8, 0.6, y, 0.15, 0.38, 0.24, 0.26); p.glow(cell('scope', p.v), 0.6, y + 0.01, 0.016, 0.36, 0.22, 0.6);
    p.box(0x2a4a8a, -0.65, y, 0.1, 0.18, 0.13, 0.18); p.lamp(-0.4, y, 0.2, 0.25);
  }),
  pegboard: ['board', [1.6, 1.05, 0.04], (p) => p.framed(p.art('tools'), 0x6a5a48), 'hang'],
  blueprint: hung('blueprint', DARK), safety: hung('safety', DARK, 0.75), orders: hung('orders', OAK, 1.1),

  heater: ['machine', [0.7, 1.9, 0.7], (p) => {
    p.cyl(0x8a8e92, 0, 0, 0, 0.33, 0.05, 0.33, 16, 'metal'); p.cyl(p.cyc([0xd8d8d0, 0x8a9098, 0xc8c0b0]), 0, 0.05, 0, 0.29, 1.5, 0.29, 18, 'gloss');
    p.tube(0xb87848, [-0.12, 1.55, 0], [-0.12, 1.9, 0], 0.02, 'metal', 8); p.tube(0xb87848, [0.12, 1.55, 0], [0.12, 1.9, 0], 0.02, 'metal', 8); p.cyl(STEEL, 0, 1.55, 0.05, 0.06, 0.35, 0.06, 10, 'metal');
    p.plain(0x2a5a9a, 0, 1.1, -0.295, 0.2, 0.14); p.box(DARK, 0, 0.3, -0.29, 0.14, 0.14, 0.06); p.plain(0xe0c040, 0, 0.7, -0.295, 0.16, 0.2);
  }],
  condenser: ['machine', [0.95, 1.0, 0.95], (p) => {
    const c = p.cyc([0xa8a498, 0x7a8086, 0xc8c4b8]);
    p.box(DARK, 0, 0, 0, p.w, 0.08, p.d); p.box(0x3a3e40, 0, 0.08, 0, p.w - 0.1, 0.8, p.d - 0.1, 'metal');
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(c, i * (p.hw - 0.07), 0.08, j * (p.hd - 0.07), 0.1, 0.8, 0.1);
    for (let q = 0; q < 4; q++) { p.side(q); for (let i = 0; i < (p.fine ? 9 : 4); i++) p.plain(c, 0, 0.14 + i * (p.fine ? 0.08 : 0.18), -p.hd + 0.045, p.w - 0.2, 0.03); }
    p.side(0); p.box(c, 0, 0.88, 0, p.w - 0.04, 0.06, p.d - 0.04); p.disc(0x1e1e1e, 0, 0.944, 0, 0.36, 16); p.disc(IRON, 0, 0.948, 0, 0.1, 10);
  }],
  furnace: ['machine', [0.7, 1.9, 0.8], (p) => {
    p.box(p.cyc([0x8a8e90, 0x6a7078, 0xa89a88]), 0, 0, 0, 0.6, 1.4, 0.75, 'gloss');
    p.plain(DARK, 0, 0.75, -0.378, 0.58, 0.015); for (let i = 0; i < 6; i++) p.plain(DARK, 0, 0.2 + i * 0.06, -0.378, 0.4, 0.025);
    p.plain(0x2a5a9a, 0, 1.1, -0.378, 0.22, 0.08);
    p.box(STEEL, 0, 1.4, 0, 0.55, 0.5, 0.6, 'metal'); p.tube(STEEL, [0.2, 1.2, -0.2], [0.2, 1.2, -0.4], 0.06, 'metal', 8);
  }],
  ducts: ['crates', [1.6, 1.1, 1.0], (p) => {
    const y = p.pallet();
    for (let i = 0; i < 3; i++) { p.roll(STEEL, 0, y + 0.15, span(i, 3, 0.95), 0.15, 1.5, 'metal', 14); p.roll(0x3a3c40, 0, y + 0.15, span(i, 3, 0.95), 0.13, 1.51, 'paint', 12); }
    for (let i = 0; i < 2; i++) { p.roll(0xa8acb0, 0.05, y + 0.41, (i - 0.5) * 0.32, 0.15, 1.4, 'metal', 14); p.roll(0x3a3c40, 0.05, y + 0.41, (i - 0.5) * 0.32, 0.13, 1.41, 'paint', 12); }
  }],
  pipes: ['rack', [2.4, 1.9, 0.6], (p) => {
    for (const x of [-0.9, 0.9]) { p.box(0x4a4e54, x, 0, p.hd - 0.06, 0.08, p.h, 0.08, 'metal'); for (let j = 0; j < 4; j++) p.box(0x4a4e54, x, 0.3 + j * 0.42, 0, 0.05, 0.05, p.d - 0.05, 'metal'); }
    const C = [0xe8e8e4, 0xb87848, 0x2a2a2a, 0xc83a2a];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const r = j === 0 ? 0.05 : 0.03; p.roll(C[(j + p.v) % 4], 0, 0.35 + j * 0.42 + r, -p.hd + 0.08 + i * 0.09, r, p.w - p.r(i, j) * 0.3, j === 1 ? 'metal' : 'gloss', 8); }
  }],
  traderack: stocked(['plumbing', 'builder', 'bulbs', 'plumbing'], 0x3d5a78),
  spools: ['crates', [1.3, 0.8, 0.7], (p) => {
    for (const s of [-1, 1]) { const x = s * 0.33, r = s > 0 ? 0.3 : 0.38; p.wheel(p.cyc([0xd8a820, 0x2a2a2a, 0xc83a2a, 0xe8e8e4], s + 1), x, r, 0, r * 0.75, 0.4, 'gloss'); for (const e of [-1, 1]) p.wheel(0xb08a5a, x, r, e * 0.22, r, 0.04, 'wood', 16); }
  }],

  kiln: ['machine', [1.1, 1.25, 1.1], (p) => {
    for (let i = 0; i < 4; i++) p.box(DARK, Math.cos(i * 1.571 + 0.785) * 0.38, 0, Math.sin(i * 1.571 + 0.785) * 0.38, 0.05, 0.3, 0.05, 'metal');
    p.cyl(0x8e9296, 0, 0.28, 0, 0.48, 0.75, 0.48, 12, 'metal');
    for (const y of [0.52, 0.77]) p.cyl(0x5a5e64, 0, y, 0, 0.488, 0.025, 0.488, 12, 'metal');
    p.cyl(0x8a8478, 0, 1.03, 0, 0.47, 0.08, 0.45, 12, 'stone'); p.box(DARK, 0, 1.11, -0.3, 0.3, 0.04, 0.04, 'metal');
    p.box(0x3a3e44, 0.25, 0.5, -0.45, 0.22, 0.35, 0.1, 'metal'); p.plain(0xa03020, 0.25, 0.74, -0.504, 0.12, 0.05, 'glow');
    for (let i = 0; i < 3; i++) p.wheel(0xe8e0d0, -0.15, 0.42 + i * 0.24, -0.47, 0.025, 0.04, 'paint', 8);
  }],
  potterswheel: ['machine', [0.7, 0.75, 1.0], (p) => {
    const c = p.cyc([0x3a6a8a, 0x8a3a2a, 0x5a6a5a]);
    p.soft(c, 0, 0.1, 0.1, 0.5, 0.3, 0.7, 'gloss', 0.08); for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(DARK, i * 0.2, 0, 0.1 + j * 0.28, 0.04, 0.1, 0.04, 'metal');
    p.cyl(0xd8d4c8, 0, 0.4, 0.15, 0.3, 0.12, 0.33, 16, 'gloss'); p.disc(0x8a7a6a, 0, 0.523, 0.15, 0.3, 16); p.cyl(STEEL, 0, 0.52, 0.15, 0.16, 0.03, 0.16, 14, 'metal');
    p.lathe(CLAY, 0, 0.55, 0.15, [[0.08, 0], [0.11, 0.08], [0.08, 0.16], [0.09, 0.2]], { n: 12, m: 'paint' }); p.disc(0x6a4a38, 0, 0.745, 0.15, 0.08, 10);
    p.cyl(DARK, 0, 0, -0.32, 0.03, 0.45, 0.03, 6, 'metal'); p.cyl(DARK, 0, 0.45, -0.32, 0.17, 0.06, 0.17, 12, 'fabric');
  }],
  warerack: ['shelf', [1.6, 1.9, 0.5], (p) => {
    const { ys } = p.rack(5, 0x6a7078, 0xb89a70);
    ys.forEach((y, j) => { for (let i = 0; i < 6; i++) p.pot(span(i, 6, p.w - 0.15), y, (i % 2) * 0.1 - 0.05, 0.16 + p.r(i, j) * 0.1, i + j * 7 + p.v, (j + p.v) % 3 !== 0); });
  }],
  glazerack: ['shelf', [1.6, 1.9, 0.45], (p) => {
    const { ys } = p.rack(4, 0x6a7078, 0xb89a70);
    ys.forEach((y, j) => { if (j < 2) for (let i = 0; i < 4; i++) p.bucket(0xe4e0d8, span(i, 4, p.w - 0.1), y, 0, 0.15, 0.32, p.of([0x3a5a7a, 0xb8683e, 0x5a7a6a, 0xc8a040], i, j)); else for (let i = 0; i < 6; i++) p.pot(span(i, 6, p.w - 0.15), y, 0, 0.24, i + j * 9 + p.v); });
  }],
  claytable: island(0x6a7078, 0xc8b898, (p, y) => {
    p.top(0xd8ccb4, 0, y + 0.004, 0, p.w - 0.1, p.d - 0.1, 'fabric');
    for (let i = 0; i < 5; i++) p.pot(span(i, 5, 1.7), y, (i % 2 - 0.5) * 0.4, 0.18 + p.r(i) * 0.12, i + p.v * 3, p.v % 2 === 0);
    p.soft(CLAY, 0.1, y, 0.25, 0.25, 0.14, 0.2, 'paint', 0.05); p.roll(BIRCH, -0.3, y + 0.03, 0.3, 0.03, 0.45, 'wood', 8);
    p.bucket(0x4a6a8a, 0.75, y, 0.28, 0.1, 0.16, 0x8a7a6a);
  }, (p) => { for (let i = 0; i < 3; i++) p.carton(span(i, 3, 1.6), 0.21, 0, 0.35, 0.25, 0.35, i); }),
  glazechart: hung('glaze'),
  roaster: ['machine', [1.6, 2.3, 1.9], (p) => {
    const c = p.cyc([0x8a2a24, 0x2a2c30, 0x2e4a3e, 0x2a3e5a]);
    p.soft(DARK, 0, 0, 0.3, 1.0, 0.75, 1.1, 'gloss'); p.wheel(c, 0, 1.2, 0.3, 0.5, 1.1, 'gloss', 20);
    p.wheel(BRASS, 0, 1.2, -0.26, 0.46, 0.04, 'metal', 20); p.wheel(0x3a3a3a, 0, 1.2, -0.285, 0.4, 0.02, 'metal', 20);
    p.wheel(0x1a1210, 0.15, 1.35, -0.3, 0.08, 0.02, 'gloss', 12); p.box(BRASS, 0, 0.9, -0.32, 0.3, 0.2, 0.04, 'metal');
    p.lathe(STEEL, 0, 1.65, 0.0, [[0.08, 0], [0.1, 0.1], [0.32, 0.45], [0.32, 0.55]], { n: 16, m: 'metal' }); p.disc(0x8a8a5a, 0, 2.15, 0, 0.29, 14);
    p.cyl(DARK, 0.2, 1.6, 0.65, 0.1, 0.7, 0.1, 12, 'metal');
    p.cyl(DARK, 0, 0, -0.55, 0.2, 0.6, 0.25, 12, 'metal'); p.cyl(STEEL, 0, 0.6, -0.55, 0.42, 0.2, 0.42, 20, 'metal'); p.disc(0x4a2c1a, 0, 0.804, -0.55, 0.39, 20);
    for (const a of [0.4, 2.5, 4.6]) p.rod(STEEL, [0, 0.83, -0.55], [Math.cos(a) * 0.36, 0.83, -0.55 + Math.sin(a) * 0.36], 0.03);
    p.box(DARK, 0.65, 0.9, -0.1, 0.25, 0.5, 0.2, 'metal'); p.sign(p.art('panel'), 0.65, 1.15, -0.204, 0.22, 0.15); p.box(DARK, 0.65, 0, -0.1, 0.06, 0.9, 0.06, 'metal');
  }],
  beansacks: ['crates', [1.2, 0.9, 1.0], (p) => {
    const y0 = p.pallet();
    for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { if (j === 3 && i) continue; p.sack(p.art('beans', i + j), (i - 0.5) * 0.58, y0 + j * 0.19, 0, 0.56, 0.185, 0.9, 0xa88858); p.sign(p.art('beans', i + j), (i - 0.5) * 0.58, y0 + j * 0.19 + 0.03, -0.454, 0.36, 0.12); }
  }],
  coffeerack: ['shelf', [1.6, 2.0, 0.45], (p) => { const { ys, step } = carcass(p, WALNUT, p.w, p.h, p.d, p.hd, 5); ys.forEach((y, i) => shelve(p, 'coffee', p.v * 7 + i, p.w - 0.12, y, -p.hd + 0.02, p.d - 0.06, step)); }],
  bagging: island(DARK, OAK, (p, y) => {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) p.pack(cell('beans', p.v + (i >> 1)), -0.8 + i * 0.15, y, (j - 0.5) * 0.3, 0.12, 0.22, 0.08, { back: true });
    p.box(0xd8d8d0, 0.35, y, -0.2, 0.24, 0.07, 0.28, 'gloss'); p.cyl(STEEL, 0.7, y, 0.15, 0.2, 0.25, 0.22, 14, 'metal'); p.disc(0x4a2c1a, 0.7, y + 0.253, 0.15, 0.2, 14);
  }, (p) => { p.sack(p.art('beans'), -0.4, 0.21, 0, 0.8, 0.2, 0.55); p.carton(0.5, 0.21, 0); }),
  butcher: island(0x8a8e92, STEEL, (p, y) => {
    p.box(0xe8e6e0, -0.3, y, 0, 1.0, 0.04, 0.6, 'gloss');
    for (let i = 0; i < 3; i++) { p.lump(0x9a3a34, -0.6 + i * 0.3, y + 0.08, (i % 2) * 0.15 - 0.07, 0.12, 0.05, 0.09); p.lump(0xe8d8c8, -0.6 + i * 0.3, y + 0.07, (i % 2) * 0.15 + 0.0, 0.1, 0.035, 0.03); }
    p.box(STEEL, 0.6, y, 0, 0.5, 0.06, 0.6, 'metal'); p.flat(cell('meat', p.v), 0.6, y + 0.064, 0, 0.46, 0.56);
  }, (p) => { for (const s of [-1, 1]) p.tote(0xd8d8d4, s * 0.45, 0.21, 0, 0.6, 0.3, 0.45); }),
  meatsaw: ['machine', [0.9, 1.9, 0.9], (p) => {
    legs(p, 0x8a8e92, 0.7, 0.7, 0.5, 0.06); p.soft(STEEL, 0, 0.5, 0, 0.7, 0.4, 0.6, 'metal'); p.box(STEEL, 0, 0.9, -0.05, 0.9, 0.04, 0.8, 'metal');
    p.box(STEEL, -0.28, 0.94, 0.1, 0.16, 0.6, 0.3, 'metal'); p.soft(STEEL, -0.05, 1.5, 0.1, 0.65, 0.4, 0.3, 'metal'); p.box(0xd0d0d0, 0.18, 0.94, 0.1, 0.012, 0.56, 0.02, 'metal');
    p.lump(0x9a3a34, 0.15, 0.99, -0.2, 0.14, 0.06, 0.1);
  }],
  smokerack: ['shelf', [1.0, 1.9, 0.9], (p) => {
    legs(p, STEEL, p.w, p.d, p.h, 0.04);
    for (let j = 0; j < 3; j++) { const y = 0.75 + j * 0.55; for (let i = 0; i < 4; i++) { const x = span(i, 4, 0.85); p.tube(STEEL, [x, y, -0.43], [x, y, 0.43], 0.012); for (let k = 0; k < (p.fine ? 5 : 3); k++) p.cyl(0x7a3a24, x, y - 0.38, span(k, p.fine ? 5 : 3, 0.75), 0.025, 0.36, 0.025, 6, 'gloss'); } }
  }],
  toterack: ['shelf', [1.8, 1.9, 0.6], (p) => { const { ys, step } = p.rack(4, STEEL, 0xa8acb0); ys.forEach((y, j) => { for (let i = 0; i < 3; i++) p.tote(p.cyc([0xd8d8d4, 0x3d6a9a, 0xb8bcc0], j > 1 ? 1 : 0), span(i, 3, p.w - 0.1), y, 0, 0.52, Math.min(0.28, step - 0.04), 0.45); }); }],

  enlarger: ['workbench', [1.8, 1.9, 0.75], (p) => {
    const y = 0.85; body(p, 0x3a3a3e, p.w, y, p.d, 0x8a8478);
    for (const s of [-1, 1]) {
      const x = s * 0.45;
      p.box(0xd8d4c8, x, y, 0, 0.55, 0.03, 0.55); p.lie(p.art('photo', s + 1), x, y + 0.034, -0.05, 0.3, 0.2);
      p.box(DARK, x, y, 0.25, 0.06, 1.0, 0.06, 'metal'); p.box(DARK, x, y + 0.6, 0.12, 0.08, 0.08, 0.25, 'metal');
      p.soft(0x3a3a3e, x, y + 0.62, -0.05, 0.24, 0.22, 0.26, 'gloss'); p.cyl(0x1a1a1a, x, y + 0.45, -0.05, 0.1, 0.17, 0.12, 4); p.cyl(STEEL, x, y + 0.38, -0.05, 0.04, 0.07, 0.04, 10, 'metal');
    }
    p.box(DARK, 0, 1.75, p.hd - 0.08, 0.2, 0.14, 0.14); p.plain(0xc02010, 0, 1.77, p.hd - 0.154, 0.16, 0.1, 'glow'); p.box(DARK, 0, y, p.hd - 0.03, 0.04, 0.9, 0.04, 'metal');
  }],
  wetsink: ['sink', [2.0, 1.9, 0.8], (p) => {
    const { w, d, hd } = p;
    legs(p, 0x8a8e92, w - 0.1, d - 0.1, 0.75, 0.05); p.box(STEEL, 0, 0.72, 0, w, 0.1, d, 'metal');
    for (const s of [-1, 1]) { p.box(STEEL, 0, 0.8, s * (hd - 0.02), w, 0.14, 0.04, 'metal'); p.box(STEEL, s * (p.hw - 0.02), 0.8, 0, 0.04, 0.14, d, 'metal'); }
    for (let i = 0; i < 4; i++) { const x = span(i, 4, w - 0.15); p.box([0xe8e4dc, 0xb83a2a, 0xe0c060, 0xe8e4dc][i], x, 0.82, -0.03, 0.42, 0.07, 0.5, 'gloss'); p.top(0x6a6a60, x, 0.893, -0.03, 0.37, 0.45, 'gloss'); if (i % 2 === 0) p.lie(p.art('photo', i), x, 0.897, -0.03, 0.28, 0.2); }
    p.box(0x8a8e92, 0, 0.9, hd - 0.02, w, 1.0, 0.04, 'metal');
    p.tube(DARK, [-p.hw + 0.05, 1.75, hd - 0.15], [p.hw - 0.05, 1.75, hd - 0.15], 0.006, 'paint', 4);
    for (const s of [-1, 1]) p.box(DARK, s * (p.hw - 0.05), 1.74, hd - 0.09, 0.02, 0.02, 0.14);
    for (let i = 0; i < 6; i++) p.sign(p.art('photo', i), span(i, 6, w - 0.2), 1.53, hd - 0.155, 0.27, 0.2);
    p.tube(STEEL, [0, 1.2, hd - 0.04], [0, 1.2, hd - 0.25], 0.015); p.tube(STEEL, [0, 1.2, hd - 0.25], [0, 1.08, hd - 0.25], 0.015);
    for (let i = 0; i < 5; i++) p.soft(i % 2 ? 0x6a3a1a : 0xe0dcd0, span(i, 5, 1.5), 0, 0.1, 0.16, 0.3, 0.16, 'gloss');
  }],
  chemrack: ['shelf', [1.4, 1.9, 0.45], (p) => {
    const { ys, step } = carcass(p, 0x4a4a4e, p.w, p.h, p.d, p.hd, 4);
    ys.forEach((y, j) => { if (j % 2) for (let i = 0; i < 6; i++) p.lathe(i % 3 ? 0x6a3a1a : 0xd8d4c8, span(i, 6, p.w - 0.2), y, 0, [[0.07, 0], [0.07, 0.2], [0.03, 0.26], [0.03, 0.3]], { n: 10, cap: true }); else for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) p.pack(cell('paper', 3), span(i, 3, p.w - 0.15), y + k * 0.08, 0, 0.36, 0.075, Math.min(0.3, step)); });
  }],
  photos: ['board', [1.5, 1.0, 0.03], (p) => { p.box(0xd8d4cc, 0, 0, 0, p.w, p.h, p.d); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) p.sign(p.art('photo', i + j), span(i, 3, p.w - 0.1), 0.12 + j * 0.42, -p.hd - 0.003, 0.42, 0.3); }, 'hang'],
  lighttable: island(DARK, 0x8a8478, (p, y) => { p.box(0xd8d8d0, 0, y, 0, 1.2, 0.08, 0.7); p.top(0xa8a8a0, 0, y + 0.083, 0, 1.1, 0.6, 'glow'); for (let i = 0; i < 3; i++) p.lie(p.art('photo', i), span(i, 3, 1.05), y + 0.087, 0, 0.3, 0.22); }, (p) => p.carton(0, 0.21, 0), [1.8, 0.9, 0.95]),
  printtable: island(0x5a5e64, 0xc8b898, (p, y) => { p.lie(p.art('mat'), -0.3, y + 0.004, 0, 1.1, 0.75); p.lie(p.art('signage'), -0.3, y + 0.008, 0, 0.75, 0.5); for (let i = 0; i < 3; i++) p.roll(p.of([0xe8e8e4, 0xc83a2a, 0x2a5a9a, 0xe0b030], i), 0.65, y + 0.06, (i - 1) * 0.2, 0.06, 0.5, 'gloss', 10); }),
  signrack: ['rack', [2.0, 1.6, 0.7], (p) => { p.box(DARK, 0, 0, 0, p.w, 0.1, p.d, 'metal'); for (let i = 0; i < 3; i++) { const z = 0.2 - i * 0.2, x = (i - 1) * 0.15, h = 1.3 - i * 0.25, w = h * 1.5 > 1.7 ? 1.7 : h * 1.5; p.box(0xd8d8d4, x, 0.1, z, w, h, 0.04); p.both(p.art('signage', i), x, 0.12, z, w - 0.04, h - 0.04, 0.04); } }],
  printrack: stocked(['print', 'print', 'paint']),

  luthier: station('tools', WALNUT, 0xb08a5a, (p, y) => {
    p.top(0x3e5a4a, 0, y + 0.004, -0.08, 1.2, 0.45, 'fabric'); p.sub(0, -0.08, Math.PI / 2, () => p.flat(cell('guitar', p.v), 0, y + 0.012, 0, 0.38, 1.0));
    for (let i = 0; i < 3; i++) p.jar(0xc8a060, 0.55 + i * 0.1, y, 0.15, 0.035, 0.1);
  }, (p) => { p.soft(0x1e1a18, -0.2, 0.21, 0, 1.05, 0.16, 0.4, 'gloss', 0.08); p.soft(0x6a3a24, 0.55, 0.21, 0, 0.4, 0.2, 0.3, 'gloss'); }),
  guitartable: island(WALNUT, 0xa87c50, (p, y) => {
    p.top(0x3e5a4a, 0, y + 0.004, 0, 1.5, 0.8, 'fabric');
    for (const s of [-1, 1]) p.sub(s * 0.1, s * 0.2, s * Math.PI / 2, () => p.flat(cell('guitar', p.v + s + 1), 0, y + 0.012, 0, 0.36, 0.98));
    p.jar(0xc8a060, 0.8, y, 0.3, 0.04, 0.12); p.lie(p.art('score'), 0.75, y + 0.006, -0.2, 0.3, 0.22);
  }, (p) => { p.soft(0x1e1a18, -0.2, 0.21, 0, 1.05, 0.16, 0.4, 'gloss', 0.08); }),
  guitarwall: ['board', [1.8, 1.3, 0.12], (p) => { p.box(0x7a5a40, 0, 0, 0.04, p.w, p.h, 0.03, 'wood'); for (let i = 0; i < 4; i++) p.pic(cell('guitar', p.v + i * 2), span(i, 4, p.w - 0.1), 0.1, -0.02, 0.4, 1.08); }, 'hang'],
  score: hung('score', WALNUT, 0.9),
  packbench: ['workbench', [1.8, 1.8, 0.8], (p) => {
    const y = 0.9; p.bench(y, 0x3d5a78, BIRCH);
    for (const s of [-1, 1]) p.box(0x3d5a78, s * (p.hw - 0.03), y, p.hd - 0.03, 0.05, 0.9, 0.05, 'metal');
    p.box(0x8a8478, 0, y + 0.6, p.hd - 0.17, p.w, 0.03, 0.34, 'metal'); for (let i = 0; i < 4; i++) p.carton(span(i, 4, p.w - 0.1), y + 0.63, p.hd - 0.17, 0.38, 0.26, 0.3, i);
    p.roll(0xb8946a, 0, y + 0.42, p.hd - 0.12, 0.1, 1.2, 'fabric', 12);
    p.carton(-0.3, y, -0.1, 0.5, 0.35, 0.4); p.box(0x8a8e92, 0.5, y, -0.1, 0.4, 0.08, 0.4, 'metal'); p.carton(0.5, y + 0.08, -0.1, 0.3, 0.2, 0.3, 2);
    for (let i = 0; i < 3; i++) p.carton(span(i, 3, 1.6), 0.21, 0, 0.48, 0.4, 0.5, i);
  }],
  conveyor: ['machine', [3.0, 0.85, 0.7], (p) => {
    for (const x of [-1.3, 0, 1.3]) for (const s of [-1, 1]) p.box(IRON, x, 0, s * 0.3, 0.05, 0.75, 0.05, 'metal');
    for (const s of [-1, 1]) p.box(0x3d5a78, 0, 0.72, s * 0.33, p.w, 0.1, 0.04, 'metal');
    for (let i = 0; i < 24; i++) p.wheel(STEEL, span(i, 24, p.w), 0.8, 0, 0.03, 0.62, 'metal', 6);
    for (let i = 0; i < 3; i++) p.carton(span(i, 3, 2.6) + 0.1, 0.83, 0, 0.45, 0.3 + (i % 2) * 0.1, 0.4, i);
  }],
  cartonrack: stocked(['moving', 'builder', 'moving'], 0x3d5a78),
  crafttable: island(WALNUT, 0xb08a5a, (p, y) => {
    const l = (p.extra || 'candles') as Line;
    for (const q of [0, 2]) { p.side(q); shelve(p, l, p.v + q, 1.6, y, -0.38, 0.25, 0.3); }
    p.side(0); p.most = 16;
    p.cyl(0x8a8e92, 0, y, 0.0, 0.09, 0.14, 0.09, 12, 'metal');
  }),
  craftrack: ['shelf', [1.6, 1.9, 0.45], (p) => { const { ys, step } = carcass(p, OAK, p.w, p.h, p.d, p.hd, 5); ys.forEach((y, i) => shelve(p, (p.extra || 'crafts') as Line, p.v * 7 + i, p.w - 0.12, y, -p.hd + 0.02, p.d - 0.06, step)); }],

   
  nameboard: ['board', [2.2, 0.44, 0.04], (p) => {
    const [bg, fg, text] = p.extra.split(','), b = parseInt(bg, 16);
    p.box(shade(b, 0.7), 0, 0, 0, p.w, p.h, p.d, 'wood');
    p.sign(signArt(p.sheet, text ?? '', b, parseInt(fg, 16), p.scale), 0, 0.01, -p.hd - 0.003, p.w - 0.02, p.h - 0.02);
  }, 'hang'],
  pendant: ['chandelier', [0.45, 1.0, 0.45], (p) => {
    const c = p.cyc([0x2e4a3e, 0x2a2a2a, 0x8a6a34, 0x6a3428]);
    p.tube(DARK, [0, 0.2, 0], [0, p.h, 0], 0.008, 'paint', 4);
    p.lathe(c, 0, 0, 0, [[0.22, 0], [0.2, 0.05], [0.1, 0.14], [0.05, 0.22]], { n: 16, cap: true });
    p.ball(0xd8c098, 0, 0.03, 0, 0.07, 0.06, 0.07, 'glow');
    const b = p.M.buf('glow'), C = rgb(0x8a7a60), o = p.M.vert(b, 0, 0.01, 0, 0, -1, 0, 0, 0, C);
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; p.M.vert(b, Math.cos(a) * 0.21, 0.01, Math.sin(a) * 0.21, 0, -1, 0, 0, 0, C); if (i) b.idx.push(o, o + i, o + i + 1); }
  }, 'hang'],
} satisfies Record<string, Gear>;
export type Piece = keyof typeof GEAR;

export function gear(what: Piece, room: number, tint = 0, extra = '', size?: V): Fitted {
  const [kind, s, , hang] = GEAR[what] as Gear, [w, h, d] = size ?? s;
  return { kind, src: `rw_${what}`, x: 0, z: 0, y: hang ? 1.2 : 0, yaw: 0, w, h, d, solid: !hang, tint: Math.abs(tint) % 12, room, fix: extra ? `rw:${what}:${extra}` : `rw:${what}` };
}

export function drawGear(M: Mesher, it: Fitted, sheet: Sheet, fine = true, scale = 1): boolean {
  if (!it.fix?.startsWith('rw:') || !shared('ruleworkshop')) return false;
  const [, what, extra = ''] = it.fix.split(':');
  if (!Object.hasOwn(GEAR, what)) return false;
  const m = new Mesher();
  (GEAR[what as Piece] as Gear)[2](new Brush(m, fine, it, sheet, scale, extra));
  M.add(m);
  return true;
}
