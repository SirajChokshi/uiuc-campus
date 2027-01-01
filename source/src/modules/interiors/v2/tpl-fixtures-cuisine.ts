import type { Look } from '../character.ts';
import type { Decor } from './tpl-fixtures-decor.ts';
import type { Shape } from './tpl-fixtures-draw.ts';
import type { Dish } from './tpl-fixtures-food.ts';

export type Cuisine = 'ramen' | 'sushi' | 'poke' | 'kbbq' | 'korean' | 'chinese' | 'sichuan' | 'hotpot' | 'noodles' | 'dimsum' | 'thai' | 'pho'
  | 'indian' | 'mezze' | 'african' | 'mexican' | 'italian' | 'pizza' | 'bbq' | 'boba';
export type Serve = 'counter' | 'sushi' | 'grill' | 'hotpot' | 'rounds' | 'buffet' | 'oven';

export interface Cook {
  id: Cuisine;
  base: string;
  decor: Decor;
  serve?: Serve;
  each: Dish[]; shared: Dish[];
  ware: 'sticks' | 'spoons' | 'forks' | 'none';
  sauce?: 'soy' | 'sriracha' | 'soju' | 'salsa' | 'oil' | 'bbq' | 'tea';
  cloth?: number; runner?: number;
  sign: string;
  menu: string;
  look?: Look;
  light?: { shape: Shape; body: number; r: number };
  chair?: string; bench?: string;
  side?: string[];
  top?: string[];
}

const plaster = 'painted_plaster';
const walls = (floor: string, wc: number, dado: number, o: Look = {}): Look => ({ floor, wall: plaster, wc, ceiling: plaster, cc: 0xece4d4, wainscot: dado, trim: dado, frame: dado, rail: dado, ...o });

