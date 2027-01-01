
import type { Building, Business, Entrance, Interior, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { routeOf, routingOf } from '../door-routes.ts';
import { brandOf } from '../gen/brands.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { edgeDist, inPoly, inRect, overlaps, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import { AT_DRAWN_DOOR, admits, fittingOf, sameDoor, type Fitting } from '../hero-site.ts';
import type { HeroRoom, HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind, tenantKind, type Kind } from '../kinds.ts';
import { generate } from '../layout.ts';
import type { BuildingLooks, Space } from '../looks/spec.ts';
import { groundFloor, isBackstage } from '../plan.ts';
import { cutOut, type Landing } from './ownshops-cut.ts';
import { givenUp, holdOut, markGivenUp } from './ownshops-held.ts';
import { divideRow, trimLayout, type Divided } from './ownshops-row.ts';

export { tenantsBeside } from './ownshops-held.ts';

interface Hosted { spec: HeroSpec; broken: boolean }
interface Roster { of(id: string): readonly Hosted[] }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, at: XZ) => (inPoly(p, at[0], at[1]) ? 0 : edgeDist(p, at[0], at[1]));
const hasAt = (t: Business) => Array.isArray(t.at) && Number.isFinite(t.at[0] + t.at[1]);
const levelOf = (t: Business) => Math.round(Number(t.level) || 0);
const flat = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const spaced = (id: string) => id.replace(/[-_]+/g, ' ');

const TRADE = new Set<Kind>(['shop', 'cafe', 'restaurant', 'dining', 'dining_room', 'bar', 'counter', 'bank', 'clinic', 'salon', 'fitness', 'laundry', 'game_room', 'theater', 'workshop']);

function share(p: Polygon, over: { room: { polygon: Polygon }; box: Rect }[]) {
  const box = rectOf(p[0]), near = over.filter((q) => overlaps(q.box, box));
  if (!near.length) return 0;
  const s = Math.max(0.4, Math.sqrt(rArea(box) / 150));
  let n = 0, m = 0;
  for (let x = box.x0 + s / 2; x < box.x1; x += s) for (let z = box.z0 + s / 2; z < box.z1; z += s) {
    if (!inPoly(p, x, z)) continue;
    n++;
    if (near.some((q) => inRect(q.box, x, z) && inPoly(q.room.polygon, x, z))) m++;
  }
  return n ? m / n : 0;
}

export interface OwnShop { t: Business; spec: HeroSpec; fit?: Fitting; names: string[];   part?: boolean }

const roomsOn = (s: OwnShop, level: number): HeroRoom[] => s.spec.levels.find((l) => l.level === level)?.rooms ?? [];
const like = (name: string | undefined, t: Business) => (name ? Math.max(nameMatch(name, t.name), nameMatch(name, spaced(t.id)), t.brand ? nameMatch(name, t.brand) : 0) : 0);
const venue = (t: Business) => !!t?.id && tenantKind(t) !== null && !/mobile/.test(t.storefront ?? '');

function sells(spec: HeroSpec) {
  let all = 0, trade = 0;
  for (const l of spec.levels) for (const r of l.rooms) {
    const k = normKind(r.room.kind, 'commercial');
    if (isBackstage(k) || k === 'corridor') continue;
    all += r.area;
    if (TRADE.has(k) && k !== 'fitness') trade += r.area;
  }
  return all > 0 && trade > all / 2;
}

