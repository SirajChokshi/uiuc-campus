import { shade } from '../mesher.ts';
import type { Cell } from './swap-goods-art.ts';
import { edgeOf, type Pen } from './swap-goods-pen.ts';

export type Load = 'cartons' | 'cases' | 'mixed' | 'wrapped' | 'paper' | 'medical' | 'hazard' | 'sacks' | 'drums' | 'pails' | 'totes' | 'crate' | 'cores' | 'files' | 'books' | 'units' | 'rolls' | 'sheets' | 'hard';

const KRAFT: Cell[] = ['card', 'card2', 'plain', 'card4', 'card5', 'card3'];
const ALSO: Partial<Record<Cell, Cell[]>> = { card: ['card', 'plain', 'card5'], card2: ['card2', 'card2', 'plain'], card3: ['card3', 'plain', 'card5'], card4: ['card4', 'plain', 'card'], card5: ['card5', 'card', 'plain'], plain: ['plain', 'card5', 'card'], core: ['core', 'core2'] };
const CASES: Cell[] = ['case1', 'case2', 'case3', 'case4'];
const TINTS = [0xffffff, 0xf2e8dc, 0xe6dccf, 0xfff4e6];
const DRUMS = [0x34567e, 0x46664e, 0x7e3e34, 0x4a4e54, 0xd0d0c8];
const TOTES = [0x4a6a94, 0x8a9096, 0xa85a4a, 0x5a7a64, 0xc0a050, 0x5a5e64];
const SIZES = [[0.4, 0.3, 0.3], [0.6, 0.4, 0.45], [0.55, 0.3, 0.45], [0.38, 0.38, 0.45], [0.3, 0.25, 0.3], [0.55, 0.45, 0.45]];

function pallet(P: Pen, x: number, y: number, w: number, d: number) {
  P.sides('pallet', x, y, 0, w, 0.14, d, 1, 1, 1, 0xffffff, true, 0.9);
  P.M.quad('wood', 0xa88860, [x - w / 2, y + 0.14, d / 2], [w, 0, 0], [0, 0, -d]);
}

function stack(P: Pen, cell: Cell, x: number, y: number, w: number, h: number, d: number, size: number[], c = 0xffffff, lid: Cell = 'lid') {
  const nx = Math.max(1, Math.round(w / size[0])), nz = Math.max(1, Math.round(d / size[2])), ny = Math.max(1, Math.floor(h / size[1] + 0.15));
  const bw = Math.min(size[0] * 1.1, w / nx), bd = Math.min(size[2] * 1.1, d / nz), bh = Math.min(size[1], h / ny);
  const W = bw * nx, D = bd * nz, part = ny > 1 && P.fine && P.r() < 0.55, full = part ? ny - 1 : ny;
  const lidAt = (cx: number, Y: number, cz: number, a: number, b: number) => {
    if (!P.fine || Y > 2.2) { P.top(lid, cx, Y, cz, a * bw, b * bd, c); return; }
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) P.top(lid, cx + (i - (a - 1) / 2) * bw, Y, cz + (j - (b - 1) / 2) * bd, bw, bd, c);
  };
  const face = (P.fine && ALSO[cell]) || cell;
  P.sides(face, x, y, 0, W, bh * full, D, nx, full, nz, c);
  lidAt(x, y + bh * full, 0, nx, nz);
  if (!part) return;
  const a = Math.max(1, nx - 1 - (nx > 2 && P.r() < 0.4 ? 1 : 0)), b = a === nx ? Math.max(1, nz - 1) : nz;
  const cx = x + (P.r() < 0.5 ? -1 : 1) * ((nx - a) * bw) / 2, cz = ((nz - b) * bd) / 2, Y = y + bh * full;
  P.sides(face, cx, Y, cz, a * bw, bh, b * bd, a, 1, b, c, true, 0.92);
  lidAt(cx, Y + bh, cz, a, b);
}

