import { Mesher, rgb, shade, type Mat } from '../mesher.ts';
import { bottleRank, finer, onShelf, onTable, inCase } from '../v2/tpl-shops-goods.ts';
import { isOn } from '../v2/adopt-on.ts';
import { drawFixture } from '../v2/tpl-shops-fixtures.ts';
import { drawTableware } from '../v2/tpl-shops-tableware.ts';
import type { Goods, Ware, Wared } from './wares.ts';

let shopGoods = false;

type V = [number, number, number];
const INK = 0x24252a, STEEL = 0xb4b8bc, WHITE = 0xeceae4, GOLD = 0xd8aa48, SILVER = 0xc8ccd2, BRASS = 0xc4a050, OAK = 0xb88a5a, SHINE = 0xffffff;
const lit = (c: number, k = 0.7) => shade(c, k);
const pick = (l: number[], i: number) => l[Math.abs(Math.floor(i)) % l.length];

const PAL: Record<Goods, number[]> = {
  jewelry: [GOLD, SILVER, 0xc88a70, GOLD], coins: [GOLD, SILVER, 0xb06a3a, SILVER], cards: [0xc83a3a, 0x2a6ac0, 0xe8b830, 0x3a9a5a],
  pipes: [0x30b0c8, 0xd04aa0, 0x60c050, 0xe8a030, 0x8060e0, 0x90d8e8], tobacco: [0x8a2a24, 0xc8a050, 0x3a5a3a, 0x6a4028, 0xd8ccb0],
  frames: [INK, 0x6a3a20, 0xa83a3a, 0x2a508a, 0xb8964a], devices: [0xf0f0f0, 0x30343a, 0x4a78b8, 0xd8d8d8, 0xd86a30],
  games: [0xc8382c, 0x2f6ab4, 0xe8b42a, 0x3c8a48, 0x7a4a9a, 0xe07a2a], crafts: [0xc8704a, 0x5a8a8a, 0xe0d4b8, 0x8a9a5a, 0xd8aa48, 0x6a5a7a],
  candles: [0xf0e4c8, 0xd89080, 0x90a890, 0xe0b860, 0xa8a0c8], cartons: [0xb89060, 0xa88050, 0x3a5a8a, 0xc8a070, 0xb83a2a, 0xd8a020],
  paint: [0xd8d8d4, 0xc85a48, 0x4a7aa8, 0x7aa070, 0xe0b860, 0x9a7aa8], beauty: [0xd87090, 0xf0e8e8, 0x8a50a0, 0xe8c0a0, 0x30282c, 0x60a8a8],
  remedies: [0xf2f2f0, 0xf2f2f0, 0xd8e6f0, 0xe87a20, 0xf2f2f0, 0xe8e0f0], yarn: [0xc04a4a, 0x3a7aa8, 0xe0b040, 0x5a9a6a, 0x9a5aa0, 0xe8e0d0, 0xe88a60],
  bottles: [0x3a4a20, 0x8a6a20, 0x4a2a18, 0xc8c8b8, 0x6a7a2a], hats: [0x4a3a30, 0xd8c088, 0x7a7a80, 0x8a2a34, 0x2a3a5a, 0xa88050],
  media: [0xc84a3a, 0x2a2a2e, 0xe0c060, 0x3a6a9a, 0xe8e4dc, 0x6a8a5a], gear: [0xd83a2a, 0x2a2c30, 0x2a80c0, 0xa8c830, 0xe8e8e8, 0xf08a20],
  cloth: [0x3a4a6a, 0xd8d0c0, 0x8a4a40, 0x5a6a50, 0x2a2a2e, 0xc8a070], plants: [0xb8683e, 0xe8e4dc, 0x5a7a8a, 0x7a8a5a],
  flowers: [0xd83a50, 0xf0c030, 0xe88aa8, 0xf4f0e8, 0x9a60c8, 0xf08a30], machines: [0x8a8e94, 0xa83a3a, 0x3a5a8a, 0x6a4a8a, 0xd8d8d4],
  liquor: [0x9a5418, 0xc07a28, 0xd0d4c8, 0x4a1420, 0x3a4a22, 0xb8a860, 0x6a1a24, 0x8aa8b8],
};
const GREENS = [0x3e7a34, 0x2e6030, 0x5a8e3a, 0x467c48];
const FRAMES = [0xc8322a, 0x1f6ab0, 0x2a2c30, 0x2a9a80, 0xe89a20, 0xe8e8e4, 0x7a3a9a];
const RUGS: [number, number, number][] = [[0x8a2a24, 0x26365e, 0xd8c098], [0x26365e, 0x9a3a2a, 0xc8b088], [0xb0602a, 0x4a3a2a, 0xe0c8a0], [0x5a2a3a, 0x3a6a6a, 0xd8b878], [0xcbb894, 0x8a4a34, 0x3a4a6a]];
const DRAPES = [0x8a3a34, 0xd8ccb0, 0x3a5468, 0x7a8460, 0xc89a50, 0x6a5a6e, 0xa8b8c0];

class Pen {
  M: Mesher; fine: boolean; seed: number;
  constructor(M: Mesher, fine: boolean, seed: number) { this.M = M; this.fine = fine; this.seed = seed; }
  r(i: number, j = 0) { const s = Math.sin(i * 12.9898 + j * 78.233 + this.seed * 37.719) * 43758.5453; return s - Math.floor(s); }
  of(l: number[], i: number, j = 0) { return l[Math.floor(this.r(i, j) * l.length)]; }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint') { this.M.box(m, c, x, y, z, w, h, d, 'b'); }
  cap(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint') { this.M.box(m, c, x, y, z, w, h, d, ''); }
  face(c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]); }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, n = 8, m: Mat = 'paint') { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? n : Math.min(n, 6)); }
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, m: Mat = 'paint') { this.M.ball(m, c, x, y, z, rx, ry, rz, this.fine ? 6 : 5); }
  rod(c: number, a: V, b: V, t = 0.03, m: Mat = 'paint') { this.M.rod(m, c, a, b, t); }
  at(x = 0, z = 0, q = 0) { this.M.place(x, 0, z, (q * Math.PI) / 2); return this; }

  disc(c: number, x: number, y: number, z: number, rx: number, ry = rx, t = 0, n = 10, m: Mat = 'paint', both = true) {
    const b = this.M.buf(m), C = rgb(c);
    for (const s of both ? [-1, 1] : [-1]) {
      const o = this.M.vert(b, x, y, z + (s * t) / 2, 0, 0, s, 0, 0, C);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
        this.M.vert(b, x + u, y + v, z + (s * t) / 2, 0, 0, s, u, v, C);
        if (i) s > 0 ? b.idx.push(o, o + i, o + i + 1) : b.idx.push(o, o + i + 1, o + i);
      }
    }
    if (t <= 0) return;
    const o = b.n;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a);
      this.M.vert(b, x + u * rx, y + v * ry, z - t / 2, u, v, 0, a * rx, 0, C);
      this.M.vert(b, x + u * rx, y + v * ry, z + t / 2, u, v, 0, a * rx, t, C);
      if (i) { const k = o + i * 2; b.idx.push(k - 2, k, k - 1, k, k + 1, k - 1); }
    }
  }
  ring(c: number, x: number, y: number, z: number, r: number, t: number, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2;
      this.rod(c, [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(e) * r, y + Math.sin(e) * r, z], t);
    }
  }
  legs(c: number, w: number, d: number, h: number, t = 0.05) { for (const i of [-1, 1]) for (const j of [-1, 1]) this.box(c, (i * (w - t)) / 2, 0, (j * (d - t)) / 2, t, h, t); }
  body(c: number, w: number, h: number, d: number, top = 0xd8d0c0) {
    this.box(INK, 0, 0, 0.02, w - 0.08, 0.1, d - 0.1);
    this.box(c, 0, 0.1, 0.01, w - 0.03, h - 0.14, d - 0.06);
    this.cap(top, 0, h - 0.04, 0, w, 0.04, d);
  }
  carcass(c: number, w: number, h: number, d: number, back: number, rows: number, base = 0.12, lid = true) {
    const z = back - d / 2, step = (h - base - (lid ? 0.04 : 0)) / rows;
    this.box(shade(c, 0.75), 0, 0, back - 0.015, w, h, 0.03);
    for (const s of [-1, 1]) this.box(c, s * (w / 2 - 0.02), 0, z, 0.04, h, d);
    this.box(c, 0, 0, z, w - 0.08, base, d);
    const ys: number[] = [];
    for (let i = 0; i < rows; i++) { const y = base + i * step; if (i) this.cap(c, 0, y - 0.03, z, w - 0.08, 0.03, d - 0.04); ys.push(y); }
    if (lid) this.cap(c, 0, h - 0.04, z, w, 0.04, d);
    return { ys, step: step - 0.03 };
  }
  screen(x: number, y: number, z: number, w = 0.48, h = 0.3) {
    this.box(INK, x, y, z, 0.06, 0.12, 0.06);
    this.box(INK, x, y + 0.1, z, w, h, 0.03);
    this.M.quad('glow', lit(0x8ab4d8, 0.55), [x - w / 2 + 0.02, y + 0.12, z + 0.02], [w - 0.04, 0, 0], [0, h - 0.04, 0]);
  }
}

const PITCH: Record<Goods, number> = { jewelry: 0.36, coins: 0.3, cards: 0.22, pipes: 0.26, tobacco: 0.2, frames: 0.3, devices: 0.28, games: 0.34, crafts: 0.32, candles: 0.2, cartons: 0.42,
  paint: 0.26, beauty: 0.14, remedies: 0.2, yarn: 0.18, bottles: 0.14, hats: 0.42, media: 0.36, gear: 0.3, cloth: 0.38, plants: 0.3, flowers: 0.34, machines: 0.42, liquor: 0.13 };

