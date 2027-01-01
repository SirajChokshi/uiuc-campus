import type { Look } from '../character.ts';
import type { Use } from '../kinds.ts';

export type Style = 'campus' | 'lab' | 'office' | 'care' | 'classic' | 'flats' | 'dorm' | 'hotel' | 'faith' | 'works' | 'greek';

export const STYLE: Record<Use, Style | null> = {
  academic: 'campus', union: 'campus', library: 'classic', arts: 'campus', research: 'lab', office: 'office', civic: 'office', medical: 'care',
  house: 'classic', apartments: 'flats', dorm: 'dorm', hotel: 'hotel', museum: 'classic', theater: 'classic', gym: 'campus', arena: 'campus', stadium: 'campus',
  worship: 'faith', dining: 'office', commercial: 'office', industrial: 'works', parking: null,
};

export interface Accent { mat: string; c: number }
export interface Shell {
  look: Look;
  accent?: Accent;
  dado?: number;
  warm: number; power: number;
}

export interface Kit {
  sofa: string; chair: string; low: string; rug: string;
  stool: string; table: string; round: string;
  shelf: string; screen: string;
  art: string[];
  along: string[];
  hall: Shell; rest: Shell;
}

const OAK = 0x7a5232, WALNUT = 0x5a3a26, WHITE = 0xece8e0, GREY = 0x4a4a4c;
const paint = (wc: number, o: Look): Look => ({ wall: 'painted_plaster', wc, wainscot: 0, ...o });

