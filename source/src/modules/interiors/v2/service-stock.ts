import { CATALOG, type ItemDef } from '../catalog.ts';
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

interface Spec { kind: string; ids: string[]; src?: string; top?: number; front?: number; side?: number; n?: number; y?: number; solid?: boolean;   any?: boolean }
const S = (kind: string, ids: string, o: Partial<Spec> = {}): Spec => ({ kind, ids: ids.split(' ').map((i) => `furn_${i}`), ...o });

export const SPECS = {
  stall: S('stall', 'acad_restroom_stall', { front: 0.95, any: true }),
  wc: S('toilet', 'acad_toilet_commercial', { front: 0.6, side: 0.22, any: true }),
  toilet: S('toilet', 'home_toilet acad_toilet_commercial', { front: 0.6, side: 0.18, any: true }),
  urinal: S('custom', 'acad_urinal', { src: 'urinal', front: 0.8, side: 0.2, solid: true }),
  basin: S('sink', 'acad_sink_restroom', { front: 0.8, side: 0.12, any: true }),
  mirror: S('mirror', 'acad_mirror_restroom', { y: 1.1 }),
  vanity: S('vanity', 'hd_utility_vanity', { front: 1, n: 3 }),
  basins: S('vanity', 'home_sink_counter', { front: 1, n: 3 }),
  homeSink: S('sink', 'home_vanity', { front: 0.7, any: true }),
  homeSink2: S('vanity', 'home_vanity_double', { front: 0.8, n: 2 }),
  dryer: S('custom', 'acad_hand_dryer', { src: 'hand_dryer', y: 1.05 }),
  bin: S('trash', 'acad_trash_bin home_trash_can', { front: 0.3, side: 0.05 }),
  homeBin: S('trash', 'home_trash_can acad_trash_bin', { front: 0.3, side: 0.05 }),
  shower: S('shower', 'home_shower', { front: 0.8, any: true }),
  towel: S('custom', 'home_towel_rack', { src: 'towel_rack', y: 0.7 }),
  bench: S('bench', 'acad_bench_corridor com_bench_dining', { front: 0.6 }),

  counter: S('kitchen_counter', 'home_cabinet_base', { src: 'counter_module', top: 0.914, front: 1 }),
  counterRun: S('kitchen_counter', 'home_counter_run', { top: 0.914, front: 1, any: true }),
  kSink: S('kitchen_counter', 'home_sink_kitchen', { src: 'kitchen_sink', front: 1 }),
  dishwasher: S('kitchen_counter', 'home_dishwasher', { src: 'dishwasher', top: 0.914, front: 1 }),
  stove: S('stove', 'home_stove', { front: 1, any: true }),
  fridge: S('fridge', 'home_fridge', { front: 1, side: 0.02, any: true }),
  kitchenette: S('kitchen_counter', 'util_kitchenette', { src: 'kitchenette', front: 0.9, any: true }),
  microfridge: S('fridge', 'home_microfridge', { src: 'minifridge', front: 0.8 }),
  upper: S('custom', 'home_cabinet_wall', { src: 'wall_cabinet', y: 1.4 }),
  hood: S('custom', 'home_range_hood', { src: 'range_hood', y: 1.6 }),
  microwave: S('custom', 'home_microwave', { src: 'microwave' }),
  coffee: S('custom', 'home_coffee_maker', { src: 'coffee_maker' }),
  toaster: S('custom', 'home_toaster', { src: 'toaster' }),
  fruit: S('custom', 'hd_clutter_kitchen_fruit', { src: 'fruit_bowl' }),
  cups: S('custom', 'hd_clutter_cafe_counter_cups', { src: 'cups' }),
  dishes: S('custom', 'hd_clutter_kitchen_dishes', { src: 'dishes' }),
  pantry: S('custom', 'hd_clutter_kitchen_pantry', { src: 'pantry_goods' }),
  chopping: S('custom', 'hd_clutter_kitchen_prep', { src: 'chopping_board' }),
  coffeeBar: S('kitchen_counter', 'com_coffee_bar', { src: 'coffee_bar', front: 1 }),
  drinks: S('custom', 'com_drink_dispenser', { src: 'beverage_station', front: 1 }),
  vending: S('vending', 'com_vending_machine acad_vending_machine_snacks', { front: 1, side: 0.03 }),
  recycling: S('custom', 'acad_recycling_station', { src: 'recycling_bin', front: 0.8 }),
  table4: S('cafe_table', 'com_table_four_top home_dining_table', { top: 0.75, front: 0 }),
  table2: S('cafe_table', 'com_table_two_top', { top: 0.75, front: 0 }),
  tableLong: S('table', 'com_table_communal', { top: 0.76, front: 0 }),
  homeTable: S('table', 'home_dining_table', { top: 0.76, front: 0 }),
  chair: S('chair', 'com_chair_shell home_dining_chair', { front: 0 }),
  chair2: S('chair', 'hd_var_com_chair_shell_a com_chair_shell', { front: 0 }),
  chair3: S('chair', 'hd_var_com_chair_shell_b com_chair_shell', { front: 0 }),
  armchair: S('armchair', 'acad_chair_lounge home_armchair', { front: 0.4 }),
  plant: S('plant', 'home_plant', { front: 0.2 }),
  homeChair: S('chair', 'home_dining_chair com_chair_shell', { front: 0 }),
  sofa: S('sofa', 'acad_sofa_lounge home_sofa', { front: 0.5 }),
  lowTable: S('coffee_table', 'acad_table_coffee home_coffee_table', { front: 0.5 }),
  tv: S('wall_tv', 'home_tv_wall', { y: 1.25 }),
  board: S('board', 'acad_bulletin_board', { y: 1.05 }),
  note: S('board', 'home_dorm_board', { y: 1.3 }),
  clock: S('clock', 'acad_wall_clock', { y: 2.05 }),
  lockers: S('lockers', 'acad_lockers', { front: 1 }),
  cupboard: S('cabinet', 'util_storage_cabinet acad_storage_cabinet', { src: 'storage_cabinet', front: 0.9 }),

  range: S('stove', 'com_range_commercial', { src: 'range', front: 1.1, any: true }),
  oven: S('custom', 'uiuc_arc_oven_wall', { src: 'oven', front: 1.1 }),
  pizza: S('custom', 'com_pizza_oven', { src: 'pizza_oven', front: 1.2 }),
  prep: S('prep_table', 'com_prep_table', { front: 1, any: true }),
  potSink: S('sink', 'com_kitchen_sink', { src: 'kitchen_sink', front: 1 }),
  handSink: S('sink', 'acad_sink_restroom', { src: 'hand_sink', front: 0.8, side: 0.1 }),
  cooler: S('fridge', 'com_fridge_display', { src: 'cooler_case', front: 1 }),
  freezer: S('custom', 'com_chest_freezer', { src: 'freezer', front: 0.9 }),
  shelf: S('shelf', 'util_storage_shelf', { src: 'storage_shelf', front: 0.9 }),
  backLine: S('kitchen_counter', 'hd_dining_back_counter', { src: 'counter_kitchen', front: 1.1 }),
  boxes: S('custom', 'hd_clutter_shop_stock_boxes', { src: 'stock_boxes', front: 0.5 }),

  washer: S('washer', 'home_dorm_washer home_washer', { front: 1, any: true }),
  stack: S('washer', 'home_dorm_dryer_stack', { src: 'dryer', front: 1, n: 2 }),
  homeWasher: S('washer', 'home_washer', { front: 0.9, any: true }),
  homeDryer: S('washer', 'home_dryer', { src: 'dryer', front: 0.9 }),
  coinWasher: S('washer', 'local_laundromat_washer home_dorm_washer', { front: 1.1, any: true }),
  coinDryer: S('washer', 'local_laundromat_dryer home_dorm_dryer_stack', { src: 'dryer', front: 1.1, n: 2 }),
  folding: S('table', 'home_dorm_folding_counter', { src: 'folding_table', front: 1 }),
  foldTable: S('table', 'util_folding_table', { src: 'folding_table', top: 0.74, front: 0.8 }),
  basket: S('custom', 'home_laundry_basket', { src: 'laundry_basket', front: 0.2 }),
  folded: S('custom', 'hd_clutter_shop_folded_shirts', { src: 'folded_laundry' }),
  seats: S('bench', 'com_waiting_chairs acad_bench_corridor', { src: 'waiting_chairs', front: 0.7 }),
  garments: S('clothes_rack', 'com_clothing_rack', { src: 'clothing_rack', front: 0.8 }),
  desk: S('counter', 'com_counter_service', { src: 'service_counter', front: 1.2 }),
} satisfies Record<string, Spec>;
export type KitName = keyof typeof SPECS;