function stock(p: Pen, g: Goods, row: number, w: number, y: number, z: number, d: number, room: number) {
  const P = PAL[g], x0 = -w / 2, dep = Math.min(d - 0.08, 0.3);
  if (!p.fine) { p.box(p.of(P, row, 9), 0, y, z, w - 0.04, room * 0.55, dep * 0.8); return; }
  if (g === 'liquor') return bottles(p, row, w, y, z - 0.06, Math.min(room - 0.05, 0.34));
  const n = Math.max(1, Math.floor(w / PITCH[g])), s = w / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * s, k = row * 31 + i, c = p.of(P, Math.floor(i / (s < 0.3 ? 3 : 1)), row), q = p.r(k, 3), H = room - 0.04;
    if (shopGoods && onShelf(p.M, g, c, x, y, z, s, H, dep, p.r(Math.floor(i / (s < 0.3 ? 3 : 1)), row + 5), i < n - 1)) continue;
    switch (g) {
      case 'jewelry': p.cyl(c, x, y, z, 0.05, 0.12, 0.07, 6); p.ball(q > 0.5 ? WHITE : 0x2a3040, x, y + Math.min(H, 0.3) * 0.7, z, 0.09, 0.09, 0.05); p.top(c, x, y + 0.002, z - 0.12, 0.16, 0.06); break;
      case 'coins': case 'cards': case 'media': p.box(c, x, y, z + 0.04, s * 0.85, Math.min(H, 0.3), 0.02); p.face(p.of(P, k, 5), x, y + 0.06, z + 0.025, s * 0.5, Math.min(H, 0.3) * 0.5); break;
      case 'pipes': pipe(p, c, x, y, z, Math.min(H, 0.22 + q * 0.16)); break;
      case 'tobacco': {
        const bh = 0.05 + q * 0.03;
        for (let j = 0; j < Math.min(4, Math.floor(H / 0.07)); j++) p.box(j % 2 ? shade(c, 0.85) : c, x, y + j * bh, z, s * 0.86, bh - 0.006, dep * 0.6);
        break;
      }
      case 'frames': specs(p, c, x, y + 0.06, z); p.box(STEEL, x, y, z + 0.03, 0.02, 0.08, 0.04); break;
      case 'devices': p.box(c, x, y, z, s * 0.72, Math.min(H, 0.16 + p.r(row) * 0.1), 0.1); p.face(c > 0x808080 ? 0x30343a : 0xe8e8e8, x, y + 0.05, z - 0.054, s * 0.3, 0.08); break;
      case 'games': {
        if (row % 2) for (let j = 0; j < 5 && (j + 1) * 0.06 < H; j++) p.box(p.of(P, k * 7 + j), x, y + j * 0.065, z, s * 0.85, 0.06, dep * 0.9);
        else { const bh = Math.min(H, 0.3); p.box(c, x, y, z, s * 0.85, bh, 0.07); p.face(shade(c, 1.4), x, y + bh * 0.3, z - 0.039, s * 0.55, bh * 0.45); }
        break;
      }
      case 'crafts':
        if (q < 0.4) p.cyl(c, x, y, z, 0.06, Math.min(H, 0.26), 0.035, 7);
        else if (q < 0.75) p.cyl(c, x, y, z, 0.06, 0.09, 0.12, 8);
        else p.ball(c, x, y + 0.09, z, 0.1, 0.09, 0.1);
        break;
      case 'candles': p.cyl(c, x, y, z, 0.05, Math.min(H, 0.1 + q * 0.12), 0.05, 6); break;
      case 'cartons': p.box(c, x, y, z, s * 0.88, Math.min(H, 0.2 + q * 0.15), dep); p.face(WHITE, x, y + 0.08, z - dep / 2 - 0.004, s * 0.3, 0.06); break;
      case 'paint': { const bh = Math.min(H, 0.2), cc = p.of(P, row + Math.floor(i / 4), 1); p.cyl(0xc8ccd0, x, y, z, 0.09, bh, 0.09, 7); p.face(cc === 0xd8d8d4 ? P[1 + (row % 5)] : cc, x, y + bh * 0.25, z - 0.094, 0.12, bh * 0.5); break; }
      case 'beauty': p.cyl(c, x, y, z - 0.04, 0.04, Math.min(H, 0.16 + p.r(Math.floor(i / 3), row) * 0.1), 0.035, 5); p.box(INK, x, y + Math.min(H, 0.16 + p.r(Math.floor(i / 3), row) * 0.1), z - 0.04, 0.03, 0.03, 0.03); break;
      case 'remedies': {
        const grp = Math.floor(i / 2), bh = Math.min(H, 0.12 + p.r(grp, row) * 0.08);
        if (c === 0xe87a20) { p.cyl(c, x, y, z - 0.03, 0.06, bh, 0.06, 6); p.cyl(WHITE, x, y + bh, z - 0.03, 0.064, 0.03, 0.064, 6); }
        else { p.box(c, x, y, z, s * 0.8, bh, dep * 0.8); p.face(pick([0x2a6ab0, 0xc83a3a, 0x3a9a5a, 0x8a50a0, 0xe8a020], p.r(grp, row + 7) * 5), x, y + bh * 0.35, z - dep * 0.4 - 0.004, s * 0.8, bh * 0.3); }
        break;
      }
      case 'yarn': for (let j = 0; (j + 1) * 0.15 < H + 0.03; j++) p.box(shade(c, 0.9 + ((i + j) % 2) * 0.18), x, y + j * 0.15, z, s - 0.025, 0.13, dep * 0.8); break;
      case 'bottles': { const bh = Math.min(H - 0.1, 0.18); p.cyl(c, x, y, z - 0.03, 0.04, bh, 0.04, 6); p.cyl(c, x, y + bh, z - 0.03, 0.04, 0.08, 0.014, 5); break; }
      case 'hats': hat(p, p.of(P, k), x, y, z, q); break;
      case 'gear': if (row % 2) { p.ball(c, x, y + 0.09, z, 0.11, 0.09, 0.13); p.face(INK, x, y + 0.1, z - 0.132, 0.1, 0.02); } else p.box(c, x, y, z, s * 0.6, Math.min(H, 0.24), 0.05); break;
      case 'cloth': for (let j = 0; j < 4 && (j + 1) * 0.065 < H; j++) p.box(j % 2 ? shade(c, 1.1) : c, x, y + j * 0.065, z, s * 0.82, 0.058, dep * 0.9); break;
      case 'plants': potted(p, c, x, y, z, Math.min(0.3, H) / 0.4, k); break;
      case 'flowers': bouquet(p, p.of(P, k), x, y, z, Math.min(1, H / 0.45)); break;
      case 'machines': p.box(c, x, y, z, s * 0.8, Math.min(H, 0.28), dep); p.face(INK, x, y + 0.1, z - dep / 2 - 0.004, s * 0.5, 0.05); break;
      default: { const never: never = g; return never; }
    }
  }
}

const LABELS = [0xe8e0c8, 0x1e1e22, 0xa82a24, 0xe0b040, 0xf4f4f0, 0x2a4a8a];
function bottle(p: Pen, c: number, label: number, x: number, y: number, z: number, h: number) {
  p.cyl(c, x, y, z, 0.045, h * 0.62, 0.04, 4);
  p.face(c, x, y + h * 0.6, z, 0.034, h * 0.38);
  p.face(label, x, y + h * 0.16, z - 0.048, 0.06, h * 0.28);
}
function bottles(p: Pen, row: number, w: number, y: number, z: number, h: number) {
  const n = Math.max(1, Math.floor(w / PITCH.liquor)), s = w / n;
  for (let i = 0; i < n; i += 4) {
    const k = Math.min(4, n - i), x = -w / 2 + (i + k / 2) * s, c = p.of(PAL.liquor, i, row), label = p.of(LABELS, i, row + 9), bh = h * (0.82 + p.r(i, row) * 0.18);
    if (shopGoods && bottleRank(p.M, c, label, x, y, z, k, s, bh)) continue;
    p.box(shade(c, 0.55), x, y, z + 0.09, k * s - 0.03, bh * 0.6, 0.08);
    for (let j = 0; j < k; j++) bottle(p, c, label, -w / 2 + (i + j + 0.5) * s, y, z, bh);
  }
}

