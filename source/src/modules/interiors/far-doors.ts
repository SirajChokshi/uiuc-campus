
import { levelOff } from './hillclimb/walkin-dh-seat2-hook.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { Entrance, XZ } from '../../core/data.ts';
import { wrapAngle } from '../../core/geo.ts';
import { doorNames, portalId, setRouting, type NamedDoor, type Route } from './door-routes.ts';
import { inRect } from './geom.ts';
import { fixedPairs, guessLevel, riseCost } from './hillclimb/walkin-dh-pair.ts';
import { admits, ahead, boundDoors, fittingOf, isOwnDoor, ownerOf, sameDoor, type SiteDoor } from './hero-site.ts';
import { exitFor, gap, roomIn, type HeroExit, type HeroLevel, type HeroSpec } from './hero-spec.ts';
import { doorY } from './threshold.ts';

type Obj = Record<string, unknown>;
type Ground = (x: number, z: number) => number;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const NEAR = 5;
const SPARE = 10;
const RISE = 3.5, ODD = 8;
const STOREY = 2.4;

const WORKING = /service|loading|garage|emergency|^exit|dock|freight|staff|utility|maintenance/i;
const WORKING_NAME = /\b(service|loading|docks?|deliver(y|ies)|emergency|exits?|egress|back ?stage|stage (door|house|entrance)|utility|maintenance|mechanical|freight|staff|trash|refuse|dumpster|book return|kitchen door|fire (door|escape))\b/i;
export const isService = (d: Entrance) => WORKING.test(d.kind ?? '') || d.door === 'overhead' || (d.kind !== 'storefront' && WORKING_NAME.test(d.name ?? ''));

export interface Site {
  doors: Entrance[];
  ground: Ground;
  named?: NamedDoor[];
  passage?(d: Entrance, b: string): boolean;
  layOut?: boolean;
}

export function floorsAt(specs: readonly HeroSpec[], y: number): HeroLevel[] {
  return specs.flatMap((s) => s.levels.filter((l) => Math.abs(l.y - y) < STOREY || (l.low < y && y < l.y)));
}
export const authoredAt = (ls: readonly HeroLevel[], at: XZ) => ls.some((l) => inRect(l.box, ...at) && !!roomIn(l, ...at));
const builtBehind = (specs: readonly HeroSpec[], d: Entrance, y: number) => {
  const at = [2.5, 4].map((k) => ahead(d.at, d.yaw, -k)), ls = specs.flatMap((s) => s.levels.filter((l) => l.y - 1 < y + STOREY && inRect(l.box, ...d.at, 6)));
  return at.some((p) => ls.some((l) => { const r = roomIn(l, ...p, y); return !!r && Math.min(Math.abs(r.y - y), Math.abs(l.y - y)) < STOREY; }));
};

