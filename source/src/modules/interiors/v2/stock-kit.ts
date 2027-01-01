import { rgb, shade, type UV } from '../mesher.ts';
import { GOODS_MAT, cell, part } from './stock-atlas.ts';
import { tanks } from './stock-displays.ts';
import { body, carcass, cooler, hangers, legs } from './stock-draw.ts';
import { CLOTH, flowers, onTable, shelve } from './stock-goods.ts';
import { INK, Pen, WHITE, type V } from './stock-pen.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const OAK = 0xa87c50;

function worktop(p: Pen, c: number, w: number, h: number, d: number) {
  legs(p, c, w - 0.08, d - 0.08, h - 0.05, 0.06);
  p.box(OAK, 0, h - 0.05, 0, w, 0.05, d, 'wood');
  p.wood(c, 0, 0.2, 0, w - 0.14, 0.03, d - 0.14);
}

function bookRow(p: Pen, k: number, w: number, y: number, z: number, d: number, H: number) {
  const n = Math.max(1, Math.round(w / 0.6)), s = w / n, h = Math.min(H - 0.03, 0.27);
  for (let i = 0; i < n; i++) {
    const x = span(i, n, w);
    if ((i + k) % 4 === 1 && s > 0.4) {
      for (const e of [-1, 1]) p.lean(cell('novel', p.n(k, i * 2 + e)), x + e * s * 0.22, y, z, 0.16, Math.min(h, 0.24), 0.07);
      continue;
    }
    p.box(0x3a302a, x, y, z + d / 2 + 0.01, s, h * 0.72, d - 0.02);
    p.pic(cell('books', k + i), x, y, z - 0.002, s, h);
  }
}

export function drawKit(p: Pen, what: string, v: number, w: number, h: number, d: number, c: number): boolean {
  const hd = d / 2;
  switch (what) {
    case 'blooms': {
      const n = Math.max(2, Math.floor(w / 0.34));
      p.wood(shade(c, 0.85), 0, 0, 0, w, 0.4, d);
      p.wood(shade(c, 1.05), 0, 0.4, 0, w - 0.04, 0.3, d * 0.4);
      for (let i = 0; i < n; i++) for (const e of [-1, 0, 1]) flowers(p, span(i, n, w - 0.06), e ? 0.4 : 0.7, e * d * 0.35, 0.6, v * 31 + i + (e + 1) * 11);
      return true;
    }
    case 'bloomwall': cooler(p, 'flowers', v, w, h, d, c); return true;
    case 'floral':
      worktop(p, c, w, h, d);
      for (let i = 0; i < 6; i++) flowers(p, span(i, 6, w - 0.1), h, i % 2 ? 0.18 : -0.18, 0.48, v * 17 + i, i % 2 === 0);
      if (p.fine) for (let i = 0; i < 4; i++) flowers(p, span(i, 4, w - 0.2), 0.23, 0, 0.5, v * 5 + i);
      return true;
    case 'craft':
      worktop(p, c, w, h, d);
      onTable(p, 'gifts', v, w - 0.1, h, d - 0.1);
      if (p.fine) shelve(p, 'gifts', v + 3, w - 0.24, 0.23, -hd + 0.08, d / 2, 0.45);
      return true;
    case 'tanks': tanks(p, v, w, h, d, false); return true;
    case 'rack':
      for (const s of [-1, 1]) { p.tube(INK, [s * (w / 2 - 0.03), 0, 0], [s * (w / 2 - 0.03), h, 0], 0.016); p.box(INK, s * (w / 2 - 0.03), 0, 0, 0.03, 0.03, d, 'metal'); }
      p.tube(INK, [-w / 2 + 0.03, h - 0.02, 0], [w / 2 - 0.03, h - 0.02, 0], 0.016);
      hangers(p, w - 0.2, h - 0.02, d, v, CLOTH, true);
      return true;
    case 'rounder': {
      p.cyl(INK, 0, 0, 0, 0.3, 0.03, 0.3, 16, 'metal'); p.tube(INK, [0, 0, 0], [0, h, 0], 0.02);
      const n = p.fine ? 24 : 10, R = w / 2 - 0.12, at = (i: number): V => [Math.cos((i / 12) * 6.283) * R, h - 0.02, Math.sin((i / 12) * 6.283) * R];
      for (let i = 0; i < 12; i++) p.tube(INK, at(i), at(i + 1), 0.014, 'metal', 4);
      for (let i = 0; i < 3; i++) p.tube(INK, [0, h - 0.02, 0], at(i * 4), 0.012, 'metal', 4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283, g = Math.floor((i / n) * 6) + v;
        p.sub(Math.cos(a) * R, Math.sin(a) * R, -a, () => p.pic(cell('garment', 1 + (g % 2)), 0, h - 0.92, 0, 0.5, 0.94, shade(p.of(CLOTH, g), 0.92 + (i % 3) * 0.06)));
      }
      return true;
    }
    case 'bookwall': {
      const { ys, step } = carcass(p, c, w, h, d, hd, 6);
      ys.forEach((y, i) => bookRow(p, v * 7 + i, w - 0.1, y, -hd + 0.06, d - 0.12, step));
      return true;
    }
    case 'books': {
      p.wood(shade(c, 0.85), 0, 0, 0, w, 0.12, d); p.wood(shade(c, 0.75), 0, 0.12, 0, w, h - 0.12, 0.05);
      for (const s of [-1, 1]) p.wood(c, s * (w / 2 - 0.02), 0.12, 0, 0.04, h - 0.12, d);
      p.wood(c, 0, h - 0.04, 0, w, 0.04, d);
      const step = (h - 0.16) / 4;
      for (const q of [0, 2]) {
        p.side(q);
        for (let i = 0; i < 4; i++) {
          const y = 0.12 + i * step;
          if (i) p.wood(c, 0, y - 0.03, -hd / 2, w - 0.08, 0.03, hd - 0.03);
          bookRow(p, v * 11 + i + q * 3, w - 0.1, y, -hd + 0.05, hd - 0.1, step - 0.03);
        }
      }
      p.side(0);
      return true;
    }
    case 'sets': {
      const { ys, step } = carcass(p, c, w, h, d, hd, 3, 0.15, false);
      ys.forEach((y, j) => {
        for (let i = 0; i < 3; i++) {
          const x = span(i, 3, w - 0.1), k = v * 5 + i + j * 3, s = (w - 0.1) / 3;
          if ((i + j + v) % 3 === 0) {
            const tw = s - 0.08, th = Math.min(step - 0.12, tw * 0.56);
            p.box(INK, x, y, 0, 0.2, 0.05, 0.14); p.box(0x141416, x, y + 0.05, 0, tw, th, 0.04, 'gloss');
            p.glow(cell('tv', k), x, y + 0.06, -0.024, tw - 0.02, th - 0.02, 0.8);
          } else if ((i + j + v) % 3 === 1) {
            p.box(0x222224, x, y, 0, s * 0.6, step * 0.8, 0.3); p.pic(cell('grille', k), x, y + 0.01, -0.154, s * 0.6 - 0.02, step * 0.8 - 0.02);
          } else p.sub(x, 0, 0, () => shelve(p, 'devices', k, s - 0.04, y, -hd + 0.06, d - 0.14, step - 0.04));
        }
      });
      return true;
    }
    default: return false;
  }
}

