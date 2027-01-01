import type { Business } from '../../../core/data.ts';
import { branded } from '../gen/brands.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated } from '../gen/wares.ts';
import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Site } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';
import { goodsOf, tradeOf, type Trade } from './sense-trades.ts';
import { tenantType, type BuildingType } from './sense-type.ts';
import type { Line } from './stock-goods.ts';
import { hash } from './surfaces-tone.ts';
import type { Holds } from './wide-store-gear.ts';

export type Sort = 'store' | 'janitor' | 'trash' | 'vault' | 'bikes' | 'units' | 'mail' | 'plant' | 'power' | 'servers';
export interface Use {
  sort: Sort;
  holds: Holds;
  line?: Line;
  sign: string;
  said: string; host: string;
  homes: boolean;
  seed: number;
}

const KEPT = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const IDLE = /\b(vacant|vacated|disused|abandoned|unfurnished|unfinished|empty|decommissioned|for lease|leasable|unconfirmed|unknown)\b|swimming pool|filled in|\bsilo\b|crawl ?space|tunnel|clock room|belfry|bell tower|outdoor(?! gear)|\byard\b|passage|crawl|morgue|autopsy|body (storage|cooler)|kennel|animal holding|armory|weapons|sally|prisoner|\bcell\b|clean ?room|dark ?room|soiled|biohazard|radioactive|conveyor|(?<!trash )chute|platform|\bthaw|crusher|clarifier|osmosis|\bcoal\b|\bash\b|turbine|observatory|attic|furniture holding|blood drive|glass storage|milk|garage|parking(?<!bicycle parking)(?<!bike parking)/;
const IDLE_HOST = /burn building|rescue prop|crusher|thaw house|substation|mausoleum|cemetery/;
const ODD = /^(parking_stall|tractor|car_lift|animal_stall|animal_cage|overhead_crane|sofa|bed|dining_table|stage_platform|test_rig)$/;

const HOMES = new Set<BuildingType>(['house', 'apartments', 'mixed_use', 'dorm', 'greek', 'shelter']);
const FARM = /\bfarms?\b|\bbarns?\b|dairy|equine|machine(ry)? shed|livestock|swine|beef|poultry|agronom|usda|orchard|stables?\b|horse/;
const GROUNDS = /grounds|turf|landscap|field (service|lab)|service building|maintenance|park district/;

const SHOP: Partial<Record<Trade, [Holds, Line?]>> = {
  books: ['archive', 'books'], records: ['retail', 'media'], instruments: ['music'], bikes: ['retail', 'gear'], skate: ['retail', 'gear'], jewelry: ['retail'], pawn: ['tech'], eyewear: ['care'],
  flowers: ['retail', 'garden'], clothing: ['cloth'], tailoring: ['cloth'], furniture: ['house'], showroom: ['house'], gifts: ['retail', 'gifts'], beauty: ['salon', 'beauty'], smoke: ['retail', 'tobacco'],
  electronics: ['tech', 'devices'], repair: ['tech', 'spares'], hardware: ['parts', 'tools'], pets: ['retail', 'pets'], art: ['art'], discount: ['retail', 'household'], hobby: ['retail', 'games'],
  grocery: ['grocery'], international_grocery: ['grocery'], convenience: ['grocery', 'snacks'], specialty_food: ['food'], butcher: ['food'], liquor: ['bar'], pharmacy: ['care', 'remedies'],
  printing: ['office', 'print'], craft: ['art', 'crafts'], pottery: ['art'], contractor: ['parts'], coffee: ['food', 'coffee'], bubble_tea: ['food', 'tea'],
  childcare: ['school'], tutoring: ['school'], music_school: ['music'], photo_studio: ['gear'], tech: ['office'], biotech: ['lab'], engineering: ['gear'], post_office: ['mail'],
  massage: ['linen'], physical_therapy: ['sport'], counseling: ['office'], psychic: ['retail'], laundry: ['linen'],
};

const BY_TYPE: Partial<Record<BuildingType, Holds>> = {
  government: 'office', police: 'gear', fire_station: 'gear', post_office: 'mail', transit: 'parts', community: 'church', funeral: 'church',
  house: 'house', apartments: 'house', mixed_use: 'general', dorm: 'general', greek: 'house', hotel: 'linen', shelter: 'house',
  academic: 'school', school: 'school', research: 'gear', library: 'archive', arts: 'art', union: 'church', dining_hall: 'food',
  shop: 'retail', strip: 'retail', grocery: 'grocery', pharmacy: 'care', restaurant: 'food', cafe: 'food', bar: 'bar', salon: 'salon', laundry: 'linen',
  worship: 'church', museum: 'archive', theater: 'music', event: 'church', gym: 'sport', arena: 'sport', stadium: 'sport',
  office: 'office', bank: 'office', clinic: 'care', hospital: 'care', veterinary: 'care', auto: 'auto', workshop: 'parts', warehouse: 'general', utility: 'parts',
  barn: 'farm', greenhouse: 'farm', parking: 'parts',
};

