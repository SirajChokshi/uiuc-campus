import type { Building, Business } from '../../core/data.ts';
import { sensedUse } from './v2/sense-type.ts';

export type FloorTex = 'wood' | 'plank' | 'tile' | 'carpet' | 'terrazzo' | 'concrete' | 'checker' | 'vinyl' | 'court' | 'rubber' | 'marble';
export type WallTex = 'paint' | 'block' | 'brick' | 'tile' | 'panel' | 'concrete';

export interface KindDef {
  label: string;
  floor: FloorTex;
  floorColor: number;
  wall: WallTex;
  wallColor: number;
  warm: number;
  light: number;
  ceiling: 'tile' | 'plain' | 'open' | 'beam';
  width: number;
  door?: number;
  open?: boolean;
  wainscot?: number;
  windows?: boolean;
}

const k = (label: string, floor: FloorTex, floorColor: number, wallColor: number, o: Partial<KindDef> = {}): KindDef =>
  ({ label, floor, floorColor, wall: 'paint', wallColor, warm: 0.4, light: 1, ceiling: 'tile', width: 8, windows: true, ...o });

export const KINDS = {
  lobby: k('Lobby', 'terrazzo', 0xcfc6b4, 0xe6dcc8, { warm: 0.6, light: 1.1, ceiling: 'plain', width: 10, open: true, wainscot: 0x6b4a32 }),
  corridor: k('Corridor', 'vinyl', 0xc9c2b0, 0xe3ddd0, { warm: 0.35, width: 3, door: 2.2, open: true, wainscot: 0x8d8577 }),
  stairs: k('Stairwell', 'concrete', 0x9c9a94, 0xd6d2c8, { wall: 'block', warm: 0.2, ceiling: 'plain', width: 3.6, windows: false }),
  classroom: k('Classroom', 'vinyl', 0xb9b3a4, 0xe4e0d4, { warm: 0.3, light: 1.1, width: 10 }),
  lecture: k('Lecture Hall', 'carpet', 0x4a5263, 0xcbb89a, { wall: 'panel', warm: 0.5, width: 18, door: 2, windows: false, ceiling: 'plain' }),
  lab: k('Laboratory', 'vinyl', 0xc8ccca, 0xe8ebe8, { warm: 0.1, light: 1.15, width: 12 }),
  computer_lab: k('Computer Lab', 'carpet', 0x5b6270, 0xdcdcd6, { warm: 0.2, width: 11 }),
  office: k('Office', 'carpet', 0x6c7078, 0xe2ddd2, { warm: 0.4, width: 4.5 }),
  open_office: k('Open Office', 'carpet', 0x65707a, 0xe6e6e2, { warm: 0.3, light: 1.1, width: 16, door: 1.8 }),
  meeting: k('Meeting Room', 'carpet', 0x5d5a58, 0xd9d3c6, { warm: 0.5, width: 7 }),
  library: k('Library', 'carpet', 0x5a4a52, 0xddd0b8, { warm: 0.6, width: 22, open: true, ceiling: 'beam', wainscot: 0x5e3f2a }),
  lounge: k('Lounge', 'carpet', 0x6a5d55, 0xe5d8c4, { warm: 0.7, width: 9, ceiling: 'plain' }),
  dining: k('Dining Hall', 'tile', 0xc4b59c, 0xe8dcc6, { warm: 0.6, light: 1.1, width: 26, open: true }),
  kitchen_pro: k('Kitchen', 'checker', 0x9a6a58, 0xe5e7e6, { wall: 'tile', warm: 0.1, light: 1.15, width: 8, windows: false }),
  gym: k('Gymnasium', 'court', 0xd1a46a, 0xd8d4ca, { wall: 'block', warm: 0.3, light: 1.15, width: 30, door: 2.2, ceiling: 'open', wainscot: 0x1f3a68 }),
  fitness: k('Fitness Room', 'rubber', 0x3c3f44, 0xd9d9d6, { warm: 0.2, light: 1.1, width: 16, door: 1.8, ceiling: 'open' }),
  locker: k('Locker Room', 'tile', 0xa8b0b2, 0xdfe3e2, { wall: 'block', warm: 0.25, width: 9, windows: false }),
  dorm: k('Dorm Room', 'vinyl', 0xc6bba6, 0xe6e2d8, { wall: 'block', warm: 0.55, width: 5, ceiling: 'plain' }),
  restroom: k('Restroom', 'tile', 0xb8bdbd, 0xdde2e0, { wall: 'tile', warm: 0.2, width: 4.5, windows: false, light: 1.05 }),
  bathroom: k('Bathroom', 'tile', 0xc9c6bf, 0xe2e4e0, { wall: 'tile', warm: 0.5, width: 3, windows: false, ceiling: 'plain', door: 1.1 }),
  shop: k('Shop', 'plank', 0xb08c66, 0xe9e4da, { warm: 0.55, light: 1.15, width: 14, open: true }),
  cafe: k('Cafe', 'plank', 0x8a6546, 0xc9b79c, { wall: 'brick', warm: 0.85, width: 12, open: true, ceiling: 'open' }),
  restaurant: k('Restaurant', 'wood', 0x8c6446, 0xb98f74, { wall: 'brick', warm: 0.85, light: 0.95, width: 14, open: true, ceiling: 'beam' }),
  bar: k('Bar', 'wood', 0x5c4130, 0x8a5f4c, { wall: 'brick', warm: 1, light: 0.7, width: 14, open: true, ceiling: 'open' }),
  bank: k('Bank', 'marble', 0xd6d2ca, 0xe4e2dc, { warm: 0.4, light: 1.1, width: 12, ceiling: 'plain' }),
  clinic: k('Clinic', 'vinyl', 0xc4cbc6, 0xdfe8e4, { warm: 0.25, light: 1.1, width: 8 }),
  salon: k('Salon', 'checker', 0xbdbdbd, 0xe8dcd8, { warm: 0.5, light: 1.15, width: 9 }),
  living: k('Living Room', 'plank', 0xa57c58, 0xe3dccf, { warm: 0.7, width: 5.5, ceiling: 'plain' }),
  bedroom: k('Bedroom', 'carpet', 0x9a9084, 0xdcd8d0, { warm: 0.7, width: 4, ceiling: 'plain' }),
  kitchen: k('Kitchen', 'tile', 0xc8bfae, 0xe4e0d4, { warm: 0.6, width: 4, ceiling: 'plain', open: true }),
  hall: k('Hallway', 'plank', 0xa57c58, 0xe3dccf, { warm: 0.65, width: 2, ceiling: 'plain' }),
  laundry: k('Laundry', 'tile', 0xb4b4ae, 0xdedcd4, { wall: 'block', warm: 0.3, width: 6 }),
  worship: k('Sanctuary', 'wood', 0x7d5a40, 0xe2d6bc, { warm: 0.9, width: 24, door: 2.2, ceiling: 'beam' }),
  gallery: k('Gallery', 'plank', 0xb49673, 0xeeece6, { warm: 0.45, light: 1.1, width: 16, open: true, ceiling: 'plain', windows: false }),
  theater: k('Theater', 'carpet', 0x5a2e32, 0x6e4a44, { wall: 'panel', warm: 0.9, light: 0.7, width: 20, door: 2, windows: false, ceiling: 'plain' }),
  studio: k('Studio', 'concrete', 0xa9a59c, 0xecebe6, { warm: 0.35, light: 1.15, width: 12, door: 1.8, ceiling: 'open' }),
  storage: k('Storage', 'concrete', 0x8f8d88, 0xc9c6be, { wall: 'block', warm: 0.3, light: 0.85, width: 5, windows: false }),
  workshop: k('Workshop', 'concrete', 0x8d8c88, 0xc4c2bc, { wall: 'block', warm: 0.2, width: 16, door: 2.4, ceiling: 'open' }),
  garage: k('Parking', 'concrete', 0x858481, 0xa5a39e, { wall: 'concrete', warm: 0.25, light: 0.9, width: 30, ceiling: 'open', open: true }),
  concourse: k('Concourse', 'concrete', 0x9d9a94, 0xbdb8ae, { wall: 'concrete', warm: 0.35, width: 6, open: true, ceiling: 'open' }),
  mechanical: k('Mechanical Room', 'concrete', 0x87878a, 0xbfc0bc, { wall: 'block', warm: 0.15, width: 7, windows: false, ceiling: 'open', light: 0.9 }),
  elevator: k('Elevator', 'tile', 0x8f8a82, 0xa9a8a4, { wall: 'panel', warm: 0.3, width: 3, windows: false, ceiling: 'plain' }),
  apartment: k('Apartment', 'plank', 0xa57c58, 0xe3dccf, { warm: 0.7, width: 11, ceiling: 'plain' }),
  dining_room: k('Dining Room', 'wood', 0x8f6848, 0xe2d8c6, { warm: 0.7, width: 7, ceiling: 'plain' }),
  ballroom: k('Event Hall', 'carpet', 0x7a6656, 0xe6dcc8, { warm: 0.8, width: 20, door: 2, ceiling: 'beam' }),
  game_room: k('Game Room', 'carpet', 0x3f4658, 0xc9bba8, { warm: 0.7, width: 12 }),
  music: k('Music Room', 'wood', 0xa47e58, 0xd6ccbc, { wall: 'panel', warm: 0.6, width: 6, ceiling: 'plain' }),
  mailroom: k('Mailroom', 'vinyl', 0xb5b0a4, 0xdedad0, { warm: 0.35, width: 6, windows: false }),
  stands: k('Seating', 'concrete', 0x8e8c88, 0xa9a7a2, { wall: 'concrete', warm: 0.4, width: 20, door: 2.4, ceiling: 'open', windows: false }),
  counter: k('Counter', 'tile', 0xb9b2a6, 0xe0dad0, { warm: 0.5, light: 1.1, width: 6, open: true }),
  reserved: k('Home', 'plank', 0xa57c58, 0xe3dccf, { warm: 0.7, ceiling: 'plain', windows: false }),
} satisfies Record<string, KindDef>;

