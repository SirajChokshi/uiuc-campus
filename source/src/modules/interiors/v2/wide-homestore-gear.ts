import type { Item } from '../furnish.ts';
import { Mesher, rgb, shade, type Mat, type UV } from '../mesher.ts';
import { art as tools } from './rule-workshop-art.ts';
import { cell, GOODS_MAT, type Family } from './stock-atlas.ts';
import { CLOTH, folds, labelled, shelve, type Line } from './stock-goods.ts';
import { Pen, type V } from './stock-pen.ts';
import { art, plate, type Art, type Sheet } from './wide-homestore-art.ts';

export type Fitted = Item & { fix?: string };

const STEEL = 0xa8acb0, IRON = 0x4e5258, DARK = 0x2a2c30, PINE = 0xc0a078, OAK = 0x9a7048, WALNUT = 0x6a4630, WHITE = 0xe6e4de;
const TOTES = [0x4a5e78, 0x5a6c5c, 0x7c5a50, 0x6e7074, 0x9a8660, 0x3e4248, 0x56707a];
const CASES = [0x3a4254, 0x6e403c, 0x3a3a3c, 0x56686a, 0x80684e, 0x5a5462];
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

class Brush extends Pen {
  w: number; h: number; d: number; hw: number; hd: number; v: number; sheet: Sheet; scale: number; extra: string;
  constructor(M: Mesher, fine: boolean, it: Item, sheet: Sheet, scale: number, extra: string) {
    super(M, fine, (Math.abs(it.tint) % 12) + 5);
    this.w = it.w; this.h = it.h; this.d = it.d; this.hw = it.w / 2; this.hd = it.d / 2; this.v = Math.abs(it.tint) % 12;
    this.sheet = sheet; this.scale = scale; this.extra = extra; this.most = 12;
  }
  cyc<T>(l: readonly T[], i = 0) { return l[Math.abs(this.v + i) % l.length]; }
  art(a: Art, i = 0) { return art(this.sheet, a, i, this.scale); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint', r = 0.04) {
    if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.box(c, x, y, z, w, h, d, m);
  }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  sign(uv: UV, x: number, y: number, z: number, w: number, h: number) { this.pic(uv, x, y, z, w, h, 0xffffff, 'sign', 0.92, 1); }

