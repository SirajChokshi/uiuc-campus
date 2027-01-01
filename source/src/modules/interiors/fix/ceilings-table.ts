import type { Building } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { clamp, rd, rw } from '../geom.ts';
import { branded, familyOf } from '../gen/brands.ts';
import type { Kind, Use } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
export interface Site { b: Building; L: InteriorLayout; use: Use }

type Span = [lo: number, hi: number, small: number, large: number, most?: number];

const SPANS: Partial<Record<Kind, Span>> = {
  bedroom: [2.5, 2.75, 8, 40],
  bathroom: [2.5, 2.6, 4, 15],
  living: [2.55, 2.8, 12, 60],
  dining_room: [2.55, 2.8, 10, 50],
  apartment: [2.6, 2.8, 30, 120],
  hall: [2.5, 2.7, 4, 30],
  dorm: [2.6, 2.75, 10, 40],
  kitchen: [2.55, 2.8, 8, 40],
  restroom: [2.6, 2.9, 4, 60],
  office: [2.7, 3.0, 8, 50],
  open_office: [2.8, 3.2, 40, 400],
  meeting: [2.7, 3.2, 10, 150],
  clinic: [2.7, 3.0, 10, 80],
  computer_lab: [2.8, 3.2, 30, 200],
  classroom: [2.9, 3.3, 30, 150],
  mailroom: [2.7, 3.0, 10, 80],
  laundry: [2.7, 3.0, 10, 100],
  locker: [2.7, 3.0, 15, 200],
  salon: [2.8, 3.3, 30, 200],
  lounge: [2.8, 3.5, 20, 200, 250],
  game_room: [2.8, 3.5, 20, 200, 250],
  music: [2.8, 3.8, 8, 150, 150],
  lab: [2.9, 3.4, 20, 250, 300],
  studio: [3.0, 3.8, 20, 150, 150],
  kitchen_pro: [2.9, 3.4, 20, 250, 400],
  storage: [2.7, 3.2, 6, 80, 80],
  elevator: [2.7, 2.8, 4, 12],
  corridor: [2.7, 3.2, 20, 300],
  lobby: [2.9, 3.8, 20, 150, 150],
  cafe: [3.0, 3.6, 40, 250, 500],
  restaurant: [3.0, 3.6, 40, 300, 600],
  bar: [3.0, 3.6, 40, 300, 600],
  shop: [3.0, 3.8, 50, 800, 1000],
  counter: [3.0, 3.5, 20, 150, 300],
  dining: [3.2, 4.0, 60, 500, 500],
  bank: [3.2, 3.8, 50, 300, 400],
};
const CHAINS: Partial<Record<string, Span>> = {
  quick: [3.0, 3.3, 80, 300], aisles: [3.2, 3.8, 100, 1000, 1200], pharmacy: [3.4, 3.8, 300, 1200, 1500], apparel: [3.2, 3.8, 100, 800, 1000],
  tech: [3.2, 3.6, 60, 300, 500], show: [3.0, 3.6, 60, 400, 800], post: [3.2, 3.6, 50, 300, 400], bank: [3.2, 3.8, 50, 300, 400],
};

const EVERYDAY: Partial<Record<Kind, number>> = {
  restroom: 150, bathroom: 40, bedroom: 80, dorm: 80, apartment: 250, living: 100, dining_room: 60, hall: 40, kitchen: 200, kitchen_pro: 300,
  office: 400, open_office: 1000, meeting: 250, clinic: 400, classroom: 250, computer_lab: 300, mailroom: 120, laundry: 120, locker: 250, salon: 300,
  cafe: 400, restaurant: 500, bar: 400, shop: 800, counter: 200, bank: 400,
  corridor: 1500, lobby: 100, lounge: 200, game_room: 200, music: 100, lab: 250, storage: 80, studio: 80,
};
const sized = (r: PRoom): Kind => (r.kind === 'dining' && r.src.kind === 'dining_room' ? 'restaurant' : r.kind);
export const isEveryday = (r: PRoom) => r.area <= (EVERYDAY[sized(r)] ?? 0) || (r.src.kind === 'waiting_room' && r.area <= 200) || (r.src.kind === 'study_lounge' && r.area <= 200) || (r.src.kind === 'reading_room' && r.area <= 60) || (!!branded(r) && r.area <= 1500);

