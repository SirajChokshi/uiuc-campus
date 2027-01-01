import type { Business } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { partOf } from '../gen/apartments.ts';
import { exactKind, type Kind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf, type Sport } from '../sport.ts';
import type { Floor, Site } from './pass.ts';
import { PURPOSE_IDS, PURPOSES, type Purpose } from './sense-purposes.ts';
import { beautyOf, careOf, drinkOf, foodOf, goodsOf, quickService, tradeOf, type Trade } from './sense-trades.ts';
import { senseOf, tenantType, type BuildingType, type Sense } from './sense-type.ts';

export { PURPOSE_IDS, PURPOSES, type Purpose, type Trade };

export interface RoomPurpose {
  id: Purpose;
  label: string;
  template: Purpose;
  kind: Kind;
  building: BuildingType;
  tenant?: Business;
  trade?: Trade;
  from: 'name' | 'furnishings' | 'tenant' | 'kind' | 'guess';
  vague?: 'other' | 'multipurpose' | 'closed';
}

type From = RoomPurpose['from'];
interface Got { id: Purpose; from: From; trade?: Trade }
const got = (id: Purpose, from: From, trade?: Trade): Got => ({ id, from, trade });

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").trim();
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const pick = <T>(list: readonly T[], seed: string): T => list[hash(seed) % list.length];


const CLOSED = /\bvacant\b|for lease|^leasable|\bleasable (retail|office|commercial)|sublease|disused|out of use|abandoned|shuttered|under conversion|awaiting restoration|raw (unfinished |office )?shell|unfinished shell|empty (open|former)|^empty\b|(?<!en)closed (in \d|single|lounge|operating|auditorium|space|or support)|temporarily closed|^closed\b(?! storage)|no (confirmed )?tenant/;
const UNKNOWN = /(?<!count )(?<!number )\bunknown\b|unspecified|unlabel+ed|unconfirmed|undocumented|unidentified|unassigned/;
const MULTI = /multi.?(purpose|use)|all.?purpose|\bflex(ible)? (room|area|space|class)|activity (room|hall|center|centre|space)|group activit|community room|amenity (area|room|space)|event (room|space|area|hall)/;

const present = (s: string) => s
  .replace(/\((formerly|former|was|previously)[^)]*\)/g, ' ')
  .replace(/[,;]? ?(formerly|previously|earlier|converted from|in the former|of the former|in a former|on the former|replacing)\b[^;.]*/g, ' ')
  .replace(/ (beside|next to|off|above|below|behind|near|adjacent to|across from|opposite|paired with|outside) (the )?[^;,.]*/g, ' ')
  .trim();

interface Ctx {
  r: PRoom; raw: string; kind: Kind; area: number;
  said: string;
  name: string; text: string;
  has: Set<string>;
  S: Sense; type: BuildingType; host: string;
  t?: Business; trade?: Trade; tt?: BuildingType;
  gen: boolean; level: number; seed: string;
  vague?: RoomPurpose['vague'];
  out?: Got;
}

const any = (c: Ctx, ...items: string[]) => items.some((i) => c.has.has(i));
const is = (c: Ctx, ...types: BuildingType[]) => types.includes(c.type);
const SOFT = ['sofa', 'armchair', 'lounge_chair', 'coffee_table', 'bean_bag'];
const TABLES = ['folding_table', 'dining_table', 'cafe_table', 'communal_table', 'banquet_table'];
const DESKS = ['student_desk', 'instructor_desk', 'fixed_lecture_seat'];
const GAMES = ['pool_table', 'ping_pong_table', 'foosball', 'arcade_cabinet'];
const BEDS = ['bed', 'twin_bed', 'bunk_bed'];
const BENCH = ['lab_bench', 'fume_hood', 'test_rig', 'workbench', 'cleanroom_bench', 'microscope'];
const SERVES = ['serving_counter', 'service_counter', 'salad_bar', 'food_stall', 'beverage_station', 'checkout_counter', 'register'];

const ADULTS: BuildingType[] = ['police', 'fire_station', 'government', 'office', 'clinic', 'hospital', 'veterinary', 'event', 'workshop', 'warehouse', 'bank', 'post_office', 'hotel'];
const EATERIES = new Set<BuildingType | undefined>(['restaurant', 'cafe', 'bar']);


const SHOP: Partial<Record<Trade, Purpose>> = {
  books: 'bookstore', clothing: 'clothing_store', gifts: 'gift_shop', beauty: 'gift_shop', jewelry: 'jewelry_store', pawn: 'jewelry_store', eyewear: 'jewelry_store',
  flowers: 'florist', furniture: 'furniture_store', showroom: 'furniture_store', hardware: 'hardware_store', electronics: 'electronics_store', repair: 'electronics_store',
  hobby: 'hobby_shop', skate: 'clothing_store', bikes: 'bike_shop', records: 'music_store', instruments: 'music_store', smoke: 'smoke_shop', pets: 'pet_store',
  grocery: 'grocery_store', international_grocery: 'grocery_store', butcher: 'grocery_store', convenience: 'convenience_store', liquor: 'liquor_store', pharmacy: 'pharmacy',
  art: 'gallery', museum: 'museum_exhibit', specialty_food: 'gift_shop', discount: 'general_store', retail: 'general_store', printing: 'general_store', self_storage: 'general_store',
};
const EAT: Partial<Record<Trade, Purpose>> = {
  coffee: 'coffee_shop', cafe: 'coffee_shop', bakery: 'bakery', sweets: 'dessert_shop', ice_cream: 'dessert_shop', bubble_tea: 'tea_shop', smoothie: 'tea_shop',
  cafeteria: 'cafeteria', food_hall: 'food_court', concession: 'concession_stand',
};
const DRINK: Partial<Record<Trade, Purpose>> = {
  cocktail_bar: 'cocktail_bar', wine_bar: 'cocktail_bar', taproom: 'taproom', sports_bar: 'sports_bar', nightclub: 'nightclub', gaming_lounge: 'gaming_lounge',
};
const CARE: Partial<Record<Trade, Purpose>> = {
  veterinary: 'vet_exam_room', dental: 'dental_operatory', counseling: 'counseling_room', psychic: 'counseling_room', massage: 'spa_room', spa: 'spa_room',
  tanning: 'tanning_room', tattoo: 'tattoo_studio', donation: 'infusion_room',
};
const LIKELY_SHOPS: Trade[] = ['clothing', 'gifts', 'books', 'convenience', 'electronics', 'flowers', 'hobby'];
const LIKELY_BIG: Trade[] = ['furniture', 'discount', 'clothing', 'books', 'hardware', 'grocery'];
const LIKELY_FOOD: Trade[] = ['pizza', 'latin', 'asian', 'sandwiches', 'burgers', 'mediterranean', 'italian'];

function shop(c: Ctx): Got {
  const own = c.trade && SHOP[c.trade];
  if (c.trade === 'books' && /apparel|clothing/.test(c.name)) return got('clothing_store', 'name', 'clothing');
  if (own && c.trade !== 'retail') return got(own, 'tenant');
  const said = goodsOf(c.text);
  if (said && SHOP[said]) return got(SHOP[said], 'name', said);
  if (any(c, 'jewelry_case')) return got('jewelry_store', 'furnishings', 'jewelry');
  if (any(c, 'clothing_rack')) return got('clothing_store', 'furnishings', 'clothing');
  if (any(c, 'book_display', 'bookshelf')) return got('bookstore', 'furnishings', 'books');
  if (any(c, 'bike_rack')) return got('bike_shop', 'furnishings', 'bikes');
  if (any(c, 'wine_rack')) return got('liquor_store', 'furnishings', 'liquor');
  if (any(c, 'produce_bin')) return got('grocery_store', 'furnishings', 'grocery');
  if (any(c, 'aquarium')) return got('pet_store', 'furnishings', 'pets');
  if (c.raw === 'grocery_floor') return got('grocery_store', 'kind', 'grocery');
  if (/pharmac|drug ?store/.test(c.text) || (!c.t && is(c, 'pharmacy'))) return got('pharmacy', 'kind', 'pharmacy');
  if (!c.t && is(c, 'grocery')) { const tr: Trade = /liquor|spirits/.test(c.host) ? 'liquor' : c.area < 400 ? 'convenience' : 'grocery'; return got(SHOP[tr]!, 'kind', tr); }
  if (!c.t && (c.area < 30 || is(c, 'hotel', 'dorm', 'office'))) return got('convenience_store', 'guess', 'convenience');
  if (!c.t && is(c, 'hospital', 'museum', 'clinic')) return got('gift_shop', 'guess', 'gifts');
  if (c.t || c.has.size > 1) return got('general_store', c.t ? 'tenant' : 'kind', 'retail');
  const host = is(c, 'shop') ? goodsOf(c.host) : undefined;
  if (host && SHOP[host]) return got(SHOP[host], 'name', host);
  const tr = pick(c.area > 250 ? LIKELY_BIG : LIKELY_SHOPS, c.seed);
  return got(SHOP[tr]!, 'guess', tr);
}