export type Kind = keyof typeof KINDS;

const EXACT: Record<string, Kind> = {
  admin_suite: 'open_office', apartment_unit: 'apartment', apartment: 'apartment', apparatus_bay: 'workshop', arena_floor: 'gym', atrium: 'lobby',
  auditorium: 'theater', ballroom: 'ballroom', bank_hall: 'bank', barn_floor: 'workshop', bowling_alley: 'game_room', break_room: 'kitchen',
  chapel: 'worship', chapter_room: 'lecture', checkout: 'counter', circulation_desk: 'counter', climbing_wall: 'fitness', concession: 'counter',
  conference_room: 'meeting', court: 'gym', dance_floor: 'bar', dance_studio: 'music', dining_hall: 'dining', dorm_room: 'dorm', event_hall: 'ballroom',
  exam_room: 'clinic', exhibit: 'gallery', fitness_room: 'fitness', fitting_room: 'storage', food_court: 'dining', greenhouse: 'workshop',
  grocery_floor: 'shop', gymnasium: 'gym', high_bay_lab: 'workshop', home_kitchen: 'kitchen', hotel_room: 'bedroom', ice_rink: 'gym',
  indoor_field: 'gym', indoor_track: 'gym', leasing_office: 'office', lecture_hall: 'lecture', living_room: 'living', loading_dock: 'storage',
  locker_room: 'locker', makerspace: 'workshop', nurse_station: 'counter', observatory_dome: 'gallery', order_counter: 'counter', other: 'lounge',
  parking_deck: 'garage', patient_room: 'clinic', pharmacy_counter: 'counter', platform_hall: 'lobby', pool: 'fitness', practice_room: 'music',
  press_box: 'open_office', reading_room: 'library', rehearsal_room: 'music', research_lab: 'lab', sales_floor: 'shop', salon_floor: 'salon',
  sanctuary: 'worship', seating_bowl: 'stands', seminar_room: 'meeting', server_room: 'mechanical', servery: 'counter', service_bay: 'workshop',
  stacks: 'library', stage: 'theater', stairwell: 'stairs', stockroom: 'storage', study_lounge: 'library', study_room: 'meeting', suite: 'lounge',
  teaching_lab: 'lab', treatment_room: 'clinic', vestibule: 'lobby', waiting_room: 'lobby', warehouse_floor: 'workshop', void: 'concourse',
};

