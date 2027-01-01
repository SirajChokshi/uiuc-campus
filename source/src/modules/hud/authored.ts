import type { Building, Business, XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type { AuthoredSite, InteriorsEntrance } from '../interiors/api.ts';
import { FILLER, isXZ, tokens } from './util.ts';

export type Way = InteriorsEntrance & { step?: XZ };
export const AUTHORED = { icon: 'door', color: '#ff5fa2' };

export interface Venue {
  id: string;
  building: Building;
  name: string;
  title: string;
  tenant: boolean;
  within: Set<string>;
  owners: string[];
  marked: Set<string>;
  doors: Way[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);

export const titleOf = (asset: string) => asset.replace(/\s*\([^)]*\)/g, '').replace(/\s+(?:main lobby|interiors?|inside)$/i, '').trim();

export function venues(ctx: Ctx): Venue[] {
  const I = ctx.services.interiors;
  if (!I) return [];
  const sites: AuthoredSite[] = I.authoredSites?.() ?? (I.heroInteriors ?? []).map((h) => {
    const m = obj(ctx.assets?.get?.(h.id)?.extra?.interior), b = ctx.geo.buildings.get(h.buildingId);
    return { id: h.id, buildingId: h.buildingId, name: str(m.prompt) || str(m.name), tenant: m.doors === 'own', joined: [], doors: I.waysIn?.(h.buildingId) ?? b?.entrances ?? [] };
  });
  const out: Venue[] = [];
  for (const s of sites) {
    const building = ctx.geo.buildings.get(s.buildingId);
    if (!building) continue;
    const e = ctx.assets?.get?.(s.id), m = obj(e?.extra?.interior);
    const marked = new Set([str(m.businessId), ...list(m.rooms).map((r) => str(r.tenant)), ...list(m.interactions).flatMap((i) => [str(i.businessId), str(i.target)])].filter(Boolean));
    out.push({ id: s.id, building, name: str(s.name), title: titleOf(str(m.name) || str(e?.name)), tenant: s.tenant, within: new Set([s.buildingId, ...s.joined]), owners: s.owners ?? [], marked, doors: s.doors.filter((d) => isXZ(d?.at)) });
  }
  return out;
}

const core = (n: string) => tokens(n).filter((w) => !FILLER.has(w)).map((w) => (w === 'theatre' ? 'theater' : w));

export function likeness(a: string | undefined, b: string | undefined) {
  if (!a || !b) return 0;
  const x = core(a), y = core(b), p = x.join(''), q = y.join('');
  if (!p || !q) return 0;
  if (p === q) return 3;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  let n = 0;
  while (n < short.length && short[n] === long[n]) n++;
  if (n === short.length && p.length > 3 && q.length > 3) return 2;
  return n >= 2 ? 1 : 0;
}

export function businessOf(v: Venue, shops: Business[]): Business | undefined {
  const here = shops.filter((s) => s.buildingId && v.within.has(s.buildingId));
  const owner = here.find((s) => v.owners.includes(s.id));
  if (owner) return owner;
  const marked = here.filter((s) => v.marked.has(s.id) || v.marked.has(s.name));
  const names = v.name ? [v.name, v.title] : [v.title];
  let best: Business | undefined, top = 0;
  for (const s of here) {
    const like = Math.max(...names.map((n) => likeness(n, s.name)));
    if (!like) continue;
    const r = like * 2 + (marked.includes(s) ? 3 : 0);
    if (r > top) { top = r; best = s; }
  }
  return best ?? (v.tenant && marked.length === 1 ? marked[0] : undefined);
}

const GENERIC = new Set('hall bldg center lab dining lounge house apartments apts residence hotel conference illinois university campus campustown cu'.split(' '));
const LODGING = /^(apartments|hotel|dorm)$/;

export function sameAs(v: Venue, place: string, shop: Business) {
  if (!shop.buildingId || !v.within.has(shop.buildingId)) return false;
  if (v.owners.includes(shop.id)) return true;
  const names = [place, v.name, v.title, ...nicknamesOf(v.building.name)].filter(Boolean);
  const like = Math.max(...names.map((n) => likeness(n, shop.name)));
  if (like === 3) return true;
  if (/^(service|office|bank|health)$/.test(shop.category)) return false;
  const x = core(shop.name), y = core(place);
  const lead = x[0] === y[0] || `${x[0]}${x[1]}` === y[0] || `${y[0]}${y[1]}` === x[0];
  const shares = x.some((w) => w.length > 3 && !GENERIC.has(w) && y.includes(w));
  const whole = shop.storefront === 'whole_building';
  if (!whole && /interior|upper_floor|basement|kiosk/.test(shop.storefront ?? '') && /^(academic|library|stadium|arena)$/.test(v.building.kind)) return false;
  if (LODGING.test(shop.category)) return like > 0 || lead || shares || whole;
  if (whole && !v.tenant) return like > 0 || lead || shares;
  if (like === 1 && lead && x[x.length - 1] === y[y.length - 1]) return true;
  if (v.tenant) return false;
  if (shop.category === 'campus_dining') return v.building.kind === 'dining' ? lead : /dining/i.test(v.title) && /dining/i.test(shop.name);
  return like >= 2;
}

export const mayAnnex = (b: Building | undefined): b is Building & { name: string } => !!b?.name && /^(canopy|roof|shelter|carport)$/.test(b.kind);
export const annexOf = (b: Building | undefined, place: string) => mayAnnex(b) && likeness(b.name, place) >= 2;

const NICKNAMES: Record<string, string[]> = {
  'Sidney Lu Mechanical Engineering Building': ['MEB', 'MechSE', 'Mechanical Engineering Building'],
  'Graduate School of Library and Information Science': ['iSchool', 'GSLIS', 'School of Information Sciences'],
  'Student Dining and Residential Programs': ['Ikenberry Commons', 'Ikenberry Dining Hall', 'Ike Dining Center', 'SDRP'],
  'Pennsylvania Lounge Building': ['PAR Dining Hall', 'PAR Commons'],
  "St John's Catholic Newman Center": ['Newman Hall', 'Newman Center'],
  'iHotel & Conference Center': ['I Hotel', 'Illinois Conference Center'],
  'Activities and Recreation Center': ['IMPE'],
  'Electrical and Computer Engineering Building': ['ECEB'],
  'Krannert Center for the Performing Arts': ['KCPA'],
  'Civil and Environmental Engineering Building': ['CEEB', 'CEE Building'],
  'Grainger Engineering Library': ['Grainger Library'],
  'State Farm Center': ['SFC'],
  'Temple Hoyne Buell Hall': ['TBH'],
  'Steven S. Wymer Hall': ['SCCIL'],
  'Huff Hall': ['Huff Gymnasium'],
  'Orpheum Champaign': ['Orpheum Theatre'],
  'Smith Memorial Hall': ['Smith Hall'],
  'Loomis Laboratory of Physics': ['Loomis Lab'],
};
export const nicknamesOf = (n: string | undefined) => (n && Object.hasOwn(NICKNAMES, n) ? NICKNAMES[n] : []);