const cache = new WeakMap<Floor, Map<KitName, Kit | null>>();

function build(name: string, s: Spec, def: ItemDef, model?: string): Kit {
  const [w, h, d] = def.size, y = s.y ?? def.y ?? 0;
  return {
    name, kind: s.kind, src: s.src ?? s.kind, model, w, h, d, y,
    solid: s.solid ?? (!def.ghost && h > 0.3 && y < 1 && !def.hang), seat: def.seat, parts: def.parts,
    top: s.top, front: s.front ?? 0.8, side: s.side ?? 0, n: s.n ?? 1,
  };
}

export function kit(f: Floor, r: PRoom, name: KitName): Kit | null {
  let m = cache.get(f);
  if (!m) cache.set(f, (m = new Map()));
  const had = m.get(name);
  if (had !== undefined) return had;
  const s: Spec = SPECS[name];
  let k: Kit | null = null;
  for (const id of s.ids) {
    const c = f.exact(id, s.kind);
    if (c) { k = build(name, s, c.def, c.key); break; }
  }
  if (!k && s.any) {
    const c = f.opts.modelOf?.(s.kind, s.kind, r, 0);
    k = c ? build(name, s, c.def, c.key) : CATALOG[s.kind] ? build(name, s, CATALOG[s.kind]) : null;
  }
  m.set(name, k);
  return k;
}
