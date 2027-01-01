import { exactKind, type Kind } from '../kinds.ts';
import { HOUSING, type Place, type Trade } from './check-place.ts';

const set = <T extends string = string>(s: string) => new Set(s.split(/\s+/).filter(Boolean) as T[]);
const kinds = (s: string) => set<Kind>(s);

const COMMON = 'lobby corridor stairs elevator restroom storage mechanical reserved office';
const WORK = 'open_office meeting lounge kitchen';
const HOME = 'living bedroom bathroom kitchen dining_room hall laundry';
const EAT = 'cafe restaurant dining counter kitchen_pro';
const FRONT = `${EAT} bar shop bank salon clinic`;

export const ALLOWED: Record<Place, Set<Kind>> = {
  house: kinds(`${HOME} garage library`),
  greek: kinds(`${HOME} apartment dorm lounge dining_room kitchen_pro meeting library game_room music fitness mailroom counter computer_lab lecture`),
  walkup: kinds(`${HOME} apartment garage mailroom lounge`),
  flats: kinds(`${HOME} ${WORK} apartment garage mailroom fitness game_room library computer_lab theater ballroom studio music locker ${EAT} shop`),
  dorm: kinds(`${HOME} ${WORK} dorm apartment mailroom fitness game_room library computer_lab music classroom lecture theater worship ballroom studio locker garage dining kitchen_pro counter`),
  hotel: kinds(`${HOME} ${WORK} ${EAT} bar fitness game_room computer_lab ballroom concourse garage shop laundry`),
  school: kinds(`${WORK} classroom lecture lab computer_lab library studio music theater gallery gym fitness locker ballroom workshop mailroom shop game_room clinic concourse ${EAT}`),
  library: kinds(`${WORK} library computer_lab classroom studio gallery ballroom counter cafe concourse shop kitchen_pro music lecture game_room`),
  union: kinds(`${WORK} ${EAT} bar classroom lecture computer_lab library studio music theater gallery ballroom game_room shop concourse mailroom`),
  research: kinds(`${WORK} lab computer_lab classroom lecture workshop library locker mailroom cafe counter clinic gallery studio theater ballroom`),
  office: kinds(`${WORK} bank computer_lab fitness classroom lab workshop studio ballroom mailroom game_room cafe counter`),
  civic: kinds(`${WORK} counter mailroom gallery ballroom locker workshop classroom theater lecture worship`),
  safety: kinds(`${WORK} classroom fitness locker workshop garage bedroom dorm dining kitchen_pro gallery`),
  community: kinds(`${WORK} ${EAT} classroom computer_lab library studio music gallery ballroom game_room fitness gym locker worship counter laundry living bedroom bathroom dorm apartment clinic mailroom theater shop`),
  medical: kinds(`${WORK} clinic lab classroom lecture workshop locker counter cafe dining kitchen_pro worship fitness gym theater shop ballroom`),
  shop: kinds(`${WORK} shop counter workshop salon laundry bank`),
  food: kinds(`${EAT} bar game_room lounge ballroom meeting kitchen shop`),
  worship: kinds(`${WORK} worship classroom music library ballroom dining kitchen_pro theater game_room counter`),
  culture: kinds(`${WORK} theater gallery ballroom music studio classroom counter bar cafe kitchen_pro dining lecture library shop workshop restaurant game_room`),
  studio: kinds(`${WORK} studio workshop gallery music classroom computer_lab library theater lecture lab shop`),
  sport: kinds(`${WORK} gym fitness locker stands concourse clinic laundry classroom gallery counter cafe game_room ballroom music studio library shop workshop lab theater computer_lab kitchen_pro`),
  venue: kinds(`${WORK} ${EAT} bar gym fitness locker stands concourse clinic laundry classroom gallery ballroom shop theater library game_room studio workshop lecture`),
  works: kinds(`${WORK} workshop garage locker counter lab shop studio`),
  farm: kinds('workshop lab locker lounge classroom kitchen'),
  parking: kinds('garage concourse meeting open_office'),
};

