import type { Lamp, Look } from '../character.ts';
import type { Kit } from './tpl-academic-stock.ts';
import type { Era } from './kits-sets.ts';

export type Skin = [names: string, colour?: number];
export interface Scheme {
  floor: Skin; wall: Skin; ceil: Skin;
  shape?: 'tile' | 'plain' | 'open' | 'beam' | 'coffer';
  trim: number; frame: number; lamp: Lamp;
  warm: number; power: number;
  dado?: [Skin, number];
  feature?: Skin;
  crown?: boolean;
  inset?: Skin;
  drawings?: boolean;
  classic?: boolean;
  kit: Kit;
}

const art = (s: string): Kit => { const [art, art2, art3] = s.split(' ').map((q) => `hd_art_${q}`); return { art, art2, art3 }; };

const LAB_KIT: Kit = { desk: 'acad_desk_office', task: 'acad_chair_task', pc: 'hd_var_acad_monitor_keyboard_b', worktable: 'hd_var_acad_table_group_study_b', pupil: 'hd_var_acad_chair_student_b', ...art('academic_nebula academic_star_chart academic_coneflowers') };
const LAB: Omit<Scheme, 'floor' | 'wall'> = { ceil: ['acoustic_tegular_panel acoustic_tile'], trim: 0x4a4e52, frame: 0x5a6066, lamp: 'troffer', warm: 0.25, power: 1.18, kit: LAB_KIT };

export const LABS: Record<string, Scheme[]> = {
  wet: [
    { ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xeef0ee], ceil: ['vinyl_ceiling_tile acoustic_tile'], dado: [['wall_tile', 0xc9d6d8], 0.8], feature: ['painted_drywall', 0x9fb8c4] },
    { ...LAB, floor: ['vinyl_tile'], wall: ['painted_block', 0xe6e8e2], dado: [['painted_block', 0x8fa6a0], 0.8], feature: ['painted_block', 0x8fa6a0] },
    { ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xe9ecee], dado: [['painted_drywall', 0x7d8fa0], 0.8], feature: ['painted_drywall', 0x8a9fb0] },
  ],
  dry: [
    { ...LAB, floor: ['polished_concrete'], wall: ['painted_block', 0xdcdcd6], dado: [['painted_block', 0x6f7880], 0.8], feature: ['painted_block', 0x6c8094], kit: { ...LAB_KIT, desk: 'acad_desk_office', worktable: 'acad_table_group_study', pupil: 'acad_chair_student' } },
    { ...LAB, floor: ['sealed_concrete'], wall: ['ribbed_block painted_block', 0xd8d6d0], feature: ['painted_drywall', 0xb86a3c], kit: { ...LAB_KIT, desk: 'acad_desk_office', worktable: 'acad_table_group_study', pupil: 'acad_chair_student' } },
  ],
  human: [
    { ...LAB, floor: ['carpet_plank_striped carpet', 0x7a7a78], wall: ['painted_drywall', 0xe6e2da], feature: ['wallpaper', 0x7f97a6], trim: 0x6a5a4c, frame: 0x6a5a4c, warm: 0.5, power: 1.1, kit: { ...LAB_KIT, task: 'hd_var_acad_chair_task_b', armchair: 'hd_var_acad_chair_lounge_b', ...art('academic_ink_mountains home_lake_dusk academic_coneflowers') } },
    { ...LAB, floor: ['luxury_vinyl_plank'], wall: ['painted_drywall', 0xe8e4dc], feature: ['painted_drywall', 0x93a58e], trim: 0xe4e0d8, frame: 0x6a5a4c, warm: 0.5, power: 1.1, kit: { ...LAB_KIT, armchair: 'acad_chair_lounge', ...art('home_lake_dusk academic_coneflowers home_cranes') } },
  ],
  field: [
    { ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xe4ddcf], dado: [['painted_drywall', 0x9a8a72], 0.8], feature: ['painted_drywall', 0x8a7a62], trim: 0x5e4c3c, frame: 0x5e4c3c, warm: 0.45, power: 1.14, kit: { ...LAB_KIT, desk: 'acad_desk_office', worktable: 'com_table_communal', pupil: 'hd_var_acad_chair_student_a', ...art('home_canyon academic_river_valley academic_ink_mountains') } },
  ],
  motion: [
    { ...LAB, floor: ['rubber_floor'], wall: ['painted_drywall', 0xe8e8e6], feature: ['painted_drywall', 0x2f4a70], kit: { ...LAB_KIT, ...art('home_canyon academic_colonnade home_lake_dusk') } },
  ],
  clinical: [
    { ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xeef0ee], dado: [['stacked_wall_tile wall_tile'], 0.8], feature: ['painted_drywall', 0xa8c0b8] },
  ],
};
LABS.support = LABS.wet; LABS.imaging = LABS.clinical;
LABS.clean = [{ ...LAB, floor: ['vinyl_tile'], wall: ['frp_panel'], ceil: ['vinyl_ceiling_tile acoustic_tile'], trim: 0x9a9ea2, frame: 0x9a9ea2, warm: 2.2, power: 1.2, kit: { ...LAB_KIT, side_bench: 'hd_var_acad_desk_office_a', store: 'util_storage_cabinet' } }];
LABS.anatomy = [{ ...LAB, floor: ['vinyl_tile'], wall: ['glazed_block', 0xd8e0dc], ceil: ['vinyl_ceiling_tile acoustic_tile'], trim: 0x6a7074, frame: 0x8a9094, warm: 0.1, power: 1.22 }];
LABS.testing = [{ ...LAB, floor: ['sealed_concrete'], wall: ['painted_block', 0xc8c8c2], dado: [['painted_block', 0x70767c], 0.8], lamp: 'strip', kit: { ...LAB_KIT } }];
LABS.growth = [{ ...LAB, floor: ['sealed_concrete'], wall: ['frp_panel'], ceil: ['vinyl_ceiling_tile acoustic_tile'], lamp: 'strip' }];
LABS.livestock = [{ ...LAB, floor: ['sealed_concrete'], wall: ['painted_block', 0xdcdcd4], dado: [['glazed_block', 0x9aa8a0], 0.8], lamp: 'strip' }];