function sacks(P: Pen, x: number, y: number, w: number, h: number, d: number) {
  const cell = P.of<Cell>(['sack', 'sack2', 'sack3']), t = 0.15, n = Math.max(1, Math.floor(h / t));
  const rows = Math.max(2, Math.round(d / 0.45)), cols = Math.max(1, Math.round(w / 0.6)), sw = w / cols, sd = d / rows;
  const low = P.fine ? Math.max(0, n - (y > 2 ? 1 : 2)) : n;
  if (low && (!P.fine || y > 2)) {
    P.sides(edgeOf(cell), x, y, 0, w - 0.02, low * t, d - 0.02, cols, low, rows, 0xf0ece4);
    if (low === n) P.top(cell, x, y + n * t, 0, w - 0.02, d - 0.02);
  } else for (let j = 0; j < low; j++) {
    const turn = j % 2 === 1, a = turn ? Math.max(2, Math.round(w / 0.38)) : cols, b = turn ? Math.max(1, Math.round(d / 0.7)) : Math.max(2, Math.round(d / 0.38));
    const W = w - 0.06, D = d - 0.06, ox = x + P.in(-0.012, 0.012), oz = P.in(-0.012, 0.012), X0 = ox - W / 2, X1 = ox + W / 2, Z0 = oz - D / 2, Z1 = oz + D / 2, Y = y + j * t, e = edgeOf(cell);
    for (let i = 0; i < a; i++) { P.bulge(e, [X1 - (i * W) / a, Y, Z0], [-W / a, 0, 0], t); P.bulge(e, [X0 + (i * W) / a, Y, Z1], [W / a, 0, 0], t); }
    for (let i = 0; i < b; i++) { P.bulge(e, [X1, Y, Z1 - (i * D) / b], [0, 0, -D / b], t); P.bulge(e, [X0, Y, Z0 + (i * D) / b], [0, 0, D / b], t); }
  }
  for (let j = low; j < n; j++) {
    const turn = j % 2 === 1, a = turn ? Math.max(2, Math.round(w / 0.45)) : cols, b = turn ? Math.max(1, Math.round(d / 0.6)) : rows;
    for (let i = 0; i < a; i++) for (let q = 0; q < b; q++) {
      if (j === n - 1 && n > 2 && i === 0 && q === 0 && P.r() < 0.5) continue;
      const cx = x + (i - (a - 1) / 2) * (w / a), cz = (q - (b - 1) / 2) * (d / b);
      if (turn) P.at(cx, cz, Math.PI / 2, () => P.sack(cell, 0, y + j * t, 0, d / b - 0.01, t + 0.02, w / a - 0.01));
      else P.sack(cell, cx, y + j * t, cz, sw - 0.01, t + 0.02, sd - 0.01);
    }
  }
}

function drums(P: Pen, x: number, y: number, w: number, h: number, d: number) {
  const c = P.of(DRUMS), r = Math.min(0.28, w / 4 - 0.01, d / 2), H = Math.min(0.88, h), deep = d >= 0.95 && w >= 1.0;
  const rr = deep ? Math.min(r, d / 4) : r;
  for (const i of [-1, 1]) for (const j of deep ? [-1, 1] : [0]) {
    const cx = x + i * (rr + 0.01), cz = j * (rr + 0.005);
    P.cyl(c, cx, y, cz, rr, H, rr, 12, 'gloss');
    if (P.fine) {
      for (const f of [0.33, 0.66]) P.cyl(shade(c, 0.8), cx, y + H * f, cz, rr + 0.008, 0.025, rr + 0.008, 12);
      P.cyl(shade(c, 0.75), cx, y + H, cz, rr * 0.9, 0.004, rr * 0.9, 12);
      P.cyl(0x2a2a2a, cx + rr * 0.5, y + H, cz, 0.03, 0.015, 0.03, 6);
      if (j <= 0) P.front('paper', cx, y + H * 0.4, cz - rr - 0.006, 0.16, 0.18);
    }
  }
}

function pails(P: Pen, x: number, y: number, w: number, h: number, d: number) {
  const c = P.of([0xe8e6e0, 0xd86a20, 0x3a64a0, 0x8a8e92]), lid = P.of([0x2c5688, 0xe8e6e0, 0x3a3a3a]), r = 0.15, H = 0.37;
  const nx = Math.max(1, Math.floor(w / 0.34)), nz = Math.max(1, Math.floor(d / 0.34)), ny = Math.max(1, Math.min(P.fine ? 2 : 1, Math.floor(h / H)));
  for (let k = 0; k < ny; k++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (i > 0 && i < nx - 1 && j > 0 && j < nz - 1 && k < ny - 1) continue;
    const cx = x + (i - (nx - 1) / 2) * 0.34, cz = (j - (nz - 1) / 2) * 0.34, Y = y + k * H;
    if (!P.fine) { P.cyl(c, cx, Y, cz, r * 0.86, H, r, 6); continue; }
    P.cyl(c, cx, Y, cz, r * 0.86, H - 0.03, r, 8);
    P.cyl(lid, cx, Y + H - 0.04, cz, r + 0.006, 0.04, r + 0.006, 8);
  }
}