const ALIASES: [RegExp, Kind][] = [
  [/stair/, 'stairs'], [/elevator|lift/, 'corridor'], [/vestibule|foyer|lobby|entrance|entry|atrium|reception|narthex|rotunda/, 'lobby'],
  [/concourse/, 'concourse'], [/corridor|circulation|passage|breezeway|^hallway$/, 'corridor'],
  [/lecture|auditorium|ballroom/, 'lecture'], [/theat|cinema|concert|recital|stage|performance/, 'theater'],
  [/courtroom/, 'lecture'], [/workshop|warehouse|industrial/, 'workshop'], [/grocer/, 'shop'],
  [/computer|makerspace/, 'computer_lab'], [/lab/, 'lab'],
  [/class|seminar|teaching|instruction/, 'classroom'],
  [/meeting|conference|board|study/, 'meeting'],
  [/open_?office|cubicle|cowork|bullpen/, 'open_office'], [/office|admin|work/, 'office'],
  [/library|stack|reading|archive/, 'library'],
  [/dining|cafeteria|servery|food_?court|canteen/, 'dining'],
  [/commercial_kitchen|kitchen_pro|prep/, 'kitchen_pro'],
  [/gym|court|arena|field ?house/, 'gym'], [/fitness|weight|exercise|yoga|dance/, 'fitness'], [/locker|changing/, 'locker'],
  [/dorm|residence/, 'dorm'], [/restroom|toilet|wc|washroom|lavatory/, 'restroom'], [/bath|shower/, 'bathroom'],
  [/caf[eé]|coffee|bakery|\btea\b|boba/, 'cafe'], [/restaurant|fast_?food|food|eatery|grill|pizz|diner/, 'restaurant'],
  [/\bbar\b|bar_|pub|tavern|brew|nightclub/, 'bar'],
  [/bank|financ/, 'bank'], [/clinic|health|medic|exam|dental|doctor|pharm/, 'clinic'], [/salon|barber|spa|nail|beauty|tattoo/, 'salon'],
  [/shop|store|retail|market|grocer|boutique|convenience|booth|concession/, 'shop'],
  [/living|apartment|apt|flat|suite|family|sitting|parlou?r/, 'living'], [/bed/, 'bedroom'], [/kitchen/, 'kitchen'],
  [/lounge|common|social|waiting|rec/, 'lounge'], [/laundry/, 'laundry'],
  [/worship|church|sanctuary|chapel|nave|prayer|temple|mosque|synagogue/, 'worship'], [/gallery|museum|exhibit/, 'gallery'],
  [/studio/, 'studio'], [/garage|parking/, 'garage'], [/mech|utility|electric|boiler|plant/, 'mechanical'],
  [/stor|stock|closet|janitor|supply|mail/, 'storage'], [/hall/, 'hall'],
];