const WORK: Kit = { ...LAB_KIT, worktable: 'com_table_communal', pupil: 'hd_var_acad_chair_student_a', store: 'util_storage_cabinet', ...art('bar_farm_sunset academic_coneflowers academic_river_valley') };
LABS.farm = [{ ...LAB, floor: ['sealed_concrete'], wall: ['painted_block', 0xd6d0c2], ceil: ['exposed_structure'], shape: 'open', dado: [['corrugated_metal painted_block'], 1.1], feature: ['wood_plank wood_panel'], trim: 0x6a5a48, frame: 0x6a645a, lamp: 'strip', warm: 0.45, power: 1.12, kit: WORK }];
LABS.food = [{ ...LAB, floor: ['epoxy_floor sealed_concrete'], wall: ['frp_panel'], ceil: ['vinyl_ceiling_tile acoustic_tile'], trim: 0x8a9094, frame: 0x9a9ea2, lamp: 'strip', warm: 0.3, kit: { ...LAB_KIT, store: 'util_storage_cabinet' } }];
LABS.sensory = [{ ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xeceae6], trim: 0x8a8a88, frame: 0x8a8a88, warm: 0.2 }];
LABS.animals = [{ ...LAB, floor: ['sealed_concrete'], wall: ['glazed_block', 0xd8dcd4], ceil: ['vinyl_ceiling_tile acoustic_tile'], lamp: 'strip', kit: { ...LAB_KIT, store: 'util_storage_cabinet' } }];
LABS.scope = [{ ...LAB, floor: ['vinyl_tile'], wall: ['painted_drywall', 0xd4d6d6], ceil: ['acoustic_charcoal_tile acoustic_tile'], warm: 0.35, power: 1.0, kit: { ...LAB_KIT, side_bench: 'hd_var_acad_desk_office_a' } }];
LABS.optics = [{ ...LAB, floor: ['vinyl_tile'], wall: ['painted_block', 0xb8bcc0], ceil: ['acoustic_charcoal_tile acoustic_tile'], trim: 0x2e3034, frame: 0x3a3c40, warm: 0.3, power: 0.98, kit: { ...LAB_KIT, side_bench: 'hd_var_acad_desk_office_a', desk: 'hd_var_acad_desk_office_a' } }];
LABS.materials = LABS.dry.map((s) => ({ ...s, kit: { ...s.kit, side_bench: 'hd_var_acad_desk_office_a' } })); LABS.robots = LABS.materials; LABS.compute = LABS.human;
LABS.heavy = [{ ...LABS.testing[0], ceil: ['exposed_structure'], shape: 'open', kit: { ...LAB_KIT, worktable: 'acad_table_group_study', pupil: 'acad_chair_student' } }];
LABS.hearing = [{ ...LABS.human[0], feature: ['wood_slat'], kit: { ...LABS.human[0].kit } }];
LABS.design = [{ ...LAB, floor: ['polished_concrete'], wall: ['painted_drywall', 0xf0eeea], ceil: ['exposed_structure'], shape: 'open', lamp: 'linear', warm: 0.45, kit: { ...LAB_KIT, worktable: 'com_table_communal', ...art('academic_colonnade academic_ember_abstract home_blush_abstract') } }];

