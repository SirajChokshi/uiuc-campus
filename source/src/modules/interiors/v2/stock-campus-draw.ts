import type { Atlas } from '../atlas.ts';
import { rgb, shade, type UV } from '../mesher.ts';
import { cell, part } from './stock-atlas.ts';
import { body, carcass, legs } from './stock-draw.ts';
import { board, face, register, words } from './stock-fixtures.ts';
import { shelve } from './stock-goods.ts';
import { INK, Pen, STEEL, WHITE, mute } from './stock-pen.ts';
import { COLOURWAYS, RETAIL_MAT, wearCell } from './stock-retail.ts';
import { stockRun } from './stock-retail-draw.ts';

type Canvas = Pick<Atlas, 'add'>;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const OAK = 0xb08858, NAVY = 0x1c2f58, ORANGE = 0xe2601c;
const way = (k: number) => ((k % 8) + 8) % 8;

const SETS = [[0, 1, 3, 5], [8, 9, 12, 10], [2, 6, 11, 15], [0, 9, 6, 1], [10, 13, 14, 12], [4, 7, 5, 14]];

function shirt(p: Pen, k: number, x: number, y: number, z: number, s = 0.72, c = WHITE) {
  p.pic(wearCell(((k % 16) + 16) % 16), x, y - s, z, s, s, c, RETAIL_MAT, 0.85, 1);
}
function arm(p: Pen, k: number, x: number, y: number, z0: number, z1: number, s = 0.7) {
  p.rod(STEEL, [x, y - 0.03, z1], [x, y - 0.03, z0 - 0.03], 0.022);
  const n = p.fine ? 4 : 2, len = z1 - z0 - 0.06;
  p.box(shade(COLOURWAYS[way(k)][0], 0.8), x, y - s * 0.93, z0 + len / 2 + 0.01, s * 0.5, s * 0.7, len, 'fabric');
  for (let i = 0; i < n; i++) shirt(p, k, x, y, z0 + (len * i) / n, s, i ? 0xb8b8b8 : WHITE);
}
function pile(p: Pen, k: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  const c = COLOURWAYS[way(k)][0];
  p.pack(cell('folds'), x, y, z, w, h, d, { c, back: true, lid: cell('knit') });
  p.flat(wearCell(16 + way(k)), x, y + h + 0.003, z, w, d, WHITE, RETAIL_MAT);
}
function cap(p: Pen, k: number, x: number, y: number, z: number) {
  const [c, ink] = COLOURWAYS[way(k)];
  p.lathe(c, x, y, z, [[0.095, 0], [0.092, 0.05], [0.07, 0.095], [0.001, 0.115]], { m: 'fabric', n: 8, sz: 1.1 });
  p.disc(shade(c, 0.85), x, y + 0.008, z - 0.1, 0.085, 8, 'fabric', 0.9);
  if (p.fine) p.lean(cell('white'), x, y + 0.03, z - 0.108, 0.035, 0.045, 0.012, ink);
}
function mug(p: Pen, k: number, x: number, y: number, z: number, tall = false) {
  const [c, ink] = COLOURWAYS[way(k)], h = tall ? 0.2 : 0.1;
  p.cyl(c, x, y, z, 0.042, h, tall ? 0.048 : 0.044, 8, 'gloss');
  p.plain(ink, x, y + h * 0.35, z - 0.049, 0.03, 0.045);
  if (tall) p.cyl(INK, x, y + h, z, 0.05, 0.025, 0.05, 8);
  else if (p.fine) p.box(c, x + 0.055, y + 0.025, z, 0.025, 0.05, 0.012, 'gloss');
}

function toys(p: Pen, k: number, w: number, y: number, z: number, d: number, room: number, boxed: boolean) {
  const s = Math.min(room - 0.02, boxed ? 0.24 : 0.34), n = Math.max(1, Math.round(w / (s * 0.92))), each = w / n;
  for (let i = 0; i < n; i++) {
    const x = span(i, n, w), uv = wearCell((boxed ? 28 : 24) + ((k + i + (i >> 2)) % 4));
    if (boxed) {
      p.box(0x3a3a44, x, y, z + d / 2 + 0.004, each - 0.01, s, d - 0.01);
      p.pic(uv, x, y, z - 0.004, each - 0.01, s, WHITE, RETAIL_MAT);
    } else {
      p.pic(uv, x, y, z + 0.04, each, s, WHITE, RETAIL_MAT);
      if (p.fine) p.pic(uv, x, y, z + Math.min(d - 0.02, 0.2), each, s, 0xb0b0b0, RETAIL_MAT);
    }
  }
}

