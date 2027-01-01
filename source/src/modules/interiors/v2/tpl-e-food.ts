import { shade } from '../mesher.ts';
import { CREAM, DARK, DEEP, IRON, KRAFT, OAK, STEEL, WALNUT, WHITE, type Pen } from './tpl-e-pen.ts';

const FLAVOURS = [0xf09ab4, 0x6a3e26, 0xf4e6c0, 0x9ad8b0, 0xf0c060, 0xb898d8, 0x8a5a3a, 0xf4f0e8, 0x7ab8e8, 0xe8705a];
const SALSA = [0xc8321e, 0x7aa83a, 0xe8a030, 0x5a2e1c, 0x8ab04a, 0xe8d8b0, 0x3a2418, 0xd86a2a];
const GREENS = [0x5a9a3a, 0xc83a24, 0xe8b030, 0x8a3a6a, 0xe8dcc0, 0x6a8a3a, 0xd88a6a, 0xe07a2a];
const CURRY = [0xd86a1a, 0xe0a020, 0x4a7a2a, 0xa83a1a, 0xc88a3a, 0xeee6d0];
const LABELS = [0xc0302a, 0x2e7a3a, 0xe0a020, 0x2a5aa0, 0xd86a20, 0x7a2a4a];
const PRODUCE = [0xc8321e, 0x5a9a3a, 0xe88a20, 0xe8c830, 0x8a3a5a, 0xb08a50];
const JUICE = [0xe8507a, 0xf0a020, 0x7ac040, 0x8a4ab0, 0xf06a30];
const TEA = [0xc8a07a, 0xe8a0b0, 0xa8c880, 0xb8a0d0, 0xe8b060];
const CRUST = 0xc8883a, DOUGH = 0xecd8a8, TORTILLA = 0xe8cc90, MEAT = 0x7a3e22, RAW = 0xb83a34, SALMON = 0xf0845a, TUNA = 0xc02a3a, RICE = 0xf2eee2, FRY = 0xe8b040, BAMBOO = 0xc8a060, PINK = 0xe88aa8;

type Draw = (p: Pen, w: number, h: number, d: number) => void;
const each = (n: number, span: number, f: (x: number, i: number) => void) => { for (let i = 0; i < n; i++) f(((i + 0.5) / n - 0.5) * span, i); };

function cone(p: Pen, x: number, y: number, z: number, c: number, k = 1) {
  p.cyl(0xc88a40, x, y, z, 0.008 * k, 0.12 * k, 0.04 * k, 'paint', 8);
  p.ball(c, x, y + 0.14 * k, z, 0.048 * k, 0.045 * k, 0.048 * k);
}
function tub(p: Pen, x: number, y: number, z: number, c: number, r = 0.13, h = 0.32) {
  p.cyl(0xb08858, x, y, z, r, h, r, 'paint', 10);
  p.cyl(c, x, y + h * 0.3, z, r + 0.004, h * 0.4, r + 0.004, 'paint', 10);
  p.cyl(c, x, y + h, z, r + 0.008, 0.03, r + 0.008, 'gloss', 10);
}
function cake(p: Pen, x: number, y: number, z: number, c: number, r = 0.14) {
  p.cyl(WHITE, x, y, z, r + 0.03, 0.015, r + 0.03, 'gloss', 12);
  p.cyl(c, x, y + 0.015, z, r, 0.11, r, 'paint', 12);
  p.cyl(0xf8f0e4, x, y + 0.125, z, r, 0.015, r * 0.95, 'paint', 12);
  if (p.fine) for (let i = 0; i < 6; i++) { const a = i * 1.047; p.ball(0xc8202a, x + Math.cos(a) * r * 0.7, y + 0.15, z + Math.sin(a) * r * 0.7, 0.02, 0.02, 0.02, 'gloss', 6); }
}
function donut(p: Pen, x: number, y: number, z: number, c: number) {
  p.cyl(CRUST, x, y, z, 0.05, 0.03, 0.05, 'paint', 8);
  p.cyl(c, x, y + 0.03, z, 0.048, 0.012, 0.04, 'gloss', 8);
  if (p.fine) p.cyl(shade(CRUST, 0.5), x, y + 0.042, z, 0.016, 0.003, 0.016, 'paint', 6);
}
function loaf(p: Pen, x: number, y: number, z: number, l = 0.16) { p.ball(CRUST, x, y + 0.04, z, l, 0.055, 0.065); }
function pizza(p: Pen, x: number, y: number, z: number, r = 0.2) {
  p.cyl(CRUST, x, y, z, r, 0.025, r, 'paint', 14);
  p.cyl(0xe8b850, x, y + 0.025, z, r * 0.86, 0.006, r * 0.86, 'paint', 14);
  if (p.fine) for (let i = 0; i < 7; i++) { const a = i * 2.4, q = i ? r * 0.55 : 0; p.cyl(0xa82818, x + Math.cos(a) * q, y + 0.031, z + Math.sin(a) * q, 0.03, 0.005, 0.03, 'paint', 6); }
}
function pizzaBoxes(p: Pen, x: number, y: number, z: number, n: number, s = 0.4) {
  p.box(0xd8c8a8, x, y, z, s, n * 0.05, s);
  for (let i = 0; i < n; i += p.fine ? 1 : 3) p.face(0xb8302a, x, y + i * 0.05 + 0.015, z - s / 2 - 0.003, s, 0.02);
  p.cyl(0xb8302a, x, y + n * 0.05, z, s * 0.25, 0.003, s * 0.25, 'paint', 10);
}
function tortillas(p: Pen, x: number, y: number, z: number, h = 0.1) { p.plates(x, y, z, h, TORTILLA, 0.11); }
function taco(p: Pen, x: number, y: number, z: number) {
  p.soft(TORTILLA, x, y, z, 0.05, 0.07, 0.14, 0.02);
  p.box(MEAT, x, y + 0.06, z, 0.035, 0.02, 0.12);
  p.box(0x6aa83a, x, y + 0.08, z, 0.03, 0.012, 0.1);
}
function burger(p: Pen, x: number, y: number, z: number) {
  p.cyl(CRUST, x, y, z, 0.055, 0.02, 0.055);
  p.cyl(0x4a2a18, x, y + 0.02, z, 0.058, 0.02, 0.058);
  p.cyl(0x6aa83a, x, y + 0.04, z, 0.062, 0.01, 0.062);
  p.ball(CRUST, x, y + 0.05, z, 0.058, 0.035, 0.058);
}
function fries(p: Pen, x: number, y: number, z: number) {
  p.box(0xc82820, x, y, z, 0.09, 0.1, 0.05);
  p.box(FRY, x, y + 0.1, z, 0.08, 0.04, 0.04);
}
function bucket(p: Pen, x: number, y: number, z: number, k = 1) {
  p.cyl(WHITE, x, y, z, 0.08 * k, 0.18 * k, 0.11 * k, 'paint', 10);
  p.cyl(0xc8202a, x, y + 0.05 * k, z, 0.092 * k, 0.08 * k, 0.105 * k, 'paint', 10);
  p.ball(0xc07a28, x, y + 0.18 * k, z, 0.1 * k, 0.04 * k, 0.1 * k);
}
function steamer(p: Pen, x: number, y: number, z: number, n: number, r = 0.15) {
  p.cyl(BAMBOO, x, y, z, r, n * 0.08, r, 'paint', 12);
  for (let i = 1; i < n; i++) p.cyl(shade(BAMBOO, 0.7), x, y + i * 0.08, z, r + 0.004, 0.012, r + 0.004, 'paint', 12);
  p.cyl(shade(BAMBOO, 1.1), x, y + n * 0.08, z, r + 0.005, 0.04, r * 0.6, 'paint', 12);
}
function ramen(p: Pen, x: number, y: number, z: number) {
  p.bowl(0xa82a20, 0xd8a860, x, y, z, 0.12, 0.1);
  if (p.fine) { p.cyl(0xe8c8a0, x - 0.03, y + 0.105, z, 0.04, 0.01, 0.04); p.cyl(0xf0e0a0, x + 0.04, y + 0.105, z + 0.02, 0.025, 0.012, 0.025); p.box(0x2a3a28, x + 0.02, y + 0.1, z + 0.07, 0.07, 0.06, 0.01); }
}
function roll(p: Pen, x: number, y: number, z: number, c: number) {
  for (let i = 0; i < (p.fine ? 5 : 1); i++) {
    if (!p.fine) { p.box(0x2a3028, x, y, z, 0.28, 0.05, 0.05); break; }
    const q = x + (i - 2) * 0.058;
    p.cyl(0x26302a, q, y, z, 0.026, 0.04, 0.026, 'paint', 8);
    p.cyl(RICE, q, y + 0.04, z, 0.023, 0.004, 0.023, 'paint', 8);
    p.cyl(c, q, y + 0.044, z, 0.011, 0.004, 0.011, 'paint', 6);
  }
}
function sub(p: Pen, x: number, y: number, z: number) {
  p.ball(CRUST, x, y + 0.02, z, 0.17, 0.025, 0.05);
  p.box(0x6aa83a, x, y + 0.035, z, 0.3, 0.015, 0.1);
  p.box(0xd88a80, x, y + 0.05, z, 0.28, 0.012, 0.09);
  p.ball(CRUST, x, y + 0.07, z, 0.17, 0.035, 0.05);
}
function boba(p: Pen, x: number, y: number, z: number, c: number) {
  p.cyl(0x2a1a14, x, y, z, 0.035, 0.05, 0.04, 'gloss', 8);
  p.cyl(c, x, y + 0.05, z, 0.04, 0.11, 0.05, 'gloss', 8);
  if (p.fine) p.box(0xe84a7a, x, y + 0.16, z, 0.014, 0.08, 0.014);
}
function blender(p: Pen, x: number, y: number, z: number, c: number) {
  p.box(IRON, x, y, z, 0.18, 0.16, 0.2, 'gloss');
  p.cyl(c, x, y + 0.16, z, 0.06, 0.22, 0.08, 'gloss', 8);
  p.cyl(IRON, x, y + 0.38, z, 0.085, 0.03, 0.085, 'gloss', 8);
}
function urn(p: Pen, x: number, y: number, z: number, band: number, r = 0.15, h = 0.42) {
  p.cyl(STEEL, x, y, z, r, h, r, 'metal', 12);
  p.cyl(band, x, y + h * 0.45, z, r + 0.004, h * 0.3, r + 0.004, 'gloss', 12);
  p.cyl(IRON, x, y + h, z, r, 0.05, r * 0.5, 'gloss', 12);
  p.box(IRON, x, y + 0.08, z - r - 0.03, 0.03, 0.05, 0.07);
}
function tray(p: Pen, x: number, y: number, z: number, w = 0.6, d = 0.42) { p.steel(x, y, z, w, 0.015, d); }
function grid(nx: number, nz: number, w: number, d: number, f: (x: number, z: number, i: number) => void) {
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) f(((i + 0.5) / nx - 0.5) * w, ((j + 0.5) / nz - 0.5) * d, i * nz + j);
}

 
const makeLine = (fills: number[], front: (p: Pen, w: number) => void, body?: number): Draw => (p, w, _h, d) => {
  p.base(w, d, 0.88, undefined, body);
  p.steel(0, 0.88, d / 2 - 0.2, w, 0.12, 0.4);
  const n = Math.floor(w / 0.2);
  each(n, w - 0.08, (x, i) => { for (const [j, z] of [[0, d / 2 - 0.29], [1, d / 2 - 0.11]]) p.box(fills[(i + j * 3 + p.seed) % fills.length], x, 1.0, z, (w - 0.08) / n - 0.03, 0.025, 0.15); });
  p.steel(0, 1.0, d / 2 - 0.01, w, 0.12, 0.02, DARK);
  p.box(0xe8e4d8, 0, 0.88, -d / 2 + 0.19, w - 0.1, 0.015, 0.34);
  front(p, w);
};
const steamLine = (fills: number[]): Draw => (p, w, _h, d) => {
  p.base(w, d, 0.9);
  const n = Math.floor(w / 0.34);
  each(n, w - 0.06, (x, i) => p.pan(fills[(i + p.seed) % fills.length], x, 0.9, -0.04, (w - 0.06) / n - 0.02, d - 0.3, 0.05));
  p.steel(0, 0.9, d / 2 - 0.04, w, 0.2, 0.06, DARK);
};
const flatTop = (food: (p: Pen, x: number, z: number, i: number) => void): Draw => (p, w, h, d) => {
  p.base(w, d, 0.88, 2);
  p.steel(0, 0.88, d / 2 - 0.05, w, h - 0.88, 0.1, DARK);
  p.box(IRON, 0, 0.88, -0.03, w - 0.08, 0.04, d - 0.2, 'gloss');
  for (const s of [-1, 1]) p.steel(s * (w / 2 - 0.03), 0.88, 0, 0.02, 0.12, d - 0.2, DARK);
  grid(Math.floor(w / 0.22), 2, w - 0.2, d - 0.32, (x, z, i) => { if ((i + p.seed) % 5) food(p, x, z - 0.03, i); });
};
const potRange = (fills: number[]): Draw => (p, w, h, d) => {
  p.base(w, d, 0.85, 2);
  p.box(IRON, 0, 0.85, 0, w - 0.06, 0.03, d - 0.1);
  p.steel(0, 0.85, d / 2 - 0.04, w, h - 0.85, 0.06, DARK);
  each(2, w, (x, i) => { p.pot(x, 0.88, 0.05, 0.19, 0.3, fills[(i + p.seed) % fills.length]); p.face(0xe86a20, x, 0.85, -0.145, 0.2, 0.03, 'glow'); });
};
const rack = (p: Pen, w: number, h: number, d: number, rows: number, fill: (y: number, s: number) => void, c = DARK) => {
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.steel(i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02), 0.03, h, 0.03, c);
  for (let s = 0; s < rows; s++) {
    const y = 0.12 + s * ((h - 0.5) / (rows - 1));
    p.steel(0, y, 0, w, 0.03, d, c);
    fill(y + 0.03, s);
  }
};

