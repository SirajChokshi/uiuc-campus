import type { Cut } from '../mesh.ts';
import type { Band, Fit, Panel } from '../place.ts';
import { MODE, TRIM } from '../style.ts';

type Span = [number, number];
const SINGLE = new Set<number>([MODE.punched, MODE.arched, MODE.pointed, MODE.round]);
const GRAZE = 0.03;

const flush = (fit: Fit, c: Cut): Panel | undefined => fit.panels.find((p) => p.win && p.id && Math.abs(p.depth) <= 0.01 && SINGLE.has(p.win.mode) && p.glass === undefined
  && Math.abs(p.s0 - c.s0) < 1e-6 && Math.abs(p.s1 - c.s1) < 1e-6 && Math.abs(p.y0 - c.y0) < 1e-6 && Math.abs((p.loft?.from ?? p.y1) - c.y1) < 1e-6);

export function bandGaps(fit: Fit, B: Band): Span[] {
  const mid = (B.y0 + B.y1) / 2, out: Span[] = [];
  for (const c of fit.cuts) {
    if (c.coat || !(c.y0 < mid && c.y1 > mid) || c.s1 <= B.s0 || c.s0 >= B.s1) continue;
    const p = flush(fit, c);
    if (!p) { out.push([c.s0, c.s1]); continue; }
    const w = p.win!, top = Math.min(c.y1, p.base + p.rows * w.floorH), half = Math.min(w.w, p.bw) / 2 + (w.trimBits & TRIM.surround ? 0.11 : 0);
    const below = w.trimBits & TRIM.sill ? 0.08 : 0;
    let hit = false;
    for (let r = Math.max(0, Math.floor((B.y0 - p.base) / w.floorH)); r < p.rows && p.base + r * w.floorH < Math.min(top, B.y1 + below); r++) {
      const lo = p.base + r * w.floorH + w.sill;
      if (Math.min(B.y1, lo + w.h, top) - Math.max(B.y0, lo - below) > GRAZE) { hit = true; break; }
    }
    if (hit) for (let i = 0; i < p.n; i++) { const s = p.a + (i + 0.5) * p.bw; out.push([Math.max(c.s0, s - half), Math.min(c.s1, s + half)]); }
  }
  return out;
}