const HOMELY = new Set<Kind>(['bedroom', 'bathroom', 'living', 'dining_room', 'apartment', 'hall', 'dorm', 'kitchen']);
const LIVED_IN = new Set<Use>(['house', 'apartments', 'dorm', 'hotel']);
const WORKS = /warehouse|utility|workshop|industrial|barn|greenhouse/;
const OLD = /histor|classic|tradition|georgian|colonial|revival|gothic|romanesque|beaux|victo|italianate|queen_anne|empire|tudor|renaissance|baroque|deco|craftsman|prairie/;

const TALL = /atri(um|a)\b|rotunda|great hall|commons|courtyard|terrace|patio|rooftop|outdoor|(?<!season )porch|\bdeck\b|balcony|mezzanine|silo|tower|belfry|high[ -]?bay|warehouse|loading|\bdock|hangar|arena|\bgym|court|pool|natatorium|climb|hitting|batting|cage|tunnel|shaft|stacks|racking|production|processing|plant floor|stage|auditorium|chapel|sanctuary|nave|loft|grand|ballroom|(?<!strawberry )field|receiving/i;
const AIRY = /atri(um|a)\b|rotunda|terrace|patio|rooftop|outdoor|(?<!season )porch|silo|belfry|high[ -]?bay|double[ -]height|vaulted|cathedral/i;
export const PLAIN = new Set<Kind>(['bedroom', 'bathroom', 'restroom', 'dorm', 'office', 'clinic', 'locker', 'laundry', 'mailroom', 'elevator', 'apartment', 'open_office', 'kitchen_pro']);
const FACTORY = /production|processing|manufactur|factory|plant floor|commissary|warehouse|loading/i;
const TALL_LID = /sky|glass|open_to|dome|vault/;
const TALL_KINDS = /^(service_bay|apparatus_bay|atrium|platform_hall|loading_dock|pool|climbing_wall|press_box|observatory_dome|dance_floor|bowling_alley)$/;

export interface Setting { use: Use; host: string; old: boolean; works: boolean; home: boolean }

export function settingOf(s: Site): Setting {
  const host = String(s.L.kind || s.b.kind || '').toLowerCase(), trim = s.L.looks?.trim;
  const old = trim ? trim === 'historic' : OLD.test((s.b.style ?? '').toLowerCase()) || (!!s.b.yearBuilt && s.b.yearBuilt < 1945);
  return { use: s.use, host, old, works: s.use === 'industrial' || WORKS.test(host), home: LIVED_IN.has(s.use) && !/event|mixed/.test(host) };
}

