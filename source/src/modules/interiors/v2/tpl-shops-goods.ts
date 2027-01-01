import type { Goods } from '../gen/wares.ts';
import { Mesher, rgb, shade, type Mat } from '../mesher.ts';

type Profile = readonly (readonly [number, number])[];
const PAPER = 0xeee8da, INK = 0x24252a, GOLD = 0xd8aa48, VELVET = 0x2a2c40;

export function turn(M: Mesher, m: Mat, c: number, x: number, y: number, z: number, prof: Profile, seg = 12, half = false, flat = 1) {
  const b = M.buf(m), C = rgb(c), n0 = b.n, n = half ? Math.ceil(seg * 0.6) : seg;
  const a0 = half ? Math.PI * 0.9 : 0, span = half ? Math.PI * 1.2 : Math.PI * 2;
  for (let j = 0; j < prof.length; j++) {
    const [r, h] = prof[j], p = prof[Math.max(0, j - 1)], q = prof[Math.min(prof.length - 1, j + 1)];
    const dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * span, ca = Math.cos(a), sa = Math.sin(a);
      M.vert(b, x + ca * r, y + h, z + sa * r * flat, (ca * dh) / l, -dr / l, (sa * dh) / l, a * r, h, C);
      if (i && j) { const k = n0 + j * (n + 1) + i, o = k - n - 1; b.idx.push(o - 1, k - 1, o, o, k - 1, k); }
    }
  }
}
const band = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, r: number, h: number, seg: number, half: boolean, r1 = r) => turn(M, m, c, x, y, z, [[r, 0], [r1, h]], seg, half);
const lid = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, r: number, h: number, seg: number, half: boolean) => turn(M, m, c, x, y, z, [[r, 0], [r, h], [0, h]], seg, half);
const face = (M: Mesher, c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]);
const top = (M: Mesher, c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);

function paintCan(M: Mesher, c: number, x: number, y: number, z: number, h = 0.19, half = false) {
  const r = 0.085, s = 16, tin = 0xc4c8cc;
  band(M, 'metal', tin, x, y, z, r, h * 0.12, s, half);
  band(M, 'paint', PAPER, x, y + h * 0.12, z, r, h * 0.18, s, half);
  band(M, 'paint', c, x, y + h * 0.3, z, r, h * 0.38, s, half);
  band(M, 'paint', PAPER, x, y + h * 0.68, z, r, h * 0.18, s, half);
  band(M, 'metal', tin, x, y + h * 0.86, z, r, h * 0.14, s, half);
  turn(M, 'metal', shade(tin, 0.85), x, y + h, z, [[r * 1.03, 0], [r * 1.03, 0.012], [r * 0.5, 0.012]], s, half);
  turn(M, 'gloss', c, x, y + h + 0.012, z, [[r * 0.5, 0], [0, 0]], s, half);
}

export function bottle(M: Mesher, c: number, label: number, x: number, y: number, z: number, h: number, r = 0.04, half = false, seg = 10) {
  band(M, 'gloss', c, x, y, z, r, h * 0.16, seg, half);
  band(M, 'paint', label, x, y + h * 0.16, z, r, h * 0.3, seg, half);
  turn(M, 'gloss', c, x, y, z, [[r, h * 0.46], [r, h * 0.6], [r * 0.8, h * 0.68], [r * 0.36, h * 0.76], [r * 0.32, h * 0.9]], seg, half);
  lid(M, 'gloss', label === INK ? GOLD : INK, x, y + h * 0.9, z, r * 0.35, h * 0.1, seg, half);
}

function candle(M: Mesher, c: number, x: number, y: number, z: number, h: number, jar: boolean, half: boolean) {
  if (jar) {
    band(M, 'gloss', shade(c, 0.85), x, y, z, 0.045, 0.025, 12, half);
    band(M, 'paint', PAPER, x, y + 0.025, z, 0.045, 0.045, 12, half);
    turn(M, 'gloss', shade(c, 0.85), x, y, z, [[0.045, 0.07], [0.045, 0.095], [0.04, 0.095]], 12, half);
    turn(M, 'paint', 0xf4ecd8, x, y + 0.09, z, [[0.04, 0], [0, 0]], 12);
  } else {
    turn(M, 'paint', c, x, y, z, [[0.045, 0], [0.045, h - 0.008], [0.038, h], [0, h - 0.004]], 12, half);
    M.box('paint', INK, x, y + h - 0.004, z, 0.005, 0.02, 0.005, 'b');
  }
}

function skein(M: Mesher, c: number, x: number, y: number, z: number, k: number) {
  M.ball('fabric', c, x, y + k * 0.85, z, k, k * 0.88, k, 12);
}

