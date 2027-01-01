import type { Bounds, XZ } from '../../../core/data.ts';
import { zoneBox, zoneTri, type Zone } from '../areas.ts';
import { B_MARK, type Out } from '../build-roads.ts';
import { SLABS } from '../fuel/ground.ts';
import type { Station } from '../fuel/plan.ts';
import type { Model } from '../model.ts';
import { L } from '../surfaces.ts';
import { clamp, clipHalf, noise } from '../util.ts';
import { stationOf } from './fuel-edges.ts';

export const APRON_BIAS = B_MARK;
export const POUR: [number, number] = [4.4, 3.7];
const CELL = 1.6;

export function grimeAt(s: Station, x: number, z: number): number {
  let g = 0;
  for (const i of s.islands) {
    const dx = x - i.at[0], dz = z - i.at[1];
    if (Math.abs(dx) + Math.abs(dz) > i.hl + 14) continue;
    const c = Math.cos(i.yaw), n = Math.sin(i.yaw), across = Math.abs(dx * c - dz * n) - i.hw, along = dx * n + dz * c;
    const fade = clamp(1 - (Math.abs(along) - i.hl) / 7, 0, 1);
    const lane = Math.exp(-(((across - 1.9) / 1.3) ** 2)) * 0.55 * fade, foot = Math.exp(-((Math.max(across, 0) / 0.5) ** 2)) * 0.5 * clamp(1 - (Math.abs(along) - i.hl), 0, 1);
    let drip = 0;
    for (const p of i.pumps) drip = Math.max(drip, Math.exp(-(((across - 1.8) / 0.9) ** 2) - ((along - p) / 2.2) ** 2));
    g = Math.max(g, lane, foot, drip);
  }
  return g;
}

export function buildApron(o: Out, M: Model, z: Zone, b: Bounds) {
  const { g, lod } = o, { pts, idx } = zoneTri(z), box = zoneBox(z), lift = z.lift, tol = g.tol;
  const s = stationOf(M, z);
  const shaded = !!M.input.apronShade && z.s.layer === L.concrete, slabs = !shaded && z.s.layer === L.concrete;
  const i0 = s?.islands[0], ux = i0 ? Math.sin(i0.yaw) : box.ux, uz = i0 ? Math.cos(i0.yaw) : box.uz, [ox, oz] = i0?.at ?? [box.cx, box.cz];
  const k = slabs ? 1 / SLABS : 1;
  const V = ([x, y]: XZ) => [x, y, ((x - ox) * ux + (y - oz) * uz) * k, ((y - oz) * ux - (x - ox) * uz) * k, lift];
  g.use(slabs ? L.sidewalk : z.s.layer, z.s.tint, 1, APRON_BIAS);
  g.tol = lod > 0 ? 0.03 : 0;
  const from = g.n, fine = !!s && lod === 0;
  for (let i = 0; i < idx.length; i += 3) {
    let poly = [V(pts[idx[i]]), V(pts[idx[i + 1]]), V(pts[idx[i + 2]])];
    poly = clipHalf(clipHalf(clipHalf(clipHalf(poly, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ);
    if (poly.length < 3) continue;
    if (!fine) { g.drape(poly); continue; }
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    for (let cx = Math.floor(Math.min(...xs) / CELL) * CELL; cx < Math.max(...xs); cx += CELL) {
      const col = clipHalf(clipHalf(poly, 1, 0, cx), -1, 0, -(cx + CELL));
      if (col.length < 3) continue;
      for (let cz = Math.floor(Math.min(...zs) / CELL) * CELL; cz < Math.max(...zs); cz += CELL) g.drape(clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -(cz + CELL)));
    }
  }
  g.tol = tol;
  if (!fine) return;
  for (let i = from; i < g.n; i++) {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 2], d = grimeAt(s, x, y) * (0.6 + 0.8 * noise(x / 3, y / 3, 7));
    const w = noise(x / 11, y / 11, 3) - 0.5, t = 1 - d * 0.2 + w * 0.08;
    g.col[i * 4] *= t; g.col[i * 4 + 1] *= t * (1 - d * 0.015); g.col[i * 4 + 2] *= t * (1 - d * 0.04);
  }
}
