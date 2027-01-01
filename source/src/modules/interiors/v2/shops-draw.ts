
import type { Item } from '../furnish.ts';
import { Mesher, shade, type Mat } from '../mesher.ts';

type V = [number, number, number];
type Size = [number, number, number];
export type Fitted = Item & { fix?: string };

export const KIT = {
  desk: ['reception', [1.8, 1.05, 0.7]],
  station: ['dresser', [1.1, 2.05, 0.42]],
  twin: ['dresser', [1.2, 2.0, 0.84]],
  trolley: ['cabinet', [0.42, 0.85, 0.4]],
  wash: ['salon_chair', [0.75, 1.05, 1.55], 'seat'],
  dryer: ['salon_chair', [0.7, 1.6, 0.9], 'seat'],
  towels: ['cabinet', [1.0, 1.7, 0.42]],
  manicure: ['table', [1.1, 0.76, 0.55]],
  pedicure: ['armchair', [0.95, 1.35, 1.6], 'seat'],
  polish: ['wall_shelf', [1.4, 1.9, 0.25]],
  ink: ['salon_chair', [0.75, 1.15, 1.7], 'seat'],
  tray: ['cabinet', [0.5, 0.95, 0.4]],
  flash: ['art', [1.6, 1.1, 0.04], 'hung'],
  screen: ['partition', [2.4, 2.0, 0.08]],
  curtain: ['partition', [2.0, 2.0, 0.08]],
  couch: ['exam_table', [0.75, 0.8, 1.95]],
  sideboard: ['cabinet', [1.2, 0.85, 0.45]],
  tanbed: ['bed', [1.1, 1.05, 2.25]],
  tanbooth: ['cabinet', [1.15, 2.2, 1.15]],
  stool: ['stool', [0.4, 0.5, 0.4], 'loose'],
  sewing: ['desk', [1.2, 0.76, 0.6]],
  cutting: ['table', [2.2, 0.92, 1.1]],
  form: ['statue', [0.45, 1.65, 0.4]],
  ironing: ['table', [1.4, 0.9, 0.45]],
  bolts: ['wall_shelf', [1.8, 2.0, 0.45]],
  threads: ['wall_shelf', [1.4, 1.9, 0.25]],
  bench: ['workbench', [1.8, 1.8, 0.75]],
  techbench: ['workbench', [1.8, 1.7, 0.75]],
  sets: ['shelf', [2.0, 2.0, 0.6]],
  jewel: ['desk', [1.2, 0.95, 0.6]],
  shoes: ['shelf', [1.8, 1.9, 0.4]],
  finisher: ['workbench', [1.2, 1.3, 0.6]],
  mower: ['display_table', [0.6, 1.0, 1.3]],
  press: ['printer', [1.8, 1.3, 0.9]],
  carousel: ['workbench', [2.0, 1.2, 2.0]],
  floral: ['table', [1.8, 0.92, 0.9]],
  craft: ['table', [1.8, 0.9, 0.9]],
  paper: ['table', [1.8, 0.9, 0.9]],
  blooms: ['display_table', [1.8, 1.4, 1.0]],
  bloomwall: ['cooler', [2.0, 2.1, 0.75]],
  rack: ['clothes_rack', [1.5, 1.5, 0.6]],
  rounder: ['clothes_rack', [1.1, 1.4, 1.1]],
  fitting: ['partition', [1.3, 2.2, 1.3]],
  tanks: ['wall_shelf', [2.0, 1.8, 0.6]],
  pets: ['gondola', [2.4, 1.4, 0.9]],
  books: ['gondola', [2.0, 1.5, 0.7]],
  bookwall: ['bookshelf', [1.8, 2.1, 0.4]],
  meds: ['gondola', [3.0, 1.6, 0.9]],
  medwall: ['wall_shelf', [2.4, 2.0, 0.55]],
  care: ['gondola', [3.0, 1.6, 0.9]],
  carewall: ['wall_shelf', [2.4, 2.0, 0.55]],
  host: ['lectern', [0.7, 1.15, 0.5]],
} satisfies Record<string, [string, Size] | [string, Size, 'seat' | 'loose' | 'hung']>;
export type Kit = keyof typeof KIT;

const hex = (c: number) => (c & 0xffffff).toString(16).padStart(6, '0');
export const kitOf = (it: Fitted) => (it.fix?.startsWith('shop:') ? (it.fix.split(':')[1] as Kit) : undefined);

export function fitted(what: Kit, room: number, c: number, c2: number, size?: Size): Fitted {
  const [kind, s, trait] = KIT[what] as [string, Size, string?], [w, h, d] = size ?? s;
  return { kind, src: `shop_${what}`, x: 0, z: 0, y: trait === 'hung' ? 1.15 : 0, yaw: 0, w, h, d, solid: trait !== 'loose' && trait !== 'hung', seat: trait === 'seat' || trait === 'loose' || undefined, tint: 0, room, fix: `shop:${what}:${hex(c)},${hex(c2)}` };
}

const INK = 0x2a2a2e, STEEL = 0xb8bcc0, WHITE = 0xf0ede6, CREAM = 0xe6dcc8, OAK = 0xb48a5c, BRASS = 0xc4a050, MIRROR = 0xdfe8ee, WARM = 0xffe2b0;
const POLISH = [0xc0283a, 0xe86a8a, 0x8a1a3a, 0xf0a0b0, 0x6a3a8a, 0xe8c0a0, 0x2a5a8a, 0xf08050, 0x302030];
const CLOTH = [0x3a4a6a, 0xd8d0c0, 0x9a4a40, 0x5a7a60, 0xc8a060, 0x7a5a7a, 0x6a8aa8, 0x2e2e34];
const BOTTLES = [0xf0e8e0, 0x3a3034, 0xc8a060, 0x8aa8a0, 0xc88090];
const INKS = [0xb02a2a, 0x2a5a9a, 0xd8a030, 0x3a7a4a, 0x202024, 0xc86a2a];
const BLOOMS = [0xd84a5a, 0xf0c040, 0xe890b0, 0xf4f0e8, 0xa070c8, 0xf08a40];
const lit = (c: number, k = 0.6) => shade(c, k);

