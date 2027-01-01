import type { ItemDef } from '../catalog.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';

export interface Kit {
  name: string; kind: string; src: string; model?: string;
  w: number; h: number; d: number;
  y: number;
  solid: boolean; seat?: boolean; parts?: ItemDef['parts'];
  top?: number;
  front: number;
  side: number;
  n: number;
}

interface Spec { kind: string; id: string; src?: string; top?: number; front?: number; side?: number; n?: number; y?: number; solid?: boolean }
const S = (kind: string, id: string, o: Partial<Spec> = {}): Spec => ({ kind, id: `furn_${id}`, ...o });

export const SPECS = {
  stall: S('stall', 'acad_restroom_stall', { front: 0.95 }),
  wc: S('toilet', 'acad_toilet_commercial', { front: 0.6, side: 0.22 }),
  toilet: S('toilet', 'home_toilet', { front: 0.6, side: 0.15 }),
  urinal: S('custom', 'acad_urinal', { src: 'urinal', front: 0.8, side: 0.25, solid: true }),
  basin: S('sink', 'acad_sink_restroom', { front: 0.8, side: 0.12 }),
  mirror: S('mirror', 'acad_mirror_restroom', { y: 1.1 }),
  homeMirror: S('mirror', 'home_wall_mirror', { y: 1.1 }),
  vanity: S('vanity', 'hd_utility_vanity', { front: 1, n: 3 }),
  basins: S('vanity', 'home_sink_counter', { front: 1, n: 3 }),
  homeSink: S('sink', 'home_vanity', { front: 0.7 }),
  smallSink: S('sink', 'home_sink_mirror_cabinet', { front: 0.6, solid: true }),
  homeSink2: S('vanity', 'home_vanity_double', { front: 0.8, n: 2 }),
  dryer: S('custom', 'acad_hand_dryer', { src: 'hand_dryer', y: 1.05 }),
  bin: S('trash', 'acad_trash_bin', { front: 0.3, side: 0.05 }),
  homeBin: S('trash', 'home_trash_can', { front: 0.3, side: 0.05 }),
  wastebasket: S('custom', 'home_wastebasket', { src: 'wastebasket', front: 0.1, side: 0.03, solid: false }),
  shower: S('shower', 'home_shower', { front: 0.8 }),
  tub: S('bathtub', 'home_bathtub', { front: 0.7 }),
  soak: S('bathtub', 'home_bathtub_plain', { front: 0.7 }),
  towel: S('custom', 'home_towel_rack', { src: 'towel_rack', y: 0.75 }),
  bench: S('bench', 'acad_bench_corridor', { front: 0.6 }),

  counter: S('kitchen_counter', 'home_cabinet_base', { src: 'counter_module', top: 0.914, front: 1 }),
  counterRun: S('kitchen_counter', 'home_counter_run', { top: 0.914, front: 1 }),
  sinkRun: S('kitchen_counter', 'home_kitchen_run', { src: 'kitchen_run', top: 0.914, front: 1 }),
  peninsula: S('kitchen_counter', 'home_kitchen_peninsula', { src: 'kitchen_peninsula', front: 0 }),
  kSink: S('kitchen_counter', 'home_sink_kitchen', { src: 'kitchen_sink', front: 1 }),
  dishwasher: S('kitchen_counter', 'home_dishwasher', { src: 'dishwasher', top: 0.914, front: 1 }),
  stove: S('stove', 'home_stove', { front: 1 }),
  fridge: S('fridge', 'home_fridge', { front: 1 }),
  miniFridge: S('fridge', 'home_mini_fridge', { src: 'minifridge', front: 0.8, top: 0.84 }),
  upper: S('custom', 'home_cabinet_wall', { src: 'wall_cabinet', y: 1.4 }),
  hood: S('custom', 'home_range_hood', { src: 'range_hood', y: 1.6 }),
  microwave: S('custom', 'home_microwave', { src: 'microwave' }),
  coffee: S('custom', 'home_coffee_maker', { src: 'coffee_maker' }),
  toaster: S('custom', 'home_toaster', { src: 'toaster' }),
  fruit: S('custom', 'hd_clutter_kitchen_fruit', { src: 'fruit_bowl' }),
  dishes: S('custom', 'hd_clutter_kitchen_dishes', { src: 'dishes' }),
  pantry: S('custom', 'hd_clutter_kitchen_pantry', { src: 'pantry_goods' }),
  chopping: S('custom', 'hd_clutter_kitchen_prep', { src: 'chopping_board' }),
  pastry: S('custom', 'hd_clutter_cafe_pastry_board', { src: 'bread_board' }),
  table: S('table', 'home_dining_table', { top: 0.76, front: 0 }),
  roundTable: S('table', 'home_dining_table_round', { top: 0.76, front: 0 }),
  chair: S('chair', 'home_dining_chair', { front: 0, solid: false }),
  stool: S('stool', 'home_bar_stool', { front: 0, solid: false }),
  clock: S('clock', 'acad_wall_clock', { y: 1.9 }),
  longTable: S('table', 'hd_var_acad_table_group_study_a', { top: 0.75, front: 0 }),
  smallTable: S('table', 'hd_var_com_table_two_top_b', { top: 0.75, front: 0 }),

  queen: S('bed', 'home_bed_queen', { front: 0.7 }),
  full: S('bed', 'home_bed_full', { front: 0.6 }),
  nightstand: S('nightstand', 'home_nightstand', { front: 0.3, top: 0.58 }),
  lamp: S('custom', 'home_table_lamp', { src: 'table_lamp' }),
  dresser: S('dresser', 'home_dresser', { front: 0.8, top: 1.2 }),
  wardrobe: S('wardrobe', 'hd_apt_wardrobe', { front: 0.8 }),
  console: S('cabinet', 'home_tv_stand', { src: 'media_console', front: 0.7, top: 0.55 }),
  tv: S('custom', 'home_tv', { src: 'television' }),
  desk: S('desk', 'home_desk', { front: 0.9, top: 0.75 }),
  deskChair: S('office_chair', 'home_desk_chair', { front: 0, solid: false }),
  deskLamp: S('custom', 'home_desk_lamp', { src: 'desk_lamp' }),
  laptop: S('custom', 'hd_clutter_study_laptop', { src: 'laptop' }),
  books: S('custom', 'hd_clutter_study_book_stack', { src: 'books' }),
  bookcase: S('bookshelf', 'home_bookshelf', { front: 0.7 }),
  rug: S('rug', 'home_rug', { front: 0, solid: false }),
  closet: S('custom', 'home_closet_bypass', { src: 'closet_doors', front: 0.6, solid: false }),
  wallTv: S('wall_tv', 'home_tv_wall', { y: 1.0 }),
  sofa: S('sofa', 'home_sofa', { front: 0.6 }),
  armchair: S('armchair', 'home_armchair', { front: 0.4 }),
  loveseat: S('sofa', 'home_loveseat', { front: 0.6 }),
  lowTable: S('coffee_table', 'home_coffee_table', { front: 0.4, top: 0.44 }),
  reading: S('custom', 'hd_clutter_living_coffee_table', { src: 'magazines' }),
  floorLamp: S('custom', 'home_floor_lamp', { src: 'floor_lamp', front: 0.1, solid: true }),
  basket: S('custom', 'home_laundry_basket', { src: 'laundry_basket', front: 0.1, solid: false }),
  shoes: S('custom', 'hd_clutter_dorm_shoes', { src: 'shoes', front: 0, solid: false }),
  curtains: S('custom', 'home_curtains', { src: 'curtains', y: 0.05 }),

  bunk: S('bed', 'home_bunk_bed', { src: 'bunk_bed', front: 0.6 }),
  twin: S('twin_bed', 'hd_var_home_dorm_bed_a', { front: 0.6 }),
  crib: S('custom', 'home_crib', { src: 'crib', front: 0.7 }),
  toys: S('cabinet', 'util_toy_shelf', { src: 'toy_shelf', front: 0.6, top: 0.81 }),
  rocker: S('armchair', 'home_rocking_chair', { front: 0.4 }),
  beanBag: S('armchair', 'home_bean_bag', { src: 'bean_bag', front: 0.2 }),
  futon: S('sofa', 'home_futon', { src: 'futon', front: 0.6 }),
  footBench: S('bench', 'hd_var_com_bench_dining_a', { front: 0.5 }),
  cork: S('board', 'home_dorm_board', { src: 'corkboard', y: 1.3 }),
  fairy: S('custom', 'home_string_lights', { src: 'string_lights', y: 2.1 }),
  wallShelf: S('custom', 'util_wall_shelf', { src: 'floating_shelf', y: 1.3 }),
  computer: S('computer', 'hd_var_acad_monitor_keyboard_b'),
  boardGames: S('custom', 'hd_clutter_living_board_games', { src: 'board_games' }),
  headphones: S('custom', 'hd_clutter_dorm_headphones', { src: 'headphones' }),
  backpack: S('custom', 'home_backpack', { src: 'backpack', front: 0, solid: false }),

  lowShelf: S('bookshelf', 'home_dorm_shelf', { front: 0.5 }),
  bigDesk: S('desk', 'hd_var_acad_desk_office_b', { front: 0.9, top: 0.76 }),
  textbook: S('custom', 'hd_clutter_study_textbook', { src: 'open_book' }),
  papers: S('custom', 'hd_clutter_office_paperwork', { src: 'papers' }),
  fireplace: S('fireplace', 'home_fireplace', { front: 1.1 }),
  readingTable: S('reading_table', 'hd_var_acad_reading_table_a', { front: 0 }),
  sideTable: S('custom', 'home_nightstand', { src: 'side_table', front: 0.2, top: 0.58 }),
  chandelier: S('custom', 'home_chandelier', { src: 'chandelier', solid: false }),

  lockers: S('lockers', 'acad_lockers', { front: 0.9 }),
  slatBench: S('bench', 'hd_var_com_bench_dining_b', { front: 0.6 }),
  notice: S('board', 'acad_bulletin_board', { src: 'notice_board', y: 1.05 }),
  trophies: S('display_case', 'acad_trophy_case', { src: 'trophy_case', front: 1 }),
  cupboard: S('cabinet', 'acad_storage_cabinet', { src: 'storage_cabinet', front: 0.8 }),

  breakfast: S('custom', 'hd_clutter_cafe_latte', { src: 'breakfast' }),
  takeaway: S('custom', 'hd_clutter_cafe_takeaway', { src: 'takeaway_coffee' }),
  wine: S('custom', 'hd_clutter_bar_wine', { src: 'wine' }),
  cans: S('custom', 'hd_clutter_bar_bottles', { src: 'drinks' }),
  snacks: S('custom', 'hd_clutter_dorm_snacks', { src: 'snacks' }),
  pizza: S('custom', 'hd_clutter_dorm_pizza', { src: 'pizza' }),
  notebook: S('custom', 'home_laptop', { src: 'laptop' }),
  notepad: S('custom', 'hd_clutter_office_meeting', { src: 'notepad' }),
  binders: S('custom', 'hd_clutter_office_binders', { src: 'binders' }),
  bags: S('custom', 'hd_clutter_shop_bags', { src: 'shopping_bags' }),
  laundry: S('custom', 'hd_clutter_shop_folded_shirts', { src: 'folded_clothes' }),
  parcels: S('custom', 'hd_clutter_shop_stock_boxes', { src: 'parcels', front: 0, solid: false }),
  mat: S('mat', 'util_floor_mat', { front: 0, solid: false }),
  recycling: S('custom', 'acad_recycling_station', { src: 'recycling_bin', front: 0.6, solid: true }),
  microfridge: S('fridge', 'home_microfridge', { src: 'microfridge', front: 0.6 }),

  art: S('art', 'hd_art_home_lake_dusk', { y: 1.2 }),
  plant: S('plant', 'home_plant', { front: 0.1 }),
  potPlant: S('custom', 'hd_clutter_office_plant', { src: 'potted_plant' }),
  ceilingLight: S('custom', 'home_ceiling_light', { src: 'ceiling_light', solid: false }),
  pendant: S('custom', 'acad_pendant_light', { src: 'pendant_light', solid: false }),
} satisfies Record<string, Spec>;
export type KitName = keyof typeof SPECS;

const cache = new WeakMap<Floor, Map<string, Kit | null>>();

export function kit(f: Floor, _r: PRoom, name: KitName, variant?: string): Kit | null {
  let m = cache.get(f);
  if (!m) cache.set(f, (m = new Map()));
  const s: Spec = SPECS[name], id = variant ? `furn_${variant}` : s.id, key = `${name}|${id}`;
  const had = m.get(key);
  if (had !== undefined) return had;
  const c = f.exact(id, s.kind) ?? (variant ? f.exact(s.id, s.kind) : null);
  let k: Kit | null = null;
  if (c) {
    const def = c.def, [w, h, d] = def.size, y = s.y ?? 0;
    k = { name, kind: s.kind, src: s.src ?? s.kind, model: c.key, w, h, d, y, solid: s.solid ?? (!def.ghost && h > 0.3 && y < 1 && !def.hang), seat: def.seat, parts: def.parts, top: s.top, front: s.front ?? 0.8, side: s.side ?? 0, n: s.n ?? 1 };
  }
  m.set(key, k);
  return k;
}
