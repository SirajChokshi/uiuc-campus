import type { XZ } from '../../core/data.ts';
import { overlaps, segDist, type Rect } from './geom.ts';
import { HALF, type PRoom } from './plan.ts';

const MIRRORED = 1.3;

export function keepsHeight(kind: string, src: string, given: number, real: number) {
  if ((kind === 'sink' || kind === 'vanity') && real >= MIRRORED && given < real * 0.8) return true;
  return src === 'urinal' && given < real;
}

export function mensRoom(name: string, about: string) {
  const text = (/\b(wo)?mens?\b|\b(fe)?male\b|gentlemen|gents|ladies/i.test(name) ? name : about).toLowerCase();
  return /\b(men|mens|gentlemen|gentlemens|gents|male)\b/.test(text);
}

type Dir = 0 | 1 | 2 | 3;
interface Spot { u: number; v: number; f: Dir }
interface Placed { x: number; z: number; y: number; yaw: number; w: number; h: number; d: number }
interface Washroom<I extends Placed> {
  room: PRoom; items: I[]; hung: Rect[];
  size(k: string): [number, number, number];
  len(side: Dir): number;
  wallPt(side: Dir, t: number, depth: number): XZ;
  onWall(side: Dir, t: number, k: string, o: object, off: number): Spot & { k: string };
  at(u: number, v: number): XZ;
  make(p: Spot & { k: string }): I;
  hasWindow(side: Dir, t: number, w: number): boolean;
}

function rect({ x, z, w, d, yaw }: Placed, pad: number): Rect {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), hx = (c * w + s * d) / 2 + pad, hz = (s * w + c * d) / 2 + pad;
  return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
}

function backed(r: PRoom, [x, z]: XZ, w: number) {
  if (r.doors.some((d) => Math.hypot(d.at[0] - x, d.at[1] - z) < Math.min(d.w, 1.2) * 1.4 + w / 2)) return false;
  return r.walls.some((wl) => {
    const q = segDist(x, z, wl.a, wl.b), m = q.t * wl.len;
    return q.d < HALF + 0.15 && m > w / 2 + 0.15 && m < wl.len - w / 2 - 0.15 && !wl.cuts.some((c) => m > c.t0 - w / 2 - 0.3 && m < c.t1 + w / 2 + 0.3);
  });
}

export function hangDryer<I extends Placed>(a: Washroom<I>, k: string, near: Spot) {
  const [w] = a.size(k), spots: [number, Dir, number][] = [];
  const [ax, az] = a.at(near.u, near.v);
  for (const s of [0, 1, 2, 3] as Dir[]) for (let t = w / 2 + 0.15; t <= a.len(s) - w / 2 - 0.15; t += 0.2) {
    const [x, z] = a.wallPt(s, t, 0);
    spots.push([Math.hypot(x - ax, z - az) + (s === near.f ? 0 : 1), s, t]);
  }
  spots.sort((p, q) => p[0] - q[0]);
  for (const [, s, t] of spots) {
    if (!backed(a.room, a.wallPt(s, t, 0), w) || a.hasWindow(s, t, w)) continue;
    const it = a.make(a.onWall(s, t, k, {}, -0.07)), r = rect(it, 0.15);
    if (a.hung.some((q) => overlaps(q, r)) || a.items.some((i) => i.y + i.h > it.y - 0.3 && overlaps(rect(i, 0), r))) continue;
    a.items.push(it); a.hung.push(r);
    return true;
  }
  return false;
}
