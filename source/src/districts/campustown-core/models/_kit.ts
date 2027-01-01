import type { Kit, Mat, P2 } from '../../../modules/landmarks/kit.ts';

export interface Hole { u0: number; u1: number; y0: number; y1: number; fill?: (h: Hole, d: number) => void }

export const hole = (u: number, y: number, w: number, h: number, fill?: Hole['fill']): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0: y, y1: y + h, fill });

export function pierced(k: Kit, m: Mat, len: number, y0: number, y1: number, depth: number, holes: Hole[], back: Mat) {
  if (k.lo) {
    k.panel(m, 0, y0, len, y1, 0);
    for (const h of holes) k.panel(back, h.u0, h.y0, h.u1, h.y1, 0.06);
    return;
  }
  const [a, b] = [Math.min(...holes.map((h) => h.u0), len), Math.max(...holes.map((h) => h.u1), 0)];
  if (holes.length) k.panel(back, a, Math.min(...holes.map((h) => h.y0)), b, Math.max(...holes.map((h) => h.y1)), -depth);
  k.extrude(m, [[0, y0], [len, y0], [len, y1], [0, y1]], -depth, 0, holes.map((h): P2[] => [[h.u0, h.y0], [h.u1, h.y0], [h.u1, h.y1], [h.u0, h.y1]]));
  for (const h of holes) h.fill?.(h, -depth);
}

export const glazing = (k: Kit, glass: Mat, fr: Mat, bay = 1.5, rows = 1, lit = 0.3) => (h: Hole, d: number) => {
  const w = h.u1 - h.u0, n = Math.max(1, Math.round(w / bay)), bw = w / n;
  if (!k.hi) { k.panel({ ...glass, glow: lit * 0.5 }, h.u0, h.y0, h.u1, h.y1, d + 0.02); return; }
  for (let i = 0; i < n; i++) {
    const x = h.u0 + i * bw;
    k.panel(k.glassFor({ glass, lit }), x, h.y0, x + bw, h.y1, d + 0.02);
    if (i) k.relief(fr, x - 0.05, h.y0, x + 0.05, h.y1, 0.08, d);
  }
  for (let j = 1; j < rows; j++) { const y = h.y0 + ((h.y1 - h.y0) * j) / rows; k.relief(fr, h.u0, y - 0.05, h.u1, y + 0.05, 0.09, d); }
};

export function glassDoors(k: Kit, u: number, y: number, w: number, h: number, d: number, fr: Mat) {
  const x0 = u - w / 2, x1 = u + w / 2, leaf = Math.min(h, 2.3);
  k.panel({ s: 'glass', c: 0x3a4448, glow: 1.1 }, x0, y, x1, y + h, d + 0.04);
  if (!k.hi) return;
  const n = Math.max(1, Math.round(w / 1));
  for (let i = 0; i <= n; i++) { const x = x0 + (w * i) / n; k.relief(fr, x - 0.07, y, x + 0.07, y + h, 0.12, d); }
  k.relief(fr, x0, y, x1, y + 0.25, 0.12, d);
  k.relief(fr, x0, y + leaf - 0.05, x1, y + leaf + 0.1, 0.12, d);
  for (let i = 0; i < n; i++) { const x = x0 + (w * (i + 0.5)) / n; k.relief({ s: 'plain', c: 0xa0a3a6, m: 0.7, r: 0.4 }, x - 0.3, y + 1, x + 0.3, y + 1.07, 0.2, d); }
}
