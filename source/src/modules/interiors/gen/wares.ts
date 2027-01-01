
import { knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts, Item } from '../furnish.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { branded } from './brands.ts';
import { zoneOf } from './spacing.ts';

export type Trade = 'bikes' | 'scooters' | 'furniture' | 'rugs' | 'flooring' | 'drapes' | 'lighting' | 'music' | 'records' | 'jewelry' | 'pawn'
  | 'eyewear' | 'smoke' | 'locksmith' | 'hats' | 'plants' | 'games' | 'tech' | 'hardware' | 'paint' | 'clothing' | 'thrift' | 'yarn' | 'skate'
  | 'appliances' | 'print' | 'glazing' | 'health' | 'beauty' | 'gourmet' | 'gifts' | 'liquor';

export type Goods = 'jewelry' | 'coins' | 'cards' | 'pipes' | 'tobacco' | 'frames' | 'devices' | 'games' | 'crafts' | 'candles' | 'cartons'
  | 'paint' | 'beauty' | 'remedies' | 'yarn' | 'bottles' | 'hats' | 'media' | 'gear' | 'cloth' | 'plants' | 'flowers' | 'machines' | 'liquor';

 
const TRADES: [Trade | 'food' | 'books', RegExp][] = [
  ['liquor', /\bliquors?\b|wine (shop|store|merchant)|bottle shop|beer (store|depot)|spirits (shop|store)/],
  ['food', /lifestyle store|grocery|supermarket/],
  ['bikes', /bicycle|\bbikes?\b|bike ?shop|bikelab|\bcycl(e|ing)\b/],
  ['scooters', /scooter|moped|motorcycle/],
  ['hats', /\bhats?\b|hat ?shop|milliner/],
  ['locksmith', /locksmith|\blocks?\b|\bkeys? (sales|cutting)/],
  ['pawn', /\bpawn/],
  ['jewelry', /jewel|silversmith|\bcoins?\b|bullion|stamp (and|&|shop)/],
  ['eyewear', /eyewear|optic|optometr|eyeglass/],
  ['smoke', /\bsmoke|smok(ing|ers)\b|\bvapes?\b|tobacc|cigar|pipe shop|head ?shop/],
  ['music', /musical|music (shop|store)|guitar|instrument|piano (store|shop|showroom)/],
  ['rugs', /\brugs?\b|rug (store|gallery)/],
  ['flooring', /flooring|\bcarpets?\b|tile (store|showroom)/],
  ['drapes', /drapery|drapes|window treatment|curtain|blinds/],
  ['lighting', /lighting|chandelier showroom/],
  ['records', /\brecords?\b|\bcds?\b|vinyl (shop|store|record)|record (store|shop)|cassettes/],
  ['skate', /\bskate/],
  ['yarn', /\byarns?\b|\bknit|fabric|quilt/],
  ['paint', /\bpaints?\b/],
  ['print', /print(ing|ers?)\b|copy shop|sign shop/],
  ['glazing', /glazing|glass (shop|contractor|company)|window and door|design showroom/],
  ['games', /\bgames?\b|comics?\b|\btoys?\b|hobby|trading card|collectible/],
  ['tech', /electronic|computer|\bphones?\b|wireless|cellular|\btech\b|radio|camera (shop|store)/],
  ['appliances', /vacuum|appliance|sewing machine/],
  ['hardware', /hardware|\btools?\b|\bparts\b|small engine|plumb|electric(al)? supply|industrial|wholesale|plastics|hvac|lumber/],
  ['health', /pharm|drug ?store|medical|apothecary/],
  ['beauty', /beauty|cosmetic|perfume/],
  ['thrift', /thrift|consign|second-?hand/],
  ['clothing', /cloth|apparel|fashion|\b(mens|womens|sports|street|active|formal)'?s?wear|\bshoes?\b|uniforms?\b|tailor|alteration/],
  ['furniture', /furniture|furnishing|mattress|antique|mid-century|salvage|home decor/],
  ['gifts', /gift (shop|store)/],
  ['plants', /\bplants?\b|houseplant|florist|flowers?\b|garden cent/],
  ['gourmet', /olive oil|vinegar|gourmet|spice|\btea (and|shop)|refill|zero-waste/],
  ['food', /grocer|supermarket|convenience|\bbeer\b|\bwine\b|butcher|\bmeats?\b|snack|pantry|\bfoods?\b|\bdeli\b|coffee|bakery|candy|\bmarket\b/],
  ['books', /book/],
  ['gifts', /gifts?\b|candle|home goods|housewares|craft|souvenir|novelt|decor|baza+r|stationer|metaphysic|crystals?|glasswork|art glass|handmade|pottery/],
];
const classify = (text: string) => (text.trim() ? TRADES.find(([, re]) => re.test(text))?.[0] : undefined);

export const listed = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(String(f?.item ?? ''))) : []);
const rawOf = (r: PRoom) => String(r.src.furnishingSet || r.src.kind).toLowerCase();
const textOf = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
const FOOD_CATS = /^(grocery|convenience|restaurant|fast_food|dessert|campus_dining|bar)$/;

