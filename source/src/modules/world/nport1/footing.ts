import type { Entrance, XZ } from '../../../core/data.ts';
import { colliderOf } from '../build-props.ts';
import type { Solid } from '../library.ts';
import type { Model } from '../model.ts';
import type { Item } from '../props.ts';
import { dist, lerp } from '../util.ts';

export const usualCollider = (it: Item): number[] | null => (it.kind === 'meter' ? [0.06, 1.38] : colliderOf(it));

export interface Run { x: number; z: number; len: number; lo: number; hi: number }

export function barrierRuns(a: XZ, b: XZ, h: number, at: (x: number, z: number) => number): Run[] {
  const l = dist(a, b), P = (t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], Y = (t: number) => at(...P(t));
  const n = Math.max(2, Math.ceil(l / 1.5)), ys = Array.from({ length: n + 1 }, (_, i) => Y(i / n));
  const rise = Math.max(...ys) - Math.min(...ys), [mx, mz] = P(0.5);
  if (rise < 0.25) return [{ x: mx, z: mz, len: l, lo: Y(0.5) - 0.5, hi: Y(0.5) + h }];
  const parts = Math.min(Math.max(1, Math.floor(l / 1)), Math.ceil(rise / 0.2));
  return Array.from({ length: parts }, (_, k) => {
    const t0 = k / parts, t1 = (k + 1) / parts, [x, z] = P((t0 + t1) / 2), y0 = Y(t0), y1 = Y(t1), ym = at(x, z);
    return { x, z, len: l / parts, lo: Math.min(y0, y1, ym) - 0.5, hi: Math.max(ym, (y0 + y1) / 2) + h };
  });
}

const STEP = 0.42, LANE = 0.6, DOOR = 1.2;
const doorsOf = new WeakMap<Model, Entrance[]>();

export function lift(M: Model, it: Item, shape: readonly Solid[], x: number, y: number, z: number) {
  const d = y - it.y;
  if (d <= 0 || !shape.length) return d;
  const top = Math.max(...shape.map((q) => q.y + q.h / 2));
  return top - d < STEP && crosses(M, it.yaw, shape, x, z) ? 0 : d;
}

function crosses(M: Model, yaw: number, shape: readonly Solid[], x: number, z: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let doors = doorsOf.get(M);
  if (!doors) doorsOf.set(M, (doors = M.input.buildings.flatMap((b) => b.entrances ?? [])));
  const near = doors.filter((e) => Math.abs(e.at[0] - x) < 12 && Math.abs(e.at[1] - z) < 12);
  for (const q of shape) {
    const half = q.round ? 0 : q.w / 2, deep = q.round ? q.w : q.d / 2, n = Math.ceil(half * 4);
    for (let i = 0; i <= n; i++) {
      const u = q.x + (n ? (i / n) * 2 - 1 : 0) * half, px = x + u * c + q.z * s, pz = z - u * s + q.z * c;
      for (const h of M.g.near(px, pz, 12, (e) => !e.hidden && !e.bridge && e.layer >= 0)) {
        if (h.e.cls !== 'walk') { if (h.d < h.e.hw + deep) return true; continue; }
        if (half > 1 && Math.abs(h.dx * c - h.dz * s) > 0.8) continue;
        if (h.d < Math.min(LANE, h.e.hw) + deep) return true;
      }
      for (const e of near) for (const f of [0.5, 1.5, 2.5]) {
        if (Math.hypot(e.at[0] - Math.sin(e.yaw ?? 0) * f - px, e.at[1] - Math.cos(e.yaw ?? 0) * f - pz) < DOOR + deep) return true;
      }
    }
  }
  return false;
}
