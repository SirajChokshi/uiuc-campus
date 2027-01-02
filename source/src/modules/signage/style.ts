import type { ExactBays } from './storefronts/exact-bays.ts';
import type { Business } from '../../core/data.ts';
import { MARKS } from './brand-logos/marks.ts';
import type { Form, Mount } from './controls.ts';
import type { PatioGarden } from './garden-site.ts';
import type { BrandedStyle } from './brand-logos/sign.ts';
import { applyBrand, findBrand, normalize } from './brands.ts';
import { contrast, hashStr, luma, mixHex, mulberry, parseColor, pick, readableOn, rgb, shade, type Rng } from './util.ts';

export type FontKey = 'cond' | 'geo' | 'italic' | 'serif' | 'script' | 'slab' | 'bebas' | 'fat' | 'round' | 'classic' | 'hand' | 'vintage' | 'soft' | 'thin' | 'black' | 'marker' | 'fraktur';

export const FONTS: Record<FontKey, [file: string, fallback: string]> = {
  cond: ['oswald-600-normal', 'bold {s}px "Arial Narrow", Impact, sans-serif'],
  geo: ['montserrat-700-normal', 'bold {s}px "Helvetica Neue", Arial, sans-serif'],
  italic: ['montserrat-800-italic', 'italic bold {s}px Arial, sans-serif'],
  serif: ['playfair-display-700-normal', 'bold {s}px Georgia, serif'],
  script: ['pacifico-400-normal', 'italic bold {s}px "Brush Script MT", cursive'],
  slab: ['roboto-slab-700-normal', 'bold {s}px Rockwell, Georgia, serif'],
  bebas: ['bebas-neue-400-normal', 'bold {s}px Impact, "Arial Narrow", sans-serif'],
  fat: ['alfa-slab-one-400-normal', '900 {s}px Rockwell, Georgia, serif'],
  round: ['nunito-800-normal', 'bold {s}px "Arial Rounded MT Bold", Verdana, sans-serif'],
  classic: ['cinzel-700-normal', 'bold {s}px "Times New Roman", serif'],
  hand: ['caveat-700-normal', 'bold {s}px "Comic Sans MS", cursive'],
  vintage: ['lobster-400-normal', 'italic bold {s}px Georgia, serif'],
  soft: ['poppins-600-normal', '600 {s}px Verdana, sans-serif'],
  thin: ['raleway-400-normal', '300 {s}px "Helvetica Neue", Arial, sans-serif'],
  black: ['archivo-black-400-normal', '900 {s}px "Arial Black", sans-serif'],
  marker: ['permanent-marker-400-normal', 'bold {s}px "Comic Sans MS", cursive'],
  fraktur: ['unifrakturcook-700-normal', 'bold {s}px "Old English Text MT", "UnifrakturCook", serif'],
};

