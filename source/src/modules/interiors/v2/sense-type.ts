
import type { Building, Business } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { polyArea } from '../geom.ts';
import type { Use } from '../kinds.ts';

export type Group = 'civic' | 'homes' | 'academic' | 'shops' | 'leisure' | 'work';

const TYPES = {
  government: ['civic', 'civic'], police: ['civic', 'civic'], fire_station: ['civic', 'civic'], post_office: ['civic', 'civic'],
  transit: ['civic', 'civic'], community: ['civic', 'academic'], funeral: ['civic', 'civic'],
  house: ['homes', 'house'], apartments: ['homes', 'apartments'], mixed_use: ['homes', 'apartments'], dorm: ['homes', 'dorm'],
  greek: ['homes', 'dorm'], hotel: ['homes', 'hotel'], shelter: ['homes', 'dorm'],
  academic: ['academic', 'academic'], school: ['academic', 'academic'], research: ['academic', 'research'], library: ['academic', 'library'],
  arts: ['academic', 'arts'], union: ['academic', 'union'], dining_hall: ['academic', 'dining'],
  shop: ['shops', 'commercial'], grocery: ['shops', 'commercial'], pharmacy: ['shops', 'commercial'], restaurant: ['shops', 'commercial'],
  cafe: ['shops', 'commercial'], bar: ['shops', 'commercial'], salon: ['shops', 'commercial'], laundry: ['shops', 'commercial'],
  strip: ['shops', 'commercial'],
  worship: ['leisure', 'worship'], museum: ['leisure', 'museum'], theater: ['leisure', 'theater'], event: ['leisure', 'commercial'],
  gym: ['leisure', 'gym'], arena: ['leisure', 'arena'], stadium: ['leisure', 'stadium'],
  office: ['work', 'office'], bank: ['work', 'office'], clinic: ['work', 'medical'], hospital: ['work', 'medical'], veterinary: ['work', 'medical'],
  auto: ['work', 'commercial'], workshop: ['work', 'industrial'], warehouse: ['work', 'industrial'], utility: ['work', 'industrial'],
  barn: ['work', 'industrial'], greenhouse: ['work', 'industrial'], drill: ['work', 'industrial'], parking: ['work', 'parking'],
} as const satisfies Record<string, readonly [Group, Use]>;

export type BuildingType = keyof typeof TYPES;
export const BUILDING_TYPES = Object.keys(TYPES) as BuildingType[];

export interface Sense {
  type: BuildingType;
  group: Group;
  use: Use;
  from: 'rooms' | 'name' | 'tenants' | 'kind';
}

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'");
const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|tau|pi) (alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)\b|^acacia$/;
const LIVESTOCK = /horse|equine|cattle|\bcalf|\bbull\b|\bcow\b|heifer|swine|\bhog\b|sheep|poultry|livestock|free.?stall|loafing|milking|husbandry|wildlife/;
const VET = /veterinar|animal (cancer|hospital|clinic)|wildlife (medical|clinic)/;
const ADVISOR = /insurance|accounting|\btax\b|advis|financial planning|wealth|investment|venture|loan|title/;