export const BRINGS: Record<Trade, Set<Kind>> = {
  homes: kinds(`${HOME} apartment`), dorm: kinds(`${HOME} dorm apartment lounge`), hotel: kinds(`${HOME} lounge fitness`),
  office: kinds(`${WORK} computer_lab counter classroom lab`), bank: kinds(`${WORK} bank counter`), clinic: kinds(`${WORK} clinic lab counter fitness shop`),
  counsel: kinds(`${WORK} clinic`), shop: kinds('shop counter workshop lounge kitchen meeting studio game_room library'), furniture: kinds('shop counter workshop lounge living bedroom dining_room'),
  food: kinds(`${EAT} bar lounge shop meeting`), bar: kinds(`${EAT} bar game_room lounge ballroom workshop theater`), canteen: kinds(EAT), salon: kinds('salon clinic counter lounge'),
  fitness: kinds('fitness gym locker studio music lounge counter clinic shop'), auto: kinds('workshop garage lounge counter shop'), cars: kinds('shop garage workshop lounge counter'),
  works: kinds(`${WORK} workshop counter shop studio`), laundry: kinds('laundry counter lounge'), school: kinds(`${WORK} classroom lecture lab computer_lab library music gym dining kitchen_pro`),
  culture: kinds(`${WORK} ${EAT} theater ballroom bar gallery music`), games: kinds('game_room bar lounge counter cafe restaurant kitchen_pro studio'),
  studio: kinds(`${WORK} studio gallery workshop shop classroom`), civic: kinds(`${WORK} counter mailroom workshop concourse`), funeral: kinds(`${WORK} worship gallery ballroom`),
};

export const MISREAD: [RegExp, string][] = [
  [/holding cell|jail|detention|interrogat|interview room|sally port/, 'a secure or interview room'],
  [/^(?!.*lounge).*(courtyard|patio|terrace|porch|outdoor|parking|covered drive|yard\b)/, 'outdoors'],
  [/silo|milk house|animal (housing|enclosure)|flight cage|equipment wash|pet wash|service rooms|belfry/, 'a working space'],
  [/control room|dark ?room|drive-through|teller/, 'a working space'],
  [/burn room|fire room|drill room|rescue (bay|deck)|hose-advance|search room|hitting bay|putt/, 'a training space'],
  [/vacant|undocumented|unlabeled|use unknown|excess retail|commercial (unit|space)|retail (unit|space)|storefront|former /, 'vacant space'],
  [/hallway|stair hall|landing/, 'circulation'],
  [/ablution|sauna|tanning/, 'a wet room'],
  [/choir loft|organ loft/, 'part of a church'],
];
const LOUNGING = set('sofa armchair coffee_table cafe_table rug tv vending bookshelf art bench');
const OPEN_AIR = /open-air|outdoor (amenity|deck|patio|seating|terrace|courtyard)|rooftop (deck|patio|terrace|seating)/;

const DESKS = 'office open_office computer_lab meeting studio clinic bank';
const EATS = 'cafe restaurant bar dining counter kitchen_pro';
const HOMES = 'living bedroom apartment dorm';
const SITS = 'lounge living apartment lobby game_room library';