const TORSO: [number, number][] = [[0, 0.165], [0.1, 0.17], [0.24, 0.15], [0.36, 0.175], [0.46, 0.19], [0.54, 0.195], [0.6, 0.15], [0.64, 0.07]];
const DEEP = 0.62;
const girth = (y: number) => { const i = Math.max(1, TORSO.findIndex((t) => t[0] >= y)), [a, ra] = TORSO[i - 1], [b, rb] = TORSO[i]; return ra + ((rb - ra) * (y - a)) / (b - a); };

function chest(p: Pen, uv: UV, y: number) {
  const b = p.M.buf(RETAIL_MAT), C = rgb(WHITE), o = b.n, n = 6, rows = [0.26, 0.36, 0.46, 0.52];
  rows.forEach((t, j) => {
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (0.5 - i / n) * 1.9, r = girth(t) + 0.008, ca = Math.cos(a), sa = Math.sin(a);
      p.M.vert(b, ca * r, y + t, sa * r * DEEP, ca, 0, sa, uv[0] + ((uv[2] - uv[0]) * i) / n, uv[1] + ((uv[3] - uv[1]) * (t - rows[0])) / (rows[3] - rows[0]), C);
      if (i && j) { const q = o + j * (n + 1) + i; b.idx.push(q - n - 2, q - n - 1, q, q - n - 2, q, q - 1); }
    }
  });
}

function form(p: Pen, v: number, sporty: boolean) {
  const hip = 0.92, style = v % 3, top = sporty ? COLOURWAYS[way(v)][0] : [0x7a3a34, 0x3e5a4a, 0xc8a878, 0x34445e, 0x8a5a78, 0xd8d0c0, 0x4a6a84, 0xa8683a][v % 8];
  const low = [0x2e3440, 0x4a4038, 0x3a4a64, 0x6a6458][v % 4];
  p.cyl(INK, 0, 0, 0, 0.2, 0.025, 0.19, 16, 'metal');
  p.tube(STEEL, [0, 0.02, 0], [0, hip + 0.05, 0], 0.016);
  const shell = (c: number, y0: number, y1: number, grow = 0) => {
    const prof: [number, number][] = [[girth(y0) + grow, y0], ...TORSO.filter(([t]) => t > y0 && t < y1).map(([t, r]): [number, number] => [r + grow, t]), [girth(y1) + grow, y1]];
    p.lathe(c, 0, hip, 0, prof, { m: 'fabric', n: 14, sz: DEEP });
  };
  p.lathe(shade(top, 0.6), 0, hip, 0, [[0.001, 0], [0.165, 0]], { m: 'fabric', n: 12, sz: DEEP });
  shell(top, 0, 0.64);
  if (!sporty && style === 1) {
    p.lathe(top, 0, hip, 0, [[0.27, -0.42], [0.22, -0.15], [0.175, 0.08], [0.155, 0.24]], { m: 'fabric', n: 14, sz: 0.7 });
    p.lathe(low, 0, hip, 0, [[0.162, 0.2], [0.16, 0.25]], { m: 'fabric', n: 14, sz: DEEP });
  } else {
    shell(low, 0, 0.1, 0.006);
    for (const e of [-1, 1]) p.tube(top, [e * 0.15, hip + 0.53, 0], [e * 0.25, hip + (style === 2 || (sporty && v % 2) ? 0.08 : 0.34), 0], 0.065, 'fabric', 10, 0.05);
    if (!sporty && style === 2) { shell(shade(top, 0.75), 0.1, 0.16, 0.005); shell(0xe4dcc8, 0.57, 0.63, 0.008); }
    if (!sporty && style === 0) for (const t of [0.3, 0.38]) shell(0xe4dcc8, t, t + 0.035, 0.004);
  }
  if (sporty) for (const a of [0, Math.PI]) p.sub(0, 0, a, () => chest(p, part(wearCell(16 + way(v)), 0.12, 0.25, 0.88, 0.75), hip));
  p.cyl(0xd8ccb4, 0, hip + 0.63, 0, 0.06, 0.08, 0.055, 12, 'fabric');
  p.cyl(0x6a4a30, 0, hip + 0.71, 0, 0.058, 0.02, 0.05, 12, 'wood');
  p.ball(0x6a4a30, 0, hip + 0.75, 0, 0.025, 0.025, 0.025, 'wood', 8);
}

