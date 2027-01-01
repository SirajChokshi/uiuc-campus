import type { Icon } from './icons.ts';
import { barKitchen } from './ncol1/kitchens.ts';

export interface Buff {
  name: string;
  seconds: number;
  health?: number;
  stamina?: number;
}

export type Perk = 'fitness' | 'tips' | 'camera' | 'guide';

export interface Item {
  id: string;
  name: string;
  price: number;
  health?: number;
  stamina?: number;
  buff?: Buff;
  carry?: boolean;
  perk?: Perk;
}

const caffeinated: Buff = { name: 'Caffeinated', seconds: 150, stamina: 4 };
const wired: Buff = { name: 'Supercharged', seconds: 120, stamina: 8 };
const sugared: Buff = { name: 'Sugar rush', seconds: 75, stamina: 6 };
const fed: Buff = { name: 'Well fed', seconds: 150, health: 0.6, stamina: 1.5 };
const hydrated: Buff = { name: 'Hydrated', seconds: 180, stamina: 3 };
const relaxed: Buff = { name: 'Recharged', seconds: 200, health: 0.5, stamina: 3 };

const eat = (id: string, name: string, price: number, health: number, stamina: number, buff?: Buff): Item => ({ id, name, price, health, stamina, buff });
const bag = (id: string, name: string, price: number, health: number, stamina: number, buff?: Buff): Item => ({ id, name, price, health, stamina, buff, carry: true });
const perk = (id: Perk, name: string, price: number): Item => ({ id: `perk_${id}`, name, price, perk: id });

export const PERKS: Record<Perk, string> = {
  fitness: 'Sprinting drains 25% less stamina',
  tips: '+25% pay on deliveries and fares',
  camera: '+50% pay on photo challenges',
  guide: 'Keepsakes glint from further away',
};

const BAR = bag('granola', 'Granola bar', 4, 10, 35);
const ENERGY = bag('energy', 'Energy drink', 6, 0, 70, wired);
const WATER = bag('water', 'Bottled water', 3, 5, 40, hydrated);
const AID = bag('firstaid', 'First aid kit', 30, 70, 0, { name: 'Recovering', seconds: 30, health: 1 });
const BANDAGE = bag('bandage', 'Bandages', 8, 25, 0);
const SUB = bag('sandwich', 'Packed sandwich', 10, 35, 20);