function pipe(p: Pen, c: number, x: number, y: number, z: number, h: number) {
  const g = lit(c, 0.6);
  p.cyl(g, x, y, z, 0.07, h * 0.35, 0.03, 6, 'glow');
  p.cyl(g, x, y + h * 0.35, z, 0.028, h * 0.6, 0.03, 6, 'glow');
  p.cyl(lit(0xffffff, 0.6), x, y + h * 0.95, z, 0.04, h * 0.05, 0.04, 6, 'glow');
}
function specs(p: Pen, c: number, x: number, y: number, z: number) {
  for (const s of [-1, 1]) p.face(c, x + s * 0.05, y, z, 0.08, 0.055);
  p.face(c, x, y + 0.035, z - 0.002, 0.03, 0.012);
}
function hat(p: Pen, c: number, x: number, y: number, z: number, q: number) {
  if (q < 0.25) { p.cyl(c, x, y, z, 0.1, 0.1, 0.08, 8); p.box(shade(c, 0.9), x, y, z - 0.13, 0.15, 0.015, 0.1); return; }
  p.cyl(c, x, y, z, q < 0.6 ? 0.18 : 0.15, 0.015, q < 0.6 ? 0.18 : 0.15, 10);
  p.cyl(shade(c, 0.45), x, y + 0.015, z, 0.102, 0.03, 0.1, 8);
  p.cyl(c, x, y + 0.045, z, 0.098, q > 0.85 ? 0.16 : 0.09, 0.085, 8);
}
function potted(p: Pen, c: number, x: number, y: number, z: number, k: number, i: number) {
  p.cyl(c, x, y, z, 0.07 * k, 0.14 * k, 0.1 * k, 7);
  const g = pick(GREENS, i);
  if (i % 3 === 0) p.cyl(g, x, y + 0.14 * k, z, 0.07 * k, 0.3 * k, 0.01, 5);
  else { p.ball(g, x, y + 0.25 * k, z, 0.15 * k, 0.13 * k, 0.15 * k); if (p.fine) p.ball(shade(g, 1.2), x + 0.07 * k, y + 0.32 * k, z - 0.04 * k, 0.08 * k); }
}
function bouquet(p: Pen, c: number, x: number, y: number, z: number, k = 1) {
  p.cyl(0x6a7a80, x, y, z, 0.08 * k, 0.18 * k, 0.11 * k, 7);
  p.cyl(GREENS[1], x, y + 0.18 * k, z, 0.09 * k, 0.14 * k, 0.15 * k, 6);
  if (!p.fine) { p.ball(c, x, y + 0.34 * k, z, 0.15 * k, 0.09 * k); return; }
  for (let i = 0; i < 6; i++) { const a = i * 2.4, r = i ? 0.1 : 0; p.ball(i % 3 === 2 ? shade(c, 1.2) : c, x + Math.cos(a) * r * k, y + (0.36 + (i ? 0 : 0.05)) * k, z + Math.sin(a) * r * k, 0.06 * k); }
}

function cased(p: Pen, g: Goods, w: number, y: number, d: number, H: number) {
  const P = PAL[g], rows = p.fine && d > 0.35 ? 2 : 1, n = Math.max(2, Math.floor(w / (p.fine ? (g === 'jewelry' || g === 'coins' ? 0.2 : 0.26) : 0.6)));
  const flatish = g === 'jewelry' || g === 'coins' || g === 'cards' || g === 'frames' || g === 'devices';
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w, z = ((j + 0.5) / rows - 0.5) * d, k = i * 5 + j, c = p.of(P, k), sw = w / n, sd = d / rows;
    const up = j * 0.05;
    if (up && flatish) p.box(0x3a3a44, x, y, z, sw * 0.9, up, sd * 0.85);
    const b = y + (flatish ? up : 0) + 0.003;
    if (!p.fine) { p.box(c, x, b, z, sw * 0.7, flatish ? 0.03 : H * 0.5, sd * 0.6); continue; }
    if (shopGoods && inCase(p.M, g, c, x, b, z, sw, H - 0.04, sd, p.r(k))) continue;
    switch (g) {
      case 'jewelry':
        if (p.r(k) < 0.45) { p.cyl(WHITE, x, b, z, 0.035, 0.08, 0.06, 6); p.ball(WHITE, x, b + 0.12, z, 0.07, 0.06, 0.035); p.cyl(c, x, b + 0.1, z, 0.062, 0.02, 0.066, 6, 'metal'); }
        else { p.top(0x2a2e48, x, b, z, sw * 0.8, sd * 0.75); for (let m = -1; m <= 1; m++) p.box(m ? c : 0x40c0a0, x + m * sw * 0.22, b, z, 0.025, 0.025, 0.025, 'metal'); }
        break;
      case 'coins': p.top(0x6a1a24, x, b, z, sw * 0.85, sd * 0.8); for (const m of [-1, 1]) for (const o of [-1, 1]) p.cyl(c, x + m * 0.035, b, z + o * 0.035, 0.028, 0.01, 0.028, 6, 'metal'); break;
      case 'cards': for (const m of [-1, 1]) { p.top(WHITE, x + m * sw * 0.22, b, z, 0.07, 0.1); p.top(c, x + m * sw * 0.22, b + 0.003, z, 0.05, 0.07); } break;
      case 'frames': for (const m of [-1, 1]) p.box(c, x + m * 0.045, b, z, 0.07, 0.03, 0.06); break;
      case 'devices': p.box(p.r(k, 2) < 0.5 ? 0xd8d8dc : INK, x, b, z, 0.09, 0.015, 0.16); p.top(lit(0x5a8ac8, 0.5), x, b + 0.019, z, 0.075, 0.14, 'glow'); break;
      case 'pipes': pipe(p, c, x, b, z, Math.min(H - 0.04, 0.14 + p.r(k) * 0.2)); break;
      case 'tobacco': p.box(c, x, b, z, sw * 0.8, 0.08 + j * 0.06, sd * 0.7); p.top(GOLD, x, b + 0.083 + j * 0.06, z, sw * 0.3, sd * 0.3); break;
      case 'games': p.box(c, x, b, z, sw * 0.75, 0.1 + p.r(k) * (H - 0.16), sd * 0.7); break;
      case 'hats': hat(p, c, x, b, z, p.r(k)); break;
      case 'plants': potted(p, c, x, b, z, Math.min(0.7, H / 0.45), k); break;
      case 'flowers': bouquet(p, c, x, b, z, Math.min(0.8, H / 0.45)); break;
      case 'crafts': case 'candles': case 'cartons': case 'paint': case 'beauty': case 'remedies': case 'yarn': case 'bottles': case 'media': case 'gear': case 'cloth': case 'machines': case 'liquor':
        if (i % 2) p.cyl(c, x, b, z, 0.06, Math.min(H - 0.05, 0.12 + p.r(k) * 0.12), 0.045, 7); else p.box(c, x, b, z, sw * 0.7, Math.min(H - 0.05, 0.1), sd * 0.65);
        break;
      default: { const never: never = g; return never; }
    }
  }
}