const SIGN: Record<Holds, string> = {
  general: 'STORAGE', house: 'RESIDENT STORAGE', office: 'OFFICE SUPPLIES', archive: 'RECORDS', school: 'SUPPLY ROOM', church: 'STORAGE', food: 'DRY STORAGE', cold: 'COLD STORAGE',
  bar: 'BEVERAGE STORAGE', grocery: 'STOCKROOM', care: 'MEDICAL SUPPLY', lab: 'LAB SUPPLIES', chem: 'CHEMICAL STORAGE', gear: 'EQUIPMENT STORAGE', tech: 'IT STORAGE', parts: 'PARTS & SUPPLIES',
  auto: 'PARTS ROOM', farm: 'FEED & SUPPLIES', sport: 'EQUIPMENT ROOM', linen: 'LINEN ROOM', salon: 'SUPPLY ROOM', janitor: 'CUSTODIAL', art: 'ART SUPPLIES', music: 'EQUIPMENT STORAGE',
  mail: 'MAIL ROOM', retail: 'STOCKROOM', cloth: 'STOCKROOM',
};

const NAMED: [RegExp, Holds][] = [
  [/chemical|hazmat|hazardous|flammable|pesticide|special materials/, 'chem'],
  [/plasma|blood|sterile|medical|clinical|surgical/, 'care'],
  [/dry (storage|goods)|cold or dry/, 'food'],
  [/freezer|cold (room|storage|vault)|walk.?in|cooler|refrigerat/, 'cold'],
  [/\bseed/, 'farm'],
  [/\bcopy\b|copier/, 'office'],
  [/archive|records?\b|\bfil(e|es|ing)\b|collection|herbari|specimen/, 'archive'],
  [/linen|housekeeping|towel/, 'linen'],
  [/\bfeed\b|\bhay\b|\btack\b|\bseed/, 'farm'],
  [/pantry|dry (storage|goods)|food/, 'food'],
  [/beverage|liquor|\bbeer|\bkeg|\bwine/, 'bar'],
  [/\blab(oratory)?\b/, 'lab'],
  [/server|computer|\bit\b|electronic/, 'tech'],
  [/chair|table storage|furniture storage|banquet/, 'church'],
  [/instrument|music|costume|\bprops?\b/, 'music'],
  [/\bart\b|paint|canvas/, 'art'],
  [/\btires?\b|tyre|auto parts/, 'auto'],
  [/\bparts\b|tool|maintenance/, 'parts'],
  [/resident|tenant storage|personal/, 'house'],
  [/equipment|gear/, 'gear'],
];

const low = (s: unknown) => String(s ?? '').toLowerCase();

function firmOf(s: Site, p: Plan, r: PRoom, known: Business | undefined, near: PRoom[]): Business | undefined {
  if (known) return known;
  if (r.src.unit) return undefined;
  const of = (q: PRoom) => (q.src.tenant ? s.tenant(q.src.tenant) ?? s.tenants.find((t) => t.id === q.src.tenant || t.name === q.src.tenant) : undefined);
  const next = [...new Set(near.map(of).filter((t): t is Business => !!t))];
  return next.length === 1 && next[0].category !== 'apartments' ? next[0] : undefined;
}