export function normKind(s: string | undefined, host = ''): Kind {
  const v = String(s ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (v === 'kitchen' && /restaurant|fast_food|cafe|bar|dining|event|greek|dorm|commercial|student_center|hotel|library|academic/.test(host)) return 'kitchen_pro';
  if (v === 'dining_room') return /restaurant|fast_food/.test(host) ? 'restaurant' : /cafe/.test(host) ? 'cafe' : /^house$|residential/.test(host) ? 'dining_room' : 'dining';
  if (Object.hasOwn(KINDS, v)) return v as Kind;
  if (Object.hasOwn(EXACT, v)) return EXACT[v];
  for (const [re, kind] of ALIASES) if (re.test(v)) return kind;
  return 'lobby';
}
export const exactKind = (s: string, like?: string): Kind | undefined => (s === 'dining_room' && (like === 'restaurant' || like === 'dining') ? like : Object.hasOwn(KINDS, s) ? (s as Kind) : Object.hasOwn(EXACT, s) ? EXACT[s] : undefined);

export const isCirculation = (k: Kind) => k === 'corridor' || k === 'lobby' || k === 'hall' || k === 'concourse';

export type Use = 'academic' | 'research' | 'office' | 'library' | 'dining' | 'union' | 'dorm' | 'apartments' | 'house' | 'hotel'
  | 'gym' | 'arena' | 'stadium' | 'worship' | 'museum' | 'theater' | 'commercial' | 'parking' | 'industrial' | 'medical' | 'arts' | 'civic';

const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|acacia|tau|pi)\b/i;