export const CATALOGS = {
  coffee: { label: 'Coffee shop', verb: 'Order at', icon: 'coffee', items: [
    eat('drip', 'Drip coffee', 4, 5, 45, caffeinated), eat('latte', 'Latte', 6, 8, 60, caffeinated),
    eat('coldbrew', 'Cold brew', 6, 0, 80, wired), eat('muffin', 'Blueberry muffin', 4, 15, 10), BAR] },
  tea: { label: 'Tea shop', verb: 'Order at', icon: 'coffee', items: [
    eat('boba', 'Boba milk tea', 7, 10, 55, caffeinated), eat('matcha', 'Matcha latte', 6, 5, 50, relaxed),
    eat('fruittea', 'Mango fruit tea', 6, 8, 45, sugared)] },
  restaurant: { label: 'Restaurant', verb: 'Eat at', icon: 'food', items: [
    eat('soup', 'Soup of the day', 7, 25, 10), eat('plate', 'House special', 16, 60, 30, fed),
    eat('platter', 'Big platter', 26, 100, 50, fed), SUB] },
  pizza: { label: 'Pizza', verb: 'Eat at', icon: 'food', items: [
    eat('slice', 'Slice of pizza', 4, 20, 10), eat('pie', 'Personal pizza', 12, 55, 25, fed),
    eat('knots', 'Garlic knots', 6, 20, 20), bag('leftovers', 'Leftover slice', 5, 20, 10)] },
  fast: { label: 'Quick bites', verb: 'Eat at', icon: 'food', items: [
    eat('fries', 'Fries', 4, 15, 15), eat('combo', 'Combo meal', 12, 50, 35, fed),
    eat('soda', 'Large soda', 3, 0, 30, sugared), bag('snackwrap', 'Snack wrap', 5, 20, 15)] },
  sandwich: { label: 'Deli', verb: 'Eat at', icon: 'food', items: [
    eat('halfsub', 'Half sub', 7, 30, 15), eat('wholesub', 'Footlong sub', 12, 55, 30, fed), SUB] },
  burrito: { label: 'Mexican', verb: 'Eat at', icon: 'food', items: [
    eat('tacos', 'Street tacos', 9, 40, 20), eat('burrito', 'Giant burrito', 13, 65, 30, fed),
    eat('chips', 'Chips and salsa', 5, 15, 15)] },
  noodles: { label: 'Noodles', verb: 'Eat at', icon: 'food', items: [
    eat('ramen', 'Bowl of noodles', 13, 55, 35, fed), eat('dumplings', 'Dumplings', 7, 30, 15),
    eat('greentea', 'Hot green tea', 3, 5, 35, caffeinated)] },
  chicken: { label: 'Chicken', verb: 'Eat at', icon: 'food', items: [
    eat('tenders', 'Chicken tenders', 10, 45, 25, fed), eat('wings', 'Wings', 12, 50, 30, fed),
    eat('lemonade', 'Lemonade', 3, 5, 30, sugared)] },
  asian: { label: 'Asian kitchen', verb: 'Eat at', icon: 'food', items: [
    eat('ricebowl', 'Rice bowl', 12, 50, 30, fed), eat('rolls', 'Spring rolls', 6, 20, 15),
    eat('curry', 'Curry platter', 16, 70, 35, fed), eat('greentea', 'Hot green tea', 3, 5, 35, caffeinated)] },
  mediterranean: { label: 'Mediterranean', verb: 'Eat at', icon: 'food', items: [
    eat('shawarma', 'Shawarma wrap', 11, 50, 30, fed), eat('falafel', 'Falafel plate', 10, 45, 25),
    eat('hummus', 'Hummus and pita', 5, 20, 15)] },
  fresh: { label: 'Fresh bowls', verb: 'Eat at', icon: 'food', items: [
    eat('grainbowl', 'Grain bowl', 12, 50, 30, fed), eat('salad', 'Big salad', 10, 40, 20), WATER] },
  bbq: { label: 'Barbecue', verb: 'Eat at', icon: 'food', items: [
    eat('bbqplate', 'Barbecue platter', 16, 70, 30, fed), eat('cornbread', 'Cornbread', 3, 12, 15)] },
  bakery: { label: 'Bakery', verb: 'Order at', icon: 'food', items: [
    eat('donut', 'Glazed donut', 3, 10, 30, sugared), eat('bagel', 'Bagel with cream cheese', 5, 25, 25),
    eat('drip', 'Drip coffee', 4, 0, 45, caffeinated), bag('cookie', 'Oatmeal cookie', 3, 10, 25)] },
  dessert: { label: 'Sweets', verb: 'Treat yourself at', icon: 'food', items: [
    eat('scoop', 'One scoop', 5, 10, 35, sugared), eat('sundae', 'Sundae', 8, 20, 60, sugared),
    eat('smoothie', 'Fruit smoothie', 7, 20, 50, hydrated)] },
  bar: { label: 'Bar & grill', verb: 'Grab a bite at', icon: 'food', items: [
    eat('nachos', 'Loaded nachos', 10, 35, 20), eat('wings', 'Wings', 12, 50, 30, fed),
    eat('mocktail', 'Citrus spritzer', 7, 10, 45, relaxed), WATER] },
  grocery: { label: 'Grocery', verb: 'Shop at', icon: 'bag', items: [
    eat('fruit', 'Fresh fruit', 3, 15, 25), BAR, WATER, SUB, BANDAGE] },
  convenience: { label: 'Corner store', verb: 'Shop at', icon: 'bag', items: [
    eat('slushie', 'Slushie', 3, 5, 30, sugared), ENERGY, BAR, WATER, BANDAGE] },
  pharmacy: { label: 'Pharmacy', verb: 'Shop at', icon: 'cross', items: [
    eat('vitamins', 'Vitamin pack', 10, 20, 20, relaxed), BANDAGE, AID, ENERGY,
    perk('camera', 'Pocket camera', 80)] },
  clinic: { label: 'Clinic', verb: 'Get care at', icon: 'cross', items: [
    eat('checkup', 'Check-up', 20, 100, 100, relaxed), AID] },
  books: { label: 'Bookstore', verb: 'Browse', icon: 'book', items: [
    eat('study', 'Study break coffee', 4, 0, 45, caffeinated), BAR, perk('guide', 'Campus guidebook', 75)] },
  apparel: { label: 'Apparel', verb: 'Shop at', icon: 'bag', items: [
    perk('fitness', 'Running shoes', 150), perk('tips', 'Insulated courier backpack', 120)] },
  sports: { label: 'Sporting goods', verb: 'Shop at', icon: 'bag', items: [
    eat('sportsdrink', 'Sports drink', 4, 5, 60, hydrated), perk('fitness', 'Running shoes', 150),
    perk('tips', 'Insulated courier backpack', 120)] },
  electronics: { label: 'Electronics', verb: 'Shop at', icon: 'bag', items: [
    perk('camera', 'Pocket camera', 80), ENERGY] },
  gym: { label: 'Fitness', verb: 'Work out at', icon: 'dumbbell', items: [
    eat('workout', 'Quick workout', 10, 20, 100, { name: 'Pumped', seconds: 240, stamina: 5 }),
    eat('shake', 'Protein shake', 7, 30, 30)] },
  salon: { label: 'Self care', verb: 'Visit', icon: 'scissors', items: [
    eat('trim', 'Freshen up', 15, 25, 60, relaxed)] },
  dining: { label: 'Dining hall', verb: 'Eat at', icon: 'food', items: [
    eat('diningplate', 'Dining hall tray', 10, 60, 40, fed), eat('cereal', 'Bowl of cereal', 3, 15, 20), BAR] },
  general: { label: 'Store', verb: 'Shop at', icon: 'bag', items: [
    BAR, ENERGY, WATER, perk('guide', 'Campus guidebook', 75), perk('fitness', 'Running shoes', 150)] },
} satisfies Record<string, { label: string; verb: string; icon: Icon; items: Item[] }>;