export function useFor(s: Site, p: Plan, r: PRoom): Use | undefined {
  if (r.kind !== 'storage' && r.kind !== 'mechanical' && r.kind !== 'mailroom') return undefined;
  if (s.use === 'apartments' || s.use === 'dorm' || s.use === 'house') return undefined;
  const src = r.src, raw = low(src.kind);
  if (r.area < 3 || r.area > (r.kind === 'storage' ? 400 : 1500) || Math.min(rw(r.inner), rd(r.inner)) < 1.3 || r.h < 2.3 || KEPT.has(s.b.id)) return undefined;
  if (Array.isArray(src.furniture) || src.home || r.look || r.faces || (src.furnishingSet && src.furnishingSet !== src.kind) || branded(r) || zoneOf(r) || curated(p, r) || sportOf(src, r.kind)) return undefined;
  if (src.space && (!src.space.derived || src.space.features?.length || src.space.furniture?.length || src.space.layout)) return undefined;
  if (p.links.some((l) => l.room === r.i)) return undefined;
  const kit = (Array.isArray(src.furnishings) ? src.furnishings : []).map((f) => low(f?.item));
  if (kit.some((k) => ODD.test(k))) return undefined;
  const said = `${low(src.name)} ${low(src.use)}`.replace(/(formerly|former|in a former) [^,;]*/g, '').trim(), host = low(s.b.name || s.L.name);
  if (IDLE.test(said) || IDLE_HOST.test(host)) return undefined;
  const P = purposeOf(s, r, p);
  if (P.vague === 'closed' || P.building === 'drill') return undefined;
  const near = r.doors.map((d) => p.rooms[d.a === r.i ? d.b : d.a]).filter((q): q is PRoom => !!q);
  const firm = firmOf(s, p, r, P.tenant, near), trade = firm ? P.trade ?? tradeOf(firm) : undefined;
  const type = (firm && tenantType(firm)) || P.building, biz = firm ? `${low(firm.subcategory)} ${low(firm.name)}` : '';
  const seed = hash(`${s.b.id}/${p.floor.level}/${src.id}`), homes = HOMES.has(P.building) && (!firm || firm.category === 'apartments');
  const is = (sort: Sort, holds: Holds, sign = SIGN[holds], line?: Line): Use => ({ sort, holds, line, sign, said, host: `${host} ${biz}`, homes, seed });

  if (r.kind === 'mechanical') {
    if (/server|data cent|telecom|telephon|network|\b[im]df\b|distribution frame|\bhub\b|switching|transmitter|\bit\b/.test(said) || kit.includes('server_rack')) return is('servers', 'tech', /data cent/.test(said) ? 'DATA HALL' : 'NETWORK ROOM');
    if (/electric|switchgear|power|transformer/.test(said) && !/mechanical|cooling|hvac/.test(said)) return is('power', 'tech', 'ELECTRICAL ROOM');
    if (raw === 'server_room' && !/mechanical|boiler|hvac/.test(said)) return is('servers', 'tech', 'SERVER ROOM');
    if (/chase|riser|shaft/.test(said)) return undefined;
    return is('plant', 'parts', /boiler/.test(said) ? 'BOILER ROOM' : /chiller|cooling|refrigerat/.test(said) ? 'CHILLER PLANT' : /pump/.test(said) ? 'PUMP ROOM' : 'MECHANICAL ROOM');
  }
  if (r.kind === 'mailroom' || P.id === 'mailroom') return is('mail', 'mail', /package|parcel/.test(said) && !/mail/.test(said) ? 'PACKAGE ROOM' : homes ? 'MAIL & PACKAGES' : 'MAIL ROOM');

  if (P.id === 'bike_room') return is('bikes', 'gear', 'BIKE STORAGE');
  if (P.id === 'trash_room' && !/linen/.test(said)) return is('trash', 'janitor', /recycl/.test(said) ? 'RECYCLING' : 'TRASH & RECYCLING');
  if (P.id === 'vault' || kit.includes('safe')) return /evidence/.test(said) || type === 'police' ? is('store', 'archive', 'EVIDENCE STORAGE') : /seed|cold/.test(said) ? is('store', 'cold') : type === 'bank' || type === 'office' || type === 'government' ? is('vault', 'archive', 'VAULT') : is('store', 'archive', 'SECURE STORAGE');
  if (/janitor|custodial|custodian/.test(said)) return is('janitor', 'janitor');
  if (trade === 'self_storage' || /u-haul|self.?storage|storage units/.test(`${said} ${host}`)) return /moving|box/.test(said) ? is('store', 'retail', 'MOVING SUPPLIES', 'moving') : is('units', 'house', 'STORAGE UNITS');

  let own = NAMED.find(([re]) => re.test(said))?.[1];
  if (own === 'parts' && type === 'auto') own = 'auto';
  if (own === 'gear' && (type === 'gym' || type === 'arena' || type === 'stadium')) return is('store', 'sport');
  if (own && own !== 'gear') return is('store', own === 'food' && type === 'grocery' ? 'grocery' : own, own === 'archive' && /collection|herbari|specimen/.test(said) ? 'COLLECTIONS' : own === 'food' && /pantry/.test(said) ? 'PANTRY' : SIGN[own]);
  if (kit.includes('hay_bale')) return is('store', 'farm');
  if (kit.includes('freezer')) return is('store', 'cold');

  const by = (re: RegExp) => near.some((q) => re.test(q.kind));
  const kinds = new Set(p.rooms.map((q) => q.kind));
  if (by(/^(kitchen_pro|dining)$/) || (by(/^kitchen$/) && !HOMES.has(type))) return is('store', type === 'bar' ? 'bar' : 'food', SIGN.food, trade && SHOP[trade]?.[1]);
  if (by(/^bar$/)) return is('store', 'bar');
  if (by(/^(gym|fitness|locker)$/)) return is('store', 'sport');
  if (by(/^music$/)) return is('store', 'music', 'INSTRUMENT STORAGE');
  if (by(/^(ballroom|theater)$/) && type !== 'theater') return is('store', 'church', 'CHAIR & TABLE STORAGE');
  if (by(/^laundry$/) && !homes) return is('store', 'linen');
  if (by(/^library$/)) return is('store', 'archive', 'BOOK STORAGE');
  if (by(/^studio$/) && !/dance|yoga/.test(host)) return is('store', 'art');
  if (by(/^clinic$/)) return is('store', 'care');
  if (by(/^computer_lab$/)) return is('store', 'tech');

  let holds: Holds = BY_TYPE[type] ?? 'general', line: Line | undefined;
  const shop = trade ? SHOP[trade] : !firm && (type === 'shop' || type === 'strip') ? SHOP[goodsOf(host) ?? 'retail'] : undefined;
  if (shop) [holds, line] = shop;
  if (/yarn|knit|quilt|fabric|sew/.test(biz)) [holds, line] = ['retail', 'yarn'];
  else if (/vacuum|appliance/.test(biz)) [holds, line] = ['parts', 'machines'];
  else if (/auto ?zone|auto parts|car parts/.test(biz)) [holds, line] = ['auto', 'auto'];
  else if (/adult/.test(biz)) [holds, line] = ['retail', undefined];

  const words = `${host} ${biz}`;
  if (/chemical|hazmat|special materials|pesticide/.test(host)) holds = 'chem';
  else if (/food (store|service|bank|pantry)/.test(host)) holds = 'food';
  else if ((FARM.test(host) || type === 'barn') && !firm) holds = 'farm';
  else if (/horticult|greenhouse|growth chamber|garden/.test(host) && !firm) [holds, line] = ['farm', 'garden'];
  else if (GROUNDS.test(host) && !firm) holds = 'parts';
  else if (holds === 'gear' || holds === 'school' || holds === 'office') {
    if (/chem|biolog|biochem|life scien|medic|genom|animal scien|food scien|veterin|natural history|microbio|entomolog/.test(words) || (by(/^lab$/) && !/engineer|physic|mechanic|comput|electr/.test(words))) holds = 'lab';
    else if (/comput|supercomput|data|software|information/.test(words)) holds = 'tech';
    else if (/engineer|physic|mechanic|materials|aviation|aerospace/.test(words)) holds = 'gear';
    else if (/music|band|orchestra/.test(words)) holds = 'music';
  }
  if (holds === 'art' && /music|band|orchestra/.test(host)) holds = 'music';
  else if (holds === 'art' && /dance|yoga/.test(host)) holds = 'sport';
  else if (holds === 'art' && /woodwork|lumber/.test(`${said} ${words}`)) [holds, line] = ['parts', undefined];
  else if (holds === 'art' && !trade && !/\bart|studio|craft|potter|paint|design/.test(host)) holds = 'general';
  if (holds === 'art' && /sculpt/.test(host)) holds = 'parts';
  if (holds === 'general' && /physical plant|facilit|supply/.test(host)) holds = 'parts';
  if (own === 'gear' && /^(general|house|office|school|church|retail)$/.test(holds)) holds = 'gear';

  if (!said && !firm) {
    const k = seed % 6;
    if ((holds === 'general' || holds === 'school' || holds === 'office' || holds === 'house') && r.area < 14 && (k === 0 || by(/^restroom$/))) return is('janitor', 'janitor');
    if (holds === 'general' && type === 'dorm') holds = k < 3 ? 'house' : k === 3 ? 'parts' : k === 4 ? 'church' : 'general';
    if (holds === 'general' && type === 'mixed_use') holds = k < 3 ? 'house' : 'parts';
    if (holds === 'school' && kinds.has('lab') && k < 2) holds = 'lab';
    if (holds === 'office' && k < 2) holds = 'archive';
    if (holds === 'linen' && type === 'hotel' && k < 2 && r.area > 25) holds = 'church';
  }
  if (holds === 'church') return is('store', holds, r.area > 18 ? 'CHAIR & TABLE STORAGE' : 'STORAGE');
  if (holds === 'house' && type === 'house') return is('store', holds, '');
  if (holds === 'farm' && (line === 'garden' || /machine|shed/.test(host))) return is('store', holds, line ? 'GROWING SUPPLIES' : 'FARM STORAGE', line);
  if (holds === 'music' && /music|instrument|band/.test(words)) return is('store', holds, 'INSTRUMENT STORAGE');
  return is('store', holds, SIGN[holds], line);
}