export function useOf(b: Building, tenants: Business[], footprint: number): Use {
  return sensedUse(b, tenants, footprint, guessedUse(b, tenants, footprint));
}

function guessedUse(b: Building, tenants: Business[], footprint: number): Use {
  const kind = (b.kind ?? '').toLowerCase(), n = (b.name ?? '').toLowerCase(), style = (b.style ?? '').toLowerCase();
  const shops = tenants.filter((t) => tenantKind(t) !== null);
  if (/stadium/.test(kind) || (/stadium/.test(n) && !/drive|apart/.test(n))) return 'stadium';
  if (/arena/.test(kind) || /\barena\b|state farm center|huff hall|ubben/.test(n)) return 'arena';
  if (/parking|garage/.test(kind) || /parking|car park|\bgarages?\b|auto park/.test(n)) return 'parking';
  if (/library/.test(kind) || (/library/.test(n) && !/wine|school/.test(n))) return 'library';
  if (/dining|cafeteria/.test(kind) || (/dining|cafeteria/.test(n) && !/programs/.test(n))) return 'dining';
  if (/warehouse|surplus/.test(n)) return 'industrial';
  if (/illini union|student union|student center|campus center/.test(n) || /union/.test(kind)) return 'union';
  if (/dorm/.test(kind)) return 'dorm';
  if (/religious|church|worship/.test(kind)) return 'worship';
  if (/hotel/.test(kind) || tenants.some((t) => /hotel|motel/.test(t.category ?? ''))) return 'hotel';
  if (/gym|recreation|sports/.test(kind)) return 'gym';
  if (/museum/.test(kind)) return 'museum';
  if (/theat/.test(kind)) return 'theater';
  if (/hospital|medical|clinic/.test(kind)) return 'medical';
  if (/utility|industrial|warehouse|barn/.test(kind)) return 'industrial';
  const resi = /resid|apart/.test(kind);
  if (/recreation center|activities and recreation|armory$|field ?house|tennis center|ice arena|athletic center|fitness|gymnas|natatorium/.test(n) && !resi) return 'gym';
  if (GREEK.test(n) && !/apart/.test(n)) return footprint > 900 ? 'dorm' : 'house';
  if (/church of|\bchurch$|chapel|temple(?! hoyne)|synagogue|hillel|newman center|wesley|mosque|masjid|islamic|parish|\bministr|lutheran|methodist|catholic|christian campus|intervarsity/.test(n) && !resi) return 'worship';
  if (/museum|gallery/.test(n) && !/bar/.test(n)) return 'museum';
  if (/theat|krannert center|opera house|orpheum|performing arts|foellinger/.test(n)) return /foellinger/.test(n) ? 'academic' : 'theater';
  if (/residence hall|residences|\bdorms?\b|snyder|scott hall|hopkins hall|taft hall|nugent|shelden|weston|van doren|oglesby|trelease|townsend hall|wardall|barton hall|lundgren|blaisdell|saunders hall|busey hall|evans hall|lincoln avenue|allen hall/.test(n) && !resi) return 'dorm';
  if (!GREEK.test(n) && /apart|apts|flats|lofts|condos|housing|residenc|suites|towers\b|tower at|co-?op\b|balconies/.test(n) && !/authority|office/.test(n)) return 'apartments';
  if (/hospital|clinic|medical|healthcare|therapy|pediatrics|health center|mckinley health|carle|dentistry|orthodont|chiropract|surgery/.test(n)) return 'medical';
  if (/\bart and design|art annex|studio|dance building|fine arts|music building|smith memorial|tinbergen|architecture/.test(n) && !resi && !shops.length) return 'arts';
  if (/training center|football center|indoor football/.test(n) && !resi) return 'gym';
  if (/chiller|power plant|receiving|warehouse|barn|greenhouse|fire station|physical plant|plant services|maintenance/.test(n) && !resi && !/scien|labor/.test(n)) return 'industrial';
  if (/laborator|\blabs?\b|beckman|institute|research|scien|engineering/.test(n) && /acad|univ|edu|research|other|^$/.test(kind) && !resi) return 'research';
  if (/acad|univ|edu|school|college|class/.test(kind) || (/acad|univ/.test(style) && !resi)) return /admin/.test(n) ? 'office' : 'academic';
  if (/research/.test(kind)) return 'research';
  if (/house/.test(kind)) return 'house';
  if (resi) return shops.length && footprint < 200 ? 'commercial' : footprint < 260 && (b.levels || 1) <= 3 ? 'house' : 'apartments';
  if (/civic|public|government/.test(kind) || /police|post office|city hall|township/.test(n)) return 'civic';
  if (/office/.test(kind) || /office|admin|headquarters|executive/.test(n)) return 'office';
  if (shops.length || /commercial|retail|shop|restaurant/.test(kind)) return 'commercial';
  if (tenants.some((t) => /apart/.test(t.category ?? ''))) return 'apartments';
  if (tenants.length) return 'office';
  if (/\bhall\b|studies|school of|college/.test(n) && footprint > 500) return 'academic';
  if (/cultural center|student|center for|la casa/.test(n) || (footprint > 250 && /studies|school/.test(n))) return 'academic';
  if (/\bhouse\b/.test(n)) return 'house';
  return footprint > 250 ? 'office' : 'house';
}

