import { asking } from '../../core/hillclimb/walkin-street.ts';
import { holds } from './hillclimb/walkin-exit-grainger-scope.ts';
import type { AssetEntry } from '../../core/assets.ts';
import { thinOutdoors } from '../../core/outlook.ts';
import type { Ctx } from '../../core/types.ts';
import { keepStreet } from './int-interiors/street-life.ts';
import { keepVenueStreet, venueLevels } from './storefronts/venue-outlook.ts';
import { inPoly, inRect } from './geom.ts';
import { someOpen } from './hero-open.ts';
import { fittingOf } from './hero-site.ts';
import type { HeroLevel, HeroSpec } from './hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);

const AIRY = /\b(roof ?top|roof (deck|garden|terrace)|open[- ]air|beer garden|patio|sun deck|pool deck|courtyard)\b/i;
const DECK = /\b(roof|deck|terrace|patio)/i;

const kept = new WeakMap<HeroSpec, Set<number>>();

const outdoorsOf = (e: AssetEntry | undefined) => {
  const x = obj(e?.extra);
  return [x, x.interior, x.hero].reduce<unknown>((v, o) => obj(obj(o).portal).outdoors ?? v, undefined);
};

export function openLevels(e: AssetEntry | undefined, spec: Pick<HeroSpec, 'levels'> & { id?: string }): Set<number> | null {
  if (holds(spec.id)) return null;
  const s = obj(e?.extra?.interior), out = new Set<number>();
  if (outdoorsOf(e) === 'live' || (Array.isArray(s.skywells) ? s.skywells.length : s.skywells)) return null;
  for (const l of spec.levels) if (AIRY.test(l.name) || DECK.test(l.name)) out.add(l.level);
  for (const l of list(s.levels)) if (typeof l.level === 'number' && (obj(l.portal).outdoors === 'live' || l.openAir === true || l.outdoor === true || l.open_air === true)) out.add(l.level);
  const open = new Set(list(obj(s.fit).allow).filter((a) => a.kind === 'open').flatMap((a) => (Array.isArray(a.rooms) ? a.rooms.map(String) : [])));
  for (const r of list(s.rooms)) {
    if (typeof r.level !== 'number') continue;
    const name = typeof r.name === 'string' ? r.name : '';
    if (open.has(String(r.id)) || (AIRY.test(name) && !/(entrance|caf[eé]|lobby|vestibule|hall|corridor|gallery)/i.test(name))) out.add(r.level);
  }
  return out;
}

const none = new WeakSet<HeroSpec>();
let owner: HeroSpec | null = null;

type Cars = readonly { position: { x: number; y: number; z: number } }[];
const inside = (levels: HeroLevel[], cars: Cars) => cars.some(({ position: { x, y, z } }) =>
  levels.some((q) => y > q.low - 1 && y < q.y + q.h && inRect(q.box, x, z) && q.rooms.some((r) => inRect(r.box, x, z) && inPoly(r.room.polygon, x, z))));

export function lookOut(e: AssetEntry, spec: HeroSpec, l: HeroLevel | null, shown = (_q: HeroLevel) => false, cars: Cars = [], ctx?: Ctx) {
  if (!l) { if (owner === spec) { owner = null; thinOutdoors(false); } return; }
  owner = spec; asking();
  let open = kept.get(spec);
  if (!open && !none.has(spec)) { const o = venueLevels(e, spec, openLevels(e, spec)); if (o) kept.set(spec, (open = o)); else none.add(spec); }
  if (!open) { thinOutdoors(false); return; }
  const F = fittingOf(spec), seen = spec.levels.filter((q) => q === l || shown(q));
  const live = (q: HeroLevel) => open!.has(q.level) || (someOpen(q) && (q.sunken || !!F?.clear.includes(q)));
  const thin = !seen.some((q) => (q === l || someOpen(q)) && live(q));
  thinOutdoors(thin, thin && cars.length > 0 && inside(seen, cars));
  if (!keepVenueStreet(ctx, spec, l)) keepStreet(ctx, spec, l);
}