export function tenantType(t: Business): BuildingType | undefined {
  const c = low(t.category), s = low(t.subcategory), l = low(t.layout), n = low(t.name);
  if (/apart|residential|housing/.test(c)) return 'apartments';
  if (/hotel|motel|lodging/.test(c)) return 'hotel';
  if (/bank|financ/.test(c)) return l === 'office' || (l !== 'bank_branch' && ADVISOR.test(`${s} ${n}`)) ? 'office' : 'bank';
  if (/health|medic|clinic/.test(c)) return VET.test(`${s} ${n}`) ? 'veterinary' : /hospital/.test(s) ? 'hospital' : l === 'salon' ? 'salon' : 'clinic';
  if (/salon|barber|beauty/.test(c)) return 'salon';
  if (/fitness|gym/.test(c)) return 'gym';
  if (/auto/.test(c)) return l === 'office' ? 'office' : l === 'retail_floor' ? 'shop' : 'auto';
  if (/entertain/.test(c)) return /museum/.test(s) ? 'museum' : /theat/.test(s) ? 'theater' : /gaming/.test(s) ? 'bar' : /photo/.test(s) ? 'shop' : 'event';
  if (/campus_dining/.test(c)) return 'cafe';
  if (/^bar|pub|night/.test(c)) return 'bar';
  if (/caf|coffee|dessert|bakery/.test(c)) return 'cafe';
  if (/restaurant|food/.test(c)) return 'restaurant';
  if (/pharmac/.test(c)) return 'pharmacy';
  if (/grocer|convenience|liquor|supermarket/.test(c)) return 'grocery';
  if (/service/.test(c)) {
    if (/laundr/.test(s)) return 'laundry';
    if (/funeral/.test(s)) return 'funeral';
    if (/post office/.test(s)) return 'post_office';
    if (/rail station|transit/.test(s)) return 'transit';
    if (/preschool|child care|tutoring/.test(s)) return 'school';
    if (/music school|pottery/.test(s)) return 'arts';
    if (/self storage/.test(s)) return 'warehouse';
    return l === 'garage' || /contractor|commercial printer|screen printing/.test(s) ? 'workshop' : l === 'office' ? 'office' : 'shop';
  }
  if (/office/.test(c)) return l === 'lab' ? 'research' : 'office';
  if (/store|retail|shop/.test(c)) return 'shop';
  return undefined;
}