const WHERE: [string, string][] = [
  ['bed twin_bed', 'bedroom dorm apartment'],
  ['nightstand', 'bedroom dorm apartment clinic salon lounge living'],
  ['wardrobe', 'bedroom dorm apartment clinic'],
  ['dresser', 'bedroom dorm apartment dining_room living lounge'],
  ['toilet', 'restroom bathroom locker clinic'],
  ['stall urinal', 'restroom locker'],
  ['bathtub', 'bathroom'],
  ['shower', 'bathroom restroom locker clinic apartment'],
  ['vanity hand_dryer', 'restroom bathroom locker'],
  ['washer laundromat_washer laundromat_dryer', 'laundry apartment kitchen bathroom'],
  ['stove hood', 'kitchen kitchen_pro apartment'],
  ['island', 'kitchen apartment living'],
  ['kitchen_counter', `kitchen apartment lounge ${EATS}`],
  ['fridge', 'kitchen kitchen_pro apartment dorm lab lounge storage office counter cafe bar restaurant dining'],
  ['prep_table', `${EATS} kitchen workshop lab`],
  ['serving_counter serve_station salad_bar', 'dining counter kitchen_pro restaurant cafe'],
  ['host_stand', 'restaurant dining bar cafe'],
  ['espresso_machine pizza_oven', `${EATS} kitchen`],
  ['bar_counter back_bar tap_wall', 'bar restaurant cafe dining ballroom lounge counter'],
  ['menu', `${EATS} shop`],
  ['booth', `${EATS} lounge game_room library`],
  ['cooler open_cooler', `${EATS} shop lab storage game_room kitchen`],
  ['gondola', 'shop counter storage cafe'],
  ['clothes_rack', 'shop counter storage laundry studio'],
  ['display_table', 'shop counter library gallery salon cafe'],
  ['vending', 'lounge dining laundry corridor concourse kitchen counter lobby game_room open_office'],
  ['atm', 'bank lobby concourse shop bar counter game_room corridor garage dining'],
  ['reception', `${DESKS} lobby salon clinic counter library shop fitness`],
  ['cubicle', 'open_office office'],
  ['desk', `${DESKS} ${HOMES} library lab classroom workshop counter lobby lounge`],
  ['conference_table', 'meeting open_office office classroom ballroom library'],
  ['printer', `${DESKS} library lobby workshop counter`],
  ['whiteboard', `${DESKS} classroom lecture lab workshop studio music game_room counter lounge ballroom library`],
  ['chalkboard', `${DESKS} classroom lecture lab workshop studio music`],
  ['projector screen', 'classroom lecture meeting computer_lab lab ballroom theater studio worship music open_office lounge lobby gallery'],
  ['student_desk instructor', 'classroom lecture computer_lab lab meeting'],
  ['seat_row', 'lecture theater classroom stands worship'],
  ['stage', 'theater ballroom bar worship lecture music'],
  ['stacks', 'library'],
  ['reading_table', 'library lounge'],
  ['lab_bench fume_hood', 'lab workshop clinic classroom'],
  ['exam_table clinician_tabouret', 'clinic salon lab'],
  ['hospital_bed', 'clinic'],
  ['salon_chair', 'salon clinic'],
  ['treadmill exercise_bike weights squat_rack weight_bench', 'gym fitness clinic'],
  ['hoop court bleachers climbing_wall ice_surface dasher_boards track_surface wrestling_mat net_court sport_net pitch goalposts infield cage_tunnel backstop hockey_goal play_goal wall_court putting_green range_bay ring_floor', 'gym fitness stands'],
  ['bowling_pair', 'game_room'],
  ['parallel_bars', 'gym fitness clinic'],
  ['pool_basin hot_tub lifeguard_chair', 'gym fitness'],
  ['lockers', 'locker mailroom corridor workshop gym fitness storage lobby'],
  ['mailboxes', 'mailroom lobby corridor hall'],
  ['machine rack', 'workshop mechanical storage lab garage'],
  ['workbench', 'workshop lab storage studio mailroom garage mechanical'],
  ['crates', 'storage workshop garage kitchen_pro'],
  ['server_rack', 'mechanical lab storage computer_lab'],
  ['parked_car engine_truck bay car_lift', 'garage workshop'],
  ['animal_stall', 'workshop lab clinic'],
  ['animal_cage', 'workshop lab clinic shop'],
  ['crib', 'bedroom classroom lounge apartment'],
  ['electrical_panel', 'mechanical workshop lab storage garage laundry'],
  ['shelf', 'storage workshop kitchen_pro kitchen studio counter classroom lab shop mailroom mechanical garage library cafe'],
  ['fountain', 'corridor lobby concourse classroom lounge gym fitness locker dining library'],
  ['easel', 'studio classroom gallery workshop'],
  ['hay_stack', 'workshop storage'],
  ['pew altar minbar_steps torah_cabinet prayer_rows', 'worship'],
  ['pool_table ping_pong arcade', 'game_room bar lounge'],
  ['piano', 'music worship ballroom theater studio lounge living lobby classroom library meeting gallery'],
  ['fireplace', `${SITS} dining_room restaurant dining bar cafe meeting office ballroom music`],
  ['tv', `${SITS} bedroom dorm fitness gym meeting office clinic bar ballroom`],
  ['sofa', `${SITS} cafe bar bank clinic meeting office bedroom studio music dorm`],
  ['statue', 'gallery worship lobby studio'],
];
const HOME_OF = new Map<string, Set<Kind>>();
for (const [items, rooms] of WHERE) for (const i of set(items)) HOME_OF.set(i, kinds(rooms));

