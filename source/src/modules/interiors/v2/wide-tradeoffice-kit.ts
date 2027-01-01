import type { Business } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import type { Kit, Motif } from './rule-office-kit.ts';
import { workOf, type Work } from './rule-office-work.ts';
import { senseOf, tenantType } from './sense-type.ts';
import type { Line } from './stock-goods.ts';

export type Trade = 'leasing' | 'church' | 'jewish' | 'muslim' | 'faith' | 'clinic' | 'dental' | 'eyes' | 'therapy' | 'vet' | 'counsel' | 'kids'
  | 'civic' | 'police' | 'fire' | 'post' | 'finance' | 'law' | 'suite' | 'greek' | 'coach' | 'sport' | 'hotel' | 'home' | 'community' | 'seniors'
  | 'auto' | 'parking' | 'works' | 'plant' | 'build' | 'warehouse' | 'farm' | 'grow' | 'tech' | 'bikes' | 'locks'
  | 'electric' | 'plumb' | 'woodshop' | 'herd' | 'wash' | 'sacristy' | 'control' | 'ward' | 'faculty' | 'library'
  | 'shop' | 'grocery' | 'tailor' | 'jewel' | 'salon' | 'furnish' | 'music' | 'print' | 'art' | 'food' | 'coffee' | 'bar';

export interface Outfit {
  main: Work | Kit;
  walls: string[];
  floor: string[];
  open?: string;
  spare?: string;
  tone: number; wood: number;
  books?: boolean;
  rug?: boolean;
  top?: string;
}

const board = (face: Kit['face'], head: string, lines: string, motif: Motif, tone: string, plain = false): Kit =>
  ({ face, head, lines: lines.split('|'), motif, tone, tools: [], tops: [], plain });

const o = (main: Work | Kit, walls: string, floor: string, tone: number, wood: number, more: Partial<Outfit> = {}): Outfit =>
  ({ main, walls: walls.split(' '), floor: floor.split(' '), tone, wood, ...more });

const WALNUT = 0x6a4630, OAK = 0xa87c50, STEEL = 0x6a7078, WHITE = 0xdcdcd6;