export function shopOf(spec: HeroSpec, fit: Fitting, b: Building, tenants: Business[]): Business | undefined {
  const rooms = spec.levels.flatMap((l) => l.rooms), stem = spaced(spec.id.replace(/^int_/, ''));
  const told = [AT_DRAWN_DOOR[spec.id], ...(spec.source ? [] : rooms.map((r) => r.room.tenant))].filter((q): q is string => !!q);
  const near = (t: Business) => (hasAt(t) ? Math.min(...rooms.map((r) => off(r.room.polygon, t.at)), 1e4) : 1e4);
  const best = (names: (string | undefined)[], least: number) => {
    let top: Business | undefined, ts = 0;
    for (const t of tenants) {
      const m = Math.max(0, ...names.map((n) => like(n, t)));
      if (m < least) continue;
      const s = m * 1e5 - near(t);
      if (!top || s > ts) { top = t; ts = s; }
    }
    return top;
  };
  const said = tenants.find((t) => told.some((q) => q === t.id || flat(q) === flat(t.name)));
  if (said) return venue(said) ? said : undefined;
  const named = best([fit.name, stem], 2) ?? best([fit.name, stem], 1);
  if (named) return venue(named) ? named : undefined;
  if (!sells(spec) || (fit.name && nameMatch(fit.name, b.name) >= 2)) return undefined;
  const other = best([...fit.taken.map((d) => d.name), ...rooms.map((r) => r.room.name)], 2);
  if (other) return venue(other) ? other : undefined;
  const inside = tenants.filter((t) => venue(t) && hasAt(t) && spec.levels.some((l) => l.level === levelOf(t) && l.rooms.some((r) => off(r.room.polygon, t.at) < 1.5)));
  return inside.length === 1 ? inside[0] : undefined;
}

export function partOf(spec: HeroSpec, b: Building, tenants: Business[]): Business | undefined {
  const fit = fittingOf(spec);
  if (!spec.partial || fit?.only || !routingOf(spec)?.routes.some((r) => r.to === 'generated') || !sells(spec)) return undefined;
  const names = [fit?.name, spec.exits[0]?.door?.name, spaced(spec.id.replace(/^int_/, ''))].filter((n): n is string => !!n);
  if (b.name && names.some((n) => nameMatch(n, b.name) >= 2)) return undefined;
  const street = (t: Business) => venue(t) && t.storefront === 'street' && TRADE.has(tenantKind(t)!);
  const t = tenants.find((q) => street(q) && names.some((n) => like(n, q) >= 2));
  return t && tenants.some((q) => q !== t && street(q)) ? t : undefined;
}

export interface Beside {
  shops: OwnShop[];
  ents: Entrance[];
  looks(l: BuildingLooks | null): BuildingLooks | null;
  generate(): Interior;
  clear(L: InteriorLayout, generated: boolean): void;
}

const made = new Map<string, Beside>();

export function ownShops(b: Building, roster: Roster, tenants: Business[], ents: Entrance[], homes: boolean): Beside | null {
  made.delete(b.id);
  try {
    const all = homes ? [] : roster.of(b.id).filter((h) => !h.broken);
    const shops: OwnShop[] = [];
    if (!all.some((h) => !fittingOf(h.spec)?.only && !h.spec.partial)) for (const { spec } of all) {
      const fit = fittingOf(spec), part = spec.b.id === b.id ? partOf(spec, b, tenants) : undefined;
      if (part) { shops.push({ t: part, spec, fit, part: true, names: [part.name, spaced(part.id), part.brand ?? ''].filter(Boolean) }); continue; }
      if (!fit?.only || spec.b.id !== b.id || spec.hops.some((h) => h.leave)) continue;
      const t = shopOf(spec, fit, b, tenants.filter((q) => !shops.some((s) => s.t === q)));
      if (t) shops.push({ t, spec, fit, names: [t.name, spaced(t.id), fit.name, t.brand ?? ''].filter(Boolean) });
    }
    const claimed = (e: Entrance) => shops.some((s) => (s.part ? routeOf(s.spec, e)?.to !== 'generated' : s.fit!.taken.some((d) => sameDoor(d, e)) || admits(s.spec, {}, e)));
    const free = shops.length ? ents.filter((e) => !claimed(e)) : ents;
    if (!shops.length || !free.length) { holdOut(b.id, []); return null; }
    holdOut(b.id, shops.map((s) => s.t.id));
    const landings = all.flatMap((h) => h.spec.hops.filter((q) => q.leave).map((q) => ({ level: q.to.level, at: q.to.at, label: `${q.id} ${q.label ?? ''}` })));
    const o = beside(b, shops, tenants, ents, free, landings);
    made.set(b.id, o);
    return o;
  } catch (err) {
    console.warn(`[interiors] could not keep authored shops out of ${b.id}`, err);
    holdOut(b.id, []);
    return null;
  }
}