class Pen {
  M: Mesher; fine: boolean; seed: number;
  constructor(M: Mesher, fine: boolean, seed: number) { this.M = M; this.fine = fine; this.seed = seed; }
  r(i: number, j = 0) { const s = Math.sin(i * 12.9898 + j * 78.233 + this.seed * 37.719) * 43758.5453; return s - Math.floor(s); }
  of(l: number[], i: number, j = 0) { return l[Math.floor(this.r(i, j) * l.length)]; }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint') { this.M.box(m, c, x, y, z, w, h, d, y > 0.05 ? '' : 'b'); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'fabric') { if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, 0.05); else this.box(c, x, y, z, w, h, d, m); }
  face(c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]); }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, m: Mat = 'paint', n = 10) { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? n : Math.min(n, 6)); }
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, m: Mat = 'paint') { this.M.ball(m, c, x, y, z, rx, ry, rz, this.fine ? 8 : 6); }
  rod(c: number, a: V, b: V, t = 0.03, m: Mat = 'metal') { this.M.rod(m, c, a, b, t); }
  legs(c: number, w: number, d: number, h: number, t = 0.05, m: Mat = 'paint') { for (const i of [-1, 1]) for (const j of [-1, 1]) this.box(c, (i * (w - t)) / 2, 0, (j * (d - t)) / 2, t, h, t, m); }
  table(c: number, w: number, h: number, d: number, leg = INK) { this.legs(leg, w - 0.06, d - 0.06, h - 0.04); this.box(c, 0, h - 0.04, 0, w, 0.04, d); }
  body(c: number, w: number, h: number, d: number, top = WHITE, x = 0, z = 0) {
    this.box(shade(c, 0.6), x, 0, z + 0.02, w - 0.06, 0.08, d - 0.08);
    this.box(c, x, 0.08, z + 0.01, w - 0.02, h - 0.12, d - 0.04);
    this.box(top, x, h - 0.04, z, w, 0.04, d, 'gloss');
    const n = Math.max(1, Math.round(w / 0.5)), s = (w - 0.04) / n;
    for (let i = 0; i < n; i++) {
      const q = x - (w - 0.04) / 2 + (i + 0.5) * s;
      this.face(shade(c, 0.9), q, 0.12, z - d / 2 + 0.026, s - 0.03, h - 0.2);
      this.face(BRASS, q, h - 0.2, z - d / 2 + 0.022, Math.min(0.14, s * 0.4), 0.02);
    }
  }
  drawers(c: number, x: number, y: number, z: number, w: number, h: number, n: number) {
    for (let i = 0; i < n; i++) { const s = h / n; this.face(shade(c, 0.88), x, y + i * s + 0.01, z, w, s - 0.02); this.face(STEEL, x, y + (i + 0.5) * s, z - 0.004, w * 0.4, 0.02); }
  }
  shelves(c: number, w: number, h: number, d: number, rows: number, base = 0.1, back = true) {
    const step = (h - base - 0.03) / rows, ys: number[] = [];
    if (back) this.box(shade(c, 0.8), 0, 0, d / 2 - 0.012, w, h, 0.024);
    for (const s of [-1, 1]) this.box(c, s * (w / 2 - 0.02), 0, 0, 0.04, h, d);
    this.box(c, 0, 0, 0, w - 0.08, base, d);
    for (let i = 0; i < rows; i++) { const y = base + i * step; if (i) this.box(c, 0, y - 0.03, 0, w - 0.08, 0.03, d - 0.02); ys.push(y); }
    this.box(c, 0, h - 0.03, 0, w - 0.08, 0.03, d);
    return { ys, step: step - 0.03 };
  }
  bottle(c: number, x: number, y: number, z: number, h = 0.2, r = 0.035) { this.cyl(c, x, y, z, r, h, r * 0.9, 'gloss', 6); if (this.fine) this.box(INK, x, y + h, z, r * 0.8, 0.04, r * 0.8); }
  stack(c: number, x: number, y: number, z: number, w: number, d: number, n: number) { for (let i = 0; i < n; i++) this.box(shade(c, i % 2 ? 0.93 : 1), x, y + i * 0.06, z, w, 0.055, d, 'fabric'); }
  lamp(x: number, y: number, z: number, reach = -0.25) {
    this.cyl(INK, x, y, z, 0.07, 0.02);
    this.rod(INK, [x, y, z], [x, y + 0.4, z + 0.05], 0.02);
    this.rod(INK, [x, y + 0.4, z + 0.05], [x + reach, y + 0.45, z - 0.15], 0.02);
    this.cyl(INK, x + reach, y + 0.36, z - 0.15, 0.08, 0.1, 0.03);
  }
  seat(c: number, x: number, y: number, z: number, w = 0.56, d = 0.55, back = 0.5) {
    this.soft(c, x, y - 0.12, z, w, 0.14, d);
    this.soft(c, x, y - 0.05, z + d / 2 - 0.04, w, back, 0.12);
    for (const s of [-1, 1]) this.soft(shade(c, 0.9), x + s * (w / 2 + 0.03), y - 0.1, z + 0.03, 0.08, 0.28, d - 0.08);
  }
  monitor(x: number, y: number, z: number, w = 0.5, h = 0.3, on = true) {
    this.box(INK, x, y, z, 0.18, 0.02, 0.14); this.box(INK, x, y, z + 0.02, 0.05, 0.12, 0.04);
    this.box(INK, x, y + 0.1, z, w, h, 0.04);
    this.face(on ? lit(0x7aa8d0, 0.5) : 0x1c2028, x, y + 0.12, z - 0.024, w - 0.04, h - 0.04, on ? 'glow' : 'gloss');
  }
  bouquet(x: number, y: number, z: number, i: number, s = 1, pot = 0x9ab0b0) {
    this.cyl(pot, x, y, z, 0.06 * s, 0.16 * s, 0.075 * s, 'gloss', 8);
    const c = this.of(BLOOMS, i, 4), top = y + 0.36 * s;
    this.cyl(0x3e6e34, x, y + 0.16 * s, z, 0.04 * s, 0.16 * s, 0.1 * s, 'paint', 6);
    if (!this.fine) { this.ball(c, x, top, z, 0.12 * s, 0.08 * s, 0.12 * s); return; }
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4 + i, o = 0.1 * s * Math.sqrt(k / 8), u = x + Math.cos(a) * o, v = z + Math.sin(a) * o, w = top + 0.05 * s - o * 0.6;
      this.M.ball('paint', k % 4 === 3 ? shade(c, 0.82) : c, u, w, v, 0.042 * s, 0.036 * s, 0.042 * s, 6);
    }
  }
  books(row: number, w: number, y: number, z: number, d: number, room: number) {
    const B = [0x8a2a24, 0x2a4a7a, 0x3a6a4a, 0xc8a050, 0x6a4a3a, 0xd8d0c0, 0x4a3a5a], n = Math.max(2, Math.floor(w / (this.fine ? 0.12 : 0.45))), s = w / n;
    for (let i = 0; i < n; i++) this.box(this.of(B, i, row), ((i + 0.5) / n - 0.5) * w, y, z, s - 0.005, Math.min(room - 0.03, 0.2 + this.r(i, row + 5) * 0.08), d);
  }
  gondola(c: number, w: number, h: number, d: number, rows: number, fill: (row: number, w: number, y: number, z: number, d: number, room: number) => void) {
    this.box(c, 0, 0, 0, w, 0.12, d); this.box(shade(c, 0.8), 0, 0.12, 0, w, h - 0.12, 0.05);
    const step = (h - 0.12) / rows;
    for (const q of [0, 1]) {
      this.M.place(0, 0, 0, q * Math.PI);
      for (let i = 0; i < rows; i++) { const y = 0.12 + i * step; if (i) this.box(c, 0, y - 0.03, -d / 4, w, 0.03, d / 2 - 0.02); fill(i + q * rows, w - 0.08, y, -d / 4, d / 2 - 0.08, step - 0.03); }
    }
    this.M.place();
  }
  station(c: number, c2: number, w: number, h: number, d: number, back: number) {
    const z = back - d / 2, top = 0.82;
    this.box(c, 0, 0, back - 0.025, w, h, 0.05, 'wood');
    this.box(c, -w / 2 + 0.22, 0, z - 0.02, 0.4, top - 0.04, d - 0.06);
    this.drawers(c, -w / 2 + 0.22, 0.1, z - d / 2 + 0.006, 0.34, top - 0.18, 3);
    this.box(WHITE, 0, top - 0.04, z, w, 0.04, d, 'gloss');
    const mw = w - 0.36, mh = h - top - 0.3, my = top + 0.18, mz = back - 0.05;
    this.box(c2, 0, my - 0.03, mz - 0.01, mw + 0.06, mh + 0.06, 0.02);
    this.face(MIRROR, 0, my, mz - 0.024, mw, mh, 'metal');
    for (const s of [-1, 1]) this.box(lit(WARM, 0.75), s * (mw / 2 + 0.1), my + 0.1, mz - 0.02, 0.04, mh - 0.2, 0.04, 'glow');
    for (let i = 0; i < 3; i++) this.bottle(this.of(BOTTLES, i), w / 2 - 0.1 - i * 0.09, top, back - 0.12, 0.14 + i * 0.03, 0.03);
    this.box(INK, -w / 2 + 0.2, top, z, 0.18, 0.05, 0.08);
  }
  workbench(c: number, w: number, h: number, d: number, top: number) {
    this.legs(c, w, d, top - 0.05, 0.06, 'metal');
    this.box(OAK, 0, top - 0.05, 0, w, 0.05, d, 'wood');
    this.box(shade(c, 0.9), 0, 0.2, 0, w - 0.1, 0.03, d - 0.1);
    this.box(c, w / 2 - 0.3, top - 0.4, 0, 0.45, 0.35, d - 0.08);
    this.drawers(c, w / 2 - 0.3, top - 0.39, -d / 2 + 0.036, 0.4, 0.33, 3);
    for (const s of [-1, 1]) this.box(c, s * (w / 2 - 0.03), top, d / 2 - 0.03, 0.05, h - top, 0.05, 'metal');
    this.box(0xc8b090, 0, top, d / 2 - 0.015, w - 0.1, h - top - 0.05, 0.03);
    this.box(c, 0, h - 0.04, d / 2 - 0.14, w, 0.04, 0.28);
    this.box(lit(0xfff0d8, 0.7), 0, h - 0.06, d / 2 - 0.2, w - 0.3, 0.02, 0.05, 'glow');
    if (this.fine) for (let i = 0; i < 9; i++) {
      const x = ((i + 0.5) / 9 - 0.5) * (w - 0.3), L = 0.14 + this.r(i, 1) * 0.14;
      this.face(i % 3 ? 0x50555c : 0xb03a2a, x, h - 0.2 - L, d / 2 - 0.034, 0.035, L);
      this.face(0x50555c, x, h - 0.22, d / 2 - 0.036, 0.09, 0.04);
    }
    this.box(0xb89060, -w / 2 + 0.4, 0.23, 0, 0.5, 0.3, d - 0.25);
    this.box(0x3a5a8a, 0.1, 0.23, 0, 0.4, 0.22, d - 0.3);
  }
}