type Goods = (p: Pen, x: number, y: number, i: number) => void;
const G: Record<string, Goods> = {
  cans: (p, x, y, i) => { const c = p.of(LABELS, i); each(3, 0.5, (o) => p.can(c, x + o, y, -0.12)); if (p.fine) each(2, 0.34, (o) => p.can(c, x + o, y + 0.18, -0.1)); },
  oil: (p, x, y, i) => each(3, 0.5, (o, k) => p.jug(k === 1 ? 0x8a8a2a : p.of([0xd8b030, 0xc8a040, 0xa8a040], i), x + o, y, -0.1, 0x2e7a3a)),
  sauce: (p, x, y, i) => each(5, 0.5, (o, k) => p.bottle(p.of([0xb02a1a, 0x3a1a10, 0xe0b020, 0x6a7a2a], i, k >> 1), x + o, y, -0.14, 0.3)),
  jars: (p, x, y, i) => each(3, 0.5, (o, k) => p.jar(p.of([0xe0c060, 0xc8a070, 0xa85a2a, 0xe8e0c8, 0x6a8a3a], i, k), x + o, y, -0.1, 0.075, 0.24)),
  veg: (p, x, y, i) => p.crate(p.of(PRODUCE, i), x, y, -0.05),
  sacks: (p, x, y, i) => { const b = p.of(LABELS, i); p.sack(0xd8c8a0, b, x, y, 0, 0.52, 0.14); p.sack(0xcbb890, b, x, y + 0.14, 0, 0.5, 0.13); },
  pots: (p, x, y) => p.pot(x, y, -0.05, 0.17, 0.26),
  plates: (p, x, y) => { p.plates(x - 0.13, y, -0.08, 0.2, WHITE, 0.12); p.plates(x + 0.14, y, -0.08, 0.14, WHITE, 0.12); },
  carton: (p, x, y, i) => { p.box(KRAFT, x, y, 0, 0.46, 0.28, 0.4); p.face(p.of(LABELS, i), x, y + 0.08, -0.203, 0.3, 0.12); p.face(CREAM, x, y + 0.12, -0.206, 0.2, 0.04); },
  tubs: (p, x, y, i) => { tub(p, x - 0.14, y, -0.08, FLAVOURS[(i * 3 + p.seed) % 10], 0.12, 0.3); tub(p, x + 0.14, y, -0.08, FLAVOURS[(i * 3 + 1 + p.seed) % 10], 0.12, 0.3); },
  cones: (p, x, y) => each(4, 0.5, (o) => { p.cyl(0xc88a40, x + o, y, -0.1, 0.02, 0.12, 0.05); p.cyl(0xb87a34, x + o, y + 0.12, -0.1, 0.05, 0.16, 0.05); }),
  sprinkles: (p, x, y, i) => each(3, 0.5, (o, k) => p.jar(FLAVOURS[(i + k * 4) % 10], x + o, y, -0.1, 0.07, 0.22, PINK)),
  cups: (p, x, y, i) => each(4, 0.5, (o) => p.cyl(p.of([PINK, 0x8ac8c0, WHITE, 0xf0c060], i), x + o, y, -0.1, 0.04, 0.3, 0.05, 'gloss', 8)),
  coffee: (p, x, y, i) => each(3, 0.5, (o) => { p.soft(0x5a3a26, x + o, y, -0.1, 0.13, 0.24, 0.1, 0.02); p.face(p.of([0xd8b060, 0xc84a3a, 0x4a8a6a], i), x + o, y + 0.08, -0.153, 0.09, 0.09); }),
  syrup: (p, x, y, i) => each(5, 0.5, (o, k) => p.bottle(p.of([0xa8601a, 0xc83a4a, 0xe8c070, 0x4a2a18], i, k), x + o, y, -0.12, 0.32, IRON, 0.038)),
  boxes: (p, x, y) => pizzaBoxes(p, x, y, -0.04, 6, 0.42),
  bread: (p, x, y) => { loaf(p, x, y, -0.14); loaf(p, x, y, 0); if (p.fine) loaf(p, x, y + 0.08, -0.07); },
  tortillas: (p, x, y) => { tortillas(p, x - 0.13, y, -0.1, 0.22); tortillas(p, x + 0.13, y, -0.1, 0.16); },
  soy: (p, x, y) => each(3, 0.5, (o, k) => p.jug(k === 1 ? 0xc84a1a : 0x3a1a10, x + o, y, -0.1, 0xe0b020)),
  bowls: (p, x, y) => { for (const o of [-0.13, 0.13]) for (let k = 0; k < 3; k++) p.bowl(k % 2 ? WHITE : 0x2a4a8a, WHITE, x + o, y + k * 0.06, -0.08); },
  steamers: (p, x, y) => steamer(p, x, y, -0.06, 3, 0.17),
  spice: (p, x, y, i) => each(4, 0.5, (o, k) => p.jar(CURRY[(i + k) % 5], x + o, y, -0.12, 0.055, 0.18, 0xc8a040)),
  fruit: (p, x, y, i) => p.crate(p.of([0xd8304a, 0xf0a020, 0xe8d040, 0x5a3a8a, 0x7ab040], i), x, y, -0.05, 0.5, 0.36, 0.16, 0x3a8a5a),
  tea: (p, x, y, i) => each(3, 0.5, (o, k) => p.jar(p.of([0x3a2a20, 0x6a8a4a, 0xa86a3a], i, k), x + o, y, -0.1, 0.075, 0.26, 0xc8a040)),
  buns: (p, x, y) => { p.box(0x2a5aa0, x, y, -0.05, 0.5, 0.05, 0.38); grid(3, 2, 0.46, 0.32, (o, z) => p.ball(CRUST, x + o, y + 0.07, z - 0.05, 0.065, 0.04, 0.065, 'paint', 6)); },
  buckets: (p, x, y) => { bucket(p, x - 0.13, y, -0.08); bucket(p, x + 0.13, y, -0.08); },
  wine: (p, x, y) => each(5, 0.5, (o) => p.bottle(0x2a3a1a, x + o, y, -0.12, 0.32, 0x7a1a24)),
  wood: (p, x, y) => { for (let k = 0; k < 5; k++) p.box(k % 2 ? 0x8a6040 : 0x6a4a30, x + ((k % 3) - 1) * 0.16 + (k > 2 ? 0.08 : 0), y + (k > 2 ? 0.12 : 0), -0.05, 0.14, 0.12, 0.4); },
  towels: (p, x, y, i) => { for (const o of [-0.13, 0.13]) for (let k = 0; k < 4; k++) p.box(shade(p.of([0x6a8ab0, 0xe0dcd0, 0x8aa888, 0xc8a878], i), k % 2 ? 0.9 : 1), x + o, y + k * 0.06, -0.06, 0.24, 0.06, 0.3); },
  soap: (p, x, y, i) => each(3, 0.5, (o, k) => p.jug(p.of([0xe87a20, 0x2a6ac0, 0x4aa060], i, k), x + o, y, -0.1, WHITE)),
};
const shelf = (rows: string[][]): Draw => (p, w, h, d) => rack(p, w, h, d, 4, (y, s) => {
  const n = Math.max(1, Math.floor((w - 0.04) / 0.56)), row = rows[s];
  each(n, w - 0.08, (x, i) => G[row[(i + p.seed) % row.length]](p, x, y, s * 7 + i));
});
const ledge = (f: (p: Pen, x: number, i: number) => void, step = 0.3): Draw => (p, w, _h, d) => {
  p.steel(0, 0, 0, w, 0.03, d);
  for (const s of [-1, 1]) p.steel(s * (w / 2 - 0.2), -0.2, d / 2 - 0.02, 0.03, 0.2, 0.03, DARK);
  each(Math.floor(w / step), w - 0.1, (x, i) => f(p, x, i + p.seed));
};
const rail = (f: (p: Pen, x: number, y: number, i: number) => void, step = 0.3): Draw => (p, w, h) => {
  p.steel(0, h - 0.04, 0.05, w, 0.03, 0.03, DEEP);
  each(Math.floor(w / step), w - 0.1, (x, i) => f(p, x, h - 0.04, i + p.seed));
};
const pile = (f: (p: Pen) => void): Draw => (p) => { p.box(WALNUT, 0, 0, 0, 1.0, 0.1, 0.6); f(p); };