export function routeDoors(spec: HeroSpec, e: AssetEntry, site: Site, others: readonly HeroSpec[] = []) {
  const F = fittingOf(spec), B = boundDoors(spec);
  if (F?.only || !spec.exits.length) return undefined;
  const s = obj(e.extra?.interior), given = (Array.isArray(s.exits) ? s.exits : []).map(obj).filter((x) => Array.isArray(x.at) && (x.at.length === 2 || x.at.length === 3) && x.at.every(fin));
  const raw = [...given.filter((x) => x.main === true), ...given.filter((x) => x.main !== true)];
  const rec = (x: HeroExit) => raw[spec.exits.indexOf(x)] ?? {};

  const sh = obj(s.portal).shift, shift = Array.isArray(sh) && sh.length === 3 && sh.every(fin) ? (sh as number[]) : [0, 0, 0];
  const height = (d: Entrance) => B?.height(d) ?? doorY(d) ?? site.ground(...d.at);
  const ownerOfDoor = (d: Entrance) => ownerOf(spec, d) ?? spec.b.id;
  const street = (x: HeroExit): XZ => [x.at.at[0] - shift[0], x.at.at[1] - shift[2]];
  const group = new Map(spec.exits.map((x) => {
    const p = obj(rec(x).portal), o = (Array.isArray(p.offsets) ? p.offsets : []).filter((n): n is number => fin(n) && Math.abs(n) < 20);
    const mid: XZ = Array.isArray(p.at) && p.at.length === 3 && p.at.every(fin) ? [p.at[0] - shift[0], p.at[2] - shift[2]] : street(x), yaw = fin(p.yaw) ? p.yaw : x.at.yaw;
    return [x, [street(x), ...o.map((n) => ahead(mid, yaw, 0, -n))]];
  }));
  const off = (x: HeroExit, d: Entrance) => Math.min(...group.get(x)!.map((p) => gap(p, d.at)));
  const rise = (x: HeroExit, d: Entrance) => Math.min(Math.abs(x.at.y - shift[1] - height(d)), Math.abs(x.at.y - spec.lift - levelOff(spec.origin, x.at.level) - shift[1] - height(d)));
  const level = (x: HeroExit, d: SiteDoor) => (fin(d.level) && d.level > 0 && d.level === x.at.level) || rise(x, d) <= RISE;
  const cost = (x: HeroExit, d: Entrance) => off(x, d) + riseCost(spec, x, d, height(d), rise(x, d) * 0.5);
  const guessed = (x: HeroExit, d: Entrance) => level(x, d) && guessLevel(spec, x, d, height(d));
  const faces = (x: HeroExit, d: Entrance, most: number) => !fin(d.yaw) || Math.abs(wrapAngle(x.at.yaw - d.yaw)) < most;
  const belongs = (x: HeroExit, d: Entrance) => { const b = B?.of(x); return !b || b === ownerOfDoor(d); };
  const low = (d: SiteDoor) => fin(d.level) && d.level < 0;

  const all: SiteDoor[] = (F?.doors ?? site.doors).filter((d) => !site.passage?.(d, ownerOfDoor(d)));
  const open = all.filter((d) => !low(d)), fixed = all.filter(low);
  if (!open.length) return undefined;
  const routes = new Map<Entrance, Route>(), mine = new Map<HeroExit, Entrance>();
  const free = () => open.filter((d) => !routes.has(d));
  const take = (x: HeroExit, d: Entrance | undefined, why: string) => {
    if (!d || routes.has(d)) return;
    routes.set(d, { door: d, b: ownerOfDoor(d), to: 'exit', exit: x, why, off: off(x, d) });
    if (!mine.has(x)) mine.set(x, d);
  };
  const put = (d: Entrance, why: string, to: Route['to'] = 'closed') => routes.set(d, { door: d, b: ownerOfDoor(d), to, why, off: Math.min(...spec.exits.map((x) => off(x, d))) });

  const names = doorNames<SiteDoor>(s, raw, spec, site.named ?? [], height);
  const below = new Set(fixed.map((d) => (admits(spec, {}, d) ? exitFor(spec, d) : undefined)));
  const told = fixedPairs(spec);
  for (const [x, d] of told) if (d && all.includes(d)) take(x, d, 'fixed');
  spec.exits.forEach((x, i) => {
    if (!told.has(x) && x.matched && !x.serves && (B?.told(x.door) || isOwnDoor(x.door)) && all.includes(x.door)) {
      const id = portalId(raw[i]);
      take(x, x.door, id && names.paired(i, open) === x.door ? 'id' : B?.told(x.door) ? 'replaces' : 'own');
    }
  });
  const spare = new Set(spec.exits.filter((x) => !mine.has(x) && (fixed.includes(x.door) && x.matched)));
  const named = new Map<HeroExit, Entrance>();
  const candidates = () => spec.exits.filter((x) => !mine.has(x) && !spare.has(x) && !told.has(x));
  spec.exits.forEach((x, i) => { const had = mine.has(x); for (const d of names.also(i, open)) take(x, d, 'also'); if (!had && mine.has(x)) { named.set(x, mine.get(x)!); mine.delete(x); } });

  const pair = (reach: number, why: string, ok: (x: HeroExit, d: Entrance) => boolean) => {
    const pairs = candidates().flatMap((x) => free().filter((d) => belongs(x, d) && off(x, d) <= reach && ok(x, d)).map((d) => ({ x, d, c: cost(x, d) + (isService(d) ? NEAR : 0) }))).sort((m, n) => m.c - n.c);
    for (const { x, d } of pairs) if (!mine.has(x)) take(x, d, why);
  };
  pair(NEAR, 'near', level);
  pair(NEAR, 'near', (x, d) => rise(x, d) <= ODD && faces(x, d, 1.2) && !below.has(x));
  for (const [x, d] of named) if (!mine.has(x)) mine.set(x, d);
  for (const d of free()) {
    if (isService(d)) continue;
    const x = [...mine.keys()].filter((q) => belongs(q, d) && off(q, d) <= NEAR && guessed(q, d) && faces(q, d, 1.2)).sort((m, n) => cost(m, d) - cost(n, d))[0];
    if (x) take(x, d, 'shared');
  }
  const specs = [spec, ...others];
  pair(SPARE, 'loose', (x, d) => !isService(d) && d.kind !== 'storefront' && guessed(x, d) && faces(x, d, 0.8) && (!spec.partial || !!d.main || site.layOut === false || builtBehind(specs, d, height(d))));

  if (!routes.size) {
    const x = spec.exits.find((q) => q.serves && open.includes(q.serves));
    const chief = open.find((d) => d.main && ownerOfDoor(d) === spec.b.id);
    let best: { x: HeroExit; d: Entrance; c: number } | undefined;
    if (x) take(x, x.serves, 'fallback');
    else {
      for (const q of spec.exits) for (const d of free()) {
        const also = B?.also?.(q) === d, c = (also ? -1e3 : cost(q, d)) + (d === chief ? -100 : 0) + (ownerOfDoor(d) === spec.b.id ? 0 : 100);
        if (!best || c < best.c) best = { x: q, d, c };
      }
      if (best) take(best.x, best.d, 'fallback');
    }
  }
  const ways = [...routes.values()].filter((r) => r.to === 'exit');
  if (!ways.length) return undefined;
  const rank = (r: Route) => (r.b === spec.b.id ? 0 : 50) + (r.door.main ? 0 : 20) + spec.exits.indexOf(r.exit!) * 0.01;
  const front = ways.slice().sort((m, n) => rank(m) - rank(n))[0];

  for (const d of free()) {
    if (isService(d)) put(d, 'service');
    else if (!spec.partial) put(d, 'full');
    else if (ownerOfDoor(d) !== spec.b.id || isOwnDoor(d)) put(d, 'joined');
    else if (builtBehind(specs, d, height(d))) put(d, 'authored');
    else if (site.layOut === false) put(d, 'empty');
    else put(d, 'behind', 'generated');
  }

  for (const x of spec.exits) {
    if (spare.has(x) || (below.has(x) && fixed.includes(x.door))) continue;
    const d = mine.get(x);
    if (d) { delete x.serves; x.door = d; x.matched = true; continue; }
    if (!x.serves && !x.matched && !all.some((q) => sameDoor(q, x.door)) && off(x, x.door) < SPARE) continue;
    delete x.serves; x.matched = false;
    x.door = ways.slice().sort((m, n) => cost(x, m.door) - cost(x, n.door))[0].door;
  }
  const out = { routes: open.map((d) => routes.get(d)!), front, refused: names.refused(open) };
  setRouting(spec, out);
  return out;
}
