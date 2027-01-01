
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Route, Routing } from '../door-routes.ts';
import { rCenter, rectOf } from '../geom.ts';
import { ahead, fold, siteName } from '../hero-site.ts';
import { gap, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { shopName } from '../shop-names.ts';

const LINK = 30, ROOM = 12;
const SHOP = 8;

const names = new WeakMap<Entrance, string>();
export const sideName = (d: Entrance | undefined) => d && names.get(d);

const key = (s: string | undefined) => fold(s ?? '').replace(/^the /, '').replace(/ /g, '');
const alike = (a: string | undefined, b: string | undefined) => {
  const m = key(a), n = key(b);
  return !!m && !!n && (m === n || (Math.min(m.length, n.length) >= 5 && (m.includes(n) || n.includes(m))));
};
const own = (spec: HeroSpec) => [spec.b.name, siteName(spec), spec.layout.name].filter((n): n is string => !!n);
const ours = (spec: HeroSpec, n: string) => own(spec).some((o) => alike(o, n));
const tidy = (s: string | undefined) => (s ?? '').replace(/\s*\([^)]*\)/g, '').trim();

const TRADE: [RegExp, RegExp][] = [[/\b(cafe|coffee|espresso)\b/, /caf|coffee|espresso/], [/\b(restaurant|bistro|eatery)\b/, /restaurant|bistro|eatery/], [/\b(bookshop|bookstore)\b/, /book/]];
const trade = (t: Business) => fold(`${t.name} ${t.category ?? ''} ${t.subcategory ?? ''}`);
const separate = (spec: HeroSpec, t: Business) => !!t.name && t.storefront !== 'whole_building' && !/apart|hotel|motel|lodging|residential|housing/i.test(t.category ?? '') && !ours(spec, t.name);

export function tenantOf(spec: HeroSpec, d: Entrance, tenants: readonly Business[]): string | undefined {
  const n = tidy(d.name);
  if (!n) return undefined;
  const others = tenants.filter((t) => separate(spec, t));
  const named = others.find((t) => alike(t.name, n.replace(/\s+(main\s+)?(entrance|door)$/i, '')));
  if (named) return named.name;
  const kind = TRADE.find(([w]) => w.test(fold(n)));
  if (!kind) return undefined;
  const far = (t: Business) => (t.at ? gap(t.at, d.at) : 1e3);
  const t = others.filter((q) => kind[1].test(trade(q)) && !spec.levels.some((l) => l.rooms.some((r) => alike(r.room.name, q.name)))).sort((m, o) => far(m) - far(o))[0];
  return t?.name ?? `the ${fold(n).match(kind[0])![0]}`;
}

const the = (s: string) => s.replace(/^the\s+/i, 'the ');
const UNFIT = /restroom|toilet|washroom|\bstair|elevator|\blift\b|kitchen|receiving|storage|mechanical|\bexit\b|upstairs|downstairs|^(go|take|walk|continue|follow|head)\b/i;
const WING = /\b(wing|annex|hallway|corridor|passage|classrooms|offices|labs|residences|floors|(north|south|east|west)(ern)? (hall|end|lobby))\b/i;

function part(h: HeroHop): string | undefined {
  let s = tidy(h.label).replace(/^(go|walk|head|continue)\s+(on\s+)?(to|into|along)\s+/i, '').replace(/^(to|into)\s+/i, '');
  if (!s || UNFIT.test(s)) return undefined;
  const first = s.split(/,\s*|\s+and\s+/)[0];
  const last = s.split(/\s+and\s+/).at(-1)!;
  if (last !== s && !WING.test(first) && WING.test(last)) s = last;
  else if (first !== s && (WING.test(first) || s.includes(','))) s = first;
  s = s.replace(/\s+[A-Z]?\d+[A-Z]?$/, (n) => (/annex/i.test(s) ? '' : n));
  if (s.length > 40) return undefined;
  return /^(north|south|east|west)/i.test(s) && WING.test(s) ? `the ${s[0].toLowerCase()}${s.slice(1)}` : the(s);
}

const POINTS = ['north', 'east', 'south', 'west'];
function sideOf(spec: HeroSpec, at: XZ) {
  const l = spec.levels.find((q) => q.level === spec.exits[0]?.at.level) ?? spec.levels[0], r = l?.box ?? rectOf(spec.b.polygon[0]), [cx, cz] = rCenter(r);
  const dx = at[0] - cx, dz = at[1] - cz;
  return POINTS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 2)) + 4) % 4];
}

