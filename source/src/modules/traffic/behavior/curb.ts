import { isDrivable } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';

const PAVED = new Set(['asphalt', 'concrete', 'pavers']);

export function curbCheck(ctx: Ctx) {
  const stops = ctx.data.transit?.stops ?? [];
  return (x: number, z: number, dx: number, dz: number, hl: number, hw: number) => {
    const W = ctx.services.world, geo = ctx.geo;
    if (!W) return false;
    for (const s of stops) if (Math.abs(s.at[0] - x) < 20 && Math.hypot(s.at[0] - x, s.at[1] - z) < 20) return false;
    const away = (px: number, pz: number) => Math.hypot(Math.max(0, Math.abs((px - x) * dx + (pz - z) * dz) - hl), Math.max(0, Math.abs((pz - z) * dx - (px - x) * dz) - hw));
    for (const h of geo.roadsNear(x, z, 14)) {
      const r = h.road, gap = away(h.x, h.z) - r.width / 2;
      if (r.kind === 'rail') return false;
      if (isDrivable(r)) { if (Math.abs(h.dx * dx + h.dz * dz) < 0.9 && gap < 5) return false; }
      else if (gap < (r.tags?.footway === 'crossing' || Math.abs(h.dx * dx + h.dz * dz) < 0.7 ? 4 : 0.1)) return false;
    }
    const g0 = geo.height(x, z), y0 = W.groundY(x, z, g0);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j += 2) {
      const px = x + dx * hl * i - dz * hw * j, pz = z + dz * hl * i + dx * hw * j, g = geo.height(px, pz), y = W.groundY(px, pz, g);
      if (!PAVED.has(W.surfaceAt(px, pz, y)) || y - g > y0 - g0 + 0.07 || geo.buildingAt(px, pz)) return false;
    }
    for (const p of W.propsNear?.(x, z, hl + 8) ?? []) {
      if (/manhole|marking/.test(p.kind)) continue;
      const keep = /hydrant/.test(p.kind) ? 4.5 : /bus_stop|shelter/.test(p.kind) ? 10 : (p.radius ?? 0.3) + 0.15;
      if (away(p.x, p.z) < keep) return false;
    }
    return !(ctx.services.nature?.treesNear?.(x, z, hl + 3) ?? []).some((t) => away(t.x, t.z) < 0.8);
  };
}
