import type { Win } from '../../../style.ts';
import { ALL, B, L, R, type Pen } from '../../facades-mesh.ts';
import { layoutOf, railAt } from './layout.ts';

export function hungAs(w: Win, guess: boolean) {
  const k = w.verified && layoutOf(w)?.kind;
  return k && k !== 'even' ? k === 'hung' : guess;
}

export function slideAs(w: Win, guess: boolean) {
  const k = w.verified && layoutOf(w)?.kind;
  return k && k !== 'even' ? k === 'slide' : guess;
}

export const ownBars = (w: Win) => { const k = w.verified && layoutOf(w)?.kind; return k === 'high' || k === 'slide'; };

export const drawsOwn = (w: Win) => { const k = w.verified && layoutOf(w)?.kind; return k === 'low' || k === 'uneven'; };

export function drawSplit(P: Pen, w: Win, full: boolean, a: number, b: number, lo: number, hi: number, fw: number, o: number, g: number, ao: number) {
  const S = w.verified && layoutOf(w);
  if (!S || (S.kind !== 'low' && S.kind !== 'uneven')) return false;
  const W = b - a, H = hi - lo, yr = lo + railAt(S, H);
  if (S.kind === 'low') {
    const outer = fw * 1.1, x0 = a + outer, x1 = b - outer, bar = Math.min(0.07, Math.max(0.05, fw * 0.95));
    P.frame(a, b, lo, hi, outer, o, g, ao, ALL, outer, full);
    for (let i = 1; i < S.up[0]; i++) P.post(a + (W * i) / S.up[0], bar, lo + outer, hi - outer, o - 0.01, g, ao, !full);
    P.rail(yr, Math.max(0.06, fw * 1.2), x0, x1, o - 0.015, g, ao, !full);
    return true;
  }
  const outer = fw * 0.7, sw = fw * 0.8, x0 = a + outer, x1 = b - outer, y0 = lo + outer, y1 = hi - outer;
  const up = o - 0.015, dn = g + (o - g) * 0.4;
  P.frame(a, b, lo, hi, outer, o, g, ao, ALL, outer, full);
  const bars = ([c, r]: readonly [number, number], from: number, at: number) => {
    const half = H / 2, t = Math.max(0.03, Math.min(0.05, Math.min(W / c, half / r) * 0.14)) / 2;
    for (let i = 1; i < c; i++) { const x = a + (W * i) / c; P.front(x - t, x + t, from, from + half, at, ao); }
    for (let i = 1; i < r; i++) { const y = from + (half * i) / r; P.front(a, b, y - t, y + t, at - 0.002, ao * 0.97); }
  };
  bars(S.up, yr, dn + 0.004);
  bars(S.down, lo, g + (dn - g) * 0.6);
  P.frame(x0, x1, yr - sw / 2, y1, sw, up, dn, ao, ALL, sw, full);
  P.quad([x0, yr - sw / 2, up, x1, yr - sw / 2, up, x1, yr - sw / 2, dn, x0, yr - sw / 2, dn], 0, -1, 0, ao * 0.5);
  P.front(x0, x0 + sw, y0, yr - sw / 2, dn, ao * 0.95, ao * 0.85); P.front(x1 - sw, x1, y0, yr - sw / 2, dn, ao * 0.95, ao * 0.85);
  P.front(x0 + sw, x1 - sw, y0, y0 + sw * 1.3, dn, ao);
  if (full) P.ring(x0 + sw, x1 - sw, y0 + sw * 1.3, yr - sw / 2, dn, 0, g, true, ao * 0.8, ao * 0.6, L | R | B);
  return true;
}
