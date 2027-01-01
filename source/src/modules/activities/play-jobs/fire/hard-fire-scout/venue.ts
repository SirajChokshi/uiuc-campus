import type { Building, XZ } from '../../../../../core/data.ts';
import { inPolygon } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import type { Sites } from '../../../sites.ts';
import type { Facade } from '../api.ts';
import { catalogue } from '../scout/catalogue.ts';
import { facadesOf, type Found } from '../scout/facade.ts';
import { isPorch, massesOf } from '../scout/walls.ts';
import { holdingOf } from './frontage.ts';
import { glazingOf } from './glazing.ts';

const BARE = 0.11;

export const FINALE_FRONT = 11;

export function shopOf(sites: Sites, b: Building, at: XZ): { id: string; yaw?: number } | undefined {
  const own = catalogue(sites).cands.find((c) => c.b?.id === b.id && c.shop && dist(c.at, at) < 1)?.shop;
  if (own) return own;
  const s = sites.shops.find((q) => q.building?.id === b.id && dist(q.business.at, at) < 1)?.business;
  return s ? { id: s.id, yaw: s.yaw } : undefined;
}

export function venueGlass(f: Facade, upper: boolean): number {
  const b = f.building;
  if (b.landmark) return 1;
  const ms = massesOf(b).filter((m) => !isPorch(m) && m.area >= 8);
  const lo = upper && f.height >= 8 ? 4.5 : 0, hi = Math.min(f.height, 13), y = (lo + hi) / 2;
  let sum = 0, n = 0;
  for (let i = 0; i < 5; i++) {
    const u = ((i - 2) / 5) * f.width;
    for (const o of [1, 0.3, -0.6, -1.5]) {
      const x = f.at[0] + f.along[0] * u + f.out[0] * o, z = f.at[1] + f.along[1] * u + f.out[1] * o;
      const m = ms.find((q) => q.lo <= y && q.hi > y && inPolygon(q.poly, x, z));
      if (!m) continue;
      sum += glazingOf(b, m, f, lo, hi); n++;
      break;
    }
  }
  return n ? sum / n : 1;
}

export const glazed = (f: Facade, upper: boolean) => venueGlass(f, upper) >= (upper ? BARE : 0.08);

export function venueWall(sites: Sites, b: Building, at: XZ, eatery: boolean, ok: (h: Found) => boolean): Found | null {
  const shop = eatery ? shopOf(sites, b, at) : undefined, hold = shop && holdingOf(sites, b, shop.id);
  if (hold && !hold.whole) return facadesOf(sites, b, { near: at, width: FINALE_FRONT, rear: false, shop, own: true }).slice(0, 4).find((h) => ok(h) && glazed(h.f, false)) ?? null;
  const known = shop && catalogue(sites).cands.some((c) => c.shop?.id === shop.id) ? shop : undefined;
  const all = facadesOf(sites, b, { near: at, width: 14, rear: false, shop: known }).slice(0, 8).filter(ok), best = all.find((h) => glazed(h.f, !eatery));
  if (best && best !== all[0] && !eatery && best.f.floors < 2 && all[0].f.floors > 2) return null;
  return best ?? null;
}