function eat(c: Ctx, fallback: 'cafe' | 'restaurant'): Got {
  const sells = c.trade && (EATERIES.has(c.tt) || c.trade === 'catering');
  let tr = sells ? c.trade : undefined, from: From = 'tenant';
  if (!tr) { tr = foodOf(c.text); from = 'name'; }
  if (!tr && fallback === 'cafe' && any(c, 'soft_serve')) { tr = 'ice_cream'; from = 'furnishings'; }
  if (!tr && any(c, 'pizza_oven')) { tr = 'pizza'; from = 'furnishings'; }
  if (!tr && is(c, 'restaurant', 'cafe')) { tr = foodOf(c.host); from = 'name'; }
  if (c.tt === 'bar') return got(any(c, 'bar_counter', 'back_bar') ? DRINK[c.trade!] ?? 'bar' : 'restaurant', 'tenant');
  if (tr && EAT[tr] && !(fallback === 'restaurant' && tr === 'cafe' && c.tt === 'restaurant')) return got(EAT[tr]!, from, tr);
  if (fallback === 'cafe' && c.tt !== 'restaurant') return got('coffee_shop', 'kind', tr ?? 'coffee');
  if (/private (dining|party)|party (room|space)|tatami/.test(c.text)) return got('private_dining', 'name', tr ?? 'restaurant');
  if (quickService(c.t) || tr === 'fast_food' || (!c.t && /takeout|carryout|fast.?food|fast.?casual/.test(c.text))) return got('quick_service', c.t ? 'tenant' : 'name', tr ?? 'fast_food');
  if (tr) return got('restaurant', from, tr);
  return c.has.size > 1 ? got('restaurant', 'kind', 'restaurant') : got('restaurant', 'guess', pick(LIKELY_FOOD, c.seed));
}

function drink(c: Ctx): Got {
  const tr = (c.tt === 'bar' || c.trade === 'gaming_lounge' ? c.trade : undefined) ?? drinkOf(c.text) ?? (is(c, 'bar') ? drinkOf(c.host) : undefined);
  if (tr && DRINK[tr]) return got(DRINK[tr], c.t ? 'tenant' : 'name', tr);
  if (!tr && any(c, 'tap_wall', 'keg')) return got('taproom', 'furnishings', 'taproom');
  if (any(c, 'dj_booth')) return got('nightclub', 'furnishings', 'nightclub');
  return got('bar', c.t ? 'tenant' : 'kind', tr ?? 'bar');
}

function beauty(c: Ctx): Got {
  const tr = (c.tt === 'salon' ? c.trade : undefined) ?? beautyOf(c.text) ?? (is(c, 'salon') ? beautyOf(c.host) : undefined) ?? 'hair';
  const id: Purpose = tr === 'barber' ? 'barbershop' : tr === 'nails' ? 'nail_salon' : CARE[tr] ?? 'hair_salon';
  return got(id, c.t ? 'tenant' : 'kind', tr);
}

function storefront(c: Ctx): Got | undefined {
  if (!c.t || !c.tt) return undefined;
  const by = (id: Purpose) => got(id, 'tenant');
  switch (c.trade) {
    case 'escape_room': return by('escape_room');
    case 'bowling': return by('bowling_alley');
    case 'music_venue': if (c.tt === 'event') return by('concert_hall'); break;
    case 'photo_studio': return by('photo_studio');
    case 'childcare': return by('preschool');
    case 'tutoring': return by('training_room');
    case 'music_school': return by('practice_room');
    case 'pottery': return by('ceramics_studio');
    case 'tailoring': return by('sewing_room');
    case 'repair': return by('repair_shop');
    case 'psychic': return by('counseling_room');
    case 'catering': return by('commercial_kitchen');
    case 'physical_therapy': return by(c.area > 50 ? 'therapy_gym' : 'exam_room');
    case 'yoga': case 'group_fitness': return by('exercise_studio');
    case 'climbing': return by('climbing_gym');
    case 'martial_arts': return by('mat_room');
  }
  switch (c.tt) {
    case 'restaurant': return eat(c, 'restaurant');
    case 'cafe': return eat(c, 'cafe');
    case 'bar': return drink(c);
    case 'shop': case 'grocery': case 'pharmacy': return shop(c);
    case 'salon': return beauty(c);
    case 'clinic': case 'hospital': case 'veterinary': return by(CARE[c.trade!] ?? 'exam_room');
    case 'bank': return by('bank_hall');
    case 'gym': return by('fitness_center');
    case 'laundry': return by('laundromat');
    case 'auto': return by('auto_bay');
    case 'workshop': return by('workshop');
    case 'warehouse': return by('warehouse');
    case 'theater': return by('theater');
    case 'museum': return by('museum_exhibit');
    case 'event': return by('banquet_hall');
    case 'post_office': case 'transit': return by('service_counter');
    case 'school': return by('classroom');
    case 'arts': return by('art_studio');
    case 'funeral': return by('chapel');
    case 'research': return by('research_lab');
    case 'office': return by(officeFor(c.area));
    default: return undefined;
  }
}

const officeFor = (a: number): Purpose => (a < 32 ? 'private_office' : a < 70 ? 'shared_office' : 'open_office');


const OUTSIDE = /^(outdoor|open-air|open air)\b|\b(outdoor|open-air|rooftop|roof) (patio|terrace|seating|lounge|deck|dining|amenity|brick|courtyard|enclosed|community|communal|landscaped|therapeutic|garden)|\bpatio\b|courtyard/;

