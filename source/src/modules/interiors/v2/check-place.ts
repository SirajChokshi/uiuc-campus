
import type { Building, Business } from '../../../core/data.ts';

export type Place = 'house' | 'greek' | 'walkup' | 'flats' | 'dorm' | 'hotel' | 'school' | 'library' | 'union' | 'research' | 'office' | 'civic'
  | 'safety' | 'community' | 'medical' | 'shop' | 'food' | 'worship' | 'culture' | 'studio' | 'sport' | 'venue' | 'works' | 'farm' | 'parking';

export type Trade = 'homes' | 'dorm' | 'hotel' | 'office' | 'bank' | 'clinic' | 'counsel' | 'shop' | 'furniture' | 'food' | 'bar' | 'canteen'
  | 'salon' | 'fitness' | 'auto' | 'cars' | 'works' | 'laundry' | 'school' | 'culture' | 'games' | 'studio' | 'civic' | 'funeral';

export function tradeOf(t: Business): Trade {
  const c = String(t.category ?? '').toLowerCase(), s = `${t.subcategory ?? ''}`.toLowerCase();
  if (/funeral/.test(s)) return 'funeral';
  if (/post office|rail station|transit/.test(s)) return 'civic';
  if (/preschool|child ?care|daycare|day care|montessori/.test(s)) return 'school';
  if (/laundr|dry clean/.test(s)) return 'laundry';
  switch (c) {
    case 'apartments': return /residence hall/.test(s) ? 'dorm' : /office|brokerage|management|headquarters|study center/.test(s) ? 'office' : 'homes';
    case 'hotel': return 'hotel';
    case 'restaurant': case 'fast_food': case 'cafe': case 'dessert': return 'food';
    case 'campus_dining': return /dining hall/.test(s) ? 'canteen' : 'food';
    case 'bar': return 'bar';
    case 'bank': return /insurance|planning|wealth|advis|capital|account|tax|broker/.test(s) ? 'office' : 'bank';
    case 'health': return /counsel|psycholog|group therapy|psychotherap/.test(s) ? 'counsel' : 'clinic';
    case 'salon': return 'salon';
    case 'fitness': return 'fitness';
    case 'auto': return /parts|gas|fuel/.test(s) ? 'shop' : /dealer|sales/.test(s) ? 'cars' : 'auto';
    case 'entertainment': return /theat|concert|venue|banquet|event/.test(s) ? 'culture' : 'games';
    case 'store': case 'grocery': case 'convenience': case 'liquor': case 'pharmacy': return /furnit|furnish|mattress|antique|thrift|consign|salvage/.test(s) ? 'furniture' : 'shop';
    case 'office': return /warehouse/.test(s) ? 'works' : 'office';
    case 'service':
      if (/cater/.test(s)) return 'food';
      if (/cowork|office|psychic/.test(s)) return 'office';
      if (/studio|pottery/.test(s)) return 'studio';
      if (/contractor|woodwork|storage|engine|screen print|sign shop|equipment rental/.test(s)) return 'works';
      return 'shop';
    default: return 'office';
  }
}

const OF_TRADE: Record<Trade, Place> = {
  homes: 'flats', dorm: 'dorm', hotel: 'hotel', office: 'office', bank: 'office', clinic: 'medical', counsel: 'medical', shop: 'shop', furniture: 'shop',
  food: 'food', bar: 'food', canteen: 'food', salon: 'shop', fitness: 'sport', auto: 'works', cars: 'shop', works: 'works', laundry: 'shop',
  school: 'school', culture: 'culture', games: 'culture', studio: 'studio', civic: 'civic', funeral: 'civic',
};

const RECORDED: Record<string, Place> = {
  house: 'house', residential: 'flats', greek_house: 'greek', apartments: 'flats', mixed_use: 'flats', dorm: 'dorm', hotel: 'hotel',
  academic: 'school', school: 'school', student_center: 'union', library: 'library', lab: 'research', observatory: 'research',
  office: 'office', bank: 'office', civic: 'civic', transit: 'civic', community: 'community', clinic: 'medical', hospital: 'medical',
  retail: 'shop', convenience: 'shop', pharmacy: 'shop', grocery: 'shop', kiosk: 'food', salon: 'shop', laundry: 'shop',
  restaurant: 'food', fast_food: 'food', cafe: 'food', bar: 'food', dining_hall: 'food', worship: 'worship',
  museum: 'culture', studio: 'studio', performing_arts: 'culture', auditorium: 'culture', event_venue: 'culture',
  recreation: 'sport', fieldhouse: 'sport', ice_rink: 'sport', arena: 'venue', stadium: 'venue', press_box: 'venue',
  warehouse: 'works', workshop: 'works', utility: 'works', barn: 'farm', auto_shop: 'works', greenhouse: 'farm', parking: 'parking', tower: 'culture',
};

