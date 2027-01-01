import type { XZ } from '../../../core/data.ts';
import type { Stair } from '../furnish.ts';
import { inPoly, inRect, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';

type At = (t: number, off?: number) => XZ;
const boxes = new WeakMap<Stair[], Map<number, Rect>>();

function leafHits(stairs: Stair[], rect: (s: Stair, pad?: number) => Rect, r: PRoom, at: At, t: number, zf: number, sg: number, lw: number) {
  if (r.kind !== 'stairs') return false;
  let m = boxes.get(stairs);
  if (!m) boxes.set(stairs, (m = new Map(stairs.map((s) => [s.link.room, rect(s, 0.2)]))));
  const b = m.get(r.i);
  if (!b) return false;
  for (let f = 0.1; f <= 1.001; f += 0.15) { const q = at(t, zf + sg * lw * f); if (inRect(b, q[0], q[1])) return true; }
  return false;
}

export function jamb(stairs: Stair[], rect: (s: Stair, pad?: number) => Rect, r: PRoom, at: At, t0: number, t1: number, i: number, n: number, zf: number, sg: number, lw: number): number {
  if (!leafHits(stairs, rect, r, at, i ? t1 : t0, zf, sg, lw)) return i;
  if (n > 1) return -1;
  const q = at(t1, zf + sg * lw);
  return inPoly(r.poly, q[0], q[1]) && !leafHits(stairs, rect, r, at, t1, zf, sg, lw) ? 1 : -1;
}