export const SETS: Record<Style, Kit> = {
  campus: {
    sofa: 'acad_sofa_lounge', chair: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'hd_var_home_rug_a',
    stool: 'acad_chair_library', table: 'hd_var_acad_table_group_study_b', round: 'hd_var_com_table_bistro_round_a',
    shelf: 'acad_bookshelf_office', screen: 'acad_wall_display',
    art: ['academic_colonnade', 'academic_ink_mountains', 'academic_river_valley', 'academic_coneflowers'],
    along: ['notices', 'art', 'posters', 'exhibit', 'art', 'notices', 'art'],
    hall: { look: paint(0xe6dcc6, { floor: 'terrazzo', ceiling: 'painted_plaster', trim: OAK, wainscot: OAK, frame: OAK, lamp: 'drum' }), warm: 0.7, power: 1.12 },
    rest: { look: paint(0xe8dcc4, { floor: 'hardwood', ceiling: 'painted_plaster', trim: OAK, rail: OAK, frame: OAK, lamp: 'drum' }), accent: { mat: 'wall_paint', c: 0x3c5470 }, warm: 0.8, power: 1.08 },
  },
  lab: {
    sofa: 'hd_var_acad_sofa_lounge_b', chair: 'acad_chair_lounge', low: 'home_coffee_table_glass', rug: 'hd_var_home_rug_a',
    stool: 'hd_var_com_chair_shell_b', table: 'acad_table_group_study', round: 'hd_var_com_table_bistro_round_b',
    shelf: 'acad_bookshelf_office', screen: 'hd_var_acad_wall_display_a',
    art: ['academic_nebula', 'academic_star_chart', 'academic_ink_mountains', 'academic_coneflowers'],
    along: ['exhibit', 'exhibit', 'notices', 'art', 'exhibit', 'posters'],
    hall: { look: paint(0xe6e4de, { floor: 'terrazzo', ceiling: 'acoustic_tile', trim: GREY, frame: 0x55606a, lamp: 'troffer' }), warm: 0.5, power: 1.12 },
    rest: { look: paint(0xe8e2d6, { floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', trim: GREY, frame: 0x55606a, lamp: 'pendant' }), accent: { mat: 'wood_slat', c: 0xffffff }, warm: 0.7, power: 1.08 },
  },
  office: {
    sofa: 'hd_var_acad_sofa_lounge_b', chair: 'hd_var_acad_chair_lounge_b', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    stool: 'hd_var_com_chair_shell_b', table: 'hd_var_acad_table_group_study_a', round: 'com_table_bistro_round',
    shelf: 'acad_bookshelf_office', screen: 'hd_var_acad_wall_display_b',
    art: ['academic_ink_mountains', 'home_lake_dusk', 'home_cranes', 'academic_ember_abstract'],
    along: ['art', 'art', 'cork', 'art', 'pair', 'art'],
    hall: { look: paint(0xe4ded4, { floor: 'carpet', fc: 0x6a6662, ceiling: 'painted_plaster', trim: WALNUT, frame: WALNUT, lamp: 'recessed' }), warm: 0.65, power: 1.12 },
    rest: { look: paint(0xe8e0d2, { floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', trim: WALNUT, frame: WALNUT, lamp: 'pendant' }), accent: { mat: 'wall_paint', c: 0x5a6e62 }, warm: 0.8, power: 1.08 },
  },
  care: {
    sofa: 'hd_var_acad_sofa_lounge_b', chair: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    stool: 'hd_var_com_chair_shell_a', table: 'hd_var_acad_table_group_study_b', round: 'hd_var_com_table_bistro_round_a',
    shelf: 'acad_bookshelf_office', screen: 'acad_wall_display',
    art: ['home_lake_dusk', 'academic_coneflowers', 'home_monstera', 'home_cove'],
    along: ['art', 'pair', 'art', 'cork', 'art'],
    hall: { look: paint(0xe8e6de, { floor: 'vinyl_tile', ceiling: 'acoustic_tile', trim: 0x6a6a66, rail: 0xb08a60, frame: 0xb08a60, lamp: 'troffer' }), dado: 0xb4c4bc, warm: 0.6, power: 1.12 },
    rest: { look: paint(0xeae4d8, { floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', trim: WHITE, frame: 0xb08a60, lamp: 'recessed' }), accent: { mat: 'wall_paint', c: 0x8aa49c }, warm: 0.75, power: 1.08 },
  },
  classic: {
    sofa: 'hd_var_home_sofa_a', chair: 'hd_var_home_armchair_b', low: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    stool: 'acad_chair_library', table: 'hd_var_acad_table_group_study_a', round: 'home_dining_table_round',
    shelf: 'home_bookshelf', screen: 'home_tv_wall',
    art: ['academic_river_valley', 'home_bouquet', 'bar_tall_ships', 'home_lake_dusk'],
    along: ['art', 'portrait', 'art', 'plaque', 'art', 'portrait'],
    hall: { look: paint(0xe6d8bc, { floor: 'hardwood', ceiling: 'painted_plaster', trim: WALNUT, wainscot: 0x6a4428, frame: WALNUT, lamp: 'drum' }), warm: 0.9, power: 1.12 },
    rest: { look: paint(0xd8ccb0, { floor: 'hardwood', ceiling: 'painted_plaster', trim: WALNUT, wainscot: 0x6a4428, frame: WALNUT, lamp: 'chandelier', drape: 0x6e4a34 }), warm: 0.9, power: 1.1 },
  },
  flats: {
    sofa: 'hd_var_home_sofa_b', chair: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    stool: 'hd_var_com_chair_bistro_a', table: 'hd_var_acad_table_group_study_b', round: 'hd_var_com_table_bistro_round_a',
    shelf: 'home_bookshelf', screen: 'hd_var_acad_wall_display_b',
    art: ['home_monstera', 'home_cranes', 'home_blush_abstract', 'home_cove', 'home_bouquet'],
    along: ['art', 'pair', 'art', 'mirror', 'art', 'pair', 'art'],
    hall: { look: paint(0xe6d6bc, { floor: 'carpet', fc: 0x8a7460, ceiling: 'painted_plaster', trim: WHITE, frame: WHITE, lamp: 'drum' }), warm: 0.85, power: 1.12 },
    rest: { look: paint(0xeae2d4, { floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', trim: WHITE, frame: WHITE, lamp: 'pendant' }), accent: { mat: 'wood_slat', c: 0xffffff }, warm: 0.85, power: 1.08 },
  },
  dorm: {
    sofa: 'acad_sofa_lounge', chair: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug',
    stool: 'hd_var_acad_chair_student_a', table: 'acad_table_group_study', round: 'com_table_four_top',
    shelf: 'home_bookshelf', screen: 'acad_wall_display',
    art: ['home_canyon', 'academic_ember_abstract', 'home_good_company', 'academic_star_chart'],
    along: ['cork', 'tag', 'posters', 'cork', 'art', 'notices', 'tag'],
    hall: { look: paint(0xe8e0cc, { floor: 'vinyl_tile', ceiling: 'acoustic_tile', trim: GREY, frame: 0x3c5470, lamp: 'troffer' }), warm: 0.7, power: 1.12 },
    rest: { look: paint(0xeae0cc, { floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', trim: GREY, frame: OAK, lamp: 'drum' }), accent: { mat: 'wall_paint', c: 0xc07a4a }, warm: 0.8, power: 1.08 },
  },
  hotel: {
    sofa: 'hd_var_acad_sofa_lounge_a', chair: 'hd_var_acad_chair_lounge_a', low: 'home_coffee_table_glass', rug: 'hd_var_home_rug_a',
    stool: 'hd_var_home_dining_chair_a', table: 'hd_var_acad_table_group_study_a', round: 'com_table_bistro_round',
    shelf: 'acad_bookshelf_office', screen: 'acad_wall_display',
    art: ['home_cranes', 'home_lake_dusk', 'academic_ink_mountains', 'home_cove'],
    along: ['art', 'art', 'pair', 'art'],
    hall: { look: paint(0xdccfb8, { floor: 'carpet', weave: 'diamond', fc: 0x5e4a40, fc2: 0x7a6452, ceiling: 'painted_plaster', trim: WALNUT, frame: WALNUT, lamp: 'drum' }), warm: 0.9, power: 1.14 },
    rest: { look: paint(0xe2d6c0, { floor: 'hardwood', ceiling: 'painted_plaster', trim: WALNUT, rail: WALNUT, frame: WALNUT, lamp: 'drum', drape: 0x8a7a66 }), accent: { mat: 'wall_paint', c: 0x5a4a40 }, warm: 0.9, power: 1.1 },
  },
  faith: {
    sofa: 'home_sofa', chair: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_a', rug: 'home_rug',
    stool: 'com_chair_wood_slat', table: 'acad_table_group_study', round: 'home_dining_table_round',
    shelf: 'home_bookshelf', screen: 'home_tv_wall',
    art: ['academic_river_valley', 'bar_farm_sunset', 'academic_coneflowers', 'home_lake_dusk'],
    along: ['art', 'cork', 'art', 'plaque', 'pair'],
    hall: { look: paint(0xeae0cc, { floor: 'carpet', fc: 0x7a5e52, ceiling: 'painted_plaster', trim: OAK, frame: OAK, lamp: 'drum' }), warm: 0.85, power: 1.12 },
    rest: { look: paint(0xe8dcc4, { floor: 'hardwood', ceiling: 'painted_plaster', trim: OAK, rail: OAK, frame: OAK, lamp: 'drum', drape: 0xa08a68 }), warm: 0.85, power: 1.08 },
  },
  works: {
    sofa: 'home_sofa_leather', chair: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug',
    stool: 'acad_chair_student', table: 'util_folding_table', round: 'com_table_four_top',
    shelf: 'acad_bookshelf_office', screen: 'acad_wall_display',
    art: ['bar_farm_sunset', 'academic_river_valley', 'home_lake_dusk'],
    along: ['notices', 'cork', 'exhibit', 'art'],
    hall: { look: { wall: 'painted_block', wc: 0xdcd8ce, floor: 'polished_concrete', ceiling: 'acoustic_tile', trim: GREY, wainscot: 0, lamp: 'troffer' }, warm: 0.5, power: 1.12 },
    rest: { look: paint(0xe4ded2, { floor: 'luxury_vinyl_plank', ceiling: 'acoustic_tile', trim: GREY, frame: GREY, lamp: 'troffer' }), warm: 0.7, power: 1.08 },
  },
  greek: {
    sofa: 'hd_var_home_sofa_a', chair: 'hd_var_home_armchair_a', low: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    stool: 'hd_var_home_dining_chair_a', table: 'hd_var_acad_table_group_study_a', round: 'home_dining_table_round',
    shelf: 'home_bookshelf', screen: 'home_tv_wall',
    art: ['academic_river_valley', 'home_bouquet', 'cafe_still_life', 'home_lake_dusk'],
    along: ['composite', 'art', 'composite', 'portrait', 'art'],
    hall: { look: paint(0xe8dcc4, { floor: 'hardwood', ceiling: 'painted_plaster', trim: WALNUT, wainscot: 0x6a4428, frame: WALNUT, lamp: 'drum' }), warm: 0.9, power: 1.12 },
    rest: { look: paint(0xe4d8c0, { floor: 'hardwood', ceiling: 'painted_plaster', trim: WALNUT, wainscot: 0x6a4428, frame: WALNUT, lamp: 'chandelier', drape: 0x6e4a34 }), warm: 0.9, power: 1.1 },
  },
};

export interface Hall {
  bench?: string;
  civic?: boolean;
  sconces?: boolean; runners?: boolean; consoles?: boolean;
  bays?: boolean;
  c: number; c2: number; wood: number;
}
export const HALLS: Record<Style, Hall> = {
  campus: { bench: 'acad_bench_corridor', civic: true, c: 0x13294b, c2: 0xc8a060, wood: OAK },
  lab: { bench: 'acad_bench_corridor', bays: true, civic: true, c: 0x3a5468, c2: 0xc8d0d4, wood: OAK },
  office: { bench: 'hd_var_com_bench_dining_a', bays: true, c: 0x3e4a44, c2: 0xb8a888, wood: WALNUT },
  care: { bench: 'hd_var_com_bench_dining_a', civic: true, c: 0x4a6a66, c2: 0xc8d0c4, wood: OAK },
  classic: { bench: 'hd_var_com_bench_dining_b', sconces: true, runners: true, consoles: true, c: 0x6a2a28, c2: 0xb89a68, wood: WALNUT },
  greek: { bench: 'hd_var_com_bench_dining_b', sconces: true, runners: true, consoles: true, c: 0x6a2a28, c2: 0xc8a868, wood: WALNUT },
  flats: { bench: 'hd_var_com_bench_dining_a', bays: true, sconces: true, runners: true, consoles: true, c: 0x7a4a3a, c2: 0xc0a888, wood: 0x6a4a32 },
  dorm: { bench: 'acad_bench_corridor', bays: true, civic: true, c: 0x2c4468, c2: 0xd08a48, wood: OAK },
  hotel: { bench: 'hd_var_com_bench_dining_a', bays: true, sconces: true, consoles: true, c: 0x5e4a40, c2: 0xb8a080, wood: WALNUT },
  faith: { bench: 'hd_var_com_bench_dining_b', consoles: true, c: 0x6a3a34, c2: 0xc0a878, wood: OAK },
  works: { civic: true, c: 0x5a5040, c2: 0xc0a060, wood: OAK },
};

export const PAINTS: [number, number][] = [[0xe6d6bc, 0x9a8a70], [0xe4dccb, 0x7e8a78], [0xe8d8c4, 0xa07a64], [0xe2dccf, 0x7a8694], [0xe6dcc4, 0x9c8c5e]];

export const MORE_ART: Record<Style, string[]> = {
  campus: ['home_lake_dusk', 'home_cove', 'academic_ember_abstract', 'home_cranes', 'academic_star_chart', 'bar_tall_ships', 'cafe_coffee_hills', 'cafe_sidewalk', 'home_monstera', 'bar_night_street', 'bar_farm_sunset', 'home_blush_abstract'],
  lab: ['home_lake_dusk', 'academic_river_valley', 'home_cove', 'academic_ember_abstract', 'home_cranes', 'academic_colonnade', 'cafe_coffee_hills', 'home_monstera', 'bar_night_street', 'cafe_sidewalk', 'bar_farm_sunset', 'home_blush_abstract'],
  office: ['home_cove', 'academic_river_valley', 'home_monstera', 'home_blush_abstract', 'academic_colonnade', 'bar_night_street', 'cafe_coffee_hills', 'cafe_sidewalk', 'bar_tall_ships', 'academic_star_chart', 'cafe_tulips', 'home_bouquet'],
  care: ['academic_ink_mountains', 'academic_river_valley', 'home_cranes', 'home_blush_abstract', 'cafe_tulips', 'home_bouquet', 'cafe_coffee_hills', 'cafe_sidewalk', 'academic_colonnade', 'cafe_still_life', 'academic_ember_abstract', 'cafe_citrus'],
  classic: ['home_cove', 'cafe_still_life', 'academic_ink_mountains', 'bar_farm_sunset', 'academic_coneflowers', 'academic_colonnade', 'home_cranes', 'cafe_coffee_hills', 'cafe_sidewalk', 'home_monstera', 'bar_night_street', 'academic_star_chart'],
  greek: ['home_cove', 'academic_ink_mountains', 'bar_tall_ships', 'bar_farm_sunset', 'academic_coneflowers', 'home_cranes', 'cafe_coffee_hills', 'cafe_sidewalk', 'home_monstera', 'bar_night_street', 'academic_colonnade', 'academic_ember_abstract'],
  flats: ['home_lake_dusk', 'academic_ink_mountains', 'cafe_tulips', 'academic_coneflowers', 'cafe_citrus', 'academic_river_valley', 'cafe_coffee_hills', 'cafe_sidewalk', 'academic_colonnade', 'academic_ember_abstract', 'bar_tall_ships', 'cafe_still_life'],
  dorm: ['home_lake_dusk', 'home_cove', 'home_cranes', 'academic_nebula', 'home_monstera', 'cafe_tulips', 'bar_night_street', 'cafe_sidewalk', 'academic_colonnade', 'academic_ink_mountains', 'cafe_citrus', 'academic_river_valley'],
  hotel: ['academic_river_valley', 'home_monstera', 'home_blush_abstract', 'academic_coneflowers', 'cafe_still_life', 'academic_ember_abstract', 'cafe_coffee_hills', 'cafe_sidewalk', 'bar_tall_ships', 'academic_colonnade', 'cafe_tulips', 'home_bouquet'],
  faith: ['home_cove', 'home_bouquet', 'academic_ink_mountains', 'cafe_still_life', 'cafe_tulips', 'home_monstera', 'home_cranes', 'cafe_coffee_hills', 'cafe_sidewalk', 'academic_colonnade', 'home_blush_abstract', 'bar_tall_ships'],
  works: ['home_cove', 'academic_colonnade', 'academic_ink_mountains', 'academic_coneflowers', 'bar_tall_ships', 'home_cranes', 'cafe_coffee_hills', 'academic_star_chart', 'academic_ember_abstract', 'bar_night_street', 'home_monstera', 'cafe_sidewalk'],
};

export const LETTERED = /academic_lecture|home_canyon|home_good_company|cafe_berries|cafe_caffe|bar_live_music/;

export const SUBJECT_ART: Record<string, string[]> = {
  farm: ['bar_farm_sunset', 'academic_river_valley', 'academic_coneflowers', 'home_lake_dusk'],
  crops: ['academic_coneflowers', 'bar_farm_sunset', 'home_monstera', 'academic_river_valley'],
  bio: ['academic_coneflowers', 'home_monstera', 'academic_river_valley', 'academic_ink_mountains'],
  letters: ['academic_river_valley', 'academic_colonnade', 'bar_tall_ships', 'academic_ink_mountains'],
};

export type Theme = 'shop' | 'food' | 'tavern' | 'sport' | 'design' | 'safety' | 'press' | 'music' | 'trade' | 'counsel';
export interface Cue {
  style: Style; kit: Partial<Kit>;
  pieces: [string, string][];
  props: string[];
}
export const CUES: Record<Theme, Cue> = {
  shop: { style: 'classic', kit: { sofa: 'hd_var_home_sofa_b', chair: 'hd_var_home_armchair_b', art: ['cafe_still_life', 'home_bouquet', 'academic_colonnade', 'cafe_sidewalk'] },
    pieces: [['home_tv_stand', 'cabinet']], props: ['office_meeting', 'cafe_latte', 'study_book_stack', 'office_paperwork'] },
  food: { style: 'office', kit: { sofa: 'hd_var_home_sofa_b', chair: 'hd_var_home_armchair_a', low: 'home_coffee_table', stool: 'com_chair_wood_slat', table: 'com_table_communal', round: 'hd_var_com_table_bistro_round_a', art: ['cafe_latte', 'cafe_citrus', 'cafe_coffee_hills', 'cafe_sidewalk'] },
    pieces: [['com_coffee_bar', 'custom']], props: ['cafe_latte', 'cafe_takeaway', 'cafe_pastry_board', 'office_meeting'] },
  tavern: { style: 'office', kit: { sofa: 'home_sofa_leather', chair: 'hd_var_home_armchair_b', low: 'home_coffee_table', rug: 'hd_var_home_rug_b', stool: 'com_chair_wood_slat', table: 'com_table_communal', round: 'hd_var_com_table_bistro_round_a', art: ['bar_hops', 'bar_jazz_stage', 'bar_night_street', 'bar_live_music'] },
    pieces: [['com_dartboard', 'custom']], props: ['bar_pints', 'bar_bottles', 'bar_wine', 'bar_pints'] },
  sport: { style: 'campus', kit: { screen: 'home_tv_wall', sofa: 'home_sofa_leather', chair: 'hd_var_home_armchair_b', low: 'home_coffee_table', art: ['academic_ember_abstract', 'home_canyon', 'academic_colonnade'],
      rest: { look: paint(0xe4ddd0, { floor: 'carpet', fc: 0x4a5262, ceiling: 'painted_plaster', trim: GREY, frame: GREY, lamp: 'drum' }), accent: { mat: 'wall_paint', c: 0x2c3e5c }, warm: 0.75, power: 1.1 } },
    pieces: [['acad_trophy_case', 'display_case']], props: ['dorm_snacks', 'living_board_games', 'office_meeting', 'cafe_takeaway'] },
  design: { style: 'office', kit: { art: ['academic_colonnade', 'academic_ember_abstract', 'cafe_tulips', 'home_blush_abstract'] },
    pieces: [['util_easel', 'custom'], ['util_flat_file', 'custom']], props: ['office_meeting', 'study_laptop', 'office_plant', 'cafe_latte'] },
  safety: { style: 'office', kit: { sofa: 'home_sofa_leather', chair: 'acad_chair_lounge', art: ['academic_colonnade', 'bar_farm_sunset', 'academic_river_valley'] },
    pieces: [['acad_filing_cabinet_lateral', 'cabinet'], ['acad_bulletin_board', 'board']], props: ['office_paperwork', 'office_binders', 'office_meeting', 'cafe_takeaway'] },
  press: { style: 'classic', kit: { art: ['academic_lecture', 'academic_ink_mountains', 'bar_night_street', 'academic_colonnade'] },
    pieces: [['util_book_cart', 'custom'], ['home_bookshelf', 'bookshelf']], props: ['study_book_stack', 'office_paperwork', 'study_laptop', 'cafe_latte'] },
  music: { style: 'classic', kit: { art: ['bar_jazz_stage', 'bar_live_music', 'academic_river_valley'] },
    pieces: [['acad_piano_upright', 'piano'], ['acad_music_stand', 'custom']], props: ['study_book_stack', 'office_meeting', 'cafe_latte'] },
  counsel: { style: 'office', kit: { sofa: 'hd_var_home_sofa_b', chair: 'hd_var_home_armchair_a', low: 'home_coffee_table', rug: 'hd_var_home_rug_a', shelf: 'home_bookshelf', art: ['home_lake_dusk', 'home_monstera', 'academic_ink_mountains', 'home_cove'] },
    pieces: [], props: ['living_coffee_table', 'cafe_latte', 'office_plant'] },
  trade: { style: 'works', kit: {}, pieces: [['util_tool_cabinet', 'custom'], ['acad_bulletin_board', 'board']], props: ['office_paperwork', 'office_binders', 'cafe_takeaway', 'office_meeting'] },
};