export type Style = 'classic' | 'plain' | 'modern' | 'house';

const KITS: Record<Style, Kit> = {
  classic: {
    seminar: 'acad_table_group_study',
    chair: 'uiuc_shebik_chair acad_chair_library', table: 'hd_var_acad_table_group_study_a', reading: 'hd_var_acad_reading_table_a', stacks: 'hd_var_acad_library_stacks_a',
    sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'hd_var_acad_chair_lounge_a', coffee: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    desk: 'hd_var_acad_desk_office_b', task: 'acad_chair_task', two: 'hd_var_com_table_two_top_b', pupil: 'hd_var_acad_chair_student_a',
    ...art('academic_river_valley cafe_still_life academic_coneflowers'),
  },
  plain: {
    pupil: 'hd_var_acad_chair_student_a',
    chair: 'uiuc_grainger_chair hd_var_acad_chair_library_b', table: 'com_table_communal', reading: 'uiuc_grainger_table acad_reading_table', stacks: 'uiuc_main_stacks acad_library_stacks',
    sofa: 'acad_sofa_lounge', armchair: 'hd_var_acad_chair_lounge_b', coffee: 'acad_table_coffee', rug: 'home_rug',
    two: 'uiuc_intermezzo_table com_table_two_top', pc: 'hd_var_acad_monitor_keyboard_b',
    ...art('academic_coneflowers academic_ink_mountains home_lake_dusk'),
  },
  modern: {
    chair: 'uiuc_ike_dining_chair hd_var_acad_chair_student_a', table: 'hd_var_acad_table_group_study_b', reading: 'hd_var_acad_reading_table_b', stacks: 'hd_var_acad_library_stacks_b',
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'acad_chair_lounge', coffee: 'acad_table_coffee', rug: 'hd_var_home_rug_a', booth: 'hd_var_com_booth_double_b',
    desk: 'hd_var_acad_desk_office_a', task: 'hd_var_acad_chair_task_b', pc: 'hd_var_acad_monitor_keyboard_a', two: 'hd_var_com_table_two_top_a', pupil: 'hd_var_acad_chair_student_b',
    ...art('academic_colonnade academic_ember_abstract home_lake_dusk'),
  },
  house: {
    chair: 'hd_var_acad_chair_library_a', table: 'com_table_communal', reading: 'uiuc_shebik_reading_table hd_var_acad_reading_table_a', stacks: 'hd_var_acad_library_stacks_a',
    sofa: 'hd_var_home_sofa_b', armchair: 'hd_var_home_armchair_b', coffee: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    task: 'hd_var_home_desk_chair_b', display: 'home_tv_wall', books: 'home_bookshelf', two: 'hd_var_com_table_two_top_b',
    ...art('academic_river_valley bar_tall_ships home_cove'),
  },
};

