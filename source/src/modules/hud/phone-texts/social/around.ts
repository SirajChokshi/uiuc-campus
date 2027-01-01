import type { Area, Bounds, WorldData, XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, type Geo } from '../../../../core/geo.ts';
import type { Photo } from '../../phone-os/api.ts';
import type { Around } from './where.ts';

const TRADE: Record<string, string> = {
  cafe: 'cafe', bar: 'bar', restaurant: 'food', fast_food: 'food', dessert: 'food', campus_dining: 'food',
  store: 'store', grocery: 'store', convenience: 'store', pharmacy: 'store',
  office: 'private', health: 'private', service: 'private', bank: 'private', apartments: 'private', salon: 'private', auto: 'private',
};
const KIND: Record<string, string> = { dorm: 'dorm', academic: 'academic', parking: 'parking', library: 'academic', dining: 'food', hospital: 'hospital' };
const GREEK = /\b(fraternity|sorority)\b|^((alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|chi|phi|psi|omega|tau|pi)\b ?){2,}/i;
const GROUND: Record<string, string> = { park: 'park', garden: 'park', wood: 'park', water: 'park', parking: 'parking' };

type Source = { data: Pick<WorldData, 'areas' | 'buildings' | 'places' | 'businesses' | 'homes'>; geo: Pick<Geo, 'buildingAt' | 'buildingsNear' | 'nearestRoad'> };

export function surveyor({ data, geo }: Source): (p: Photo) => Around {
  let areas: { a: Area; b: Bounds; size: number }[] | undefined;
  let known: Set<string | undefined> | undefined;
  const d = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  return (p) => {
    const at = p.at, given = p.place ?? '';
    if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return {};
    areas ??= (data.areas ?? []).filter((a) => a.polygon?.[0]?.length > 2 && (a.name || GROUND[a.kind])).map((a) => {
      const b = boundsOf(a.polygon[0]);
      return { a, b, size: (b.maxX - b.minX) * (b.maxZ - b.minZ) };
    }).sort((l, r) => l.size - r.size);

    const here: string[] = [], near: [string, number][] = [];
    let trade: string | undefined, kind: string | undefined, street: string | undefined;

    for (const h of data.homes ?? []) if (h.spawn?.at && (d(h.spawn.at, at) < 14 || h.name === given)) here.push(h.name);
    const shop = (data.businesses ?? []).find((b) => b.name === given && d(b.at, at) < 80);
    if (shop) { here.push(shop.name); trade = /coffee|caf[eé]|espresso|roaster/i.test(shop.name) ? 'cafe' : TRADE[shop.category]; }

    const b = geo.buildingAt(at[0], at[1]);
    if (b) {
      if (b.name) here.push(b.name);
      if (given && !here.includes(given) && !data.places?.some((q) => q.name === given)) here.push(given);
      kind = b.name && GREEK.test(b.name) ? 'greek' : /high school|training|practice/i.test(b.name ?? '') ? undefined : KIND[b.kind];
    }
    for (const q of data.places ?? []) {
      if (!q.at || q.kind === 'district') continue;
      const m = d(q.at, at);
      if (m < (q.kind === 'memorial' || q.kind === 'monument' ? 12 : 18)) here.push(q.name);
      else if (m < 200 && q.kind !== 'memorial') near.push([q.name, m]);
    }
    if (!b) for (const { a, b: box } of areas) {
      if (at[0] < box.minX || at[0] > box.maxX || at[1] < box.minZ || at[1] > box.maxZ || !inPolygon(a.polygon, at[0], at[1])) continue;
      if (a.name && !here.includes(a.name)) here.push(a.name);
      kind ??= GROUND[a.kind];
      if (a.name) break;
    }
    if (!kind && GREEK.test(given)) kind = 'greek';
    if (!b) {
      const r = geo.nearestRoad(at[0], at[1], 30, (q) => isDrivable(q) && !!q.name);
      if (r?.road.name) { near.push([r.road.name, 44]); street = r.road.name; }
      else street = geo.buildingsNear(at[0], at[1], 25).find((q) => q.name && !/^\d/.test(q.name))?.name;
    }
    if (given && !here.includes(given) && !data.places?.some((q) => q.name === given) && !near.some(([n]) => n === given)) {
      known ??= new Set([...(data.buildings ?? []).map((q) => q.name), ...(data.areas ?? []).map((q) => q.name), ...(data.businesses ?? []).map((q) => q.name)]);
      if (!known.has(given)) here.unshift(given);
    }
    return { here, near, trade, kind, street };
  };
}