type Entry = [kind: string, size: [number, number, number], draw: Draw];
const TOP: [number, number, number] = [0.66, 0.3, 0.46];
const top = (f: (p: Pen) => void): Entry => ['prep_table', TOP, (p) => f(p)];
const SH: [number, number, number] = [1.76, 1.9, 0.6];
const LINE: [number, number, number] = [1.52, 1.12, 0.8];
const LEDGE: [number, number, number] = [1.4, 0.35, 0.32];
const RAIL: [number, number, number] = [1.5, 0.6, 0.2];
const PILE: [number, number, number] = [1.0, 0.7, 0.6];

export const FOOD = {
  churn: ['fridge', [0.75, 1.65, 0.95], (p, w, h, d) => {
    p.legs(w, d, 0.1);
    p.steel(0, 0.1, 0.05, w, h - 0.1, d - 0.1);
    const z = -d / 2 + 0.1;
    p.face(PINK, 0, h - 0.3, z - 0.004, w - 0.08, 0.24, 'gloss');
    p.face(0x40c080, 0.2, h - 0.22, z - 0.008, 0.14, 0.08, 'glow');
    p.disc(DEEP, 0, 1.0, z - 0.005, 0.27, 'metal', 16);
    p.disc(0xc8ccd0, 0, 1.0, z - 0.01, 0.23, 'metal', 16);
    p.box(IRON, 0, 0.98, z - 0.04, 0.5, 0.04, 0.04);
    p.steel(0, 0.72, z - 0.08, 0.14, 0.1, 0.16, DARK);
    p.cyl(PINK, 0, 0.62, z - 0.12, 0.04, 0.1, 0.05);
    p.steel(0, 0.3, z - 0.14, 0.4, 0.03, 0.28, DARK);
    p.cyl(0xb08858, 0, 0.33, z - 0.14, 0.13, 0.28);
    p.ball(PINK, 0, 0.61, z - 0.14, 0.12, 0.05, 0.12);
  }],
  dip: ['fridge', [1.8, 1.3, 0.8], (p, w, h, d) => {
    p.box(0x8ac8c0, 0, 0, 0, w, 0.85, d, 'gloss');
    each(9, w, (x, i) => p.face(i % 2 ? WHITE : PINK, x, 0.15, -d / 2 - 0.004, w / 9, 0.55, 'gloss'));
    p.M.quad('gloss', PINK, [-w / 2, 0.15, d / 2 + 0.004], [w, 0, 0], [0, 0.55, 0]);
    p.steel(0, 0.85, 0, w + 0.02, 0.04, d + 0.02);
    grid(6, 2, w - 0.1, d - 0.12, (x, z, i) => {
      const c = FLAVOURS[(i * 3 + p.seed) % 10];
      p.cyl(0xb08858, x, 0.89, z, 0.13, 0.05);
      p.ball(c, x, 0.94, z, 0.12, 0.07, 0.12);
    });
    for (const s of [-1, 1]) { p.steel(s * (w / 2 - 0.03), 0.89, d / 2 - 0.03, 0.03, h - 0.89, 0.03); p.steel(s * (w / 2 - 0.03), h - 0.03, d / 4, 0.03, 0.03, d / 2); }
    p.steel(0, h - 0.03, 0, w, 0.03, 0.03);
    p.steel(0, h - 0.03, d / 2 - 0.02, w, 0.03, 0.03);
  }],
  softserve: ['fridge', [0.7, 1.65, 0.8], (p, w, h, d) => {
    p.base(w, d, 0.8, 1);
    p.steel(0, 0.8, 0.05, 0.56, h - 0.85, 0.6);
    const z = -0.25;
    p.box(WHITE, 0, 1.15, z - 0.05, 0.44, 0.26, 0.1, 'gloss');
    each(3, 0.36, (x) => { p.box(IRON, x, 1.3, z - 0.14, 0.03, 0.22, 0.03); p.cyl(WHITE, x, 1.08, z - 0.06, 0.02, 0.07); });
    p.face(PINK, 0, 1.45, z - 0.004, 0.5, 0.12, 'gloss');
    p.steel(0, 0.9, z - 0.08, 0.44, 0.03, 0.16, DARK);
    cone(p, 0, 0.93, z - 0.08, 0xf4e6c0);
  }],
  toppings: ['prep_table', LINE, makeLine([0x4a2a18, 0xe84a8a, 0xf0c030, 0x4aa0e0, 0xc8202a, 0xf4f0e8, 0xa87a4a, 0x6ac080], (p, w) => each(4, w - 0.3, (x, i) => p.cup(PINK, x, 0.895, -0.22, 0.08, 0.06, FLAVOURS[i * 2])), PINK)],
  cones: top((p) => { p.box(OAK, 0, 0, 0, 0.6, 0.08, 0.3); grid(5, 2, 0.56, 0.26, (x, z, i) => cone(p, x, 0.06, z, FLAVOURS[(i + p.seed) % 10], 1.2)); }),
  sundae: top((p) => { p.board(0, 0, 0, 0.62, 0.42, 0xf0c0cc); grid(3, 2, 0.56, 0.36, (x, z, i) => { p.bowl(WHITE, FLAVOURS[i], x, 0.03, z, 0.08, 0.07); p.ball(FLAVOURS[(i * 3 + p.seed) % 10], x, 0.12, z, 0.06); if (p.fine) p.ball(0xc8202a, x, 0.185, z, 0.015, 0.015, 0.015, 'gloss', 6); }); }),
  icecake: top((p) => { cake(p, -0.16, 0, 0, FLAVOURS[p.seed % 2 ? 0 : 3]); cake(p, 0.17, 0, 0.03, FLAVOURS[1], 0.12); }),
  scoopShelf: ['shelf', SH, shelf([['tubs'], ['cones', 'cups'], ['sprinkles', 'syrup'], ['tubs', 'cups']])],
  scoopLedge: ['board', LEDGE, ledge((p, x, i) => (i % 2 ? p.jar(FLAVOURS[i % 10], x, 0.03, 0, 0.08, 0.24, PINK) : p.cyl(i % 4 ? PINK : 0x8ac8c0, x, 0.03, 0, 0.045, 0.28, 0.055, 'gloss')), 0.24)],
  tubPile: ['shelf', PILE, pile((p) => grid(3, 2, 0.9, 0.56, (x, z, i) => { tub(p, x, 0.1, z, FLAVOURS[i], 0.13, 0.3); if (i % 2) tub(p, x, 0.43, z, FLAVOURS[i + 3], 0.13, 0.25); }))],

  brewer: ['prep_table', [1.52, 1.5, 0.75], (p, w, _h, d) => { p.base(w, d, 0.9); each(4, w - 0.1, (x, i) => urn(p, x, 0.9, 0.12, TEA[i])); each(5, w - 0.3, (x, i) => boba(p, x, 0.9, -0.24, TEA[i])); }],
  pearls: ['stove', [0.95, 1.4, 0.8], potRange([0x2a1a14, 0x8a5a2a, 0x6a8a3a])],
  bobaCups: top((p) => { p.board(0, 0, 0, 0.62, 0.4, WALNUT); grid(4, 2, 0.56, 0.32, (x, z, i) => boba(p, x, 0.03, z, TEA[(i + p.seed) % 5])); }),
  teaShelf: ['shelf', SH, shelf([['sacks', 'carton'], ['tea', 'jars'], ['syrup', 'tea'], ['cups']])],
  blenders: ['prep_table', [1.52, 1.35, 0.75], (p, w, _h, d) => { p.base(w, d, 0.9, undefined, 0x5aa85a); each(4, w - 0.1, (x, i) => blender(p, x, 0.9, 0.15, JUICE[(i + p.seed) % 5])); each(5, w - 0.3, (x, i) => p.cup(JUICE[(i + 2) % 5], x, 0.9, -0.24, 0.16, 0.045, JUICE[(i + 2) % 5])); }],
  fruitLine: ['prep_table', LINE, makeLine([0xd8304a, 0xf0a020, 0xf0d860, 0x4a3a8a, 0x7ab040, 0xf07a50], (p, w) => each(3, w - 0.4, (x, i) => p.bowl(WHITE, JUICE[i], x, 0.895, -0.22)))],
  smoothies: top((p) => grid(3, 2, 0.54, 0.32, (x, z, i) => p.cup(JUICE[(i + p.seed) % 5], x, 0, z, 0.17, 0.05, JUICE[(i + p.seed) % 5]))),
  fruitShelf: ['shelf', SH, shelf([['fruit'], ['fruit'], ['jars', 'syrup'], ['cups']])],
  fruitPile: ['shelf', PILE, pile((p) => { p.crate(0xf0a020, -0.24, 0.1, 0, 0.46, 0.5, 0.25); p.crate(0xd8304a, 0.24, 0.1, 0, 0.46, 0.5, 0.25); p.crate(0x7ab040, -0.1, 0.42, 0.05, 0.46, 0.4, 0.18); })],

  comal: ['stove', [1.1, 1.15, 0.8], flatTop((p, x, z, i) => (i % 3 ? p.cyl(TORTILLA, x, 0.92, z, 0.09, 0.01) : p.ball(MEAT, x, 0.92, z, 0.08, 0.03, 0.08)))],
  salsaLine: ['prep_table', LINE, steamLine(SALSA)],
  tacoLine: ['prep_table', LINE, makeLine(SALSA, (p, w) => each(6, w - 0.4, (x) => taco(p, x, 0.895, -0.22)), 0xc8602a)],
  tacos: top((p) => { tray(p, 0, 0, 0); grid(6, 2, 0.5, 0.34, (x, z) => taco(p, x, 0.015, z)); }),
  tortillas: top((p) => { tortillas(p, -0.18, 0, 0, 0.14); p.bowl(0xb85a2a, 0x7aa83a, 0.12, 0, -0.1); p.bowl(0x2a6aa0, 0xc8321e, 0.16, 0, 0.12); }),
  limes: top((p) => { p.board(0, 0, 0); grid(4, 2, 0.44, 0.24, (x, z, i) => p.ball(i % 3 ? 0x5a9a2a : 0xc8321e, x, 0.07, z, 0.045)); }),
  chiles: ['board', RAIL, rail((p, x, y, i) => {
    if (i % 2) { p.rod(0x8a6a40, [x, y, 0], [x, y - 0.5, 0], 0.01); for (let k = 0; k < 7; k++) p.ball(k % 2 ? 0xb01a14 : 0x8a1410, x + (k % 2 ? 0.03 : -0.03), y - 0.1 - k * 0.06, 0, 0.035, 0.06, 0.035, 'gloss', 6); }
    else { p.rod(IRON, [x, y, 0], [x, y - 0.2, 0], 0.02); p.disc(i % 4 ? 0xb85a2a : 0x2a6aa0, x, y - 0.32, -0.02, 0.13, 'gloss'); p.disc(0xe8b040, x, y - 0.32, -0.025, 0.07, 'gloss'); }
  })],
  papel: ['board', [2.4, 0.4, 0.05], (p, w, h) => {
    p.box(WHITE, 0, h - 0.02, 0, w, 0.01, 0.01);
    each(10, w, (x, i) => { const c = [0xe83a8a, 0xf0a020, 0x3ab060, 0x3a8ae0, 0xa04ad0, 0xe8402a][i % 6]; p.face(c, x, 0.08, -0.01, 0.2, 0.3); p.face(shade(c, 0.6), x, 0.18, -0.014, 0.08, 0.1); });
  }],
  tacoShelf: ['shelf', SH, shelf([['sacks', 'veg'], ['tortillas', 'cans'], ['sauce', 'veg'], ['cans', 'pots']])],
  tacoLedge: ['board', LEDGE, ledge((p, x, i) => (i % 3 === 0 ? tortillas(p, x, 0.03, 0, 0.14) : i % 3 === 1 ? p.bottle(0xc8301a, x, 0.03, 0, 0.28, 0x3a8a3a, 0.05) : p.jar(0xb85a2a, x, 0.03, 0, 0.09, 0.2, 0x2a6aa0)), 0.26)],

  wok: ['stove', [1.6, 1.3, 0.9], (p, w, h, d) => {
    p.base(w, d, 0.85, 2);
    p.steel(0, 0.85, d / 2 - 0.1, w, h - 0.85, 0.2);
    each(3, w - 0.1, (x, i) => {
      p.cyl(IRON, x, 0.85, -0.08, 0.22, 0.06);
      p.cyl(0xf07a20, x, 0.91, -0.08, 0.17, 0.04, 0.15, 'glow');
      p.cyl(0x34302c, x, 0.93, -0.08, 0.1, 0.12, 0.23, 'gloss', 12);
      p.ball([0xc87a2a, 0x5a8a2a, 0xd8b060][i], x, 1.05, -0.08, 0.16, 0.03, 0.16);
      p.rod(WALNUT, [x, 1.04, -0.3], [x, 1.1, -0.48], 0.03);
      p.rod(STEEL, [x + 0.15, h, d / 2 - 0.2], [x + 0.15, h - 0.1, 0.05], 0.02, 'metal');
    });
  }],
  dimsum: ['stove', [0.95, 1.5, 0.8], (p, w, _h, d) => { p.base(w, d, 0.8, 1); steamer(p, -0.22, 0.8, 0, 7, 0.21); steamer(p, 0.23, 0.8, 0, 5, 0.2); }],
  wokLine: ['prep_table', LINE, makeLine([0x5a9a3a, 0xe07a2a, 0xc83a24, 0xe8dcc0, 0x8a5a3a, 0xd8a060], (p, w) => each(3, w - 0.4, (x) => p.bowl(WHITE, 0xc87a2a, x, 0.895, -0.22)))],
  steamers: top((p) => { steamer(p, -0.16, 0, 0, 3); p.cyl(BAMBOO, 0.17, 0, 0, 0.15, 0.07, 0.15, 'paint', 12); for (let i = 0; i < 4; i++) p.ball(RICE, 0.17 + Math.cos(i * 1.57) * 0.07, 0.09, Math.sin(i * 1.57) * 0.07, 0.035, 0.03, 0.035, 'paint', 6); }),
  takeout: top((p) => grid(3, 2, 0.54, 0.32, (x, z, i) => { p.box(WHITE, x, 0, z, 0.11, 0.12, 0.11); p.box(i % 2 ? 0xc8202a : 0xb01a24, x, 0.04, z, 0.114, 0.04, 0.114); p.box(0xe8e4dc, x, 0.12, z, 0.12, 0.015, 0.12); })),
  ducks: ['board', RAIL, rail((p, x, y, i) => {
    p.rod(STEEL, [x, y, 0], [x, y - 0.12, 0], 0.01, 'metal');
    if (i % 3 === 2) p.box(0xa8281a, x, y - 0.42, 0, 0.08, 0.3, 0.04, 'gloss');
    else { p.ball(0x8a3a14, x, y - 0.32, 0, 0.09, 0.15, 0.07, 'gloss'); p.cyl(0x8a3a14, x, y - 0.2, 0, 0.03, 0.09, 0.02, 'gloss'); }
  }, 0.26)],
  boiler: ['stove', [0.95, 1.4, 0.8], potRange([0xd8b070, 0xc88a4a, 0xe8d8b0])],
  noodles: top((p) => grid(2, 2, 0.56, 0.44, (x, z) => ramen(p, x, 0, z))),
  wokShelf: ['shelf', SH, shelf([['sacks'], ['soy', 'veg'], ['sauce', 'bowls'], ['steamers', 'pots']])],
  wokLedge: ['board', LEDGE, ledge((p, x, i) => (i % 3 ? p.bottle(i % 2 ? 0x3a1a10 : 0xc84a1a, x, 0.03, 0, 0.28, 0xe0b020, 0.045) : steamer(p, x, 0.03, 0, 2, 0.12)), 0.24)],
  ricePile: ['shelf', PILE, pile((p) => { for (let k = 0; k < 3; k++) for (const x of [-0.24, 0.24]) p.sack(0xe0d4b4, k % 2 ? 0xc8302a : 0x2e7a3a, x, 0.1 + k * 0.15, 0, 0.46, 0.15, 0.55); })],

  tandoor: ['stove', [0.95, 1.15, 0.9], (p, w, _h, d) => {
    p.steel(0, 0, 0, w, 0.95, d);
    p.cyl(0xb86a3a, 0, 0.95, 0, 0.38, 0.12, 0.3, 'paint', 14);
    p.cyl(0xf07a20, 0, 1.07, 0, 0.22, 0.01, 0.22, 'glow', 14);
    for (let i = 0; i < 4; i++) p.rod(STEEL, [-0.15 + i * 0.1, 1.0, 0], [-0.25 + i * 0.16, 1.35, 0.15], 0.015, 'metal');
    p.face(0xb86a3a, 0, 0.2, -d / 2 - 0.004, w - 0.2, 0.55);
    p.face(0xe8a030, 0, 0.42, -d / 2 - 0.008, w - 0.3, 0.1);
  }],
  curryPots: ['stove', [0.95, 1.4, 0.8], potRange(CURRY.slice(0, 5))],
  curryLine: ['prep_table', LINE, steamLine(CURRY)],
  curries: top((p) => grid(3, 2, 0.6, 0.4, (x, z, i) => { p.cyl(0xb86a3a, x, 0, z, 0.07, 0.09, 0.09, 'gloss'); p.cyl(CURRY[(i + p.seed) % 6], x, 0.09, z, 0.08, 0.006); })),
  naan: top((p) => { p.cyl(BAMBOO, -0.12, 0, 0, 0.18, 0.06, 0.2); for (let i = 0; i < 3; i++) p.ball(i % 2 ? 0xd8a860 : 0xe0b878, -0.12 + i * 0.03, 0.07 + i * 0.02, 0, 0.15, 0.015, 0.1); p.jar(CURRY[1], 0.22, 0, -0.08, 0.06, 0.16, 0xc8a040); p.jar(CURRY[3], 0.22, 0, 0.08, 0.06, 0.16, 0xc8a040); }),
  curryShelf: ['shelf', SH, shelf([['sacks'], ['spice', 'oil'], ['spice', 'jars'], ['pots', 'plates']])],
  spiceLedge: ['board', LEDGE, ledge((p, x, i) => p.jar(CURRY[i % 5], x, 0.03, 0, 0.065, 0.2, 0xc8a040), 0.18)],

  spit: ['stove', [0.8, 1.75, 0.75], (p, w, h, d) => {
    p.base(w, d, 0.85, 1);
    p.steel(0, 0.85, d / 2 - 0.12, w - 0.1, h - 0.85, 0.2);
    p.face(0xe8602a, 0, 0.98, d / 2 - 0.225, w - 0.3, 0.65, 'glow');
    p.cyl(0x8a4a24, 0, 0.98, -0.02, 0.1, 0.55, 0.18, 'paint', 12);
    if (p.fine) for (let k = 1; k < 6; k++) p.cyl(0x5a2e18, 0, 0.98 + k * 0.09, -0.02, 0.104 + k * 0.013, 0.015, 0.106 + k * 0.013, 'paint', 12);
    p.steel(0, 0.85, -0.02, 0.02, h - 0.85, 0.02);
    p.steel(0, h - 0.06, 0.05, 0.12, 0.06, 0.3, DARK);
  }],
  mezeLine: ['prep_table', LINE, makeLine([0xe0c890, 0x8a3a6a, 0x5a9a3a, 0xc83a24, 0x8a5a2a, 0xf0ece0, 0x3a2a3a], (p, w) => each(4, w - 0.4, (x) => p.cyl(0xd8b078, x, 0.895, -0.22, 0.1, 0.03)), 0x2a5a9a)],
  pita: top((p) => { p.plates(-0.17, 0, 0, 0.14, 0xd8b078, 0.12); p.bowl(0x2a5a9a, 0xe0c890, 0.14, 0, -0.1); p.bowl(0x2a5a9a, 0x7a4a24, 0.16, 0, 0.12); }),
  mezeShelf: ['shelf', SH, shelf([['sacks', 'veg'], ['oil', 'cans'], ['jars', 'spice'], ['plates', 'pots']])],

  deck: ['stove', [1.5, 1.75, 1.0], (p, w, h, d) => {
    p.legs(w, d, 0.5);
    p.steel(0, 0.5, 0.02, w, h - 0.5, d - 0.04);
    for (const y of [0.62, 1.18]) {
      p.face(IRON, -0.1, y, -d / 2 + 0.036, w - 0.4, 0.36);
      p.face(0xc85a1a, -0.1, y + 0.08, -d / 2 + 0.032, w - 0.6, 0.18, 'glow');
      p.steel(-0.1, y + 0.3, -d / 2, w - 0.5, 0.03, 0.04, DARK);
    }
    p.face(0xb8302a, w / 2 - 0.12, 0.6, -d / 2 + 0.036, 0.16, 1.0, 'gloss');
  }],
  pizzaLine: ['prep_table', LINE, makeLine([0xf0e0a0, 0xa82818, 0x5a8a3a, 0x2a2a2a, 0xc8a888, 0x8a5a3a, 0xe8d8c0], (p, w) => each(3, w - 0.1, (x) => pizza(p, x, 0.895, -0.2, 0.18)))],
  pizza: top((p) => { p.cyl(OAK, 0, 0, 0, 0.23, 0.02, 0.23, 'paint', 14); pizza(p, 0, 0.02, 0, 0.21); }),
  dough: top((p) => { p.box(0x3a6aa0, 0, 0, 0, 0.64, 0.05, 0.44); grid(3, 2, 0.58, 0.38, (x, z) => p.ball(DOUGH, x, 0.07, z, 0.08, 0.05, 0.08)); }),
  pizzaStack: top((p) => pizzaBoxes(p, 0, 0, 0, 5, 0.42)),
  peels: ['board', RAIL, rail((p, x, y) => { p.box(OAK, x, y - 0.3, 0, 0.04, 0.3, 0.02); p.disc(0xc8a070, x, y - 0.42, -0.015, 0.17, 'paint', 16); }, 0.45)],
  pizzaShelf: ['shelf', SH, shelf([['sacks'], ['boxes', 'cans'], ['cans', 'oil'], ['boxes']])],
  pastaPots: ['stove', [0.95, 1.4, 0.8], potRange([0xb8301a, 0xe8d8a0, 0xc8502a])],
  pasta: top((p) => grid(2, 2, 0.58, 0.44, (x, z, i) => { p.bowl(WHITE, 0xe8c870, x, 0, z, 0.13, 0.06); p.ball(i % 2 ? 0xb8301a : 0x6a8a3a, x, 0.065, z, 0.06, 0.025, 0.06); })),
  salami: ['board', RAIL, rail((p, x, y, i) => { p.rod(CREAM, [x, y, 0], [x, y - 0.1, 0], 0.01); if (i % 3) p.ball(0x7a2a24, x, y - 0.28, 0, 0.045, 0.18, 0.045); else p.ball(0x9a4a34, x, y - 0.3, 0, 0.1, 0.2, 0.08); }, 0.25)],
  pastaShelf: ['shelf', SH, shelf([['sacks', 'veg'], ['cans', 'jars'], ['wine', 'oil'], ['plates', 'pots']])],

  mixer: ['cabinet', [0.7, 1.5, 0.9], (p) => {
    p.box(0x8a9096, 0, 0, 0.05, 0.6, 0.12, 0.8, 'gloss');
    p.box(0x8a9096, 0, 0.12, 0.28, 0.36, 1.1, 0.3, 'gloss');
    p.soft(0x8a9096, 0, 1.15, 0.05, 0.44, 0.32, 0.8, 0.1, 'gloss');
    p.cyl(STEEL, 0, 0.6, -0.12, 0.18, 0.4, 0.28, 'metal', 14);
    p.cyl(DOUGH, 0, 1.0, -0.12, 0.26, 0.01, 0.26, 'paint', 14);
    p.steel(0, 1.0, -0.12, 0.05, 0.15, 0.05);
    p.steel(0, 0.12, -0.12, 0.1, 0.48, 0.1, DARK);
  }],
  breadRack: ['shelf', [0.6, 1.75, 0.7], (p, w, h, d) => {
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.steel(i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02), 0.03, h, 0.03, DARK);
    for (let y = 0.25; y < h - 0.1; y += p.fine ? 0.2 : 0.4) { p.steel(0, y, 0, w - 0.06, 0.02, d - 0.06); for (const z of [-0.2, 0, 0.2]) p.ball(CRUST, 0, y + 0.06, z, 0.2, 0.05, 0.08, 'paint', 6); }
  }],
  sweetRack: ['shelf', [0.6, 1.75, 0.7], (p, w, h, d) => {
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.steel(i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02), 0.03, h, 0.03, DARK);
    for (let y = 0.25, k = 0; y < h - 0.1; y += p.fine ? 0.2 : 0.4, k++) { p.steel(0, y, 0, w - 0.06, 0.02, d - 0.06); grid(3, 3, 0.48, 0.56, (x, z) => p.cyl([PINK, 0x5a3220, 0xd8a050][k % 3], x, y + 0.02, z, 0.055, 0.04, 0.05, 'gloss', 6)); }
  }],
  loaves: top((p) => { p.board(0, 0, 0, 0.64, 0.44); for (const z of [-0.13, 0, 0.13]) loaf(p, -0.08, 0.03, z, 0.2); p.rod(0xd8b080, [0.22, 0.06, -0.18], [0.22, 0.06, 0.18], 0.05); }),
  donuts: top((p) => { tray(p, 0, 0, 0); grid(5, 3, 0.56, 0.36, (x, z, i) => donut(p, x, 0.015, z, [PINK, 0x5a3220, 0xe8c890, 0xf4f0e8][(i + p.seed) % 4])); }),
  donutFryer: ['stove', [1.3, 1.15, 0.85], (p, w, h, d) => {
    p.base(w, d, 0.9, 2);
    p.steel(0, 0.9, d / 2 - 0.05, w, h - 0.9, 0.1, DARK);
    p.top(0x8a5a18, 0, 0.905, -0.04, w - 0.14, d - 0.24, 'gloss');
    grid(6, 3, w - 0.3, d - 0.36, (x, z) => p.cyl(CRUST, x, 0.9, z - 0.04, 0.055, 0.035, 0.05, 'paint', 8));
  }],
  bakeShelf: ['shelf', SH, shelf([['sacks'], ['jars', 'bread'], ['bread', 'jars'], ['pots']])],
  sweetShelf: ['shelf', SH, shelf([['sacks'], ['sprinkles', 'jars'], ['cups', 'sprinkles'], ['pots']])],
  flourPile: ['shelf', PILE, pile((p) => { for (let k = 0; k < 3; k++) for (const x of [-0.24, 0.24]) p.sack(0xd8c8a8, 0x2a5aa0, x, 0.1 + k * 0.15, 0, 0.46, 0.15, 0.55); })],

  brewBar: ['prep_table', [1.52, 1.6, 0.75], (p, w, _h, d) => {
    p.base(w, d, 0.9, undefined, WALNUT);
    each(2, 0.7, (x) => urn(p, x - 0.35, 0.9, 0.12, 0x5a3a26, 0.14, 0.45));
    each(2, 0.6, (x) => { p.box(IRON, x + 0.4, 0.9, 0.12, 0.18, 0.35, 0.24, 'gloss'); p.cyl(0x4a2a18, x + 0.4, 1.25, 0.12, 0.06, 0.2, 0.11, 'gloss'); });
    each(6, w - 0.3, (x) => p.cup(WHITE, x, 0.9, -0.24, 0.13, 0.045, IRON));
  }],
  coffees: top((p) => { grid(3, 2, 0.4, 0.28, (x, z) => { p.cup(WHITE, x - 0.1, 0, z, 0.14, 0.045, IRON); p.cyl(KRAFT, x - 0.1, 0.05, z, 0.04, 0.05, 0.043, 'paint', 8); }); p.bottle(0xa8601a, 0.24, 0, -0.08, 0.3, IRON); p.bottle(0x4a2a18, 0.24, 0, 0.08, 0.3, IRON); }),
  cafeShelf: ['shelf', SH, shelf([['sacks', 'carton'], ['coffee'], ['syrup', 'coffee'], ['cups']])],
  cafeLedge: ['board', LEDGE, ledge((p, x, i) => (i % 3 ? p.bottle([0xa8601a, 0xc83a4a, 0xe8c070, 0x4a2a18][i % 4], x, 0.03, 0, 0.3, IRON) : p.cyl(WHITE, x, 0.03, 0, 0.04, 0.26, 0.05, 'gloss')), 0.16)],

  sushiBar: ['prep_table', [1.8, 1.25, 0.8], (p, w, h, d) => {
    p.base(w, d, 0.9, undefined, 0xc8a070);
    p.box(0xc8a070, 0, 0.9, 0, w, 0.02, d);
    p.box(IRON, 0, 0.92, 0.2, w - 0.1, 0.08, 0.36);
    each(8, w - 0.2, (x, i) => p.soft([SALMON, TUNA, 0xf0e8d8, 0xe8c040][i % 4], x, 1.0, 0.2, 0.17, 0.07, 0.24, 0.03, 'gloss'));
    for (const s of [-1, 1]) p.box(IRON, s * (w / 2 - 0.07), 1.0, 0.36, 0.03, h - 1.0, 0.03);
    p.box(IRON, 0, h - 0.03, 0.25, w - 0.1, 0.03, 0.25);
    each(3, w - 0.3, (x, i) => { p.box(0x7a9a4a, x, 0.92, -0.2, 0.36, 0.01, 0.26); roll(p, x, 0.93, -0.2, i % 2 ? SALMON : TUNA); });
  }],
  sushi: top((p) => { p.box(0x2a2420, 0, 0, 0, 0.6, 0.03, 0.36); roll(p, -0.1, 0.03, -0.08, SALMON); roll(p, -0.1, 0.03, 0.08, TUNA); for (let i = 0; i < 3; i++) { p.ball(RICE, 0.18, 0.05, (i - 1) * 0.1, 0.05, 0.025, 0.03, 'paint', 6); p.ball(i % 2 ? TUNA : SALMON, 0.18, 0.075, (i - 1) * 0.1, 0.06, 0.012, 0.032, 'gloss', 6); } }),
  fish: top((p) => { p.board(0, 0, 0, 0.62, 0.4, 0xd8c098); p.soft(SALMON, -0.12, 0.03, -0.06, 0.3, 0.06, 0.13, 0.03, 'gloss'); p.soft(TUNA, -0.1, 0.03, 0.1, 0.26, 0.07, 0.1, 0.03, 'gloss'); p.cyl(0xc8a070, 0.2, 0.03, 0, 0.12, 0.1); p.ball(RICE, 0.2, 0.13, 0, 0.11, 0.04, 0.11); }),
  cookers: ['prep_table', [1.2, 1.3, 0.7], (p, w, _h, d) => { p.table(w, d); each(2, w, (x) => { p.cyl(0xd8d8d0, x, 0.9, 0, 0.22, 0.28, 0.22, 'gloss', 12); p.cyl(IRON, x, 1.18, 0, 0.22, 0.08, 0.1, 'gloss', 12); }); }],

  deliLine: ['prep_table', LINE, makeLine(GREENS, (p, w) => each(3, w - 0.2, (x) => sub(p, x, 0.895, -0.22)))],
  slicer: top((p) => {
    p.steel(-0.12, 0, 0, 0.36, 0.1, 0.36);
    p.disc(0xc8ccd0, -0.12, 0.2, 0.05, 0.15, 'metal', 14); p.M.quad('metal', DARK, [-0.27, 0.05, 0.06], [0.3, 0, 0], [0, 0.3, 0]);
    p.soft(0xd88a80, -0.1, 0.1, -0.06, 0.16, 0.12, 0.16);
    p.board(0.2, 0, 0, 0.22, 0.36); p.soft(0xe8c050, 0.2, 0.03, 0, 0.14, 0.08, 0.2);
  }),
  subs: top((p) => { p.board(0, 0, 0, 0.62, 0.42, 0xe8e4d8); sub(p, 0, 0.03, -0.1); sub(p, 0.05, 0.03, 0.1); }),

  patties: ['stove', [1.1, 1.15, 0.8], flatTop((p, x, z, i) => { p.cyl(0x5a3220, x, 0.92, z, 0.07, 0.02); if (i % 2) p.box(0xf0b020, x, 0.94, z, 0.1, 0.006, 0.1); })],
  fryDump: ['prep_table', [1.0, 1.6, 0.8], (p, w, h, d) => {
    p.base(w, d, 0.9, 1);
    p.steel(0, 0.9, 0.05, w - 0.1, 0.08, d - 0.2);
    p.box(FRY, 0, 0.98, 0.05, w - 0.2, 0.03, d - 0.3);
    p.steel(0, 0.9, d / 2 - 0.03, w, h - 0.9, 0.05, DARK);
    p.steel(0, h - 0.1, 0.1, w, 0.1, 0.5);
    p.M.quad('glow', 0xf06a20, [-w / 2 + 0.1, h - 0.105, -0.1], [w - 0.2, 0, 0], [0, 0, 0.3]);
    each(5, w - 0.2, (x) => fries(p, x, 0.9, -d / 2 + 0.06));
  }],
  burgers: top((p) => { p.box(0xc82820, 0, 0, 0, 0.6, 0.02, 0.42); grid(2, 2, 0.34, 0.32, (x, z) => burger(p, x - 0.1, 0.02, z)); fries(p, 0.2, 0.02, -0.1); fries(p, 0.2, 0.02, 0.08); }),
  burgerLine: ['prep_table', LINE, makeLine([0x5a9a3a, 0xc83a24, 0xe8dcc0, 0x7a8a3a, 0xf0b020, 0x8a3a6a], (p, w) => each(6, w - 0.3, (x) => burger(p, x, 0.895, -0.22)), 0xb82a20)],
  burgerShelf: ['shelf', SH, shelf([['carton', 'oil'], ['buns', 'sauce'], ['buns', 'jars'], ['cups']])],
  chicken: top((p) => { bucket(p, -0.18, 0, 0, 1.1); tray(p, 0.13, 0, 0, 0.36, 0.42); grid(3, 3, 0.3, 0.34, (x, z) => p.ball(0xc07a28, x + 0.13, 0.05, z, 0.05, 0.035, 0.06, 'paint', 6)); }),
  warmer: ['cabinet', [0.8, 1.8, 0.75], (p, w, h, d) => {
    p.steel(0, 0, d / 2 - 0.03, w, h, 0.06);
    p.face(0xc88a40, 0, 0.5, d / 2 - 0.065, w - 0.1, h - 0.7, 'glow');
    p.steel(0, 0, 0, w, 0.45, d); p.box(0xc8202a, 0, h - 0.18, 0, w, 0.18, d, 'gloss');
    for (const s of [-1, 1]) p.steel(s * (w / 2 - 0.02), 0.45, 0, 0.04, h - 0.6, d);
    for (const y of [0.5, 0.9, 1.28]) { p.steel(0, y, 0, w - 0.08, 0.03, d - 0.1); grid(4, 2, w - 0.2, d - 0.3, (x, z) => p.ball(0xc07a28, x, y + 0.07, z, 0.07, 0.045, 0.08, 'paint', 6)); }
  }],
  chickenShelf: ['shelf', SH, shelf([['sacks', 'oil'], ['buckets'], ['spice', 'sauce'], ['buckets', 'cups']])],
  pancakes: ['stove', [1.1, 1.15, 0.8], flatTop((p, x, z, i) => { if (i % 2) p.cyl(0xd8a050, x, 0.92, z, 0.085, 0.015); else { p.cyl(WHITE, x, 0.92, z, 0.07, 0.008); p.cyl(0xf0b020, x, 0.928, z, 0.025, 0.01); } })],
  breakfast: top((p) => grid(2, 2, 0.58, 0.42, (x, z, i) => { p.cyl(WHITE, x, 0, z, 0.13, 0.015, 0.13, 'gloss'); if (i % 2) { p.plates(x, 0.015, z, 0.06, 0xd8a050, 0.08); p.box(0xf8e890, x, 0.075, z, 0.03, 0.015, 0.03); } else { p.cyl(0xf0b020, x - 0.03, 0.015, z, 0.04, 0.015); p.box(0x8a3a24, x + 0.05, 0.015, z, 0.03, 0.012, 0.12); } })),

  smoker: ['stove', [1.6, 1.7, 0.9], (p, w, h) => {
    p.legs(w - 0.3, 0.6, 0.7);
    p.ball(IRON, -0.1, 1.0, 0, 0.68, 0.36, 0.36, 'gloss', 12);
    p.box(IRON, w / 2 - 0.2, 0.55, 0, 0.4, 0.45, 0.5, 'gloss');
    p.face(0xf06a20, w / 2 - 0.2, 0.65, -0.255, 0.24, 0.1, 'glow');
    p.cyl(IRON, -0.6, 1.2, 0, 0.08, h - 1.2, 0.08, 'gloss');
    p.steel(-0.1, 1.0, -0.4, 0.6, 0.03, 0.03);
    p.disc(WHITE, -0.1, 1.15, -0.34, 0.05);
  }],
  ribs: top((p) => { p.board(0, 0, 0, 0.62, 0.42, WALNUT); for (let i = 0; i < 7; i++) p.soft(i % 2 ? 0x6a2414 : 0x7a2e18, -0.24 + i * 0.05, 0.03, 0, 0.045, 0.04, 0.26, 0.015, 'gloss'); p.bottle(0x5a1a10, 0.22, 0.03, 0, 0.26, IRON, 0.045); }),
  woodPile: ['shelf', PILE, pile((p) => { for (let k = 0; k < 4; k++) each(6 - (k % 2), 0.9 - (k % 2) * 0.15, (x, i) => { p.box(0x5a3e28, x, 0.1 + k * 0.13, 0, 0.14, 0.13, 0.5); p.face((i + k) % 2 ? 0xc8a070 : 0xb08858, x, 0.12 + k * 0.13, -0.253, 0.1, 0.09); }); })],
  bbqShelf: ['shelf', SH, shelf([['wood'], ['sauce', 'spice'], ['sauce', 'jars'], ['pots']])],
  char: ['stove', [1.1, 1.15, 0.8], flatTop((p, x, z, i) => { p.top(0xd8501a, x, 0.923, z, 0.18, 0.22, 'glow'); p.soft(i % 2 ? 0x6a3420 : 0x8a4a2a, x, 0.93, z, 0.14, 0.04, 0.1); })],
  steaks: top((p) => { p.board(0, 0, 0, 0.62, 0.42); grid(3, 2, 0.54, 0.34, (x, z) => { p.soft(0xe8d8c8, x, 0.03, z, 0.15, 0.035, 0.12); p.soft(RAW, x, 0.035, z, 0.13, 0.035, 0.1); }); }),
  kegs: ['cabinet', [1.0, 0.65, 0.5], (p) => { for (const x of [-0.24, 0.24]) { p.cyl(STEEL, x, 0, 0, 0.2, 0.6, 0.2, 'metal', 12); for (const y of [0.18, 0.4]) p.cyl(DARK, x, y, 0, 0.207, 0.03, 0.207, 'metal', 12); p.cyl(IRON, x, 0.6, 0, 0.04, 0.04); } }],

  bench: ['prep_table', [1.52, 0.9, 0.76], (p, w, h, d) => {
    p.table(w, d, h);
    p.steel(0, h - 0.1, 0, w - 0.1, 0.06, d - 0.1, DARK);
    p.soft(0xd8d4c8, -0.38, 0.23, 0, 0.5, 0.3, 0.4, 0.03, 'gloss');
    p.box(0x3a6a9a, -0.38, 0.53, 0, 0.52, 0.03, 0.42, 'gloss');
    for (let i = 0; i < 4; i++) p.steel(0.35, 0.23 + i * 0.04, 0, 0.5 - i * 0.01, 0.035, 0.34 - i * 0.01, i % 2 ? DARK : STEEL);
  }],
  kettle: ['stove', [1.1, 1.3, 1.0], (p, w) => {
    for (const s of [-1, 1]) p.steel(s * (w / 2 - 0.08), 0, 0, 0.12, 1.0, 0.4, DARK);
    p.cyl(STEEL, 0, 0.4, 0, 0.25, 0.25, 0.4, 'metal', 14);
    p.cyl(STEEL, 0, 0.65, 0, 0.4, 0.35, 0.4, 'metal', 14);
    p.cyl([0xc86a2a, 0xb8301a, 0xd8b060][p.seed % 3], 0, 1.0, 0, 0.37, 0.01, 0.37, 'gloss', 14);
    p.rod(OAK, [0.1, 1.0, 0], [0.3, 1.3, 0.1], 0.03);
  }],
  hotLine: ['prep_table', LINE, steamLine([0xe0c060, 0x5a8a3a, 0x8a4a2a, 0xe8dcc0, 0xe07a2a, 0xb83a24])],
  trays: top((p) => { p.pan([0xe0c060, 0x8a4a2a, 0xb83a24][p.seed % 3], -0.16, 0, 0); p.pan([0x5a8a3a, 0xe07a2a, 0xe8dcc0][p.seed % 3], 0.16, 0, 0); }),
  chop: top((p) => { p.board(-0.08, 0, 0, 0.46, 0.36, [0x4a9a4a, 0xc84a3a, 0xe0c040][p.seed % 3]); grid(3, 2, 0.36, 0.24, (x, z, i) => p.ball(PRODUCE[(i % 3 + p.seed) % 6], x - 0.08, 0.065, z, 0.045, 0.04, 0.045, 'paint', 6)); p.cyl(STEEL, 0.24, 0, 0, 0.07, 0.1, 0.11, 'metal'); }),
  stockpot: top((p) => { p.pot(-0.14, 0, 0, 0.16, 0.24, 0xc86a2a); p.plates(0.2, 0, 0, 0.14, WHITE, 0.12); }),
  pantry: ['shelf', SH, shelf([['sacks', 'carton', 'veg'], ['cans', 'oil'], ['jars', 'sauce', 'veg'], ['pots', 'plates']])],
  pantryLedge: ['board', LEDGE, ledge((p, x, i) => { const k = i % 4; if (k === 0) p.plates(x, 0.03, 0); else if (k === 1) p.can(LABELS[i % 6], x, 0.03, 0); else if (k === 2) p.pot(x, 0.03, 0, 0.12, 0.18); else p.bottle(0xc8a030, x, 0.03, 0, 0.28, 0x2e7a3a, 0.05); }, 0.3)],
  vegPile: ['shelf', PILE, pile((p) => { p.crate(PRODUCE[p.seed % 6], -0.24, 0.1, 0, 0.46, 0.5, 0.25); p.crate(PRODUCE[(p.seed + 1) % 6], 0.24, 0.1, 0, 0.46, 0.5, 0.25); p.crate(PRODUCE[(p.seed + 2) % 6], 0, 0.42, 0.05, 0.46, 0.4, 0.18); })],
  bin: ['trash', [0.5, 0.75, 0.5], (p) => { p.cyl(0x5a5e62, 0, 0, 0, 0.21, 0.72, 0.25, 'gloss', 12); p.cyl(IRON, 0, 0.72, 0, 0.26, 0.03, 0.26, 'gloss', 12); }],
  extinguisher: ['board', [0.2, 0.55, 0.16], (p) => { p.cyl(0xc8201a, 0, 0, 0, 0.075, 0.42, 0.075, 'gloss'); p.cyl(0xc8201a, 0, 0.42, 0, 0.075, 0.05, 0.03, 'gloss'); p.box(IRON, 0, 0.47, 0, 0.12, 0.05, 0.04); p.face(WHITE, 0, 0.15, -0.078, 0.08, 0.12); }],
  linen: ['cabinet', SH, shelf([['soap', 'towels'], ['towels'], ['towels', 'soap'], ['towels']])],
} satisfies Record<string, Entry>;
export type Food = keyof typeof FOOD;
