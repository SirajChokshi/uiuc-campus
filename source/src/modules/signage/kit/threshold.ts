import { SURF, type Builder, type P3, type Paint } from '../mesh.ts';
import { clamp } from '../util.ts';
import type { Placed } from './place.ts';
import { num, shift, sliceX, strs, vec } from './spec.ts';

export interface Doorstep {
  u0: number; u1: number;
  d?: number;
  mat: boolean;
}

const MAT: Paint = { c: '#2e2c2a', rough: 1, surf: SURF.fabric };

export function doorstep(p: Placed, u0: number, u1: number): Doorstep | undefined {
  const k = p.fx.kit!, x = (p.fx.entry.extra?.storefront ?? {}) as Record<string, unknown>;
  const gone = strs(x.replaces).map((s) => s.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  if (gone.includes('threshold')) return undefined;
  const mat = k.doormat !== false && !gone.includes('doormat') && !gone.includes('door_mat');
  const along = (gx: number) => p.u0 + p.fit.at[0] - sliceX(k, gx, p.fit.sx);
  const aim = k.doorX === undefined ? (u0 + u1) / 2 : along(k.doorX);

  let best: { u: number; d: number; w: number } | undefined;
  for (const q of (Array.isArray(x.portals) ? x.portals : []) as ({ at?: unknown; width?: unknown } | null)[]) {
    if (!q || !vec(q.at, 3)) continue;
    const [gx, gy, gz] = shift(q.at, p.fx.pivot), u = along(gx);
    if (gy > 1 || u < p.u0 || u > p.u1 || (best && Math.abs(best.u - aim) <= Math.abs(u - aim))) continue;
    const w = num(q.width);
    best = { u, d: -gz, w: w !== undefined && w >= 0.5 ? clamp(w * p.fit.sx, 0.7, 3) : u1 - u0 };
  }
  if (best) return { u0: best.u - best.w / 2, u1: best.u + best.w / 2, d: best.d, mat };

  const mid = (u0 + u1) / 2, reach = Math.min(0.4, (u1 - u0) / 2);
  const pane = p.glass.filter((g) => g.u1 > mid - reach && g.u0 < mid + reach && g.v0 - p.v0 < 0.8).sort((a, b) => a.v0 - b.v0 || a.d - b.d)[0];
  return { u0, u1, d: pane?.d ?? num(x.depth_m), mat };
}

export function layMat(b: Builder, ground: (u: number, d: number) => number, u0: number, u1: number, d0: number, d1: number) {
  const um = (u0 + u1) / 2, dm = (d0 + d1) / 2;
  const c = [ground(u0, d1), ground(u1, d1), ground(u1, d0), ground(u0, d0)], m = ground(um, dm);
  const lo = Math.min(...c), hi = Math.max(...c);
  if (!(hi - lo < 0.25 * Math.hypot(u1 - u0, d1 - d0))) return;
  const ridge = m - (c[0] + c[2]) / 2;
  if (Math.abs(ridge) > 0.06) return;
  const up = 0.025 + Math.max(0, ridge);
  const at: [number, number][] = [[u0, d1], [u1, d1], [u1, d0], [u0, d0]];
  const top = at.map(([u, d], i): P3 => [u, c[i] + up, d]), foot = at.map(([u, d], i): P3 => [u, c[i] - 0.2, d]);
  b.face(MAT, top[0], top[1], top[2], top[3]);
  for (const i of [0, 1, 3]) { const j = (i + 1) % 4; b.face(MAT, foot[i], foot[j], top[j], top[i]); }
}
