import type { Kit, V } from '../kit.ts';
import type { Bridge } from './survey.ts';

export const SIGNS = 'bridges.signs';
export const ATLAS_W = 1024;
export type SignKind = 'clearance' | 'banner' | 'marker' | 'stencil';
export interface Cell { kind: SignKind; text: string; x: number; y: number; w: number; h: number }
export interface Atlas { cells: Cell[]; h: number; find: Map<string, number> }

const SIZE: Record<SignKind, [number, number]> = { clearance: [256, 88], marker: [64, 192], stencil: [192, 64], banner: [1024, 128] };

export function clearanceText(m: number) {
  const inches = Math.floor(m / 0.0254), ft = Math.floor(inches / 12);
  return `${ft}'-${inches % 12}"`;
}
export const numberOf = (b: Bridge) => `${120 + (b.seed % 9)}.${(b.seed >> 5) % 10}`;

export function atlasOf(all: Bridge[]): Atlas {
  const a: Atlas = { cells: [], h: 0, find: new Map() };
  let x = 0, y = 0, row = 0;
  const want: [SignKind, string][] = [];
  for (const b of all) {
    if (b.known.banner && b.over) want.push(['banner', b.known.banner.text]);
    for (const p of b.placards) want.push(['clearance', p.text]);
    if (b.supports.length && b.over) want.push(['marker', '']);
    if (b.cls === 'rail' && b.over && (b.style === 'through' || b.style === 'girder')) want.push(['stencil', numberOf(b)]);
  }
  want.sort((p, q) => SIZE[q[0]][1] - SIZE[p[0]][1]);
  for (const [kind, text] of want) {
    const key = `${kind}:${text}`;
    if (a.find.has(key)) continue;
    const [w, h] = SIZE[kind];
    if (x + w > ATLAS_W) { x = 0; y += row + 8; row = 0; }
    a.find.set(key, a.cells.length);
    a.cells.push({ kind, text, x, y, w, h });
    x += w + 8; row = Math.max(row, h);
  }
  a.h = 2 ** Math.ceil(Math.log2(Math.max(64, y + row + 4)));
  for (const b of all) for (const p of b.placards) p.cell = a.find.get(`clearance:${p.text}`)!;
  return a;
}

export function lettering(k: Kit, A: Atlas, cell: number, p: V[], u0 = 0, u1 = 1, shade = 1) {
  const c = A.cells[cell];
  if (!c) return;
  const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[3][0] - p[0][0], by = p[3][1] - p[0][1], bz = p[3][2] - p[0][2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const u = (t: number) => (c.x + 1 + (c.w - 2) * t) / ATLAS_W, v = (t: number) => 1 - (c.y + 1 + (c.h - 2) * (1 - t)) / A.h;
  const i = k.n;
  k.use(0, 0xffffff, shade, c.kind === 'clearance' ? 1 : c.kind === 'banner' ? 2 : 0);
  [[u0, 0], [u1, 0], [u1, 1], [u0, 1]].forEach(([s, t], j) => k.v(p[j][0], p[j][1], p[j][2], nx, ny, nz, u(s), v(t)));
  k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