const MIXES: Partial<Record<Trade | 'food' | 'books', string[]>> = { gifts: ['games'], hardware: ['lighting', 'paint'], books: ['tech'], food: ['gifts'] };

export function tradeIn(r: PRoom, o: FurnishOpts): Trade | undefined {
  if (r.kind !== 'shop') return undefined;
  const t = r.src.tenant ? o.tenant?.(r.src.tenant) : undefined, cat = (t?.category ?? '').toLowerCase();
  if (cat === 'liquor') return 'liquor';
  if (cat === 'convenience') return classify((t?.subcategory ?? '').toLowerCase()) === 'liquor' ? 'liquor' : undefined;
  if (cat === 'grocery' || rawOf(r) === 'grocery_floor') return undefined;
  const own = classify(String(r.src.name ?? '').toLowerCase()) ?? classify(textOf(r)), firm = classify((t?.subcategory ?? '').toLowerCase());
  let what = firm && !(own && MIXES[firm]?.includes(own)) ? firm : own ?? classify(String(r.src.tenant ?? '').toLowerCase().replace(/-/g, ' '));
  if (FOOD_CATS.test(cat) && what !== 'gifts') return undefined;
  if (!what) {
    const l = listed(r), has = (w: string) => l.includes(w);
    if (has('bike_rack')) what = 'bikes';
    else if (has('jewelry_case')) what = 'jewelry';
    else if (has('sofa') && (has('bed') || has('armchair'))) what = 'furniture';
    else if (has('clothing_rack') && !has('cooler_case')) what = 'clothing';
  }
  return !what || what === 'food' || what === 'books' ? undefined : what;
}

export type Desk = 'checkout' | 'supply' | 'library' | 'pharmacy' | 'nurse' | 'laundry' | 'tickets';

const EATS = /^(restaurant|fast_food|cafe|dessert|campus_dining|bar)$/;
const MEALS = /coffee|caf[eé]\b|bakery|snack|espresso|barista|\bbar\b|bistro|food|juice|smoothie|pizza|ice cream|sandwich|cafeteria|canteen|eatery/;
const SUPPLY_HOSTS = /warehouse|industrial|workshop/;
const SERVICE = /clean|laundr|contract|box office|ticket|\btrade\b|sales counter|parts|rental|drop-?off|repair|customer service|service desk|information desk|member services/;

export function deskIn(plan: Plan, r: PRoom, o: FurnishOpts): Desk | undefined {
  if (r.kind !== 'counter') return undefined;
  const raw = rawOf(r), name = String(r.src.name ?? '').toLowerCase(), t = r.src.tenant ? o.tenant?.(r.src.tenant) : undefined, cat = (t?.category ?? '').toLowerCase();
  const text = textOf(r), firm = (t?.subcategory ?? '').toLowerCase(), l = listed(r);
  if (EATS.test(cat) || MEALS.test(text) || l.some((w) => /^(menu_board|serving_counter|food_stall|espresso_machine|salad_bar|grill)$/.test(w))) return undefined;
  if (/nurse/.test(raw)) return /pharm/.test(name) ? 'pharmacy' : 'nurse';
  if (/pharm/.test(raw) || /pharmac|medication/.test(`${text} ${firm} ${cat}`)) return 'pharmacy';
  if (/circulation/.test(raw)) return 'library';
  if (/box office|ticket/.test(text) || l.includes('ticket_window')) return 'tickets';
  if (/dry.?clean|laundr|cleaners/.test(`${text} ${firm}`) || plan.host === 'laundry') return 'laundry';
  const supply = /trade counter|contract|parts|supply|wholesale|rental|repair|drop-?off|equipment|print|gear/.test(`${text} ${firm}`) || SUPPLY_HOSTS.test(plan.host);
  if (/checkout/.test(raw)) return supply ? 'supply' : 'checkout';
  if (raw === 'servery') return undefined;
  const other = !!cat && !/^(grocery|convenience|entertainment)$/.test(cat);
  if (SERVICE.test(text) || (raw !== 'concession' && (other || SUPPLY_HOSTS.test(plan.host)))) return supply ? 'supply' : 'checkout';
  return undefined;
}

export const curated = (plan: Plan, r: PRoom) => !!((r.src as { curated?: unknown }).curated || (r.src.space as { curated?: unknown } | undefined)?.curated || (r as { curated?: unknown }).curated || (plan.floor as { curated?: unknown }).curated);

export function openToTrades(plan: Plan, r: PRoom, o: FurnishOpts): boolean {
  const s = r.src, sp = s.space, q = branded(r);
  if ((r.kind !== 'shop' && r.kind !== 'counter') || (q && q.role !== 'keep') || r.look?.set || r.faces || s.unit || s.home) return false;
  if (sp || zoneOf(r) || curated(plan, r) || sportOf(s, r.kind)) return false;
  return !(o.building === 'osm:way/138519998' && plan.floor.level === 0);
}