export function load(P: Pen, kind: Load, x: number, y: number, w: number, h: number, d: number) {
  w = Math.min(w, 1.2); d = Math.min(d, 1.0);
  pallet(P, x, y, w, d);
  const Y = y + 0.14, H = Math.max(0.25, Math.min(h - 0.14, 1.5)), W = w - 0.04, D = d - 0.04, size = () => P.of(SIZES), c = P.of(TINTS);
  switch (kind) {
    case 'cartons': return stack(P, P.of(KRAFT), x, Y, W, H, D, size(), c);
    case 'cases': return stack(P, P.of(CASES), x, Y, W, H, D, P.of([SIZES[0], SIZES[2], SIZES[4]]));
    case 'paper': return stack(P, 'white', x, Y, W, H, D, [0.45, 0.26, 0.3], 0xffffff, 'film');
    case 'medical': return stack(P, 'white2', x, Y, W, H, D, size(), 0xffffff, 'film');
    case 'hazard': return stack(P, 'hazard', x, Y, W, H, D, [0.55, 0.4, 0.45], 0xffffff, 'film');
    case 'cores': return stack(P, 'core', x, Y, W, H, D, [0.6, 0.16, 0.9], c);
    case 'files': return stack(P, 'archive', x, Y, W, H, D, [0.32, 0.27, 0.4], c);
    case 'books': return stack(P, 'books', x, Y, W, H, D, [0.55, 0.32, 0.3]);
    case 'totes': { const t = P.of(TOTES); return stack(P, 'tote', x, Y, W, H, D, [0.55, 0.32, 0.4], t, 'tote'); }
    case 'hard': return stack(P, 'hard', x, Y, W, Math.min(H, 0.9), D, [0.56, 0.28, 0.45], P.of([0x4a4c50, 0x6e7658, 0x8a8e92, 0xc8a040]), 'film');
    case 'units': return stack(P, 'unit', x, Y, W, H, D, [0.58, 0.6, 0.6], 0xffffff, 'film');
    case 'wrapped': {
      const cell = P.of<Cell>(['wrap', 'wrap', 'wrap2']), ny = Math.max(1, Math.round(H / 0.65));
      P.sides(cell, x, Y, 0, W, H, D, Math.max(1, Math.round(W / 0.6)), ny, Math.max(1, Math.round(D / 0.5)));
      P.top('film', x, Y + H, 0, W, D);
      if (P.fine) P.front('paper', x + W * 0.2, Y + H * 0.45, -D / 2 - 0.006, 0.21, 0.28);
      return;
    }
    case 'mixed': {
      const base = Math.min(0.4, H * 0.6);
      P.sides(P.of(KRAFT), x, Y, 0, W, base, D, 2, 1, 2, c); P.top('lid', x, Y + base, 0, W, D, c);
      const at = Y + base;
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const bw = P.in(0.3, W / 2 - 0.02), bh = Math.min(H - base, P.in(0.2, 0.4)), bd = P.in(0.28, D / 2 - 0.02);
        if (bh < 0.12) break;
        P.pack(P.of([...KRAFT, 'white', 'case3']), x + (u * W) / 4, at, (v * D) / 4, bw, bh, bd, 'lid', P.of(TINTS));
      }
      return;
    }
    case 'sacks': return sacks(P, x, Y, W, H, D);
    case 'drums': return drums(P, x, Y, W, H, D);
    case 'pails': return pails(P, x, Y, W, H, D);
    case 'crate': {
      const ch = Math.min(H, P.in(0.55, 0.8));
      if (W > ch * 1.4) {
        for (const s of [-1, 1]) { P.pic('crate2', [x + (s * W) / 2, Y, (-s * D) / 2], [-s * W, 0, 0], [0, ch, 0], 0xffffff, 0.8, 1); P.pic('crate', [x + (s * W) / 2, Y, (s * D) / 2], [0, 0, -s * D], [0, ch, 0], 0xffffff, 0.74, 0.92); }
      } else P.sides('crate', x, Y, 0, W, ch, D);
      P.top('grain', x, Y + ch, 0, W, D);
      if (H - ch > 0.3 && P.r() < 0.6) P.pack(P.of(KRAFT), x + 0.15, Y + ch, 0, 0.5, 0.3, 0.4);
      return;
    }
    case 'rolls': {
      const col = P.of([0xe8e4da, 0x2a2c30, 0x6a8aa8, 0xb89a70]), r = 0.16, n = Math.max(1, Math.floor(D / 0.33)), ny = Math.max(1, Math.min(3, Math.floor(H / 0.3)));
      for (let j = 0; j < ny; j++) for (let i = 0; i < n - j; i++) {
        const cz = (i - (n - j - 1) / 2) * 0.33;
        P.roll(col, x, Y + r + j * 0.28, cz, r, W, 10);
        if (P.fine) P.roll(0x6a5038, x, Y + r + j * 0.28, cz, 0.05, W + 0.01, 6, 0x2a2018);
      }
      return;
    }
    case 'sheets': {
      const t = P.fine ? 0.05 : 0.15, n = Math.max(2, Math.min(14, Math.floor(H / t)));
      for (let i = 0; i < n; i++) P.box(i % 2 ? 0xc8a478 : 0xb8946a, x + (i % 3) * 0.006, Y + i * t, 0, W, t, D, 'wood');
      return;
    }
    default: { const never: never = kind; return never; }
  }
}