function spread(p: Pen, g: Goods, w: number, y: number, d: number) {
  const P = PAL[g];
  if (g === 'devices') {
    const n = Math.max(2, Math.floor(w / 0.55));
    for (let i = 0; i < n; i++) for (const s of [0, 2]) {
      p.at(0, 0, s);
      const x = ((i + 0.5) / n - 0.5) * w, z = -d / 4;
      p.box(SILVER, x, y, z - 0.03, 0.32, 0.015, 0.2, 'metal');
      p.box(INK, x, y, z + 0.08, 0.32, 0.2, 0.015); p.face(lit(pick([0x5a8ad8, 0xd87a5a, 0x5ab8a8], i + s), 0.55), x, y + 0.02, z + 0.07, 0.28, 0.16, 'glow');
    }
    p.at(); return;
  }
  if (g === 'machines') {
    const n = Math.max(1, Math.floor(w / 0.75));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w, c = p.of([WHITE, 0xd8d0c0, 0x8ab0c0, 0xc85a5a], i);
      p.box(c, x, y, 0, 0.42, 0.08, 0.2); p.box(c, x + 0.14, y + 0.08, 0, 0.12, 0.24, 0.14); p.cap(c, x, y + 0.24, 0, 0.4, 0.1, 0.14); p.cap(c, x - 0.16, y + 0.16, 0, 0.08, 0.1, 0.12);
    }
    return;
  }
  const nx = Math.max(1, Math.round(w / (p.fine ? (g === 'games' || g === 'cloth' || g === 'cartons' || g === 'media' ? 0.4 : 0.3) : 0.8))), nz = Math.max(1, Math.round(d / (p.fine ? 0.32 : 0.9)));
  const sw = w / nx, sd = d / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = ((i + 0.5) / nx - 0.5) * w, z = ((j + 0.5) / nz - 0.5) * d, k = i * 11 + j, c = p.of(P, k), q = p.r(k, 1);
    if (!p.fine) { p.box(c, x, y, z, sw * 0.7, 0.15, sd * 0.7); continue; }
    if (shopGoods && onTable(p.M, g, c, x, y, z, sw, sd, q)) continue;
    switch (g) {
      case 'plants': potted(p, c, x, y, z, 1 + q * 0.5 + (nz > 2 && j === 1 ? 0.8 : 0), k); break;
      case 'flowers': bouquet(p, c, x, y, z, 1 + q * 0.2); break;
      case 'hats': p.cyl(OAK, x, y, z, 0.02, 0.12 + q * 0.3, 0.02, 5); hat(p, c, x, y + 0.12 + q * 0.3, z, q); break;
      case 'yarn': p.ball(c, x, y + 0.09, z, 0.11, 0.09); if (q > 0.5) p.ball(p.of(P, k, 4), x + 0.04, y + 0.22, z, 0.09); break;
      case 'candles': case 'bottles': case 'beauty': case 'paint': case 'remedies': {
        const r = g === 'paint' ? 0.09 : 0.05, hh = 0.1 + q * 0.14;
        for (const m of r < 0.06 ? [-1, 1] : [0]) p.cyl(g === 'paint' ? 0xc8ccd0 : c, x + m * 0.065, y, z + m * 0.04, r, hh, r, 6);
        p.cyl(g === 'paint' ? c : WHITE, x + (r < 0.06 ? -0.065 : 0), y + hh, z - (r < 0.06 ? 0.04 : 0), r * 1.02, 0.015, r, 6);
        break;
      }
      case 'games': case 'cloth': case 'media': case 'cartons': case 'cards': {
        const many = 1 + Math.floor(q * 4);
        for (let m = 0; m < many; m++) p.box(g === 'cloth' ? shade(c, 0.9 + (m % 2) * 0.15) : p.of(P, k * 3 + m), x, y + m * 0.065, z, sw * 0.78, 0.06, sd * 0.78);
        break;
      }
      case 'gear': p.ball(c, x, y + 0.09, z, 0.11, 0.1, 0.13); break;
      case 'pipes': pipe(p, c, x, y, z, 0.25 + q * 0.2); break;
      case 'jewelry': case 'coins': case 'tobacco': case 'frames': p.box(c, x, y, z, sw * 0.6, 0.06, sd * 0.6); break;
      case 'liquor': bottle(p, c, p.of(LABELS, k), x, y, z, 0.32); break;
      case 'crafts':
        if (q < 0.35) p.cyl(c, x, y, z, 0.06, 0.3, 0.04, 7);
        else if (q < 0.7) p.cyl(c, x, y, z, 0.07, 0.1, 0.13, 8);
        else p.ball(c, x, y + 0.1, z, 0.11, 0.11);
        break;
      default: { const never: never = g; return never; }
    }
  }
}

 
function bicycle(p: Pen, c: number, x: number, y: number, z: number, k = 1) {
  const R = 0.32 * k, A: V = [x - 0.52 * k, y + R, z], F: V = [x + 0.52 * k, y + R, z], K: V = [x - 0.06 * k, y + 0.29 * k, z], S: V = [x - 0.24 * k, y + 0.8 * k, z], T: V = [x + 0.32 * k, y + 0.82 * k, z], L: V = [x + 0.36 * k, y + 0.68 * k, z];
  for (const W of [A, F]) {
    if (p.fine) {
      p.ring(INK, W[0], W[1], z, R - 0.015, 0.035, 14);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; p.rod(STEEL, [W[0] - Math.cos(a) * R, W[1] - Math.sin(a) * R, z], [W[0] + Math.cos(a) * R, W[1] + Math.sin(a) * R, z], 0.008, 'metal'); }
    } else p.disc(INK, W[0], W[1], z, R, R, 0, 10);
  }
  p.rod(c, K, S, 0.04); p.rod(c, S, T, 0.04); p.rod(c, K, L, 0.045); p.rod(c, F, T, 0.035); p.rod(c, A, S, 0.025); p.rod(c, A, K, 0.025);
  p.box(INK, S[0] - 0.03, S[1] + 0.08, z, 0.24 * k, 0.05, 0.12); p.rod(INK, S, [S[0] - 0.03, S[1] + 0.09, z], 0.025);
  p.rod(INK, T, [T[0] - 0.02, T[1] + 0.14, z], 0.03); p.box(INK, T[0] - 0.02, T[1] + 0.13, z, 0.035, 0.035, 0.5 * k);
  if (p.fine) p.disc(0x55585e, K[0], K[1], z, 0.09 * k, 0.09 * k, 0, 8);
}
function scooter(p: Pen, c: number, x: number, y: number) {
  for (const s of [-0.55, 0.6]) p.disc(INK, x + s, y + 0.22, 0, 0.22, 0.22, 0.1, 12);
  p.box(c, x - 0.4, y + 0.3, 0, 0.8, 0.38, 0.32); p.box(INK, x - 0.35, y + 0.68, 0, 0.65, 0.1, 0.28); p.box(c, x + 0.15, y + 0.25, 0, 0.45, 0.1, 0.32);
  p.rod(c, [x + 0.38, y + 0.3, 0], [x + 0.4, y + 0.9, 0], 0.2); p.rod(STEEL, [x + 0.6, y + 0.22, 0], [x + 0.42, y + 1.0, 0], 0.06, 'metal');
  p.box(INK, x + 0.42, y + 1.02, 0, 0.05, 0.04, 0.6); p.box(lit(0xfff0c0), x + 0.53, y + 0.88, 0, 0.04, 0.1, 0.14, 'glow');
}
function guitar(p: Pen, i: number, x: number, y: number, z: number) {
  const c = p.of([0xc88a3a, 0xb02a24, 0x2a2a2e, 0xe8d8b0, 0x2a5a9a, 0x8a4a22, 0x3a8a7a], i), wood = i % 2 === 0;
  p.disc(c, x, y, z, 0.18, 0.16, 0.07, p.fine ? 12 : 8, 'paint', false);
  p.disc(c, x, y + 0.2, z - 0.003, 0.13, 0.12, 0.07, p.fine ? 10 : 6, 'paint', false);
  p.box(0x4a2e1c, x, y + 0.18, z - 0.02, 0.055, 0.62, 0.04); p.box(c, x, y + 0.8, z - 0.02, 0.085, 0.16, 0.03);
  if (!p.fine) return;
  if (wood) p.disc(INK, x, y + 0.12, z - 0.042, 0.05, 0.05, 0, 8, 'paint', false);
  else for (const v of [0.02, 0.14]) p.face(WHITE, x, y + v, z - 0.042, 0.09, 0.03);
  p.face(INK, x, y - 0.07, z - 0.042, 0.12, 0.025);
}
function rug(p: Pen, i: number, x: number, y: number, z: number, w: number, h: number) {
  const [a, b, c] = RUGS[Math.floor(p.r(i, 4) * RUGS.length)];
  p.face(a, x, y, z, w, h); p.face(b, x, y + 0.08, z - 0.004, w - 0.16, h - 0.16); p.face(c, x, y + 0.16, z - 0.008, w - 0.32, h - 0.32); p.face(a, x, y + 0.2, z - 0.012, w - 0.4, h - 0.4);
  p.disc(b, x, y + h / 2, z - 0.016, w * 0.25, h * 0.25, 0, 4, 'paint', false);
  if (p.fine) p.disc(c, x, y + h / 2, z - 0.02, w * 0.1, h * 0.1, 0, 4, 'paint', false);
}
function drape(p: Pen, c: number, x: number, y: number, z: number, w: number, h: number) {
  const n = p.fine ? Math.max(3, Math.round(w / 0.1)) : 2;
  for (let i = 0; i < n; i++) p.box(shade(c, i % 2 ? 0.8 : 1.05), x - w / 2 + ((i + 0.5) * w) / n, y, z + (i % 2) * 0.03, w / n, h, 0.05);
}
function lampShade(p: Pen, c: number, x: number, y: number, z: number, r: number) {
  p.cyl(c, x, y, z, r * 0.45, 0.04, r * 0.35);
  p.ball(c, x, y + 0.16, z, r * 0.5, 0.14);
  p.cyl(lit(0xffd8a0, 0.6), x, y + 0.3, z, r, 0.22, r * 0.7, 10, 'glow');
}
function sampler(p: Pen, c: number, x: number, y: number, z: number, w: number, h: number, i: number) {
  p.face(c, x, y, z, w, h);
  if (!p.fine) return;
  if (i % 3 === 0) for (let v = y + 0.14; v < y + h - 0.05; v += 0.14) p.face(shade(c, 0.72), x, v, z - 0.004, w, 0.012);
  else if (i % 3 === 1) for (let u = 1; u < 3; u++) { p.face(shade(c, 0.7), x - w / 2 + (u * w) / 3, y, z - 0.004, 0.012, h); p.face(shade(c, 0.7), x, y + (u * h) / 3, z - 0.004, w, 0.012); }
}
const FLOORS = [0xa87a4a, 0x6a4630, 0xc8a878, 0x9a9a94, 0xd8d4cc, 0x7a8490, 0x8a6a5a, 0x5a5e66, 0xb8a890];

function booth(p: Pen, w: number, h: number, d: number, c: number, sign: number, cross: boolean) {
  const top = 1.0, hd = d / 2, fascia = Math.min(0.4, (h - top) * 0.3);
  p.body(c, w, top, d);
  p.face(shade(c, 0.8), 0, 0.2, -hd + 0.036, w - 0.3, 0.6);
  const n = Math.max(1, Math.round(w / 2.2)), s = w / n, z = -hd + 0.1, sill = top + 0.3;
  for (let i = 0; i <= n; i++) p.box(STEEL, -w / 2 + 0.03 + (i * (w - 0.06)) / n, top, z, 0.06, h - fascia - top, 0.06, 'metal');
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * s;
    p.face(SHINE, x, sill, z, s, h - fascia - sill, 'glass');
    p.M.quad('glass', SHINE, [x - s / 2, sill, z + 0.005], [s, 0, 0], [0, h - fascia - sill, 0]);
    for (const e of [-1, 1]) p.box(0xdde4e8, x + e * (s / 2 - s * 0.11), top, z, s * 0.22, 0.3, 0.03);
    p.cap(STEEL, x, sill, z, s, 0.03, 0.04, 'metal');
    p.screen(x + s * 0.18, top, hd - 0.3, 0.42, 0.28);
    if (cross && p.fine) for (let j = 0; j < 3; j++) p.box(WHITE, x - s * 0.2 + j * 0.03, top, hd - 0.2 - j * 0.07, 0.14, 0.2, 0.05);
    else if (!cross) p.box(INK, x - s * 0.15, top, hd - 0.25, 0.2, 0.08, 0.15);
  }
  p.cap(sign, 0, h - fascia, z, w, fascia, 0.12);
  const mid = h - fascia / 2, a = fascia * 0.34;
  for (const [zz, q] of [[z - 0.065, -1], [z + 0.065, 1]] as const) {
    const f = (u: number, v: number, fw: number, fh: number) => p.M.quad('glow', lit(0xffffff, 0.75), [u - (q * fw) / 2, v, zz], [q * fw, 0, 0], [0, fh, 0]);
    if (cross) { f(0, mid - a, a * 0.7, a * 2); f(0, mid - a * 0.35, a * 2, a * 0.7); }
    else f(0, mid - a * 0.3, w * 0.5, a * 0.6);
  }
}

