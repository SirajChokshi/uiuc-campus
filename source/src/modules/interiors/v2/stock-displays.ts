import { shade, type UV } from '../mesher.ts';
import { GLOW_MAT, GOODS_MAT, cell, part, type Family } from './stock-atlas.ts';
import { body, legs } from './stock-draw.ts';
import { onTable, shelve, type Line } from './stock-goods.ts';
import { INK, Pen, STEEL, WHITE } from './stock-pen.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const COVERS: Partial<Record<Line, Family>> = { books: 'novel', comics: 'comic', video: 'disc', media: 'cover', games: 'game' };

function pages(p: Pen, l: Line, k: number, x: number, y: number, z: number, w: number, h: number, d: number, lid: UV) {
  if (l !== 'books' && l !== 'comics') { p.pack(cell('spine', k), x, y, z, w, h, d, { lid }); return; }
  p.pack(cell('white'), x, y, z, w, h, d, { c: 0xd8d0c0 });
  p.flat(lid, x, y + h + 0.003, z, w, d);
  p.plain(p.of([0x7a2a24, 0x2a4a6a, 0x3a5a4a, 0xb89050, 0x2a2a2e], k), x, y + h - 0.012, z - d / 2 - 0.003, w, 0.012);
}

export function stand(p: Pen, l: Line, v: number, w: number, h: number, d: number, c: number) {
  const cover = COVERS[l], top = Math.min(h, 0.8), rise = 0.24, mid = d * (cover ? 0.36 : 0.44), ledge = (d - mid) / 2;
  legs(p, shade(c, 0.8), w - 0.08, d - 0.08, top - 0.05, 0.06);
  p.wood(c, 0, top - 0.05, 0, w, 0.05, d);
  p.wood(shade(c, 0.9), 0, 0.2, 0, w - 0.14, 0.03, d - 0.14);
  p.wood(shade(c, 1.1), 0, top, 0, w - 0.16, rise, mid);
  p.most = 8;
  for (const q of [0, 2]) {
    p.side(q);
    const z = -d / 2 + ledge / 2, k = v * 7 + q * 3;
    if (cover) {
      const n = Math.max(2, Math.round((w - 0.1) / 0.26)), s = (w - 0.1) / n, bw = Math.min(s - 0.06, l === 'media' || l === 'games' ? 0.28 : 0.17), bh = l === 'media' || l === 'games' ? bw : bw * 1.45;
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w - 0.1), uv = cell(cover, p.n(k + i));
        const up = 0.05 + ((i + k) % 3) * 0.025;
        pages(p, l, k + i, x, top, z - 0.03, bw, up, Math.min(ledge - 0.1, bh), uv);
        p.lean(cell(cover, p.n(k + i, 4)), x, top + up, -mid / 2 - 0.07, Math.min(bw, 0.18), 0.22, 0.065);
      }
      const m = Math.max(1, Math.floor((w - 0.2) / 0.22));
      for (let i = 0; i < m; i++) p.pack(cell(cover, k + i * 5), span(i, m, w - 0.2), top + rise, -mid / 4, 0.17, 0.24, 0.05);
      if (p.fine) for (let i = 0; i < n; i++) pages(p, l, k + i + 2, span(i, n, w - 0.2), 0.23, -d / 4, bw, 0.14, 0.22, cell(cover, k + i));
    } else {
      shelve(p, l, k, w - 0.08, top, -d / 2, ledge + 0.04, 0.36);
      if (p.fine) shelve(p, l, k + 5, w - 0.24, 0.23, -d / 2 + 0.08, d / 2 - 0.1, 0.4);
    }
  }
  p.side(0);
  if (!cover) onTable(p, l, v * 7 + 11, w - 0.2, top + rise, Math.min(mid, 0.5));
}

export function bin(p: Pen, l: Line, v: number, w: number, d: number, c: number) {
  const f = COVERS[l] ?? 'comic', a = f === 'cover' ? 0.31 : 0.2, H = f === 'cover' ? 0.31 : 0.27;
  legs(p, shade(c, 0.8), w - 0.1, d - 0.1, 0.62);
  p.wood(c, 0, 0.62, 0, w, 0.06, d);
  p.wood(shade(c, 0.9), 0, 0.2, 0, w - 0.14, 0.03, d - 0.14);
  p.wood(c, 0, 0.68, 0, w, 0.3, 0.04);
  const n = Math.max(1, Math.floor(w / (a + 0.08))), s = w / n;
  for (const q of [0, 2]) {
    p.side(q);
    p.wood(c, 0, 0.68, -d / 2 + 0.02, w, 0.1, 0.04);
    for (let i = 0; i <= n; i++) p.wood(c, -w / 2 + 0.015 + (i * (w - 0.03)) / n, 0.68, -d / 4, 0.025, 0.14, d / 2 - 0.04);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w), k = v * 5 + i + q * 7, deep = d / 2 - 0.22;
      p.box(0x2a2624, x, 0.68, -d / 2 + 0.18 + deep / 2, a, H * 0.85, deep);
      p.M.quad(GOODS_MAT, WHITE, [x - a / 2, 0.683 + H * 0.85, -d / 2 + 0.18], [0, 0, deep], [a, 0, 0], part(cell('spines', k), 0, 0, 0.4, 1));
      p.lean(cell(f, p.n(k)), x, 0.68, -d / 2 + 0.08, Math.min(a, s - 0.05), H, 0.09);
    }
    if (p.fine) for (let i = 0; i < Math.max(1, n >> 1); i++) p.pack(cell('carton', i + v), span(i, Math.max(1, n >> 1), w - 0.2), 0.23, -d / 4, 0.36, 0.26, 0.3, { c: 0xe8e8e8 });
  }
  p.side(0);
}