export const OUTFITS: Record<Trade, Outfit> = {
  leasing: o('realty', 'c:listings keys brochures c:floorplan', 'brochurerack pigeon', 0x2e5a5a, OAK, { open: 'model', rug: true }),
  ward: o(board('pin', 'Ward Calendar', 'Sacrament meeting|Service project|Family home evening', 'book', '#3a4a6a'), 'f:hymns c:worship c:calendar', 'credenza hymnal', 0x3a4a6a, OAK, { books: true, rug: true, top: 'study_book_stack' }),
  sacristy: o(board('pin', 'Altar Servers', 'Sunday 8:30|Sunday 10:30|Vigil Saturday', 'cross', '#5a2a4a'), 'cross f:hymns f:banner', 'vestments credenza', 0x5a2a4a, WALNUT, { rug: true }),
  church: o('church', 'cross f:hymns c:worship f:banner', 'credenza hymnal', 0x6a2e34, WALNUT, { books: true, rug: true, top: 'study_book_stack' }),
  jewish: o('jewish', 'c:worship c:calendar', 'credenza hymnal', 0x23407a, WALNUT, { books: true, rug: true, top: 'study_book_stack' }),
  muslim: o('muslim', 'c:calendar c:worship', 'credenza hymnal', 0x1f5a52, WALNUT, { books: true, rug: true, top: 'study_book_stack' }),
  faith: o('faith', 'c:worship c:calendar', 'credenza hymnal', 0x3d5a5a, WALNUT, { books: true, rug: true }),

  clinic: o('medical', 'c:body diplomas c:health', 'medcab pigeon', 0x1f6a78, WHITE, { spare: 'bench:care' }),
  dental: o('dental', 'xray diplomas c:teeth', 'medcab pigeon', 0x2a6a8a, WHITE),
  eyes: o('eyes', 'diplomas c:health', 'frames medcab', 0x2a3a4a, WHITE),
  therapy: o('therapy', 's:stretch c:body diplomas', 'gymrack towels', 0x2a6a6a, WHITE),
  vet: o('vet', 'c:paw pets diplomas', 'medcab rack:pets', 0x2a5a6a, WHITE, { spare: 'bench:care' }),
  counsel: o('counsel', 'diplomas brochures c:calendar', 'brochurerack credenza', 0x4a6a5a, OAK, { books: true, rug: true }),
  kids: o('kids', 'c:drawings c:abc', 'm:cubbies m:toys', 0xc06a3a, OAK, { rug: true, top: 'living_board_games' }),

  civic: o('civic', 'flag c:seal s:map', 'pigeon archive', 0x263a5a, WALNUT, { books: true, top: 'office_binders' }),
  police: o('police', 'c:badge s:cases flag s:cams', 'lockers radios', 0x1f2f50, STEEL, { spare: 'bench:gear' }),
  fire: o('fire', 'c:fireroster s:smoke s:map', 'lockers turnout', 0x8a2420, STEEL, { open: 'bench:gear' }),
  post: o('post', 's:routes c:postage s:stamps', 'pigeon m:parcels', 0x2a3a6a, STEEL, { open: 'bench:packing' }),
  finance: o('finance', 'c:growth diplomas s:plan', 'safe brochurerack', 0x1e4a3c, WALNUT, { books: true, rug: true }),
  law: o('law', 'diplomas c:justice', 'archive credenza', 0x5c2a2a, WALNUT, { books: true, rug: true }),
  suite: o('office', 'c:growth diplomas c:calendar', 'pigeon archive', 0x2c4a6e, WALNUT, { books: true, rug: true, top: 'office_binders' }),
  library: o('library', 'c:shelflist c:worldmap c:calendar', 'm:cart archive', 0x4a3a2a, WALNUT, { books: true, top: 'study_book_stack', spare: 'bench:archive' }),
  faculty: o('faculty', 'diplomas c:poster c:calendar', 'm:cart archive', 0x2c4a6e, OAK, { books: true, top: 'study_book_stack' }),
  greek: o('greek', 'c:composite c:crest c:calendar', 'trophies credenza', 0x5a2430, WALNUT, { books: true, rug: true }),
  coach: o('sport', 'f:jersey c:court f:honors f:pennant', 'trophies gymrack', 0x13294b, WALNUT, { spare: 'bench:sport' }),
  sport: o('fitness', 'c:classes f:jersey c:court', 'gymrack trophies', 0x1f3a5a, STEEL, { spare: 'bench:sport' }),
  hotel: o('hotel', 'keys s:cams c:calendar', 'pigeon towels', 0x3a4a5a, WALNUT, { spare: 'bench:linen' }),
  home: o(board('pin', 'This Month', 'Household budget|Appointments|Repairs', 'house', '#5a4630'), 'diplomas c:calendar', 'credenza archive', 0x5a4630, WALNUT, { books: true, rug: true }),
  community: o('community', 'brochures c:calendar r:orders', 'brochurerack donations', 0x3a6a5a, OAK, { books: true }),
  seniors: o(board('pin', 'Resident Activities', 'Morning coffee|Garden club|Movie night', 'sun', '#4a5a6a'), 'c:calendar brochures c:health', 'brochurerack credenza', 0x4a5a6a, OAK, { books: true, rug: true }),

  auto: o('auto', 'c:service keys r:tools', 'm:tools rack:auto', 0x8a3a20, STEEL, { open: 'bench:general' }),
  wash: o(board('board', 'Wash Schedule', 'Tunnel check|Restock soap|Fleet accounts', 'car', '#2a5a8a', true), 'wash s:cams c:calendar', 'rack:household lockers', 0x2a5a8a, STEEL, { open: 'bench:chem' }),
  parking: o(board('board', 'Parking Office', 'Permit renewals|Gate repairs|Citations review', 'car', '#24406a', true), 's:cams keys c:calendar', 'radios lockers', 0x24406a, STEEL),
  works: o('works', 'r:tools c:safety r:orders', 'm:tools rack:tools', 0x8a5a1a, STEEL, { open: 'bench:general' }),
  electric: o(board('board', 'Electrical Jobs', 'Panel upgrades|Wire orders|Inspections', 'wave', '#8a6a10', true), 'breaker c:circuit c:safety', 'reels rack:bulbs', 0x8a6a10, STEEL, { open: 'bench:electric' }),
  plumb: o(board('board', 'Service Calls', 'Furnace installs|Water heaters|Parts pickup', 'wave', '#2a5a7a', true), 'c:pipes r:tools c:safety', 'rack:plumbing m:tools', 0x2a5a7a, STEEL, { open: 'bench:metal' }),
  woodshop: o(board('board', 'Shop Jobs', 'Cabinets Friday|Finish samples|Lumber order', 'plan', '#6a4a2a', true), 'r:tools r:blueprint r:orders', 'lumber m:tools', 0x6a4a2a, WALNUT, { open: 'bench:wood' }),
  control: o(board('board', 'Shift Log', 'Chiller 2 online|Alarm review|Handover 3 pm', 'wave', '#3a5a6a', true), 'r:panel c:pipes s:cams c:safety', 'console gauges', 0x3a5a6a, STEEL, { open: 'bench:electric' }),
  plant: o(board('board', 'Plant Rounds', 'Check pressures|Filter change|Log readings', 'gear', '#3a5a6a', true), 'c:pipes c:circuit c:safety', 'gauges lockers', 0x3a5a6a, STEEL, { open: 'bench:electric' }),
  build: o('build', 'c:floorplan r:orders c:safety', 'm:flat m:tools', 0x2a4a6a, OAK, { open: 'plans' }),
  warehouse: o('warehouse', 'c:shipping c:safety r:orders', 'rack:moving m:parcels', 0x7a5a1a, STEEL, { open: 'bench:packing' }),
  farm: o('farm', 'c:fields r:botany c:topo', 'rack:garden m:tools', 0x5a6a2a, WALNUT, { open: 'bench:farm' }),
  herd: o('livestock', 'pasture c:fields c:calendar', 'tack archive', 0x6a4a2a, WALNUT, { open: 'bench:farm' }),
  grow: o('crops', 'r:botany c:fields c:topo', 'seedlings m:flat', 0x4e6a2a, OAK, { open: 'plans' }),
  tech: o(board('board', 'Repairs', 'Screen swaps|Data recovery|Parts order', 'code', '#2a4a5a', true), 'c:circuit c:network', 'rack:spares radios', 0x2a4a5a, STEEL, { open: 'bench:maker' }),
  bikes: o(board('board', 'Bike Repairs', 'Tune-ups|Flat tires|Wheel truing', 'gear', '#2a6a5a', true), 'bike c:topo r:tools', 'bikerack wheels', 0x2a6a5a, OAK, { open: 'bench:general' }),
  locks: o(board('board', 'Lock Jobs', 'Rekey 2 pm|Lockout calls|Order blanks', 'house', '#6a5a2a', true), 'keys r:tools', 'keywall safe', 0x6a5a2a, STEEL),

  shop: o('retail', 'r:orders s:cams c:calendar', 'goods m:parcels', 0x5a3a5a, OAK, { open: 'bench:packing' }),
  grocery: o(board('board', 'Store Orders', 'Produce delivery|Weekly ad|Cooler temps', 'week', '#3a6a2a', true), 'c:specials s:cams r:orders', 'goods m:parcels', 0x3a6a2a, STEEL, { open: 'bench:food' }),
  tailor: o(board('pin', 'Fittings', 'Hem trousers|Bridal fitting|Pickups Friday', 'swatch', '#7a3a5a'), 'c:swatches r:orders', 'garments rack:fabric', 0x7a3a5a, OAK, { open: 'cutting', top: 'shop_folded_shirts' }),
  jewel: o(board('board', 'Appraisals', 'Ring sizing|Custom orders|Estate pieces', 'timeline', '#2a3048'), 'c:gems r:sketch diplomas', 'safe jewelcase', 0x2a3048, WALNUT),
  salon: o(board('pin', 'Appointments', 'Color 10 am|Bridal party|Restock shampoo', 'swatch', '#8a4a6a'), 'c:salon c:swatches', 'goods towels', 0x8a4a6a, WHITE),
  furnish: o(board('pin', 'Deliveries', 'Sofa Friday|Fabric order|Showroom reset', 'swatch', '#6a4a34'), 'c:swatches c:floorplan', 'samples rack:fabric', 0x6a4a34, WALNUT, { rug: true, open: 'cutting' }),
  music: o('music', 'c:score c:calendar', 'guitars rack:music', 0x5a2a22, WALNUT),
  print: o('print', 'c:prints r:photo r:orders', 'plotter rack:print', 0x2a4a5a, STEEL, { open: 'plans' }),
  art: o('art', 'c:swatches r:photo', 'rack:crafts m:flat', 0xa8482e, OAK, { open: 'plans' }),
  food: o('food', 'c:menu c:calendar r:orders', 'pantry safe', 0x7a3a22, STEEL, { top: 'kitchen_pantry' }),
  coffee: o('coffee', 'c:coffee c:calendar', 'rack:coffee m:parcels', 0x6a4a2a, WALNUT, { top: 'cafe_counter_cups' }),
  bar: o(board('board', 'Bar Orders', 'Keg delivery|Weekend staff|Count stock', 'week', '#4a2a1a', true), 'c:taps s:cams', 'rack:liquor kegs', 0x4a2a1a, WALNUT, { top: 'bar_wine' }),
};