const NAMED: [RegExp, Purpose][] = [
  [/lactation|mother'?s room|nursing mothers|wellness room/, 'wellness_room'],
  [/pet (wash|spa|grooming)|dog wash/, 'pet_wash'],
  [/sauna|steam room/, 'sauna'],
  [/tanning/, 'tanning_room'],
  [/ablution|wudu/, 'washing_room'],
  [/holding cell|\bjail\b|detention/, 'holding_cell'],
  [/interview room|interrogation/, 'interview_room'],
  [/control (room|booth)|master control|projection (booth|room)|sound (room|booth)|dispatch/, 'control_room'],
  [/dark ?room|enlarger/, 'darkroom'],
  [/tea ceremony|(formal|semiformal|informal) tea room/, 'tea_room'],
  [/smudg|meditation|reflection room|prayer/, 'prayer_room'],
  [/belfry|bell tower/, 'belfry'],
  [/chancel/, 'sanctuary'],
  [/choir|orchestra pit/, 'rehearsal_room'],
  [/floral|craft|hobby/, 'craft_room'],
  [/nursery|infant|toddler/, 'nursery'],
  [/bicycle|\bbikes?\b/, 'bike_room'],
  [/parking|covered drive|porte.?cochere/, 'parking'],
  [/bridges?\b|catwalk|walkway/, 'walkway'],
  [/hallway|corridor|stair hall/, 'corridor'],
  [/teller/, 'bank_hall'],
  [/stores counter|service counter/, 'service_counter'],
  [/teaching studio|recording online|video studio|photo/, 'photo_studio'],
  [/training room|observation space|briefing/, 'training_room'],
  [/auditorium|cinema/, 'cinema'],
  [/restaurant/, 'restaurant'],
  [/\blab\b|laboratory|astronomy/, 'research_lab'],
  [/equipment wash|service rooms?|support space|backstage|storage|coat/, 'storeroom'],
  [/used by the .* group|research space|office/, 'shared_office'],
];

const SPORTS: Record<Sport, Purpose> = {
  pool: 'pool', deck: 'pool', empty: 'storeroom', climbing: 'climbing_gym', rink: 'ice_rink', cycle: 'cardio_room', cardio: 'cardio_room', mats: 'mat_room',
  yoga: 'exercise_studio', dance: 'dance_studio', track: 'running_track', tennis: 'court', volleyball: 'court', badminton: 'court', pickleball: 'court',
  racquetball: 'court', squash: 'court', football: 'indoor_field', soccer: 'indoor_field', baseball: 'indoor_field', turf: 'indoor_field',
  golf: 'golf_studio', hitting: 'golf_studio', livestock: 'riding_arena', strength: 'weight_room', therapy: 'therapy_gym',
};

function listed(c: Ctx): Purpose | undefined {
  if (any(c, 'animal_cage')) return 'kennel';
  if (any(c, 'animal_stall')) return 'stable';
  if (any(c, 'parking_stall')) return 'parking';
  if (any(c, 'fire_engine')) return 'apparatus_bay';
  if (any(c, 'car_lift')) return 'auto_bay';
  if (any(c, 'crib')) return 'nursery';
  if (any(c, 'sauna')) return 'sauna';
  if (any(c, 'bike_rack')) return 'bike_room';
  if (any(c, 'teller_counter')) return 'bank_hall';
  if (any(c, 'mixing_console')) return 'control_room';
  if (any(c, 'dental_chair')) return 'dental_operatory';
  if (any(c, 'exam_table')) return 'exam_room';
  if (any(c, 'massage_table')) return 'spa_room';
  if (any(c, 'salon_chair')) return 'hair_salon';
  if (any(c, 'pew', 'altar')) return 'sanctuary';
  if (any(c, 'theater_seat')) return 'theater';
  if (any(c, 'twin_bed', 'bunk_bed')) return c.area > 60 ? 'bunk_room' : 'dorm_room';
  if (any(c, 'bed')) return 'bedroom';
  if (any(c, ...GAMES)) return 'game_room';
  if (any(c, 'bar_counter', 'back_bar')) return 'cocktail_lounge';
  if (any(c, 'yoga_mat')) return 'exercise_studio';
  if (any(c, 'treadmill', 'weight_machine', 'dumbbell_rack', 'squat_rack')) return 'fitness_center';
  if (any(c, 'piano', 'grand_piano', 'music_stand', 'drum_kit')) return c.area > 50 ? 'rehearsal_room' : 'practice_room';
  if (any(c, 'easel')) return 'art_studio';
  if (any(c, 'lab_bench', 'fume_hood')) return 'research_lab';
  if (any(c, 'workbench')) return 'workshop';
  if (any(c, 'conference_table')) return 'meeting_room';
  if (any(c, ...DESKS)) return 'classroom';
  if (any(c, 'computer_workstation')) return c.area > 30 ? 'computer_lab' : 'private_office';
  if (any(c, 'study_table')) return 'study_room';
  if (any(c, 'washer', 'dryer')) return 'laundry_room';
  if (any(c, ...SOFT)) return 'lounge';
  if (any(c, ...TABLES)) return c.area > 100 ? 'community_hall' : 'communal_dining';
  if (any(c, 'desk')) return officeFor(c.area);
  if (any(c, 'service_counter')) return 'service_counter';
  return undefined;
}

function likely(c: Ctx): Purpose[] {
  const a = c.area, small = a < 12, mid = a < 45, big = a < 130;
  if (a < 5) return ['storeroom'];
  switch (c.type) {
    case 'house': return small ? ['closet', 'home_study'] : mid ? ['home_study', 'bedroom', 'home_dining'] : ['living_room'];
    case 'dorm': return small ? ['storeroom', 'study_room'] : a < 24 ? ['study_room', 'dorm_room', 'quiet_room'] : mid ? ['lounge', 'study_lounge', 'game_room'] : big ? ['lounge', 'game_room', 'study_lounge'] : ['community_hall', 'clubroom'];
    case 'greek': return small ? ['closet'] : a < 24 ? ['home_study', 'bedroom'] : mid ? ['parlor', 'home_study', 'game_room'] : ['clubroom', 'party_room'];
    case 'apartments': case 'mixed_use':
      if (small) return ['storeroom', 'mailroom'];
      if (c.type === 'mixed_use' && c.level === 0 && a >= 30) return ['general_store', 'coffee_shop'];
      return mid ? ['study_room', 'business_center', 'lounge'] : big ? ['clubroom', 'game_room', 'fitness_center'] : ['clubroom', 'community_hall'];
    case 'hotel': return small ? ['storeroom'] : mid ? ['business_center', 'meeting_room'] : big ? ['meeting_room', 'fitness_center'] : ['banquet_hall'];
    case 'shelter': return small ? ['storeroom'] : mid ? ['counseling_room', 'lounge'] : ['communal_dining', 'lounge'];
    case 'academic': case 'union': return small ? ['storeroom', 'private_office'] : a < 28 ? ['private_office', 'study_room'] : mid ? ['meeting_room', 'study_lounge', 'classroom'] : big ? ['classroom', 'study_lounge', 'computer_lab'] : ['study_lounge', 'assembly_hall'];
    case 'school': return small ? ['storeroom'] : a < 28 ? ['private_office', 'meeting_room'] : ['classroom', 'craft_room'];
    case 'research': return small ? ['storeroom', 'private_office'] : a < 24 ? ['private_office', 'meeting_room'] : big ? ['research_lab', 'shared_office', 'meeting_room'] : ['open_office', 'engineering_bay'];
    case 'library': return small ? ['storeroom'] : mid ? ['study_room', 'meeting_room'] : ['reading_room', 'study_lounge'];
    case 'arts': return small ? ['practice_room', 'storeroom'] : mid ? ['practice_room', 'art_studio'] : ['art_studio', 'rehearsal_room'];
    case 'worship': return small ? ['storeroom'] : a < 28 ? ['private_office', 'prayer_room'] : mid ? ['church_classroom', 'parlor'] : ['community_hall', 'church_classroom'];
    case 'community': return small ? ['storeroom'] : a < 24 ? ['private_office'] : mid ? ['meeting_room', 'lounge'] : ['community_hall', 'craft_room'];
    case 'museum': return small ? ['storeroom'] : mid ? ['gallery', 'private_office'] : ['museum_exhibit'];
    case 'theater': return small ? ['storeroom'] : mid ? ['dressing_room', 'private_office'] : big ? ['rehearsal_room'] : ['theater'];
    case 'event': return small ? ['storeroom'] : mid ? ['dressing_room', 'meeting_room'] : ['banquet_hall', 'reception_hall'];
    case 'funeral': return mid ? ['parlor'] : ['chapel'];
    case 'gym': case 'arena': return small ? ['equipment_room'] : a < 28 ? ['private_office'] : mid ? ['exercise_studio', 'meeting_room'] : big ? ['exercise_studio', 'weight_room'] : ['fitness_center', 'gymnasium'];
    case 'stadium': return small ? ['storeroom'] : mid ? ['equipment_room', 'private_office'] : ['vip_suite', 'training_room'];
    case 'clinic': case 'hospital': return small ? ['storeroom'] : a < 30 ? ['exam_room', 'private_office'] : mid ? ['exam_room', 'break_room'] : ['open_office', 'waiting_room'];
    case 'veterinary': return small ? ['storeroom'] : mid ? ['vet_exam_room', 'kennel'] : ['kennel', 'open_office'];
    case 'restaurant': case 'cafe': case 'bar': case 'dining_hall':
      if (a < 24) return small ? ['stockroom'] : ['private_office', 'break_room'];
      if (c.level > 0 && (c.type === 'cafe' || quickService(c.t))) return [officeFor(a), 'meeting_room', 'stockroom'];
      return mid ? ['private_dining', 'break_room'] : c.level > 0 ? ['banquet_hall', 'private_dining'] : [c.type === 'bar' ? 'bar' : c.type === 'cafe' ? 'coffee_shop' : c.type === 'dining_hall' ? 'cafeteria' : 'restaurant'];
    case 'shop': case 'grocery': case 'pharmacy': case 'strip': case 'salon': case 'laundry':
      return a < 20 ? ['stockroom', 'private_office'] : c.level > 0 ? [officeFor(a), 'meeting_room'] : a < 40 || c.t ? ['break_room', 'stockroom'] : [c.type === 'salon' ? 'hair_salon' : c.type === 'laundry' ? 'laundromat' : 'general_store'];
    case 'auto': return mid ? ['private_office', 'stockroom'] : ['auto_bay'];
    case 'workshop': return a < 24 ? ['private_office', 'storeroom'] : ['workshop'];
    case 'warehouse': return a < 24 ? ['private_office', 'storeroom'] : big ? ['storeroom'] : ['warehouse'];
    case 'utility': return ['mechanical_room'];
    case 'barn': return a < 24 ? ['storeroom'] : ['barn_storage', 'stable'];
    case 'greenhouse': return a < 24 ? ['storeroom'] : ['greenhouse'];
    case 'drill': return ['drill_room'];
    case 'parking': return mid ? ['private_office'] : ['parking'];
    case 'fire_station': return small ? ['equipment_room'] : mid ? ['bunk_room', 'private_office'] : ['lounge', 'training_room'];
    default: return small ? ['storeroom', 'private_office'] : a < 30 ? ['private_office', 'meeting_room'] : mid ? ['meeting_room', 'shared_office', 'break_room'] : big ? ['open_office', 'boardroom'] : ['open_office'];
  }
}

function guess(c: Ctx, taken: Set<Purpose>): Got {
  const own = c.area >= 20 && c.level === 0 && storefront(c);
  if (own && !taken.has(own.id)) return own;
  const list = likely(c), id = list.find((p) => !taken.has(p)) ?? list[0];
  if (id === 'general_store') return { ...shop(c), from: 'guess' };
  if (id === 'restaurant') return { ...eat(c, 'restaurant'), from: 'guess' };
  if (id === 'coffee_shop') return { ...eat(c, 'cafe'), from: 'guess' };
  return got(id, 'guess');
}

function undescribed(c: Ctx): Got | undefined {
  const use = low(c.r.src.use);
  if (is(c, 'drill') || /burn room|live-fire|hose.?advance|rescue (bay|deck|drill)/.test(c.said)) return got(/hallway|stair hall|landing/.test(c.name) ? 'corridor' : 'drill_room', 'name');
  const sport = sportOf(c.r.src, c.kind);
  if (sport) return got(SPORTS[sport], 'name');
  if (/light well/.test(c.said)) return got('light_well', 'name');
  if (any(c, 'animal_cage')) return got('kennel', 'furnishings');
  if (any(c, 'parking_stall')) return got('parking', 'furnishings');
  if (OUTSIDE.test(use) || OUTSIDE.test(c.name) || /\b(terrace|porch)\b/.test(c.name)) return got('terrace', 'name');
  if (is(c, 'barn')) return got(/tool|shop/.test(c.said) ? 'workshop' : /silo|storage|tool|shop|milk/.test(c.said) ? 'barn_storage' : 'stable', 'kind');
  if (/\bshell\b|vacant open floor|empty open floor/.test(c.said) && (c.S.group === 'work' || is(c, 'research'))) return got(officeFor(c.area), 'name');
  if (/under conversion/.test(c.said)) return got(c.area > 120 ? 'clubroom' : 'open_plan_living', 'guess');
  if (/(commercial|retail) (unit|space|suite)|storefront|on-site retail/.test(c.said)) return storefront(c) ?? shop(c);
  if (MULTI.test(c.text)) return flexible(c);
  for (const [re, id] of NAMED) {
    if (!re.test(c.text) && !(c.vague === 'closed' && re.test(c.said))) continue;
    if (id === 'restaurant') return eat(c, 'restaurant');
    if (id === 'shared_office') return got(officeFor(c.area), 'name');
    if (id === 'storeroom' && c.area > 150) return got('warehouse', 'name');
    return got(id, 'name');
  }
  const l = listed(c);
  return l && got(l, 'furnishings');
}


function flexible(c: Ctx): Got {
  const a = c.area, text = c.text;
  const by = (id: Purpose) => got(id, 'furnishings');
  if (/play ?room|story/.test(text) || any(c, 'play_structure', 'toy_shelf')) return got('preschool', 'name');
  if (any(c, 'drum_kit') || /live music|concert|performance room/.test(text) || c.trade === 'music_venue') return got('concert_hall', 'name');
  if (EATERIES.has(c.tt) || is(c, 'restaurant', 'bar', 'cafe')) return got(a < 120 ? 'private_dining' : 'banquet_hall', 'kind');
  if (is(c, 'worship') || /fellowship/.test(text)) return got(a < 60 ? 'church_classroom' : 'community_hall', 'kind');
  if (/team (meeting|meals|dining)|dining room/.test(text)) return got('communal_dining', 'name');
  if (any(c, 'yoga_mat') && !any(c, ...TABLES, 'study_table')) return by('exercise_studio');
  if (/banquet|wedding|gala|ballroom/.test(text) || c.raw === 'ballroom') return got('banquet_hall', 'name');
  if (/conference cent/.test(text)) return got('assembly_hall', 'name');
  if (any(c, 'banquet_table')) return by(a < 60 ? 'private_dining' : is(c, 'apartments', 'community', 'library') ? 'community_hall' : 'banquet_hall');
  if (is(c, 'community') && /parties|dinners|after-school/.test(text)) return got('community_hall', 'name');
  if (any(c, 'high_top_table', 'bar_counter')) return by(a < 80 ? 'cocktail_lounge' : 'reception_hall');
  if (/training|conference|presentation|lecture|seminar|program room|meeting/.test(text)) return got(a < 60 ? 'meeting_room' : a < 110 ? 'training_room' : 'assembly_hall', 'name');
  if (any(c, 'lectern') || (any(c, 'projection_screen') && any(c, 'chair') && !any(c, ...TABLES))) return by('assembly_hall');
  if (/reception|hosting/.test(text)) return got('reception_hall', 'name');
  if (/gallery|exhibit/.test(text)) return got('gallery', 'name');
  if (any(c, 'stage_platform', 'stage')) return by('assembly_hall');
  if (any(c, ...GAMES)) return by(a > 70 ? 'clubroom' : 'game_room');
  if (any(c, 'folding_table')) return by('community_hall');
  switch (c.type) {
    case 'apartments': case 'mixed_use': case 'dorm': case 'greek': case 'house': return got(a < 40 ? 'lounge' : a < 160 ? 'clubroom' : 'community_hall', 'guess');
    case 'hotel': case 'event': return got(a < 60 ? 'meeting_room' : 'banquet_hall', 'guess');
    case 'gym': case 'arena': return got(c.kind === 'ballroom' ? 'community_hall' : a < 300 ? 'exercise_studio' : 'gymnasium', 'guess');
    case 'stadium': return got('assembly_hall', 'guess');
    case 'academic': case 'research': case 'library': case 'office': case 'government': case 'hospital': case 'clinic':
      return got(a < 60 ? 'meeting_room' : a < 120 ? 'training_room' : 'reception_hall', 'guess');
    case 'theater': case 'arts': return got('rehearsal_room', 'guess');
    default: return got(a < 50 ? 'meeting_room' : 'community_hall', 'guess');
  }
}


function care(c: Ctx): Got {
  const text = c.text, vet = is(c, 'veterinary') || c.trade === 'veterinary';
  if (any(c, 'animal_cage')) return got('kennel', 'furnishings');
  if (any(c, 'animal_stall')) return got('stable', 'furnishings');
  if (any(c, 'dental_chair') && !vet) return got('dental_operatory', 'furnishings', 'dental');
  if (c.raw === 'patient_room') return got(vet ? 'kennel' : 'patient_room', 'kind');
  if (/operating|surgery|surgical/.test(text) && !/recovery/.test(text)) return got('operating_room', 'name');
  if ((any(c, 'imaging_scanner') && !any(c, 'exam_table', 'hospital_bed')) || /\b(imaging|radiology|x-ray|mri|ct|mammograph\w*|ultrasound)\b/.test(c.name || text)) return got('imaging_room', 'name');
  if (/recovery|infusion|dialysis|donat|donor|chemotherapy/.test(text)) return got(/recovery/.test(text) && !vet ? 'patient_room' : vet ? 'vet_exam_room' : 'infusion_room', 'name');
  if (vet) return got('vet_exam_room', 'kind', 'veterinary');
  if (/therapy gym|sports medicine|athletic training/.test(text) || (c.trade === 'physical_therapy' && c.area > 50)) return got('therapy_gym', 'name', 'physical_therapy');
  const said = careOf(text) ?? (/therapy office|therapist/.test(text) ? 'counseling' : /facial|waxing|\bspa\b/.test(text) ? 'spa' : beautyOf(text));
  if (said && CARE[said] && !(said === 'donation' && c.raw === 'exam_room')) return got(CARE[said], 'name', said);
  if (c.trade && CARE[c.trade] && !(c.trade === 'donation' && c.area < 40) && c.tt !== 'hospital') return got(CARE[c.trade]!, 'tenant');
  if (any(c, 'sofa') && any(c, 'armchair') && !any(c, 'exam_table')) return got('counseling_room', 'furnishings', 'counseling');
  if (any(c, 'massage_table')) return got('spa_room', 'furnishings', c.trade ?? 'massage');
  if (!c.t && is(c, 'clinic')) { const h = careOf(c.host); if (h && CARE[h] && h !== 'donation') return got(CARE[h], 'name', h); }
  if (!c.t && is(c, 'salon')) return got('spa_room', 'kind', 'spa');
  return got('exam_room', 'kind', said ?? c.trade ?? 'medical');
}

function studio(c: Ctx): Got {
  const text = c.text, n = (id: Purpose) => got(id, 'name'), f = (id: Purpose) => got(id, 'furnishings');
  if (any(c, 'massage_table')) return f('spa_room');
  if (/dark ?room/.test(text)) return n('darkroom');
  if (/control (room|booth)/.test(text)) return n('control_room');
  if (any(c, 'pottery_wheel', 'kiln') || /ceramic|pottery|potter|throwing/.test(text)) return n('ceramics_studio');
  if (any(c, 'sewing_machine') || /textile|sewing|fiber|fashion/.test(text)) return n('sewing_room');
  if (any(c, 'printing_press') || /printmak|print studio|screenprint|letterpress|conservation/.test(text)) return n('print_studio');
  if (any(c, 'camera', 'green_screen') || /photo|film|video|television|broadcast|shooting|tv studio/.test(text) || c.trade === 'photo_studio') return n('photo_studio');
  if (any(c, 'mixing_console', 'microphone', 'dj_booth') || /record|radio|audio|podcast|composition|\bdj\b|on-air/.test(text)) return n('recording_studio');
  if (any(c, 'piano', 'grand_piano', 'music_stand', 'drum_kit') || /music|voice|piano|percussion/.test(text)) return n(c.area > 70 ? 'rehearsal_room' : 'practice_room');
  if (/\bdance\b/.test(text)) return n('dance_studio');
  if (/yoga|pilates|fitness/.test(text)) return n('exercise_studio');
  if (any(c, 'drafting_table') || /architect|design|capstone|project studio/.test(text)) return n('design_studio');
  if (/craft|hobby|floral|calligraph/.test(text)) return n('craft_room');
  if (any(c, 'easel') || /\bart\b|artist|paint|drawing|sculpt/.test(text)) return n('art_studio');
  if (/music|band/.test(c.host)) return got(c.area > 70 ? 'rehearsal_room' : 'practice_room', 'guess');
  if (/\bfm\b|radio/.test(c.host)) return got('recording_studio', 'guess');
  if (/architect/.test(c.host)) return got('design_studio', 'guess');
  if (/potter/.test(c.host)) return got('ceramics_studio', 'guess');
  if (any(c, 'computer_workstation')) return f('design_studio');
  if (is(c, 'research')) return got('design_studio', 'guess');
  return got(c.S.group === 'homes' || is(c, 'community', 'school', 'worship') ? 'craft_room' : 'art_studio', 'kind');
}

function store(c: Ctx): Got {
  const text = c.text, n = (id: Purpose) => got(id, 'name');
  if (c.raw === 'fitting_room') return got('fitting_room', 'kind');
  if (c.raw === 'loading_dock') return got('loading_dock', 'kind');
  if (/\bbikes?\b|bicycle/.test(text) || any(c, 'bike_rack')) return n('bike_room');
  if (/\b(trash|refuse|garbage|recycling|waste)\b/.test(text) || any(c, 'trash_bin')) return n('trash_room');
  if (/janitor|custodial|housekeeping/.test(text)) return n('janitor_closet');
  if (/freezer|cold (room|storage)|walk-in|cooler/.test(text)) return n('cold_storage');
  if (/\bvault\b|evidence|armory/.test(text) || any(c, 'vault_door')) return n('vault');
  if (/\b(records?|files?|filing)\b|archive/.test(text)) return n('records_room');
  if (/\bmail|package|parcel/.test(text) || any(c, 'mailboxes', 'package_locker')) return n('mailroom');
  if (/\b(feed|hay|tack)\b/.test(text) || any(c, 'hay_bale')) return n('barn_storage');
  if (/loading|receiving|shipping/.test(text) && c.area > 60) return n('loading_dock');
  if (c.raw === 'stockroom') return got('stockroom', 'kind');
  if (c.area > 250 || any(c, 'pallet_rack')) return got('warehouse', 'kind');
  if (/equipment|gear/.test(text) || is(c, 'gym', 'arena', 'stadium', 'fire_station')) return n('equipment_room');
  if (c.area < 20 && (c.r.src.unit || is(c, 'house') || /\bcloset\b|pantry/.test(text))) return got('closet', 'kind');
  if (c.S.group === 'shops' || (c.tt && c.tt !== 'apartments' && c.tt !== 'office' && c.tt !== 'research')) return got('stockroom', 'kind');
  return got('storeroom', 'kind');
}

function meals(c: Ctx): Got {
  const text = c.text;
  if (c.raw === 'food_court') return got('food_court', 'kind');
  if (EATERIES.has(c.tt)) return eat(c, c.tt === 'cafe' ? 'cafe' : 'restaurant');
  if (c.kind === 'restaurant' || is(c, 'restaurant')) return eat(c, 'restaurant');
  if (c.kind === 'cafe' || is(c, 'cafe')) return eat(c, 'cafe');
  if (is(c, 'bar')) return any(c, 'bar_counter') || !any(c, 'booth_seating', 'dining_table') ? drink(c) : got('restaurant', 'kind');
  if (!/restaurant/.test(text) && /cafeteria|breakfast|buffet/.test(text)) return got('cafeteria', 'name');
  if (!c.t && c.raw !== 'dining_hall' && (/restaurant|eatery|bistro|grill|pizz|sushi|commercial tenant/.test(text) || (is(c, 'mixed_use', 'shop', 'strip', 'grocery') && c.level === 0 && !/resident|community|common/.test(text)))) return eat(c, 'restaurant');
  if ((any(c, ...SERVES) && !is(c, 'greek', 'house')) || (c.raw === 'dining_hall' && !is(c, 'greek', 'house'))) return got('cafeteria', 'kind');
  if (is(c, 'school', 'hospital', 'dining_hall', 'union') && c.area > 80) return got('cafeteria', 'kind');
  if (/private dining/.test(text)) return got(c.area < 40 ? 'home_dining' : 'private_dining', 'name');
  return got(c.area < 30 || (is(c, 'house') && c.area < 45) ? 'home_dining' : 'communal_dining', 'kind');
}

function lounge(c: Ctx): Got {
  const text = c.text, use = low(c.r.src.use);
  if ((OUTSIDE.test(use) || /\bpatio\b|rooftop|roof deck|terrace$/.test(c.name)) && !any(c, 'hot_tub')) return got('terrace', 'name');
  if (/green room|dressing|getting-ready|bridal/.test(text)) return got('dressing_room', 'name');
  if (c.raw === 'suite') {
    if (any(c, ...BEDS)) return got(is(c, 'hotel') ? 'hotel_room' : 'bedroom', 'furnishings');
    return got(is(c, 'stadium', 'arena', 'gym') ? 'vip_suite' : 'lounge', 'kind');
  }
  if (/screen|cinema|movie|theat|media room/.test(c.name || text)) return got('screening_room', 'name');
  if (/quiet|tranquil|reflect|respite|meditat/.test(text)) return got('quiet_room', 'name');
  if (/lactation|mother'?s|wellness room/.test(text)) return got('wellness_room', 'name');
  if (/karaoke/.test(text)) return got('party_room', 'name');
  if (/break ?room|staff lounge|lunch ?room/.test(text) && c.area < 60) return got('break_room', 'name');
  if (any(c, 'bar_counter', 'back_bar') || /cocktail/.test(text)) return got('cocktail_lounge', 'furnishings');
  if (/waiting/.test(c.name)) return got('waiting_room', 'name');
  if (MULTI.test(text) || /meeting room|fellowship/.test(text)) return any(c, ...SOFT) && !any(c, ...TABLES, ...GAMES, 'high_top_table') ? got('lounge', 'furnishings') : flexible(c);
  if (any(c, ...GAMES)) return got(any(c, ...SOFT) && c.area > 60 ? 'clubroom' : 'game_room', 'furnishings');
  if (any(c, ...TABLES) && !any(c, ...SOFT)) return got(c.area > 100 ? 'community_hall' : 'communal_dining', 'furnishings');
  if (any(c, 'study_table', 'study_carrel') && !any(c, ...SOFT)) return got('study_lounge', 'furnishings');
  if (/club ?room|clubhouse/.test(text)) return got('clubroom', 'name');
  if (/parlou?r|sitting room|\bden\b|living room|solarium/.test(text) && c.area < 150) return got('parlor', 'name');
  if (is(c, 'house', 'greek') && c.area < 150) return got('parlor', 'kind');
  return got(c.area > 140 && c.S.group === 'homes' ? 'clubroom' : 'lounge', 'kind');
}

function play(c: Ctx): Got {
  const text = c.text;
  if (c.raw === 'bowling_alley' || any(c, 'bowling_lane')) return got('bowling_alley', 'kind');
  if (/escape room/.test(text) || c.trade === 'escape_room') return got('escape_room', 'name');
  if (/video gaming|gaming (lounge|terminal|area)|slot|casino/.test(text) || c.trade === 'gaming_lounge') return got('gaming_lounge', 'name');
  if (/card game|board game|tabletop|chess/.test(text)) return got('tabletop_room', 'name');
  if (/party|social room/.test(text) || (any(c, 'bar_counter') && is(c, 'greek', 'house'))) return got('party_room', 'name');
  if (/arcade/.test(text) || (any(c, 'arcade_cabinet') && !any(c, 'pool_table', 'ping_pong_table'))) return got('arcade', 'name');
  return got('game_room', 'kind');
}

function teach(c: Ctx): Got {
  const text = c.text, desks = any(c, ...DESKS);
  if (/council chamber|courtroom/.test(text)) return got('chamber', 'name');
  if (/infant|toddler/.test(text) || (any(c, 'crib') && !desks)) return got('nursery', 'name');
  if (!desks && (c.trade === 'childcare' || /preschool|pre-k|day ?care|child ?care|kindergarten/.test(text) || (any(c, 'toy_shelf') && !/practicum/.test(text)))) return got('preschool', 'name');
  if (any(c, 'computer_workstation') && !desks && !any(c, 'study_table')) return got('computer_lab', 'furnishings');
  if (!desks && (is(c, 'worship') || /sunday school/.test(text)) && !c.t) return got('church_classroom', 'kind');
  if (c.trade === 'tutoring' || (!desks && (/training|briefing|professional development|continuing education/.test(c.name || text) || ADULTS.includes(c.type)))) return got('training_room', 'name');
  if (any(c, 'fixed_lecture_seat') && c.area > 120) return got('lecture_hall', 'furnishings');
  return got('classroom', 'kind');
}

function meet(c: Ctx): Got {
  const text = c.text;
  if (/courtroom|council chamber|moot court|trials, oral arguments/.test(text)) return got('chamber', 'name');
  if (/interview/.test(c.name || text)) return got('interview_room', 'name');
  if (c.raw === 'study_room' || /^study\b|\bstudy room/.test(c.name)) {
    if (!c.t && (is(c, 'house') || (is(c, 'greek') && c.area < 30))) return got('home_study', 'kind');
    return got(c.area > 60 ? 'study_lounge' : 'study_room', 'kind');
  }
  if (/training|briefing/.test(c.name || text) && !any(c, 'conference_table')) return got('training_room', 'name');
  if (c.raw === 'seminar_room') return got(c.area > 110 ? 'training_room' : 'seminar_room', 'kind');
  if (/discussion section/.test(text)) return got('seminar_room', 'name');
  if (is(c, 'house') && !c.t && c.gen) return got('home_study', 'kind');
  return got(c.area > 60 || /board ?room/.test(text) ? 'boardroom' : 'meeting_room', 'kind');
}

function work(c: Ctx): Got {
  const text = c.text;
  if (c.raw === 'press_box') return got('press_box', 'kind');
  if (c.raw === 'leasing_office' || /leasing/.test(c.name || text)) return got('leasing_office', 'kind');
  if (/business cent/.test(text)) return got('business_center', 'name');
  if (/control room|dispatch cent/.test(text)) return got('control_room', 'name');
  if (c.gen && c.t && c.r.src.name === c.t.name && c.tt !== 'office') { const s = storefront(c); if (s) return s; }
  if (((c.trade === 'counseling' && c.tt === 'clinic') || /^(counseling|therapy) (office|room)|therapy office/.test(text)) && c.area < 45) return got('counseling_room', 'name', 'counseling');
  if (/reception|front desk/.test(c.name) && c.area < 80) return got('reception', 'name');
  if (c.kind === 'office') return got(c.area > 110 ? 'open_office' : officeFor(c.area), 'kind');
  if (c.area < 28) return got('private_office', 'kind');
  if (c.raw === 'admin_suite' && c.area < 150) return got('front_office', 'kind');
  return got(c.area < 50 ? 'shared_office' : 'open_office', 'kind');
}

function bench(c: Ctx): Got {
  const text = c.text;
  if (any(c, 'cleanroom_bench') || /clean ?room/.test(text)) return got('cleanroom', 'name');
  if ((any(c, 'animal_cage') && !any(c, 'lab_bench')) || /vivarium|animal (housing|holding|facility)/.test(text)) return got('kennel', 'name');
  if (any(c, 'computer_workstation') && !any(c, ...BENCH, 'imaging_scanner', '3d_printer') && !/microscop|\b[st]em\b|ion beam|imaging/.test(text)) return got(c.raw === 'teaching_lab' ? 'computer_lab' : 'open_office', 'furnishings');
  if (any(c, 'exam_table') && !any(c, 'lab_bench') && !/anatomy/.test(text)) return got('exam_room', 'furnishings');
  if (c.area < 10) return got('storeroom', 'kind');
  return got(c.raw === 'teaching_lab' ? 'teaching_lab' : 'research_lab', 'kind');
}

function make(c: Ctx): Got {
  const text = c.text;
  switch (c.raw) {
    case 'apparatus_bay': return got('apparatus_bay', 'kind');
    case 'service_bay': return got('auto_bay', 'kind');
    case 'greenhouse': return got('greenhouse', 'kind');
    case 'high_bay_lab': return got('engineering_bay', 'kind');
    case 'makerspace': return got('makerspace', 'kind');
    case 'barn_floor': return got(!any(c, 'animal_stall') && (/storage|loft|hay|equipment|shed/.test(text) || any(c, 'tractor', 'pallet')) ? 'barn_storage' : 'stable', 'kind');
  }
  if (any(c, 'fire_engine')) return got('apparatus_bay', 'furnishings');
  if (any(c, 'car_lift')) return got('auto_bay', 'furnishings');
  if (/mail|postal|carrier/.test(text) || (is(c, 'post_office') && !c.t)) return got('mail_sorting', 'name');
  if (c.raw === 'warehouse_floor') return got('warehouse', 'kind');
  if (c.gen) {
    if (c.t) { const s = storefront(c); if (s) return s; }
    else if (is(c, 'fire_station')) return got('apparatus_bay', 'guess');
    else if (is(c, 'greenhouse')) return got('greenhouse', 'guess');
    else if (is(c, 'barn')) return got('stable', 'guess');
    else if (is(c, 'utility')) return got('mechanical_room', 'guess');
    else if (is(c, 'warehouse')) return got('warehouse', 'guess');
  }
  if (is(c, 'auto') || c.tt === 'auto') return got('auto_bay', 'kind');
  if (/dark ?room/.test(text)) return got('darkroom', 'name');
  if (any(c, 'sewing_machine') || /sewing|alteration|costume|tailor/.test(text)) return got('sewing_room', 'name');
  if (any(c, 'printing_press') || /print|bindery|conservation/.test(text)) return got('print_studio', 'name');
  if (any(c, 'kiln', 'pottery_wheel')) return got('ceramics_studio', 'furnishings');
  if (/maker|fab ?lab|digifab|prototyp/.test(text) || any(c, '3d_printer')) return got('makerspace', 'name');
  if (/repair/.test(text) || c.trade === 'repair') return got('repair_shop', 'name');
  return got('workshop', 'kind');
}

function cook(c: Ctx): Got {
  const text = c.text;
  if (c.raw === 'break_room' || /break ?room|kitchenette|coffee (bar|station)|staff/.test(text)) return got('break_room', 'kind');
  if (c.raw === 'home_kitchen') return got('home_kitchen', 'kind');
  if (c.raw === 'kitchen_pro' || EATERIES.has(c.tt) || /commercial|catering|production|commissary|prep|bakery|test kitchen/.test(text) || any(c, 'pizza_oven')) return got('commercial_kitchen', 'kind');
  if (is(c, 'house') || c.r.src.unit) return got('home_kitchen', 'kind');
  if (/resident|community|common|shared|student|floor kitchen/.test(text)) return got('shared_kitchen', 'name');
  if (any(c, 'prep_table')) return got('commercial_kitchen', 'furnishings');
  if (is(c, 'restaurant', 'cafe', 'bar', 'dining_hall', 'grocery', 'event', 'hotel', 'hospital', 'school', 'stadium', 'arena')) return got('commercial_kitchen', 'kind');
  if (is(c, 'mixed_use', 'shop', 'strip') && c.level === 0) return got('commercial_kitchen', 'kind');
  if (is(c, 'office', 'academic', 'research', 'library', 'government', 'police', 'clinic', 'bank', 'workshop', 'warehouse', 'gym', 'arts')) return got(c.area > 80 ? 'commercial_kitchen' : 'break_room', 'kind');
  return got(c.area >= 45 ? 'commercial_kitchen' : 'shared_kitchen', 'kind');
}

function arrive(c: Ctx): Got {
  const text = c.text;
  if (c.raw === 'waiting_room' || /waiting/.test(c.name || text)) return got('waiting_room', 'kind');
  if (c.gen && !c.t && c.area >= 20 && is(c, 'greenhouse', 'barn', 'utility', 'warehouse', 'workshop', 'drill')) return got(({ greenhouse: 'greenhouse', barn: 'stable', utility: 'mechanical_room', warehouse: 'warehouse', drill: 'drill_room' } as Partial<Record<BuildingType, Purpose>>)[c.type] ?? 'workshop', 'guess');
  if (c.raw === 'atrium') return got('atrium', 'kind');
  if ((c.raw === 'vestibule' || /vestibule|airlock|elevator lobby|lift lobby/.test(text)) && c.area < 40) return got('vestibule', 'kind');
  if (c.area < 14) return got('vestibule', 'kind');
  if (is(c, 'post_office') && /postal|retail/.test(text)) return got('service_counter', 'name');
  if ((/reception(?! hall)|check-in|front desk|registration/.test(c.name) && c.area < 120) || (c.tt && /clinic|salon|veterinary/.test(c.tt) && c.area < 100)) return got('reception', 'name');
  return got('lobby', 'kind');
}

function counter(c: Ctx): Got {
  switch (c.raw) {
    case 'nurse_station': return got('nurse_station', 'kind');
    case 'concession': return got('concession_stand', 'kind');
    case 'servery': return got('servery', 'kind');
    case 'checkout': return got('checkout', 'kind');
    case 'order_counter': return got('order_counter', 'kind');
    case 'circulation_desk': case 'pharmacy_counter': return got('service_counter', 'kind');
  }
  return got(EATERIES.has(c.tt) ? 'order_counter' : 'service_counter', 'kind');
}

function perform(c: Ctx): Got {
  if (c.raw === 'stage') return got('stage', 'kind');
  if (/council chamber|courtroom/.test(c.text)) return got('chamber', 'name');
  if (c.S.group === 'homes' && c.area < 150) return got('screening_room', 'kind');
  if (/cinema|movie|screening|film/.test(c.text)) return got('cinema', 'name');
  if (c.raw === 'auditorium' && !c.r.faces && !any(c, 'stage', 'stage_platform', 'stage_curtain') && !is(c, 'theater', 'arts')) return got('lecture_hall', 'kind');
  return got('theater', 'kind');
}

function pray(c: Ctx): Got {
  if (!any(c, 'altar', 'pew', 'torah_ark') && (any(c, 'prayer_rug') || /multi.?faith|musalla|prayer room/.test(c.text) || /meditation|reflection/.test(c.name))) return got('prayer_room', 'name');
  return got(c.raw === 'chapel' && c.area < 200 ? 'chapel' : 'sanctuary', 'kind');
}

function recorded(c: Ctx): Got {
  const k = (id: Purpose) => got(id, 'kind');
  const sport = sportOf(c.r.src, c.kind);
  if (sport && sport !== 'empty') return k(SPORTS[sport]);
  switch (c.kind) {
    case 'lobby': return arrive(c);
    case 'corridor': return k(c.raw === 'elevator' ? 'elevator' : 'corridor');
    case 'hall': return k('hallway');
    case 'concourse': return k('concourse');
    case 'stairs': return k('stairs');
    case 'elevator': return k('elevator');
    case 'office': case 'open_office': return work(c);
    case 'meeting': return meet(c);
    case 'classroom': return teach(c);
    case 'lecture':
      if (/council chamber|courtroom/.test(c.text)) return got('chamber', 'name');
      if (c.raw === 'chapter_room') return k(c.area < 36 || /\b(den|parlou?r|lounge)\b/.test(c.text) ? 'parlor' : 'chapter_room');
      return k('lecture_hall');
    case 'lab': return bench(c);
    case 'computer_lab': return k('computer_lab');
    case 'library':
      if (c.raw === 'stacks') return k('library_stacks');
      if (c.raw === 'study_lounge') return k('study_lounge');
      return k(is(c, 'house', 'greek') && c.area < 60 ? 'home_study' : 'reading_room');
    case 'lounge': return lounge(c);
    case 'living':
      if (/^dining/.test(c.name)) return got('home_dining', 'name');
      return k(c.area > 80 && !c.r.src.unit ? 'clubroom' : 'living_room');
    case 'apartment': {
      const part = partOf(c.r);
      return k(part?.use === 'shared' && part.made[0] > 0 ? 'open_plan_living' : 'studio_apartment');
    }
    case 'bedroom':
      if (c.raw === 'hotel_room' || (is(c, 'hotel') && !c.r.src.unit)) return k('hotel_room');
      return k(is(c, 'fire_station') || (c.area > 60 && any(c, 'twin_bed', 'bunk_bed')) ? 'bunk_room' : 'bedroom');
    case 'dorm': return k(c.area > 60 || is(c, 'fire_station') ? 'bunk_room' : 'dorm_room');
    case 'kitchen': case 'kitchen_pro': return cook(c);
    case 'dining': case 'dining_room': case 'restaurant': case 'cafe': return meals(c);
    case 'bar':
      if (c.gen && c.tt && c.tt !== 'bar') return storefront(c) ?? drink(c);
      return drink(c);
    case 'bank': return c.tt === 'office' ? got(officeFor(c.area), 'tenant') : k('bank_hall');
    case 'clinic': return care(c);
    case 'salon': return beauty(c);
    case 'shop': {
      if (c.tt && !SHOP[c.trade!] && c.tt !== 'shop') { const s = storefront(c); if (s) return s; }
      return shop(c);
    }
    case 'counter': return counter(c);
    case 'restroom': return k(/shower/.test(c.name) ? 'shower_room' : 'restroom');
    case 'bathroom': return k('bathroom');
    case 'laundry': return k(is(c, 'laundry') || c.tt === 'laundry' ? 'laundromat' : 'laundry_room');
    case 'mailroom': return k('mailroom');
    case 'ballroom': return flexible(c);
    case 'game_room': return play(c);
    case 'worship': return pray(c);
    case 'gallery':
      if (c.raw === 'observatory_dome' || any(c, 'telescope')) return k('observatory');
      return k(c.raw === 'exhibit' || is(c, 'museum') ? 'museum_exhibit' : 'gallery');
    case 'theater': return perform(c);
    case 'studio': return studio(c);
    case 'music': return k(c.raw === 'rehearsal_room' || c.area > 60 ? 'rehearsal_room' : 'practice_room');
    case 'gym': return k(c.raw === 'court' ? 'court' : 'gymnasium');
    case 'fitness':
      if (c.trade === 'yoga' || c.trade === 'group_fitness' || /wellness studio|activity room|group (fitness|exercise)/.test(c.text)) return got('exercise_studio', 'name');
      if (c.trade === 'martial_arts') return got('mat_room', 'tenant');
      if (c.trade === 'climbing') return got('climbing_gym', 'tenant');
      if (c.trade === 'physical_therapy') return got('therapy_gym', 'tenant');
      return k('fitness_center');
    case 'locker': return k(/shower/.test(c.name) && !any(c, 'lockers', 'locker') ? 'shower_room' : 'locker_room');
    case 'stands': return k('spectator_seating');
    case 'storage': return store(c);
    case 'workshop': return make(c);
    case 'garage': return k('parking');
    case 'mechanical': return k(c.raw === 'server_room' || any(c, 'server_rack') || /server|data cent|telecom|network/.test(c.text) ? 'server_room' : 'mechanical_room');
    case 'reserved': return k('private_home');
    default: { const never: never = c.kind; return never; }
  }
}


const FIXED = new Set<Kind>(['corridor', 'hall', 'stairs', 'elevator', 'concourse', 'restroom', 'bathroom', 'reserved', 'garage', 'mechanical']);

const FLEXIBLE = new Set<Kind>(['ballroom', 'lounge', 'meeting', 'classroom', 'fitness', 'music', 'game_room', 'dining']);

function context(s: Site, S: Sense, r: PRoom, level: number, sole: Business | undefined): Ctx {
  const src: InteriorRoom = r.src, raw = low(src.kind).replace(/[\s-]+/g, '_');
  const name = low(src.name), use = low(src.use), said = `${name} ${use}`.trim();
  let t = src.tenant ? s.tenant?.(src.tenant) ?? s.tenants.find((q) => q.id === src.tenant || q.name === src.tenant) : undefined;
  if (!t && !src.tenant && sole && !src.unit && !CLOSED.test(said) && !/(second|rear|separate|another|east|west|north|south) commercial/.test(said)) t = sole;
  const has = new Set(Array.isArray(src.furnishings) ? src.furnishings.map((f) => low(f?.item)) : []);
  const none = raw === 'other' || (!exactKind(raw, r.kind) && r.kind === 'lobby' && !/vestibule|foyer|lobby|entrance|entry|atrium|reception|narthex|rotunda/.test(raw));
  const vague = none ? 'other' : FIXED.has(r.kind) || src.unit ? undefined : CLOSED.test(said) ? 'closed' : MULTI.test(said) && FLEXIBLE.has(r.kind) ? 'multipurpose' : undefined;
  return {
    r, raw, kind: r.kind, area: r.area,
    said, name: present(name), text: `${present(name)} ${present(use)}`.trim(), has,
    S, type: S.type, host: low(s.b.name || s.L.name), t, trade: t && tradeOf(t), tt: t && tenantType(t),
    gen: s.generated, level, seed: `${s.b.id}/${src.id}`, vague,
  };
}

function settle(c: Ctx): Got | undefined {
  if (c.r.src.home || c.kind === 'reserved') return got('private_home', 'kind');
  if (c.vague === 'other') return undescribed(c);
  if (!c.gen && !c.r.src.tenant && !c.has.size && UNKNOWN.test(c.said) && !c.r.src.unit) {
    if ((c.kind === 'storage' && c.area >= 25) || (c.kind === 'studio') || (c.kind === 'office' && c.area >= 40 && c.S.group === 'shops')) { c.vague ??= 'other'; return undefined; }
  }
  if (c.kind === 'storage' && !c.gen && /former (dormitory|chapter)/.test(c.said) && c.S.group === 'homes') { c.vague = 'closed'; return got(c.area > 80 ? 'bunk_room' : 'lounge', 'guess'); }
  return recorded(c);
}

function soleTenant(s: Site, S: Sense): Business | undefined {
  const list = s.tenants.filter((t) => tenantType(t) !== 'apartments');
  if (list.length !== 1 || S.type === 'hospital' || S.group === 'homes' || S.group === 'academic' || S.group === 'civic') return undefined;
  return tenantType(list[0]) === S.type ? list[0] : undefined;
}

function answer(c: Ctx): RoomPurpose {
  const g = c.out!, [label, kind, template] = PURPOSES[g.id] as readonly [string, Kind, Purpose?];
  const out: RoomPurpose = { id: g.id, label, template: template ?? g.id, kind, building: c.type, from: g.from };
  if (c.t) out.tenant = c.t;
  const trade = g.trade ?? c.trade;
  if (trade && trade !== 'lodging') out.trade = trade;
  if (c.vague) out.vague = c.vague;
  return out;
}

function resolve(s: Site, rooms: PRoom[], level: number): Map<PRoom, RoomPurpose> {
  const S = senseOf(s), sole = soleTenant(s, S), all = rooms.map((r) => context(s, S, r, level, sole));
  const taken = new Set<Purpose>();
  for (const c of all) { c.out = settle(c); if (c.out) taken.add(c.out.id); }
  for (const c of all.filter((q) => !q.out).sort((p, q) => q.area - p.area || p.r.i - q.r.i)) { c.out = guess(c, taken); taken.add(c.out.id); }
  return new Map(all.map((c) => [c.r, answer(c)]));
}

const floors = new WeakMap<Plan, { n: number; of: Map<PRoom, RoomPurpose> }>();

export function purposesOf(s: Site, plan: Plan): RoomPurpose[] {
  const of = floorOf(s, plan);
  return plan.rooms.map((r) => of.get(r)!);
}

function floorOf(s: Site, plan: Plan) {
  let f = floors.get(plan);
  if (!f || f.n !== plan.rooms.length) floors.set(plan, (f = { n: plan.rooms.length, of: resolve(s, plan.rooms, plan.floor.level ?? 0) }));
  return f.of;
}

export function purposeOf(s: Site, r: PRoom, plan: Plan | undefined = (s as Partial<Floor>).plan): RoomPurpose {
  if (plan) { const p = floorOf(s, plan).get(r); if (p) return p; }
  return resolve(s, [r], 0).get(r)!;
}