const INSTITUTION = 'reception cubicle vending fountain stacks seat_row serving_counter serve_station instructor student_desk gondola cooler projector whiteboard atm';
const SCHOOLING = 'student_desk chalkboard';
export const UNFIT: Partial<Record<Place, Set<string>>> = {
  house: set(`${INSTITUTION} stall hand_dryer lockers conference_table`),
  greek: set('cubicle vending fountain serving_counter serve_station salad_bar gondola cooler menu student_desk instructor seat_row atm reception'),
  walkup: set('cubicle reception fountain serving_counter serve_station instructor student_desk seat_row conference_table gondola menu'),
  flats: set('cubicle fountain instructor student_desk serving_counter'),
  dorm: set('cubicle'),
  hotel: set('cubicle fountain student_desk instructor'),
  office: set(SCHOOLING), civic: set(SCHOOLING), safety: set(`${SCHOOLING} fireplace`),
  shop: set(`${SCHOOLING} instructor`), food: set(`${SCHOOLING} instructor cubicle`), works: set(SCHOOLING), farm: set('fireplace'),
  parking: set(SCHOOLING), culture: set('student_desk'),
};
const SHOWERS = new Set<Place>(['house', 'greek', 'walkup', 'flats', 'dorm', 'hotel', 'sport', 'venue', 'safety', 'medical', 'community', 'works']);
const DRIVES = new Set<Place>(['works', 'parking', 'safety', 'farm', 'house', 'walkup']);
const FARMS = new Set<Place>(['farm', 'research', 'medical', 'venue', 'school']);
const SECURE_BAY = /sally port|prisoner transfer/;

export interface Spot {
  place: Place; kind: Kind;   text: string; trade?: Trade;
    guest?: boolean;
    asked: (item: string) => boolean;
}

export function misfit(item: string, src: string, { place, kind, text, trade, guest, asked }: Spot): string | null {
  if (asked(item) || (src && asked(src))) return null;
  if ((kind === 'shop' || kind === 'gallery') && (trade === 'furniture' || /furnit|antique|thrift|consign|salvage|mattress|music|piano|sport|fitness|bike|exhibit|museum|showroom/.test(text))) return null;
  if (/kiosk|food_stall|market|dispenser|beverage|coffee|scanner|imag|xray|x_ray|mri|coat_rack|wine_rack|keg|barrel/.test(src)) return null;
  if (SECURE_BAY.test(text) && (item === 'workbench' || item === 'shelf' || item === 'machine' || item === 'crates')) return `${item} in a sally port`;
  if (item === 'bathtub' && kind !== 'bathroom' && !(kind === 'restroom' && (place === 'house' || place === 'greek' || place === 'walkup') && !trade)) return `bathtub in ${place} ${kind}`;
  if (item === 'shower' && kind === 'restroom' && !SHOWERS.has(place)) return `shower in ${place} restroom`;
  if ((item === 'parked_car' || item === 'engine_truck') && kind === 'workshop' && !DRIVES.has(place) && trade !== 'auto' && trade !== 'cars' && !/garage|ambulance|vehicle|fleet|auto|apparatus/.test(text)) return `${item} in ${place}`;
  if ((item === 'animal_stall' || item === 'hay_stack') && !FARMS.has(place)) return `${item} in ${place}`;
  if (!trade && !guest && UNFIT[place]?.has(item) && !(item === 'chalkboard' && (kind === 'restaurant' || kind === 'cafe')) && !(place === 'flats' && item === 'serving_counter' && /dining|bistro|cafe/.test(text))) return `${item} in ${place}`;
  if (trade === 'food' && (item === 'vending' || (item === 'serving_counter' && kind === 'dining')) && !/dining hall|cafeteria|buffet|food (court|hall)/.test(text)) return `${item} in a tenant's eatery`;
  const home = HOME_OF.get(item);
  if (!home || home.has(kind)) return null;
  if (item === 'bathtub' && kind === 'restroom') return null;
  if ((item === 'kitchen_counter' || item === 'fridge') && kind === 'bedroom' && (place === 'hotel' || /suite|studio|efficien/.test(text))) return null;
  if ((item === 'toilet' || item === 'shower') && (kind === 'dorm' || kind === 'bedroom' || kind === 'apartment') && (place === 'hotel' || /bath|suite|ada|accessib|special|studio/.test(text))) return null;
  if (item === 'machine' && kind === 'clinic' && place === 'medical') return null;
  if ((item === 'putting_green' || item === 'range_bay') && place === 'sport') return null;
  if (item === 'machine' && (kind === 'fitness' || /kiln|test_rig/.test(src))) return null;
  if (item === 'exam_table' && (kind === 'fitness' || kind === 'gym') && (place === 'sport' || place === 'medical' || place === 'venue')) return null;
  if ((item === 'treadmill' || item === 'exercise_bike') && kind === 'lab') return null;
  if (item === 'chalkboard' && (kind === 'cafe' || kind === 'restaurant')) return null;
  if (item === 'stacks' && kind === 'shop' && (place === 'library' || /book/.test(text))) return null;
  if ((item === 'workbench' || item === 'crates') && kind === 'shop' && (trade === 'works' || /repair|rental|hardware|key|tool|supply/.test(text))) return null;
  if ((item === 'pew' || item === 'altar') && place === 'worship' && kind === 'theater') return null;
  if (item === 'lockers' && place === 'safety' && (kind === 'bedroom' || kind === 'dorm')) return null;
  if ((item === 'serving_counter' || item === 'cooler') && place === 'hotel' && kind === 'lobby') return null;
  return `${src || item} in ${kind}`;
}