export type ShopKind = keyof typeof CATALOGS;

export const ITEMS = new Map<string, Item>();
for (const c of Object.values(CATALOGS)) for (const i of c.items as Item[]) if (!ITEMS.has(i.id)) ITEMS.set(i.id, i);

const norm = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().replace(/[_:/=;,-]+/g, ' ') : '');

const CLOSED = /^(bank|banking|atm|finance|financial|insurance|services?|professional services?|auto|automotive|car repair|hotel|lodging|motel|apartments?|housing|property management|real estate|leasing|entertainment|office|offices|research park company|company|corporate|parking|government|education|worship|place of worship|lawyer|post office|coworking|equipment rental)$/;
const NEVER = /smoke (shop|station)|tobacco|vape|cannabis|dispensary|sunnyside|nuera|pipe shop|tattoo|piercing|adult|lovers playground|furniture|furnishing|tanning|stadium concession|clinic pharm|specialty pharm|mattress|pawn|jewel|drapery|\bpaints?\b|flooring|wholesale|supply company|plastics|equipment|vacuum|organ builders|consignment|\bcoins?\b|\brug\b|pet shop|aquarium|carlerx|prescription|outpatient pharmacy|parts store|electronic components/;
const NOT_STORE = /electric|embroidery|\brecords?\b|hardware|do it best|music|florist|engineering|acoustics/;