type Dress = Omit<Scheme, 'kit'> & { kit?: Kit };
const OAK = 0x6a4428, WALNUT = 0x4e3424, WHITE = 0xece8e0, CHAR = 0x3a3c40;

const DRESS: Record<Style, Record<'study' | 'library' | 'computers', Dress[]>> = {
  classic: {
    study: [
      { floor: ['herringbone_parquet hardwood'], wall: ['painted_plaster', 0xe2d6bc], ceil: ['painted_plaster', 0xeee6d6], shape: 'plain', dado: [['wood_panel'], 0.95], trim: OAK, frame: OAK, crown: true, lamp: 'drum', warm: 0.8, power: 1.15 },
      { floor: ['carpet_diamond_checker carpet', 0x6e3a34], wall: ['painted_plaster', 0xc9cdb8], ceil: ['painted_plaster', 0xeee6d6], shape: 'plain', dado: [['wainscot', 0xe6dcc6], 0.95], trim: WALNUT, frame: WALNUT, crown: true, lamp: 'drum', warm: 0.8, power: 1.15 },
    ],
    library: [
      { floor: ['herringbone_parquet hardwood'], wall: ['painted_plaster', 0xe0d2b4], ceil: ['painted_plaster', 0xe6dac2], shape: 'coffer', dado: [['wood_panel'], 0.95], inset: ['carpet_diamond_checker carpet', 0x6a3430], trim: OAK, frame: OAK, classic: true, lamp: 'chandelier', warm: 0.85, power: 1.22 },
      { floor: ['wood_plank'], wall: ['painted_plaster', 0xd8ccb0], ceil: ['painted_plaster', 0xe8dcc6], shape: 'beam', dado: [['wood_panel'], 0.95], inset: ['carpet', 0x3e5048], trim: WALNUT, frame: WALNUT, classic: true, lamp: 'drum', warm: 0.85, power: 1.22 },
    ],
    computers: [{ floor: ['carpet', 0x5e5650], wall: ['painted_plaster', 0xe2dacb], ceil: ['painted_plaster', 0xece6da], shape: 'plain', dado: [['wood_panel'], 0.95], trim: OAK, frame: OAK, crown: true, lamp: 'drum', warm: 0.55, power: 1.14 }],
  },
  plain: {
    study: [
      { floor: ['carpet_plank_striped carpet', 0x5f6a78], wall: ['painted_drywall', 0xe6e1d6], ceil: ['acoustic_tegular_panel acoustic_tile'], feature: ['wallpaper', 0x5d7488], trim: 0x5a4a3e, frame: 0x5a4a3e, lamp: 'troffer', warm: 0.6, power: 1.12 },
      { floor: ['luxury_vinyl_plank'], wall: ['painted_drywall', 0xe8e2d6], ceil: ['painted_drywall', 0xeeece6], shape: 'plain', feature: ['painted_drywall', 0x7c8c74], trim: WHITE, frame: 0x6a5442, lamp: 'pendant', warm: 0.65, power: 1.12 },
    ],
    library: [
      { floor: ['carpet_plank_striped carpet', 0x6c6258], wall: ['painted_drywall', 0xe4dccc], ceil: ['painted_drywall', 0xece8e0], shape: 'plain', feature: ['wood_panel'], inset: ['carpet', 0x4c5a66], trim: OAK, frame: OAK, lamp: 'pendant', warm: 0.7, power: 1.16 },
      { floor: ['wood_plank'], wall: ['painted_drywall', 0xe2dccf], ceil: ['acoustic_tegular_panel acoustic_tile'], inset: ['carpet_diamond_checker carpet', 0x5a4a44], trim: 0x5e4634, frame: 0x5e4634, lamp: 'troffer', warm: 0.7, power: 1.16 },
    ],
    computers: [{ floor: ['carpet_plank_striped carpet', 0x5c6470], wall: ['painted_drywall', 0xe2e0da], ceil: ['acoustic_tegular_panel acoustic_tile'], feature: ['painted_drywall', 0x56708c], trim: 0x4a4a4c, frame: 0x5a5048, lamp: 'troffer', warm: 0.45, power: 1.12 }],
  },
  modern: {
    study: [
      { floor: ['carpet_plank_striped carpet', 0x70747a], wall: ['painted_drywall', 0xeeeeea], ceil: ['painted_drywall', 0xf0f0ee], shape: 'plain', feature: ['wood_slat'], trim: CHAR, frame: CHAR, lamp: 'linear', warm: 0.5, power: 1.12 },
      { floor: ['luxury_vinyl_plank'], wall: ['painted_drywall', 0xeceae6], ceil: ['painted_drywall', 0xf0f0ee], shape: 'plain', feature: ['painted_drywall', 0x3f6a78], trim: CHAR, frame: CHAR, lamp: 'recessed', warm: 0.5, power: 1.12 },
    ],
    library: [
      { floor: ['luxury_vinyl_plank'], wall: ['painted_drywall', 0xeeebe6], ceil: ['painted_drywall', 0xf0efec], shape: 'plain', feature: ['wood_slat'], inset: ['carpet_plank_striped carpet', 0x56707a], trim: CHAR, frame: CHAR, lamp: 'linear', warm: 0.6, power: 1.16 },
      { floor: ['carpet_plank_striped carpet', 0x7a7670], wall: ['painted_drywall', 0xece8e2], ceil: ['painted_drywall', 0xf0efec], shape: 'plain', feature: ['wood_slat'], inset: ['carpet', 0x8a7462], trim: CHAR, frame: CHAR, lamp: 'ring', warm: 0.6, power: 1.16 },
    ],
    computers: [{ floor: ['carpet_plank_striped carpet', 0x62686e], wall: ['painted_drywall', 0xeeeeea], ceil: ['painted_drywall', 0xf0f0ee], shape: 'plain', feature: ['wood_slat'], trim: CHAR, frame: CHAR, lamp: 'linear', warm: 0.4, power: 1.12 }],
  },
  house: {
    study: [
      { floor: ['hardwood'], wall: ['painted_plaster', 0xd9cfb8], ceil: ['painted_plaster', 0xf0ebe0], shape: 'plain', dado: [['wainscot', 0xece6d8], 0.95], inset: ['carpet', 0x6a3a36], trim: WHITE, frame: WHITE, crown: true, lamp: 'drum', warm: 0.85, power: 1.14 },
      { floor: ['wood_plank'], wall: ['wallpaper', 0xa9b4a4], ceil: ['painted_plaster', 0xf0ebe0], shape: 'plain', dado: [['wood_panel'], 0.95], trim: WALNUT, frame: WALNUT, crown: true, lamp: 'drum', warm: 0.85, power: 1.16 },
    ],
    library: [
      { floor: ['herringbone_parquet hardwood'], wall: ['painted_plaster', 0x8e9a86], ceil: ['painted_plaster', 0xeee6d6], shape: 'beam', dado: [['wood_panel'], 0.95], inset: ['carpet_diamond_checker carpet', 0x6e3430], trim: WALNUT, frame: WALNUT, crown: true, lamp: 'chandelier', warm: 0.9, power: 1.22 },
      { floor: ['hardwood'], wall: ['painted_plaster', 0xdccdb0], ceil: ['painted_plaster', 0xeee6d6], shape: 'plain', dado: [['wood_panel'], 0.95], inset: ['carpet', 0x3c4a5e], trim: OAK, frame: OAK, crown: true, lamp: 'drum', warm: 0.9, power: 1.18 },
    ],
    computers: [{ floor: ['hardwood'], wall: ['painted_plaster', 0xe0d8c8], ceil: ['painted_plaster', 0xf0ebe0], shape: 'plain', trim: WHITE, frame: WHITE, crown: true, lamp: 'drum', warm: 0.7, power: 1.12 }],
  },
};