export const kindOf = (w: string) => knownKind(w) ?? w;

 
export const WARES = {
  till: ['counter', [2.2, 1.0, 0.7]],
  showcase: ['display_case', [1.8, 1.0, 0.6]],
  casetill: ['counter', [1.8, 1.0, 0.6]],
  cabinet: ['wall_shelf', [1.6, 2.1, 0.45]],
  shelving: ['wall_shelf', [1.8, 2.0, 0.45]],
  aisle: ['gondola', [2.4, 1.45, 0.9]],
  island: ['display_table', [1.6, 0.85, 0.9]],
  bikes: ['display_table', [2.0, 1.05, 1.8]],
  bikewall: ['wall_shelf', [2.2, 2.4, 0.45]],
  repair: ['workbench', [1.8, 1.6, 0.7]],
  scooters: ['display_table', [2.0, 1.15, 1.8]],
  guitars: ['wall_shelf', [2.0, 2.3, 0.35]],
  amps: ['display_table', [1.6, 0.9, 0.7]],
  keys: ['display_table', [1.3, 1.0, 0.5]],
  drums: ['display_table', [1.9, 1.3, 1.5]],
  crates: ['display_table', [2.0, 1.0, 1.1]],
  sleeves: ['wall_shelf', [1.8, 2.1, 0.4]],
  keywall: ['wall_shelf', [1.8, 2.1, 0.3]],
  framewall: ['wall_shelf', [1.6, 2.1, 0.3]],
  decks: ['wall_shelf', [2.0, 2.3, 0.35]],
  chips: ['wall_shelf', [2.0, 2.1, 0.4]],
  screens: ['wall_shelf', [2.4, 2.2, 0.45]],
  samples: ['display_table', [1.6, 1.5, 0.8]],
  boards: ['wall_shelf', [2.0, 2.1, 0.4]],
  rugpile: ['display_table', [1.8, 0.7, 1.3]],
  rugrack: ['wall_shelf', [2.2, 2.3, 0.5]],
  curtains: ['wall_shelf', [2.0, 2.4, 0.4]],
  drapebay: ['display_table', [1.8, 2.1, 0.8]],
  lamps: ['display_table', [1.6, 1.4, 0.9]],
  sconces: ['wall_shelf', [2.0, 2.3, 0.5]],
  flora: ['cooler', [2.0, 2.1, 0.75]],
  vacuums: ['display_table', [1.8, 1.2, 0.6]],
  plotter: ['printer', [1.7, 1.2, 0.7]],
  panes: ['display_table', [1.6, 1.9, 0.9]],
  beerwall: ['cooler', [2.4, 2.3, 0.85]],
  cases: ['display_table', [1.3, 1.15, 1.0]],
  seats: ['bench', [1.8, 0.8, 0.6]],
  desk: ['reception', [2.6, 1.1, 0.85]],
  window: ['counter', [3.2, 2.4, 0.75]],
  nurses: ['reception', [2.8, 1.15, 0.9]],
  clinic: ['desk', [2.6, 1.0, 1.4]],
  cart: ['cabinet', [0.8, 1.0, 0.5]],
  supplies: ['cabinet', [1.2, 1.9, 0.5]],
  holds: ['shelf', [1.8, 2.0, 0.45]],
  bookcart: ['shelf', [1.0, 1.05, 0.45]],
  bins: ['shelf', [2.0, 2.1, 0.55]],
  garments: ['clothes_rack', [2.4, 1.9, 0.7]],
  tickets: ['counter', [2.2, 2.4, 0.75]],
} satisfies Record<string, [string, [number, number, number]]>;
export type Ware = keyof typeof WARES;

export type Wared = Item & { fix?: string };
export function ware(what: Ware, room: number, goods: Goods = 'crafts', c = 0x8a6444, size?: [number, number, number]): Wared {
  const [kind, s] = WARES[what], [w, h, d] = size ?? s;
  return { kind, src: kind, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: 0, room, fix: `${what}~${goods}~${c.toString(16)}` };
}
export const wareOf = (it: Wared) => (it.fix?.includes('~') ? (it.fix.split('~')[0] as Ware) : undefined);

export const GOODS: Record<Trade, Goods> = {
  bikes: 'gear', scooters: 'gear', furniture: 'crafts', rugs: 'crafts', flooring: 'crafts', drapes: 'cloth', lighting: 'crafts', music: 'gear', records: 'media',
  jewelry: 'jewelry', pawn: 'devices', eyewear: 'frames', smoke: 'pipes', locksmith: 'cartons', hats: 'hats', plants: 'plants', games: 'games', tech: 'devices',
  hardware: 'cartons', paint: 'paint', clothing: 'cloth', thrift: 'crafts', yarn: 'yarn', skate: 'cloth', appliances: 'machines', print: 'cartons',
  liquor: 'liquor', glazing: 'crafts', health: 'remedies', beauty: 'beauty', gourmet: 'bottles', gifts: 'crafts',
};