function pottery(M: Mesher, c: number, x: number, y: number, z: number, H: number, q: number, half: boolean) {
  const s = 12;
  if (q < 0.3) { const h = Math.min(H, 0.28); turn(M, 'gloss', c, x, y, z, [[0.04, 0], [0.075, h * 0.25], [0.08, h * 0.45], [0.05, h * 0.7], [0.03, h * 0.85], [0.04, h], [0.03, h], [0.02, h * 0.8]], s, half); }
  else if (q < 0.55) { turn(M, 'gloss', c, x, y, z, [[0.05, 0], [0.09, 0.03], [0.115, 0.07], [0.12, 0.09], [0.11, 0.09], [0.08, 0.04], [0, 0.02]], s); }
  else if (q < 0.8) for (const o of [-0.065, 0.065]) { turn(M, 'gloss', o > 0 ? shade(c, 0.8) : c, x + o, y, z, [[0.04, 0], [0.042, 0.1], [0.036, 0.1], [0.034, 0.03]], 10); M.box('gloss', o > 0 ? shade(c, 0.8) : c, x + o + 0.05, y + 0.03, z, 0.02, 0.045, 0.012); }
  else { const h = Math.min(H, 0.16); turn(M, 'gloss', c, x, y, z, [[0.06, 0], [0.09, h * 0.4], [0.07, h * 0.8]], s, half); turn(M, 'gloss', shade(c, 0.75), x, y, z, [[0.07, h * 0.8], [0.05, h * 0.92], [0.015, h * 0.95], [0.015, h * 1.08], [0, h * 1.1]], s, half); }
}

function cosmetic(M: Mesher, c: number, x: number, y: number, z: number, H: number, q: number, half: boolean) {
  if (q < 0.25) { band(M, 'gloss', c, x, y, z, 0.05, 0.07, 10, half); lid(M, 'metal', GOLD, x, y + 0.07, z, 0.052, 0.025, 10, half); return; }
  const h = Math.min(H - 0.04, 0.17 + q * 0.08), r = 0.042;
  band(M, 'gloss', c, x, y, z, r, h * 0.3, 10, half);
  band(M, 'paint', PAPER, x, y + h * 0.3, z, r, h * 0.3, 10, half);
  turn(M, 'gloss', c, x, y, z, [[r, h * 0.6], [r, h * 0.88], [0.02, h]], 10, half);
  lid(M, 'gloss', INK, x, y + h, z, 0.02, 0.03, 8, half);
}

function pillJar(M: Mesher, c: number, cap: number, x: number, y: number, z: number, h: number, half: boolean) {
  band(M, 'gloss', c, x, y, z, 0.04, h * 0.2, 10, half);
  band(M, 'paint', PAPER, x, y + h * 0.2, z, 0.04, h * 0.5, 10, half);
  turn(M, 'gloss', c, x, y, z, [[0.04, h * 0.7], [0.04, h * 0.85], [0.032, h]], 10, half);
  lid(M, 'paint', cap, x, y + h, z, 0.035, 0.025, 10, half);
}

function carton(M: Mesher, c: number, ink: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  M.box('paint', c, x, y, z, w, h, d, 'b');
  const f = z - d / 2 - 0.003;
  face(M, ink, x, y + h * 0.72, f, w * 0.8, h * 0.14);
  face(M, shade(ink, 0.8), x - w * 0.08, y + h * 0.18, f, w * 0.55, h * 0.42);
  face(M, shade(c, 0.6), x + w * 0.3, y + h * 0.18, f, w * 0.12, h * 0.3);
}

function waterPipe(M: Mesher, c: number, x: number, y: number, z: number, h: number) {
  const g = shade(c, 0.62);
  turn(M, 'glow', g, x, y, z, [[0.07, 0], [0.078, h * 0.05], [0.058, h * 0.28], [0.03, h * 0.42], [0.028, h * 0.92], [0.04, h], [0.028, h]], 12);
  band(M, 'gloss', 0xe8f0f4, x, y + h * 0.55, z, 0.031, h * 0.06, 12, false);
  M.rod('gloss', 0xd8e4ea, [x + 0.04, y + h * 0.18, z], [x + 0.1, y + h * 0.38, z], 0.014);
  turn(M, 'glow', g, x + 0.1, y + h * 0.37, z, [[0.01, 0], [0.022, 0.03], [0, 0.025]], 8);
}