export function drawCampus(p: Pen, what: string, v: number, w: number, h: number, d: number, c: number, text: string, A: Canvas, scale: number): boolean {
  const hw = w / 2, hd = d / 2, sign = (s: string, bg: number, sw: number, sh: number): UV => words(A, s, bg, sw / sh, scale);
  switch (what) {
    case 'form': form(p, v, text === 'spirit'); return true;
    case 'spiritwall': {
      const top = h - 0.3, back = hd - 0.03;
      p.box(0xc8b090, 0, 0, back, w, h, 0.04, 'wood');
      if (p.fine) for (let y = 0.9; y < top; y += 0.15) p.plain(0x8a7458, 0, y, back - 0.023, w, 0.012);
      p.box(OAK, 0, 0, 0, w, 0.08, d, 'wood'); p.box(OAK, 0, 0.72, 0, w, 0.04, d, 'wood'); p.box(OAK, 0, 0.39, 0.02, w - 0.06, 0.03, d - 0.06, 'wood');
      const n = Math.max(2, Math.round(w / 0.45)), s = w / n;
      for (let i = 0; i <= n; i++) p.box(OAK, -hw + 0.015 + (i * (w - 0.03)) / n, 0.08, 0.02, 0.03, 0.64, d - 0.06, 'wood');
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) pile(p, SETS[v % 6][(i + j) % 4], span(i, n, w), 0.08 + j * 0.34, 0, Math.min(0.32, s - 0.08), 0.2 + ((i + j) % 2) * 0.05, Math.min(0.3, d - 0.1));
      const m = Math.max(1, Math.round(w / 0.75)), size = Math.min(0.78, (w / m) * 1.08, top - 0.85);
      for (let i = 0; i < m; i++) {
        const x = span(i, m, w);
        const set = SETS[v % 6];
        arm(p, set[(i + (v >= 6 ? 1 : 0)) % set.length], x, top - 0.06, -hd + 0.1, back, size);
        if (top - 0.06 - size > 0.95) cap(p, v + i, x, 0.76, -0.02);
      }
      if (text === '-') p.box(c, 0, top, back - 0.05, w, 0.3, 0.05);
      else board(p, sign(text || 'Gameday Gear', c, w, 0.3), c, 0, top, back - 0.05, w, 0.3, false);
      return true;
    }
    case 'capwall': {
      const top = h - 0.3, { ys, step } = carcass(p, OAK, w, top, d, hd, 6, 0.15);
      ys.forEach((y, j) => {
        if (j === 0) { for (let i = 0; i < Math.round(w / 0.45); i++) pile(p, v + i, span(i, Math.round(w / 0.45), w - 0.1), y, 0, 0.3, step - 0.1, Math.min(0.3, d - 0.1)); return; }
        const hats = j >= 3, n = Math.max(2, Math.floor((w - 0.1) / (hats ? 0.27 : 0.16)));
        for (let i = 0; i < n; i++) { const x = span(i, n, w - 0.1), k = v + j + Math.floor(i / 3); if (hats) cap(p, k, x, y, 0.04); else mug(p, k, x, y, -hd + 0.12, j === 1); }
      });
      board(p, sign(text || 'Hats & Gifts', c, w, 0.3), c, 0, top, hd - 0.08, w, 0.3, false);
      return true;
    }
    case 'fourway': {
      p.box(INK, 0, 0, 0, w * 0.8, 0.03, 0.05, 'metal'); p.box(INK, 0, 0, 0, 0.05, 0.03, d * 0.8, 'metal');
      p.box(INK, 0, 0, 0, 0.05, h + 0.1, 0.05, 'metal');
      for (let q = 0; q < 4; q++) { p.side(q); arm(p, v * 5 + (q % 2) + (v % 2 ? 8 : 0), 0, h - (q % 2) * 0.12, -Math.min(hw, hd) + 0.05, -0.03, 0.74); }
      p.side(0);
      board(p, sign(text || ['New Arrivals', '$24.99', 'Hoodies', 'Game Day'][v % 4], c, 0.5, 0.2), c, 0, h + 0.1, 0, 0.5, 0.2);
      return true;
    }
    case 'spiritrail': {
      for (const e of [-1, 1]) { p.tube(INK, [e * (hw - 0.04), 0, 0], [e * (hw - 0.04), h, 0], 0.016); p.box(INK, e * (hw - 0.04), 0, 0, 0.03, 0.03, d, 'metal'); }
      p.tube(INK, [-hw + 0.04, h - 0.02, 0], [hw - 0.04, h - 0.02, 0], 0.016);
      const n = Math.max(4, Math.floor((w - 0.2) / (p.fine ? 0.09 : 0.22)));
      for (let i = 0; i < n; i++) {
        const g = v * 3 + Math.floor((i * 3) / n) + (v % 2) * 8, end = i === 0 || i === n - 1;
        const x = span(i, n, w - 0.2);
        if (p.fine && !end) p.box(shade(COLOURWAYS[way(g)][0], 0.85), x, h - 0.7, 0, 0.035, 0.54, 0.38, 'fabric');
        p.sub(x, 0, (i < n / 2 ? -1 : 1) * Math.PI / 2 + (end ? 0 : (p.r(i, v) - 0.5) * 0.3), () => shirt(p, g, 0, h, 0, 0.74, end ? WHITE : 0xc8c8c8));
      }
      for (const q of [0, 2]) { p.side(q); shirt(p, v * 3 + (q ? 2 : 0) + (v % 2) * 8, q ? -w * 0.22 : w * 0.22, h - 0.04, -0.39, 0.7); }
      p.side(0);
      return true;
    }
    case 'spirittable': {
      const top = 0.78;
      legs(p, INK, w - 0.06, d - 0.06, top - 0.05);
      p.box(OAK, 0, top - 0.05, 0, w, 0.05, d, 'wood'); p.box(OAK, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1, 'wood');
      const n = Math.max(2, Math.round(w / 0.4)), s = (w - 0.06) / n;
      p.box(shade(OAK, 0.9), 0, top, 0, w - 0.2, 0.26, d * 0.3, 'wood');
      for (const q of [0, 2]) {
        p.side(q);
        for (let i = 0; i < n; i++) {
          const x = span(i, n, w - 0.06), k = v * 3 + i + q;
          pile(p, k, x, top, -d * 0.32, Math.min(0.32, s - 0.05), 0.12 + ((i + v) % 3) * 0.05, d * 0.3);
          if (p.fine) pile(p, k + 4, x, 0.23, -d * 0.22, Math.min(0.3, s - 0.08), 0.18, d * 0.3);
          if (!q) { if (v % 2) cap(p, k, x * 0.85, top + 0.26, 0.04); else mug(p, k, x * 0.85, top + 0.26, 0, true); }
        }
      }
      p.side(0);
      return true;
    }
    case 'spiritdesk': {
      body(p, c, w, 1.0, d, OAK);
      p.plain(c === NAVY ? ORANGE : 0xe8e4dc, 0, 0.78, -hd + 0.03, w - 0.06, 0.08);
      const sw = Math.min(w - 0.3, 2.2);
      face(p, sign(text || 'Checkout', c, sw, 0.36), 0, 0.3, -hd + 0.03, sw, 0.36);
      register(p, w * 0.12, 1.0, 0.08);
      pile(p, v, -hw + 0.3, 1.0, 0.02, 0.3, 0.15, 0.28);
      return true;
    }
    case 'press': {
      const top = 0.9;
      legs(p, INK, w - 0.06, d - 0.06, top - 0.05, 0.06);
      p.box(OAK, 0, top - 0.05, 0, w, 0.05, d, 'wood'); p.box(0x5a5c60, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1, 'metal');
      for (let i = 0; i < 3; i++) p.pack(cell('carton', i + v), span(i, 3, w - 0.2), 0.23, 0, 0.42, 0.32, d - 0.25, { back: true });
      const x = -w * 0.25;
      p.box(0x2a4a8a, x, top, 0, 0.46, 0.06, 0.5); p.box(0x2a4a8a, x, top, 0.24, 0.12, 0.42, 0.1);
      p.box(0x6a6c70, x, top + 0.06, -0.04, 0.4, 0.05, 0.4); p.flat(wearCell(16 + way(v)), x, top + 0.114, -0.04, 0.38, 0.38, WHITE, RETAIL_MAT);
      p.box(STEEL, x, top + 0.3, -0.04, 0.42, 0.05, 0.42, 'metal'); p.box(0x2a4a8a, x, top + 0.35, 0.06, 0.14, 0.08, 0.4);
      p.rod(INK, [x, top + 0.42, 0.1], [x, top + 0.55, -0.28], 0.035, 'paint');
      p.box(INK, x + 0.12, top + 0.4, 0.24, 0.12, 0.1, 0.08); p.plain(0xd83a2a, x + 0.12, top + 0.43, 0.196, 0.08, 0.04, 'glow');
      const gx = w * 0.22;
      p.box(0xe4e4e0, gx, top, 0.05, 0.75, 0.36, 0.5); p.plain(0x2a2c30, gx, top + 0.08, -0.204, 0.55, 0.14, 'gloss');
      p.box(0x5a5c60, gx, top + 0.1, -0.28, 0.36, 0.02, 0.18); p.flat(wearCell(17), gx, top + 0.124, -0.28, 0.32, 0.16, WHITE, RETAIL_MAT);
      for (let i = 0; i < 4; i++) p.plain([0x20b0d8, 0xd83080, 0xf0d020, 0x202020][i], gx + 0.12 + i * 0.05, top + 0.26, -0.204, 0.04, 0.06);
      for (const e of [-1, 1]) p.box(INK, e * (hw - 0.05), top, hd - 0.05, 0.04, 0.8, 0.04, 'metal');
      board(p, sign(text || 'Custom Printing', 0xd85a1c, w - 0.1, 0.4), 0xd85a1c, 0, top + 0.75, hd - 0.05, w - 0.1, 0.4);
      return true;
    }
    case 'cornerdesk': {
      body(p, 0x4a4038, w, 1.0, d, 0xc8c0b0);
      p.plain(c, 0, 0.82, -hd + 0.03, w - 0.06, 0.1);
      p.sub(-w * 0.05, 0, 0, () => { for (let j = 0; j < 3; j++) stockRun(p, j === 2 ? 'sweets' : 'candy', v + j * 3, w * 0.8, 0.14 + j * 0.22, -hd - 0.01, 0.05, 0.2); });
      register(p, w * 0.15, 1.0, 0.08);
      const lx = -hw + 0.32;
      p.box(INK, lx, 1.0, 0, 0.5, 0.3, 0.3);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) p.plain([0xd83a3a, 0x3aa04a, 0xe8c020, 0x3a6ad0, 0xa04ac0][(i + j * 2) % 5], lx + span(i, 5, 0.48), 1.02 + j * 0.14, -0.154, 0.08, 0.12);
      return true;
    }
    case 'toywall': case 'toyisle': {
      const two = what === 'toyisle', rows = Math.max(3, Math.round((h - 0.15) / 0.36)), step = (h - 0.15) / rows, frame = 0xf0ece6;
      p.box(mute(c, 0.2), 0, 0, 0, w, 0.15, d); p.box(frame, 0, 0.15, two ? 0 : hd - 0.02, w, h - 0.15, 0.04);
      for (const e of [-1, 1]) p.box(frame, e * (hw - 0.02), 0.15, 0, 0.04, h - 0.15, d);
      for (const q of two ? [0, 2] : [0]) {
        p.side(q);
        const dd = (two ? hd : d) - 0.06;
        for (let j = 0; j < rows; j++) {
          const y = 0.15 + j * step;
          if (j) p.box(frame, 0, y - 0.03, -hd + dd / 2 + 0.02, w - 0.08, 0.03, dd);
          if (text !== 'figures' && j % 2 === 0) shelve(p, j ? 'gifts' : 'candles', v + j + q, w - 0.12, y, -hd + 0.03, Math.min(dd, 0.25), step - 0.03);
          else toys(p, v + j + q, w - 0.12, y, -hd + 0.03, Math.min(dd, 0.25), step - 0.03, text === 'figures' ? j < rows - 1 : j === 1);
        }
      }
      p.side(0);
      if (!two) board(p, sign(text === 'figures' ? 'Figures' : 'Gifts & Toys', c, w, 0.28), c, 0, h, hd - 0.06, w, 0.28, false);
      return true;
    }
    case 'capsules': {
      const n = Math.max(1, Math.round(w / 0.42)), s = w / n, rows = 3, ch = (h - 0.3) / rows;
      p.box(0x3a3a40, 0, 0, 0, w, 0.3, d);
      for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
        const x = span(i, n, w), y = 0.3 + j * ch, k = i + j * 2 + v;
        p.box([0xe8e4dc, 0xd83a3a, 0x3a7ad0, 0xf0c030][k % 4], x, y, 0.01, s - 0.01, ch - 0.01, d - 0.02);
        p.plain(0xf4f0e8, x, y + ch * 0.4, -hd + 0.016, s - 0.08, ch * 0.52);
        for (let m = 0; m < (p.fine ? 8 : 3); m++) p.plain([0xf06a8a, 0x6ac0e0, 0xf6c22a, 0x8ad060, 0xb08ae0][(m + k) % 5], x + ((m % 4) - 1.5) * (s - 0.1) / 4, y + ch * 0.42 + Math.floor(m / 4) * 0.075, -hd + 0.012, (s - 0.1) / 4 - 0.012, 0.065);
        p.tube(STEEL, [x, y + ch * 0.22, -hd + 0.02], [x, y + ch * 0.22, -hd - 0.01], 0.05, 'metal', 8);
        p.plain(INK, x, y + 0.02, -hd + 0.016, 0.12, 0.06);
      }
      board(p, sign(text || 'Capsule Toys', c, w, 0.26), c, 0, h, 0, w, 0.26, false);
      return true;
    }
    case 'claw': {
      p.box(c, 0, 0, 0, w, 0.85, d); p.plain(INK, -w * 0.22, 0.3, -hd - 0.004, 0.3, 0.3);
      p.box(0xe8e4dc, 0, 0.8, -hd - 0.08, w * 0.8, 0.08, 0.16); p.box(INK, 0.1, 0.88, -hd - 0.08, 0.02, 0.1, 0.02); p.lump(0xd82a2a, 0.1, 0.99, -hd - 0.08, 0.03, 0.03, 0.03);
      p.box(0xf4d8e4, 0, 0.85, hd - 0.02, w, h - 1.15, 0.04);
      for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(c, i * (hw - 0.025), 0.85, j * (hd - 0.025), 0.05, h - 1.15, 0.05);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) p.pic(wearCell(24 + ((i + j + v) % 4)), span(i, 3, w - 0.1), 0.85, -hd + 0.15 + j * 0.3, 0.36, 0.36, j ? 0xc0c0c0 : WHITE, RETAIL_MAT);
      p.rod(STEEL, [0.1, h - 0.3, 0], [0.1, h - 0.55, 0], 0.015); p.cyl(STEEL, 0.1, h - 0.62, 0, 0.08, 0.08, 0.03, 8, 'metal');
      p.M.box('glass', WHITE, 0, 0.85, 0, w - 0.02, h - 1.15, d - 0.02, 'tb');
      p.box(c, 0, h - 0.3, 0, w, 0.3, d);
      face(p, sign(text || 'Prize Catcher', c, w - 0.06, 0.24), 0, h - 0.27, -hd - 0.004, w - 0.06, 0.24);
      return true;
    }
    case 'snackisle': {
      p.box(INK, 0, 0, 0, w - 0.08, 0.08, d - 0.08); p.box(OAK, 0, 0.08, 0, w - 0.02, 0.52, d - 0.02, 'wood'); p.box(0xf0ece6, 0, 0.6, 0, w, 0.03, d); p.box(0xf0ece6, 0, 0.63, 0, w - 0.2, 0.3, d * 0.36);
      for (const q of [0, 2]) {
        p.side(q);
        p.plain(mute(c, 0.2), 0, 0.42, -hd + 0.006, w - 0.04, 0.12);
        shelve(p, q ? 'noodles' : 'bites', v + q, w - 0.1, 0.63, -hd + 0.02, d * 0.28, 0.3);
        shelve(p, 'bites', v + q + 3, w - 0.3, 0.93, -d * 0.17, d * 0.16, 0.3);
      }
      p.side(0);
      return true;
    }
    default: return false;
  }
}