function model(p: Pen, x: number, y: number, z: number, s: number, k: number) {
  const W = s, D = s * 0.8, H = s * 0.42, R = s * 0.24, wall = p.of([0xd8ccb0, 0x8a9aa4, 0x7a8470, 0x9a4a3a, 0xe4e0d8], k), roof = p.of([0x3a3a3e, 0x5a4a40, 0x2e3a34], k, 2);
  p.box(0x6a7a4a, x, y, z, W + 0.16, 0.02, D + 0.2);
  p.box(0xb0aca4, x, y + 0.02, z - D / 2 - 0.05, W * 0.8, 0.004, 0.1);
  const b = y + 0.02, z0 = z - D / 2, z1 = z + D / 2;
  p.box(wall, x, b, z, W, H, D);
  const doors = k % 2 ? 2 : 1;
  for (let i = 0; i < doors; i++) p.pic(cell('garage', k), x + span(i, doors, W * 0.86), b, z0 - 0.003, (W * 0.86) / doors - 0.03, H * 0.82);
  for (const e of [-1, 1]) {
    const gx = x + e * W / 2, buf = p.M.buf(GOODS_MAT), uv = cell('white'), C = rgb(wall);
    const o = p.M.vert(buf, gx, b + H, z0, e, 0, 0, uv[0], uv[1], C);
    p.M.vert(buf, gx, b + H, z1, e, 0, 0, uv[2], uv[1], C); p.M.vert(buf, gx, b + H + R, z, e, 0, 0, uv[0], uv[3], C);
    buf.idx.push(o, o + 1, o + 2);
  }
  const top: UV = part(cell('siding', 0), 0, 0, 1, 1);
  p.M.quad(GOODS_MAT, shade(roof, 1.6), [x + W / 2 + 0.03, b + H - 0.02, z0 - 0.03], [-W - 0.06, 0, 0], [0, R + 0.03, D / 2 + 0.03], top);
  p.M.quad(GOODS_MAT, shade(roof, 1.6), [x - W / 2 - 0.03, b + H - 0.02, z1 + 0.03], [W + 0.06, 0, 0], [0, R + 0.03, -D / 2 - 0.03], top);
}

export function builder(p: Pen, wall: boolean, v: number, w: number, h: number, d: number, c: number) {
  if (wall) {
    p.wood(c, 0, 0, d / 2 - 0.02, w, h, 0.04);
    const dh = Math.min(h * 0.62, 1.5), dw = Math.min(w - 0.16, dh * 1.25);
    p.pic(cell('garage', v), 0, 0.1, d / 2 - 0.046, dw, dh);
    const n = Math.max(2, Math.round(w / 0.5)), sh = h - dh - 0.3;
    if (sh > 0.15) for (let i = 0; i < n; i++) p.pic(i % 2 ? cell('poster', 0) : cell('siding', v + i), span(i, n, w - 0.16), dh + 0.2, d / 2 - 0.046, (w - 0.16) / n - 0.05, sh);
    return;
  }
  const D = Math.max(d, 0.8), top = 0.85;
  body(p, c, w, top, D, 0xd8d0c0);
  const n = Math.max(1, Math.floor(w / 0.8));
  for (let i = 0; i < n; i++) model(p, span(i, n, w), top, 0.03, Math.min(0.6, (D - 0.22) / 0.8), v * 3 + i);
}
