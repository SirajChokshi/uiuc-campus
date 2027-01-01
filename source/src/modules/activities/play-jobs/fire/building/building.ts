import { dist } from '../../../graph.ts';
import type { Shop, Sites } from '../../../sites.ts';
import { REACH, type Call, type KindDef, type Lines, type Place, type PlanCtx, type Recipe, type Setting } from '../api.ts';
import { frontShop, ownFront } from '../hard-fire-scout/frontage.ts';
import { find, makeCall } from '../kit.ts';
import { DORM_ROOMS, FLAT_ROOMS, labRooms, linesOf, VARIANTS, type Variant } from './lines.ts';
import { callerSpot } from './hard-fire-building/place.ts';
import { live } from './live.ts';
import * as R from './recipes.ts';
import { alongOf, nextDoor, cover, inJunction, outOf, park, standBy, TOP_ROOF, trueWall, Wall } from './wall.ts';

interface Fit { settings: Setting[]; spare?: Setting[]; width: number; span?: number; likes?: (p: Place, w: Wall) => boolean; needs?: (w: Wall) => boolean; make: (w: Wall, p: R.Pace) => Recipe | null }

const LABS = /lab|chem|physic|scien|engineer|comput|noye|roger adams|morrill|burrill|natural|material|turner|bevier/i;
const ODD_NAMES = /food service|properties|management|realty|office|auditorium|observatory|union|museum|chapel|armory$/i;

const FITS: Record<Variant, Fit> = {
  kitchen: { settings: ['kitchen'], width: 6, span: 16, likes: (_p, w) => w.roofable && w.top >= 1, make: R.kitchen },
  dorm: { settings: ['dorm'], spare: ['apartments'], width: 14, span: 20, needs: (w) => w.top >= 1, likes: (_p, w) => w.f.width >= 15, make: (w, p) => R.dorm(w, p, w.place.setting === 'apartments' ? FLAT_ROOMS : DORM_ROOMS) },
  roof: { settings: ['house'], width: 8, span: 10, needs: (w) => w.top >= 1 && w.roofable, make: R.roof },
  nextdoor: { settings: ['house'], width: 7, span: 9, needs: (w) => w.top >= 1, make: (w, p) => { const nb = nextDoor(w); return nb && R.nextdoor(w, nb, p); } },
  lab: { settings: ['campus'], width: 12, span: 18, needs: (w) => w.top >= 1, likes: (p) => LABS.test(p.name), make: (w, p) => R.lab(w, p, labRooms(w.place.name)) },
};

const tenants = new WeakMap<Sites, Map<string, Shop[]>>();
function tenant(sites: Sites, p: Place): Shop | undefined {
  let by = tenants.get(sites);
  if (!by) {
    tenants.set(sites, (by = new Map()));
    for (const s of sites.shops) if (s.building) { const l = by.get(s.building.id); if (l) l.push(s); else by.set(s.building.id, [s]); }
  }
  const shops = by.get(p.facade!.building.id) ?? [];
  return shops.length < 2 ? undefined : shops.find((q) => q.business.name === p.name);
}

interface Laid { place: Place; wall: Wall; recipe: Recipe; cover: number }

function lay(c: PlanCtx, v: Variant, place: Place, lax: boolean): Laid | null {
  const F = FITS[v];
  if (!place.facade || ODD_NAMES.test(place.name)) return null;
  const f = trueWall(place.facade, lax);
  if (!f || (!lax && (f.building.landmark || dist(f.at, place.stop.center) > REACH - 2))) return null;
  const own = !!frontShop(f);
  if (v === 'kitchen' && !own && f.width < 10) return null;
  const shop = v === 'kitchen' && !own ? tenant(c.roads.sites, place) : undefined;
  if (shop && !lax && (Math.abs(outOf(f, shop.business.at)) > 8 || Math.abs(alongOf(f, shop.business.at)) > f.width / 2 + 3)) return null;
  const wall = new Wall(c.roads, place, f, undefined, shop || own ? 11 : F.span, shop ? alongOf(f, shop.business.at) : 0);
  if (F.needs && !F.needs(wall)) return null;
  if (!lax && F.likes && !F.likes(place, wall)) return null;
  const recipe = F.make(wall, R.paceOf(c.level, c.step));
  if (!recipe) return null;
  const stop = park(c.roads, place.stop, recipe.spots, lax ? REACH + 4 : REACH);
  if (!stop) return null;
  const seen = recipe.spots.filter((q, i) => q.lit || i % 2 === 1);
  return { place: { ...place, facade: f, stop }, wall, recipe, cover: c.rough ? 0 : cover(c.roads, stop, seen) + (inJunction(c.roads, stop) ? 0.5 : 0) };
}

function search(c: PlanCtx, v: Variant, lax: boolean, spare = false): Laid | null {
  const F = FITS[v], settings = spare ? F.spare : F.settings;
  if (!settings) return null;
  const seen: Laid[] = [];
  let took: Laid | null = null;
  const place = find(c, settings, { ...(v === 'kitchen' ? ownFront() : {}), width: F.width, accept: (p) => {
    const l = lay(c, v, p, lax);
    if (!l) return false;
    if (l.cover < 0.3) { took = l; return true; }
    seen.push(l);
    if (seen.length < 6) return false;
    took = l; return true;
  } });
  const got = took as Laid | null;
  if (place && got) { got.place.stop.leg = place.stop.leg; if (got.cover < 0.3) return got; }
  for (const l of seen.sort((a, b) => a.cover - b.cover).slice(0, 2)) {
    if (l === got && place) return l;
    l.place.stop.leg = c.roads.length(c.from, l.place.stop.center, c.rough);
    if (l.place.stop.leg <= c.far * 1.6 * 1.4 + 80) return l;
  }
  return place ? got : null;
}

function order(c: PlanCtx): Variant[] {
  const used = new Set(c.before.filter((b) => b.kind === 'building').map((b) => b.variant));
  return VARIANTS.map((v) => ({ v, k: c.rng() + (used.has(v) ? 2 : 0) })).sort((a, b) => a.k - b.k).map((q) => q.v);
}

function call(c: PlanCtx, v: Variant, { place, wall, recipe }: Laid): Call {
  const more: Partial<Lines> = {};
  if (v === 'kitchen' && wall.f.height > TOP_ROOF) Object.assign(more, { goal: 'Stop the kitchen fire spreading upstairs' });
  const side = v === 'nextdoor' ? -1 : 1, caller = callerSpot(wall, place.stop, recipe.spots, side) ?? standBy(wall, place.stop, -1), watcher = standBy(wall, place.stop, -1);
  const crowd = watcher && (!caller || dist(watcher, caller) > 1.5) ? [watcher] : [];
  return makeCall(c, 'building', v, place, recipe, linesOf(v, place, c.rng, more), { crowd, extra: { caller } });
}

export const building: KindDef = {
  kind: 'building', variants: VARIANTS,
  plan(c) {
    const asked = VARIANTS.find((v) => v === c.variant);
    if (asked) {
      const got = search(c, asked, false) ?? search(c, asked, true) ?? search(c, asked, true, true);
      return got && call(c, asked, got);
    }
    const list = order(c);
    const first = search(c, list[0], false) ?? search(c, list[0], true);
    if (first) return call(c, list[0], first);
    for (const [lax, spare] of [[false, false], [true, false], [true, true]]) for (const v of spare ? list : list.slice(1)) {
      const got = search(c, v, lax, spare);
      if (got) return call(c, v, got);
    }
    return null;
  },
  live,
};