const COOK: [RegExp, ShopKind][] = [
  [/boba|bubble|milk tea|\bteas?\b|teahouse|teamoji|teapresso|latea|teatopia|infinitea|moge tee|chatime|sharetea/, 'tea'],
  [/pizz|domino|papa john|papa del|little caesar|manzella|d\.?p\.? dough|calzone|by the slice/, 'pizza'],
  [/chipotle|qdoba|taco|burrito|mexic|tex mex|taqueria|cantina|el toro|cactus grill|maize/, 'burrito'],
  [/ramen|noodle|\bpho\b|udon|soba|malatang|hot ?pot|wonton|kajiken|ittonken/, 'noodles'],
  [/sushi|thai|korean|chinese|china|indian|india\b|asian|teriyaki|\bpoke|wok|curry|masala|biryani|bibim|kimbap|jip ?bap|\bbap\b|tandoori|himalaya|sakanaya|szechuan|sichuan|cantonese|yunnan|dumpling|dim ?sum|japanese|vietnam|taiwan|lao\b|peking|golden harbor|panda|ko ?fusion|kaja|yatai|chaat|tofu|hibachi|tokyo|sticky rice|northern cuisine|bab plus|royal bbq|kung fu bbq/, 'asian'],
  [/mediterran|shawarma|shawerma|falafel|gyro|halal|middle east|greek|jerusalem|dubai|mezza|kebab|kabab/, 'mediterranean'],
  [/salad|grain bowl|vegetarian|vegan|forage/, 'fresh'],
  [/bbq|barbecue|barbeque|smoke ?house|smoke & ale/, 'bbq'],
  [/raising cane|chick ?fil|kfc|popeye|chicken|wingstop|\bwings\b|buffalo wild/, 'chicken'],
  [/fat ?sandwich/, 'fast'],
  [/jimmy john|subway|potbelly|jersey mike|firehouse|sandwich|\bdeli\b|\bsubs?\b/, 'sandwich'],
  [/bakery|bakehouse|bake ?lab|bake shop|bagel|donut|doughnut|pastry|patisserie|cookie|crumbl|cinnabon|panera|bread|patisser/, 'bakery'],
  [/burger|mcdonald|wendy|five guys|arby|culver|portillo|fast|quick|hot ?dog|corn ?dog|takeaway|take ?out|food truck/, 'fast'],
  [/creamery|ice ?cream|yogurt|yoghurt|froyo|dessert|custard|baskin|cold stone|gelato|smoothie|juice|tropical|a[cç]a[ií]|chocolate|candy|confection|sweet|cocomero/, 'dessert'],
  [/dining|cafeteria|food court|canteen|food hall/, 'dining'],
  [/restaurant|eatery|diner|bistro|grill|\bfood\b|breakfast|brunch|kitchen/, 'restaurant'],
];
const COFFEE = /coffee|caf[eéè]\b|caff[eéè]|espresso|roaster|starbucks|dunkin|caribou|dutch bros|matcha|kopi/;
const RETAIL: [RegExp, ShopKind][] = [
  [/dollar|discount|variety|general store|mart\b|ebisu|lifestyle/, 'convenience'],
  [/book|comic|stationer|games|newsagent|supply center|textbook/, 'books'],
  [/bicycle|\bbike|cycl(e|ing)|sport|outdoor|athletic|running/, 'sports'],
  [/cloth|apparel|fashion|shoe|sneaker|boutique|thrift|vintage|fan ?store|gameday|spirit|threads|twice is nice|\bhats?\b|department|gift|souvenir|merch/, 'apparel'],
  [/electronic|computer|phone|mobile|camera/, 'electronics'],
];
const first = (table: [RegExp, ShopKind][], s: string) => (s ? table.find(([re]) => re.test(s))?.[1] : undefined);
const VAGUE = new Set<ShopKind | undefined>([undefined, 'fast', 'restaurant', 'dining']);
function cuisine(sub: string, name: string): ShopKind | undefined {
  const k = /bakery/.test(sub) && !/family|and bakery/.test(sub) ? 'bakery' : first(COOK, sub), n = first(COOK, name);
  if (k === 'bakery' && /family restaurant/.test(sub)) return 'restaurant';
  return VAGUE.has(k) && n && !VAGUE.has(n) ? n : k ?? n;
}

export interface ShopSource { category?: string; name: string; brand?: string; subcategory?: unknown; cuisine?: unknown }

const SIGNAGE: Record<string, ShopKind> = { boba: 'tea', dessert: 'dessert', bakery: 'bakery', cafe: 'coffee', pizza: 'pizza', fastfood: 'fast', asian: 'asian',
  restaurant: 'restaurant', pharmacy: 'pharmacy', convenience: 'convenience', grocery: 'grocery', books: 'books', apparel: 'apparel', electronics: 'electronics', gym: 'gym' };

export function shopKind(b: ShopSource, signed?: string): ShopKind | null {
  const k = classify(b);
  if (!signed) return k;
  if (signed === 'smoke' || signed === 'tattoo') return null;
  const hint = SIGNAGE[signed];
  if (!hint) return k;
  if (k === 'restaurant' || k === 'fast') return hint === 'restaurant' || hint === 'fast' ? k : hint;
  return k === 'general' || (!k && !b.category) ? hint : k;
}