export function drawShop(M: Mesher, it: Fitted, fine = true): boolean {
  if (!it.fix?.startsWith('shop:')) return false;
  const [, what, cols] = it.fix.split(':') as [string, Kit, string], [c, c2] = cols.split(',').map((q) => parseInt(q, 16));
  const { w, h, d } = it, hw = w / 2, hd = d / 2, m = new Mesher(), p = new Pen(m, fine, (it.tint % 3) + 1);
  switch (what) {
    case 'desk': {
      p.body(c, w, 0.78, d);
      p.box(c, 0, 0, -hd + 0.05, w, h - 0.04, 0.1);
      if (fine) for (let i = 0, n = Math.floor(w / 0.12); i < n; i++) p.face(shade(c, 0.78), ((i + 0.5) / n - 0.5) * w, 0.1, -hd - 0.004, 0.03, h - 0.2);
      p.face(c2, 0, h - 0.32, -hd - 0.008, w * 0.5, 0.08);
      p.box(WHITE, 0, h - 0.04, -hd + 0.14, w + 0.04, 0.04, 0.32, 'gloss');
      p.box(INK, 0.2, 0.78, 0.12, 0.05, 0.2, 0.05); p.box(INK, 0.2, 0.95, 0.12, 0.46, 0.3, 0.03);
      m.quad('glow', lit(0x8ab4d8, 0.5), [-0.01, 0.97, 0.139], [0.42, 0, 0], [0, 0.26, 0]);
      p.bouquet(-hw + 0.25, h, -hd + 0.14, 2, 0.8);
      break;
    }
    case 'station': p.station(c, c2, w, h, d, hd); break;
    case 'twin':
      for (const q of [0, Math.PI]) { m.place(0, 0, 0, q); p.station(c, c2, w, h, hd, 0); }
      m.place();
      break;
    case 'trolley':
      p.legs(STEEL, w, d, h, 0.025, 'metal');
      for (let i = 0; i < 4; i++) p.box(c, 0, 0.12 + i * 0.2, 0, w - 0.04, 0.12, d - 0.04);
      p.box(c, 0, h - 0.03, 0, w, 0.03, d);
      p.bottle(c2, -0.08, h, 0, 0.18); p.bottle(WHITE, 0.06, h, 0.05, 0.14);
      break;
    case 'wash': {
      p.body(c, 0.6, 0.78, 0.5, c, 0, hd - 0.25);
      p.cyl(INK, 0, 0.78, hd - 0.3, 0.2, 0.2, 0.3, 'gloss', 12);
      p.cyl(0x4a4c52, 0, 0.98, hd - 0.3, 0.24, 0.005, 0.24, 'gloss', 12);
      p.rod(STEEL, [0.12, 0.95, hd - 0.06], [0.12, 1.08, hd - 0.16], 0.03);
      p.box(INK, 0, 0, -0.2, 0.5, 0.3, 0.6);
      p.soft(c2, 0, 0.3, -0.25, 0.56, 0.15, 0.6);
      for (let i = 0; i < 3; i++) p.soft(c2, 0, 0.4 + i * 0.14, 0.05 + i * 0.08, 0.54, 0.2, 0.16);
      for (const s of [-1, 1]) p.soft(shade(c2, 0.9), s * 0.32, 0.3, -0.22, 0.09, 0.32, 0.6);
      p.soft(c2, 0, 0.12, -hd + 0.14, 0.5, 0.2, 0.26);
      p.stack(WHITE, 0, 0.45, -0.3, 0.3, 0.25, 1);
      break;
    }
    case 'dryer':
      p.box(INK, 0, 0, 0.05, 0.4, 0.32, 0.4);
      p.seat(c2, 0, 0.45, -0.05, 0.52, 0.55, 0.55);
      p.box(STEEL, 0, 0, hd - 0.08, 0.05, h - 0.2, 0.05, 'metal');
      p.box(STEEL, 0, h - 0.22, hd - 0.2, 0.05, 0.05, 0.3, 'metal');
      p.cyl(c, 0, h - 0.42, 0.12, 0.24, 0.3, 0.17, 'gloss', 12);
      p.cyl(shade(c, 0.7), 0, h - 0.44, 0.12, 0.25, 0.04, 0.25, 'gloss', 12);
      break;
    case 'towels': {
      const { ys } = p.shelves(c, w, h, d, 4, 0.12);
      ys.forEach((y, i) => {
        for (const s of [-1, 1]) {
          if (i === 2) for (let k = 0; k < 3; k++) p.bottle(p.of(BOTTLES, k, s), s * w * 0.22 + (k - 1) * 0.11, y, 0, 0.2, 0.04);
          else p.stack((i + (s > 0 ? 1 : 0)) % 3 ? WHITE : c2, s * w * 0.22, y, -0.02, w * 0.36, d - 0.12, 4);
        }
      });
      break;
    }
    case 'manicure':
      p.box(WHITE, 0, h - 0.04, 0, w, 0.04, d, 'gloss');
      p.box(c, hw - 0.18, 0, 0, 0.34, h - 0.04, d - 0.04);
      p.box(c, -hw + 0.03, 0, 0, 0.05, h - 0.04, d - 0.04);
      p.box(shade(c, 0.9), 0, 0.3, -hd + 0.04, w - 0.1, h - 0.34, 0.03);
      p.box(c2, -0.12, h, -0.05, 0.4, 0.05, 0.14, 'fabric');
      p.soft(WHITE, -hw + 0.18, h, 0.1, 0.22, 0.12, 0.2, 'gloss');
      for (let i = 0; i < 4; i++) p.bottle(p.of(POLISH, i), hw - 0.3 + i * 0.07, h, 0.12, 0.06, 0.022);
      p.lamp(hw - 0.12, h, -0.1, -0.3);
      break;
    case 'pedicure':
      p.box(c, 0, 0, 0, w, 0.3, d);
      p.box(WHITE, 0, 0.3, 0, w, 0.04, d, 'gloss');
      p.top(0x8ac0d8, 0, 0.345, -hd + 0.38, 0.5, 0.5, 'gloss');
      p.box(WHITE, 0, 0.34, -hd + 0.1, 0.62, 0.1, 0.06, 'gloss');
      for (const s of [-1, 1]) p.box(WHITE, s * 0.28, 0.34, -hd + 0.38, 0.06, 0.1, 0.6, 'gloss');
      p.rod(STEEL, [0, 0.4, -hd + 0.1], [0, 0.58, -hd + 0.22], 0.03);
      p.soft(shade(c2, 0.8), 0, 0.34, 0.3, 0.7, 0.25, 0.8);
      p.seat(c2, 0, 0.72, 0.3, 0.62, 0.7, h - 0.67);
      p.soft(c2, 0, 0.45, -0.1, 0.5, 0.2, 0.2);
      break;
    case 'polish': {
      p.body(c, w, 0.8, d);
      p.box(c2, 0, 0.8, hd - 0.015, w, h - 0.8, 0.03);
      for (let j = 0; j < 5; j++) {
        const y = 0.95 + j * ((h - 1.0) / 5), n = fine ? Math.floor(w / 0.08) : 5, s = (w - 0.1) / n;
        p.box(WHITE, 0, y - 0.02, hd - 0.07, w, 0.02, 0.1);
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * (w - 0.1), col = POLISH[(Math.floor(i / 3) + j * 2 + it.tint) % POLISH.length];
          p.box(col, x, y, hd - 0.08, fine ? 0.045 : s - 0.02, 0.08, 0.045, 'gloss');
          if (fine) p.box(INK, x, y + 0.08, hd - 0.08, 0.02, 0.05, 0.02);
        }
      }
      break;
    }
    case 'ink':
      p.box(INK, 0, 0, 0.1, 0.5, 0.05, 0.9);
      p.cyl(STEEL, 0, 0.05, 0.1, 0.08, 0.45, 0.08, 'metal');
      p.soft(c2, 0, 0.5, 0, 0.58, 0.12, 0.6);
      for (let i = 0; i < 4; i++) p.soft(c2, 0, 0.55 + i * 0.12, 0.32 + i * 0.1, 0.56, 0.2, 0.2);
      for (let i = 0; i < 3; i++) p.soft(c2, 0, 0.45 - i * 0.1, -0.38 - i * 0.14, 0.52, 0.14, 0.22);
      p.soft(shade(c2, 1.2), 0, 0.62, -0.02, 0.5, 0.01, 0.5);
      p.box(STEEL, hw - 0.05, 0.5, -0.1, 0.03, 0.25, 0.03, 'metal'); p.soft(INK, hw - 0.05, 0.75, -0.15, 0.16, 0.07, 0.4);
      break;
    case 'tray':
      p.box(STEEL, 0, 0, 0, w * 0.8, 0.04, d * 0.8, 'metal');
      p.box(STEEL, hw - 0.08, 0, 0, 0.04, h, 0.04, 'metal');
      p.box(STEEL, 0, h - 0.03, 0, w, 0.03, d, 'metal');
      p.top(0x3a3a40, 0, h + 0.003, 0, w - 0.06, d - 0.06);
      for (let i = 0; i < 4; i++) p.bottle(INKS[(i + it.tint) % INKS.length], -0.15 + i * 0.08, h, 0.1, 0.09, 0.022);
      p.box(c2, 0.05, h, -0.08, 0.14, 0.05, 0.06);
      break;
    case 'flash': {
      const nx = Math.max(1, Math.round(w / 0.55)), ny = Math.max(1, Math.round(h / 0.55)), sx = w / nx, sy = h / ny;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = -hw + (i + 0.5) * sx, y = j * sy + 0.04, fw = sx - 0.08, fh = sy - 0.08;
        p.box(INK, x, y, 0, fw, fh, d);
        p.face(CREAM, x, y + 0.03, -hd - 0.003, fw - 0.06, fh - 0.06);
        const cy = y + fh / 2, z = -hd - 0.006, col = p.of(INKS.slice(0, 4), i, j), kind = (i + j * 2 + it.tint) % 3;
        if (kind === 0) {
          p.face(0x3a6a3a, x, cy - fh * 0.36, z, 0.025, fh * 0.3);
          for (const s of [-1, 1]) p.ball(0x3a6a3a, x + s * 0.07, cy - fh * 0.24, z, 0.06, 0.03, 0.004);
          p.ball(INK, x, cy + 0.05, z, 0.13, 0.12, 0.004); p.ball(0xb02a2a, x, cy + 0.05, z - 0.004, 0.11, 0.1, 0.004); p.ball(0x6a1414, x, cy + 0.05, z - 0.008, 0.05, 0.045, 0.004);
        } else if (kind === 1) {
          for (const s of [-1, 1]) p.ball(col, x + s * 0.06, cy + 0.04, z, 0.08, 0.08, 0.004);
          p.face(col, x, cy - 0.08, z - 0.004, 0.14, 0.12);
          p.face(INK, x, cy - fh * 0.38, z - 0.008, 0.03, fh * 0.7); p.face(0xc89a30, x, cy + fh * 0.2, z - 0.01, 0.14, 0.03);
        } else {
          for (const s of [-1, 1]) p.ball(0x2a4a8a, x + s * 0.1, cy + 0.06, z, 0.11, 0.05, 0.004);
          p.ball(INK, x, cy, z - 0.004, 0.05, 0.11, 0.004); p.ball(0xb02a2a, x, cy - 0.02, z - 0.008, 0.03, 0.06, 0.004);
          p.face(INK, x, y + 0.07, z, fw * 0.6, 0.03);
        }
      }
      break;
    }
    case 'screen':
      p.box(c, 0, 0, 0, w, h, d);
      p.box(c2, 0, h - 0.04, 0, w + 0.01, 0.05, d + 0.02, 'wood');
      p.box(shade(c, 0.75), 0, 0, 0, w + 0.01, 0.1, d + 0.02);
      break;
    case 'curtain': {
      for (const s of [-1, 1]) p.box(c2, s * (hw - 0.03), 0, 0, 0.06, h, 0.08, 'wood');
      p.box(c2, 0, h - 0.06, 0, w, 0.06, 0.08, 'wood');
      const n = Math.max(4, Math.round(w / (fine ? 0.16 : 0.5))), s = (w - 0.12) / n;
      for (let i = 0; i < n; i++) p.box(shade(c, i % 2 ? 0.9 : 1), -hw + 0.06 + (i + 0.5) * s, 0.06, i % 2 ? 0.015 : -0.015, s + 0.01, h - 0.14, 0.05, 'fabric');
      break;
    }
    case 'couch':
      p.legs(OAK, w - 0.1, d - 0.2, 0.62, 0.06, 'wood');
      p.soft(c2, 0, 0.62, 0, w, 0.12, d);
      p.soft(WHITE, 0, 0.74, -0.2, w + 0.01, 0.03, d * 0.6);
      p.soft(WHITE, 0, 0.74, hd - 0.25, 0.5, 0.08, 0.3);
      break;
    case 'sideboard':
      p.body(c, w, h, d, OAK);
      p.stack(WHITE, -hw + 0.3, h, 0, 0.36, 0.28, 3);
      p.bottle(0x8a5a2a, 0.1, h, 0.05, 0.16); p.bottle(c2, 0.2, h, 0.08, 0.12);
      p.cyl(CREAM, hw - 0.2, h, 0, 0.05, 0.1); p.ball(lit(0xffb050, 0.9), hw - 0.2, h + 0.13, 0, 0.015, 0.025, 0.015, 'glow');
      break;
    case 'tanbed':
      p.box(shade(WHITE, 0.8), 0, 0, 0, w - 0.3, 0.12, d - 0.4);
      p.soft(WHITE, 0, 0.12, 0, w - 0.05, 0.45, d, 'gloss');
      p.box(c2, 0, 0.3, 0, w - 0.03, 0.08, d - 0.3);
      p.box(lit(0x9a8aff, 0.7), 0, 0.57, 0, w - 0.12, 0.07, d - 0.12, 'glow');
      p.soft(WHITE, 0, 0.64, 0, w - 0.05, 0.22, d - 0.05, 'gloss');
      p.ball(WHITE, 0, 0.84, 0, w * 0.42, 0.2, d * 0.46, 'gloss');
      p.box(c2, 0, 1.0, 0, 0.16, 0.05, d * 0.5);
      p.box(STEEL, -hw + 0.02, 0.72, 0, 0.04, 0.04, 0.5, 'metal');
      break;
    case 'tanbooth':
      p.cyl(WHITE, 0, 0, 0, hw, 0.12, hw, 'gloss', 14);
      p.cyl(WHITE, 0, h - 0.18, 0, hw, 0.18, hw * 0.95, 'gloss', 14);
      p.cyl(shade(WHITE, 0.95), 0, 0.12, 0, hw * 0.96, h - 0.3, hw * 0.96, 'gloss', 14);
      p.cyl(c2, 0, 1.0, 0, hw * 0.97, 0.12, hw * 0.97, 'gloss', 14);
      p.box(lit(0x9a8aff, 0.55), 0, 0.4, -hw * 0.95, 0.16, 1.3, 0.04, 'glow');
      p.box(STEEL, 0.22, 0.9, -hw * 0.92, 0.03, 0.4, 0.05, 'metal');
      break;
    case 'stool':
      p.cyl(INK, 0, 0, 0, 0.2, 0.04); p.cyl(STEEL, 0, 0.04, 0, 0.03, h - 0.12, 0.03, 'metal', 6);
      p.cyl(c2, 0, h - 0.08, 0, 0.19, 0.08, 0.19, 'fabric', 12);
      break;
    case 'sewing': {
      p.table(WHITE, w, h, d, c);
      p.box(c, hw - 0.22, 0.1, 0, 0.38, h - 0.14, d - 0.08);
      p.drawers(c, hw - 0.22, 0.14, -hd + 0.036, 0.32, h - 0.22, 3);
      const x = -0.1;
      p.box(0xe8e4d8, x, h, 0.02, 0.48, 0.06, 0.2, 'gloss');
      p.box(0xe8e4d8, x + 0.17, h + 0.06, 0.02, 0.12, 0.24, 0.16, 'gloss');
      p.box(0xe8e4d8, x, h + 0.24, 0.02, 0.46, 0.1, 0.14, 'gloss');
      p.box(0xe8e4d8, x - 0.18, h + 0.14, 0.02, 0.1, 0.12, 0.14, 'gloss');
      p.face(c2, x, h + 0.27, -0.054, 0.3, 0.03);
      p.box(INK, x + 0.26, h + 0.22, 0.02, 0.04, 0.12, 0.12);
      p.cyl(p.of(POLISH, 1), x + 0.05, h + 0.34, 0.02, 0.025, 0.08, 0.025, 'fabric', 6);
      p.top(p.of(CLOTH, 3), x - 0.2, h + 0.065, -0.05, 0.3, 0.3, 'fabric');
      p.stack(p.of(CLOTH, 5), hw - 0.2, h, 0.05, 0.3, 0.3, 2);
      break;
    }
    case 'cutting':
      p.table(OAK, w, h, d, c);
      p.box(c, 0, 0.2, 0, w - 0.12, 0.03, d - 0.12);
      for (let i = 0; i < 3; i++) p.stack(p.of(CLOTH, i, 2), (i - 1) * w * 0.3, 0.23, 0, w * 0.24, d - 0.3, 3);
      p.top(0x3a6a50, 0, h + 0.003, 0, w - 0.2, d - 0.15);
      p.box(p.of(CLOTH, 4), -w * 0.15, h, 0, w * 0.5, 0.015, d * 0.6, 'fabric');
      p.top(WHITE, -w * 0.2, h + 0.02, 0, 0.4, 0.3);
      p.box(p.of(CLOTH, 6), hw - 0.3, h, 0, 0.14, 0.14, d - 0.15, 'fabric');
      p.top(0xe0c040, 0.2, h + 0.02, -hd + 0.15, 0.9, 0.04);
      break;
    case 'form':
      p.cyl(INK, 0, 0, 0, 0.18, 0.03); p.cyl(OAK, 0, 0.03, 0, 0.02, 0.9, 0.02, 'wood', 6);
      p.cyl(c2, 0, 0.75, 0, 0.22, 0.4, 0.13, 'fabric', 12);
      p.cyl(c2, 0, 1.15, 0, 0.13, 0.22, 0.17, 'fabric', 12);
      p.cyl(CREAM, 0, 1.37, 0, 0.17, 0.1, 0.06, 'fabric', 12);
      p.cyl(OAK, 0, 1.47, 0, 0.04, h - 1.47, 0.03, 'wood', 6);
      break;
    case 'ironing':
      p.rod(STEEL, [-0.4, 0, 0], [0.3, h - 0.04, 0], 0.04); p.rod(STEEL, [0.4, 0, 0.03], [-0.3, h - 0.04, 0.03], 0.04);
      for (const s of [-1, 1]) p.box(STEEL, s * 0.4, 0, 0, 0.04, 0.04, d, 'metal');
      p.soft(c2, 0, h - 0.04, 0, w, 0.04, d);
      p.box(WHITE, hw - 0.25, h, 0, 0.24, 0.08, 0.12, 'gloss'); p.box(INK, hw - 0.25, h + 0.1, 0, 0.16, 0.03, 0.03);
      break;
    case 'bolts': {
      const { ys, step } = p.shelves(c, w, h, d, 4, 0.12);
      ys.forEach((y, j) => {
        const n = fine ? Math.floor((w - 0.1) / 0.11) : 4, s = (w - 0.1) / n;
        for (let i = 0; i < n; i++) p.box(p.of([...CLOTH, ...POLISH.slice(0, 6)], Math.floor(i / 2), j), ((i + 0.5) / n - 0.5) * (w - 0.1), y, 0, s - 0.01, step - 0.06, d - 0.12, 'fabric');
      });
      break;
    }
    case 'threads': {
      p.body(c, w, 0.8, d, OAK);
      p.box(OAK, 0, 0.8, hd - 0.015, w, h - 0.8, 0.03, 'wood');
      const n = fine ? Math.floor(w / 0.12) : 5;
      for (let j = 0; j < 6; j++) for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (w - 0.1), y = 0.95 + j * ((h - 1.05) / 6), col = [...POLISH, ...INKS, ...CLOTH][(i + j * 3) % 23];
        if (fine) p.cyl(col, x, y, hd - 0.08, 0.04, 0.11, 0.03, 'fabric', 6); else p.box(col, x, y, hd - 0.08, 0.2, 0.11, 0.06);
      }
      break;
    }
    case 'bench':
      p.workbench(c, w, h, d, 0.92);
      p.box(0x3a5a7a, -hw + 0.25, 0.92, -hd + 0.12, 0.16, 0.14, 0.2, 'metal');
      p.box(0x6a6e74, 0.1, 0.92, 0, 0.4, 0.22, 0.3, 'metal'); p.cyl(STEEL, 0.1, 1.14, 0, 0.08, 0.1, 0.08, 'metal');
      p.box(0xb03a2a, hw - 0.35, 0.92, 0.1, 0.45, 0.2, 0.22);
      break;
    case 'techbench':
      p.workbench(c, w, h, d, 0.85);
      p.top(0x3a6a8a, -0.1, 0.853, -0.08, 0.8, 0.45);
      p.monitor(-hw + 0.4, 0.85, hd - 0.2, 0.55, 0.34);
      p.box(0x3a3e44, hw - 0.35, 0.85, hd - 0.22, 0.4, 0.22, 0.28); p.face(lit(0x60d080, 0.5), hw - 0.4, 0.9, hd - 0.364, 0.2, 0.12, 'glow');
      p.box(0x2a7a4a, -0.1, 0.855, -0.1, 0.3, 0.015, 0.22); p.box(INK, 0.15, 0.855, -0.15, 0.08, 0.015, 0.15);
      p.box(INK, hw - 0.2, 0.85, -0.12, 0.18, 0.4, 0.3);
      break;
    case 'sets': {
      const { ys, step } = p.shelves(c, w, h, d, 3, 0.15, false);
      ys.forEach((y, j) => {
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * (w / 3), q = p.r(i, j);
          if (q < 0.4) { p.box(INK, x, y, 0, w / 3 - 0.1, step - 0.1, 0.06); p.face(0x30363e, x, y + 0.04, -0.034, w / 3 - 0.16, step - 0.18, 'gloss'); p.box(INK, x, y, 0.15, w / 3 - 0.2, step - 0.15, 0.06); }
          else if (q < 0.7) { p.box(0x40444a, x, y, 0, 0.45, 0.14, 0.35); p.box(0x8a8e94, x, y + 0.14, 0, 0.42, 0.12, 0.32, 'metal'); }
          else { p.box(0x24262a, x - 0.1, y, 0, 0.2, step - 0.12, 0.42); p.box(0xb89060, x + 0.15, y, 0, 0.24, 0.25, 0.35); }
          p.face(0xf0e0a0, x, y + 0.05, -hd + 0.06, 0.08, 0.05);
        }
      });
      break;
    }
    case 'jewel':
      for (const s of [-1, 1]) { p.box(c, s * (hw - 0.16), 0, 0, 0.32, h - 0.05, d - 0.04, 'wood'); p.drawers(c, s * (hw - 0.16), 0.1, -hd + 0.016, 0.26, h - 0.2, 5); }
      p.box(OAK, 0, h - 0.05, 0, w, 0.05, d, 'wood');
      p.box(c, 0, h, hd - 0.02, w, 0.18, 0.04, 'wood');
      p.box(OAK, 0, h - 0.06, -hd - 0.06, 0.08, 0.04, 0.14, 'wood');
      p.box(0x5a5e64, 0.3, h, 0.1, 0.2, 0.12, 0.15, 'metal');
      p.box(0x2a3040, -0.3, h, 0, 0.25, 0.02, 0.2); p.top(0xd8aa48, -0.3, h + 0.024, 0, 0.08, 0.08);
      p.lamp(0.05, h, hd - 0.1, -0.1);
      break;
    case 'shoes': {
      const { ys } = p.shelves(c, w, h, d, 5, 0.12), L = [0x5a3420, 0x24201e, 0x8a5a30, 0x7a2a24, 0xc8b8a0];
      ys.forEach((y, j) => {
        const n = fine ? Math.floor(w / 0.32) : 3;
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * (w - 0.1), col = p.of(L, i, j), tall = p.r(i, j + 9) < 0.25;
          if (!fine) { p.box(col, x, y, 0, 0.4, 0.12, 0.26); continue; }
          for (const s of [-1, 1]) { p.box(col, x + s * 0.06, y, -0.02, 0.09, 0.07, 0.26); p.box(col, x + s * 0.06, y + 0.07, 0.06, 0.09, tall ? 0.2 : 0.05, 0.1); }
        }
      });
      break;
    }
    case 'finisher':
      p.box(c, 0, 0, 0, w, 0.85, d - 0.1);
      p.box(shade(c, 1.2), 0, 0.85, 0.05, w, 0.2, d - 0.2, 'metal');
      p.box(STEEL, 0, 1.12, -0.05, w - 0.1, 0.05, 0.05, 'metal');
      for (let i = 0; i < 4; i++) p.ball(i % 2 ? CREAM : 0x6a4a30, -hw + 0.2 + i * ((w - 0.4) / 3), 1.14, -0.05, 0.06, 0.14, 0.14);
      p.box(c, 0, 1.05, hd - 0.1, w, h - 1.05, 0.15);
      break;
    case 'mower':
      p.soft(c2, 0, 0.1, -0.25, w - 0.1, 0.18, 0.6, 'gloss');
      p.box(INK, 0, 0.28, -0.25, 0.28, 0.2, 0.28);
      for (const i of [-1, 1]) for (const j of [-0.5, 0]) p.box(INK, i * (hw - 0.04), 0, j, 0.07, 0.2, 0.2);
      p.box(0x4a4a44, 0, 0.2, 0.2, 0.4, 0.25, 0.4, 'fabric');
      for (const s of [-1, 1]) p.rod(INK, [s * 0.22, 0.25, 0], [s * 0.22, h, hd - 0.03], 0.03);
      p.box(INK, 0, h - 0.03, hd - 0.03, 0.46, 0.03, 0.03);
      break;
    case 'press':
      p.box(0xd8d8d4, -0.1, 0, 0, w * 0.6, h - 0.2, d);
      p.box(0x4a4e54, -0.1, h - 0.2, 0, w * 0.6, 0.12, d);
      p.drawers(0xd8d8d4, -0.1, 0.1, -hd - 0.004, w * 0.5, 0.6, 3);
      p.face(c2, -0.1, h - 0.4, -hd - 0.004, w * 0.6, 0.06);
      for (const s of [-1, 1]) p.box(0xc8c8c4, s * (hw - w * 0.1) - (s > 0 ? 0.05 : -0.02), 0, 0, w * 0.18, 0.85, d - 0.15);
      p.box(WHITE, hw - w * 0.1 - 0.05, 0.85, 0, w * 0.14, 0.12, 0.4);
      p.box(INK, 0.2, h - 0.08, -hd + 0.15, 0.3, 0.2, 0.04); p.face(lit(0x7aa8d0, 0.5), 0.2, h - 0.06, -hd + 0.126, 0.26, 0.16, 'glow');
      break;
    case 'carousel':
      p.cyl(INK, 0, 0, 0, 0.4, 0.06); p.cyl(c, 0, 0.06, 0, 0.08, 1.0, 0.08, 'metal');
      p.cyl(STEEL, 0, 0.85, 0, 0.16, 0.15, 0.16, 'metal');
      for (let i = 0; i < 4; i++) {
        m.place(0, 0, 0, (i * Math.PI) / 2 + Math.PI / 4);
        p.box(STEEL, 0, 0.88, -0.45, 0.05, 0.05, 0.8, 'metal');
        p.box(WHITE, 0, 0.93, -0.8, 0.4, 0.03, 0.5);
        p.top(p.of(CLOTH, i), 0, 0.965, -0.8, 0.38, 0.48);
        p.box(0xc8a050, 0, 1.05, -0.8, 0.48, 0.04, 0.58);
        p.top(p.of(INKS, i, 3), 0, 1.095, -0.8, 0.38, 0.48);
      }
      m.place();
      break;
    case 'floral':
      p.table(OAK, w, h, d, c);
      p.box(c, 0, 0.2, 0, w - 0.12, 0.03, d - 0.12);
      for (let i = 0; i < 3; i++) p.cyl(0x3a5a3a, (i - 1) * 0.5, 0.23, 0, 0.14, 0.35, 0.17);
      for (let i = 0; i < 6; i++) p.bouquet(((i + 0.5) / 6 - 0.5) * (w - 0.1), h, i % 2 ? 0.18 : -0.18, i, 1.15);
      break;
    case 'craft':
      p.table(OAK, w, h, d, c);
      p.box(c, 0, 0.2, 0, w - 0.12, 0.03, d - 0.12);
      p.box(0xb89060, -0.4, 0.23, 0, 0.5, 0.3, 0.5); p.box(c2, 0.4, 0.23, 0, 0.5, 0.25, 0.45);
      for (let i = 0; i < 6; i++) {
        const x = ((i % 3) - 1) * 0.5, z = i < 3 ? -0.18 : 0.18, col = p.of([0xc8704a, 0x5a8a8a, 0xe0d4b8, 0xd8aa48, 0x8a9a5a], i);
        if (i % 2) p.cyl(col, x, h, z, 0.07, 0.14, 0.12); else p.cyl(col, x, h, z, 0.06, 0.2, 0.05);
      }
      break;
    case 'paper':
      p.table(0xd8d4cc, w, h, d, c);
      p.box(c, 0, 0.2, 0, w - 0.12, 0.03, d - 0.12);
      for (let i = 0; i < 3; i++) p.box(0xc8b090, (i - 1) * 0.55, 0.23, 0, 0.45, 0.28, 0.4);
      for (let i = 0; i < 4; i++) {
        const x = -0.6 + i * 0.4, t = 0.05 + p.r(i) * 0.15;
        p.box(WHITE, x, h, -0.15, 0.3, t, 0.4);
        if (i % 2) p.top(p.of(INKS, i), x, h + t + 0.003, -0.15, 0.22, 0.3);
      }
      p.box(0x4a4e54, 0.3, h, 0.25, 0.6, 0.06, 0.3);
      break;
    case 'blooms':
      for (let j = 0; j < 3; j++) {
        const y = 0.25 + j * 0.3, z = -hd + (j + 0.5) * (d / 3), n = Math.max(2, Math.floor(w / 0.32));
        p.box(c, 0, 0, z, w, y, d / 3, 'wood');
        for (let i = 0; i < n; i++) p.bouquet(((i + 0.5) / n - 0.5) * w, y, z, i + j * 11, 1.2, 0x8a9298);
      }
      break;
    case 'bloomwall': {
      const { ys, step } = p.shelves(c, w, h, d, 3, 0.2);
      p.face(lit(0xd8e8e0, 0.4), 0, 0.2, hd - 0.03, w - 0.1, h - 0.25, 'glow');
      ys.forEach((y, j) => { const n = Math.max(2, Math.floor(w / 0.3)); for (let i = 0; i < n; i++) p.bouquet(((i + 0.5) / n - 0.5) * (w - 0.1), y, -0.05, i + j * 7, Math.min(1.15, step / 0.48)); });
      p.box(c, 0, h - 0.15, -hd + 0.03, w, 0.15, 0.06);
      break;
    }
    case 'rack': {
      for (const s of [-1, 1]) { p.box(INK, s * (hw - 0.03), 0, 0, 0.04, h, 0.04, 'metal'); p.box(INK, s * (hw - 0.03), 0, 0, 0.05, 0.04, d, 'metal'); }
      p.box(INK, 0, h - 0.04, 0, w, 0.03, 0.03, 'metal');
      const n = fine ? Math.floor(w / 0.1) : 4, s = (w - 0.12) / n, pal = [...CLOTH, 0xc88a98, 0x8aa0b8];
      for (let i = 0; i < n; i++) { const L = 0.65 + p.r(Math.floor(i / 4), 2) * 0.4; p.box(p.of(pal, Math.floor(i / 3)), ((i + 0.5) / n - 0.5) * (w - 0.12), h - 0.08 - L, 0, s * 0.7, L, d - 0.12, 'fabric'); }
      break;
    }
    case 'rounder':
      p.cyl(INK, 0, 0, 0, 0.35, 0.04); p.cyl(INK, 0, 0, 0, 0.03, h, 0.03, 'metal', 6);
      for (let i = 0; i < 12; i++) {
        m.place(0, 0, 0, (i * Math.PI) / 6);
        p.box(p.of(CLOTH, Math.floor(i / 3), 8), 0, h - 0.85, -hw + 0.25, 0.1, 0.8, 0.45, 'fabric');
        p.box(INK, 0, h - 0.05, -hw + 0.25, 0.28, 0.03, 0.03, 'metal');
      }
      m.place();
      break;
    case 'fitting':
      for (const s of [-1, 1]) p.box(c, s * (hw - 0.03), 0, 0, 0.06, h, d);
      p.box(c, 0, 0, hd - 0.03, w, h, 0.06);
      p.box(c, 0, h - 0.2, -hd + 0.03, w, 0.2, 0.06);
      for (let i = 0; i < 6; i++) p.box(shade(c2, i % 2 ? 0.88 : 1), ((i + 0.5) / 6 - 0.5) * (w - 0.12), 0.25, -hd + 0.08 + (i % 2) * 0.03, (w - 0.12) / 6 + 0.01, h - 0.45, 0.05, 'fabric');
      break;
    case 'tanks': {
      const { ys, step } = p.shelves(INK, w, h, d, 2, 0.5);
      ys.forEach((y, j) => {
        for (const s of [-1, 1]) {
          const x = (s * w) / 4.2, tw = w / 2 - 0.15, th = step - 0.12;
          p.box(lit(j ? 0x3a9ac8 : 0x3aa8a0, 0.55), x, y, 0, tw, th, d - 0.12, 'glow');
          p.box(INK, x, y + th, 0, tw + 0.02, 0.04, d - 0.1);
          p.face(0xc8b890, x, y, -hd + 0.055, tw, 0.06);
          if (fine) for (let i = 0; i < 5; i++) p.face(p.of([0xf08a20, 0xf0d040, 0xe04a3a, 0x2a3a8a], i, j + s), x + (p.r(i, j + s) - 0.5) * (tw - 0.2), y + 0.12 + p.r(i, 7 + j) * (th - 0.22), -hd + 0.05, 0.08, 0.04);
          p.face(0x3a8a3a, x - tw / 3, y + 0.06, -hd + 0.052, 0.06, th * 0.5);
        }
      });
      break;
    }
    case 'pets':
      p.gondola(c, w, h, d, 3, (row, W, y, z, D, room) => {
        const n = fine ? Math.floor(W / 0.3) : 3, s = W / n;
        for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * W, col = p.of([0x8a3a2a, 0x3a6a3a, 0x2a4a8a, 0xd8a030, 0x6a3a7a], Math.floor(i / 2), row), H = room * (row % 3 ? 0.6 : 0.85); p.box(col, x, y, z, s - 0.04, H, D * 0.7); p.face(CREAM, x, y + H * 0.3, z - D * 0.35 - 0.004, s * 0.5, H * 0.35); }
      });
      break;
    case 'books': p.gondola(c, w, h, d, 4, (row, W, y, z, D, room) => p.books(row, W, y, z, D, room)); break;
    case 'bookwall': { const { ys, step } = p.shelves(c, w, h, d, 6); ys.forEach((y, i) => p.books(i, w - 0.1, y, 0, d - 0.12, step)); break; }
    case 'meds': case 'medwall': case 'care': case 'carewall': {
      const two = what === 'meds' || what === 'care', beauty = what === 'care' || what === 'carewall', frame = 0xececea, rows = Math.max(3, Math.round(h / 0.36)), step = (h - 0.17) / rows;
      const bands = beauty ? [0xd87090, 0x8a50a0, 0xe8b080, 0x60a8a8, 0x3a3038, 0xe89ab0] : [0x2a6ab8, 0xd03a30, 0x3a9a5a, 0xe88a20, 0x7a4aa0, 0x20a0b0];
      p.box(shade(frame, 0.8), 0, 0, 0, w, 0.12, d);
      p.box(0x9a9ea4, 0, 0.12, two ? 0 : hd - 0.03, w, h - 0.12, 0.05);
      p.box(frame, 0, h - 0.05, 0, w, 0.05, d);
      for (const e of [-1, 1]) p.box(c, e * (hw - 0.03), 0.12, 0, 0.06, h - 0.17, d);
      if (!two) p.box(c, 0, h, hd - 0.15, w, 0.28, 0.08);
      const W = w - 0.14, n = Math.max(2, Math.round(W / (fine ? 0.24 : 0.9))), s = W / n, D = Math.min(0.3, (two ? hd : d) - 0.14), z = -hd + 0.05 + D / 2;
      for (const q of two ? [0, 1] : [0]) {
        m.place(0, 0, 0, q * Math.PI);
        for (let j = 0; j < rows; j++) {
          const y = 0.12 + j * step, row = j + q * 5;
          if (j) p.box(frame, 0, y - 0.025, two ? -hd / 2 : 0, W, 0.025, (two ? hd : d) - 0.04);
          for (let i = 0; i < n; i++) {
            const x = ((i + 0.5) / n - 0.5) * W, col = p.of(bands, Math.floor(i / 2), row), H = (step - 0.07) * (0.7 + 0.3 * p.r(Math.floor(i / 2), row + 3)), fz = z - D / 2 - 0.004;
            if (beauty) {
              p.box(col, x, y, z, s - 0.05, H * 0.8, D);
              p.face(WHITE, x, y + H * 0.2, fz, s * 0.55, H * 0.3);
              p.box(0x2a2a30, x, y + H * 0.8, z, s - 0.12, H * 0.2, D * 0.6);
            } else {
              p.box(0xf6f6f2, x, y, z, s - 0.03, H, D);
              p.face(col, x, y + H * 0.45, fz, s - 0.03, H * 0.35);
              if (fine) p.face(col, x, y + H * 0.15, fz, s * 0.5, H * 0.12);
            }
          }
        }
      }
      m.place();
      break;
    }
    case 'host':
      p.box(c, 0, 0, 0, w - 0.1, h - 0.08, d - 0.1, 'wood');
      p.box(shade(c, 0.7), 0, h - 0.08, 0, w, 0.06, d, 'wood');
      p.face(c2, 0, 0.3, -hd + 0.046, w - 0.3, h - 0.6);
      p.box(WHITE, 0, h - 0.02, 0, 0.3, 0.02, 0.22);
      break;
    default: { const never: never = what; return never; }
  }
  M.add(m);
  return true;
}