const KIDS: Scheme = { floor: ['luxury_vinyl_plank'], wall: ['painted_drywall', 0xf2ead6], ceil: ['acoustic_tegular_panel acoustic_tile'], dado: [['painted_drywall', 0x86b4c8], 0.8], feature: ['painted_drywall', 0xeac46a], trim: WHITE, frame: WHITE, lamp: 'troffer', warm: 0.65, power: 1.16, drawings: true,
  kit: { rug: 'hd_var_home_rug_a', armchair: 'hd_var_home_armchair_a', board: 'acad_whiteboard' } };
export const CHILDREN: Record<'nursery' | 'primary' | 'play' | 'books', Scheme> = {
  nursery: KIDS,
  primary: { ...KIDS, floor: ['vinyl_tile'], dado: [['painted_drywall', 0x8fb48a], 0.8], feature: ['painted_drywall', 0x6f9cc0], kit: { ...KIDS.kit, kidchair: 'hd_var_acad_chair_student_b acad_chair_student' } },
  play: { ...KIDS, floor: ['maple_sport_floor'], dado: [['padded_wall painted_drywall', 0x4f86b8], 1.2], feature: ['painted_drywall', 0xe6a85a] },
  books: { ...KIDS, floor: ['carpet', 0x8a8c94], wall: ['painted_drywall', 0xf4ecd8], dado: [['painted_drywall', 0x5a9ab8], 0.8], feature: ['painted_drywall', 0xe8b45a], ceil: ['painted_drywall', 0xf4f0e8], shape: 'plain', lamp: 'pendant', drawings: false, kit: { ...KIDS.kit, sofa: 'hd_var_home_sofa_a' } },
};

