import type { Look } from '../character.ts';
import { styleOf } from '../gen/barkit.ts';
import { shade } from '../mesher.ts';
import { COOKS, cookOf, quickCook, type Cook } from './tpl-fixtures-cuisine.ts';
import type { Shape } from './tpl-fixtures-draw.ts';

export type Service = 'home' | 'counter' | 'table' | 'servery' | 'shared' | 'bar';
export type Tier = 'budget' | 'casual' | 'upscale';
export interface Style {
  id: string;
  service: Service;
  tier?: Tier;
  bar?: boolean;
  desk?: string;
  linen?: number;
  bench?: string;
  look: Look;
  light: { shape: Shape; body: number; r: number; warm: number; power: number };
  chair: string; two: string; four: string;
  long?: string; booth?: string; round?: string; high?: string; stool?: string;
  lounge?: [string, string, string];
  top: string[];
  art: string[];
  side: string[];
  taps?: boolean;
  games?: string[]; hang?: string[];
  busy: number;
  cook?: Cook;
  house?: string;
}

const OAK = 0x6a4428, DARK = 0x3e2a1c, CREAM = 0xeee6d4, BLACK = 0x2a2826;
const plaster = 'painted_plaster';

export const STYLES: Record<string, Style> = {
  home: {
    id: 'home', service: 'home',
    look: { floor: 'hardwood', wall: plaster, wc: 0xd9d2bc, ceiling: plaster, cc: 0xf0ebe0, wainscot: 0xe9e3d5, trim: 0xe9e3d5, frame: 0xe9e3d5, rail: 0xe9e3d5, drape: 0x7a6a52, classic: true },
    light: { shape: 'chandelier', body: 0xa8843e, r: 0.36, warm: 0.9, power: 1.08 },
    chair: 'hd_var_home_dining_chair_b', two: 'home_dining_table_round', four: 'home_dining_table', round: 'home_dining_table_round', long: 'com_table_communal',
    top: ['hd_clutter_kitchen_fruit'], art: ['home_bouquet', 'cafe_still_life', 'academic_river_valley'], side: ['home_tv_stand', 'home_bookshelf'], busy: 0,
  },
  home2: {
    id: 'home2', service: 'home',
    look: { floor: 'wood_plank', wall: plaster, wc: 0xb9c2b0, ceiling: plaster, cc: 0xf2eee6, wainscot: 0xeeeae0, trim: 0xeeeae0, frame: 0xeeeae0, rail: 0xeeeae0, drape: 0xc8b89a },
    light: { shape: 'chandelier', body: 0x4a3a2a, r: 0.34, warm: 0.85, power: 1.08 },
    chair: 'home_dining_chair', two: 'home_dining_table_round', four: 'home_dining_table', round: 'home_dining_table_round', long: 'com_table_communal',
    top: ['hd_clutter_kitchen_fruit'], art: ['home_lake_dusk', 'home_cove', 'cafe_tulips'], side: ['home_tv_stand', 'home_bookshelf'], busy: 0,
  },
  chapter: {
    id: 'chapter', service: 'shared',
    look: { floor: 'hardwood', wall: plaster, wc: 0xd8ccb0, ceiling: plaster, cc: 0xeee6d4, wainscot: OAK, trim: OAK, frame: CREAM, classic: true, sconce: true, drape: 0x6e3a30 },
    light: { shape: 'chandelier', body: 0xa8843e, r: 0.42, warm: 0.85, power: 1.1 },
    chair: 'uiuc_shebik_chair', two: 'home_dining_table_round', four: 'home_dining_table', long: 'com_table_communal',
    top: ['hd_clutter_cafe_condiments', 'hd_clutter_kitchen_fruit'], art: ['academic_river_valley', 'bar_tall_ships', 'academic_colonnade', 'home_cove'], side: ['com_coffee_bar', 'home_tv_stand', 'acad_piano_upright'], busy: 0.12,
  },
  chapter2: {
    id: 'chapter2', service: 'shared',
    look: { floor: 'hardwood', wall: plaster, wc: 0xc4cbbf, ceiling: plaster, cc: 0xf2eee6, wainscot: 0xece7dc, trim: 0xece7dc, frame: 0xece7dc, classic: true, sconce: true, drape: 0x8a7a60 },
    light: { shape: 'shade', body: 0xa8843e, r: 0.32, warm: 0.8, power: 1.1 },
    chair: 'hd_var_acad_chair_library_b', two: 'home_dining_table_round', four: 'home_dining_table', long: 'com_table_communal',
    top: ['hd_clutter_kitchen_fruit', 'hd_clutter_cafe_latte'], art: ['home_bouquet', 'cafe_still_life', 'home_lake_dusk', 'academic_coneflowers'], side: ['com_coffee_bar', 'home_tv_stand', 'home_bookshelf'], busy: 0.12,
  },
  canteen: {
    id: 'canteen', service: 'servery',
    look: { floor: 'luxury_vinyl_plank', wall: plaster, wc: 0xe6dcc8, ceiling: plaster, cc: 0xeeeae2, wainscot: 0x8a6444, trim: 0x6a5038, frame: 0x3a3a3a, rail: 0x6a5038 },
    light: { shape: 'shade', body: 0x3a3632, r: 0.34, warm: 0.6, power: 1.12 },
    chair: 'uiuc_ike_dining_chair', two: 'hd_var_com_table_two_top_b', four: 'uiuc_ike_dining_table', booth: 'hd_var_com_booth_double_b',
    top: ['hd_clutter_cafe_condiments', 'hd_clutter_cafe_takeaway'], art: ['cafe_coffee_hills', 'cafe_citrus', 'bar_farm_sunset', 'home_canyon'], side: ['com_drink_dispenser', 'com_tray_return', 'com_coffee_bar'], busy: 0.16,
  },
  hotel: {
    id: 'hotel', service: 'servery',
    look: { floor: 'luxury_vinyl_plank', wall: plaster, wc: 0xd8cfc0, ceiling: plaster, cc: 0xf0ece4, wainscot: 0x5e4a3a, trim: 0x4a3a2e, frame: 0x3a3430, rail: 0x4a3a2e, sconce: true },
    light: { shape: 'shade', body: 0x6a5a48, r: 0.32, warm: 0.75, power: 1.1 },
    chair: 'hd_var_com_chair_shell_b', two: 'hd_var_com_table_two_top_a', four: 'com_table_four_top', long: 'com_table_communal', booth: 'hd_var_com_booth_double_a',
    top: ['hd_clutter_cafe_latte', 'hd_clutter_cafe_pastry_board'], art: ['home_lake_dusk', 'home_blush_abstract', 'home_cranes'], side: ['com_coffee_bar', 'hd_var_com_drink_dispenser_a'], busy: 0.12,
  },
  coffee: {
    id: 'coffee', service: 'counter',
    look: { floor: 'hardwood', wall: plaster, wc: 0xe2d6c0, ceiling: 'wood_beam', cc: 0xd8ccb8, wainscot: 0x4e3a2a, trim: DARK, frame: BLACK, rail: DARK, sconce: true, signage: true },
    light: { shape: 'dome', body: 0x2f3a34, r: 0.26, warm: 0.9, power: 1.1 },
    chair: 'com_chair_bistro', two: 'com_table_bistro_round', four: 'com_table_four_top', long: 'com_table_communal', high: 'com_table_high', stool: 'com_stool_bar',
    lounge: ['home_sofa_leather', 'hd_var_home_armchair_b', 'home_coffee_table'],
    top: ['hd_clutter_cafe_latte', 'hd_clutter_cafe_pastry_board', 'hd_clutter_cafe_takeaway', 'hd_clutter_study_laptop'], art: ['cafe_latte', 'cafe_coffee_hills', 'cafe_caffe', 'cafe_sidewalk'], side: ['home_bookshelf', 'home_bookshelf'], busy: 0.25,
  },
  bakery: {
    id: 'bakery', service: 'counter',
    look: { floor: 'terrazzo', wall: plaster, wc: 0xe8dccb, ceiling: plaster, cc: 0xf4efe6, wainscot: 0x7d8f80, trim: 0xf0ebe0, frame: 0x3a4a40, rail: 0xf0ebe0, signage: true },
    light: { shape: 'globe', body: 0xa8843e, r: 0.18, warm: 0.75, power: 1.12 },
    chair: 'hd_var_com_chair_bistro_a', two: 'hd_var_com_table_bistro_round_a', four: 'com_table_four_top', booth: 'hd_var_com_booth_double_b',
    lounge: ['hd_var_home_sofa_a', 'hd_var_home_armchair_a', 'hd_var_home_coffee_table_b'],
    top: ['hd_clutter_cafe_pastry_board', 'hd_clutter_cafe_latte'], art: ['cafe_berries', 'cafe_tulips', 'cafe_sidewalk', 'cafe_citrus'], side: ['com_coffee_bar'], busy: 0.22,
  },
  tea: {
    id: 'tea', service: 'counter',
    look: { floor: 'luxury_vinyl_plank', fc: 0xdcc49c, wall: plaster, wc: 0xefe6dc, ceiling: plaster, cc: 0xf6f2ec, wainscot: 0xc89a8a, trim: 0xf4efe8, frame: 0x5a4a44, rail: 0xf4efe8, signage: true },
    light: { shape: 'globe', body: 0xe8e0d0, r: 0.19, warm: 0.6, power: 1.12 },
    chair: 'hd_var_com_chair_shell_a', two: 'hd_var_com_table_bistro_round_b', four: 'com_table_four_top', booth: 'hd_var_com_booth_double_b', high: 'hd_var_com_table_high_b', stool: 'hd_var_com_stool_bar_b',
    top: ['hd_clutter_cafe_takeaway', 'hd_clutter_cafe_latte'], art: ['cafe_berries', 'home_blush_abstract', 'home_monstera', 'cafe_citrus'], side: ['com_coffee_bar'], busy: 0.22,
  },
  noodle: {
    id: 'noodle', service: 'table', tier: 'casual',
    look: { floor: 'wood_plank', wall: plaster, wc: 0xe0d4bc, ceiling: 'wood_beam', cc: 0xcfc2aa, wainscot: 0x5a3c26, trim: 0x4a3020, frame: 0x3a2618, rail: 0x4a3020, signage: true },
    light: { shape: 'globe', body: 0x3a2618, r: 0.2, warm: 0.9, power: 1.1 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', long: 'com_table_communal', booth: 'hd_var_com_booth_double_a',
    top: ['hd_clutter_cafe_latte'], art: ['academic_ink_mountains', 'home_cranes', 'bar_night_street'], side: ['home_tv_stand'], busy: 0.2,
  },
  china: {
    id: 'china', service: 'table', tier: 'casual',
    look: { floor: 'hardwood', fc: 0x6a4a34, wall: plaster, wc: 0xd9b98c, ceiling: plaster, cc: 0xeee0c8, wainscot: 0x6a2a20, trim: 0x8a6a34, frame: 0x5a241c, rail: 0xa8843e, sconce: true, signage: true },
    light: { shape: 'globe', body: 0x8a2a20, r: 0.2, warm: 0.95, power: 1.12 },
    chair: 'acad_chair_library', two: 'com_table_two_top', four: 'com_table_four_top', round: 'com_table_banquet', booth: 'com_booth_restaurant',
    top: ['hd_clutter_cafe_latte'], art: ['home_cranes', 'academic_ink_mountains', 'academic_ember_abstract'], side: ['home_tv_stand'], busy: 0.2,
  },
  spice: {
    id: 'spice', service: 'table', tier: 'casual',
    look: { floor: 'quarry_tile', wall: plaster, wc: 0xd8a878, ceiling: plaster, cc: 0xeedcc0, wainscot: 0x6a3a24, trim: 0x5a3020, frame: 0x4a2a1c, rail: 0xa8843e, sconce: true, signage: true },
    light: { shape: 'globe', body: 0x8a6a34, r: 0.2, warm: 0.95, power: 1.14 },
    chair: 'acad_chair_library', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_restaurant',
    top: ['hd_clutter_bar_pints'], art: ['academic_ember_abstract', 'bar_farm_sunset', 'cafe_citrus', 'bar_tiger'], side: ['home_tv_stand'], busy: 0.2,
  },
  cantina: {
    id: 'cantina', service: 'table', tier: 'casual', bar: true,
    look: { floor: 'quarry_tile', wall: plaster, wc: 0xe2b878, ceiling: 'wood_beam', cc: 0xe6d6b8, wainscot: 0x9a4a30, trim: 0x5a3820, frame: 0x2f5a6a, rail: 0x5a3820, sconce: true, signage: true },
    light: { shape: 'globe', body: 0x2a2622, r: 0.2, warm: 0.95, power: 1.12 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_double',
    top: ['hd_clutter_bar_pints', 'hd_clutter_bar_bottles'], art: ['home_canyon', 'cafe_citrus', 'bar_psych_sun', 'academic_ember_abstract'], side: ['com_back_bar', 'home_tv_stand'], busy: 0.22,
  },
  trattoria: {
    id: 'trattoria', service: 'table', tier: 'casual', bar: true,
    look: { floor: 'hardwood', wall: 'brick', ceiling: 'wood_beam', cc: 0xd8c8b0, trim: DARK, frame: DARK, sconce: true, signage: true },
    light: { shape: 'dome', body: 0x6a3428, r: 0.26, warm: 0.95, power: 1.16 },
    chair: 'com_chair_bistro', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_restaurant',
    top: ['hd_clutter_bar_wine'], art: ['cafe_sidewalk', 'cafe_still_life', 'home_cove', 'cafe_caffe'], side: ['com_back_bar', 'home_tv_stand'], busy: 0.2,
  },
  grill: {
    id: 'grill', service: 'table', tier: 'casual', bar: true,
    look: { floor: 'hardwood', fc: 0x6a4a34, wall: plaster, wc: 0xa89878, ceiling: 'wood_beam', cc: 0xc8b8a0, wainscot: 0x4a3020, trim: DARK, frame: DARK, rail: DARK, sconce: true, signage: true },
    light: { shape: 'dome', body: 0x8a6a34, r: 0.27, warm: 0.95, power: 1.18 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_double', high: 'com_table_high', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_pints', 'hd_clutter_bar_bottles'], art: ['bar_farm_sunset', 'bar_jazz_stage', 'bar_tall_ships', 'bar_hops'], side: ['com_back_bar'], busy: 0.2,
  },
  smokehouse: {
    id: 'smokehouse', service: 'table', tier: 'casual', bar: true,
    look: { floor: 'wood_plank', wall: 'brick', ceiling: 'wood_beam', cc: 0xb8a890, trim: DARK, frame: BLACK, sconce: true, signage: true },
    light: { shape: 'dome', body: BLACK, r: 0.28, warm: 0.95, power: 1.18 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', long: 'com_table_communal', booth: 'hd_var_com_booth_double_a', high: 'hd_var_com_table_high_a', stool: 'hd_var_com_stool_bar_a',
    top: ['hd_clutter_cafe_condiments', 'hd_clutter_bar_pints', 'hd_clutter_bar_bottles'], art: ['bar_jazz_stage', 'bar_farm_sunset', 'bar_live_music', 'bar_hops'], side: ['com_back_bar'], busy: 0.22,
  },
  bistro: {
    id: 'bistro', service: 'table', tier: 'casual',
    look: { floor: 'hardwood', wall: plaster, wc: 0xc9cbbd, ceiling: plaster, cc: 0xf0ebe2, wainscot: 0x3e5048, trim: 0x3e5048, frame: 0x2e3a34, rail: 0xa8843e, sconce: true, signage: true },
    light: { shape: 'globe', body: 0xa8843e, r: 0.18, warm: 0.85, power: 1.12 },
    chair: 'com_chair_bistro', two: 'com_table_bistro_round', four: 'com_table_four_top', booth: 'hd_var_com_booth_double_a',
    top: ['hd_clutter_bar_wine', 'hd_clutter_cafe_latte'], art: ['cafe_still_life', 'cafe_sidewalk', 'academic_coneflowers', 'home_cove'], side: ['home_tv_stand'], busy: 0.2,
  },
  steakhouse: {
    id: 'steakhouse', service: 'table', tier: 'upscale', bar: true, linen: 0xe8e0d0,
    look: { floor: 'carpet', fc: 0x5a2e28, wall: plaster, wc: 0x8a6a50, ceiling: 'wood_beam', cc: 0xc8b498, wainscot: 0x4a2c1c, trim: 0x4a2c1c, frame: 0x3a2418, rail: 0xa8843e, drape: 0x6e2420, classic: true, sconce: true },
    light: { shape: 'shade', body: 0xa8843e, r: 0.3, warm: 1, power: 1.12 },
    chair: 'acad_chair_library', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_restaurant', bench: 'com_booth_bench', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_wine'], art: ['bar_tall_ships', 'academic_river_valley', 'bar_farm_sunset', 'cafe_still_life'], side: ['home_tv_stand', 'com_back_bar'], busy: 0.22,
  },
  fine: {
    id: 'fine', service: 'table', tier: 'upscale', linen: 0xeeeae2,
    look: { floor: 'hardwood', fc: 0x6a4a34, wall: plaster, wc: 0xa8a48e, ceiling: plaster, cc: 0xe6dccb, wainscot: 0x4e3a2c, trim: 0x4e3a2c, frame: 0x3a2c22, rail: 0xa8843e, drape: 0x6a5a44, classic: true, sconce: true },
    light: { shape: 'chandelier', body: 0xa8843e, r: 0.42, warm: 0.95, power: 1.12 },
    chair: 'hd_var_acad_chair_library_b', two: 'com_table_two_top', four: 'com_table_four_top', round: 'com_table_banquet', bench: 'com_booth_bench', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_wine'], art: ['academic_river_valley', 'cafe_still_life', 'bar_tall_ships', 'home_lake_dusk'], side: ['home_tv_stand', 'home_tv_stand'], busy: 0.2,
  },
  residents: {
    id: 'residents', service: 'table', tier: 'casual', linen: 0xe8e2d4,
    look: { floor: 'hardwood', wall: plaster, wc: 0xd6ccb6, ceiling: plaster, cc: 0xf0ebe0, wainscot: 0xe6dfd0, trim: 0xe6dfd0, frame: 0xe6dfd0, rail: 0xe6dfd0, drape: 0x8a7a60, sconce: true },
    light: { shape: 'shade', body: 0x8a6a44, r: 0.32, warm: 0.85, power: 1.1 },
    chair: 'hd_var_home_dining_chair_a', two: 'com_table_two_top', four: 'com_table_four_top',
    top: ['hd_clutter_cafe_latte'], art: ['academic_river_valley', 'home_bouquet', 'home_lake_dusk', 'cafe_still_life'], side: ['home_tv_stand', 'acad_piano_upright'], busy: 0.14,
  },
  quick: {
    id: 'quick', service: 'counter', tier: 'budget',
    look: { floor: 'polished_concrete', fc: 0xa8a49c, wall: plaster, wc: 0xe4dccb, ceiling: 'exposed_structure', cc: 0x4a4644, wainscot: 0x7a5a40, trim: BLACK, frame: BLACK, rail: BLACK, signage: true },
    light: { shape: 'dome', body: BLACK, r: 0.27, warm: 0.7, power: 1.16 },
    chair: 'hd_var_com_chair_metal_cafe_a', two: 'hd_var_com_table_two_top_a', four: 'com_table_four_top', long: 'com_table_communal', booth: 'com_booth_double', high: 'hd_var_com_table_high_b', stool: 'hd_var_com_stool_bar_b',
    top: ['hd_clutter_cafe_takeaway', 'hd_clutter_cafe_condiments'], art: ['cafe_citrus', 'bar_night_street', 'home_monstera', 'cafe_coffee_hills'], side: ['com_drink_dispenser', 'acad_recycling_station'], busy: 0.2,
  },
  diner: {
    id: 'diner', service: 'table', tier: 'budget', desk: 'com_counter_service',
    look: { floor: 'wood_plank', wall: plaster, wc: 0xe6d8b8, ceiling: plaster, cc: 0xf2ece0, wainscot: 0x8a3a30, trim: 0xd8d0c0, frame: 0x6a2a24, rail: 0xb0aca4, signage: true },
    light: { shape: 'dome', body: 0x8a3a30, r: 0.26, warm: 0.8, power: 1.12 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_double',
    top: ['hd_clutter_cafe_condiments', 'hd_clutter_cafe_latte'], art: ['bar_farm_sunset', 'cafe_coffee_hills', 'home_good_company', 'cafe_still_life'], side: ['com_coffee_bar', 'com_pastry_case'], busy: 0.2,
  },
  pub: {
    id: 'pub', service: 'bar', bar: true,
    look: { floor: 'hardwood', fc: 0x6a4a34, wall: plaster, wc: 0x8a7a62, ceiling: 'wood_beam', cc: 0xb8a890, wainscot: 0x4a3020, trim: DARK, frame: DARK, rail: DARK, sconce: true, signage: true },
    light: { shape: 'dome', body: 0x2f4a3a, r: 0.26, warm: 1, power: 1.05 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_double', high: 'com_table_high', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_pints', 'hd_clutter_bar_bottles', 'hd_clutter_bar_pints'], art: ['bar_hops', 'bar_tall_ships', 'bar_farm_sunset', 'bar_jazz_stage'], side: [], busy: 0.3,
    hang: ['home_tv_wall', 'com_dartboard'],
  },
  sports: {
    id: 'sports', service: 'bar', bar: true,
    look: { floor: 'wood_plank', wall: 'brick', ceiling: 'exposed_structure', cc: 0x3a3836, trim: BLACK, frame: BLACK, signage: true },
    light: { shape: 'dome', body: BLACK, r: 0.27, warm: 0.85, power: 1.1 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', booth: 'com_booth_restaurant', high: 'com_table_high', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_pints', 'hd_clutter_bar_bottles'], art: ['bar_hops', 'bar_night_street'], side: [], busy: 0.3,
    games: ['com_pool_table'], hang: ['home_tv_wall', 'home_tv_wall', 'home_tv_wall', 'com_dartboard'],
  },
  taproom: {
    id: 'taproom', service: 'bar', bar: true, taps: true,
    look: { floor: 'wood_plank', wall: 'brick', ceiling: 'exposed_structure', cc: 0x3a3836, trim: DARK, frame: BLACK, signage: true },
    light: { shape: 'dome', body: 0x8a6a34, r: 0.28, warm: 0.9, power: 1.12 },
    chair: 'com_chair_wood_slat', two: 'com_table_two_top', four: 'com_table_four_top', long: 'com_table_communal', booth: 'hd_var_com_booth_double_a', high: 'com_table_high', stool: 'com_stool_bar',
    top: ['hd_clutter_bar_pints'], art: ['bar_hops', 'bar_farm_sunset', 'academic_river_valley'], side: [], busy: 0.3, hang: ['home_tv_wall'],
  },
  cocktail: {
    id: 'cocktail', service: 'bar', bar: true, tier: 'upscale',
    look: { floor: 'hardwood', fc: 0x5a3e2c, wall: plaster, wc: 0x4e6458, ceiling: plaster, cc: 0x8a7c6a, wainscot: 0x3e2a1c, trim: 0x3e2a1c, frame: 0x2e2018, rail: 0xa8843e, drape: 0x6a2428, classic: true, sconce: true },
    light: { shape: 'shade', body: 0xa8843e, r: 0.28, warm: 1, power: 1.05 },
    chair: 'hd_var_acad_chair_library_b', two: 'com_table_bistro_round', four: 'com_table_four_top', booth: 'com_booth_restaurant', high: 'hd_var_com_table_high_b', stool: 'com_stool_bar',
    lounge: ['hd_var_home_sofa_b', 'acad_chair_lounge', 'home_coffee_table'],
    top: ['hd_clutter_bar_wine'], art: ['bar_jazz_stage', 'bar_tall_ships', 'academic_river_valley', 'bar_night_street'], side: [], busy: 0.3,
  },
  winebar: {
    id: 'winebar', service: 'bar', bar: true,
    look: { floor: 'hardwood', wall: plaster, wc: 0xc8b49a, ceiling: 'wood_beam', cc: 0xd8c8b0, wainscot: 0x5a2a28, trim: DARK, frame: DARK, rail: 0xa8843e, sconce: true },
    light: { shape: 'globe', body: 0xa8843e, r: 0.18, warm: 1, power: 1.1 },
    chair: 'com_chair_bistro', two: 'com_table_bistro_round', four: 'com_table_four_top', booth: 'com_booth_restaurant', stool: 'com_stool_bar',
    lounge: ['hd_var_home_sofa_b', 'hd_var_acad_chair_lounge_a', 'home_coffee_table'],
    top: ['hd_clutter_bar_wine'], art: ['cafe_still_life', 'cafe_sidewalk', 'academic_river_valley'], side: ['com_back_bar', 'com_back_bar'], busy: 0.28,
  },
  club: {
    id: 'club', service: 'bar', bar: true,
    look: { floor: 'polished_concrete', fc: 0x5a5658, wall: plaster, wc: 0x5a4458, ceiling: 'exposed_structure', cc: 0x2e2a2e, wainscot: 0x2a2428, trim: BLACK, frame: BLACK, rail: 0x8a6a9a, signage: true },
    light: { shape: 'globe', body: BLACK, r: 0.2, warm: 0.9, power: 1.05 },
    chair: 'hd_var_com_chair_shell_b', two: 'hd_var_com_table_bistro_round_b', four: 'com_table_four_top', booth: 'hd_var_com_booth_double_b', high: 'hd_var_com_table_high_b', stool: 'home_bar_stool',
    lounge: ['home_sofa_leather', 'hd_var_acad_chair_lounge_b', 'home_coffee_table_glass'],
    top: ['hd_clutter_bar_bottles', 'hd_clutter_bar_wine'], art: ['bar_night_street', 'bar_live_music', 'academic_ember_abstract'], side: ['com_dj_booth', 'util_speaker'], busy: 0.3,
  },
};

const CUISINES: [RegExp, string][] = [
  [/steak ?house|chop ?house|prime rib|ribeye/, 'steakhouse'],
  [/\bchin(a|ese)\b|canton|\bwok\b|wonton|dim sum|hot.?pot|\bmala|peking|szechuan|sichuan|hunan|yunnan|dumpling|taiwan/, 'china'],
  [/india|tandoor|curry|himalaya|nepal|pakistan|ethiopia|zambia|nigeria|africa|middle east|mediterr|shawarma|falafel|halal|dubai|jerusalem|leban|turk|persian|mezza|kebab|gyro|greek/, 'spice'],
  [/sushi|ramen|soba|japan|sakura|izakaya|\bpok[eé]|korea|bibimbap|\bbap\b|bonchon|thai|\bpho\b|bangkok|siam|vietnam|noodle|\blao\b|filipin/, 'noodle'],
  [/mexic|tex-mex|taco|taquer|burrito|cantina|fiesta|latin|salvador|peruv|ecuador|cuban|caribbean|colomb/, 'cantina'],
  [/ital|pizz|trattoria|ristorante|milano|sicil|neapolitan|pasta|osteria/, 'trattoria'],
  [/diner|breakfast|pancake|short-order|family restaurant/, 'diner'],
  [/bbq|bar-b-que|barbe[cq]ue|smokehouse|smoke &|soul food|southern|cajun/, 'smokehouse'],
  [/fine dining|formal|modern american|new american|contemporary|french|brasserie|seafood|oyster|enoteca|wine/, 'fine'],
  [/bistro|swiss|european|tapas/, 'bistro'],
  [/burger|sandwich|\bsubs?\b|express|wings|fast|deli\b|delicatessen|bowl|wrap|fried chicken|hot dog/, 'quick'],
  [/steak|grill|tavern|\bpub\b|gastropub|tap ?house|brew|american|music venue/, 'grill'],
];
const CAFES: [RegExp, string][] = [
  [/\bbak(e|er|ery|eries|elab|eshop)\b|donut|doughnut|crepe|pastr|tart|patiss|pâtiss|bread/, 'bakery'],
  [/tea\b|boba|teamoji|yogurt|froyo|ice cream|dessert|juice|smoothie|gelato|a[cç]a[ií]|nutrition/, 'tea'],
];
const DEAR = /upscale|fine.dining|white.tablecloth|tasting menu|high.end|wine list|omakase|chef.driven|formal (evening )?dining/;
const CHEAP = /inexpensive|\bbudget\b|\bcheap|low prices|fast.casual|fast.food|street food/;
const HALL = /dining_hall|food_hall|food hall|food_court|cafeteria|canteen/;

export interface Place {
  kind: string;
  name: string;
  room: string;
  host: string;
  area: number;
  seed: number;
  business: boolean;
  category?: string; sub?: string; layout?: string;
  about?: string;
  sells?: string;
  service?: 'sit' | 'quick' | 'cafe' | 'sweets';
  byBar?: boolean;
  has?: string[];
}

const cuisine = (...texts: string[]) => { for (const t of texts) { const hit = t && CUISINES.find(([re]) => re.test(t)); if (hit) return hit[1]; } return texts.some((t) => /asian/.test(t)) ? 'china' : undefined; };

function cheaper(S: Style): Style {
  const Q = STYLES.quick;
  return { ...S, service: 'counter', tier: 'budget', bar: false, linen: undefined, round: undefined, bench: undefined, desk: undefined,
    look: { ...S.look, floor: 'luxury_vinyl_plank', fc: undefined, ceiling: plaster, cc: 0xeeeae2, sconce: false, classic: false, drape: undefined, signage: true },
    light: { ...S.light, warm: 0.7, power: 1.14 },
    chair: S.id === 'china' || S.id === 'spice' ? 'com_chair_wood_slat' : S.chair, two: 'hd_var_com_table_two_top_b', booth: 'com_booth_double',
    top: Q.top, side: Q.side };
}

function dearer(S: Style): Style {
  const F = STYLES.fine;
  return { ...S, service: 'table', tier: 'upscale', linen: F.linen, long: undefined, high: undefined, desk: undefined, stool: 'com_stool_bar',
    look: { ...S.look, floor: 'hardwood', fc: 0x6a4a34, wc: S.look.wc === undefined ? undefined : shade(S.look.wc, 0.82), sconce: true, classic: true, drape: S.look.wainscot ?? F.look.drape, signage: false },
    light: { shape: 'shade', body: 0xa8843e, r: 0.3, warm: 0.95, power: 1.14 },
    chair: S.id === 'trattoria' || S.id === 'bistro' ? 'hd_var_acad_chair_library_b' : 'acad_chair_library', two: 'com_table_two_top', booth: 'com_booth_restaurant', bench: 'com_booth_bench',
    top: F.top, side: F.side };
}

export function styleFor(p: Place): Style {
  const low = (s?: string) => (s ?? '').toLowerCase();
  const name = low(p.name), room = low(p.room), sub = low(p.sub), cat = low(p.category), lay = low(p.layout), about = low(p.about), host = p.host;
  const has = new Set(p.has ?? []), pick = (a: string, b: string) => STYLES[p.seed % 2 ? a : b];
  if (p.kind === 'bar') return barFor(p, name, room, sub, cat, lay, has);
  if (p.kind === 'dining_room') return p.area > 45 ? pick('chapter', 'chapter2') : pick('home', 'home2');

  const trade = `${sub} ${name}`;
  const cafe = (p.service ? p.service === 'cafe' || p.service === 'sweets' : /^(cafe|dessert)$/.test(cat) || (!cat && p.kind === 'cafe')) && (p.business || p.kind === 'cafe');
  const cafeCook = cafe && p.business && cat !== 'dessert' && !CAFES.some(([re]) => re.test(trade)) && !/coffee|espresso|roaster|hospital/.test(trade) ? cookOf(sub, name, '', '') : undefined;
  if (cafe && !/restaurant/.test(room) && !(cafeCook && cafeCook.base !== 'trattoria' && cafeCook.base !== 'smokehouse')) {
    const S = dressed(STYLES[CAFES.find(([re]) => re.test(trade))?.[1] ?? (/coffee|roaster/.test(name) ? undefined : CAFES.find(([re]) => re.test(room))?.[1]) ?? 'coffee'], trade, has, false);
    return /boba|bubble.?tea|milk.?tea|teamoji/.test(`${trade} ${room}`) && cat !== 'dessert' ? cooked(S, COOKS.boba, p, has) : S;
  }
  if (!p.business && p.kind === 'dining' && /greek|house|home/.test(host)) return pick('chapter', 'chapter2');
  if (/dining_hall|food_hall/.test(lay) || HALL.test(`${sub} ${name}`) || (!cat && HALL.test(room))) return STYLES.canteen;

  if (!p.business && p.kind === 'dining') {
    if (/home-simulation/.test(room)) return STYLES.home;
    if (DEAR.test(room) || /\bformal\b/.test(room)) return STYLES.fine;
    if (/restaurant|bistro|tavern|grille?\b/.test(room) || p.service === 'sit') {
      const hit = cuisine(`${name} ${room}`), cook = hit === 'steakhouse' || hit === 'diner' || hit === 'fine' ? undefined : cookOf('', '', `${name} ${room}`, '');
      const S = dressed(STYLES[cook ? cook.base : hit && hit !== 'quick' && hit !== 'diner' ? hit : 'bistro'], `${name} ${room}`, has, false);
      return cook ? cooked(S, cook, { ...p, name: '' }, has) : S;
    }
    if (/hotel/.test(host) || /breakfast/.test(room)) return STYLES.hotel;
    if (/mixed|retail|commercial/.test(host)) return pick('bistro', 'grill');
    if (/office|civic|community|worship/.test(host) && !/soup|lunch/.test(room)) return pick('chapter2', 'chapter');
    if (/apartments|residential/.test(host) || /residents|private dining/.test(room)) return STYLES.residents;
    return STYLES.canteen;
  }

  const said = `${about}. ${low(p.sells)}`.replace(/\b(former|successor to|in place of|previously|previously mapped as)\b[^.;]*/g, '');
  let hit = cuisine(sub, name, room, said);
  const found = hit === 'steakhouse' || cat === 'campus_dining' || /breakfast|pancake/.test(sub) ? undefined : cookOf(sub, name, room, said);
  const cook = found && (hit === found.base || /^(china|noodle|spice)$/.test(hit ?? '') || cookOf(sub, name, room, '')) ? found : undefined;
  if (cook) hit = cook.base;
  const quick = !!cafeCook || (!cat ? host === 'fast_food' || p.service === 'quick' : p.service ? p.service === 'quick' : /counter_service|fast_casual/.test(lay) || cat === 'fast_food');
  if (!hit) hit = quick ? 'quick' : !cat && /\bcaf[eé]\b/.test(name) ? 'diner' : 'bistro';
  const cheap = CHEAP.test(`${sub} ${about}`) || /take.?out/.test(sub) || cat === 'fast_food';
  let S = STYLES[hit];
  if (quick || (cheap && /fast.casual|take.?out/.test(sub))) {
    S = hit === 'quick' || hit === 'grill' || hit === 'fine' || hit === 'steakhouse' ? STYLES.quick : cheaper(S);
  } else if (hit === 'quick') S = STYLES.grill;
  else if (S.tier !== 'upscale' && !cheap && !/tavern|\bpub\b/.test(`${sub} ${name}`) && DEAR.test(`${sub} ${room} ${said}`)) S = hit === 'grill' || hit === 'bistro' ? { ...STYLES.fine, bar: hit === 'grill' } : dearer(S);
  else if (cheap && S.tier === 'casual') S = { ...S, tier: 'budget', desk: 'com_counter_service', top: STYLES.quick.top };
  S = dressed(S, `${sub} ${name} ${room}`, has, /\bpub\b|tavern|gastropub|(and|&) bar\b|\bbar,|ale house|tap ?house/.test(`${sub} ${name} ${room} ${lay}`));
  if (cook) S = cooked(S, cook, p, has);
  if (p.byBar) { S.bar = false; S.side = S.side.filter((m) => m !== 'com_back_bar'); }
  return S;
}

function cooked(base: Style, K: Cook, p: Place, has: Set<string>): Style {
  const S: Style = { ...base, cook: K, house: p.business ? p.name : undefined, top: K.top ?? [], side: [...base.side] };
  const dear = S.tier === 'upscale', own = STYLES[K.base], t = `${p.sub ?? ''} ${p.name} ${p.room}`.toLowerCase();
  const asian = K.base === 'noodle' || K.base === 'china' || K.base === 'spice';
  if ((K.serve === 'grill' || K.serve === 'hotpot') && S.tier === 'budget') { S.service = 'table'; S.tier = 'casual'; S.desk = undefined; }
  const sit = S.service === 'table';
  if (K.look) {
    S.look = { ...K.look, signage: true };
    if (dear) S.look = { ...S.look, floor: 'hardwood', fc: 0x6a4a34, wc: S.look.wc === undefined ? undefined : shade(S.look.wc, 0.88) };
  } else if (asian) S.look = { ...own.look, wc: dear && own.look.wc !== undefined ? shade(own.look.wc, 0.88) : own.look.wc, signage: true };
  if (K.light && !has.has('chandelier') && !has.has('chandeliers')) S.light = { ...S.light, ...K.light, warm: Math.max(S.light.warm, 0.85) };
  if (asian) {
    S.look = { ...S.look, sconce: false, classic: false };
    if (dear && K.base === 'noodle') S.linen = undefined;
    if (K.chair && !(dear && K.base !== 'noodle')) S.chair = K.chair;
    if (K.bench) { S.booth = undefined; S.bench = dear ? 'com_booth_bench' : K.bench; }
    S.high = undefined;
    S.side = [...S.side.filter((m) => !/tv_stand|drink_dispenser|recycling|coffee_bar/.test(m)), ...(K.side ?? [])];
    if (!sit) S.side.push('hd_var_com_drink_dispenser_b');
    if (dear && K.base !== 'spice') S.side = S.side.filter((m) => m !== 'com_back_bar');
  }
  if (K.id === 'boba') { S.booth = undefined; S.side = []; S.desk = 'local_boba_counter'; }
  if (K.id === 'poke' && !sit) S.desk = 'local_poke_counter';
  if (K.id === 'italian' && sit && !dear && S.tier !== 'budget') S.linen = 0xe8e0d0;
  switch (K.serve) {
    case undefined: break;
    case 'counter': S.desk = undefined; S.bar = false; S.long = undefined; break;
    case 'sushi':
      if (/sushi|omakase|sashimi|japan/.test(t) && !/hibachi|teppan|teriyaki|curry/.test(t)) { S.desk = 'local_sushi_bar'; if (sit) S.bar = false; }
      break;
    case 'grill': S.long = 'com_table_communal'; S.round = S.linen = undefined; break;
    case 'hotpot': S.four = 'local_hotpot_table'; S.round = S.booth = S.bench = S.linen = S.long = undefined; S.top = []; break;
    case 'rounds': S.round = sit && S.tier !== 'budget' ? 'home_dining_table_round' : undefined; break;
    case 'buffet': if (sit && !dear && /buffet/.test(`${t} ${p.about ?? ''}`.toLowerCase())) S.side = ['hd_var_com_serving_line_a', ...S.side.filter((m) => m !== 'com_salad_bar')]; break;
    case 'oven': if (sit && !S.side.includes('com_pizza_oven')) S.side.unshift('com_pizza_oven'); break;
    default: { const never: never = K.serve; return never; }
  }
  if (S.service === 'counter') { S.cook = quickCook(K); S.top = []; }
  if (S.round === 'com_table_banquet') S.round = 'home_dining_table_round';
  return S;
}

function dressed(base: Style, t: string, has: Set<string>, bar: boolean): Style {
  const S: Style = { ...base, side: [...base.side], art: [...base.art] };
  const sit = S.service === 'table', dear = S.tier === 'upscale';
  if (sit && (bar || has.has('bar') || has.has('bar_counter') || has.has('back_bar'))) S.bar = true;
  if (/sushi/.test(t)) { S.desk = 'local_sushi_bar'; if (sit) S.bar = false; }
  else if (!sit && /\bpok[eé]/.test(t)) S.desk = 'local_poke_counter';
  else if (!sit && /boba|bubble.?tea|milk.?tea/.test(t)) S.desk = 'local_boba_counter';
  else if (!sit && S.tier === 'budget' && /bowl|wrap|burrito|salad/.test(t)) S.desk = 'hd_var_com_serving_line_b';
  if (sit && /hot.?pot|shabu/.test(t)) { S.four = 'local_hotpot_table'; S.top = []; S.round = S.booth = S.bench = S.linen = undefined; }
  if (has.has('fireplace')) S.side.unshift('home_fireplace');
  if (has.has('piano')) S.side.unshift('acad_piano_upright');
  if (has.has('pizza_oven') || (sit && /neapolitan|wood.fired/.test(t))) S.side.unshift('com_pizza_oven');
  if (has.has('wine_rack') && !S.side.includes('com_back_bar')) S.side.push('com_back_bar');
  if ((has.has('salad_bar') || has.has('buffet')) && S.tier && !dear) S.side.unshift('com_salad_bar');
  if (has.has('portrait')) S.art.unshift('home_portrait');
  if ((has.has('chandelier') || has.has('chandeliers')) && sit) S.light = { ...S.light, shape: 'chandelier', body: 0xa8843e, r: 0.4 };
  if (has.has('communal_table') && !dear) S.long = 'com_table_communal';
  if (has.has('banquet_table') || has.has('round_table')) S.round = 'com_table_banquet';
  if ((has.has('high_top_table') || has.has('high_table')) && !dear) { S.high ??= 'com_table_high'; S.stool ??= 'com_stool_bar'; }
  if ((has.has('booth_seating') || has.has('booth')) && !S.booth && S.four !== 'local_hotpot_table') S.booth = 'com_booth_restaurant';
  return S;
}

function barFor(p: Place, name: string, room: string, sub: string, cat: string, lay: string, has: Set<string>): Style {
  const sort = styleOf(room, `${sub} ${name} ${lay}`, cat, p.host);
  const house = sort === 'house' ? styleFor({ ...p, kind: 'restaurant', business: true, service: 'sit', byBar: false, has: [] }) : undefined;
  const id = { wine: 'winebar', lounge: 'cocktail', club: 'club', tap: 'taproom', show: 'pub', sports: 'sports', pub: 'pub', venue: 'taproom', house: house?.tier === 'upscale' || /cocktail|lounge/.test(room) ? 'cocktail' : 'pub' }[sort];
  const base = STYLES[id], S: Style = { ...base, side: [...base.side], games: [...(base.games ?? [])], hang: [...(base.hang ?? [])] };
  if (house) {
    S.look = { ...house.look, signage: false }; S.art = house.art; S.chair = house.chair; S.games = []; S.hang = [];
    if (house.booth) S.booth = house.booth;
    if (house.tier === 'upscale' && house.top.length) S.top = house.top;
    if (house.cook) { S.cook = house.cook; S.house = house.house; }
  }
  if (sort === 'venue') { S.taps = false; S.long = undefined; }
  if (sort === 'show' || has.has('stage_platform') || has.has('stage')) { S.side.unshift('util_speaker'); S.art = ['bar_live_music', 'bar_jazz_stage', ...S.art]; S.games = []; }
  if (has.has('dj_booth') && !S.side.includes('com_dj_booth')) S.side.unshift('com_dj_booth');
  if (has.has('tap_wall') && !/cocktail|winebar/.test(id)) S.taps = true;
  if (has.has('tv') || has.has('wall_tv') || has.has('screens')) { if (!S.hang!.includes('home_tv_wall')) S.hang!.push('home_tv_wall'); }
  if (has.has('dartboard') && !S.hang!.includes('com_dartboard')) S.hang!.push('com_dartboard');
  if (has.has('arcade_cabinet')) S.side.push('com_arcade_cabinet');
  if (has.has('pool_table') || has.has('billiard_table')) S.games = ['com_pool_table'];
  if (has.has('communal_table')) S.long = 'com_table_communal';
  if ((has.has('lounge_chair') || has.has('sofa')) && !S.lounge) S.lounge = STYLES.cocktail.lounge;
  if (has.has('chandelier') || has.has('chandeliers')) S.light = { ...S.light, shape: 'chandelier', body: 0xa8843e, r: 0.4 };
  if (has.has('fireplace')) S.side.unshift('home_fireplace');
  return S;
}
