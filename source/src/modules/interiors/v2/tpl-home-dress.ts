import type { XZ } from '../../../core/data.ts';
import { clamp, inPoly, rCenter, rd, rw } from '../geom.ts';
import { dist, on, type Fit, type Piece, type Score, type Side } from './tpl-home-fit.ts';
import type { Patch } from './tpl-home-shell.ts';
import { kit, type Kit } from './tpl-home-stock.ts';

export const patch = (s: Side, a: number, b: number, y0 = 0, y1 = 99): Patch => ({ o: s.a, dir: s.dir, n: s.n, a: Math.max(0, a), b: Math.min(s.len, b), y0, y1 });
export const at = (p: Piece): XZ => [p.it.x, p.it.z];
export const by = (p: Piece, across: number, ahead: number): XZ => [p.it.x - p.n[1] * across + p.n[0] * ahead, p.it.z + p.n[0] * across + p.n[1] * ahead];
export const sized = (k: Kit, w = 1, h = w, d = w): Kit => ({ ...k, w: k.w * w, h: k.h * h, d: k.d * d, parts: undefined });

export class Gallery {
  F: Fit; list: Kit[]; i: number;
  low = 0;
  kept?: Side;
  repeats = false;
  constructor(F: Fit, ids: string[], turn = 0) {
    this.F = F; this.i = turn;
    this.list = ids.map((id) => kit(F.f, F.r, 'art', id)).filter((k): k is Kit => !!k);
  }
  next(scale = 1): Kit | null {
    const k = !this.list.length ? this.F.k('art') : this.repeats ? this.list[this.i % this.list.length] : this.list.map((_, j) => this.list[(this.i + j) % this.list.length]).find((q) => !this.F.items.some((it) => it.model === q.model)) ?? null;
    this.i++;
    return k && scale !== 1 ? sized(k, scale, scale, 1) : k;
  }
  over(p: Piece | null | undefined, scale = 1, gap = 0.25): Piece | null {
    if (!p?.side || p.side === this.kept) return null;
    const k = this.next(scale);
    return k && this.F.mount(k, p.side, p.t!, Math.max(this.low, p.k.h + gap, 1.5 - k.h / 2));
  }
  hang(score: Score, scale = 0.85): Piece | null {
    const k = this.next(scale);
    return k && this.F.hang(k, (s, t) => (s === this.kept ? Infinity : score(s, t)), Math.max(this.low, 1.55 - k.h / 2));
  }
}

export const bare = (F: Fit, pull = 0.5): Score => (s, t) => (s.len < 1.6 ? Infinity : Math.abs(t - s.len / 2) * pull - Math.min(s.len, 6) * 0.2 + F.pieces.reduce((c, p) => c + (p.it.y > 0.9 && p.k.d < 0.2 && dist(at(p), on(s, t)) < 2.5 ? 5 : 0), 0));

export const facing = (p: Piece, reach = 9): Score => (s, t) => {
  if (s.n[0] * p.n[0] + s.n[1] * p.n[1] > -0.9) return Infinity;
  const q = on(s, t), dx = q[0] - p.it.x, dz = q[1] - p.it.z, ahead = dx * p.n[0] + dz * p.n[1];
  return ahead > 0 && ahead < reach ? Math.abs(dx * -p.n[1] + dz * p.n[0]) : Infinity;
};
export const daylit: Score = (s, t) => Math.min(6, ...s.glass.map(([a, b]) => Math.abs(t - (a + b) / 2)));

export function curtains(F: Fit, most = 3) {
  const k = F.k('curtains');
  if (!k) return;
  let n = 0;
  for (const s of F.sides) for (const [a, b, , top] of s.glass) {
    const w = b - a;
    if (n >= most || w < 0.7 || w > 3.4 || top > F.r.h - 0.1) continue;
    const t = (a + b) / 2, W = Math.min(clamp(w + 0.7, 1.5, 4), 2 * Math.min(t, s.len - t));
    if (W < w + 0.3) continue;
    const h = Math.min(F.r.h - 0.1, Math.max(top + 0.15, 2.2)) - 0.04;
    if (F.drape({ ...k, w: W, h }, s, t, 0.04, 0.03)) n++;
  }
}

export function lights(F: Fit, k: Kit | null, spacing = 3.6, most = 6, over: XZ[] = [], avoid: XZ[] = []) {
  if (!k) return;
  const pts = over.filter((p) => !avoid.some((q) => dist(p, q) < 1.2));
  const b = F.r.box, nx = Math.max(1, Math.round(rw(b) / spacing)), nz = Math.max(1, Math.round(rd(b) / spacing));
  const grid: XZ[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = b.x0 + ((i + 0.5) * rw(b)) / nx, z = b.z0 + ((j + 0.5) * rd(b)) / nz;
    if ([[0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]].every(([u, v]) => inPoly(F.r.poly, x + u, z + v))) grid.push([x, z]);
  }
  if (!grid.length) grid.push(rCenter(F.r.inner));
  const every = Math.ceil(grid.length / most);
  grid.forEach((p, i) => { if (i % every === 0 && !pts.some((q) => dist(p, q) < spacing * 0.6) && !avoid.some((q) => dist(p, q) < spacing * 0.5)) pts.push(p); });
  const n: XZ = rw(b) >= rd(b) ? [1, 0] : [0, 1];
  for (const [x, z] of pts.slice(0, most)) F.suspend(k, x, z, n);
}