export function usualHeight(S: Setting, p: Plan, r: PRoom): number | null {
  const src = r.src, raw = String(src.kind ?? '').toLowerCase();
  const said = `${src.name ?? ''} ${src.use ?? ''} ${src.space?.name ?? ''}`;
  if (TALL_KINDS.test(raw) || AIRY.test(said) || (!PLAIN.has(r.kind) && !(r.kind === 'kitchen' && !src.unit && !S.home) && TALL.test(said)) || TALL_LID.test(p.ceilOf(r))) return null;
  if (Array.isArray(src.furnishings) && src.furnishings.some((f) => /parking_stall|car_lift|parked_car|fire_engine|ambulance/.test(f?.item ?? ''))) return null;
  if (r.look?.bays || r.look?.tall || r.look?.banner || r.look?.columns) return null;
  const home = !!src.unit || S.home;
  const chain = branded(r);
  if (chain && /^(bigbox|grocery|club)$/.test(chain.brand.p)) return null;
  let kind = sized(r), span = SPANS[kind];
  if (chain) {
    const fam = familyOf(chain.brand);
    if (fam === 'food' && kind !== 'lobby') span = /^(sit|hotpot)$/.test(chain.brand.p) ? [3.1, 3.6, 60, 400, 600] : [3.0, 3.4, 50, 300, 600];
    else if (CHAINS[chain.brand.p] && (kind !== 'lobby' || fam === 'bank' || fam === 'post')) span = CHAINS[chain.brand.p];
  } else if (kind === 'shop' && /convenience/.test(S.host)) span = CHAINS.quick;
  else if ((kind === 'restaurant' || kind === 'cafe') && /fast_food/.test(S.host)) span = [3.0, 3.4, 50, 300, 500];
  if (kind === 'kitchen' && !home) { kind = raw === 'break_room' ? 'office' : 'kitchen_pro'; span = SPANS[kind]; }
  if (raw === 'suite' && (S.use === 'arena' || S.use === 'stadium')) return null;
  if (raw === 'other') span = [2.8, 3.1, 10, 60, 60];
  if (raw === 'waiting_room') span = [2.8, 3.3, 20, 150, 200];
  if (raw === 'vestibule') span = [2.8, 3.4, 10, 80, 80];
  if (raw === 'study_lounge') span = [2.9, 3.4, 30, 200, 250];
  if (raw === 'reading_room') span = [2.9, 3.2, 15, 60, 60];
  if (raw === 'dance_studio') span = [3.2, 3.8, 40, 150, 150];
  if (raw === 'fitting_room') span = [2.6, 2.8, 3, 10];
  if (!span) return null;
  if ((kind === 'kitchen_pro' || kind === 'laundry') && FACTORY.test(said)) return null;
  if ((kind === 'storage' || kind === 'lab' || kind === 'kitchen_pro') && S.works && r.area > 30) return null;
  if (kind === 'corridor' && (S.use === 'arena' || S.use === 'stadium') && r.area > 250) return null;
  if (kind === 'corridor' && Math.min(rw(r.inner), rd(r.inner)) > 8) return null;
  if (kind === 'lab' && /garage|structural|structures lab|crash|reactor|wind|engine test|dynamometer|anechoic|accelerator|heavy/i.test(said)) return null;
  if (kind === 'studio' && /broadcast|television|\btv\b|film|sound ?stage|recording|kiln|foundry|sculpture/i.test(said)) return null;
  if (kind === 'lobby' && raw !== 'waiting_room' && !chain && (['worship', 'theater', 'arena', 'stadium', 'museum', 'union', 'library'].includes(S.use) || /worship|auditorium|performing|civic|arena|stadium/.test(S.host))) return null;
  if (kind === 'bank' && (S.old || r.look?.classic || /coffer|ornate/.test(p.ceilOf(r)))) return null;
  const [lo, hi, small, large, most = Infinity] = span;
  if (r.area > most) return null;
  const t = clamp((Math.sqrt(r.area) - Math.sqrt(small)) / (Math.sqrt(large) - Math.sqrt(small)), 0, 1);
  let h = lo + (hi - lo) * t;
  if (kind === 'corridor') h = lo + (hi - lo) * clamp((Math.min(rw(r.inner), rd(r.inner)) - 1.8) / 3, 0, 1);
  if (home && (kind === 'corridor' || kind === 'lounge' || kind === 'laundry' || kind === 'office' || kind === 'storage') && (src.unit || S.use === 'house')) h = 2.6 + 0.2 * t;
  const homely = HOMELY.has(kind) || !!src.unit;
  if ((S.old && !chain) || r.look?.classic) h += homely ? 0.1 : 0.2;
  else if (!homely && p.floor.level === 0 && ['academic', 'civic', 'library', 'union'].includes(S.use)) h += 0.1;
  return h;
}