export function tanks(p: Pen, v: number, w: number, h: number, d: number, two: boolean) {
  const n = Math.max(1, Math.round(w / 0.65)), s = (w - 0.06) / n, rows = h > 1.5 ? 2 : 1, base = 0.5, step = (h - base) / rows;
  p.box(0x2c2e32, 0, 0, 0, w, base, d);
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(INK, i * (w / 2 - 0.02), base, j * (d / 2 - 0.02), 0.04, h - base, 0.04, 'metal');
  if (!two) p.box(0x1e2024, 0, base, d / 2 - 0.02, w, h - base, 0.04);
  for (let r = 0; r < rows; r++) {
    const y = base + r * step, th = step - 0.2;
    if (r) p.box(0x2c2e32, 0, y - 0.04, 0, w, 0.04, d);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.06), tw = s - 0.04, td = d - 0.1, k = v * 3 + r * 2 + i, uv = cell('tank', [0, 1, 2, 3, 5][k % 5]);
      p.box(INK, x, y, 0, tw, 0.03, td); p.box(INK, x, y + th, 0, tw, 0.05, td);
      p.pic(uv, x, y + 0.03, -td / 2 + 0.005, tw, th - 0.03, 0xd0d0d0, GLOW_MAT, 0.8, 0.9);
      p.M.quad(GLOW_MAT, 0xc0c0c0, [x - tw / 2, y + 0.03, td / 2 - 0.005], [tw, 0, 0], [0, th - 0.03, 0], uv, 0.8, 0.9);
      const end = part(uv, 0.2, 0, 0.6, 1);
      p.M.quad(GLOW_MAT, 0xa0a0a0, [x + tw / 2 - 0.005, y + 0.03, td / 2], [0, 0, -td], [0, th - 0.03, 0], end, 0.7, 0.8);
      p.M.quad(GLOW_MAT, 0xa0a0a0, [x - tw / 2 + 0.005, y + 0.03, -td / 2], [0, 0, td], [0, th - 0.03, 0], end, 0.7, 0.8);
      p.pic(part(cell('tags'), 0, 0, 0.2, 1), x, y + th + 0.005, -td / 2 - 0.004, 0.14, 0.04);
    }
  }
  p.box(0x2c2e32, 0, h - 0.04, 0, w, 0.04, d);
}

export function serve(p: Pen, l: Line, v: number, w: number, d: number, c: number) {
  const top = 0.82, h = 1.25, hw = w / 2, hd = d / 2, f: Family = l === 'deli' ? 'deli' : 'meat';
  body(p, c, w, top, d, 0xd8d8d4);
  const n = Math.max(2, Math.round(w / 0.4)), s = (w - 0.1) / n;
  for (let i = 0; i < n; i++) {
    const x = span(i, n, w - 0.1), uv = cell(f, v + i);
    p.lean(uv, x, top + 0.01, -hd + 0.08, s - 0.03, 0.1, d * 0.62, 0xc8c8c8, GLOW_MAT);
    p.lean(cell('white'), x + s * 0.2, top + 0.06, -hd + 0.2, 0.07, 0.05, 0.01, 0xe8e8e8);
  }
  p.M.quad('glass', WHITE, [hw, top, -hd + 0.03], [-w, 0, 0], [0, h - top, 0.15]);
  p.M.quad('glass', WHITE, [hw, h, -hd + 0.18], [-w, 0, 0], [0, 0, d - 0.3]);
  for (const x of [-hw + 0.02, hw - 0.02]) {
    p.rod(STEEL, [x, top, -hd + 0.03], [x, h, -hd + 0.18], 0.03);
    p.rod(STEEL, [x, h, -hd + 0.18], [x, h, hd - 0.12], 0.025);
    p.rod(STEEL, [x, top, hd - 0.12], [x, h, hd - 0.12], 0.025);
  }
  p.box(STEEL, 0, h - 0.02, -hd + 0.18, w, 0.03, 0.03, 'metal');
  p.box(0xa8a090, 0, h - 0.05, -hd + 0.22, w - 0.1, 0.015, 0.02, 'glow');
}