const BLACKLETTER = /fraktur|black[ _-]?letter|old[ _-]?english/;
export const cased = (t: string, k: FontKey) => (k === 'fraktur' ? t.replace(/\p{Lu}[\p{Lu}'’]+/gu, (w) => w[0] + w.slice(1).toLowerCase()) : t);

export type IconKey = 'none' | 'cup' | 'boba' | 'fork' | 'pizza' | 'burger' | 'beer' | 'martini' | 'cone' | 'loaf' | 'bowl' | 'bag' | 'cart' | 'cross' | 'scissors' | 'book' | 'dumbbell' | 'diamond' | 'target' | 'arch' | 'bell' | 'globe' | 'leaf' | 'home' | 'paw' | 'bike' | 'note' | 'drop' | 'mono' | 'star';

export type Kind = 'cafe' | 'boba' | 'restaurant' | 'asian' | 'fastfood' | 'pizza' | 'bar' | 'club' | 'bakery' | 'dessert' | 'store' | 'apparel' | 'grocery' | 'convenience' | 'liquor' | 'pharmacy' | 'books' | 'electronics' | 'salon' | 'tattoo' | 'bank' | 'clinic' | 'office' | 'gym' | 'hotel' | 'service' | 'laundry' | 'auto' | 'fuel' | 'venue' | 'flowers' | 'smoke' | 'civic' | 'housing';

export type SignKind = 'channel' | 'lightbox' | 'painted' | 'neon' | 'halo' | 'letters' | 'marquee';
export type AwningKind = 'none' | 'shed' | 'dome' | 'canopy' | 'striped' | 'open';
export type Scene = 'dining' | 'cafe' | 'fastfood' | 'bar' | 'bakery' | 'shelves' | 'apparel' | 'salon' | 'office' | 'gym' | 'books' | 'flowers' | 'asian' | 'laundry' | 'boba' | 'garage' | 'griddle' | 'counter' | 'pizzeria' | 'grill' | 'spice' | 'market' | 'tech' | 'goods' | 'barber' | 'lobby';

export const VARIANTS: Record<Scene, number> = { dining: 3, cafe: 3, fastfood: 3, bar: 3, bakery: 2, shelves: 2, apparel: 2, salon: 2, office: 2, gym: 2, books: 2, flowers: 1, asian: 3, laundry: 1, boba: 3, garage: 1, griddle: 2, counter: 3, pizzeria: 2, grill: 3, spice: 2, market: 2, tech: 2, goods: 2, barber: 2, lobby: 1 };


export interface Run { text: string; color?: string; font?: FontKey; scale: number }

export interface Style {
  kind: Kind;
  text: string;
  sub?: string;
  short?: string;
  fg: string; bg: string; accent: string;
  frame: string;
  font: FontKey;
  track: number;
  icon: IconKey;
  sign: SignKind;
  awning: AwningKind; stripe?: string;
  awningColor: string;
  blade: 'none' | 'round' | 'rect' | 'tall';
  patio: boolean;
  board: boolean;
  neonWindow: boolean;
  planters: boolean;
  scene: Scene;
  width: number;
  hours: [number, number];
  warm: boolean;
  chain: boolean;
  sourced: boolean;
  wall?: { material: string; color: string };
  base?: string;
  livery?: { fg: string; bg: string };
  bladeBg?: string; bladeFg?: string;
  specials?: string[];
  band?: string;
  bladeText?: string;
  stack?: { cols?: number; head?: string };
  cloth?: { on: 'valance' | 'slope'; each?: boolean; style?: Style; ink?: boolean };
  extras?: Set<string>;
  observed?: boolean;
  seed: number;
  rooms?: [number, number];
  runs?: Run[];
  vertical?: 'stacked' | 'rotated'; mark?: 'only' | 'above'; outline?: string; subFont?: FontKey;
  neon?: boolean; posters?: boolean;
  bladeSet?: boolean;
  backing?: boolean;
  bandWall?: { material: string; color?: string };
  marquee?: { body: string; stripe?: string; font?: FontKey };
  look?: number;
}

interface KindDef {
  re: RegExp; scene: Scene; width: number; hours: [number, number]; icon: IconKey; fonts: FontKey[];
  pal: [string, string, string?][]; signs: SignKind[]; awning: number; blade: number; patio: number; board: number; label: string;
}

const def = (re: RegExp, label: string, scene: Scene, width: number, hours: [number, number], icon: IconKey, fonts: FontKey[], pal: [string, string, string?][], signs: SignKind[], awning: number, blade: number, patio: number, board: number): KindDef =>
  ({ re, label, scene, width, hours, icon, fonts, pal, signs, awning, blade, patio, board });

const WARM: [string, string, string?][] = [['#f3e6c9', '#5a1f1b', '#c99a45'], ['#f6efe0', '#1f3d2f', '#c8a45a'], ['#f4ead5', '#202733', '#d0873a'], ['#3a2416', '#efe3c8', '#9c3d22'], ['#fff4dc', '#a5401f', '#2b1a12']];
const CORP: [string, string, string?][] = [['#ffffff', '#1c3557', '#c8a14a'], ['#1d3550', '#e9e7e1', '#8a6d3b'], ['#ffffff', '#25463f', '#b9c7c0'], ['#e9e4d8', '#2b2d31', '#9aa4ad'], ['#ffffff', '#5b2330', '#c9b28a']];
const BRIGHT: [string, string, string?][] = [['#ffffff', '#c62f2a', '#ffd34d'], ['#ffffff', '#1f5fae', '#ffcf33'], ['#ffd23f', '#1b1b1d', '#e8412c'], ['#d4321f', '#fbf6ea', '#1f6b3a'], ['#ffffff', '#e86f1a', '#3a1c10'], ['#ffffff', '#17806d', '#ffd166']];
const PASTEL: [string, string, string?][] = [['#6b2d4a', '#f6d3dc', '#d9658f'], ['#22504a', '#cdebdd', '#3aa58a'], ['#ffffff', '#e0698f', '#ffe1ea'], ['#4a3a22', '#f7e7b4', '#d8952c'], ['#3b3f7a', '#d9ddf5', '#7b82d6']];
const NEON: [string, string, string?][] = [['#ff4d6d', '#120d14', '#46d9ff'], ['#3fe0ff', '#0c121a', '#ff5ec4'], ['#ffb347', '#140f0a', '#ff4d4d'], ['#b98cff', '#100c1a', '#4dffa6'], ['#7dffa0', '#0b140f', '#ffcf4d']];
const MODERN: [string, string, string?][] = [['#f5f1e8', '#1e1f22', '#c6a15b'], ['#22252a', '#f1eee7', '#a3583a'], ['#f2efe6', '#34504a', '#d9b77e'], ['#f7f3ea', '#8c4a32', '#f0c9a0'], ['#1f2a44', '#e6dccb', '#1f2a44'], ['#ffffff', '#2e4a7d', '#f2b544']];

const KINDS: Record<Kind, KindDef> = {
  fuel: def(/\b(fuel|gas station|petrol|charging station|ev charg)/, 'Fuel', 'shelves', 14, [0, 24], 'drop', ['geo', 'black'], BRIGHT, ['lightbox', 'channel'], 0, 0, 0, 0),
  boba: def(/\b(boba|bubble tea|bubbletea|tea|teas|milk tea|tea house|teahouse|matcha|juice|smoothie)\b/, 'Tea & Boba', 'boba', 6.5, [11, 23], 'boba', ['round', 'soft', 'geo', 'script'], [...PASTEL, ['#ffffff', '#1d1d1f', '#e7b75c'], ['#fff3df', '#7a4a2a', '#f0b25c']], ['channel', 'halo', 'lightbox'], 0.3, 0.6, 0.3, 0.5),
  dessert: def(/\b(ice cream|icecream|frozen|froyo|custard|gelato|dessert|desserts|yogurt|yoghurt|candy|sweets|chocolate|chocolatier|confectionery|creamery|shaved ice|bingsu)\b/, 'Desserts', 'boba', 7, [12, 23], 'cone', ['script', 'round', 'vintage'], PASTEL, ['channel', 'painted', 'lightbox'], 0.7, 0.6, 0.6, 0.7),
  bakery: def(/\b(bakery|bake|bakeshop|pastry|patisserie|donut|donuts|doughnut|doughnuts|bagel|bagels|cookie|cookies|cake|cakes|cupcake|bread|kolache|boulangerie)\b/, 'Bakery', 'bakery', 8, [6, 19], 'loaf', ['script', 'serif', 'vintage', 'slab'], [...WARM, PASTEL[3]], ['painted', 'channel', 'letters'], 0.8, 0.6, 0.6, 0.7),
  cafe: def(/\b(cafe|coffee|coffeeshop|coffeehouse|espresso|roasters|roastery|roasting|kaffee|latte)\b/, 'Coffee', 'cafe', 7.5, [6.5, 21], 'cup', ['serif', 'cond', 'soft', 'script', 'slab', 'vintage'], [...WARM, ...MODERN.slice(0, 3)], ['painted', 'letters', 'halo', 'channel'], 0.6, 0.7, 0.85, 0.8),
  pizza: def(/\b(pizza|pizzeria|pizzas|slice)\b/, 'Pizza', 'fastfood', 8, [11, 26], 'pizza', ['vintage', 'fat', 'slab', 'black'], [['#ffffff', '#b3261e', '#2e7d32'], ['#ffd34d', '#7d1a16', '#ffffff'], ['#c0281f', '#fbf3e2', '#2e7d32'], ['#f5efe0', '#1f5a32', '#d8402c']], ['lightbox', 'channel', 'painted'], 0.6, 0.4, 0.35, 0.5),
  fastfood: def(/\b(fast food|fastfood|takeaway|takeout|burger|burgers|sandwich|sandwiches|sub|subs|deli|wings|chicken|tacos|burrito|burritos|hot dog|hot dogs|wraps|poke|bowl|bowls|falafel|shawarma|gyro|gyros|food court|kebab)\b/, 'Eat Fresh', 'fastfood', 8, [10.5, 23], 'burger', ['black', 'cond', 'italic', 'fat', 'round', 'bebas'], BRIGHT, ['channel', 'lightbox'], 0.3, 0.4, 0.3, 0.4),
  asian: def(/\b(sushi|ramen|pho|noodle|noodles|korean|chinese|japanese|thai|vietnamese|asian|dim sum|hot ?pot|hibachi|wok|dumpling|dumplings|izakaya|teriyaki|szechuan|sichuan|hunan|udon|kbbq|k bbq|malatang|cantonese|yunnan|hainan|taiwan|korea|japan|china|vietnam|izakaya|omakase|sukiyaki|tonkatsu|kimbap|bento|lao|laotian|mongolian|nepali|malay|indonesian|tofu|seoul|tokyo|beijing|shanghai|taipei|saigon|hanoi|bangkok|osaka|kyoto|canton|taiwanese|filipino|bao|bibimbap|katsu|yakitori|teppanyaki|mandarin|szechwan|xi an|lanzhou|shabu)\b/, 'Kitchen', 'asian', 8.5, [11, 22.5], 'bowl', ['geo', 'serif', 'classic', 'marker', 'black', 'soft'], [['#ffffff', '#b3201e', '#f2c14e'], ['#f4e9d2', '#1a1a1a', '#d63a2a'], ['#f2c14e', '#6e1414', '#f2c14e'], ['#1c1c1c', '#efe6d2', '#c0392b'], ['#ffffff', '#23406b', '#f2a541'], ['#ffe9b0', '#1e4d3a', '#e8b04a']], ['channel', 'lightbox', 'halo', 'painted'], 0.45, 0.6, 0.3, 0.5),
  club: def(/\b(nightclub|night club|club|discotheque|karaoke|ktv|dance club)\b/, 'Nightlife', 'bar', 11, [20, 26], 'note', ['bebas', 'script', 'geo'], NEON, ['neon', 'neon', 'halo'], 0.2, 0.6, 0.1, 0.1),
  bar: def(/\b(bar|bars|pub|tavern|saloon|brewery|brewpub|brewing|taproom|tap|lounge|biergarten|beer ?garden|gastropub|sports bar|distillery|winery|cantina|watering hole|ale house|alehouse)\b/, 'Bar & Grill', 'bar', 11, [15, 26], 'beer', ['bebas', 'fat', 'slab', 'cond', 'vintage', 'script'], [...NEON.slice(0, 3), ['#e8c27a', '#2a1c12', '#c0392b'], ['#f1e4c3', '#173a2a', '#d4a84b'], ['#ffffff', '#13294b', '#e84a27'], ['#13294b', '#e84a27', '#ffffff']], ['neon', 'painted', 'channel', 'halo'], 0.5, 0.7, 0.6, 0.6),
  liquor: def(/\b(liquor|liquors|alcohol|wine|wines|spirits|beverages|bottle shop|beer store)\b/, 'Wine & Spirits', 'shelves', 10, [9, 24], 'martini', ['cond', 'serif', 'black'], [['#f0d9a0', '#4d1420'], ['#ffffff', '#1f3a5f', '#e0b040'], ['#ffffff', '#a3201e']], ['lightbox', 'channel'], 0.4, 0.3, 0, 0.3),
  smoke: def(/\b(smoke|tobacco|vape|vapes|cigar|hookah|e cigarette|cannabis|dispensary)\b/, 'Smoke Shop', 'shelves', 6, [10, 23], 'leaf', ['cond', 'black'], [['#8dff7a', '#141414', '#ffcf4d'], ['#f2d16b', '#2b1d14']], ['lightbox', 'neon'], 0.2, 0.3, 0, 0.3),
  restaurant: def(/\b(restaurant|restaurants|grill|grille|kitchen|bistro|eatery|diner|trattoria|osteria|taqueria|steakhouse|steak|brasserie|cafeteria|canteen|dining hall|bbq|barbecue|barbeque|dhaba|curry|food|dining|buffet|chophouse|rotisserie|cuisine|eats|creperie|crepe|brunch|breakfast)\b/, 'Restaurant', 'dining', 9.5, [11, 22], 'fork', ['serif', 'classic', 'slab', 'cond', 'vintage', 'geo'], [...WARM, ...MODERN], ['painted', 'letters', 'channel', 'halo'], 0.65, 0.55, 0.7, 0.6),
  pharmacy: def(/\b(pharmacy|drugstore|drug store|chemist|apothecary)\b/, 'Pharmacy', 'shelves', 12, [8, 21], 'cross', ['geo', 'soft'], [['#ffffff', '#c8102e'], ['#c8102e', '#ffffff'], ['#ffffff', '#1a7a5a']], ['channel', 'lightbox'], 0.2, 0.3, 0, 0.1),
  convenience: def(/\b(convenience|convenience store|minimart|mini mart|mart|market place|corner store|newsagent|variety store)\b/, 'Market', 'shelves', 9, [7, 25], 'cart', ['black', 'geo', 'cond'], BRIGHT, ['lightbox', 'channel'], 0.4, 0.3, 0, 0.4),
  grocery: def(/\b(grocery|groceries|supermarket|grocer|greengrocer|butcher|market|markets|foods|co op|coop|department store|supercenter|hypermarket)\b/, 'Grocery', 'shelves', 18, [8, 22], 'cart', ['geo', 'black', 'slab', 'round'], [['#ffffff', '#2f7d32', '#ffd54a'], ['#c62828', '#fff8e8', '#2f7d32'], ['#fff6e0', '#8a2b1d', '#e8b04a'], ...BRIGHT.slice(1, 2)], ['channel', 'lightbox'], 0.45, 0.2, 0, 0.4),
  books: def(/\b(books|book|bookstore|bookshop|stationery|stationary|comic|comics|art supply|records|record store|music store|games store|toys|gift|gifts)\b/, 'Books', 'books', 9, [9, 20], 'book', ['serif', 'slab', 'classic', 'vintage'], WARM, ['painted', 'letters', 'channel'], 0.6, 0.6, 0.1, 0.6),
  apparel: def(/\b(clothes|clothing|apparel|boutique|fashion|shoes|shoe|footwear|sportswear|sports shop|outfitters|menswear|womenswear|bridal|thrift|vintage|jewelry|jewellery|jeweler|jewelers|watch|accessories|bag|department)\b/, 'Apparel', 'apparel', 8, [10, 20], 'bag', ['thin', 'geo', 'classic', 'serif', 'bebas', 'cond'], [...MODERN, ['#ffffff', '#13294b', '#e84a27'], ['#13294b', '#f26a21', '#ffffff']], ['letters', 'channel', 'halo', 'painted'], 0.55, 0.55, 0, 0.5),
  electronics: def(/\b(electronics|mobile phone|mobile|cell ?phone|cellular|wireless|computer|telecom|phone|video games|appliance|tech)\b/, 'Electronics', 'shelves', 8, [10, 20], 'globe', ['geo', 'soft', 'cond'], [['#ffffff', '#1d1f24', '#3fa9f5'], ['#1d1f24', '#f2f2f2', '#e0442e'], ['#ffffff', '#5a2d91']], ['channel', 'lightbox'], 0.15, 0.3, 0, 0.3),
  flowers: def(/\b(florist|flowers|flower|garden centre|plants|nursery shop)\b/, 'Florist', 'flowers', 7, [9, 18], 'leaf', ['script', 'serif', 'thin'], [['#f4efe2', '#3d5a40', '#e7a3b0'], ['#3d5a40', '#f3e9dc', '#c0607a']], ['painted', 'letters'], 0.8, 0.6, 0, 0.7),
  tattoo: def(/\b(tattoo|tattoos|piercing|ink)\b/, 'Tattoo', 'salon', 6, [12, 21], 'star', ['fat', 'vintage', 'bebas', 'marker'], [['#f0e6d0', '#141414', '#c0392b'], ['#ff5a4d', '#141010', '#f0c040']], ['neon', 'painted'], 0.3, 0.6, 0, 0.4),
  salon: def(/\b(hairdresser|hair|salon|barber|barbers|barbershop|beauty|nails|nail|spa|massage|cosmetics|lash|lashes|brow|brows|wax|tanning|grooming|perfumery)\b/, 'Salon', 'salon', 7, [10, 20], 'scissors', ['thin', 'script', 'serif', 'geo', 'classic'], [...MODERN.slice(0, 2), PASTEL[0], ['#e7c98f', '#1c1c1e', '#e7c98f'], ['#ffffff', '#8e5aa8', '#f2d3ff']], ['letters', 'painted', 'channel', 'halo'], 0.5, 0.5, 0, 0.4),
  bank: def(/\b(bank|banking|credit union|atm|financial|finance|money transfer|bureau de change|loan|mortgage|payment centre)\b/, 'Bank', 'office', 12, [9, 17], 'diamond', ['geo', 'classic', 'serif'], CORP, ['channel', 'letters', 'halo'], 0.25, 0.3, 0, 0),
  clinic: def(/\b(clinic|doctor|doctors|dentist|dental|dentistry|orthodontics|orthodontist|medical|health|healthcare|hospital|dermatology|urgent care|optician|optical|optometry|optometrist|eye|vision|physical therapy|physiotherapist|chiropractor|chiropractic|veterinary|vet|animal hospital|counselling|counseling|psychotherapist|laboratory)\b/, 'Clinic', 'office', 10, [8, 17.5], 'cross', ['soft', 'geo', 'thin', 'serif'], [['#1b6a8a', '#f1f4f4', '#4fb3bf'], ['#ffffff', '#2a6f8f', '#9ad5d9'], ['#ffffff', '#3c7a6b'], ['#2f4f8f', '#eef1f5']], ['channel', 'letters', 'halo'], 0.3, 0.25, 0, 0),
  gym: def(/\b(gym|fitness|fitness centre|yoga|pilates|martial arts|karate|taekwondo|jiu jitsu|boxing|crossfit|climbing|dance studio|dance|cycling studio|sports centre|sports center|recreation)\b/, 'Fitness', 'gym', 12, [6, 22], 'dumbbell', ['bebas', 'italic', 'cond', 'black', 'geo'], [['#ffffff', '#15171a', '#ff5a1f'], ['#c6f432', '#15171a'], ['#ffffff', '#c0281f'], ['#2f4a45', '#e8e2d6']], ['channel', 'halo'], 0.15, 0.4, 0, 0.3),
  hotel: def(/\b(hotel|motel|inn|hostel|lodging|guest house)\b/, 'Hotel', 'office', 14, [0, 24], 'mono', ['classic', 'thin', 'geo', 'serif'], CORP, ['letters', 'halo', 'channel'], 0.8, 0.3, 0, 0),
  laundry: def(/\b(laundry|laundromat|dry cleaning|dry cleaners|cleaners)\b/, 'Laundry', 'laundry', 9, [7, 22], 'drop', ['round', 'geo', 'cond'], [['#ffffff', '#2a7fc1', '#ffd34d'], ['#1d5fa8', '#f3f7fa']], ['lightbox', 'channel'], 0.35, 0.3, 0, 0.2),
  auto: def(/\b(car repair|auto|automotive|car wash|car|tires|tyres|tire|mechanic|garage|car rental|car parts|motorcycle|gas)\b/, 'Auto Service', 'garage', 12, [8, 18], 'none', ['italic', 'black', 'cond'], BRIGHT, ['lightbox', 'channel', 'painted'], 0.1, 0.1, 0, 0.2),
  venue: def(/\b(cinema|movie|theater|theatre|arts centre|arts center|gallery|museum|concert|music venue|venue|bowling|gaming lounge|bowling alley|amusement arcade|arcade|escape game|events venue|entertainment|billiards|billiard)\b/, 'Venue', 'office', 12, [12, 23], 'star', ['classic', 'bebas', 'vintage', 'geo'], [['#ffd98a', '#3d0f14', '#ffd98a'], ['#f5f1e8', '#1e1f22']], ['marquee', 'channel', 'letters'], 0.3, 0.6, 0.1, 0.3),
  civic: def(/\b(government|community centre|community center|social facility|ngo|charity|association|place of worship|church|school|kindergarten|childcare|language school|prep school|music school|tutoring|education|coworking|research)\b/, 'Services', 'office', 9, [8, 18], 'mono', ['geo', 'soft', 'serif', 'classic'], CORP, ['letters', 'painted', 'halo'], 0.3, 0.2, 0, 0.1),
  office: def(/\b(office|company|consulting|it|software|insurance|estate agent|real estate|realty|property|property management|leasing|housing|lawyer|law|attorney|attorney at law|accountant|accounting|tax advisor|tax|architect|engineering|travel agency|employment agency|advertising agency|agency|corporate|startup|technology|technologies|studio|headquarters|management|staffing|educational institution|university)\b/, 'Office', 'office', 8, [8.5, 17.5], 'mono', ['geo', 'soft', 'thin', 'classic', 'serif'], [...CORP, ...MODERN.slice(0, 2)], ['letters', 'halo', 'channel', 'painted'], 0.25, 0.25, 0, 0),
  housing: def(/\b(apartments|apartment complex|residential)\b/, 'Apartments', 'office', 8, [9, 18], 'home', ['thin', 'geo', 'classic', 'serif'], CORP, ['letters', 'halo', 'channel'], 0.5, 0.1, 0, 0),
  service: def(/\b(service|services|copyshop|print|printing|shipping|post|pet|tailor|alterations|repair|bicycle|bike|bikes|locksmith|photo|photography|moving|storage|rental|craft)\b/, 'Services', 'shelves', 8, [9, 19], 'mono', ['geo', 'cond', 'soft', 'black'], [...MODERN, ...BRIGHT.slice(0, 2)], ['channel', 'lightbox', 'painted'], 0.35, 0.35, 0, 0.3),
  store: def(/.*/, 'Shop', 'shelves', 9, [10, 20], 'bag', ['geo', 'slab', 'cond', 'soft', 'serif', 'black'], [...MODERN, ...WARM.slice(0, 3), ...BRIGHT.slice(0, 3)], ['channel', 'painted', 'lightbox', 'letters'], 0.5, 0.45, 0, 0.4),
};

export interface Detail {
  n?: string; at?: [number, number]; cat?: string;
  kind?: string; subcat?: string;
  w?: number; h?: number;
  front?: number[]; sides?: number[][];
  boardAt?: number[];
  entrance?: [number, number];
  fg?: string; bg?: string; type?: string; family?: string; font?: string; weight?: number; case?: string; accent?: string; typed?: boolean;
  sub?: string; blade?: 'round' | 'rect' | 'tall' | 'none'; bladeText?: string; bladeBg?: string; bladeFg?: string; vinyl?: boolean;
  wall?: string; wallColor?: string; base?: string; frame?: string; band?: string; awning?: string; awningColor?: string; stripe?: string; specials?: string[];
  openings?: string; exactBays?: ExactBays; feats?: string[]; observed?: boolean; layout?: string;
  picture?: string;
  branded?: boolean;
  patio?: boolean; hiddenPatio?: boolean; board?: boolean;
  form?: Form; mount?: Mount | 'fixture'; canopy?: string;
  signW?: number; signH?: number; signY?: number; signAt?: [number, number]; signEdge?: number[];
  postAt?: [number, number]; postYaw?: number;
  runs?: { text: string; color?: string; font?: string; scale?: number }[];
  vertical?: boolean | 'rotated'; mark?: 'only' | 'above'; icon?: string; outline?: string; subFont?: string;
  entryW?: number; awningSpan?: 'full' | 'door' | 'bays'; awningDepth?: number;
  awningEnd?: number;
  fascia?: boolean; exact?: boolean; neon?: boolean; posters?: boolean;
  backing?: boolean | string; bandMaterial?: string; bladeAt?: 'left' | 'right' | number;
  skipFixtures?: boolean | string | string[];
  awningText?: string | boolean; awningTextOn?: 'valance' | 'slope'; awningTextColor?: string;
  bladeCols?: number; bladeHead?: string;
  wrap?: boolean | number | number[];
  extraSigns?: ExtraSign[];
  marquee?: { board?: string; body?: string; stripe?: string; blade?: boolean };
  patioAt?: [number, number]; patioYaw?: number; patioW?: number; patioD?: number; patioLift?: number;
  patioGarden?: PatioGarden;
  sideDetail?: (Detail & { text?: string })[];
  fresh?: Record<string, [Fresh, Fresh]>;
}
export type ExtraSign = Pick<Detail, 'fg' | 'bg' | 'accent' | 'type' | 'font' | 'case' | 'sub' | 'subFont' | 'runs' | 'vertical' | 'mark' | 'icon' | 'outline' | 'backing' | 'signW' | 'signH' | 'signY' | 'signAt' | 'signEdge' | 'canopy' | 'blade' | 'bladeCols' | 'bladeHead' | 'awningTextOn'> & { text?: string; signX?: number; mount?: Mount; standIn?: boolean };
type Fresh = string | boolean | null;

export function shopHeight(f: { storey?: number; height?: number; top: number; width: number; detail: Detail }) {
  if (f.height !== undefined) return f.height;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), h = Number(f.detail.h), want = f.storey ?? (h > 2.8 ? clamp(h, 3.2, 5) : 9);
  return clamp(Math.min(f.top - 0.12, want), 2.6, f.storey ? 5 : f.width > 14 ? 4.7 : 4.1);
}

export function overridden(b: Business, path: string) {
  const l = b.provenance?.overridden, hand = (b as Business & { detail?: Detail }).detail;
  if (path.startsWith('detail.') && hand && typeof hand === 'object' && (hand as Record<string, unknown>)[path.slice(7)] !== undefined) return true;
  return Array.isArray(l) && l.some((p) => typeof p === 'string' && (p === path || path.startsWith(`${p}.`)));
}
export const stated = (b: Business, path: string) => overridden(b, path) || !(Array.isArray(b.provenance?.inferred) && b.provenance.inferred.includes(path.split('.')[0]));

const SUPERSEDES: Record<string, (keyof Detail)[]> = {
  name: ['bladeText', 'sub'], brand: ['fg', 'bg', 'accent', 'family', 'font', 'weight', 'case', 'typed', 'sub', 'bladeText', 'bladeBg', 'bladeFg', 'band', 'stripe', 'branded'],
  category: ['cat', 'subcat'], subcategory: ['sub'], at: ['front', 'sides', 'entrance'], yaw: ['front', 'sides'], buildingId: ['front', 'sides', 'entrance'],
  'sign.color': ['fg', 'bladeFg'], 'sign.background': ['bg', 'band', 'bladeBg', 'bladeFg'], 'sign.accent': ['accent'], 'sign.text': ['case'], 'sign.subtitle': ['sub'],
  'sign.style': ['type', 'vinyl'], 'sign.font': ['family', 'font', 'weight', 'typed', 'case'], 'sign.blade': ['blade'], awningColor: ['awningColor', 'stripe'], awning: ['awning', 'awningColor', 'stripe'], patio: ['hiddenPatio', 'patio'],
};
const SUPERSEDED_FEATS: Record<string, RegExp> = { 'sign.style': /marquee|pylon|monument/, 'sign.blade': /blade/, awning: /canopy|dropoff|awning/, patio: /patio|seat|beer_garden|terrace|railing/ };

const ORDER = Object.keys(KINDS) as Kind[];
const GENERIC = new Set(['', 'yes', 'other', 'shop', 'store', 'retail', 'amenity', 'business', 'commercial', 'general', 'shopping', 'unknown', 'leisure', 'misc', 'tourism', 'general store', 'retail store', 'food and drink', 'food and beverage', 'dining', 'eating', 'food', 'restaurant', 'restaurants', 'campus dining', 'fast food']);
const WEAK = /\b(it|gas|post|car|bag|tech|mobile|service|services|storage|repair|studio|research|association|company|garage|department|foods?|dance|print|photo|watch|sub|management|education|school|eye|lao|malay|china)\b/g;
export const FOOD: ReadonlySet<Kind> = new Set<Kind>(['cafe', 'boba', 'restaurant', 'asian', 'fastfood', 'pizza', 'bar', 'club', 'bakery', 'dessert']);
const SHOPS: ReadonlySet<Kind> = new Set<Kind>(['apparel', 'grocery', 'convenience', 'liquor', 'pharmacy', 'books', 'electronics', 'flowers', 'smoke', 'bakery', 'dessert', 'service']);

const match = (s: string, only?: (k: Kind) => boolean): Kind | undefined => (s ? ORDER.find((k) => k !== 'store' && (!only || only(k)) && KINDS[k].re.test(s)) : undefined);
export const kindLabel = (k: Kind) => KINDS[k].label;

function cleanName(name: string) {
  let n = normalize(name);
  if (/\b(salad|sushi|juice|espresso|coffee|oyster|ramen|snack|noodle|tea|brow|nail|poke|smoothie|beauty|ice cream|breakfast|blowout) bar\b/.test(n)) n = n.replace(/ bar\b/, '');
  if (/\bwine bar\b/.test(n)) n = 'bar';
  return n.replace(WEAK, ' ');
}

const CATALOG: Record<string, [Kind, Kind[]]> = {
  restaurant: ['restaurant', ['asian', 'pizza', 'boba', 'bakery', 'dessert', 'fastfood']],
  campus_dining: ['restaurant', ['cafe', 'boba', 'bakery', 'dessert', 'pizza', 'asian', 'fastfood', 'convenience']],
  fast_food: ['fastfood', ['pizza', 'boba', 'bakery', 'dessert', 'cafe', 'asian']],
  cafe: ['cafe', ['boba', 'bakery', 'dessert']],
  dessert: ['dessert', ['bakery', 'boba']],
  bar: ['bar', ['club']],
  grocery: ['grocery', []], convenience: ['convenience', ['fuel']], liquor: ['liquor', ['bar']],
  pharmacy: ['pharmacy', []], bank: ['bank', []], finance: ['bank', ['office']],
  salon: ['salon', ['tattoo']], fitness: ['gym', []], auto: ['auto', ['fuel']], healthcare: ['clinic', []], hotel: ['hotel', []],
  apartments: ['housing', []], property_management: ['office', []], entertainment: ['venue', ['bar', 'club']],
  office: ['office', ['bank']], research_park_company: ['office', []],
  services: ['service', ['laundry', 'tattoo', 'salon', 'electronics', 'civic', 'auto', 'gym', 'office']],
  retail: ['store', [...SHOPS]],
};
const ALIAS: Record<string, string> = { store: 'retail', service: 'services', health: 'healthcare' };
const BROADER: Record<string, string> = { property_management: 'apartments', finance: 'bank', research_park_company: 'office' };
const catalogKey = (c: string | undefined) => { const g = String(c ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_'); return Object.hasOwn(ALIAS, g) ? ALIAS[g] : g; };

const FRESH_FIELDS = new Set(['awning', 'patio', 'layout', 'hours']), FRESH_SIGN = new Set(['text', 'color', 'background', 'accent', 'style', 'font', 'blade']);
export function freshen(b: Business, side?: Detail): Business {
  const up = side?.fresh;
  if (!up || typeof up !== 'object' || overridden(b, 'brand')) return b;
  const rec: Record<string, unknown> = { ...b }, sign: Record<string, unknown> = { ...b.sign };
  const inferred = new Set(Array.isArray(b.provenance?.inferred) ? b.provenance.inferred : []);
  let any = false;
  const whole = ['sign.color', 'sign.background'].every((p) => !overridden(b, p) && (!up[p] || (sign[p.slice(5)] ?? null) === up[p][0])) && !overridden(b, 'detail.fg') && !overridden(b, 'detail.bg');
  const kept = new Set<string>(), marks: [string, Fresh[]][] = [];
  for (const [p, v] of Object.entries(up)) {
    if (!Array.isArray(v)) continue;
    const [top, k] = p.split('.');
    if (top === 'inferred') { marks.push([k, v]); continue; }
    const inSign = top === 'sign', o = inSign ? sign : rec, key = inSign ? k : p;
    if (inSign ? !FRESH_SIGN.has(k) : !FRESH_FIELDS.has(p)) continue;
    const held = overridden(b, p) || (['sign.color', 'sign.background'].includes(p) && !whole) || (k === 'text' && overridden(b, 'name'));
    if (held || (o[key] ?? null) !== v[0]) { if ((o[key] ?? null) !== v[1]) kept.add(top); continue; }
    if (v[1] === null) delete o[key]; else o[key] = v[1];
    any = true;
  }
  for (const [k, v] of marks) if (!kept.has(k) && !overridden(b, k) && inferred.has(k) === v[0]) { if (v[1]) inferred.add(k); else inferred.delete(k); any = true; }
  if (!any) return b;
  const out = rec as unknown as Business;
  if (Object.keys(sign).length) out.sign = sign; else delete out.sign;
  out.provenance = { ...b.provenance, inferred: [...inferred] };
  return out;
}
export function detailFor(b: Business, side?: Detail): Detail {
  const x = b as Business & { detail?: Detail };
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const baked: Detail = {};
  const put = <K extends keyof Detail>(k: K, v: Detail[K] | undefined) => { if (v !== undefined) baked[k] = v; };
  put('kind', s(x.storefront)); put('subcat', s(x.subcategory)); put('layout', s(x.layout));
  put('w', Number(x.frontageWidth) > 1.5 ? Number(x.frontageWidth) : undefined);
  put('family', s(x.sign?.font)); put('type', s(x.sign?.style)); put('accent', s(x.sign?.accent));
  put('sub', s((x.sign as { subtitle?: string } | undefined)?.subtitle));
  if (side) {
    const own: Detail = { ...side };
    delete own.fresh;
    for (const [path, keys] of Object.entries(SUPERSEDES)) if (overridden(b, path)) {
      for (const k of keys) delete own[k];
      const no = SUPERSEDED_FEATS[path];
      if (no && Array.isArray(own.feats)) own.feats = own.feats.filter((q) => !no.test(q));
    }
    if (overridden(b, 'frontageWidth') && baked.w && Array.isArray(own.front) && own.front.length === 4) {
      const [x0, z0, x1, z1] = own.front, k = baked.w / (Math.hypot(x1 - x0, z1 - z0) || 1), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      own.front = [cx + (x0 - cx) * k, cz + (z0 - cz) * k, cx + (x1 - cx) * k, cz + (z1 - cz) * k];
    }
    side = own;
  }
  if (typeof x.patio === 'boolean') put('patio', x.patio && !side?.hiddenPatio);
  if (Array.isArray(x.offerings)) {
    const o = x.offerings.filter((v) => typeof v === 'string').map((v) => v.replace(/\s*\([^)]*\)/g, '').trim()).filter((v) => v.length > 3 && v.length <= 26 && !/[$\d]|^(food|drinks?)$/i.test(v));
    if (o.length) put('specials', o.slice(0, 4));
  }
  const aw = x.awning === false ? 'none' : s(x.awning);
  if (aw) { const c = parseColor(aw); if (c) { put('awningColor', c); put('awning', side?.awning && side.awning !== 'none' ? side.awning : 'slope'); } else put('awning', aw); }
  put('awningColor', parseColor(x.awningColor));
  const out: Detail = { ...side, ...baked, ...(x.detail && typeof x.detail === 'object' ? x.detail : {}) };
  if (out.exactBays?.own && typeof out.exactBays.own === 'object') {
    const bays = out.exactBays;
    Object.assign(out, bays.own);
    out.exactBays = bays;
  }
  if (out.exactBays?.openings) out.openings = out.exactBays.openings;
  if (out.exactBays?.arch && (!out.awning || out.awning === 'none')) out.awning = 'round';
  const two = out.exactBays?.second;
  if (two) {
    out.openings = `${out.exactBays!.openings} ${two.openings}`;
    out.front = two.front; out.w = Math.hypot(two.front[2] - two.front[0], two.front[3] - two.front[1]);
  }
  return out;
}

export function classify(category: string | undefined, name: string, brandKind?: Kind, subcat?: string): Kind {
  const given = (category ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const raw = Object.hasOwn(ALIAS, given) ? ALIAS[given] : given;
  const n = cleanName(name ?? ''), sub = cleanName(subcat ?? '');
  const known = Object.hasOwn(CATALOG, raw) ? CATALOG[raw] : undefined;
  if (known) {
    const [base, allow] = known, ok = (k: Kind) => allow.includes(k);
    if (brandKind && raw !== 'apartments' && (brandKind === base || allow.includes(brandKind) || (FOOD.has(brandKind) && FOOD.has(base)) || (SHOPS.has(brandKind) && SHOPS.has(base)) || brandKind === 'store')) return brandKind;
    if (raw === 'finance') return /\b(bank|credit union)\b/.test(`${sub} ${n}`) ? 'bank' : 'office';
    if (raw === 'liquor') return /\b(bar|lounge|pub)\b/.test(sub.replace(/liquor store/, '')) && !/store|shop/.test(sub) ? 'bar' : base;
    if (raw === 'entertainment' && /\bbar\b/.test(sub) && !/lounge/.test(sub)) return 'bar';
    if (raw === 'restaurant' || raw === 'campus_dining') {
      const hit = match(sub, ok) ?? match(n, ok);
      if (hit === 'fastfood' && raw === 'restaurant' && !/fast casual|takeout|take out|sandwich|burger|deli|burrito/.test(sub)) return match(n, (k) => k !== 'fastfood' && ok(k)) ?? base;
      return hit ?? base;
    }
    if (raw === 'services') {
      if (/repair|print|locksmith|bike|bicycle|photo|contractor|plumb/.test(sub) && !/phone|electronic|computer/.test(sub)) return base;
      return match(sub, ok) ?? base;
    }
    if (raw === 'retail') return match(sub, (k) => ok(k) && k !== 'service') ?? match(n, (k) => ok(k) && k !== 'service') ?? base;
    if (raw === 'bank' && sub && !/bank|credit union|atm|branch/.test(`${sub} ${n}`) && /insurance|tax|wealth|financ|invest|loan|advis|account|mortgage/.test(`${sub} ${n}`)) return 'office';
    if (raw === 'office') return /\b(bank|credit union)\b/.test(`${sub} ${n}`) ? 'bank' : base;
    return match(sub, ok) ?? match(n, ok) ?? base;
  }
  if (brandKind) return brandKind;
  const text = (category ?? '').toLowerCase();
  const [tag, value] = /^(shop|amenity|office|craft|leisure|tourism|healthcare)[=:]/.test(text) ? text.split(/[=:]/, 2) : ['', text];
  const c = normalize(value);
  let byName = match(sub) ?? match(n);
  if (byName === 'club' && !/night|karaoke|ktv|lounge/.test(`${sub} ${n}`)) byName = undefined;
  const byCat = GENERIC.has(c) ? undefined : match(c);
  if (byCat) return byCat;
  const foodCat = /restaurant|food|dining|eating/.test(c);
  const fallback: Kind = c === 'fast food' ? 'fastfood' : foodCat ? 'restaurant' : tag === 'office' ? 'office' : tag === 'craft' ? 'service' : tag === 'healthcare' ? 'clinic' : 'store';
  if (!byName) return fallback;
  if (foodCat && !FOOD.has(byName)) return fallback;
  if (tag === 'office') return ['bank', 'clinic', 'civic'].includes(byName) ? byName : 'office';
  if (c && !GENERIC.has(c) && FOOD.has(byName)) return fallback;
  if (/shop|store|retail/.test(c) && ['bar', 'office', 'civic', 'restaurant', 'asian', 'housing'].includes(byName)) return 'store';
  return byName;
}

const SIGN_KINDS: string[] = ['channel', 'lightbox', 'painted', 'neon', 'halo', 'letters', 'marquee'];
function signKindFrom(s: string): SignKind | undefined {
  if (SIGN_KINDS.includes(s)) return s as SignKind;
  if (/neon/.test(s)) return 'neon';
  if (/light ?box|cabinet|back ?lit|pylon/.test(s)) return 'lightbox';
  if (/marquee/.test(s)) return 'marquee';
  if (/halo|reverse/.test(s)) return 'halo';
  if (/plaque|monument|directory|engrav|carved|stone/.test(s)) return 'letters';
  if (/raised|channel|illuminat|dimension|\bled\b|_lit|^lit/.test(s)) return 'channel';
  if (/awning|vinyl|window/.test(s)) return 'painted';
  if (/paint|wood|hand|panel|board|traditional/.test(s)) return 'painted';
  return undefined;
}

function fontFrom(d: Detail, hint: string, text: string, r: Rng, fallback: FontKey[]): FontKey | undefined {
  const f = `${d.font ?? ''}`.toLowerCase(), fam = `${d.family ?? ''}`.toLowerCase(), w = Number(d.weight) || 700, all = `${f} ${fam}`;
  const s = all.trim() || hint;
  if (BLACKLETTER.test(f) || (!f && BLACKLETTER.test(fam))) return 'fraktur';
  if (/rounded/.test(fam) && !f) return 'round';
  if (/baloo|round|nunito|quicksand|comfortaa|fredoka|varela|rubik/.test(f)) return 'round';
  if (/lilita|righteous/.test(f)) return 'round';
  if (/mono/.test(s)) return 'cond';
  if (/marcellus/.test(f)) return text === text.toUpperCase() ? 'classic' : 'serif';
  if (/cooper|alfa slab|ultra|abril|raleway dots|black ?ops|rye|bungee|bevan|bowlby|titan one/.test(f)) return 'fat';
  if (/bebas|anton|impact|league gothic/.test(f)) return 'bebas';
  if (/oswald|condensed|narrow|fjalla|pathway/.test(f) || fam.startsWith('condens') || (!all.trim() && /condensed/.test(s))) return 'cond';
  if (/lobster|yellowtail|kaushan|courgette|leckerli|grand hotel/.test(f)) return 'vintage';
  if (/marker|permanent|bangers|kalam|rock salt/.test(f)) return 'marker';
  if (/caveat|hand|chalk|comic/.test(s) && !/kaushan/.test(s)) return w >= 800 ? 'marker' : 'hand';
  if (/script|cursive|pacifico|brush/.test(s)) return 'script';
  if (/cinzel|trajan|optima|copperplate|didot|bodoni|garamond/.test(f) && (text === text.toUpperCase() || d.case === 'upper')) return 'classic';
  if (/slab|rockwell|clarendon/.test(s)) return 'slab';
  if (!/sans/.test(fam || s) && /serif|georgia|times|playfair|lora|garamond/.test(s)) return 'serif';
  if (/italic/.test(s)) return 'italic';
  if (/sans|helvetica|arial|futura|gotham|montserrat|roboto|frutiger|jost|display/.test(s)) {
    if (w >= 900 || /black/.test(f) || (w >= 800 && fam === 'display')) return 'black';
    if (w <= 400) return 'thin';
    if (/futura|poppins|frutiger|jost|josefin|open sans|lato|trebuchet/.test(f)) return 'soft';
    if (fam === 'display') return pick(r, fallback);
    return 'geo';
  }
  return undefined;
}

const LEGAL = /,?\s+(P?LLC|L\.L\.C\.|Inc\.?|Ltd\.?)$/i;
function before(text: string, sub: string): string | undefined {
  const s = normalize(sub);
  if (!s || !normalize(text).endsWith(` ${s}`)) return;
  for (const m of text.matchAll(/[\s,·|–—-]+/g)) {
    const head = text.slice(0, m.index).replace(/[\s,·|–—-]+$/, '');
    if (normalize(text.slice(m.index)) === s) return normalize(head).length >= 3 && !/\b(and|of|the|at|for)$|&$/i.test(head) ? head : undefined;
  }
}
const shift = (head: string, tail: string) => /[a-z]/.test(head) !== /[a-z]/.test(tail);
function styled(text: string) {
  const w = text.match(/[A-Za-z]{2,}/g) ?? [];
  return w.some((q) => q.length > 2 && q === q.toUpperCase()) && w.some((q) => /[a-z]/.test(q) && !/^(and|of|the|at|on|in)$/i.test(q));
}
const saying = (v: string) => normalize(v).split(' ').filter((w) => w.length > 1 && !/^(and|the|of|at|on)$/.test(w));
function rewords(text: string, sub: string) {
  const T = saying(text), S = saying(sub), same = S.filter((w) => T.includes(w)).length;
  return same >= 2 && same >= S.length / 2 && T.includes(S[0]) && S.includes(T[T.length - 1]) && !S.includes(T[0]);
}

export function signText(b: Pick<Business, 'name' | 'brand' | 'sign'>): string {
  let t = (b.name || b.brand || 'Shop').trim();
  const given = typeof b.sign?.text === 'string' ? b.sign.text.trim() : '';
  if (given && given !== t && (given.length <= 40 || given.length < t.length)) { const bare = given.replace(LEGAL, ''); return bare.length >= 3 ? bare : given; }
  if (given) t = given;
  const cut = t.replace(/\s+[-–—|]\s+.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+#\s*\d+$/, '').replace(/,?\s+(LLC|L\.L\.C\.|Inc\.?|Ltd\.?|Corp\.?)$/i, '');
  if (cut.length >= 3) t = cut;
  if (b.brand && t.length > b.brand.length + 6 && findBrand(b.brand, '') && normalize(t).startsWith(normalize(b.brand))) t = b.brand;
  return t;
}

const ICONS = new Set<string>(['none', 'cup', 'boba', 'fork', 'pizza', 'burger', 'beer', 'martini', 'cone', 'loaf', 'bowl', 'bag', 'cart', 'cross', 'scissors', 'book', 'dumbbell', 'diamond', 'target', 'arch', 'bell', 'globe', 'leaf', 'home', 'paw', 'bike', 'note', 'drop', 'mono', 'star']);
const LAYOUT_SCENE: Record<string, Scene> = { nightclub: 'bar', pub: 'bar', dining_hall: 'dining', food_hall: 'fastfood', gym: 'gym', salon: 'salon', garage: 'garage', lab: 'office', office: 'office', clinic: 'office', bank_branch: 'office', lobby: 'office', hotel: 'office', venue: 'office', coffee_shop: 'cafe', grocery: 'shelves', convenience: 'shelves' };

const SPICE = /\b(indian|india|curry|dhaba|nepali|pakistani|mexican|tex mex|taqueria|peruvian|latin|salvadoran|ecuadorian|colombian|cuban|ethiopian|african|caribbean|nigerian|zambian|persian|afghan|turkish|moroccan|lebanese)\b/;
const JAPAN = /\b(sushi|ramen|japanese|japan|izakaya|udon|soba|aburasoba|omakase|yakitori|katsu|teppanyaki|tonkatsu|tokyo|osaka|kyoto|bento|teriyaki|hibachi|poke|sukiyaki|tempura)\b/;
const FRESH = /\b(salad|salads|bowl|bowls|poke|wraps|mediterranean|healthy|fast casual|vegan|juice)\b/;

function sceneFor(kind: Kind, n: string, layout: string, base: Scene, chain: boolean): [Scene, number?, number?] {
  const casual = /counter|fast_casual|food_hall/.test(layout), has = (re: RegExp) => re.test(n);
  if (Object.hasOwn(VARIANTS, layout) && !Object.hasOwn(LAYOUT_SCENE, layout) && layout !== 'lobby') return [layout as Scene];
  switch (base) {
    case 'fastfood':
      if (kind === 'pizza') return ['pizzeria'];
      if (has(/\b(burger|burgers|wings|chicken|fries|fried|hot dog|hamburgers|roast beef)\b|chicago style/)) return ['griddle'];
      if (has(/\b(sandwich|sandwiches|deli|subs?|bagel)\b/)) return chain && layout !== 'fast_casual' ? ['fastfood'] : ['counter'];
      return casual && layout !== 'counter_service' || has(FRESH) || has(/mexican|burrito|taco|halal|shawarma|gyro|noodles/) ? ['counter'] : ['fastfood'];
    case 'asian':
      if (has(/fried chicken|korean fried/)) return ['griddle'];
      if (layout === 'fast_casual') return ['counter'];
      return has(JAPAN) ? ['asian'] : ['grill'];
    case 'dining':
      if (casual || has(FRESH)) return ['counter'];
      if (has(/fried chicken/)) return ['griddle'];
      return has(SPICE) ? ['spice'] : ['dining'];
    case 'bar': return [base, kind === 'club' || layout === 'nightclub' ? 1 : has(/wine|cocktail|speakeasy|lounge|martini/) ? 2 : 0];
    case 'salon': return kind === 'tattoo' ? ['barber', 1] : has(/\bbarber/) ? ['barber', 0] : [base];
    case 'apparel': return [base, /illini|campus|gameday|game day|fan|sport|college|university/.test(n) ? 1 : 0];
    case 'boba': return kind === 'dessert' ? [base, 2] : [base, 0, 2];
    case 'office': return kind === 'hotel' || kind === 'housing' || layout === 'lobby' || layout === 'hotel' ? ['lobby'] : [base];
    case 'bakery': return has(/donut|doughnut/) && casual ? ['bakery', 1] : [base, 0];
    case 'shelves':
      if (kind === 'grocery' || layout === 'grocery') return ['market'];
      if (kind === 'electronics' || has(/\b(phone|computer|wireless|electronic|video game)/)) return ['tech'];
      if (has(/\b(houseplant|florist|flower|plant)/)) return ['flowers'];
      if (has(/apparel|clothing/)) return ['apparel', 0];
      if (has(/game|toy|hobby|art supply|gift/)) return ['books'];
      if (has(/furniture|mattress|\brugs?\b|flooring|showroom|decor|interior|drapery|window treatment|salvage/)) return ['lobby'];
      if (has(/post office|gallery|school|reading/)) return ['office'];
      if (kind === 'service' || has(/locksmith|hardware|repair|alteration|tailor|bike|bicycle|skate|music|guitar|instrument|sewing/)) return ['goods', 0];
      if (kind === 'liquor' || kind === 'fuel' || kind === 'convenience') return [base];
      if (kind === 'pharmacy') return ['shelves', 0];
      return kind === 'store' && !has(/discount|beauty|supply|supermarket|grocery/) ? ['goods', 1] : [base];
    default: return [base];
  }
}

export function styleFor(b: Business, rng?: Rng, detail?: Detail): Style {
  const seed = hashStr(`${b.id}|${b.name}`);
  const r = rng ?? mulberry(seed);
  const d: Detail = detailFor(b, detail);
  const feats = new Set(Array.isArray(d.feats) ? d.feats.filter((f) => typeof f === 'string') : []);
  const feat = (re: RegExp) => [...feats].some((f) => re.test(f));
  const brand = findBrand(b.brand ?? undefined, b.name ?? '');
  const cat = catalogKey(b.category), finer = d.cat && Object.hasOwn(CATALOG, d.cat) && (!cat || d.cat === cat || BROADER[d.cat] === cat);
  const kind = classify(finer ? d.cat : b.category, b.name ?? '', brand?.kind, d.subcat);
  const sign0 = b.sign && typeof b.sign === 'object' ? b.sign : {}, hand = (k: keyof typeof sign0) => sign0[k] !== undefined && overridden(b, `sign.${k}`);
  const told: NonNullable<Business['sign']> = { ...Object.fromEntries(Object.entries(sign0).filter(([k]) => stated(b, `sign.${k}`))), ...(overridden(b, 'detail.family') || overridden(b, 'detail.font') ? { font: d.font ?? d.family } : {}), ...(overridden(b, 'detail.type') ? { style: d.type } : {}), ...(overridden(b, 'detail.accent') ? { accent: d.accent } : {}) };
  const researched = !!(d.n || d.kind || d.cat);
  const k = KINDS[kind];
  const n = `${normalize(b.name ?? '')} ${normalize(d.subcat ?? '')}`;
  const h0 = String(d.type ?? '').toLowerCase(), hints = h0 === 'none' ? '' : h0;

  const [pfg, pbg, pacc] = brand ? [brand.fg, brand.bg, brand.accent] : pick(r, k.pal);
  const baked = !!(parseColor(b.sign?.color) || parseColor(b.sign?.background));
  const spare = !baked && !brand;
  const handFg = overridden(b, 'detail.fg') ? parseColor(d.fg) : undefined, handBg = overridden(b, 'detail.bg') ? parseColor(d.bg) : undefined;
  const givenFg = handFg ?? parseColor(spare ? d.fg : b.sign?.color), givenBg = handBg ?? parseColor(spare ? d.bg : b.sign?.background);
  const fixedColor = !!(handFg || handBg || hand('color') || hand('background'));
  const guessed = !!brand && !d.branded && !d.observed && Array.isArray(b.provenance?.inferred) && b.provenance.inferred.includes('sign');
  const keepFg = !guessed || !!handFg || hand('color'), keepBg = !guessed || !!handBg || hand('background');
  let fg = (keepFg ? givenFg : undefined) ?? pfg, bg = (keepBg ? givenBg : undefined) ?? pbg;
  if (givenFg && keepFg && !(givenBg && keepBg) && contrast(fg, bg) < 2.2) bg = luma(fg) > 0.25 ? '#1c1d20' : '#f1eee6';
  if (givenBg && keepBg && !(givenFg && keepFg) && contrast(fg, bg) < 2.2) fg = readableOn(bg);
  const vivid = (c: string) => { const v = rgb(c); return Math.max(...v) - Math.min(...v); };
  const specified = fixedColor || !!(parseColor(told.color) || parseColor(told.background));
  if (!fixedColor && contrast(fg, bg) < 1.3) fg = readableOn(bg);
  else if (!fixedColor) {

    const soft = vivid(bg) < 110 && vivid(fg) < 150 && !brand;
    const up = luma(fg) >= luma(bg) || luma(bg) < 0.12;
    const need = luma(bg) < 0.1 ? (specified && vivid(fg) > 150 ? 3.2 : 3.8) : soft ? 3.8 : 2.6, to = up ? '#ffffff' : '#000000';
    const away = up ? '#000000' : '#ffffff';
    for (let i = 0; i < 24 && contrast(fg, bg) < need; i++) { fg = mixHex(fg, to, 0.1); if (soft && i < 10) bg = mixHex(bg, away, 0.06); }
  }
  const house = brand ? [brand.fg, brand.bg, brand.accent].filter((c): c is string => !!c).sort((p, q) => vivid(q) - vivid(p))[0] : undefined;
  let accent = (guessed && !hand('accent') && !overridden(b, 'detail.accent') ? pacc : undefined) ?? parseColor(d.accent) ?? (house && contrast(house, bg) > 1.8 ? house : undefined) ?? (givenFg || givenBg ? undefined : pacc) ?? (contrast(fg, bg) > 9 ? pick(r, ['#c99a45', '#c0392b', '#2f7f86', '#d9822b']) : mixHex(bg, fg, 0.6));
  if (!hand('accent') && !overridden(b, 'detail.accent') && ((accent === fg && !told.accent) || accent === bg || contrast(accent, bg) < (told.accent ? 1.1 : 1.3))) accent = mixHex(bg, fg, 0.6);

  let sign = signKindFrom(hints) ?? brand?.sign ?? (brand ? 'channel' : pick(r, k.signs));
  const toldSign = typeof told.style === 'string' && told.style.trim() !== '';
  if (toldSign && sign === 'neon' && !specified && !givenBg && !givenFg) { bg = '#141014'; fg = pick(r, NEON)[0]; }
  if (feat(/marquee/) && !toldSign) sign = 'marquee';
  if (sign === 'marquee' && kind !== 'venue' && kind !== 'bar' && hints && !toldSign) sign = 'lightbox';
  if (!specified && !toldSign && kind === 'club' && !d.observed && !brand && luma(bg) < 0.06 && sign !== 'marquee') sign = 'neon';
  if (sign === 'channel' && hints !== 'channel' && !hand('style') && !overridden(b, 'detail.type') && /raised|dimension/.test(hints) && !brand && ['office', 'clinic', 'bank', 'housing', 'hotel', 'civic'].includes(kind)) sign = luma(bg) < 0.2 ? 'halo' : 'letters';
  if (sign === 'neon' && luma(bg) > 0.08) {
    if (givenBg || givenFg) { if (!signKindFrom(hints)) sign = 'channel'; }
    else { bg = '#141014'; if (luma(fg) < 0.15 || contrast(fg, '#ffffff') < 1.6) fg = pick(r, NEON)[0]; }
  }
  const toldText = typeof told.text === 'string' && told.text.trim() ? told.text.trim() : undefined;
  let text = toldText ?? signText(b);
  if (!toldText && !d.sub && /^(champaign|urbana|illinois)$/i.test(text) && normalize(b.name ?? '').startsWith(`${normalize(text)} `)) text = signText({ name: b.name, brand: b.brand });
  const givenText = !!b.sign?.text;
  const toldFont = typeof told.font === 'string' ? told.font.trim() : '', fam = String(d.family ?? '').toLowerCase();
  const named = Object.hasOwn(FONTS, toldFont.toLowerCase()) ? toldFont.toLowerCase() as FontKey : (Object.keys(FONTS) as FontKey[]).find((q) => toldFont && FONTS[q][0].startsWith(toldFont.toLowerCase()));
  const kin = !!brand?.font && (fam === 'sans' ? ['geo', 'soft', 'round', 'black', 'italic', 'thin', 'cond'].includes(brand.font) : !/^cond/.test(fam) && (!hand('font') || (/serif/.test(fam) ? ['serif', 'classic'].includes(brand.font) : /script/.test(fam) ? ['script', 'vintage'].includes(brand.font) : /slab/.test(fam) && ['slab', 'fat'].includes(brand.font))));
  const keepBrand = brand?.font && !BLACKLETTER.test(toldFont.toLowerCase()) && !d.typed && !overridden(b, 'detail.weight') && (!toldFont || kin) && (d.front || !/serif|script|slab/.test(fam));
  let font = named ?? (keepBrand ? brand!.font : undefined) ?? fontFrom(d, hints, text, r, k.fonts) ?? brand?.font ?? pick(r, d.front && !FOOD.has(kind) ? ['geo', 'serif', 'slab', 'cond', 'soft', 'black'] as FontKey[] : k.fonts);
  const toldFace = !!toldFont || overridden(b, 'detail.weight');
  if (sign === 'neon' && !brand && !givenFg && !d.family && r() < 0.5 && font !== 'fraktur') font = pick(r, ['script', 'vintage', 'bebas', 'round'] as FontKey[]);
  if (sign === 'marquee') font = 'bebas';
  if (!toldFace && /\b(barber|barbershop)\b/.test(n) && !brand && !d.family) {
    font = pick(r, ['fat', 'slab', 'vintage'] as FontKey[]);
    if (!givenFg && !givenBg) [fg, bg, accent] = pick(r, [['#f4efe4', '#1b2a41', '#c1272d'], ['#f4efe4', '#1c1c1c', '#c1272d'], ['#1b2a41', '#efe8d8', '#c1272d']]);
  }
  if (/\billini\b/.test(n) && !toldSign && !brand && !givenFg && !givenBg && r() < 0.75) { [fg, bg, accent] = pick(r, [['#ffffff', '#13294b', '#e84a27'], ['#f26a21', '#13294b', '#ffffff'], ['#13294b', '#f26a21', '#ffffff']]); if (sign === 'neon') sign = 'channel'; }

  if (!toldFace && !brand && !d.font && !d.family) {
    if ((font === 'vintage' || font === 'script') && /&|\d|\b[B-Z]\b/.test(text)) font = 'serif';
    if (Number(d.w) > 0 && text.length / Number(d.w) > 3.2 && ['geo', 'black', 'fat', 'slab', 'classic', 'italic'].includes(font)) font = 'cond';
  }
  const ownSub = overridden(b, 'detail.sub') || overridden(b, 'sign.subtitle'), loose = !hand('text') && !Array.isArray(d.runs) && !d.vertical && d.mark !== 'only';
  let sub: string | undefined = typeof d.sub === 'string' && d.sub.trim() ? d.sub : undefined;
  const head = sub && loose && (ownSub || givenText) ? before(text, sub) : undefined;
  if (head && (ownSub || shift(head, text.slice(head.length)))) text = head;
  else if (sub && !ownSub && (normalize(text).includes(normalize(sub)) || (loose && rewords(text, sub)))) sub = undefined;
  if (!sub && text.length > 20 && (!toldText || (toldText === b.name?.trim() && !hand('text')))) {
    const m = /^(.{4,}?)\s+(Restaurant|Bar (?:&|and) Grill|Kitchen (?:&|and) Bar|Coffee ?(?:Shop|House|Roasters)|Bubble Tea|(?:Korean|Chinese|Japanese|Thai|Indian|Mexican|Vietnamese|Mediterranean) (?:Restaurant|Cuisine|Kitchen|BBQ|Grill)|Pizzeria|Hair Salon|Nail Spa)$/i.exec(text);
    if (m) { text = m[1]; sub = m[2]; }
  }
  const dc = d.case === 'upper' ? 'upper' : d.case === 'lower' ? 'lower' : d.case ? 'asis' : undefined;
  const casing = overridden(b, 'detail.case') ? dc : hand('text') || (toldText && !dc && toldText !== b.name?.trim() && toldText !== b.brand) ? 'asis' : (guessed || (!d.typed && d.front && !toldFace) ? brand?.casing : undefined) ?? dc ?? brand?.casing ?? (givenText ? 'asis' : ['cond', 'bebas', 'classic', 'black', 'italic', 'thin'].includes(font) || (['geo', 'slab'].includes(font) && r() < 0.6) ? 'upper' : 'asis');
  const own = casing === 'lower' && !overridden(b, 'detail.case') && /^[a-z]+[A-Z][a-z]/.test(text);
  const mixed = !brand && casing !== 'asis' && !overridden(b, 'detail.case') && givenText && styled(text) ? text : undefined;
  if (!own) text = casing === 'upper' ? cased(text.toUpperCase(), font) : casing === 'lower' ? text.toLowerCase() : text;
  const upper = /[A-Z]/.test(text) && text === text.toUpperCase();
  const track = (!toldFace || kin ? brand?.track : undefined) ?? (font === 'thin' ? 0.16 : upper && ['geo', 'classic', 'cond', 'bebas', 'soft'].includes(font) ? 0.03 + r() * 0.07 : 0);

  if (mixed) text = mixed;

  let icon: IconKey = brand ? brand.icon ?? 'none' : r() < (d.observed ? 0.15 : researched ? 0.3 : 0.6) ? k.icon : 'none';
  if (!brand && icon !== 'none') {
    if (/\b(wine|cocktail|martini|lounge)\b/.test(n)) icon = 'martini';
    else if (/\b(pet|vet|veterinary|animal)\b/.test(n)) icon = 'paw';
    else if (/\b(bike|bikes|bicycle|cycle)\b/.test(n)) icon = 'bike';
    else if (/\b(realty|real estate|apartments|leasing|property|housing)\b/.test(n)) icon = 'home';
    else if (/\b(music|record|records)\b/.test(n)) icon = 'note';
    else if (icon === 'burger' && !/burger/.test(n)) icon = 'fork';
    else if (icon === 'cross' && kind === 'clinic') icon = 'mono';
  }
  if (text.length > 22 && !brand) icon = 'none';
  if (!brand && d.picture && ICONS.has(d.picture) && (d.picture === 'none' || !['runs', 'signW', 'signH', 'vertical', 'mount'].some((q) => overridden(b, `detail.${q}`)))) icon = d.picture as IconKey;
  if (typeof b.sign?.logo === 'string' && ICONS.has(b.sign.logo)) icon = b.sign.logo as IconKey;

  const observed = !!d.observed;
  let awning: AwningKind = 'none';
  const modern = sign === 'halo' || kind === 'bank' || kind === 'clinic' || kind === 'hotel' || kind === 'housing' || (!!brand && r() < 0.6);
  const toldAwning = overridden(b, 'detail.awning') || (b.awning !== undefined && b.awning !== '' && stated(b, 'awning'));
  const aw = toldAwning && d.awning !== undefined ? String(d.awning).toLowerCase() : (d.awning === 'none' || d.awning === undefined) && feat(/canopy|dropoff/) ? 'canopy' : typeof d.awning === 'string' ? d.awning.toLowerCase() : feat(/canopy|dropoff|awning/) ? (feat(/canopy|dropoff/) ? 'canopy' : 'slope') : /awning/.test(hints) ? 'slope' : feat(/balcony/) ? 'none' : undefined;
  const auto: AwningKind = modern ? 'canopy' : pick(r, ['shed', 'shed', 'open', 'striped', ...(['restaurant', 'cafe', 'bakery', 'dessert'].includes(kind) ? ['dome', 'striped'] as AwningKind[] : [])]);
  const roll = r();
  if (aw !== undefined) awning = /none|false|no$/.test(aw) ? 'none' : /dome|round|quarter|barrel|arch|waterfall/.test(aw) ? 'dome' : /flat|canopy|metal|cantil|box/.test(aw) ? 'canopy' : /strip/.test(aw) ? 'striped' : /open/.test(aw) ? 'open' : 'shed';
  else if (roll < (researched ? k.awning * 0.45 : k.awning)) awning = auto;
  const awningColor = parseColor(d.awningColor) ?? (awning === 'canopy' ? parseColor(d.frame) ?? pick(r, ['#2a2c2f', '#3b3d40', '#55585c']) : luma(bg) < 0.45 && bg !== '#141014' ? bg : luma(accent) < 0.4 ? accent : luma(fg) < 0.4 ? fg : shade(mixHex(fg, bg, 0.5), -0.55));

  const bladeRoll = r(), bladeShape = r();
  const wantBlade = !overridden(b, 'detail.blade') && typeof b.sign?.blade === 'boolean' ? b.sign.blade : !!d.blade || feat(/blade/) || /blade|projecting/.test(hints) || (!Array.isArray(d.runs) && bladeRoll < k.blade * (observed ? 0 : researched ? 0.3 : 1));
  const blade = !wantBlade ? 'none' : d.blade === 'round' || d.blade === 'rect' || d.blade === 'tall' ? d.blade : bladeShape < 0.4 ? 'round' : bladeShape < 0.78 || text.length > 12 ? 'rect' : 'tall';
  const patio = typeof d.patio === 'boolean' ? d.patio : feat(/patio|seat|beer_garden|terrace|railing/) || (!observed && r() < k.patio * (researched ? 0.5 : 1));

  const frame = parseColor(d.frame) ?? (sign === 'painted' || sign === 'letters' ? (r() < 0.55 ? shade(luma(bg) > 0.4 ? fg : bg, -0.25) : pick(r, ['#1f2124', '#2c2520', '#e8e2d4'])) : pick(r, ['#1e2023', '#2b2e32', '#3a3430', '#9a9da0', '#1e2023']));
  const wallColor = parseColor(d.wallColor);
  const ls = feat(/bays/) ? 'garage' : Object.hasOwn(LAYOUT_SCENE, d.layout ?? '') ? LAYOUT_SCENE[d.layout!] : undefined;
  const scene = ls && !(ls === 'cafe' && (k.scene === 'boba' || k.scene === 'bakery')) && !(ls === 'bar' && kind !== 'venue' && !FOOD.has(kind)) ? ls : k.scene;
  return applyBrand({
    kind, text, sub, fg, bg, accent, frame, font, track, icon, sign, awning, awningColor, stripe: parseColor(d.stripe), blade, patio,
    board: typeof d.board === 'boolean' ? d.board : feat(/board|sidewalk_sign|sandwich|a_frame|chalk/) || r() < k.board * 0.8,
    neonWindow: feat(/neon/) || r() < (['bar', 'club', 'pizza', 'smoke', 'tattoo', 'liquor', 'asian', 'fastfood', 'convenience', 'salon'].includes(kind) ? 0.6 : 0.1) * (observed ? 0.7 : 1),
    planters: feat(/planter|flower/) || r() < (FOOD.has(kind) || kind === 'apparel' || kind === 'hotel' ? 0.4 : 0.15) * (observed ? 0.4 : 1),
    scene,
    width: k.width + (brand ? 1.5 : 0) + (r() - 0.5) * 2.5,
    hours: k.hours, warm: !['convenience', 'grocery', 'pharmacy', 'electronics', 'clinic', 'laundry', 'auto', 'fuel', 'bank'].includes(kind) && !(kind === 'fastfood' && brand),
    chain: !!brand, sourced: !!(givenFg || givenBg || b.sign?.text), seed,
    wall: wallColor && !/drywall|glass/.test(d.wall ?? '') ? { material: String(d.wall ?? ''), color: wallColor } : undefined,
    base: parseColor(d.base), band: guessed && !overridden(b, 'detail.band') ? undefined : parseColor(d.band), bladeBg: parseColor(d.bladeBg), bladeFg: parseColor(d.bladeFg),
    specials: Array.isArray(d.specials) && d.specials.length && (FOOD.has(kind) || SHOPS.has(kind) || kind === 'store') ? d.specials.filter((v) => typeof v === 'string') : undefined,
    livery: brand && !fixedColor && !guessed && givenBg && vivid(fg) < 90 && vivid(bg) < 90 && vivid(house!) > 110 ? { fg: brand.fg, bg: brand.bg } : undefined,
    bladeText: typeof d.bladeText === 'string' ? d.bladeText : undefined,
    extras: new Set([...feats, ...(d.vinyl || /vinyl/.test(hints) ? ['vinyl'] : []), ...(hints ? [`sign:${hints}`] : [])]), observed,
  }, brand, b, d);
}

const faceOf = (v: unknown): FontKey | undefined => (typeof v !== 'string' || !v.trim() ? undefined : Object.hasOwn(FONTS, v) ? (v as FontKey) : fontFrom({ font: v, family: v }, '', '', mulberry(1), ['soft']) ?? 'soft');

function letter(o: BrandedStyle, d: Detail) {
  if (d.vertical === true) o.vertical = 'stacked'; else if (d.vertical === 'rotated') o.vertical = 'rotated';
  if (typeof d.icon === 'string' && ICONS.has(d.icon)) { o.icon = d.icon as IconKey; delete o.brandMark; }
  if (d.mark === 'only' || d.mark === 'above') { o.mark = d.mark; if (o.icon === 'none') o.icon = 'mono'; }
  o.outline = parseColor(d.outline);
  o.subFont = faceOf(d.subFont) ?? (typeof d.subFont === 'string' && d.subFont.trim() ? 'soft' : undefined);
  const runs = Array.isArray(d.runs) ? d.runs.filter((q) => typeof q?.text === 'string' && q.text).slice(0, 16).map((q) => ({ text: q.text, color: parseColor(q.color), font: faceOf(q.font), scale: typeof q.scale === 'number' && q.scale > 0 ? Math.min(3, Math.max(0.3, q.scale)) : 1 })) : [];
  if (runs.some((q) => q.text.trim())) {
    runs[0] = { ...runs[0], text: runs[0].text.trimStart() }; runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
    o.runs = runs.filter((q) => q.text); o.text = runs.map((q) => q.text).join('').replace(/\n/g, ' '); delete o.brandLayout;
  }
}

function crowded(sub: string, d: Detail, lettered?: string) {
  const key = (t: unknown) => (typeof t === 'string' ? t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') : ''), k = key(sub);
  const said = [lettered, d.awningText, ...(Array.isArray(d.extraSigns) ? d.extraSigns : []).flatMap((x) => (x ? [x.text ?? (Array.isArray(x.runs) ? x.runs.map((q) => q?.text ?? '').join('') : ''), x.sub] : []))];
  if (k && said.some((t) => key(t).includes(k))) return true;
  return !d.subFont && !!d.signH && (d.mount === 'awning' || d.mount === 'top') && Array.isArray(d.runs);
}

export function furnish(s: Style, b: Business, d: Detail): Style {
  const lay = String(d.layout ?? '').toLowerCase(), base = s.scene === 'garage' && lay && overridden(b, 'layout') ? LAYOUT_SCENE[lay] ?? KINDS[s.kind].scene : s.scene;
  const [scene, first, span] = sceneFor(s.kind, `${normalize(b.name ?? '')} ${normalize(d.subcat ?? '')}`, lay, base, s.chain);
  const short = /\S\s{2,}\S|\s\|\s/.test(s.text) && b.name && b.name.length < s.text.length ? b.name : undefined;
  const o: BrandedStyle = { ...s };
  if (o.brandMark && !Object.hasOwn(MARKS, o.brandMark)) { if (o.icon === `brand:${o.brandMark}`) o.icon = String(o.brandMark) === 'bullseye' ? 'target' : 'none'; delete o.brandMark; }
  letter(o, d);
  if (o.sub && !overridden(b, 'detail.sub') && !overridden(b, 'sign.subtitle') && crowded(o.sub, d, o.runs && o.text)) o.sub = undefined;
  const cloth = overridden(b, 'detail.awningColor') || overridden(b, 'awningColor') ? parseColor(d.awningColor) : undefined;
  if (cloth) o.awningColor = cloth;
  const words = typeof d.awningText === 'string' ? d.awningText.trim() : '';
  const asks = !!words || d.awningText === true || (Array.isArray(d.extraSigns) && d.extraSigns.some((x) => x?.mount === 'awning'));
  if ((d.mount === 'awning' || asks) && o.awning === 'none') { o.awning = 'shed'; o.awningColor = parseColor(d.awningColor) ?? o.bg; }
  if (o.extras?.has('plain')) { o.neonWindow = o.extras.has('neon'); o.planters &&= o.extras.has('planters'); o.board &&= d.board ?? o.extras.has('board'); }
  if (typeof d.neon === 'boolean') o.neon = o.neonWindow = d.neon;
  if (typeof d.posters === 'boolean') o.posters = d.posters;
  const mq = d.marquee && typeof d.marquee === 'object' ? d.marquee : undefined;
  if (mq) {
    const board = parseColor(mq.board), body = parseColor(mq.body) ?? o.bg;
    o.sign = 'marquee';
    o.marquee = { body, stripe: parseColor(mq.stripe), font: overridden(b, 'detail.font') || overridden(b, 'detail.family') || overridden(b, 'sign.font') ? faceOf(d.font ?? d.family) : undefined };
    o.bg = board ?? '#ece2c8';
    if (!board || (!(overridden(b, 'detail.fg') || overridden(b, 'sign.color')) && contrast(o.fg, board) < 3)) o.fg = board ? readableOn(board) : '#1a1a1a';
    delete o.brandLayout;
  }
  if (d.blade === 'none' || mq?.blade === false) { o.blade = 'none'; o.bladeSet = false; }
  else if (overridden(b, 'detail.blade') && (d.blade === 'round' || d.blade === 'rect' || d.blade === 'tall')) o.bladeSet = true;
  else if (mq?.blade === true && o.blade === 'none') { o.blade = 'tall'; o.bladeSet = true; }
  const panel = parseColor(d.backing);
  if (panel) {
    o.backing = true; o.bg = panel; o.livery = undefined; delete o.brandLayout;
    if (!overridden(b, 'detail.fg') && !overridden(b, 'sign.color') && contrast(o.fg, panel) < 2.2) o.fg = readableOn(panel);
  } else if (typeof d.backing === 'boolean') o.backing = d.backing;
  if (typeof d.bandMaterial === 'string' && d.bandMaterial.trim()) {
    o.bandWall = { material: d.bandMaterial.toLowerCase(), color: overridden(b, 'detail.band') ? parseColor(d.band) : undefined };
    o.backing ??= false;
  }
  if (o.backing === false) delete o.brandLayout;
  if ((d.bladeAt === 'left' || d.bladeAt === 'right' || Number.isFinite(d.bladeAt)) && d.blade !== 'none') o.bladeSet = true;
  stackOf(o, d, (overridden(b, 'detail.blade') && d.blade === 'tall') || overridden(b, 'detail.bladeText') || d.mount === 'blade');
  if ((o.stack?.cols || o.stack?.head) && d.blade === undefined) { o.blade = 'tall'; o.bladeSet = true; }
  if ((d.mount === 'blade' || o.bladeSet) && o.blade === 'none') o.blade = (o.bladeText ?? o.text).length > 10 ? 'rect' : 'tall';
  delete o.cloth;
  if (asks || d.awningTextOn === 'slope') {
    const each = !!words || d.awningText === true, ink = parseColor(d.awningTextColor);
    o.cloth = { on: d.awningTextOn === 'slope' ? 'slope' : 'valance', each, ink: !!ink };
    if (each || ink) o.cloth.style = extraStyle(o, { text: words || undefined, fg: ink, sub: each ? '' : undefined });
  }
  return { ...o, scene, short, rooms: first === undefined ? undefined : [first, span ?? 1] };
}

function stackOf(o: Style, d: Pick<Detail, 'bladeCols' | 'bladeHead'>, whole: boolean) {
  const cols = d.bladeCols === 2 || d.bladeCols === 3 ? d.bladeCols : undefined, head = typeof d.bladeHead === 'string' ? d.bladeHead.trim() || undefined : undefined;
  const long = (o.bladeText || o.text).trim().length > 9;
  o.stack = (whole && long) || cols || head ? { cols, head } : undefined;
}

export function extraStyle(m: Style, x: ExtraSign): Style {
  const o: BrandedStyle = { ...m, short: undefined, bladeBg: undefined, bladeFg: undefined, marquee: undefined, vertical: undefined, mark: undefined, blade: 'none', bladeSet: undefined, bladeText: undefined };
  o.sign = (typeof x.type === 'string' ? signKindFrom(x.type.toLowerCase()) : undefined) ?? (m.sign === 'marquee' ? 'channel' : m.sign);
  const fg = parseColor(x.fg), bg = parseColor(x.bg) ?? parseColor(x.backing);
  if (fg) o.fg = fg;
  if (bg) { o.bg = bg; if (!fg && contrast(o.fg, bg) < 2.2) o.fg = readableOn(bg); }
  o.accent = parseColor(x.accent) ?? (fg || bg ? o.fg : m.accent);
  if (fg || bg) { o.livery = undefined; delete o.brandLayout; }
  const face = faceOf(x.font);
  if (face) { o.font = face; o.track = 0; delete o.brandLayout; }
  const text = typeof x.text === 'string' ? x.text.trim() : '';
  const worded = !!text || Array.isArray(x.runs);
  if (text) o.text = text;
  if (worded) { o.sub = o.runs = undefined; o.icon = 'none'; o.chain = false; delete o.brandLayout; delete o.brandMark; }
  if (typeof x.sub === 'string') o.sub = x.sub.trim() || undefined;
  if (x.case === 'upper') o.text = cased(o.text.toUpperCase(), o.font); else if (x.case === 'lower') o.text = o.text.toLowerCase();
  letter(o, x);
  if (x.backing !== undefined) o.backing = typeof x.backing === 'boolean' ? x.backing : parseColor(x.backing) ? true : m.backing;
  if (o.backing === false) delete o.brandLayout;
  if (x.mount === 'blade') o.blade = x.blade === 'round' || x.blade === 'rect' || x.blade === 'tall' ? x.blade : o.text.length > 10 ? 'rect' : 'tall';
  stackOf(o, x, x.blade === 'tall');
  if (o.stack?.cols || o.stack?.head) o.blade = x.blade === 'round' || x.blade === 'rect' ? x.blade : 'tall';
  return o;
}