function staffDesk(p: Pen, w: number, h: number, d: number, c: number, both: boolean) {
  const pair = both && w >= 1.3;
  const hd = d / 2, work = 0.76;
  p.box(INK, 0, 0, -hd + 0.08, w, 0.1, 0.1);
  p.box(c, 0, 0.1, -hd + 0.06, w, h - 0.14, 0.08);
  p.face(shade(c, 1.25), 0, h - 0.4, -hd + 0.016, w - 0.04, 0.08);
  p.cap(WHITE, 0, h - 0.04, -hd + 0.15, w, 0.04, 0.3);
  p.cap(WHITE, 0, work - 0.04, 0.05, w, 0.04, d - 0.1);
  for (const s of [-1, 1]) p.box(c, s * (w / 2 - 0.04), 0, 0.05, 0.08, work - 0.04, d - 0.1);
  const n = Math.max(1, Math.floor(w / (pair ? 1.35 : 1.25)));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    const o = pair ? -0.2 : 0;
    p.screen(x + o, work, 0, 0.5, 0.44);
    if (pair) p.screen(x + 0.3, work, 0.04, 0.44, 0.44);
    if (p.fine) p.box(INK, x + o, work, hd - 0.14, 0.4, 0.02, 0.13);
  }
}

 
export function drawWare(M: Mesher, it: Wared, fine = true): boolean {
  if (drawTableware(M, it, fine) || drawFixture(M, it, fine)) return true;
  if (!it.fix?.includes('~')) return false;
  const [what, goods, hex] = it.fix.split('~') as [Ware, Goods, string], c = parseInt(hex, 16), { w, h, d } = it, hw = w / 2, hd = d / 2, t = it.tint;
  shopGoods = isOn('tpl-shops');
  const m = shopGoods ? finer(c, fine) : new Mesher(), p = new Pen(m, fine, (t % 4) + 1 + (c % 7));
  switch (what) {
    case 'till':
      p.body(c, w, h, d);
      p.face(shade(c, 0.82), 0, 0.25, -hd + 0.036, w - 0.2, h - 0.45);
      for (let i = 0, n = Math.max(1, Math.round(w / 2.2)); i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w + (n === 1 ? w * 0.12 : 0); p.screen(x, h, 0.05, 0.4, 0.28); p.box(STEEL, x - 0.35, h, -0.15, 0.1, 0.06, 0.16, 'metal'); }
      if (goods === 'cartons') for (let i = 0; w > 1.7 && i < 2; i++) p.box(pick(PAL.cartons, i), -hw + 0.25, h + i * 0.18, 0.12, 0.34 - i * 0.08, 0.18, 0.28);
      break;
    case 'showcase': case 'casetill': {
      const fine2 = goods === 'jewelry' || goods === 'coins' || goods === 'cards' || goods === 'frames' || goods === 'devices', H = fine2 ? 0.24 : 0.5, base = h - H;
      p.body(c, w, base, d, fine2 ? 0x2e3040 : 0x5a5c64);
      p.top(fine2 ? 0x6a6a78 : 0x8a8c94, 0, base + 0.002, 0, w - 0.04, d - 0.04);
      cased(p, goods, w - 0.12, base + 0.004, d - 0.12, H);
      for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(STEEL, i * (hw - 0.012), base, j * (hd - 0.012), 0.022, H, 0.022, 'metal');
      for (const j of [-1, 1]) p.box(STEEL, 0, h - 0.015, j * (hd - 0.012), w, 0.015, 0.022, 'metal');
      p.box(lit(0xfff2d8, 0.7), 0, h - 0.04, -hd + 0.04, w - 0.08, 0.02, 0.02, 'glow');
      m.box('glass', SHINE, 0, base, 0, w - 0.01, H - 0.005, d - 0.01, 'b');
      if (what === 'casetill') p.screen(hw - 0.35, h, 0.1, 0.36, 0.24);
      break;
    }
    case 'cabinet': {
      const { ys, step } = p.carcass(c, w, h, d, hd, 4, 0.45, true);
      p.face(goods === 'pipes' ? 0x181820 : 0x6a6670, 0, 0.45, hd - 0.035, w - 0.08, h - 0.5);
      ys.forEach((y, i) => {
        if (goods === 'pipes') p.face(lit(0x5a3a9a, 0.35), 0, y, hd - 0.04, w - 0.1, step);
        p.box(lit(0xfff0d8), 0, y + step - 0.02, -hd + 0.05, w - 0.1, 0.015, 0.02, 'glow');
        stock(p, goods, i, w - 0.16, y, 0, d - 0.1, step);
      });
      p.face(SHINE, 0, 0.45, -hd, w - 0.06, h - 0.49, 'glass');
      p.box(STEEL, 0, 0.45, -hd, 0.025, h - 0.49, 0.02, 'metal');
      break;
    }
    case 'shelving': case 'holds': {
      const rows = goods === 'cartons' || goods === 'machines' ? 4 : goods === 'remedies' ? 6 : 5, { ys, step } = p.carcass(c, w, h, d, hd, rows);
      ys.forEach((y, i) => {
        if (what === 'shelving') { stock(p, goods === 'pipes' && i < 2 ? 'tobacco' : goods, i, w - 0.12, y, 0.01, d, step); return; }
        books(p, i, w - 0.12, y, 0, d - 0.12, step);
      });
      break;
    }
    case 'bins': {
      const { ys, step } = p.carcass(c, w, h, d, hd, 4, 0.15, false);
      ys.forEach((y, i) => stock(p, 'cartons', i, w - 0.12, y, 0.01, d, step));
      break;
    }
    case 'aisle': {
      p.box(c, 0, 0, 0, w, 0.12, d); p.box(shade(c, 0.8), 0, 0.12, 0, w, h - 0.12, 0.05);
      const rows = goods === 'remedies' || goods === 'liquor' ? 4 : 3, step = (h - 0.12) / rows;
      for (const q of [0, 2]) {
        p.at(0, 0, q);
        for (let i = 0; i < rows; i++) {
          const y = 0.12 + i * step;
          if (i) p.cap(c, 0, y - 0.03, -d / 4, w - 0.04, 0.03, d / 2 - 0.04);
          stock(p, goods, i + q * 3, w - 0.1, y, -d / 4, d / 2, step + (i === rows - 1 ? 0.05 : -0.03));
        }
      }
      p.at();
      break;
    }
    case 'island': {
      const top = Math.min(h, 0.8);
      if (goods === 'devices' || goods === 'plants' || goods === 'flowers' || goods === 'machines') { p.legs(shade(c, 0.8), w - 0.06, d - 0.06, top); p.cap(c, 0, top - 0.05, 0, w, 0.05, d); if (goods !== 'devices') p.cap(c, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1); }
      else p.body(c, w, top, d, shade(c, 1.15));
      spread(p, goods, w - 0.1, top, d - 0.1);
      break;
    }
    case 'bikes': case 'scooters': {
      p.box(c, 0, 0, 0, w, 0.08, d);
      const n = Math.max(1, Math.round(w / (what === 'bikes' ? 0.66 : 1)));
      for (let i = 0; i < n; i++) {
        p.at(((i + 0.5) / n - 0.5) * w, (i % 2 ? 0.06 : -0.06), 1);
        const col = FRAMES[(i * 3 + t) % FRAMES.length];
        if (what === 'bikes') { bicycle(p, col, 0, 0.08, 0, Math.min(1, (d - 0.1) / 1.75)); if (fine) p.box(STEEL, -0.5, 0.08, 0.05, 0.08, 0.2, 0.02, 'metal'); }
        else scooter(p, col, 0, 0.08);
      }
      p.at();
      break;
    }
    case 'bikewall':
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04);
      if (fine) for (let y = 0.2; y < h; y += 0.2) p.face(shade(c, 0.7), 0, y, hd - 0.044, w - 0.04, 0.015);
      for (let i = 0; i < (h > 2.1 ? 2 : 1); i++) bicycle(p, FRAMES[(i * 2 + t) % FRAMES.length], 0, 0.25 + i * 1.1, -0.04, Math.min(0.95, w / 1.9));
      break;
    case 'repair':
      p.box(INK, 0, 0, 0, 0.7, 0.04, d); p.box(0x2a5aa0, -0.25, 0.04, 0.15, 0.06, 1.4, 0.06); p.box(INK, -0.25, 1.3, 0.05, 0.06, 0.06, 0.3);
      bicycle(p, FRAMES[(t + 1) % FRAMES.length], 0, Math.max(0.1, h - 1.0), -0.1, 0.95);
      break;
    case 'guitars':
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(shade(c, 0.7), 0, 0, 0, w, 0.1, d);
      for (let row = 0; row < (h > 2 ? 2 : 1); row++) {
        const n = Math.max(1, Math.floor(w / 0.5));
        p.box(INK, 0, 0.85 + row * 1.08, hd - 0.08, w, 0.03, 0.08);
        for (let i = 0; i < n; i++) guitar(p, i + row * 5 + t, ((i + 0.5) / n - 0.5) * (w - 0.1), 0.32 + row * 1.08, -0.02);
      }
      break;
    case 'amps': {
      p.box(c, 0, 0, 0, w, 0.12, d);
      const n = Math.max(1, Math.floor(w / 0.75));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w, ah = Math.min(h - 0.12, 0.5 + p.r(i) * 0.3), aw = w / n - 0.12, body = i % 2 ? 0x6a5030 : INK;
        p.box(body, x, 0.12, 0, aw, ah, 0.32); p.face(0x9a9078, x, 0.18, -0.164, aw - 0.08, ah - 0.2); p.face(BRASS, x, 0.12 + ah - 0.11, -0.164, aw - 0.08, 0.06);
        if (fine) p.face(WHITE, x + aw * 0.2, 0.12 + ah - 0.24, -0.168, 0.12, 0.03);
      }
      break;
    }
    case 'keys':
      p.rod(INK, [-0.4, 0, 0], [0.4, h - 0.12, 0], 0.04); p.rod(INK, [0.4, 0, 0], [-0.4, h - 0.12, 0], 0.04);
      p.cap(INK, 0, h - 0.14, 0, w, 0.08, 0.36); p.top(WHITE, 0, h - 0.056, -0.09, w - 0.1, 0.15);
      if (fine) for (let i = 0; i < 28; i++) if (i % 7 !== 2 && i % 7 !== 6) p.top(INK, -hw + 0.07 + (i * (w - 0.12)) / 28, h - 0.052, -0.06, 0.018, 0.09);
      break;
    case 'drums': {
      const red = pick([0x8a1a20, 0x1a3a7a, 0x2a6a4a, 0xd8d4c8], t);
      p.box(0x3a3a40, 0, 0, 0, w, 0.04, d);
      p.disc(red, 0, 0.32, 0, 0.28, 0.28, 0.4, 14); p.disc(WHITE, 0, 0.32, -0.204, 0.25, 0.25, 0, 14, 'paint', false);
      for (const s of [-1, 1]) { p.cyl(red, s * 0.2, 0.66, 0, 0.15, 0.2, 0.15, 10); p.cyl(WHITE, s * 0.2, 0.86, 0, 0.155, 0.01, 0.155, 10); }
      p.cyl(red, 0.55, 0.25, 0.3, 0.2, 0.35, 0.2, 10); p.cyl(SILVER, -0.5, 0.62, 0.35, 0.17, 0.13, 0.17, 10, 'metal');
      for (const [x, y, z] of [[-0.7, 1.15, -0.1], [0.7, 1.25, -0.05], [-0.72, 0.88, 0.4]]) { p.rod(STEEL, [x, 0, z], [x, Math.min(y, h), z], 0.02, 'metal'); p.cyl(BRASS, x, Math.min(y, h) - 0.03, z, 0.22, 0.03, 0.05, 10, 'metal'); }
      p.cyl(INK, 0, 0.5, hd - 0.2, 0.16, 0.06); p.rod(STEEL, [0, 0, hd - 0.2], [0, 0.5, hd - 0.2], 0.04);
      break;
    }
    case 'crates': {
      p.legs(shade(c, 0.8), w - 0.1, d - 0.1, 0.62); p.cap(c, 0, 0.62, 0, w, 0.08, d); p.box(c, 0, 0.7, 0, w, 0.3, 0.04);
      const n = Math.max(1, Math.floor(w / 0.38)), s = w / n;
      for (const q of [0, 2]) {
        p.at(0, 0, q);
        p.box(c, 0, 0.7, -hd + 0.02, w, 0.1, 0.04);
        for (let i = 0; i <= n; i++) p.box(c, -hw + 0.015 + (i * (w - 0.03)) / n, 0.7, -hd / 2, 0.025, 0.14, hd - 0.04);
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * w, k = i + q * 9;
          p.box(INK, x, 0.7, -hd / 2 + 0.06, s - 0.07, 0.26, hd - 0.3);
          p.face(p.of(PAL.media, k), x, 0.7, -hd + 0.206, s - 0.07, 0.3);
          p.disc(p.of(PAL.media, k, 2), x, 0.88, -hd + 0.202, 0.08, 0.08, 0, 4, 'paint', false);
          if (fine) for (let j = 0; j < 5; j++) p.top(p.of(PAL.media, k * 5 + j), x, 0.964, -hd + 0.25 + (j * (hd - 0.36)) / 5, s - 0.08, 0.03);
        }
      }
      p.at();
      break;
    }
    case 'sleeves': {
      const { ys, step } = p.carcass(c, w, h, d, hd, 5, 0.1);
      if (!fine) { ys.forEach((y, i) => stock(p, 'media', i, w - 0.1, y, 0, d, step)); break; }
      ys.forEach((y, i) => {
        if (i < 3) {
          p.box(0x3a3430, 0, y, 0.02, w - 0.08, Math.min(step, 0.31), d - 0.12);
          for (let x = -hw + 0.05, j = 0; x < hw - 0.1; j++) { const bw = Math.min(0.03 + p.r(j, i) * 0.06, hw - 0.04 - x); p.face(p.of(PAL.media, j, i), x + bw / 2, y, 0.02 - (d - 0.12) / 2 - 0.004, bw - 0.005, Math.min(step, 0.31) - 0.01); x += bw + 0.01; }
        } else stock(p, 'media', i, w - 0.1, y, 0, d, step);
      });
      break;
    }
    case 'keywall': {
      p.box(0x2a3040, 0, 0.8, hd - 0.02, w, h - 0.8, 0.04); p.box(c, 0, 0, 0, w, 0.8, d);
      p.cap(0xd8d0c0, 0, 0.8, 0, w, 0.03, d);
      p.box(0x8a2a24, hw - 0.4, 0.83, -0.02, 0.4, 0.22, 0.2); p.box(STEEL, hw - 0.48, 1.05, -0.04, 0.12, 0.1, 0.12, 'metal');
      const nx = fine ? Math.floor((w - 0.1) / 0.075) : 6, ny = fine ? Math.floor((h - 1.25) / 0.14) : 3, sw = (w - 0.1) / nx, sh = (h - 1.22) / ny;
      const K = [BRASS, SILVER, BRASS, 0xc88a50, 0x3a7ac8, BRASS, 0xc83a3a, SILVER];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = ((i + 0.5) / nx - 0.5) * (w - 0.1), y = 1.18 + j * sh, col = p.of(K, Math.floor(i / 3), Math.floor(j / 2));
        if (!fine) { p.face(col, x, y, hd - 0.045, sw * 0.8, sh * 0.7); continue; }
        p.face(col, x, y + 0.065, hd - 0.05, 0.045, 0.04); p.face(col, x, y, hd - 0.05, 0.016, 0.066);
      }
      break;
    }
    case 'framewall': {
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(c, 0, 0, 0, w, 0.75, d); p.face(lit(0xf4f0e8, 0.5), 0, 0.85, hd - 0.044, w - 0.1, h - 0.95, 'glow');
      p.face(0x9aa8b4, 0, 0.9, hd - 0.048, 0.3, h - 1.05, 'metal');
      const nx = fine ? Math.max(1, Math.floor((w - 0.5) / 2 / 0.14)) : 2, ny = fine ? Math.floor((h - 1.1) / 0.16) : 3;
      for (const s of [-1, 1]) for (let j = 0; j < ny; j++) {
        const span = (w - 0.5) / 2, cx = s * (0.2 + span / 2), y = 0.95 + j * ((h - 1.1) / ny);
        p.face(0x8a8a90, cx, y, hd - 0.05, span, 0.012);
        for (let i = 0; i < nx; i++) specs(p, p.of(PAL.frames, i + s * 9, j), cx + ((i + 0.5) / nx - 0.5) * span, y + 0.02, hd - 0.056);
      }
      break;
    }
    case 'decks': {
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(shade(c, 0.7), 0, 0, 0, w, 0.4, d);
      const n = Math.max(1, Math.floor(w / 0.28)), rows = h > 2 ? 2 : 1, L = Math.min(0.8, (h - 0.6) / rows - 0.05);
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w, y = 0.55 + (j * (h - 0.55)) / rows, col = p.of(PAL.games, i, j);
        p.box(col, x, y + 0.08, hd - 0.1, 0.2, L - 0.16, 0.02);
        for (const e of [0.1, L - 0.1]) p.disc(col, x, y + e, hd - 0.112, 0.1, 0.1, 0, 8, 'paint', false);
        p.face(p.of([INK, WHITE, 0xe8c040], i, j + 4), x, y + L * 0.35, hd - 0.116, 0.12, L * 0.3);
      }
      break;
    }
    case 'chips': {
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(c, 0, 0, 0, w, 0.85, d);
      stock(p, 'paint', 0, w - 0.1, 0.85, -0.04, d, 0.2);
      const C = [0xc83a30, 0xe87a30, 0xe8c040, 0x7ab040, 0x3aa080, 0x3a80c0, 0x5a50a0, 0xa04a90], nx = fine ? 16 : 8, ny = fine ? 6 : 3, sw = (w - 0.1) / nx, sh = (h - 1.15) / ny;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const base = C[Math.floor((i / nx) * C.length)], f = 0.25 + (j / ny) * 0.7, mix = [16, 8, 0].reduce((o, s) => o | (Math.round(255 + (((base >> s) & 255) - 255) * f * (fine && i % 2 ? 0.75 : 1)) << s), 0);
        p.face(mix, ((i + 0.5) / nx - 0.5) * (w - 0.1), 1.1 + (ny - 1 - j) * sh, hd - 0.045, sw - 0.01, sh - 0.01);
      }
      break;
    }
    case 'screens': {
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(shade(c, 0.8), 0, 0, 0, w, 0.6, d);
      const nx = fine ? 3 : 2;
      for (let j = 0; j < 2; j++) for (let i = 0; i < nx; i++) {
        const sw = (w - 0.1) / nx, x = ((i + 0.5) / nx - 0.5) * (w - 0.1), y = 0.75 + j * 0.7, sh = Math.min(sw * 0.58, (h - 0.8) / 2 - 0.1);
        if (j && 0.75 + sh * 2 > h) continue;
        p.box(INK, x, y, hd - 0.07, sw - 0.08, sh, 0.04);
        p.face(lit(p.of([0x3a7ad0, 0xd07a4a, 0x4aa88a, 0x9a6ad0], i, j), 0.55), x, y + 0.02, hd - 0.094, sw - 0.12, sh - 0.04, 'glow');
        p.face(lit(0xe8b878, 0.5), x, y + 0.02, hd - 0.098, sw - 0.12, sh * 0.3, 'glow');
      }
      break;
    }
    case 'samples': case 'boards': {
      const wall = what === 'boards';
      if (wall) p.box(c, 0, 0, hd - 0.02, w, h, 0.04);
      else { p.box(c, 0, 0, 0, w, 0.1, d); p.box(c, 0, 0, 0, w, h, 0.1); }
      const n = wall ? 5 : 4, s = (w - 0.1) / n, rows = wall ? 3 : 1;
      for (const q of wall ? [0] : [0, 2]) {
        p.at(0, 0, q);
        for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
          const x = ((i + 0.5) / n - 0.5) * (w - 0.1), k = i + j * 7 + q * 5, bh = wall ? (h - 0.2) / rows : h - 0.2;
          sampler(p, p.of(FLOORS, k, 3), x, 0.1 + j * bh + 0.02, wall ? hd - 0.045 : -0.055, s - 0.04, bh - 0.04, k);
        }
        if (!wall) for (let i = 0; i < 3; i++) { const z = -0.12 - i * ((hd - 0.18) / 3); p.box(shade(p.of(FLOORS, i + q * 3, 8), 0.9), 0, 0.1, z, w - 0.2 - i * 0.1, (h - 0.4) * (0.8 - i * 0.22), 0.03); }
      }
      p.at();
      break;
    }
    case 'rugpile': {
      const n = fine ? 10 : 4, th = (Math.min(h, 0.6)) / n;
      for (let i = 0; i < n; i++) { const R = RUGS[Math.floor(p.r(i) * RUGS.length)], sw = w - p.r(i, 1) * 0.12, sd = d - p.r(i, 2) * 0.1; p.box(R[0], 0, i * th, 0, sw, th, sd); if (i % 2) p.box(R[2], 0, i * th + th * 0.3, 0, sw + 0.006, th * 0.3, sd * 0.9); }
      const y = n * th + 0.003, [a, b, e] = RUGS[t % RUGS.length], W = w - 0.14, D = d - 0.12;
      p.top(a, 0, y, 0, W, D); p.top(b, 0, y + 0.002, 0, W - 0.12, D - 0.12); p.top(e, 0, y + 0.004, 0, W - 0.24, D - 0.24); p.top(a, 0, y + 0.006, 0, W - 0.3, D - 0.3); p.top(b, 0, y + 0.008, 0, W * 0.35, D * 0.35); p.top(e, 0, y + 0.01, 0, W * 0.12, D * 0.12);
      break;
    }
    case 'rugrack':
      for (const s of [-1, 1]) { p.box(c, s * (hw - 0.04), 0, hd - 0.1, 0.08, h, 0.08); p.box(c, s * (hw - 0.04), 0, 0, 0.08, 0.06, d); }
      p.cap(c, 0, h - 0.08, hd - 0.1, w, 0.08, 0.08);
      for (let i = 2; i >= 0; i--) { const z = hd - 0.16 - (2 - i) * 0.05, rw2 = w - 0.3 - (2 - i) * 0.25, rh = h - 0.2 - (2 - i) * 0.15; p.cap(RUGS[0][0], 0.1 * i - 0.1, h - 0.08 - rh, z + 0.012, rw2, rh, 0.02); rug(p, i + t, 0.1 * i - 0.1, h - 0.08 - rh, z, rw2, rh); if (i === 2) { rug(p.at(0, 0, 2), i + t, -0.1, h - 0.08 - rh, -z - 0.026, rw2, rh); p.at(); } }
      break;
    case 'curtains': case 'drapebay': {
      const wall = what === 'curtains', z = wall ? hd - 0.1 : 0;
      p.box(c, 0, 0, 0, w, 0.08, d); p.box(0xe8e2d6, 0, 0.08, wall ? hd - 0.02 : 0, w - (wall ? 0 : 0.1), h - 0.08, 0.04);
      if (!wall) for (const s of [-1, 1]) p.box(c, s * (hw - 0.03), 0, 0, 0.06, h, 0.1);
      for (const q of wall ? [0] : [0, 2]) {
        p.at(0, 0, q);
        const zz = wall ? z : -0.1;
        p.cap(BRASS, 0, h - 0.1, zz, w - 0.1, 0.03, 0.03, 'metal');
        for (const s of [-1, 1]) drape(p, pick(DRAPES, t + q), s * (hw - 0.33), 0.1, zz, 0.5, h - 0.2);
        const bw = w - 1.25;
        if (bw > 0.2) { p.face(pick([0xd8ccb4, 0xb89870, 0xf0eee8], t + q), 0, h * 0.4, wall ? hd - 0.045 : -0.025, bw, h * 0.6 - 0.15); if (fine) for (let y = h * 0.4; y < h - 0.2; y += 0.08) p.face(0x8a7a66, 0, y, wall ? hd - 0.049 : -0.029, bw, 0.01); }
      }
      p.at();
      break;
    }
    case 'lamps': {
      p.body(c, w, 0.8, d);
      const n = Math.max(1, Math.floor(w / 0.5));
      for (let i = 0; i < n; i++) lampShade(p, p.of([BRASS, 0x3a6a8a, WHITE, 0x8a3a30, 0x4a7a5a], i), ((i + 0.5) / n - 0.5) * w, 0.8, (i % 2 ? 0.15 : -0.15) * d, 0.18);
      break;
    }
    case 'sconces': {
      p.box(c, 0, 0, hd - 0.02, w, h, 0.04); p.box(shade(c, 0.8), 0, 0, 0, w, 0.7, d);
      const n = Math.max(2, Math.floor(w / 0.5));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w, drop = 0.4 + ((i + t) % 3) * 0.2;
        if (h > 2) { p.box(INK, x, h - 0.04, 0, 0.03, 0.04, d); p.box(INK, x, h - drop, -0.02, 0.015, drop, 0.015); p.cyl(lit(i % 2 ? 0xffc890 : 0xffe8c8, 0.65), x, h - drop - 0.2, -0.02, 0.16, 0.22, i % 2 ? 0.04 : 0.12, 10, 'glow'); }
        p.box(BRASS, x, 0.95, hd - 0.08, 0.04, 0.1, 0.1, 'metal'); p.cyl(lit(0xffd8a0, 0.6), x, 1.0, hd - 0.2, 0.1, 0.16, 0.07, 8, 'glow');
      }
      break;
    }
    case 'flora': {
      p.box(c, 0, 0, hd - 0.03, w, h, 0.06); p.box(c, 0, 0, 0, w, 0.25, d); p.cap(c, 0, h - 0.25, 0, w, 0.25, d);
      for (const s of [-1, 1]) p.box(c, s * (hw - 0.03), 0.25, 0, 0.06, h - 0.5, d);
      p.face(lit(0xc8dcd8, 0.45), 0, 0.25, hd - 0.065, w - 0.12, h - 0.5, 'glow');
      const step = (h - 0.5) / 3;
      for (let i = 0; i < 3; i++) { const y = 0.25 + i * step + 0.02; if (i) p.cap(STEEL, 0, y - 0.02, 0, w - 0.12, 0.02, d - 0.15, 'metal'); stock(p, 'flowers', i, w - 0.2, y, 0, d, step - 0.02); }
      for (const i of [0, 1, 2]) p.box(STEEL, -w / 2 + (i * w) / 2 + (i ? (i === 2 ? -0.03 : 0) : 0.03), 0.25, -hd + 0.02, 0.04, h - 0.5, 0.04, 'metal');
      p.face(SHINE, 0, 0.25, -hd + 0.02, w - 0.1, h - 0.5, 'glass');
      break;
    }
    case 'vacuums': {
      p.box(c, 0, 0, 0, w, 0.1, d);
      const n = Math.max(1, Math.floor(w / 0.45));
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w, col = p.of(PAL.machines, i); p.box(INK, x, 0.1, -0.05, 0.32, 0.1, 0.3); p.cyl(col, x, 0.25, 0.05, 0.1, 0.45, 0.09, 8); p.rod(STEEL, [x, 0.2, 0.12], [x, h, 0.14], 0.035, 'metal'); p.box(INK, x, h - 0.1, 0.14, 0.05, 0.12, 0.1); }
      break;
    }
    case 'plotter':
      for (const s of [-1, 1]) { p.box(0x4a4c50, s * (hw - 0.15), 0, 0, 0.08, h - 0.3, 0.1); p.box(0x4a4c50, s * (hw - 0.15), 0, 0, 0.08, 0.06, d); }
      p.cap(0x6a6c72, 0, h - 0.32, 0, w, 0.28, 0.45); p.box(INK, 0, h - 0.04, 0.02, w - 0.3, 0.04, 0.3);
      p.face(WHITE, 0, 0.3, -0.23, w - 0.45, h - 0.5); p.face(p.of(PAL.games, 1), 0, 0.42, -0.234, w - 0.7, h - 0.75); if (fine) p.disc(0xf0d060, 0.2, 0.6, -0.238, 0.15, 0.12, 0, 8, 'paint', false);
      break;
    case 'panes': {
      p.box(c, 0, 0, 0, w, 0.08, d);
      for (let i = 0; i < 3; i++) {
        const fr = pick([WHITE, 0x5a3a28, 0x3a3c40, 0xb8a080], i + t), x = -0.25 + i * 0.25, z = hd - 0.15 - (i * (d - 0.3)) / 2, fw = w - 0.55, fh = h - 0.1 - i * 0.25;
        for (const s of [-1, 1]) p.box(fr, x + s * (fw / 2), 0.08, z, 0.07, fh, 0.06);
        for (const y of i % 2 ? [0.08, fh] : [0.08, fh / 2, fh]) p.cap(fr, x, y, z, fw, 0.07, 0.06);
        m.box('glass', SHINE, x, 0.1, z, fw - 0.06, fh - 0.1, 0.01);
      }
      break;
    }
    case 'beerwall': {
      p.box(0x2a2c30, 0, 0, hd - 0.03, w, h, 0.06); p.box(0x2a2c30, 0, 0, 0, w, 0.25, d); p.cap(0x2a2c30, 0, h - 0.25, 0, w, 0.25, d);
      for (const s of [-1, 1]) p.box(0x2a2c30, s * (hw - 0.03), 0.25, 0, 0.06, h - 0.5, d);
      p.face(lit(0xd8e4ec, 0.4), 0, 0.25, hd - 0.065, w - 0.12, h - 0.5, 'glow');
      const n = Math.max(1, Math.round(w / 0.75)), s = w / n, rows = 5, step = (h - 0.5) / rows;
      for (let i = 0; i <= n; i++) {
        const x = -hw + 0.03 + (i * (w - 0.06)) / n;
        p.box(INK, x, 0.25, -hd + 0.02, 0.05, h - 0.5, 0.04);
        if (i < n) p.box(STEEL, x + 0.1, 0.9, -hd - 0.02, 0.025, 0.45, 0.025, 'metal');
      }
      for (let j = 0; j < rows; j++) {
        const y = 0.25 + j * step;
        if (j) p.cap(STEEL, 0, y - 0.02, 0, w - 0.12, 0.02, d - 0.2, 'metal');
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * w, col = p.of([0xc83a2a, 0x2a5ab0, 0xd8b040, 0x3a8a50, 0xd8d8d8, 0xe07a2a, 0x5a3a24], i * 3, j);
          p.box(shade(col, 0.6), x, y, 0.1, s - 0.14, fine ? Math.min(0.28, step * 0.8) : step * 0.6, 0.4);
          if (!fine) { p.face(col, x, y, -hd + 0.2, s - 0.14, step * 0.6); continue; }
          if ((i + j) % 3 === 0) for (let k = 0; k < 5; k++) bottle(p, 0x5a3018, col, x + (k - 2) * ((s - 0.16) / 5), y, -0.16, Math.min(0.4, step * 0.85));
          else for (let k = 0; k < 7; k++) for (let m = 0; m < 2; m++) if ((m + 1) * 0.14 < step) p.face(col, x + ((k + 0.5) / 7 - 0.5) * (s - 0.14), y + m * 0.14, -0.105, 0.07, 0.128);
        }
      }
      p.face(SHINE, 0, 0.25, -hd + 0.02, w - 0.1, h - 0.5, 'glass');
      break;
    }
    case 'cases': {
      const nx = Math.max(1, Math.round(w / 0.45)), nz = Math.max(1, Math.round(d / 0.34)), sw = w / nx, sd = d / nz, tall = Math.max(2, Math.floor(h / 0.2));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = ((i + 0.5) / nx - 0.5) * w, z = ((j + 0.5) / nz - 0.5) * d, col = p.of([0x2a5ab0, 0xd8d8dc, 0xc83a2a, 0xd8a830, 0x2e6a40, 0x30323a], i), n = tall - (j ? 0 : t % 2), top = n * 0.2;
        p.box(col, x, 0, z, sw - 0.02, top, sd - 0.02);
        if (!fine) continue;
        const sides: [number, number, number, boolean][] = [[0, x, sw, j === 0], [2, -x, sw, j === nz - 1], [1, -z, sd, i === 0], [3, z, sd, i === nx - 1]];
        for (const [q, u, span, out] of sides) {
          if (!out) continue;
          const at = -(q % 2 ? hw : hd) + 0.006;
          p.at(0, 0, q);
          for (let m = 0; m < n; m++) { p.face(col > 0xc00000 ? 0x2a3a70 : WHITE, u, m * 0.2 + 0.08, at, span * 0.55, 0.045); if (m) p.face(shade(col, 0.5), u, m * 0.2, at, span - 0.02, 0.012); }
        }
        p.at();
      }
      if (fine && t % 2 && h < 1.5) for (let i = 0; i < 2; i++) for (let k = 0; k < 6; k++) bottle(p, 0x4a1420, WHITE, ((k + 0.5) / 6 - 0.5) * (w - 0.1), (tall - 1) * 0.2, -hd + sd / 2 + (i - 0.5) * 0.13, 0.28);
      break;
    }
    case 'seats': {
      const n = Math.max(2, Math.round(w / 0.6)), s = w / n;
      p.cap(STEEL, 0, 0.3, 0.05, w, 0.06, 0.08, 'metal');
      for (const e of [-1, 1]) p.box(STEEL, e * (hw - 0.25), 0, 0.05, 0.06, 0.3, d * 0.7, 'metal');
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; p.cap(c, x, 0.38, -0.02, s - 0.08, 0.08, d - 0.14); p.cap(c, x, 0.46, hd - 0.1, s - 0.08, h - 0.46, 0.07); p.cap(INK, x + s / 2 - 0.02, 0.58, 0, 0.04, 0.04, d - 0.2); }
      break;
    }
    case 'desk': staffDesk(p, w, h, d, c, false); break;
    case 'nurses': staffDesk(p, w, h, d, c, true); p.face(0x2a8a8a, 0, 0.2, -hd + 0.014, w, 0.06); break;
    case 'window': booth(p, w, h, d, c, 0x2a8a4a, true); break;
    case 'tickets': booth(p, w, h, d, c, 0x7a2430, false); break;
    case 'clinic': {
      p.cap(WHITE, 0, 0.72, 0, w, 0.04, d);
      for (const s of [-1, 1]) p.box(c, s * (hw - 0.05), 0, 0, 0.06, 0.72, d - 0.04);
      p.box(c, 0, 0.2, 0, w - 0.1, h - 0.2, 0.04);
      const n = Math.max(1, Math.floor(w / 1.3));
      for (const q of [0, 2]) { p.at(0, 0, q); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; p.screen(x, 0.76, 0.12); if (fine) p.box(INK, x, 0.76, hd - 0.15, 0.4, 0.02, 0.13); } }
      p.at();
      break;
    }
    case 'cart':
      p.box(c, 0, 0.1, 0, w, h - 0.14, d - 0.04); p.cap(STEEL, 0, h - 0.04, 0, w + 0.02, 0.04, d, 'metal');
      for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(INK, i * (hw - 0.08), 0, j * (hd - 0.08), 0.06, 0.1, 0.06);
      for (let i = 0; i < 5; i++) p.face(shade(c, i % 2 ? 0.85 : 1.1), 0, 0.15 + i * ((h - 0.22) / 5), -hd + 0.016, w - 0.08, (h - 0.22) / 5 - 0.025);
      break;
    case 'supplies': {
      p.box(c, 0, 0, 0, w, h, d);
      for (const s of [-1, 1]) { p.face(shade(c, 0.92), s * w / 4, 0.1, -hd - 0.004, w / 2 - 0.04, 0.85); p.face(STEEL, s * 0.06, 0.75, -hd - 0.008, 0.025, 0.14); p.face(0x7a8a94, s * w / 4, 1.05, -hd - 0.004, w / 2 - 0.12, h - 1.15); }
      if (fine) for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const x = ((i + 0.5) / 6 - 0.5) * (w - 0.1); if (Math.abs(x) > 0.08) p.face(p.of(PAL.remedies, i, j), x, 1.08 + j * ((h - 1.2) / 3), -hd - 0.008, 0.1, 0.14); }
      break;
    }
    case 'bookcart':
      for (const s of [-1, 1]) p.box(c, s * (hw - 0.02), 0.08, 0, 0.04, h - 0.1, d);
      for (let i = 0; i < 2; i++) { const y = 0.2 + i * 0.42; p.cap(c, 0, y - 0.03, 0, w - 0.08, 0.03, d); books(p, i + 7, w - 0.14, y, 0, d - 0.14, 0.32); }
      break;
    case 'garments': {
      for (const s of [-1, 1]) { p.box(STEEL, s * (hw - 0.04), 0, 0, 0.05, h, 0.05, 'metal'); p.box(STEEL, s * (hw - 0.04), 0, 0, 0.06, 0.05, d, 'metal'); }
      p.cap(STEEL, 0, h - 0.05, 0, w, 0.04, 0.04, 'metal');
      const n = Math.max(3, Math.floor((w - 0.1) / (fine ? 0.11 : 0.35)));
      for (let i = 0; i < n; i++) { const L = 0.8 + p.r(i) * 0.6, col = p.r(i, 2) < 0.6 ? pick([0xe8ecf0, 0xc8d8e8, 0xf0f0f0, 0xd8d0e0], i) : p.of(PAL.cloth, i); p.cap(col, ((i + 0.5) / n - 0.5) * (w - 0.12), h - 0.1 - L, 0, (w - 0.12) / n - 0.02, L, d - 0.16); }
      break;
    }
    default: { const never: never = what; return never; }
  }
  M.add(m);
  return true;
}

function books(p: Pen, row: number, w: number, y: number, z: number, d: number, room: number) {
  const B = [0x8a2a24, 0x2a4a7a, 0x3a6a4a, 0xc8a050, 0x6a4a3a, 0xd8d0c0, 0x4a3a5a], H = Math.min(room - 0.04, 0.28);
  if (!p.fine) { p.box(p.of(B, row), 0, y, z, w, H, d); return; }
  for (let x = -w / 2, i = 0; x < w / 2 - 0.04; i++) {
    const bw = Math.min(w / 2 - x, 0.06 + p.r(i, row) * 0.1);
    if (p.r(i, row + 3) > 0.08) p.box(p.of(B, i, row), x + bw / 2, y, z, bw - 0.006, H * (0.75 + p.r(i, row + 1) * 0.25), d);
    x += bw;
  }
}