export const COOKS: Record<Cuisine, Cook> = {
  ramen: { id: 'ramen', base: 'noodle', decor: 'japanese', serve: 'counter', each: ['ramen', 'ramen', 'shoyu'], shared: ['gyoza'], ware: 'sticks', sauce: 'soy',
    sign: 'RAMEN', menu: 'Ramen|Tonkotsu|Spicy Miso|Shoyu|Shio;Sides|Gyoza|Karaage|Chashu Bun|Edamame;Drinks|Green Tea|Ramune|Draft Beer|Sake',
    look: walls('wood_plank', 0xd8c8a8, 0x3a2a20, { ceiling: 'wood_beam', cc: 0x6a5040 }), light: { shape: 'chochin', body: 0xc8643c, r: 0.18 },
    chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  sushi: { id: 'sushi', base: 'noodle', decor: 'japanese', serve: 'sushi', each: ['sushi', 'maki', 'sushi'], shared: ['miso', 'sake'], ware: 'sticks', sauce: 'soy',
    sign: 'SUSHI', menu: 'Rolls|California|Spicy Tuna|Dragon Roll|Rainbow Roll;Nigiri|Salmon|Tuna|Yellowtail|Eel;Kitchen|Miso Soup|Edamame|Gyoza|Tempura',
    look: walls('wood_plank', 0xe2d6be, 0x3e2c20, { ceiling: 'wood_beam', cc: 0xcbbda4 }), light: { shape: 'andon', body: 0x2e221a, r: 0.17 },
    chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  poke: { id: 'poke', base: 'noodle', decor: 'poke', each: ['poke', 'poke2'], shared: [], ware: 'sticks',
    sign: 'POKE', menu: 'Build a Bowl|Small Bowl|Regular Bowl|Large Bowl|Family Bowl;Proteins|Ahi Tuna|Salmon|Shrimp|Tofu;Toppings|Edamame|Mango|Seaweed|Avocado',
    look: walls('luxury_vinyl_plank', 0xe8e2d4, 0x3a7a80, { fc: 0xdcc49c }), light: { shape: 'rattan', body: 0xb08a58, r: 0.26 }, chair: 'uiuc_ike_dining_chair' },
  kbbq: { id: 'kbbq', base: 'noodle', decor: 'korean', serve: 'grill', each: ['banchan'], shared: ['meat'], ware: 'spoons', sauce: 'soju',
    sign: 'KOREAN BBQ', menu: 'Beef|Galbi|Bulgogi|Brisket|Ribeye;Pork & Chicken|Pork Belly|Spicy Pork|Chicken Bulgogi|Combo;Sides|Kimchi Stew|Bibimbap|Cold Noodles|Soju',
    look: walls('hardwood', 0xb8a890, 0x2e2622, { fc: 0x6a4a34, ceiling: 'exposed_structure', cc: 0x3a3634 }), light: { shape: 'dome', body: 0x2a2624, r: 0.22 },
    chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  korean: { id: 'korean', base: 'noodle', decor: 'korean', each: ['bibimbap', 'jjigae', 'bibimbap'], shared: ['banchan', 'kchicken'], ware: 'spoons', sauce: 'soju',
    sign: 'KOREAN KITCHEN', menu: 'Rice Bowls|Bibimbap|Bulgogi Bowl|Spicy Pork|Tofu Bowl;Stews|Kimchi Jjigae|Sundubu|Doenjang|Army Stew;Sides|Kimbap|Tteokbokki|Fried Chicken|Japchae',
    look: walls('wood_plank', 0xe4dccc, 0x5a3c28, { ceiling: 'wood_beam', cc: 0xd8ccb8 }), light: { shape: 'andon', body: 0x5a3c28, r: 0.17 },
    chair: 'uiuc_ike_dining_chair', bench: 'com_booth_bench' },
  chinese: { id: 'chinese', base: 'china', decor: 'chinese', serve: 'rounds', each: ['rice'], shared: ['kungpao', 'greens', 'lomein', 'steamer'], ware: 'sticks', sauce: 'tea',
    sign: 'CHINESE KITCHEN', menu: 'Classics|Kung Pao Chicken|Sesame Chicken|Mapo Tofu|Beef & Broccoli;Rice & Noodles|Fried Rice|Lo Mein|Chow Fun|House Special;Starters|Egg Rolls|Dumplings|Wonton Soup|Hot & Sour Soup',
    light: { shape: 'paper', body: 0xc89a40, r: 0.21 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  sichuan: { id: 'sichuan', base: 'china', decor: 'sichuan', serve: 'rounds', each: ['rice'], shared: ['chili', 'mapo', 'kungpao'], ware: 'sticks', sauce: 'tea',
    sign: 'SICHUAN KITCHEN', menu: 'Sichuan Classics|Mapo Tofu|Kung Pao Chicken|Chili Fish|Twice-Cooked Pork;Dry Pots|Spicy Chicken|Cauliflower|Beef Dry Pot|Cumin Lamb;Noodles|Dan Dan|Chongqing|Wontons in Chili Oil|Cold Noodles',
    look: walls('hardwood', 0xd8b890, 0x7a2018, { fc: 0x6a4a34, cc: 0xe8d8c0, rail: 0xa8843e }), light: { shape: 'paper', body: 0xc89a40, r: 0.21 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  hotpot: { id: 'hotpot', base: 'china', decor: 'sichuan', serve: 'hotpot', each: [], shared: [], ware: 'none',
    sign: 'HOT POT', menu: 'Broths|Spicy Mala|Tomato|Mushroom|Half & Half;Meats|Beef Rolls|Lamb Rolls|Pork Belly|Meatballs;Extras|Noodles|Tofu|Greens|Sauce Bar',
    light: { shape: 'paper', body: 0xc89a40, r: 0.21 }, side: ['hd_var_com_serving_line_a'] },
  noodles: { id: 'noodles', base: 'china', decor: 'chinese', each: ['beefnoodle', 'malatang', 'beefnoodle'], shared: ['gyoza'], ware: 'sticks', sauce: 'soy',
    sign: 'NOODLES', menu: 'Noodle Soups|Beef Noodle Soup|Spicy Broth|Tomato Broth|Wonton Noodles;Dry Noodles|Dan Dan|Scallion Oil|Chow Mein|Sesame Noodles;Sides|Dumplings|Cucumber Salad|Scallion Pancake|Tea Eggs',
    light: { shape: 'paper', body: 0xc89a40, r: 0.22 }, chair: 'uiuc_ike_dining_chair', bench: 'com_booth_bench' },
  dimsum: { id: 'dimsum', base: 'china', decor: 'chinese', serve: 'rounds', each: ['rice'], shared: ['steamer', 'steamer2', 'steamer'], ware: 'sticks', sauce: 'tea', cloth: 0xeee6d6,
    sign: 'DIM SUM', menu: 'Steamed|Har Gow|Siu Mai|BBQ Pork Buns|Soup Dumplings;Fried|Spring Rolls|Taro Puffs|Turnip Cake|Potstickers;Sweets|Egg Tarts|Sesame Balls|Mango Pudding|Jasmine Tea',
    light: { shape: 'paper', body: 0xc89a40, r: 0.21 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  thai: { id: 'thai', base: 'noodle', decor: 'thai', each: ['padthai', 'curry', 'greencurry'], shared: ['rolls', 'tomyum'], ware: 'forks', sauce: 'sriracha', runner: 0x6a2a4a,
    sign: 'THAI CUISINE', menu: 'Noodles|Pad Thai|Drunken Noodles|Pad See Ew|Basil Fried Rice;Curries|Green Curry|Red Curry|Massaman|Panang;Starters|Spring Rolls|Satay|Tom Yum|Thai Iced Tea',
    look: walls('hardwood', 0xd8b88a, 0x4a2a1c, { fc: 0x6a4a34, cc: 0xe8d8bc, rail: 0xa8843e }), light: { shape: 'rattan', body: 0xa87840, r: 0.24 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  pho: { id: 'pho', base: 'noodle', decor: 'viet', each: ['pho', 'pho', 'bun'], shared: ['rolls'], ware: 'sticks', sauce: 'sriracha',
    sign: 'PHO', menu: 'Pho|Rare Beef|Brisket|Chicken|Combination;Vermicelli|Grilled Pork|Lemongrass Chicken|Shrimp|Tofu;Starters|Spring Rolls|Egg Rolls|Banh Mi|Iced Coffee',
    look: walls('wood_plank', 0xe0c48a, 0x4a3424), light: { shape: 'silk', body: 0xc8843c, r: 0.18 }, chair: 'uiuc_ike_dining_chair', bench: 'com_booth_bench' },
  indian: { id: 'indian', base: 'spice', decor: 'indian', serve: 'buffet', each: ['thali'], shared: ['kadai', 'naan', 'kadai2'], ware: 'forks', runner: 0x6e2a22,
    sign: 'INDIAN CUISINE', menu: 'Curries|Butter Chicken|Tikka Masala|Chana Masala|Palak Paneer;Biryani|Chicken Biryani|Lamb Biryani|Veg Biryani|Tandoori Chicken;Breads & Sides|Garlic Naan|Samosa|Pakora|Mango Lassi',
    light: { shape: 'onion', body: 0x9a7434, r: 0.17 }, bench: 'com_booth_bench' },
  mezze: { id: 'mezze', base: 'spice', decor: 'mezze', each: ['kebab', 'falafel'], shared: ['hummus', 'pita'], ware: 'forks',
    sign: 'MEDITERRANEAN', menu: 'Platters|Chicken Shawarma|Lamb Gyro|Mixed Grill|Falafel Plate;Wraps|Chicken Wrap|Gyro Pita|Falafel Wrap|Kebab Wrap;Sides|Hummus|Baba Ghanoush|Greek Salad|Baklava',
    look: walls('terrazzo', 0xe6dcc8, 0x2a4a6a, { cc: 0xf0eae0 }), light: { shape: 'onion', body: 0x9a7434, r: 0.16 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  african: { id: 'african', base: 'spice', decor: 'african', each: ['jollof', 'stew'], shared: ['injera', 'plantain'], ware: 'forks', runner: 0x9a6a24,
    sign: 'AFRICAN CUISINE', menu: 'Plates|Jollof Rice|Grilled Chicken|Beef Stew|Vegetable Stew;Sides|Greens|Beans|Fried Plantain|Flatbread;Drinks|Ginger Beer|Hibiscus|Mango Juice|Spiced Tea',
    look: walls('hardwood', 0xd8b080, 0x5a3420), light: { shape: 'rattan', body: 0x9a7040, r: 0.26 }, chair: 'com_chair_wood_slat', bench: 'com_booth_bench' },
  mexican: { id: 'mexican', base: 'cantina', decor: 'mexican', each: ['tacos', 'enchilada', 'tacos'], shared: ['chips', 'guac'], ware: 'forks', sauce: 'salsa',
    sign: 'COCINA MEXICANA', menu: 'Tacos|Carne Asada|Al Pastor|Carnitas|Pollo;Plates|Enchiladas|Burrito|Fajitas|Quesadilla;Sides|Chips & Salsa|Guacamole|Elote|Horchata',
    light: { shape: 'lantern', body: 0x2a2622, r: 0.13 } },
  italian: { id: 'italian', base: 'trattoria', decor: 'italian', each: ['pasta', 'pasta2', 'parm'], shared: ['bread'], ware: 'forks', sauce: 'oil', top: ['hd_clutter_bar_wine'],
    sign: 'TRATTORIA', menu: 'Pasta|Spaghetti|Fettuccine Alfredo|Lasagna|Penne Arrabbiata;Secondi|Chicken Parm|Eggplant Parm|Osso Buco|Veal Marsala;Antipasti|Bruschetta|Calamari|Caprese|Minestrone' },
  pizza: { id: 'pizza', base: 'trattoria', decor: 'italian', serve: 'oven', each: ['slice'], shared: ['pizza', 'pizza2'], ware: 'forks', sauce: 'oil',
    sign: 'PIZZERIA', menu: 'Pizza|Margherita|Pepperoni|Sausage|Quattro Formaggi;Specials|Diavola|Prosciutto|Funghi|Calzone;Sides|Garlic Knots|Caesar Salad|Arancini|Tiramisu' },
  bbq: { id: 'bbq', base: 'smokehouse', decor: 'bbq', each: ['brisket', 'ribs'], shared: ['mac'], ware: 'forks', sauce: 'bbq', top: ['hd_clutter_bar_pints'],
    sign: 'BARBECUE', menu: 'Plates|Brisket|Pulled Pork|Ribs|Smoked Chicken;Sandwiches|Pork Sandwich|Brisket Melt|Sausage|Combo;Sides|Mac & Cheese|Slaw|Beans|Cornbread' },
  boba: { id: 'boba', base: 'tea', decor: 'boba', each: ['boba', 'boba2'], shared: [], ware: 'none',
    sign: 'BUBBLE TEA', menu: 'Milk Tea|Classic|Brown Sugar|Taro|Thai Tea;Fruit Tea|Mango|Peach|Strawberry|Passion Fruit;Toppings|Boba|Lychee Jelly|Pudding|Cheese Foam' },
};

export function quickCook(K: Cook): Cook {
  if (K.id === 'chinese') return { ...K, serve: undefined, each: ['combo', 'combo2'], shared: [], sauce: 'soy' };
  if (K.id === 'sichuan') return { ...K, serve: undefined, each: ['combo2', 'malatang'], shared: [], sauce: 'soy' };
  return K.top ? { ...K, top: undefined } : K;
}

const BBQ = /bbq|bar-b-q|bar-b-que|barbe[cq]ue|k-?bbq|tabletop grill|grill(ed)? at (the|your) table/;
const KOREA = /korea|bibimbap|kimbap|gimbap|\bbap\b|\bbab\b|bonchon|bulgogi|kimchi|seoul|soondubu|sundubu|tteokbokki|pocha/;

function named(t: string): Cuisine | undefined {
  if (!t) return undefined;
  if (/hot.?pot|shabu|huoguo/.test(t)) return 'hotpot';
  if (/ramen|udon|tonkotsu|\bsoba\b/.test(t)) return 'ramen';
  if (KOREA.test(t)) return BBQ.test(t) || /galbi|kalbi|samgyeopsal|gogi/.test(t) ? 'kbbq' : 'korean';
  if (/k-?bbq|galbi|samgyeopsal/.test(t)) return 'kbbq';
  if (/sushi|omakase|sashimi|izakaya|japan|hibachi|teppan|yakitori|teriyaki|sakura|tokyo|osaka|kyoto/.test(t)) return 'sushi';
  if (/\bpok[eé]/.test(t)) return 'poke';
  if (/dim sum|yum cha/.test(t)) return 'dimsum';
  if (/szechuan|sichuan|hunan|chongqing|chengdu|spicy chin|chin\w* (spicy|skewer)/.test(t)) return 'sichuan';
  const china = /\bchin(a|ese)\b|canton|\bwok\b|wonton|\bmala(tang)?\b|peking|beijing|shanghai|yunnan|\bxi'?an\b|dumpling|taiwan|mandarin|hong kong|lanzhou/.test(t);
  if (china) return /noodle|mala|lanzhou/.test(t) ? 'noodles' : 'chinese';
  if (/india(?!na)|tandoor|himalaya|nepal|pakistan|punjab|biryani|masala|\bdosa|bombay|mumbai|delhi|bengal|bangladesh|sri lanka|chaat/.test(t)) return 'indian';
  if (/\bthai\b|bangkok|\bsiam\b|\blao\b|laotian|pad thai/.test(t)) return 'thai';
  if (/\bph[oở](?![a-z])|vietnam|saigon|hanoi|banh mi/.test(t)) return 'pho';
  if (/noodle/.test(t)) return 'noodles';
  if (/ethiopia|eritrea|zambia|nigeria|ghana|kenya|senegal|somali|africa|jollof|injera|cameroon|uganda/.test(t)) return 'african';
  if (/middle east|mediterr|shawarma|falafel|halal|dubai|jerusalem|leban|turk|persian|iran|mezza|mezze|kebab|kabob|gyro|greek|arab|morocc|egypt|israel|syria|palestin|afghan|hummus/.test(t)) return 'mezze';
  if (/mexic|tex-mex|taco|taquer|burrito|cantina|cocina|oaxac|jalisco/.test(t)) return 'mexican';
  if (/pizz/.test(t)) return 'pizza';
  if (/ital|trattoria|ristorante|osteria|sicil|tuscan|neapolitan|pasta/.test(t)) return 'italian';
  if (BBQ.test(t) || /smokehouse/.test(t)) return 'bbq';
  return undefined;
}

export function cookOf(trade: string, name: string, room: string, said: string): Cook | undefined {
  if (/steak ?house|chop ?house|diner|breakfast|afro-caribbean|caribbean|latin|peruv|ecuador|cuban|colomb|salvador|filipin|malaysia|indonesia|burm|cajun|soul food/.test(trade) && !/mexic/.test(trade)) return undefined;
  let id = named(trade);
  const own = named(name);
  if (!id) id = own ?? named(room);
  else if (own && COOKS[own].base === COOKS[id].base && /^(chinese|sushi|korean|italian|thai)$/.test(id) && !(id === 'thai' && own === 'pho')) id = own;
  if (!id) {
    if (/american|burger|sandwich|deli\b|tavern|\bpub\b|french|bistro|seafood|salad|wings/.test(`${trade} ${name}`) && !/asian/.test(trade)) return undefined;
    id = named(said) ?? (/asian/.test(`${trade} ${name} ${room}`) ? 'chinese' : undefined);
    if (id === 'bbq' || id === 'italian' || id === 'pizza') return undefined;
  }
  if (!id) return undefined;
  const more = `${room} ${said}`;
  if (id === 'korean' && /korean (bbq|barbe[cq]ue)|k-?bbq|tabletop grill|grill(s|ed)? (at|in|on) (the|each|every|your) table|table(top)? grills/.test(more)) id = 'kbbq';
  if (id === 'chinese' && /szechuan|sichuan|hunan|chongqing|spicy/.test(`${trade} ${name} ${room}`)) id = 'sichuan';
  if (id === 'chinese' && /chili|chilli|spicy/.test(name)) id = 'sichuan';
  if (id === 'chinese' && /szechuan|sichuan|hunan/.test(said) && !/canton/.test(`${trade} ${name}`)) id = 'sichuan';
  if (id === 'sushi' && /ramen/.test(room) && !/sushi/.test(`${trade} ${name}`)) id = 'ramen';
  if (id === 'italian' && /pizzeria|pizza/.test(room)) id = 'pizza';
  if (id === 'bbq' && /asian/.test(`${trade} ${name}`)) id = 'chinese';
  if (id === 'bbq' && /korean (bbq|barbe[cq]ue|grill)|k-?bbq|galbi/.test(more)) id = 'kbbq';
  return COOKS[id];
}
