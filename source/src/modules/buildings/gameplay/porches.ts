import type { XZ } from '../../../core/data.ts';
import { porchSpan } from '../fixes/porch-fit.ts';
import { pt2, type MeshBuf } from '../mesh.ts';
import type { Door } from '../model.ts';
import { onTerrace } from '../named.ts';
import { distToRing, type Edge } from '../poly.ts';
import { face, upright, type Keep } from './keep.ts';

function fenced(keep: Keep, o: Door, e: Edge, d: number) {
  if (o.w < 0.8 || (o.ramp && o.rise > 0.1)) return false;
  const foot = d + Math.ceil(o.rise / 0.17) * 0.32;
  const K = o.cols;
  if (K) {
    let lo = -Infinity, hi = Infinity;
    for (const s of K.at) { if (s < o.s) lo = Math.max(lo, s + K.r); else hi = Math.min(hi, s - K.r); }
    const a = Math.max(lo, o.s - o.w / 2 - 0.45), b = Math.min(hi, o.s + o.w / 2 + 0.45);
    if (b - a < 1.2) return false;
  }
  const own = keep.mass(o);
  for (let t = 0.8; t <= foot + 1.2; t += 0.5) {
    const p = pt2(e, o.s, t);
    if (!keep.walkable(p, o) || (!o.seat && own.poly.some((r) => distToRing(r, p[0], p[1]) < 0.6))) return false;
  }
  return !keep.crossed(o);
}

export function porch(b: MeshBuf, keep: Keep, o: Door) {
  const m = keep.m, e = face(o), d = o.depth, y = o.ground + o.rise, a = o.s - o.w / 2, z = o.s + o.w / 2;
  const run = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];
  if (!run) return;
  const [pa, pb] = porchSpan(o, run);
  const aside = (s: number, r: number) => Math.abs(s - o.s) - r >= Math.max(0.5, o.w / 2) + 0.05;

  if (!o.cols && /craft|bungalow|prairie/i.test(m.b.style ?? '')) {
    const posts = Math.max(2, Math.round((pb - pa) / 3) + 1);
    for (let i = 0; i < posts; i++) {
      let s = pa + 0.15 + ((pb - pa - 0.3) * i) / (posts - 1);
      if (Math.abs(s - o.s) < o.w / 2 + 0.4) s = s < o.s ? a - 0.5 : z + 0.5;
      const p = pt2(e, s, d - 0.3);
      if (aside(s, 0.2) && keep.free(p, 0.2, o) && !keep.onWalk(p, 0.2)) b.ebox(e, s - 0.2, s + 0.2, y, y + 0.9, d - 0.5, d - 0.1, 3);
    }
  }

  if (o.rise <= 0.3 || (m.terraces && onTerrace(m.terraces, pt2(o.wall.e, o.s, 1), y)) || !fenced(keep, o, e, d)) return;
  const rail = (from: XZ, to: XZ) => {
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.4 || to[0] < from[0]) return;
    const p = pt2(e, ...from), q = pt2(e, ...to);
    if (keep.clear(p, q, o)) upright(b, p, q, y - 0.1, y + 0.9);
  };
  const f = d - 0.15, l = pa + 0.15, r = pb - 0.15;
  rail([l, f], [a - 0.45, f]); rail([z + 0.45, f], [r, f]);
  if (aside(l, 0)) rail([l, 0], [l, f]);
  if (aside(r, 0)) rail([r, 0], [r, f]);
}