export function clearOwnShops(L: InteriorLayout, b: Building, roster: Roster, tenants: Business[], ents: Entrance[], generated: boolean, homes: boolean): InteriorLayout {
  if (homes || !roster.of(b.id).length) return L;
  const o = made.get(b.id) ?? ownShops(b, roster, tenants, ents, false);
  o?.clear(L, generated);
  return L;
}

function beside(b: Building, shops: OwnShop[], tenants: Business[], every: Entrance[], ents: Entrance[], landings: Landing[]): Beside {
  const out = new Set(shops.map((s) => s.t)), rest = tenants.filter((t) => !out.has(t));
  const ids = new Map<string, OwnShop>();
  const others = new Set(rest.flatMap((t) => [t.id, t.name, t.brand ?? '']).map(flat));
  for (const s of shops) for (const n of [s.t.id, ...s.names].map(flat)) if (n && (n === flat(s.t.id) || !others.has(n))) ids.set(n, s);

  const whose = (name: string | undefined, exact = false): OwnShop | undefined => {
    if (!name) return undefined;
    const hit = ids.get(flat(name));
    if (hit) return hit;
    if (exact || rest.some((t) => t.id === name || flat(t.name) === flat(name))) return undefined;
    for (const s of shops) {
      const m = Math.max(...s.names.map((n) => (flat(name).length >= flat(n).length - 3 ? nameMatch(name, n) : 0)));
      const brand = brandOf(s.t);
      if ((m >= 2 || (!!brand && brandOf({ name }) === brand)) && !rest.some((t) => like(name, t) >= Math.max(m, 1) || (!!brand && brandOf(t) === brand))) return s;
    }
    return undefined;
  };
  const owner = (r: InteriorRoom) => (r.tenant ? whose(r.tenant) : r.unit ? undefined : whose(r.name));

  const looks = (l: BuildingLooks | null) => {
    if (!l?.spaces?.length) return l;
    const mine = (s: Space) => {
      if (s.tenant) return !!whose(s.tenant);
      if (s.shared) return false;
      if (whose(s.name)) return true;
      const k = normKind(s.kinds?.[0] ?? s.rooms?.[0]?.kind ?? '', 'commercial');
      if (!TRADE.has(k) || k === 'fitness' || k === 'game_room' || rest.some((t) => like(s.name, t))) return false;
      const spots: [number, XZ][] = s.rooms?.length ? s.rooms.map((w) => [w.level, w.at]) : s.place?.at ? s.place.levels.map((v) => [v, s.place!.at!]) : [];
      return spots.length > 0 && shops.some((q) => spots.every(([v, at]) => roomsOn(q, v).some((r) => off(r.room.polygon, at) < 1)));
    };
    try { const spaces = l.spaces.filter((s) => !mine(s)); return spaces.length === l.spaces.length ? l : { ...l, spaces }; } catch { return l; }
  };

  let given: Divided | null = null;
  const clear = (L: InteriorLayout, generated: boolean) => {
    const was = { name: L.name, floors: L.floors }, saved = L.floors.map((f) => ({ ...f }));
    try {
      const gone = new Map<InteriorRoom, OwnShop>();
      for (const f of L.floors) for (const r of f.rooms) {
        if (r.kind === 'void' || r.home) continue;
        const s = owner(r) ?? (!r.tenant && !r.unit && r.space && !r.space.shared ? whose(r.space.tenant) : undefined);
        if (s) gone.set(r, s);
      }
      if (!generated) for (const s of shops) {
        const found = [...gone.values()].includes(s);
        for (const f of L.floors) {
          const over = roomsOn(s, f.level);
          if (!over.length) continue;
          for (const r of f.rooms) {
            if (gone.has(r) || r.tenant || r.unit || r.home || r.kind === 'void' || !TRADE.has(normKind(r.kind, 'commercial'))) continue;
            const twin = over.some((q) => q.source === r.id);
            if ((twin && share(r.polygon, over) > 0.3) || (!found && !r.name && share(r.polygon, over) > 0.6)) gone.set(r, s);
          }
        }
      }
      if (whose(L.name, true)) L.name = b.name && !whose(b.name, true) ? b.name : rest.find(venue)?.name || b.address || L.name;
      const taken = [...every.filter((e) => !ents.includes(e)).map((e) => e.at), ...shops.flatMap((s) => (s.fit?.taken ?? []).map((d) => d.at))].filter((p) => !ents.some((e) => gap(e.at, p) < 0.5));
      cutOut(L, { b, ents, taken, generated, gone: new Set(gone.keys()), names: (n) => !!whose(n), landings, joined: shops.some((s) => s.part) });
      for (const f of L.floors) { const g = givenUp(f); if (g) g.shops = shops.map((s) => s.t.id); }
      if (generated && given) for (const f of L.floors) { const g = givenUp(f)!; markGivenUp(f, { ...g, floor: [...g.floor, ...given.given] }); }
      else if (generated && !landings.length) trimLayout(L, b, ents, (v) => shops.flatMap((s) => roomsOn(s, v).map((r) => r.room.polygon)));
    } catch (err) {
      console.warn(`[interiors] could not clear authored shops in ${b.id}`, err);
      was.floors.forEach((f, i) => { delete (f as { givenUp?: unknown }).givenUp; Object.assign(f, saved[i]); });
      Object.assign(L, was);
    }
  };

  const make = (): Interior => {
    given = null;
    const full = generate({ building: b, tenants, homes: [], entrances: every }) as InteriorLayout;
    try {
      const less = generate({ building: b, tenants: rest, homes: [], entrances: ents }) as InteriorLayout;
      if (fits(full, less)) return less;
      const row = divideRow(b, full, shops.flatMap((s) => roomsOn(s, 0).map((r) => r.room.polygon)), rest, ents, (r) => !!owner(r));
      if (row) { given = row; return row.L; }
    } catch {   }
    given = null;
    return full;
  };
  const fits = (full: InteriorLayout, less: InteriorLayout) => {
    if (full.kind !== less.kind || full.floors.length !== less.floors.length) return false;
    const g = groundFloor(full), h = groundFloor(less);
    if (!g.rooms.some((r) => !r.unit && !r.tenant && isCirculation(r.kind as Kind))) return false;
    const tally = (L: InteriorLayout) => {
      const m = new Map<string, number>();
      for (const f of L.floors) for (const r of f.rooms) {
        if (owner(r)) continue;
        const k = r.tenant ?? (TRADE.has(r.kind as Kind) && !r.unit ? '' : undefined);
        if (k !== undefined) m.set(k, (m.get(k) ?? 0) + polyArea(r.polygon));
      }
      return m;
    };
    const A = tally(full), B = tally(less);
    for (const [k, a] of A) { const c = B.get(k) ?? 0; if (k && (c < a * 0.6 || c > Math.max(a * 1.35, a + 25))) return false; }
    if ((B.get('') ?? 0) > (A.get('') ?? 0) + 10) return false;
    const lead = ents[0], at = (f: InteriorFloor) => f.rooms.map((r) => ({ r, d: off(r.polygon, lead.at) - (isCirculation(r.kind as Kind) ? 0.5 : 0) })).sort((m, n) => m.d - n.d)[0]?.r;
    const p = at(g), q = at(h);
    return !p || !q || !isCirculation(p.kind as Kind) || isCirculation(q.kind as Kind);
  };

  return { shops, ents, looks, generate: make, clear };
}