const FROM: Partial<Record<Work, Trade>> = {
  realty: 'leasing', church: 'church', jewish: 'jewish', muslim: 'muslim', faith: 'faith', medical: 'clinic', dental: 'dental', eyes: 'eyes',
  therapy: 'therapy', vet: 'vet', counsel: 'counsel', speech: 'counsel', psych: 'counsel', kids: 'kids', civic: 'civic', police: 'police', fire: 'fire',
  post: 'post', finance: 'finance', law: 'law', greek: 'greek', sport: 'coach', fitness: 'sport', hotel: 'hotel', community: 'community', culture: 'community',
  school: 'community', dorm: 'community', auto: 'auto', dealer: 'auto', works: 'works', build: 'build', warehouse: 'warehouse', farm: 'farm', livestock: 'herd',
  crops: 'grow', nature: 'grow', retail: 'shop', music: 'music', print: 'print', art: 'art', ceramics: 'art', design: 'build', stage: 'art', media: 'tech',
  food: 'food', coffee: 'coffee', library: 'library', compute: 'tech', engineer: 'build',
};

const GOODS: [RegExp, Line][] = [
  [/comic/, 'comics'], [/video game|retro game|gaming/, 'video'], [/trading card/, 'trading'], [/\btoys?\b|hobby|\bgames?\b/, 'games'],
  [/vape|smok|tobacc|cigar/, 'tobacco'], [/cannabis|dispensary|nuera/, 'herb'], [/beauty|cosmetic|salon|hair|barber/, 'beauty'],
  [/book/, 'books'], [/liquor|spirits/, 'liquor'], [/\bwine/, 'wine'], [/\bpets?\b/, 'pets'], [/yarn|knit/, 'yarn'], [/craft/, 'crafts'],
  [/phone|wireless|electronic|computer/, 'devices'], [/paint/, 'paint'], [/hardware|\btools?\b/, 'tools'], [/sport|outdoor/, 'gear'],
  [/gift/, 'gifts'], [/pharm|drug/, 'remedies'], [/grocer|market|food|convenience/, 'general'],
];

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/_/g, ' ');

