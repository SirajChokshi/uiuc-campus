import type { Building, XZ } from '../../../../../core/data.ts';
import { centroid } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import type { Roads, Stop } from '../../../packs/jobs/roads.ts';
import type { Facade, Place, PlanCtx, Setting } from '../api.ts';
import { frontShop, ownFront } from '../hard-fire-scout/frontage.ts';
import { FINALE_FRONT, glazed, venueWall } from '../hard-fire-scout/venue.ts';
import { find } from '../kit.ts';
import { nearGraves } from '../scout/catalogue.ts';
import { scenes } from '../scout/kerb.ts';
import { onFacade } from '../scout/scout.ts';
import { arrive, driveOf, stopOn } from '../scout/streets.ts';
import { FINALES, SCRIPTS, type FinaleId } from './scripts.ts';

export { frontageOf, frontageWidth, type Frontage } from '../hard-fire-scout/frontage.ts';

interface Venue { id: FinaleId; name: string; b: Building; at: XZ; setting: Setting; hit?: { f: Facade; road: XZ; stop: Stop } | null }
interface Atlas { venues: Venue[] }
const atlases = new WeakMap<Roads, Atlas>();

const tidy = (n: string) => n.replace(/ \(.*\)$/, '');

function atlas(roads: Roads): Atlas {
  let a = atlases.get(roads);
  if (a) return a;
  const sites = roads.sites, homes = new Set((sites.data.homes ?? []).map((h) => h.buildingId)), venues: Venue[] = [], used = new Set<string>();
  const add = (id: FinaleId, raw: string, b: Building | undefined, at: XZ) => {
    if (!b || homes.has(b.id) || used.has(b.id) || b.height < 3) return;
    const h = SCRIPTS[id].homes.find(([re]) => re.test(raw));
    if (!h) return;
    used.add(b.id);
    venues.push({ id, name: h[1] ?? tidy(raw), b, at, setting: SCRIPTS[id].settings[0] });
  };
  for (const id of FINALES) {
    if (id === 'rush') for (const s of sites.shops) add(id, s.business.name, s.building, s.business.at);
    for (const b of sites.buildings) if (b.name && (id !== 'rush' || b.kind === 'dining') && b.kind !== 'utility' && b.kind !== 'parking') add(id, b.name, b, centroid(b.polygon[0]));
  }
  atlases.set(roads, (a = { venues }));
  return a;
}

function wall(roads: Roads, v: Venue) {
  if (v.hit !== undefined) return v.hit;
  const sites = roads.sites;
  const h = venueWall(sites, v.b, v.at, v.id === 'rush', (q) => dist(q.f.at, q.road) <= 24 && roads.clearOfSorrow(q.road) && !nearGraves(sites, q.road));
  if (!h) return (v.hit = null);
  const q = h.fit.hit;
  return (v.hit = { ...h, stop: stopOn(sites, q, [q.x - q.dx, q.z - q.dz], v.at) });
}

function arriveAt(c: PlanCtx, s: Stop, leg: number, center: XZ): Stop {
  const stop = { ...arrive(s, driveOf(c.roads.sites, c.from, leg + 400)), leg };
  scenes.set(stop, { center });
  return stop;
}

export const BAYS = 6;

export function venue(c: PlanCtx, id: FinaleId, stale: readonly string[] = []): Place | null {
  const A = atlas(c.roads);
  if (id === 'gameday') {
    const p = find(c, ['tailgate'], { bays: BAYS });
    return p?.bays && p.bays.length >= BAYS && p.stop.leg < c.far * 1.3 + 100 ? p : null;
  }
  const reach = c.roads.sites.graph('car').reachFrom(c.from, c.far * 1.3 + 200);
  const pool = A.venues.filter((v) => v.id === id && v.hit !== null && c.roads.sites.within(v.at) && dist(v.at, c.from) < c.far * 1.15 && c.avoid.every((a) => dist(a, v.at) > 150))
    .map((v) => ({ v, d: reach(v.at), k: c.rng() + (stale.includes(v.name) ? 2 : 0) }))
    .filter((q) => q.d > c.near * 0.85 && q.d < c.far * 1.15).sort((x, y) => x.k - y.k);
  let tries = 0;
  for (const { v, d } of pool) {
    if (v.hit === undefined && tries++ > 2) continue;
    const h = wall(c.roads, v);
    if (!h) continue;
    const leg = c.rough ? d : c.roads.length(c.from, h.road);
    if (leg > c.far * 1.35 + 60) continue;
    const center = onFacade(h.f, 0, 2);
    const shop = frontShop(h.f);
    return { setting: v.setting, name: v.name, stop: arriveAt(c, h.stop, leg, center), center, facade: h.f, rear: false, extra: { frontage: h.f.width, ...(shop ? { business: shop, ownFront: true } : {}) } };
  }
  return null;
}

export function anywhere(c: PlanCtx, id: FinaleId): Place | null {
  if (id === 'gameday') {
    const p = find(c, ['tailgate', 'lot'], { bays: BAYS });
    if (!p?.bays || p.bays.length < BAYS) return null;
    const by = atlas(c.roads).venues.filter((v) => v.id !== 'rush').map((v) => ({ v, d: dist(v.at, p.center) })).sort((x, y) => x.d - y.d)[0];
    return by && by.d < 260 && !p.name.includes(' by ') ? { ...p, name: `the lot by ${by.v.name}` } : p;
  }
  const ok = (q: Place) => !!q.facade && !/food service|connector|lounge building| - /i.test(q.name) && glazed(q.facade, id !== 'rush');
  if (id === 'rush') {
    const ask = ownFront({ width: FINALE_FRONT }), wide = (q: Place) => !!q.facade && (frontShop(q.facade) ? q.facade.width >= FINALE_FRONT : q.facade.width >= 14);
    const p = find(c, SCRIPTS[id].settings, { ...ask, accept: (q) => wide(q) && ok(q) }) ?? find(c, SCRIPTS[id].settings, { ...ask, accept: wide });
    return p?.facade ? p : null;
  }
  const p = (id === 'dorm' ? find(c, ['dorm'], { width: 14, accept: ok }) : null) ?? find(c, SCRIPTS[id].settings, { width: 14, accept: ok }) ?? find(c, SCRIPTS[id].settings, { width: 14 });
  return p?.facade ? p : null;
}