function fromDoor(spec: HeroSpec, d: Entrance): string | undefined {
  const n = tidy(d.name).replace(/^accessible\s+/i, '').split(',')[0];
  if (!n || ours(spec, n)) return undefined;
  const wing = n.match(/\b((?:north|south|east|west)(?:[- ]?(?:east|west))?)[- ](wing|annex|lobby)\b/i);
  if (wing) return `the ${wing[1].toLowerCase()} ${wing[2].toLowerCase()}`;
  const rest = n.replace(/\s*\b(?:(?:north|south|east|west)(?:[- ]?(?:east|west))?\s+)?(?:side\s+|main\s+)?(?:doors?|entrances?|entry)$/i, '').trim();
  if (rest && rest !== n && /^[A-Z]/.test(rest) && /\b(Hall|Wing|Annex|Center|Centre|Theatre|Theater|Auditorium|Gallery|Chapel|Museum|Cafe|Café|Library|Tower|Pavilion|Gym)\b/.test(rest)) return `the ${rest}`;
  return undefined;
}

export function nameSideDoors(spec: HeroSpec, R: Routing, tenants: readonly Business[], height: (d: Entrance) => number) {
  const links = spec.hops.filter((h) => h.leave && h.id !== 'onward' && h.to.level === h.at.level && h.kind !== 'elevator');
  const named = R.routes.filter((r) => r.to === 'generated').flatMap((r) => { const t = tenantOf(spec, r.door, tenants); return t ? [{ d: r.door, t }] : []; });
  const shops = tenants.filter((t) => separate(spec, t) && t.storefront === 'street' && t.at);
  const name = (r: Route): string => {
    const d = r.door, p = ahead(d.at, d.yaw, -3);
    const t = tenantOf(spec, d, tenants) ?? (!d.name && d.kind === 'storefront' ? named.find((q) => gap(q.d.at, d.at) <= 5)?.t : undefined) ?? shops.filter((q) => gap(q.at, d.at) <= SHOP).sort((m, n) => gap(m.at, d.at) - gap(n.at, d.at))[0]?.name;
    if (t) return the(t);
    const said = fromDoor(spec, d);
    if (said) return said;
    const y = height(d), near = links.filter((h) => Math.abs(h.at.y - y) < 3.5).map((h) => ({ s: part(h), k: gap(h.to.at, p) })).filter((q): q is { s: string; k: number } => !!q.s && q.k <= (WING.test(q.s) ? LINK : ROOM) && !ours(spec, q.s)).sort((m, n) => m.k - n.k)[0];
    if (near) return near.s;
    const side = tidy(d.name).match(/^(?:accessible\s+)?(north|south|east|west)\s+(?:side\s+)?(?:doors?|entrances?)$/i)?.[1].toLowerCase() ?? sideOf(spec, d.at);
    return spec.b.kind === 'dorm' && !tenants.some((t) => /dining/i.test(t.category ?? '')) ? `the ${side} residence wing` : `the ${side} wing`;
  };
  for (const r of R.routes) if (r.to === 'generated') {
    const usual = spec.b.name || tenants[0]?.name || spec.b.address || 'building';
    if (shopName(spec.b, r.door, tenants, usual)) continue;
    names.set(r.door, name(r));
  }
}

export function besideTenants(specs: readonly HeroSpec[], b: Building, d: Entrance, tenants: readonly Business[]): string | undefined {
  const usual = b.name || tenants[0]?.name || b.address || 'building';
  if (shopName(b, d, tenants, usual)) return undefined;
  const twin = specs.find((s) => alike(siteName(s) || s.layout.name, usual) || alike(siteName(s), d.name));
  if (!twin) return undefined;
  const p = ahead(d.at, d.yaw, -3);
  const near = twin.hops.filter((h) => h.leave && h.to.level === h.at.level && WING.test(h.label))
    .map((h) => ({ s: part(h), k: gap(h.to.at, p) })).filter((q) => q.s && q.k <= LINK).sort((m, n) => m.k - n.k)[0];
  if (near?.s) return near.s;
  return /dorm|residential|apart/.test(b.kind ?? '') ? 'the residences' : `the ${sideOf(twin, d.at)} wing`;
}

const held = new WeakMap<object, Map<string, Business[]>>();
export function tenantsIn(ctx: Pick<Ctx, 'data' | 'geo'>, id: string): readonly Business[] {
  const all = ctx.data?.businesses;
  if (!all) return [];
  let m = held.get(all);
  if (!m) {
    held.set(all, (m = new Map()));
    for (const t of all) {
      const k = t.buildingId || (t.at ? ctx.geo.buildingAt(t.at[0], t.at[1])?.id : undefined);
      if (k) m.set(k, [...(m.get(k) ?? []), t]);
    }
  }
  return m.get(id) ?? [];
}