function classify(b: ShopSource): ShopKind | null {
  const raw = String(b.category ?? '');
  const cat = norm(raw.replace(/^(amenity|shop|leisure|tourism|healthcare)[=:]/, '')).trim();
  const name = `${b.brand ?? ''} ${b.name}`.toLowerCase().replace(/[-_]/g, ' ');
  const sub = `${norm(b.cuisine)} ${norm(b.subcategory)}`.trim();
  const any = `${sub} ${name}`;
  const food = () => (/^(cafe|coffee)/.test(sub) && VAGUE.has(first(COOK, name)) ? 'coffee' : cuisine(sub, name)) ?? (COFFEE.test(any) ? 'coffee' : undefined);
  if (CLOSED.test(cat) || NEVER.test(sub) || NEVER.test(name)) return null;

  if (/dining|cafeteria|canteen/.test(cat)) return food() ?? 'dining';
  if (/pharma|chemist|drug/.test(cat) || /\bcvs\b|walgreen/.test(name)) return 'pharmacy';
  if (/liquor|alcohol|spirits|beverage/.test(cat)) return /convenience/.test(sub) ? 'convenience' : null;
  if (/grocer|supermarket/.test(cat)) return 'grocery';
  if (/^health|health ?care|medical|doctor|hospital|clinic|urgent/.test(cat)) return !/pediatric/.test(any) && (cat === 'hospital' || /urgent|convenient care|immediate care|walk in|student health|mckinley health/.test(any)) ? 'clinic' : null;
  if (/convenience|^gas|fuel|kiosk/.test(cat)) return 'convenience';
  if (/night ?club|karaoke/.test(`${cat} ${sub} ${name}`)) return null;
  if (/\bbar\b|\bpub\b|brew|tavern|night ?club|lounge|cocktail/.test(cat)) return /pizz/.test(any) ? 'pizza' : !sub || /pub|grill|sports|college|tavern|irish|dive/.test(sub) ? 'bar' : barKitchen(sub, (t) => first(COOK, t));
  if (/gym|fitness|yoga|recreation|climbing/.test(cat)) return 'gym';
  if (/hair|barber|salon|\bspa\b|beauty|massage|nail/.test(cat)) return 'salon';
  if (/tea\b|boba/.test(cat)) return 'tea';
  if (COFFEE.test(cat)) {
    const k = cuisine(sub, name);
    if (k === 'tea' && !/(coffee|cafe) and/.test(sub)) return 'tea';
    if (/matcha/.test(any)) return 'coffee';
    if (/diner|lunch/.test(sub)) return k && !VAGUE.has(k) ? k : 'restaurant';
    if ((k === 'bakery' && !/coffee/.test(sub)) || k === 'dessert') return k;
    if (k && !VAGUE.has(k) && k !== 'tea' && k !== 'bakery' && !/coffee|espresso|style|caffe/.test(any)) return k;
    return 'coffee';
  }
  if (/^(store|shop|retail|retail store|general|other|misc|business)?$/.test(cat)) {
    if (/grocer|supermarket/.test(any) || /^(target|walmart)\b/.test(b.name.toLowerCase())) return 'grocery';
    if (/coffee|\btea\b/.test(sub)) return /boba|bubble/.test(sub) ? 'tea' : 'coffee';
    const k = first(RETAIL, sub) ?? first(RETAIL, name);
    if (k) return k;
    if (!cat || cat === 'other' || cat === 'misc' || cat === 'business') return food() ?? null;
    if (NOT_STORE.test(name)) return null;
    return sub ? null : 'general';
  }
  const own = first(COOK, cat);
  if (own && (own === 'restaurant' || /fast ?food|quick|take/.test(cat))) {
    if (/cafeteria/.test(sub)) return 'dining';
    const k = cuisine(sub, name) ?? (!sub && COFFEE.test(name) ? 'coffee' : undefined);
    return !k || k === 'restaurant' ? own : k;
  }
  if (own === 'dessert') return [first(COOK, sub), first(COOK, name)].includes('bakery') ? 'bakery' : 'dessert';
  return own ?? first(RETAIL, cat) ?? (/^shop[=:]/.test(raw) ? 'general' : null);
}

export const FOOD: ReadonlySet<ShopKind> = new Set(['restaurant', 'pizza', 'fast', 'sandwich', 'burrito', 'noodles', 'chicken', 'asian', 'mediterranean', 'fresh', 'bbq', 'bakery']);
export const SNACKS: ReadonlySet<ShopKind> = new Set([...FOOD, 'coffee', 'tea', 'dessert', 'convenience', 'grocery', 'dining']);