const NAMED: [RegExp, Place][] = [
  [/police (department|station|headquarters)|sheriff'?s? (office|department)|fire (station|department|house)|public safety building/, 'safety'],
  [/fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|acacia|tau)\b(?!.*(apart|apts))/, 'greek'],
  [/guest house|\bhotel\b|\bmotel\b|hampton inn|holiday inn/, 'hotel'],
  [/post office|city (hall|building)|courthouse|township|funeral/, 'civic'],
  [/parking (garage|structure|deck)|car park/, 'parking'],
  [/\bstadium\b|state farm center/, 'venue'],
  [/student union|illini union(?! book)|student center/, 'union'],
  [/\blibrary\b(?!.*(wine|cafe))/, 'library'],
];
const HINTED: [RegExp, Place][] = [
  [/church|chapel|synagogue|mosque|masjid|islamic|ministr|parish|lutheran|methodist|catholic|baptist|presbyterian/, 'worship'],
  [/museum|theat(er|re)|opera house|performing arts|gallery/, 'culture'],
  [/gymnas|recreation|fitness|field ?house|athletic/, 'sport'],
  [/clinic|hospital|medical|dental|dentist|dentistry|health ?care|health center|chiropract|orthodont/, 'medical'],
  [/laborator|\blabs?\b|research/, 'research'],
  [/barn|greenhouse|farm/, 'farm'],
  [/warehouse|storage|garage|maintenance|power plant|chiller|substation|pump/, 'works'],
  [/residence hall|\bdorm/, 'dorm'],
  [/apartments?|apts|flats|lofts|condos|townhomes/, 'flats'],
  [/school|academy|college/, 'school'],
  [/admin|office|headquarters/, 'office'],
];
const MAPPED: Record<string, Place> = {
  utility: 'works', greenhouse: 'farm', academic: 'school', office: 'office', religious: 'worship', dorm: 'dorm', medical: 'medical',
  hospital: 'medical', library: 'library', parking: 'parking', stadium: 'venue', arena: 'venue', hotel: 'hotel', dining: 'food',
};

export function placeOf(b: Building, recorded: string | undefined, tenants: Business[], footprint: number): Place {
  const name = (b.name ?? '').toLowerCase(), kind = (b.kind ?? '').toLowerCase(), trades = tenants.map(tradeOf);
  const find = (l: [RegExp, Place][]) => l.find(([re]) => re.test(name))?.[1];
  const small = (b.levels || 1) < 5 && footprint < 1200;
  let p: Place | undefined = recorded && Object.hasOwn(RECORDED, recorded) ? RECORDED[recorded] : undefined;
  const sure = find(NAMED);
  if (p) {
    if (sure === 'safety' && (p === 'civic' || p === 'works' || p === 'office')) p = 'safety';
    if (sure === 'hotel' && p === 'community') p = 'hotel';
    if (p === 'community' && /recreation/.test(name)) p = 'sport';
  } else {
    const lead = trades.find((t) => t === 'hotel' || t === 'dorm' || t === 'homes') ?? trades.find((t) => t !== 'office') ?? trades[0];
    const home = kind === 'house' || kind === 'residential';
    p = sure;
    if (!p && kind === 'residential' && footprint >= 200 && ((b.levels || 1) >= 2 || footprint > 500)) p = lead === 'hotel' || lead === 'dorm' ? lead : 'flats';
    if (!p && (kind === 'commercial' || kind === 'other' || home || !kind) && lead) p = OF_TRADE[lead];
    if (!p && kind === 'utility' && /barn|dairy|heifer|cattle|swine|poultry|stable|farm|greenhouse/.test(name) && !/machine|pump/.test(name)) p = 'farm';
    if (!p && kind === 'academic') p = /admin/.test(name) ? 'office' : /laborator|\blabs?\b|research|institute/.test(name) ? 'research' : 'school';
    p ??= (kind === 'parking' ? find(HINTED) : undefined) ?? MAPPED[kind] ?? find(HINTED);
    if (!p && home) p = kind === 'house' || (footprint < 260 && (b.levels || 1) <= 3) ? 'house' : 'flats';
    if (!p && b.style === 'agricultural') p = 'farm';
    if (!p && /utilitarian|industrial/.test(b.style ?? '')) p = 'works';
    p ??= kind === 'commercial' ? 'shop' : footprint < 200 ? 'house' : 'office';
  }
  return p === 'flats' && small ? 'walkup' : p;
}

export const HOUSING = new Set<Place>(['house', 'greek', 'walkup', 'flats', 'dorm']);
