import { lookOf } from '../character.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/wares.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';

export type Place = 'house' | 'flats' | 'dorm' | 'hotel' | 'church' | 'shop' | 'works' | 'public';
export interface Setting {
  place: Place;
  area: number;
  seed: number;
  home: (r: PRoom) => boolean;
}

const DWELLING = new Set<Kind>(['living', 'bedroom', 'apartment', 'dining_room', 'bathroom']);
const SHOPS = /^(retail|commercial|restaurant|fast_food|bar|cafe|salon|convenience|grocery|pharmacy|kiosk|laundry|auto_shop)$/;
const WORKS = /^(warehouse|workshop|utility|industrial|barn|greenhouse|parking|stadium|arena|fieldhouse|ice_rink)$/;
const VENUE = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon', 'counter', 'kitchen_pro']);

export const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003; return h; };

const known = new WeakMap<Plan, Setting>();
export function settingOf(f: Floor): Setting {
  let s = known.get(f.plan);
  if (!s) known.set(f.plan, (s = read(f)));
  return s;
}

function read(f: Floor): Setting {
  const { plan, L } = f, kind = (L.kind || '').toLowerCase();
  let area = 0, lived = 0, sold = 0, prayed = 0;
  for (const r of plan.rooms) {
    if (r.kind === 'reserved') continue;
    area += r.area;
    if (r.src.unit || DWELLING.has(r.kind)) lived += r.area;
    else if (VENUE.has(r.kind)) sold += r.area;
    else if (r.kind === 'worship') prayed += r.area;
  }
  const inside = area - plan.rooms.reduce((n, r) => n + (isCirculation(r.kind) || r.kind === 'stairs' || r.kind === 'garage' ? r.area : 0), 0);
  let place: Place = 'public';
  if (/^(house|greek_house|home|residential)$/.test(kind)) place = 'house';
  else if (/^apartments?$/.test(kind)) place = 'flats';
  else if (kind === 'dorm') place = 'dorm';
  else if (kind === 'hotel') place = 'hotel';
  else if (/worship|church|religious/.test(kind) || prayed > inside * 0.3) place = 'church';
  else if (WORKS.test(kind)) place = 'works';
  else if (kind === 'mixed_use' && f.use === 'apartments') place = 'flats';
  else if (lived > Math.max(20, inside * 0.4)) place = f.use === 'house' ? 'house' : 'flats';
  else if (SHOPS.test(kind) || (sold > inside * 0.5 && !/union|student|dining/.test(kind))) place = 'shop';
  else if ((!kind || kind === 'other') && f.use === 'house') place = 'house';
  const residential = place === 'house' || place === 'flats';
  const home = (r: PRoom) => {
    if (r.src.unit || DWELLING.has(r.kind)) return true;
    if (place === 'house') return !VENUE.has(r.kind) || r.kind === 'kitchen_pro';
    return residential && (r.kind === 'kitchen' || r.kind === 'hall') && !r.src.tenant && !/break/.test(r.src.kind);
  };
  return { place, area, seed: hash(f.b.id ?? L.buildingId ?? ''), home };
}

export function authorship(f: Floor, r: PRoom): 'kept' | 'described' | 'free' {
  if (r.kind === 'reserved' || r.src.home || branded(r) || curated(f.plan, r)) return 'kept';
  if (r.src.space) return r.src.spaceOf ? 'free' : 'described';
  if (!r.look) return 'free';
  const stock = lookOf({}, r.src, r.kind);
  return stock && stock.accent === r.look.accent && stock.lamp === r.look.lamp && !r.look.set && !r.look.classic ? 'free' : 'kept';
}
