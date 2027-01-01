import type { XZ } from '../../core/data.ts';
import type { Edge } from './poly.ts';
import type { RoofPlan } from './roof.ts';

export interface Seg { s0: number; y0: number; s1: number; y1: number }
export interface GableEnd { e: Edge; pieces: RoofPlan['walls']; segs: Seg[]; s0: number; s1: number; base: number;   apex: number; top: number }

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function outline(pieces: XZ[][], base: number): { segs: Seg[]; s0: number; s1: number } {
  const segs: Seg[] = [];
  let s0 = Infinity, s1 = -Infinity;
  for (const p of pieces) {
    const c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]);
    for (let i = 0; i < p.length; i++) {
      let a = p[i], b = p[(i + 1) % p.length];
      s0 = Math.min(s0, a[0]); s1 = Math.max(s1, a[0]);
      if (a[0] > b[0]) [a, b] = [b, a];
      const ds = b[0] - a[0];
      if (ds < 0.02 || Math.max(a[1], b[1]) < base + 0.02) continue;
      if (a[1] + ((b[1] - a[1]) * (c[0] - a[0])) / ds < c[1]) continue;
      segs.push({ s0: a[0], y0: a[1], s1: b[0], y1: b[1] });
    }
  }
  segs.sort((a, b) => a.s0 - b.s0);
  return { segs, s0, s1 };
}

export const heightOn = (g: { segs: Seg[]; base: number }, s: number) => {
  let y = g.base;
  for (const k of g.segs) {
    if (k.s0 > s + 0.01) break;
    if (k.s1 >= s - 0.01) y = Math.max(y, k.y0 + ((k.y1 - k.y0) * Math.min(1, Math.max(0, (s - k.s0) / (k.s1 - k.s0)))));
  }
  return y;
};

export function gableOf(e: Edge, base: number, pieces: XZ[][], src: RoofPlan['walls'] = []): GableEnd {
  const o = outline(pieces, base);
  let apex = (o.s0 + o.s1) / 2, top = base;
  for (const k of o.segs) for (const [s, y] of [[k.s0, k.y0], [k.s1, k.y1]]) if (y > top + 1e-3) { top = y; apex = s; }
  const crest = o.segs.flatMap((k) => [...(k.y0 > top - 0.05 ? [k.s0] : []), ...(k.y1 > top - 0.05 ? [k.s1] : [])]);
  if (crest.length && Math.max(...crest) - Math.min(...crest) > 0.1) apex = (Math.max(...crest) + Math.min(...crest)) / 2;
  return { e, pieces: src, base, apex, top, ...o };
}

export function gablesOf(r: RoofPlan): GableEnd[] {
  if (r.variant === 'sawtooth') return [];
  const by = new Map<Edge, RoofPlan['walls']>();
  for (const w of r.walls) { const l = by.get(w.e); if (l) l.push(w); else by.set(w.e, [w]); }
  const out: GableEnd[] = [];
  for (const [e, walls] of by) {
    const items = walls.map((w) => { const p = w.pts.map((q): XZ => [along(e, q[0], q[2]), q[1]]); return { w, p, a: Math.min(...p.map((q) => q[0])), b: Math.max(...p.map((q) => q[0])) }; }).sort((u, v) => u.a - v.a);
    for (let i = 0; i < items.length;) {
      let j = i + 1, b = items[i].b;
      while (j < items.length && items[j].a < b + 0.05) b = Math.max(b, items[j++].b);
      const run = items.slice(i, j), g = gableOf(e, r.eave, run.map((k) => k.p), run.map((k) => k.w));
      if (g.segs.length && g.top - g.base > 0.4 && g.s1 - g.s0 > 0.8) out.push(g);
      i = j;
    }
  }
  return out;
}