function jewels(M: Mesher, c: number, x: number, y: number, z: number, w: number, d: number, q: number) {
  if (q < 0.5) {
    const cloth = q < 0.38 ? 0xf2eee6 : 0x3a3c50;
    turn(M, 'fabric', cloth, x, y, z, [[0.035, 0], [0.04, 0.04], [0.075, 0.09], [0.085, 0.13], [0.04, 0.165], [0.03, 0.2], [0, 0.205]], 12, false, 0.5);
    turn(M, 'metal', c, x, y, z, [[0.08, 0.1], [0.088, 0.125]], 12, false, 0.58);
    M.ball('gloss', q < 0.25 ? 0x30a080 : 0xc03050, x, y + 0.095, z - 0.045, 0.016, 0.02, 0.01, 6);
    return;
  }
  M.box('fabric', VELVET, x, y, z, w * 0.85, 0.025, d * 0.8, 'b');
  for (let i = -1; i <= 1; i++) {
    turn(M, 'metal', c, x + i * w * 0.24, y + 0.025, z, [[0.018, 0], [0.018, 0.014], [0.012, 0.014]], 8);
    M.ball('gloss', i ? 0xf0f4ff : 0xc03050, x + i * w * 0.24, y + 0.042, z - 0.014, 0.011, 0.01, 0.011, 6);
  }
}

const PAINTS = [0xc85a48, 0x4a7aa8, 0x7aa070, 0xe0b860, 0x9a7aa8];
const tinted = (c: number, q: number) => (c === 0xd8d8d4 ? PAINTS[Math.floor(q * 5) % 5] : c);
const INKS = [0xf0ece0, 0x2a2a30, 0xe8b840, 0x3a6aa8, 0xb83a30, 0x3a8a6a];
const inkFor = (c: number, q: number) => { const k = INKS[Math.floor(q * 97) % INKS.length]; return Math.abs(((k >> 16) & 255) - ((c >> 16) & 255)) < 40 ? (c > 0x808080 ? INK : PAPER) : k; };

function drawGood(M: Mesher, g: Goods, c: number, x: number, y: number, z: number, w: number, H: number, d: number, q: number, half: boolean): boolean {
  const ink = inkFor(c, q);
  switch (g) {
    case 'paint': paintCan(M, tinted(c, q), x, y, z, Math.min(H - 0.015, 0.19), half); return true;
    case 'candles': candle(M, c, x, y, z, Math.min(H - 0.03, 0.1 + q * 0.12), q < 0.45, half); return true;
    case 'bottles': bottle(M, c, PAPER, x, y, z, Math.min(H, 0.3), 0.045, half); return true;
    case 'liquor': bottle(M, c, ink, x, y, z, Math.min(H, 0.32), 0.042, half); return true;
    case 'beauty': cosmetic(M, c, x, y, z, H, q, half); return true;
    case 'crafts': pottery(M, c, x, y, z, H, q, half); return true;
    case 'yarn':
      if (half) for (let j = 0; j < 2 && (j + 1) * 0.15 <= H + 0.02; j++) skein(M, shade(c, j ? 1.08 : 0.95), x, y + j * 0.15, z - 0.03, 0.078);
      else { skein(M, c, x, y, z, 0.11); if (q > 0.5) skein(M, shade(c, 1.15), x + 0.03, y + 0.16, z, 0.09); }
      return true;
    case 'remedies':
      if (c === 0xe87a20 || q < 0.4) pillJar(M, c, c === 0xe87a20 ? 0xf0f0f0 : INKS[2 + (Math.floor(q * 10) % 4)], x, y, z, Math.min(H - 0.03, 0.13), half);
      else carton(M, c, INKS[2 + (Math.floor(q * 10) % 4)], x, y, z, w * 0.8, Math.min(H, 0.18), Math.min(d, 0.1));
      return true;
    case 'games':
      if (half && q > 0.4) carton(M, c, ink, x, y, z, Math.min(w * 0.88, 0.3), Math.min(H, 0.3), 0.08);
      else for (let j = 0; j < 2 + Math.floor(q * 3) && (j + 1) * 0.065 <= H; j++) {
        const k = j % 2 ? ink : c, bw = Math.min(w * 0.88, 0.32), bd = Math.min(d * 0.9, 0.26);
        M.box('paint', k, x, y + j * 0.065, z, bw, 0.06, bd, 'b');
        face(M, PAPER, x, y + j * 0.065 + 0.02, z - bd / 2 - 0.003, bw * 0.6, 0.02);
        top(M, shade(k, 0.7), x, y + j * 0.065 + 0.062, z, bw * 0.6, bd * 0.5);
      }
      return true;
    case 'cartons': case 'machines': carton(M, c, ink, x, y, z, w * 0.85, Math.min(H, 0.2 + q * 0.12), Math.min(d, 0.28)); return true;
    case 'devices': if (!half) return false; carton(M, q < 0.5 ? 0xececee : 0x2c2e34, c, x, y, z, w * 0.7, Math.min(H, 0.2), 0.08); return true;
    case 'cloth':
      for (let j = 0; j < 4 && (j + 1) * 0.06 <= H; j++) M.soft('fabric', shade(c, 0.92 + (j % 2) * 0.14), x, y + j * 0.06, z, Math.min(w * 0.85, 0.3), 0.058, Math.min(d * 0.9, 0.26), 0.025);
      return true;
    case 'tobacco':
      for (let j = 0; j < 3 && (j + 1) * 0.08 <= H; j++) { M.box('wood', c, x, y + j * 0.08, z, w * 0.86, 0.075, Math.min(d * 0.8, 0.18), 'b'); face(M, GOLD, x, y + j * 0.08 + 0.025, z - Math.min(d * 0.8, 0.18) / 2 - 0.003, w * 0.4, 0.025, 'metal'); }
      return true;
    case 'pipes': waterPipe(M, c, x - 0.02, y, z, Math.min(H, 0.22 + q * 0.18)); return true;
    default: return false;
  }
}