  roll(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'paint', n = 10, end = shade(c, 0.8)) {
    const b = this.M.buf(m), C = rgb(c), n0 = b.n, seg = this.fine ? n : 6, a0 = x - len / 2, a1 = x + len / 2;
    for (let i = 0; i <= seg; i++) {
      const g = (i / seg) * Math.PI * 2, u = Math.cos(g), s = Math.sin(g);
      this.M.vert(b, a0, y + u * r, z + s * r, 0, u, s, 0, g * r, C); this.M.vert(b, a1, y + u * r, z + s * r, 0, u, s, len, g * r, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
    }
    const K = rgb(end);
    for (const [a, e] of [[a0, -1], [a1, 1]]) {
      const o = this.M.vert(b, a, y, z, e, 0, 0, 0, 0, K);
      for (let i = 0; i <= seg; i++) {
        const g = (i / seg) * Math.PI * 2, u = Math.cos(g) * r, s = Math.sin(g) * r;
        this.M.vert(b, a, y + u, z + s, e, 0, 0, u, s, K);
        if (i) { if (e > 0) b.idx.push(o, o + i, o + i + 1); else b.idx.push(o, o + i + 1, o + i); }
      }
    }
  }
  wheel(c: number, x: number, y: number, z: number, r: number, len: number, m: Mat = 'paint', n = 10, end = shade(c, 0.8)) {
    this.sub(x, z, Math.PI / 2, () => this.roll(c, 0, y, 0, r, len, m, n, end));
  }

  block(front: UV, side: UV, lid: UV, x: number, y: number, z: number, w: number, h: number, d: number, c = 0xffffff, back = false, m: Mat = 'sign') {
    const M = this.M, X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, up: V = [0, h, 0];
    M.quad(m, c, [X1, y, Z0], [-w, 0, 0], up, front, 0.85, 1);
    M.quad(m, c, [X1, y + h, Z0], [-w, 0, 0], [0, 0, d], lid);
    if (this.fine || back) {
      M.quad(m, c, [X1, y, Z1], [0, 0, -d], up, side, 0.72, 0.85);
      M.quad(m, c, [X0, y, Z0], [0, 0, d], up, side, 0.72, 0.85);
    }
    if (back) M.quad(m, c, [X0, y, Z1], [w, 0, 0], up, front, 0.8, 0.95);
  }
  carton(x: number, y: number, z: number, w: number, h: number, d: number, k: number, back = false) {
    const i = this.n(k, 3);
    const turn = (this.r(k, 4) - 0.5) * 0.08;
    const go = () => this.block(this.art('box', i), this.art('side', i), this.art('lid', i), 0, y, 0, w - 0.02, h, d - 0.02, 0xffffff, back);
    if (this.fine) this.sub(x, z, turn, go); else this.block(this.art('box', i), this.art('side', i), this.art('lid', i), x, y, z, w, h, d, 0xffffff, back);
  }
  tote(c: number, x: number, y: number, z: number, w: number, h: number, d: number, k = 0, back = false) {
    const lid = shade(c, 0.72), face = this.art('tote', k);
    this.block(face, this.art('tote', 0), this.art('tote', 0), x, y, z, w - 0.03, h - 0.04, d - 0.03, c, back);
    this.soft(lid, x, y + h - 0.05, z, w, 0.05, d, 'paint', 0.02);
  }
  flatcase(c: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.soft(c, x, y, z, w, h, d, 'paint', 0.04);
    this.plain(shade(c, 0.6), x, y + h * 0.45, z - d / 2 - 0.003, w - 0.06, 0.015);
    this.box(DARK, x, y + h * 0.4, z - d / 2 - 0.012, 0.14, 0.03, 0.025);
  }
  suitcase(c: number, x: number, y: number, z: number, w = 0.44, h = 0.66, d = 0.28) {
    this.soft(c, x, y + 0.05, z, w, h, d, 'paint', 0.05);
    for (const s of [-1, 1]) this.box(DARK, x + s * (w / 2 - 0.06), y, z, 0.05, 0.06, d * 0.7);
    if (this.fine) for (const s of [-1, 0, 1]) this.plain(shade(c, 0.78), x + s * w * 0.26, y + 0.12, z - d / 2 - 0.003, 0.025, h - 0.16);
    for (const s of [-1, 1]) this.box(STEEL, x + s * 0.08, y + h, z + d * 0.25, 0.02, 0.14, 0.02, 'metal');
    this.box(DARK, x, y + h + 0.13, z + d * 0.25, 0.2, 0.035, 0.04);
  }
  bedroll(c: number, x: number, y: number, z: number, len = 0.5, r = 0.13) {
    this.roll(c, x, y + r, z, r, len, 'fabric', 10);
    if (this.fine) for (const s of [-1, 1]) this.roll(DARK, x + s * len * 0.28, y + r, z, r + 0.006, 0.03, 'paint', 10);
  }
  cooler(c: number, x: number, y: number, z: number, w = 0.56, h = 0.38, d = 0.36) {
    this.soft(c, x, y, z, w, h - 0.07, d, 'paint', 0.04); this.soft(0xd4d2cc, x, y + h - 0.08, z, w + 0.015, 0.08, d + 0.015, 'paint', 0.04);
    this.plain(0xd4d2cc, x, y + h - 0.13, z - d / 2 - 0.003, 0.1, 0.05);
  }
  row(f: Family, k: number, x: number, y: number, z: number, w: number, h: number, aspect: number) {
    const n = Math.max(1, Math.round(w / (h * aspect))), s = w / n, uv = cell(f, k);
    for (let i = 0; i < n; i++) {
      this.pic(uv, x + span(i, n, w), y, z, s, h);
      if (this.fine) this.pic(uv, x + span(i, n, w), y, z + 0.14, s, h, 0x8a8a8a, GOODS_MAT, 0.7, 0.8);
    }
  }

  legs(c: number, w: number, d: number, h: number, t: number, m: Mat) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.box(c, (i * (w - t)) / 2, 0, (j * (d - t)) / 2, t, h, t, m);
  }
  rack(rows: number, frame = IRON, board = 0x8a8c8e, m: Mat = 'paint') {
    const { w, h, d } = this, step = (h - 0.1) / rows, ys: number[] = [];
    this.legs(frame, w, d, h - step + 0.1, m === 'wood' ? 0.06 : 0.035, m);
    for (let i = 0; i < rows; i++) {
      const y = 0.1 + i * step; this.box(board, 0, y - 0.025, 0, w - 0.01, 0.025, d - 0.01, m); ys.push(y);
      if (m !== 'wood') this.box(frame, 0, y - 0.045, -d / 2 + 0.01, w - 0.04, 0.045, 0.015, m);
    }
    if (this.fine && m !== 'wood') {
      this.rod(frame, [-this.hw + 0.03, 0.2, this.hd - 0.02], [this.hw - 0.03, h - step, this.hd - 0.02], 0.015, m);
      this.rod(frame, [this.hw - 0.03, 0.2, this.hd - 0.02], [-this.hw + 0.03, h - step, this.hd - 0.02], 0.015, m);
    }
    return { ys, step: step - 0.06 };
  }