const ALWAYS = kinds(COMMON), STREET = kinds(`${FRONT} ${WORK} workshop studio game_room gallery`);
const UPSTAIRS = new Set<Place>(['shop', 'food', 'office', 'culture', 'medical', 'sport', 'civic', 'studio']);

export interface Held {
  place: Place; kind: Kind; text: string;   raw: string;
  trade?: Trade;   trades: Trade[]; tenant: boolean; upstairs: boolean;
    mixed?: boolean;
    vouched?: boolean;
    holds?: Iterable<string>;
}

export const unusual = (place: Place, kind: Kind) => !ALWAYS.has(kind) && !ALLOWED[place].has(kind);

export function foreign({ place, kind, text, raw, trade, trades, tenant, upstairs, mixed, vouched, holds }: Held): string | null {
  const pieces = holds ? [...holds] : null, lounging = !pieces || !pieces.length || pieces.some((p) => LOUNGING.has(p));
  if (raw === 'other' && (kind === 'lounge' || kind === 'lobby') && lounging) {
    const m = MISREAD.find(([re]) => re.test(text));
    if (m) return `${m[1]} furnished as a ${kind}`;
  }
  if (OPEN_AIR.test(text) && place !== 'venue' && pieces?.some((p) => p === 'art' || p === 'rug' || p === 'bookshelf' || p === 'vending')) return 'outdoors furnished as indoors';
  if (ALWAYS.has(kind) || ALLOWED[place].has(kind)) return null;
  if (place === 'greek' && kind === 'dining' && !trade) return 'cafeteria dining in greek';
  if (trade && BRINGS[trade].has(kind)) return null;
  if (!trade && trades.some((t) => BRINGS[t].has(kind))) return null;
  if (mixed && STREET.has(kind)) return null;
  if (upstairs && UPSTAIRS.has(place) && (BRINGS.homes.has(kind) || BRINGS.office.has(kind))) return null;
  if (kind === 'workshop' && raw === 'service_bay' && ALLOWED[place].has('garage')) return null;
  if ((tenant && !trade) || vouched) return null;
  return `${kind} in ${place}`;
}
export const asRecorded = (raw: string, kind: Kind) => raw !== 'other' && (exactKind(raw) === kind || (raw === 'kitchen' && kind === 'kitchen_pro') || (raw === 'dining_room' && (kind === 'dining' || kind === 'restaurant' || kind === 'cafe')));

const SECURE = /sally port|prisoner transfer|holding cell|\bjail\b|server_room|evidence (room|storage|locker)|burn room|fire room/;
export const offLimits = (kind: Kind, text: string) => SECURE.test(text) || (kind === 'lounge' && /vacant|excess retail|animal (housing|enclosure)|flight cage|\bsilo\b/.test(text));

const BACK = kinds('storage mechanical garage kitchen_pro restroom bathroom bedroom dorm workshop');
const YARD = kinds('storage mechanical garage workshop');
export const badEntry = (place: Place, kind: Kind, tenant = false) => BACK.has(kind) && !(YARD.has(kind) && (place === 'works' || place === 'farm' || place === 'parking')) && !(tenant && kind === 'workshop');

const WET = kinds('restroom bathroom'), SLEEP = kinds('bedroom dorm'), PUBLIC = kinds('shop restaurant cafe bar');
const QUIET = kinds('classroom lecture meeting clinic bedroom dorm restaurant cafe worship'), CLEAN = kinds('classroom bedroom dorm cafe restaurant clinic');
const bay = (k: Kind, t: string) => k === 'garage' || /service_bay|sally port|apparatus_bay/.test(t);
export function badDoor(place: Place, a: Kind, b: Kind, ta: string, tb: string): boolean {
  const one = (x: Kind, tx: string, y: Kind) => (WET.has(x) && y === 'kitchen_pro') || (x === 'restroom' && y === 'kitchen' && !HOUSING.has(place) && place !== 'safety')
    || (bay(x, tx) && QUIET.has(y) && place !== 'parking') || (x === 'mechanical' && CLEAN.has(y)) || (SLEEP.has(x) && PUBLIC.has(y));
  return one(a, ta, b) || one(b, tb, a) || (place === 'dorm' && a === 'dorm' && b === 'dorm');
}