const TENANTS: Trade[] = ['suite', 'law', 'finance', 'counsel', 'suite'];

export interface Who { trade: Trade; work: Work; line: Line; name: string }

export function whoIn(f: Floor, r: PRoom): Who {
  const work = workOf(f, r), type = senseOf(f).type, host = low(f.b?.name || f.L.name), room = low(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
  const own = r.src.tenant ? f.tenant(r.src.tenant) : undefined, all = f.tenants ?? [];
  const t: Business | undefined = own ?? (all.length === 1 && !/^(apartments|worship|civic)$/.test(f.use) ? all[0] : undefined);
  const cat = low(t?.category), said = `${low(t?.subcategory)} ${low(t?.name ?? (typeof r.src.tenant === 'string' ? r.src.tenant.replace(/-/g, ' ') : ''))} ${t && all.length > 1 ? '' : host}`;
  const place = (t && tenantType(t)) || type;
  let trade: Trade = FROM[work] ?? 'home';
  if (work === 'office' || work === 'admin') {
    if (/rectory|parsonage|manse|parish/.test(host)) trade = 'church';
    else if (/shelter|safe house|recovery/.test(host) || type === 'shelter' || type === 'community') trade = 'community';
    else if (cat === 'bar' || place === 'bar') trade = 'bar';
    else if (/\bchase\b|bank/.test(host)) trade = 'finance';
    else if (/farm/.test(room) && f.use !== 'house') trade = 'farm';
    else if (f.use === 'commercial') trade = t && cat !== 'office' ? 'shop' : 'suite';
  }
  if (trade === 'works' || trade === 'warehouse' || trade === 'shop' || trade === 'auto' || trade === 'build') {
    if (type === 'parking' || /parking/.test(said)) trade = 'parking';
    else if (/locksmith/.test(said)) trade = 'locks';
    else if (/bicycle|bikes?(shop|\b)|bike (shop|center)|\bcyclery/.test(said)) trade = 'bikes';
    else if (/chiller|power plant|heating plant|utility|substation|water (plant|treatment)|at&t|telecom/.test(said) || type === 'utility') trade = 'plant';
    else if (/(tv|electronic|phone|computer).*repair|tv service|repair.*(phone|computer|electronic)/.test(said)) trade = 'tech';
    else if (/food stores|food pantry/.test(said)) trade = 'grocery';
    else if (/electric(al)?\b|electrician/.test(said) && !/electric (car|vehicle|auto)/.test(said)) trade = 'electric';
    else if (/plumb|hvac|heating|cooling|air condition/.test(said)) trade = 'plumb';
    else if (/woodwork|cabinet|millwork|carpent|lumber/.test(said)) trade = 'woodshop';
    else if (trade === 'auto' && /car ?wash|detailing/.test(said) && !/repair|towing|tire/.test(said)) trade = 'wash';
  }
  if (trade === 'plant' && /control room/.test(room)) trade = 'control';
  if (trade === 'church' && /latter.day|\blds\b|mormon/.test(host)) trade = 'ward';
  else if (trade === 'church' && /sacristy|vestry/.test(room)) trade = 'sacristy';
  if ((trade === 'farm' || trade === 'herd') && /sheet metal|machine|maintenance|shop/.test(host)) trade = 'works';
  if (trade === 'shop' || trade === 'art') {
    if (/tailor|alteration|embroider|sewing|cloth|apparel|boutique|dry.?clean/.test(said)) trade = 'tailor';
    else if (/jewel/.test(said)) trade = 'jewel';
    else if (cat === 'salon' || place === 'salon' || /salon|barber|haircut/.test(said)) trade = 'salon';
    else if (/furnitur|furnishing|flooring|interiors|mattress|upholster|carpet|drape|window treatment|blinds/.test(said)) trade = 'furnish';
    else if (/grocery|convenience/.test(cat) || place === 'grocery' || /supermarket|grocer|\bmarket\b/.test(said)) trade = 'grocery';
    else if (/craft/.test(said)) trade = 'shop';
  }
  if (trade === 'food' && (cat === 'bar' || place === 'bar')) trade = 'bar';
  if (trade === 'sport' && /basketball|athletic|coach|football|volleyball|training center/.test(`${host} ${room}`)) trade = 'coach';
  if (trade === 'fire' && /maintenance/.test(`${host} ${room}`)) trade = 'works';
  if (trade === 'leasing') {
    const around = `${said} ${all.map((q) => low(q.subcategory)).join(' ')}`;
    if (/\bbank\b/.test(room)) trade = 'finance';
    else if (/senior living|supportive living|assisted living|retirement/.test(around)) trade = 'seniors';
    else if ((type === 'restaurant' || type === 'bar') && !/leas|manag|property/.test(room)) trade = type === 'bar' ? 'bar' : 'food';
  }
  if (trade === 'leasing') {
    if (/faculty|university (suite|office)|school of/.test(room)) trade = 'faculty';
    else if (/health center|clinic/.test(room)) trade = 'clinic';
    else if (/learning lab|volunteer|community/.test(room)) trade = 'community';
    else if (/leased office|office suite|floor suites/.test(room) && !/leas|manage|property/.test(room.replace(/leased office/, ''))) trade = 'suite';
  }
  if (trade === 'suite') trade = TENANTS[(r.i * 7 + Math.floor(makeRng(5, `suite:${f.b.id}`)() * 5)) % TENANTS.length];
  const line = trade === 'grocery' ? 'general' : GOODS.find(([re]) => re.test(said))?.[1] ?? (trade === 'salon' ? 'beauty' : 'general');
  const name = String(t?.name || f.b?.name || f.L.name || '').replace(/\s*\(.*\)$/, '').trim();
  const main = OUTFITS[trade].main;
  return { trade, work: typeof main === 'string' && FROM[work] !== trade ? main : work, line, name };
}