class Finer extends Mesher {
  private timber: Set<number>;
  private fine: boolean;
  constructor(c: number, fine: boolean) {
    super();
    const r = c >> 16, g = (c >> 8) & 255, b = c & 255;
    this.fine = fine;
    this.timber = new Set(r > g && g > b && r - b > 30 && r < 0xe0 ? [1, 0.7, 0.75, 0.8, 1.15].map((k) => (k === 1 ? c : shade(c, k))) : []);
  }
  override box(m: Mat, col: number, x: number, y: number, z: number, w: number, h: number, d: number, skip = '') {
    super.box(m === 'paint' && this.timber.has(col) ? 'wood' : m, col, x, y, z, w, h, d, skip);
  }
  override cyl(m: Mat, col: number, x: number, y: number, z: number, r0: number, h: number, r1 = r0, seg = 10) {
    super.cyl(m, col, x, y, z, r0, h, r1, this.fine ? Math.max(seg, r0 > 0.03 ? 14 : 10) : seg);
  }
  override ball(m: Mat, col: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 8) {
    super.ball(m, col, x, y, z, rx, ry, rz, this.fine ? Math.max(seg, 10) : seg);
  }
}
export const finer = (c: number, fine: boolean): Mesher => new Finer(c, fine);

const REAR: Partial<Record<Goods, [number, number]>> = { beauty: [0.045, 0.17], bottles: [0.045, 0.2], candles: [0.05, 0.13], yarn: [0.075, 0.24] };

export function onShelf(M: Mesher, g: Goods, c: number, x: number, y: number, z: number, w: number, H: number, d: number, q: number, more: boolean) {
  const rear = REAR[g];
  if (!drawGood(M, g, c, x, y, rear ? z - 0.05 : z, w, H, d, q, true)) return false;
  if (rear && more) lid(M, 'paint', shade(c, 0.7), x + w / 2, y, z + 0.07, rear[0], Math.min(H, rear[1]), 8, true);
  return true;
}

export function inCase(M: Mesher, g: Goods, c: number, x: number, y: number, z: number, w: number, H: number, d: number, q: number) {
  if (g === 'jewelry') { jewels(M, c, x, y, z, w, d, q); return true; }
  return drawGood(M, g, c, x, y, z, w, H, d, q, false);
}

export function onTable(M: Mesher, g: Goods, c: number, x: number, y: number, z: number, w: number, d: number, q: number) {
  if (g === 'candles' || g === 'bottles' || g === 'beauty' || g === 'remedies' || g === 'liquor') {
    for (const o of [-1, 1]) drawGood(M, g, c, x + o * 0.065, y, z + o * 0.05, 0.13, 0.3, 0.1, q, false);
    return true;
  }
  if (g === 'paint' && q > 0.6) paintCan(M, PAINTS[Math.floor(q * 50) % 5], x, y + 0.202, z);
  return drawGood(M, g, c, x, y, z, w, 0.3, d, q, false);
}

export function bottleRank(M: Mesher, c: number, label: number, x: number, y: number, z: number, k: number, s: number, h: number) {
  for (let j = 0; j < k; j++) {
    const u = x + (j + 0.5 - k / 2) * s;
    if (j) lid(M, 'gloss', shade(c, 0.55), u - s / 2, y, z + 0.1, 0.052, h * 0.65, 8, true);
    bottle(M, c, label, u, y, z, h, 0.05, true, 8);
  }
  return true;
}