  stow(kind: number, x: number, y: number, w: number, H: number, d: number, k: number, back = false) {
    const z = (this.r(k, 5) - 0.3) * 0.04, c = this.of(TOTES, k >> 1, 2);
    switch (kind % 6) {
      case 0: case 1: this.tote(c, x, y, z, w - 0.03, Math.min(H, 0.36), d, k, back); break;
      case 2: case 3: this.carton(x, y, z, w - 0.04 - this.r(k, 6) * 0.06, Math.min(H, 0.3 + this.r(k, 7) * 0.1), d - 0.04, k, back); break;
      case 4: this.flatcase(this.of(CASES, k), x, y, z, w - 0.04, Math.min(H, 0.24), d - 0.02); break;
      default: this.bedroll(this.of([0x50665a, 0x8e6450, 0x4a5870, 0x7a5048], k), x, y, z - 0.04, w - 0.06, Math.min(0.14, H / 2));
    }
  }
  fill(y: number, H: number, j: number, back = false) {
    const W = this.w - 0.1, n = Math.max(1, Math.round(W / 0.55)), s = W / n, a = j === 0 ? this.n(j, 11) % 4 : this.n(j, 11), b = this.n(j, 12);
    for (let i = 0; i < n; i++) this.stow(i < Math.ceil(n * 0.5) ? a : b, span(i, n, W), y, s, H, this.d - 0.1, j * 7 + i, back);
  }
  pile(x: number, z: number, w: number, d: number, H: number, k: number, back = false) {
    let y = 0, i = 0;
    const c = this.of(TOTES, k, 9), totes = this.r(k, 10) < 0.45;
    while (y < H - 0.2 && i < 6) {
      const q = k * 13 + i, h = Math.min(H - y, totes ? 0.34 : 0.28 + this.r(q, 1) * 0.14), sh = totes ? 0 : i * 0.03, o = (this.r(q, 2) - 0.5) * 0.04;
      if (totes) this.tote(c, x + o * 0.5, y, z, w, h, d, q, back); else this.carton(x + o, y, z, w - sh, h, d - sh, q, back);
      y += h; i++;
    }
    return y;
  }
  jug(c: number, x: number, y: number, z: number) {
    this.soft(c, x, y, z, 0.15, 0.22, 0.12, 'paint', 0.03); this.cyl(shade(c, 0.9), x + 0.03, y + 0.22, z, 0.05, 0.05, 0.025, 8);
    this.cyl(0xd8d8d4, x + 0.03, y + 0.27, z, 0.025, 0.03, 0.025, 8); this.plain(0xe4e2da, x, y + 0.05, z - 0.063, 0.1, 0.1);
  }
  towels(x: number, y: number, z: number, w = 0.42, h = 0.28, d = 0.28) {
    this.soft(0xe2e0da, x, y, z, w, h, d, 'paint', 0.04); this.plain(0x6a86a0, x, y + h * 0.3, z - d / 2 - 0.003, w - 0.08, h * 0.35);
  }
}

