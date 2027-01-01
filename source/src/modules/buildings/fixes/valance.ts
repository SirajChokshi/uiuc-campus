import type { XZ } from '../../../core/data.ts';
import type { BuildingSign } from '../fields.ts';
import type { Door, Wall } from '../model.ts';

export interface Band { wall: Wall; s0: number; s1: number; y: number; t: number; d: number; c: number; arc?: XZ[] }

const TALLEST = 0.8;

export const onValance = (g: BuildingSign) => g.style === 'awning' && !g.mount && !(g.height! > TALLEST) && !(g.mountHeight! > 5);

export const doorValance = (o: Door): Band => ({ wall: o.wall, s0: o.s - o.w / 2 - 0.4, s1: o.s + o.w / 2 + 0.4, y: o.ground + o.rise + o.h - 0.1, t: 0.3, d: o.depth + (o.seat ?? 0), c: o.wall.style.awning });

export function valanceFor(bands: Band[], g: BuildingSign, p: XZ, nx: number, nz: number, y: number | undefined, pinned: boolean) {
  let best: { k: Band; s: number; cy: number; w: number; h: number } | undefined, bs = Infinity;
  for (const k of bands) {
    const e = k.wall.e, L = k.s1 - k.s0;
    if (k.arc || k.wall.arc || e.nx * nx + e.nz * nz < 0.7 || L < 1 || L < (g.width ?? 0) * 0.6) continue;
    const dx = p[0] - e.a[0], dz = p[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    const along = Math.max(0, k.s0 - s, s - k.s1), rise = y === undefined ? 0 : Math.abs(y - k.y);
    if (along > (pinned ? 1 : 0.5) || rise > 2 || o > k.d + 3 || o < -3 || along + rise >= bs) continue;
    bs = along + rise;
    const h = Math.max(0.28, Math.min(g.height ?? 0.4, Math.max(k.t, 0.45))), w = Math.min(L - 0.06, g.width ?? L);
    const mid = L < w * 1.6 ? (k.s0 + k.s1) / 2 : Math.min(k.s1 - w / 2, Math.max(k.s0 + w / 2, s));
    best = { k, s: mid, cy: h > k.t ? k.y + k.t - h / 2 : k.y + k.t / 2, w, h };
  }
  return best;
}
