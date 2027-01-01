import type { RoomPurpose } from './sense-purpose.ts';
import { drinkOf, foodOf } from './sense-trades.ts';
import type { Scheme, Skin } from './tpl-home-style.ts';

export interface Trade {
  scheme: Scheme;
  art: string[];
  dressed: boolean;
  notice?: boolean;
}

const S = (m: string, c?: number): Skin => ({ m, c });
const arts = (s: string) => s.split(' ').filter(Boolean).map((a) => (a.includes(':') ? a.slice(1) : `hd_art_${a}`));
const look = (floor: Skin, wall: Skin, dado: Skin, cap: number, o: Partial<Scheme> = {}): Scheme =>
  ({ floor, wall, ceil: S('paint', 0xeeebe4), trim: 0x4e4c4a, dado: { skin: dado, top: 1.3, cap }, lamp: 'recessed', warm: 0.8, power: 1.25, ...o });
const T = (scheme: Scheme, art: string, dressed = true, notice = false): Trade => ({ scheme, art: arts(art), dressed, notice });

const TRADES: [RegExp, Trade][] = [
  [/^(coffee|bakery|sweets|cafe|bubble_tea|smoothie|ice_cream)$/, T(look(S('checker_tile'), S('paint', 0xe8dcc4), S('wainscot', 0x8aa090), 0x6a8070), 'cafe_latte cafe_coffee_hills cafe_caffe')],
  [/^(italian|pizza|mediterranean|latin)$/, T(look(S('quarry_tile'), S('paint', 0xe6d2b0), S('wall_tile', 0xc89070), 0x7a4430), 'cafe_still_life cafe_citrus cafe_sidewalk')],
  [/^(sushi|hot_pot|noodles|chinese|asian|indian)$/, T(look(S('floor_tile', 0x6e6a66), S('paint', 0xd8ccb8), S('wood_slat'), 0x5a3c28), 'home_cranes academic_ink_mountains')],
  [/^(steakhouse|wine_bar|cocktail_bar)$/, T(look(S('marble'), S('wallpaper', 0x5a4a44), S('wood_panel'), 0x4a3020, { power: 1.4, warm: 0.9 }), 'bar_jazz_stage bar_tall_ships')],
  [/^(diner|burgers|chicken|sandwiches|fast_food)$/, T(look(S('checker_tile'), S('paint', 0xece4d0), S('wall_tile', 0xb85a4a), 0xe8e8e4, { warm: 0.6 }), 'cafe_sidewalk home_good_company', false)],
  [/^(barbecue)$/, T(look(S('floor_tile', 0x6a5e54), S('paint', 0xb89a78), S('wood_panel'), 0x4a3020), 'bar_farm_sunset home_canyon')],
  [/^(taproom|pub)$/, T(look(S('floor_tile', 0x5e5a56), S('paint', 0x6a7a68), S('wood_panel'), 0x4a3020, { power: 1.35 }), 'bar_hops bar_tall_ships bar_farm_sunset', false)],
  [/^(sports_bar)$/, T(look(S('floor_tile', 0x5a5c60), S('paint', 0x3e4c66), S('wall_tile', 0xc8c8c4), 0xd86a28, { power: 1.35, warm: 0.65 }), ':local_legends_athlete_frame', false)],
  [/^(nightclub|music_venue|gaming_lounge|bar|records|tattoo|bowling|escape_room)$/, T(look(S('checker_tile'), S('paint', 0x4a4458), S('wall_tile', 0x8a6a8a), 0x2e2a34, { power: 1.4, warm: 0.7 }), 'bar_live_music bar_night_street bar_psych_sun', false)],
  [/^(restaurant|catering|specialty_food)$/, T(look(S('floor_tile', 0x8a8078), S('paint', 0xd8cbb4), S('wall_tile', 0x7a8a80), 0xb89248), 'cafe_still_life cafe_berries')],
  [/^(hair|nails|spa|massage|beauty|tanning|barber|yoga|flowers|clothing|jewelry)$/, T(look(S('marble'), S('wallpaper', 0xe0cfc8), S('wall_tile', 0xe8e0d8), 0xb89248), 'home_blush_abstract home_monstera cafe_tulips')],
  [/^(books|law|furniture|museum|funeral)$/, T(look(S('floor_tile', 0x9a9084), S('wallpaper', 0x8a9484), S('wainscot', 0x7a5234), 0x7a5234, { power: 1.3 }), 'academic_river_valley bar_tall_ships')],
  [/^(childcare|pediatrics|tutoring|hobby)$/, T(look(S('floor_tile', 0xb0b8b8), S('paint', 0xe4e8e0), S('wall_tile', 0x9cc0d0), 0xd8b46a, { warm: 0.6 }), 'academic_star_chart bar_tiger home_cranes', false)],
  [/^(contractor|auto_repair|hardware|repair|car_wash|self_storage)$/, T(look(S('floor_tile', 0x7a7874), S('paint', 0xc4c0b4), S('glazed_block', 0xa8a498), 0x6a5a40, { ceil: S('ceiling_tile', 0xd8d6d0), lamp: 'troffer', warm: 0.5, power: 1.15, dado: { skin: S('glazed_block', 0xa8a498), top: 1.3, cap: 0x6a5a40, stripe: 0x8a6a30 } }), '', false, true)],
  [/^(art|design|craft|pottery|photo_studio|media|gifts)$/, T(look(S('floor_terrazzo', 0xb0aaa0), S('paint', 0xc8a088), S('wall_tile', 0xe4e0d8), 0x4a4a4a), 'academic_ember_abstract home_blush_abstract')],
  [/^(gym|group_fitness|climbing|martial_arts)$/, T(look(S('floor_tile', 0x8a8e92), S('paint', 0xdcdcd8), S('wall_tile', 0x8a9aa8), 0x3e5a78, { warm: 0.5, dado: { skin: S('wall_tile', 0xa8b4be), top: 1.5, cap: 0x3e5a78, stripe: 0x3e5a78 } }), 'home_canyon academic_ink_mountains', false)],
  [/^(theater|event_venue)$/, T(look(S('marble'), S('wallpaper', 0x7a4a48), S('wood_panel'), 0x4a3020, { power: 1.4, crown: true }), 'bar_jazz_stage academic_colonnade', false)],
];
const BY_NAME: [RegExp, string][] = [[/sakura|sakanaya|dim sum|sticky rice|wok|thai|pho|ramen|korea/, 'asian'], [/chop ?house|steak/, 'steakhouse'], [/tap ?house|brew|pub/, 'taproom'], [/nopal|taco|cantina|trattoria|osteria/, 'latin'], [/perkins|ihop|denny|diner/, 'diner'], [/papa john|domino/, 'pizza'], [/cafe|café|coffee/, 'cafe']];
const BY_BUILDING: Record<string, string> = { cafe: 'cafe', restaurant: 'restaurant', bar: 'pub', salon: 'hair', workshop: 'contractor', auto: 'auto_repair', warehouse: 'contractor', utility: 'contractor', museum: 'museum', school: 'tutoring', library: 'books', arts: 'art', gym: 'gym', theater: 'theater', event: 'event_venue' };

export function tradeLook(p: RoomPurpose, near: RoomPurpose[] = [], building = ''): Trade | undefined {
  const find = (t: string | undefined) => (t ? TRADES.find(([re]) => re.test(t))?.[1] : undefined);
  let t: string | undefined = p.trade ?? near.find((q) => q.trade)?.trade ?? BY_BUILDING[p.building];
  if (t && /^(restaurant|bar|cafe|pub)$/.test(t)) {
    const n = (p.tenant?.name ?? building).toLowerCase();
    t = BY_NAME.find(([re]) => re.test(n))?.[1] ?? (t === 'restaurant' || t === 'cafe' ? foodOf(n) : drinkOf(n)) ?? t;
  }
  return find(t);
}