type Draw = (p: Brush) => void;
type Gear = [string, V, Draw, 'hang'?];

const FOOD: Line[] = ['rice', 'snacks', 'lentils'];

export const GEAR = {
  shelf: ['shelf', [1.5, 1.95, 0.55], (p) => {
    const { ys, step } = p.rack(4, IRON, 0x7c7e80);
    ys.forEach((y, j) => p.fill(y, step, j, p.extra === 'open'));
  }],
  woodshelf: ['shelf', [1.4, 1.95, 0.5], (p) => {
    const { ys, step } = p.rack(4, OAK, PINE, 'wood');
    ys.forEach((y, j) => p.fill(y, step, j + 3));
  }],
  linen: ['shelf', [1.2, 1.95, 0.45], (p) => {
    const { ys, step } = p.rack(5, WHITE, WHITE), n = Math.max(2, Math.round((p.w - 0.1) / 0.38)), s = (p.w - 0.1) / n;
    ys.forEach((y, j) => {
      for (let i = 0; i < n; i++) {
        const x = span(i, n, p.w - 0.1), k = j * 5 + i;
        if (j === 0) p.tote(0x8a8478, x, y, 0, s - 0.03, step - 0.02, p.d - 0.08, k);
        else folds(p, x, y, 0, s - 0.05, step - 0.05 - p.r(k) * 0.08, p.d - 0.1, p.of([0xe8e4da, 0x9aa8b4, 0xc8b8a0, 0xa8b4a0, 0xc8a098], j + (i >> 1), 3), k);
      }
    });
  }],
  supplies: ['shelf', [1.5, 1.95, 0.55], (p) => {
    const { ys, step } = p.rack(4, IRON, 0x8a8c8e), W = p.w - 0.12;
    if (p.extra === 'open') p.box(0x6a6c70, 0, 0.1, p.hd - 0.01, p.w - 0.04, p.h - 0.5, 0.015);
    ys.forEach((y, j) => {
      const k = (j + p.v) % 4, half = W / 2, n = Math.max(1, Math.round(W / 0.5)), s = W / n;
      if (j === 0) {
        for (let i = 0; i < 2; i++) { const x = -half + 0.18 + i * 0.34; p.cyl(0xd8d6d0, x, y, -0.05, 0.13, 0.34, 0.15, 12); p.cyl(0xc4c2bc, x, y + 0.31, -0.05, 0.157, 0.04, 0.157, 12); }
        p.carton(W / 2 - 0.2, y, 0, 0.36, 0.34, 0.4, p.v);
      } else if (k === 0 || k === 2) {
        const m = Math.floor(half / 0.19);
        for (let i = 0; i < m; i++) p.jug(p.cyc([0xd8d8d2, 0x5a7a9a, 0xc8b070, 0x7a9a80], i >> 1), -half + 0.1 + i * 0.19, y, -0.12);
        p.towels(half / 2, y, -0.04, Math.min(0.5, half - 0.06), Math.min(step, 0.3));
      } else if (k === 1) {
        const m = Math.floor(half / 0.2);
        for (let i = 0; i < m; i++) labelled(p, 'paintcan', -half + 0.1 + i * 0.2, y, -0.12, 0.085, 0.19, i + p.v, STEEL);
        p.tote(0x6e7074, half / 2, y, 0, Math.min(0.6, half - 0.04), 0.32, 0.42, j);
      } else for (let i = 0; i < n; i++) p.carton(span(i, n, W), y, 0, s - 0.05, Math.min(step, 0.3 + p.r(i, j) * 0.08), 0.42, i + j * 3);
    });
  }],
  pantry: ['shelf', [1.4, 1.95, 0.5], (p) => {
    const { ys, step } = p.rack(5, STEEL, 0xa8acb0), W = p.w - 0.12, z = -p.hd + 0.03;
    ys.forEach((y, j) => {
      const k = (j + p.v) % 5;
      if (j === 0) { const n = Math.max(1, Math.round(W / 0.45)); for (let i = 0; i < n; i++) p.pack(cell('sack', p.v + i), span(i, n, W), y, 0, W / n - 0.05, step - 0.02, p.d - 0.12); }
      else if (k === 1) { p.row('cans', p.v, 0, y, z + 0.03, W, 0.13, 2.5); p.box(0x8a7a68, 0, y + 0.13, z + 0.13, W, 0.01, 0.24); p.row('cans', p.v + 3, 0, y + 0.14, z + 0.05, W, 0.13, 2.5); }
      else if (k === 2) p.row('jars', p.v, 0, y, z + 0.03, W, 0.16, 2.5);
      else if (k === 3) { const n = Math.max(2, Math.floor(W / 0.2)); for (let i = 0; i < n; i++) p.pack(cell('pantry', p.v + (i >> 1) * 3), span(i, n, W), y, -0.08, W / n - 0.02, Math.min(step - 0.02, 0.27), 0.2); }
      else shelve(p, p.cyc(FOOD, j), p.v * 5 + j, W, y, z, p.d - 0.08, step);
    });
  }],
  stack: ['crates', [1.2, 1.2, 0.55], (p) => {
    const k = p.v * 5 + 1, w = p.w / 2 - 0.03, d = p.d - 0.06, x = p.w / 4;
    p.pile(-x, 0, w, d, p.h, k, true);
    const y = p.pile(x, 0.01, w, d, p.h * 0.65, k + 2, true);
    if (p.v % 2) p.bedroll(p.cyc([0x50665a, 0x8e6450, 0x4a5870]), x, y, 0.01, w - 0.06, 0.12); else p.flatcase(p.cyc(CASES), x, y, 0.01, w - 0.04, 0.2, d - 0.08);
  }],
  heap: ['crates', [1.2, 1.1, 1.0], (p) => {
    const k = p.v * 5 + 2, w = p.w / 2 - 0.03, d = p.d / 2 - 0.03, x = p.w / 4, z = p.d / 4;
    p.pile(-x, z, w, d, p.h, k, true); p.pile(x, z, w, d, p.h * 0.8, k + 1, true);
    if (p.v % 2) { p.cooler(p.cyc(TOTES, 2), -x, 0, -z, w, 0.4, d - 0.04); p.carton(-x, 0.4, -z, w - 0.1, 0.3, d - 0.1, k + 3, true); }
    else p.pile(-x, -z, w, d, 0.7, k + 4, true);
    p.flatcase(p.cyc(CASES), x, 0, -z, w, 0.26, d - 0.02); p.flatcase(p.cyc(CASES, 1), x, 0.26, -z, w - 0.08, 0.22, d - 0.08);
  }],
  luggage: ['crates', [1.4, 0.95, 0.5], (p) => {
    p.suitcase(p.cyc(CASES), -0.42, 0, 0.05, 0.48, 0.72, 0.3);
    p.suitcase(p.cyc(CASES, 2), 0.06, 0, 0.02, 0.4, 0.58, 0.26);
    p.tote(p.cyc(TOTES), 0.49, 0, 0.02, 0.4, 0.36, 0.4, p.v); p.carton(0.49, 0.36, 0.02, 0.36, 0.3, 0.34, p.v + 1);
  }],
  dolly: ['crates', [0.6, 1.3, 0.65], (p) => {
    const c = p.cyc([0x8a4038, 0x4a5e78]);
    for (const s of [-1, 1]) { p.rod(c, [s * 0.2, 0.05, 0.12], [s * 0.2, 1.25, 0.28], 0.035); p.roll(DARK, s * 0.26, 0.12, 0.2, 0.12, 0.06, 'paint', 10, IRON); }
    p.box(c, 0, 1.23, 0.28, 0.43, 0.035, 0.035); p.box(c, 0, 1.0, 0.25, 0.4, 0.03, 0.03); p.box(IRON, 0, 0.02, -0.06, 0.44, 0.02, 0.4, 'metal');
    p.carton(0, 0.04, -0.08, 0.46, 0.36, 0.4, p.v, true); p.carton(0.01, 0.4, -0.06, 0.42, 0.32, 0.38, p.v + 2, true);
  }],
  ladder: ['crates', [0.6, 1.9, 0.4], (p) => {
    const c = p.cyc([0xb8bcc0, 0xb88a48]);
    for (const s of [-1, 1]) p.rod(c, [s * 0.25, 0, -0.15], [s * 0.2, 1.85, 0.15], 0.045, 'metal');
    for (let i = 1; i < 6; i++) { const t = i / 6; p.box(c, 0, t * 1.85, -0.15 + t * 0.3, 0.48 - t * 0.08, 0.03, 0.08, 'metal'); }
    p.box(0x3a5a8a, 0, 1.83, 0.15, 0.46, 0.06, 0.1);
  }],
  cart: ['crates', [1.3, 1.35, 0.6], (p) => {
    const c = 0x4a4e54;
    for (const y of [0.12, 0.55, 0.95]) p.box(c, -0.2, y, 0, 0.8, 0.05, 0.52);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { p.box(c, -0.2 + a * 0.38, 0.08, b * 0.24, 0.04, 0.9, 0.04); p.box(DARK, -0.2 + a * 0.34, 0, b * 0.2, 0.08, 0.1, 0.05); }
    p.soft(0xb09a50, 0.42, 0.3, 0, 0.4, 0.65, 0.48, 'fabric', 0.06); p.top(DARK, 0.42, 0.952, 0, 0.32, 0.4);
    for (let i = 0; i < 3; i++) p.jug([0xd8d8d2, 0x5a7a9a, 0x7a9a80][i], -0.42 + i * 0.2, 0.6, -0.1);
    p.towels(-0.35, 1.0, 0, 0.36, 0.24, 0.26); p.jug(0xc8b070, 0.02, 1.0, -0.05);
    for (let i = 0; i < 3; i++) p.cyl(WHITE, -0.45 + i * 0.25, 0.17, 0, 0.1, 0.28, 0.1, 8);
    p.rod(PINE, [0.6, 0.1, -0.2], [0.6, 1.35, -0.2], 0.03, 'wood'); p.box(0xd8d0b8, 0.58, 0, -0.2, 0.12, 0.2, 0.16, 'fabric');
  }],
  bench: ['workbench', [1.6, 1.8, 0.7], (p) => {
    const { w, d, h, hd } = p, y = 0.9;
    p.legs(IRON, w - 0.08, d - 0.08, y - 0.05, 0.06, 'paint');
    p.box(PINE, 0, y - 0.05, 0, w, 0.05, d, 'wood'); p.box(OAK, 0, 0.18, 0, w - 0.14, 0.03, d - 0.14, 'wood');
    p.box(0xa88a64, 0, y, hd - 0.015, w - 0.06, h - y, 0.03, 'wood');
    p.sign(tools(p.sheet, 'tools', p.v, p.scale), 0, y + 0.06, hd - 0.033, w - 0.16, h - y - 0.12);
    p.tote(p.cyc(TOTES), -0.38, 0.21, 0, 0.6, 0.34, 0.42, 1); p.carton(0.38, 0.21, 0, 0.5, 0.36, 0.42, p.v);
    p.box(0x8a4038, -0.45, y, 0.05, 0.46, 0.18, 0.22); p.box(0x74362e, -0.45, y + 0.18, 0.05, 0.46, 0.04, 0.17); p.box(STEEL, -0.45, y + 0.22, 0.05, 0.18, 0.02, 0.02, 'metal');
    labelled(p, 'paintcan', 0.45, y, 0.08, 0.085, 0.19, p.v, STEEL); labelled(p, 'paintcan', 0.25, y, 0.12, 0.085, 0.19, p.v + 2, STEEL);
    p.box(0xd0a030, 0.05, y, -0.12, 0.22, 0.07, 0.08); p.box(DARK, 0.0, y + 0.07, -0.12, 0.06, 0.1, 0.05); p.box(0xd0a030, 0.04, y + 0.17, -0.12, 0.2, 0.07, 0.07);
  }],
  topper: ['crates', [0.42, 0.3, 0.36], (p) => p.carton(0, 0, 0, p.w, p.h, p.d, p.v, true), 'hang'],
  notice: ['board', [1.2, 0.8, 0.04], (p) => {
    p.box(OAK, 0, 0, 0, p.w, p.h, p.d, 'wood');
    p.sign(p.art('notice', p.extra === 'work' ? 1 : 0), 0, 0.04, -p.hd - 0.003, p.w - 0.08, p.h - 0.08);
  }, 'hang'],
  name: ['board', [1.4, 0.35, 0.03], (p) => {
    const [bg, fg, text] = p.extra.split(','), b = parseInt(bg, 16);
    p.box(shade(b, 0.7), 0, 0, 0, p.w, p.h, p.d);
    p.sign(plate(p.sheet, text ?? '', b, parseInt(fg, 16), 4, p.scale), 0, 0.005, -p.hd - 0.003, p.w - 0.01, p.h - 0.01);
  }, 'hang'],
} satisfies Record<string, Gear>;
export type Piece = keyof typeof GEAR;
export const sizeOf = (what: Piece): V => GEAR[what][1] as V;