export function tenantKind(t: Business): Kind | null {
  const c = `${t.category ?? ''} ${t.brand ?? ''}`.toLowerCase(), n = (t.name ?? '').toLowerCase();
  const s = (t.category ?? '').toLowerCase();
  if (/apart|hotel|motel|lodging|residential|housing/.test(s)) return null;
  if (/laundr/.test(`${s} ${t.subcategory ?? ''}`.toLowerCase())) return 'laundry';
  if (/pharmac|liquor|grocer|supermarket|convenience|retail|shop|store|market|boutique|book|cloth/.test(s)) return 'shop';
  if (/bar$|^bar|pub|tavern|brew|night|wine|lounge|alcohol|club/.test(s)) return 'bar';
  if (/caf|coffee|bakery|tea|dessert|ice_cream|juice|donut|bubble/.test(s)) return 'cafe';
  if (/campus_dining|dining_hall/.test(s)) return 'cafe';
  if (/restaurant|food|pizz|burger|sandwich|chicken|taco|grill|eatery|deli|noodle|sushi/.test(s)) return 'restaurant';
  if (/bank|financ|credit|insurance|atm/.test(s)) return 'bank';
  if (/health|medic|clinic|doctor|dentist|dental|vet|pharm|optic|therap/.test(s)) return 'clinic';
  if (/salon|barber|beauty|nail|spa|hair|tattoo/.test(s)) return 'salon';
  if (/fitness|gym|sport|yoga/.test(s)) return 'fitness';
  if (/cinema|theat/.test(s)) return 'theater';
  if (/entertain|arcade|game|bowl/.test(s)) return 'bar';
  if (/auto|car_|repair|gas|fuel/.test(s)) return /\bgas\b|fuel/.test(s) ? 'shop' : 'workshop';
  if (/laundr/.test(s + n)) return 'laundry';
  if (/office|research|property|company|real_estate|legal|services?|tech|agency|government|education/.test(s)) return 'office';
  if (/coffee|caf[eé]|starbucks|espresso|boba|tea\b|bake|dunkin|roastery/.test(n + c)) return 'cafe';
  if (/\bbar\b|tavern|pub\b|brewing/.test(n)) return 'bar';
  if (/grill|pizza|kitchen|burger|taco|restaurant|bbq|wok|sushi|thai|mcdonald|kfc|subway|potbelly|cuisine|diner|chophouse|arby|culver|steak|raising cane|papa/.test(n)) return 'restaurant';
  return 'shop';
}

export function guessTenant(b: Building): Kind {
  const n = (b.name ?? '').toLowerCase();
  const t = tenantKind({ category: (b.kind ?? '').match(/commercial|retail|other/) ? '' : b.kind, name: n } as Business);
  if (/bank|credit union/.test(n)) return 'bank';
  if (/auto|tire|car wash/.test(n)) return 'workshop';
  if (/salon|cuts|nails|barber/.test(n)) return 'salon';
  if (/fitness/.test(n)) return 'fitness';
  if (/ale house|tap house|taproom|brewery|kams|red lion|legends|lounge/.test(n)) return 'bar';
  if (/laundr/.test(n)) return 'laundry';
  return t ?? 'shop';
}

