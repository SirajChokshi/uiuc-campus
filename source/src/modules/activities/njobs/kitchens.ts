import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { whileServing } from '../play-fix/deliver/openkitchens.ts';
import { pick, type Shop, type Site, type Sites } from '../sites.ts';

export const FAR_KITCHEN = 280;
const SERVES = new Set(['dining', 'coffee', 'tea', 'dessert']);
const UNFIT = /religio|church|hospital|medical|clinic|school/;
const UNFIT_NAME = /chabad|hillel|newman|church|chapel|ministr|hospital|clinic|carle|mckinley/i;

const LIVING = /dorm|residen|apartment|fraternity|sorority|greek/;
interface StandIn { site: Site; hall: boolean; served?: boolean }
const known = new WeakMap<Sites, StandIn[]>();
const served = (sites: Sites, k: StandIn) => (k.served ??= sites.buildingsAround(k.site.at, 100, 230, LIVING, 6).length >= 4);

function standIns(sites: Sites) {
  let list = known.get(sites);
  if (!list) {
    const fits = (s: Shop) => SERVES.has(s.kind) && !UNFIT.test(s.building?.kind ?? '') && !UNFIT_NAME.test(`${s.business.name} ${s.building?.name ?? ''}`);
    known.set(sites, (list = sites.shops.filter(fits).map((s) => ({ site: sites.shopSite(s), hall: s.kind === 'dining' }))));
  }
  return list;
}

export function nearbyKitchen(sites: Sites, from: XZ, gap: number, n: number, rng: () => number): Site | undefined {
  return gap <= FAR_KITCHEN ? undefined : whileServing(sites, standIns(sites), (k) => k.site, from, n, () => nearestStandIn(sites, from, gap, n, rng));
}

function nearestStandIn(sites: Sites, from: XZ, gap: number, n: number, rng: () => number): Site | undefined {
  if (gap <= FAR_KITCHEN) return undefined;
  const near = standIns(sites).map((k) => ({ ...k, k, d: dist(k.site.at, from) })).filter((k) => k.d < Math.min(FAR_KITCHEN, gap * 0.6) && sites.within(k.site.at) && served(sites, k.k)).sort((a, b) => a.d - b.d);
  if (!near.length) return undefined;
  const close = near.filter((k) => k.d < near[0].d + 100);
  if (n <= 0) return (close.find((k) => k.hall) ?? close[0]).site;
  return pick(close.slice(0, 3), rng).site;
}