export function gear(what: Piece, room: number, tint = 0, extra = '', size?: V): Fitted {
  const [kind, s, , hang] = GEAR[what] as Gear, [w, h, d] = size ?? s;
  return { kind, src: `hs_${what}`, x: 0, z: 0, y: hang ? 1.2 : 0, yaw: 0, w, h, d, solid: !hang, tint: Math.abs(tint) % 12, room, fix: extra ? `hs:${what}:${extra}` : `hs:${what}` };
}

export function drawStore(M: Mesher, it: Fitted, sheet: Sheet, fine = true, scale = 1): boolean {
  if (!it.fix?.startsWith('hs:')) return false;
  const [, what, extra = ''] = it.fix.split(':');
  if (!Object.hasOwn(GEAR, what)) return false;
  const m = new Mesher();
  (GEAR[what as Piece] as Gear)[2](new Brush(m, fine, it, sheet, scale, extra));
  for (const k of ['metal', 'fabric', 'gloss'] as Mat[]) {
    const b = m.bufs.get(k);
    if (!b) continue;
    m.bufs.delete(k);
    const to = m.buf('paint'), n0 = to.n;
    to.pos.push(...b.pos); to.nor.push(...b.nor); to.uv.push(...b.uv); to.col.push(...b.col);
    for (const i of b.idx) to.idx.push(n0 + i);
  }
  M.add(m);
  return true;
}