export const CAFE: Scheme = { floor: ['wood_plank'], wall: ['painted_plaster', 0xd8c8ae], ceil: ['painted_plaster', 0xeee6d8], shape: 'plain', feature: ['brick'], trim: WALNUT, frame: WALNUT, lamp: 'pendant', warm: 0.9, power: 1.15,
  kit: { chair: 'com_chair_bistro', table: 'com_table_communal', two: 'com_table_bistro_round', sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'hd_var_home_armchair_b', coffee: 'home_coffee_table', rug: 'hd_var_home_rug_b', picture: 'hd_art_cafe_coffee_hills', picture2: 'hd_art_cafe_latte', picture3: 'hd_art_cafe_sidewalk' } };

export const styleOf = (era: Era, house: boolean): Style => (house ? 'house' : era);

export function schemeFor(style: Style, what: 'study' | 'library' | 'computers', n: number): Scheme {
  const all = DRESS[style][what], d = all[n % all.length];
  return { ...d, kit: { ...KITS[style], ...d.kit } };
}
export function labScheme(kind: string, n: number): Scheme { const all = LABS[kind]; return all[n % all.length]; }

export function lookOf(s: Scheme, base: Look = {}): Look {
  return { ...base, floor: s.floor[0].split(' ').pop(), fc: s.floor[1], wall: s.wall[0].split(' ').pop(), wc: s.wall[1], ceiling: s.ceil[0].split(' ').pop(), cc: s.ceil[1], trim: s.trim, frame: s.frame, lamp: s.lamp, wainscot: 0, classic: s.classic, sconce: s.classic };
}