function named(n: string, kind: string, tenants: Business[]): BuildingType | undefined {
  if (!n) return undefined;
  const homes = /resid|apart|house|dorm/.test(kind), lodging = tenants.some((t) => tenantType(t) === 'apartments');
  const selling = tenants.some((t) => /store|retail|grocery/.test(low(t.category)));
  if (/fire (station|house|department|dept)|firehouse|engine house/.test(n)) return 'fire_station';
  if (/burn building|training prop|rescue prop|firemanship/.test(n)) return 'drill';
  if (/police (department|dept|station|headquarters)|public safety|sheriff'?s? (office|department)/.test(n)) return 'police';
  if (/post office|postal/.test(n)) return 'post_office';
  if (/^(the )?city building$|city hall|town hall|municipal (building|center)|courthouse|county (building|courthouse)|township|state (regional )?office|federal building/.test(n)) return 'government';
  if (/funeral home|mortuary|mausoleum/.test(n)) return 'funeral';
  if (/ambulance/.test(n) && !/garage/.test(n)) return 'fire_station';
  if (/historic .*bank|pollinatarium/.test(n)) return 'museum';
  if (/bookstore|book store/.test(n)) return 'shop';
  if (/press box/.test(n)) return 'stadium';
  if (/concessions?$/.test(n)) return 'cafe';
  if (/(equine|livestock|riding).*arena|lameness arena/.test(n)) return 'barn';
  if (/wildlife residence/.test(n)) return 'barn';
  if (/locker room|indoor golf|bouldering|basketball complex/.test(n)) return 'gym';
  if (/rectory|convent|parsonage/.test(n)) return 'house';
  if (/green ?house/.test(n) && !homes && !/headhouse|co-?op/.test(n)) return 'greenhouse';
  if (/laundry|laundromat/.test(n) && !homes) return 'laundry';
  if (/elementary school|middle school|high school(?! gym)|nursery school|child development|preschool/.test(n)) return 'school';
  if (/(training|fire service) institute/.test(n)) return 'academic';
  if (/medical sciences|college of medicine|clinical skills/.test(n)) return 'research';
  if (/dance (administration|building|studio)|band building|performing arts annex/.test(n)) return 'arts';
  if (/administ|admissions|personnel|student services|leadership center|quality excellence|^office (of|for)/.test(n) && !homes) return 'office';
  if (/\bhousing\b/.test(n) && /office/.test(kind)) return 'office';
  if (/garage laborator/.test(n)) return 'research';
  if (/garages?\b|auto park|car pool/.test(n) && !/parking/.test(`${kind} ${n}`)) return tenants.some((t) => tenantType(t) === 'office') || /office/.test(kind) ? 'office' : /utility/.test(kind) ? 'workshop' : /other|commercial/.test(kind) ? 'auto' : undefined;
  if (/warehouse/.test(n) && selling) return 'shop';
  if (lodging && /resid|apart/.test(kind) && /opera|theat|campus center|union/.test(n)) return 'apartments';
  if (/resid/.test(kind) && /campus center/.test(n)) return 'apartments';
  if (/bank|credit union/.test(n) && !homes && !/food bank|blood bank|bank building/.test(n)) return 'bank';
  if (/substation|electrical distribution|chiller|power plant|transmitter/.test(n)) return 'utility';
  if (/veterinar.*hospital|animal hospital/.test(n)) return 'veterinary';
  if (/cultural center|community center|alumni center|faculty center|veterans center|boys (&|and) girls club|senior citizens/.test(n) && !homes) return 'community';
  return undefined;
}

const RECORDED: Record<string, BuildingType> = {
  academic: 'academic', school: 'school', lab: 'research', observatory: 'research', library: 'library', student_center: 'union',
  apartments: 'apartments', mixed_use: 'mixed_use', house: 'house', residential: 'house', dorm: 'dorm', greek_house: 'greek', hotel: 'hotel',
  clinic: 'clinic', hospital: 'hospital', office: 'office', bank: 'bank', civic: 'government', transit: 'transit', community: 'community',
  worship: 'worship', museum: 'museum', theater: 'theater', performing_arts: 'theater', auditorium: 'theater', event_venue: 'event',
  recreation: 'gym', fieldhouse: 'gym', ice_rink: 'arena', arena: 'arena', stadium: 'stadium', press_box: 'stadium',
  retail: 'shop', grocery: 'grocery', convenience: 'grocery', pharmacy: 'pharmacy', restaurant: 'restaurant', fast_food: 'restaurant',
  cafe: 'cafe', kiosk: 'cafe', bar: 'bar', salon: 'salon', laundry: 'laundry', dining_hall: 'dining_hall', studio: 'arts',
  auto_shop: 'auto', workshop: 'workshop', warehouse: 'warehouse', utility: 'utility', barn: 'barn', greenhouse: 'greenhouse', parking: 'parking',
};

const FROM_USE: Record<Use, BuildingType> = {
  academic: 'academic', research: 'research', office: 'office', library: 'library', dining: 'dining_hall', union: 'union', dorm: 'dorm',
  apartments: 'apartments', house: 'house', hotel: 'hotel', gym: 'gym', arena: 'arena', stadium: 'stadium', worship: 'worship',
  museum: 'museum', theater: 'theater', commercial: 'shop', parking: 'parking', industrial: 'workshop', medical: 'clinic', arts: 'arts', civic: 'government',
};

function byTenants(tenants: Business[]): BuildingType | undefined {
  const count = new Map<BuildingType, number>();
  for (const t of tenants) { const k = tenantType(t); if (k && k !== 'apartments') count.set(k, (count.get(k) ?? 0) + 1); }
  const list = [...count].sort((p, q) => q[1] - p[1]);
  if (!list.length) return tenants.some((t) => tenantType(t) === 'apartments') ? 'apartments' : undefined;
  if (list.length === 1) return list[0][0];
  const total = list.reduce((s, [, c]) => s + c, 0), fronts = list.filter(([k]) => TYPES[k][0] === 'shops');
  if (list[0][0] === 'office' || list[0][0] === 'research') return list[0][1] * 2 > total ? list[0][0] : 'strip';
  if (fronts.length || list.some(([k]) => k === 'clinic' || k === 'gym' || k === 'bank')) return 'strip';
  return list[0][0];
}

function areas(L: InteriorLayout) {
  const m = new Map<string, number>();
  let total = 0, caged = false;
  for (const f of L.floors) for (const r of f.rooms) {
    const k = low(r.kind);
    if (k === 'patient_room' && r.furnishings?.some?.((q) => q?.item === 'animal_cage')) caged = true;
    if (/^(void|corridor|stairwell|stairs|elevator|restroom|vestibule|lobby)$/.test(k) || !r.polygon?.[0]) continue;
    const a = polyArea(r.polygon);
    m.set(k, (m.get(k) ?? 0) + a); total += a;
  }
  return { caged, has: (...ks: string[]) => ks.some((k) => m.has(k)), share: (...ks: string[]) => ks.reduce((s, k) => s + (m.get(k) ?? 0), 0) / (total || 1) };
}

function byRooms(R: ReturnType<typeof areas>): BuildingType | undefined {
  if (R.has('apparatus_bay')) return 'fire_station';
  if (R.share('sanctuary', 'chapel') > 0.25) return 'worship';
  if (R.share('apartment_unit', 'apartment') > 0.4) return 'apartments';
  if (R.share('hotel_room') > 0.3) return 'hotel';
  if (R.share('dorm_room', 'dorm') > 0.3) return 'dorm';
  if (R.share('research_lab', 'teaching_lab', 'lab') > 0.3) return 'research';
  if (R.share('classroom', 'lecture_hall') > 0.3) return 'academic';
  if (R.share('office', 'open_office', 'admin_suite') > 0.4) return 'office';
  return undefined;
}

function refine(type: BuildingType, n: string, kind: string, tenants: Business[], R?: ReturnType<typeof areas>): BuildingType {
  const trade = tenants.map((t) => `${low(t.name)} ${low(t.subcategory)}`).join(' ');
  switch (type) {
    case 'clinic': case 'hospital':
      if (VET.test(`${n} ${trade}`) || R?.has('barn_floor') || R?.caged) return 'veterinary';
      return /hospital/.test(kind) && !R ? 'hospital' : type;
    case 'workshop': case 'warehouse':
      if (R) return type;
      if (LIVESTOCK.test(n) && !/storage|machine|shop/.test(n)) return 'barn';
      if (/greenhouse/.test(kind)) return 'greenhouse';
      return /storage|warehouse|receiving|shed/.test(n) ? 'warehouse' : type;
    case 'mixed_use': return R && !R.has('apartment_unit', 'apartment', 'bedroom', 'living_room') ? byTenants(tenants) ?? 'strip' : type;
    case 'theater': return /foellinger/.test(n) ? 'academic' : /smith memorial/.test(n) ? 'arts' : type;
    case 'arts': return R && /radio|television/.test(trade) ? 'office' : type;
    case 'community': return R && R.share('dorm_room') > 0.4 ? 'shelter' : R && /guest house/.test(n) ? 'hotel' : type;
    case 'event': return R?.has('gymnasium') ? 'gym' : type;
    default: return type;
  }
}

const STOREFRONTS = new Set<BuildingType>(['workshop', 'clinic', 'gym', 'school', 'warehouse', 'arts', 'museum', 'theater', 'post_office']);

function sense(type: BuildingType, from: Sense['from'], was?: Use, footprint = 0): Sense {
  const [group, base] = TYPES[type];
  let use: Use = base;
  if (type === 'bank' && was === 'commercial') use = was;
  else if (type === 'greek') use = was === 'house' || was === 'dorm' ? was : footprint > 900 ? 'dorm' : 'house';
  else if (type === 'event' && (was === 'theater' || was === 'worship' || was === 'gym')) use = was;
  else if (type === 'community' && (was === 'worship' || was === 'gym' || was === 'office')) use = was;
  else if (type === 'research' && was === 'office') use = was;
  else if (was === 'commercial' && STOREFRONTS.has(type)) use = was;
  else if (was === 'industrial' && (type === 'auto' || type === 'laundry')) use = was;
  return { type, group, use, from };
}

export function readBuilding(b: Building, tenants: Business[], footprint: number, was: Use): Sense {
  const n = low(b.name), kind = low(b.kind);
  const said = named(n, kind, tenants);
  if (said) return sense(said, 'name', was, footprint);
  if (/greenhouse/.test(kind)) return sense('greenhouse', 'kind', was);
  if (GREEK.test(n) && !/apart/.test(n) && (was === 'house' || was === 'dorm')) return sense('greek', 'name', was, footprint);
  if (/house/.test(kind) && was === 'apartments' && (b.units ?? 1) <= 1) return sense('house', 'kind', was);
  if (/\bhouse\b/.test(n) && /house/.test(kind) && was === 'dorm') return sense('house', 'kind', was);
  const t = byTenants(tenants);
  if (t === 'clinic' && was === 'office' && tenants.every((q) => /counsel|psycholog|group therapy/.test(low(q.subcategory)))) return { type: 'clinic', group: 'work', use: 'office', from: 'tenants' };
  if (t && was === 'office' && t !== 'office' && t !== 'research' && t !== 'apartments' && footprint < 1500 && (b.levels || 1) <= 2) return sense(t, 'tenants', was, footprint);
  if (t && was === 'commercial' && t !== 'apartments') return sense(t, 'tenants', was, footprint);
  if (t && was === 'medical' && (t === 'veterinary' || t === 'hospital')) return sense(t, 'tenants', was, footprint);
  if (was === 'apartments' && t && t !== 'apartments' && t !== 'office') return sense('mixed_use', 'tenants', was, footprint);
  if (was === 'commercial' && /salon|barber|nails/.test(n)) return sense('salon', 'name', was);
  return sense(refine(FROM_USE[was], n, kind, tenants), 'kind', was, footprint);
}

export const sensedUse = (b: Building, tenants: Business[], footprint: number, was: Use): Use => readBuilding(b, tenants, footprint, was).use;

export const shellUse = (b: Building, tenants: Business[], footprint: number, use: Use): Use =>
  use === 'civic' && !tenants.length && readBuilding(b, tenants, footprint, use).type === 'fire_station' ? 'industrial' : use;

export function readSite(b: Building, tenants: Business[], L: InteriorLayout, generated: boolean, was: Use): Sense {
  const footprint = b.polygon?.[0] ? polyArea(b.polygon) : 0, outside = readBuilding(b, tenants, footprint, was);
  if (generated) return outside;
  const n = low(b.name || L.name), kind = low(b.kind), lk = low(L.kind), R = areas(L);
  const said = named(n, kind, tenants);
  let type: BuildingType | undefined = Object.hasOwn(RECORDED, lk) ? RECORDED[lk] : undefined;
  if (!type) type = byRooms(R) ?? said;
  if (!type) return outside;
  if (said && (lk === 'civic' || lk === 'other' || (lk === 'utility' && said === 'drill') || (lk === 'academic' && (said === 'arts' || said === 'research')) || (lk === 'tower' && said === 'drill'))) type = said;
  if (lk === 'civic' && R.has('apparatus_bay')) type = 'fire_station';
  if (lk === 'dining_hall' && R.has('food_court')) type = 'restaurant';
  if (lk === 'community' && R.share('dining_hall') > 0.4) type = 'dining_hall';
  if (lk === 'kiosk' && !R.has('concession', 'order_counter', 'kitchen', 'cafe')) return outside;
  if (lk === 'academic' && was === 'arts') type = 'arts';
  if (lk === 'academic' && was === 'research' && R.share('research_lab', 'teaching_lab', 'high_bay_lab') > 0.15) type = 'research';
  type = refine(type, n, kind, tenants, R);
  return sense(type, 'rooms', was, footprint);
}

const known = new WeakMap<InteriorLayout, Sense>();

export function senseOf(s: { b: Building; tenants: Business[]; L: InteriorLayout; generated: boolean; use: Use }): Sense {
  let got = known.get(s.L);
  if (!got) known.set(s.L, (got = readSite(s.b, s.tenants, s.L, s.generated, s.use)));
  return got;
}

export const typeOf = (s: Parameters<typeof senseOf>[0]): BuildingType => senseOf(s).type;
