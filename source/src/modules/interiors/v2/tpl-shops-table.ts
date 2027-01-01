import { WARES, type Goods, type Ware } from '../gen/wares.ts';
import { FIXTURES, type Fixture } from './tpl-shops-fixtures.ts';
import type { Meal } from './tpl-shops-tableware.ts';

export type Place = 'line' | 'top' | 'back' | 'wall' | 'run' | 'floor' | 'spot' | 'hang';

export interface Fitting {
  at: Place;
  kind: string;
  ids: string;
  group?: Group;
  on?: string;
  per?: number; most?: number;
}

export type Group = 'pair' | 'station' | 'manicure' | 'pedicure' | 'treatment' | 'consult' | 'lounge' | 'living' | 'bedroom' | 'dining' | 'play' | 'gaming' | 'bikes' | 'aisle' | 'rugs' | 'plants' | 'dj' | 'stage' | 'snug' | 'spa' | 'cluster';

const F = (at: Place, kind: string, ids: string, more: Partial<Fitting> = {}): Fitting => ({ at, kind, ids, ...more });
const drawn = (g: Goods, c: string) => (at: Place, what: Ware, per = 0, most = 1, group?: Group): Fitting => F(at, WARES[what][0], `~${what}~${g}~${c}`, { ...(per ? { per, most } : {}), ...(group ? { group } : {}) });
function stock(g: Goods, c: string, k = 1) {
  const D = drawn(g, c);
  return {
    wall: D('run', 'shelving', 10 * k, 24), cab: D('run', 'cabinet', 14 * k, 14), back: D('back', 'shelving'), cabBack: D('back', 'cabinet'),
    aisle: D('floor', 'aisle', 16 * k, 24, 'aisle'), table: D('floor', 'island', 20 * k, 14), glass: D('floor', 'showcase', 18 * k, 14),
    twin: D('floor', 'showcase', 30 * k, 8, 'pair'), till: D('line', 'casetill'), wing: D('line', 'showcase'),
  };
}
const built = (at: Place, what: Fixture, per = 0, most = 1, group?: Group): Fitting => F(at, FIXTURES[what][0], `^${what}`, { ...(per ? { per, most } : {}), ...(group ? { group } : {}) });
const clutter = (s: string) => s.split(' ').map((c) => `hd_clutter_${c}`).join(' ');

export const FITTINGS = {
  till: F('line', 'counter', 'com_counter_retail com_counter_service'),
  checkout: F('line', 'counter', 'com_checkout_counter com_counter_retail'),
  order: F('line', 'counter', 'com_counter_service'),
  reception: F('line', 'counter', 'com_counter_retail acad_reception_desk'),
  boba_counter: F('line', 'counter', 'local_boba_counter com_counter_service'),
  assembly_line: F('line', 'serving_counter', 'local_poke_counter com_serving_line'),
  hot_line: F('line', 'serving_counter', 'com_serving_line hd_var_com_serving_line_a'),
  pastry_case: F('line', 'display_case', 'com_pastry_case'),
  pastry_row: F('line', 'display_case', 'com_pastry_case', { most: 3 }),
  dip_case: F('line', 'cooler', 'com_chest_freezer'),
  sushi_bar: F('line', 'counter', 'local_sushi_bar'),
  bar: F('line', 'bar_counter', 'com_bar_counter_long com_bar_counter'),
  back_bar: F('back', 'back_bar', 'com_back_bar'),
  espresso: F('top', 'custom', 'com_espresso_machine'),
  cups: F('top', 'custom', clutter('cafe_counter_cups')),
  galley: F('back', 'kitchen_counter', 'hd_dining_back_counter com_prep_table'),
  range: F('back', 'stove', 'com_range_commercial'),
  menu: F('hang', 'menu', 'com_menu_board'),
  host: F('spot', 'custom', 'local_host_stand'),
  kiosk: F('wall', 'atm', 'com_kiosk_order'),
  self_checkout: F('wall', 'custom', 'com_self_checkout'),

  froyo_wall: F('run', 'custom', 'local_froyo_wall', { per: 60, most: 2 }),
  freezer: F('wall', 'cooler', 'com_chest_freezer'),
  freezers: F('floor', 'cooler', 'com_chest_freezer', { group: 'pair', per: 45, most: 6 }),
  drinks: F('wall', 'cooler', 'com_drink_dispenser hd_var_com_drink_dispenser_a'),
  fridge: F('wall', 'cooler', 'com_fridge_display'),
  coffee_bar: F('wall', 'custom', 'com_coffee_bar'),
  pizza_oven: F('wall', 'custom', 'com_pizza_oven'),
  salad_bar: F('spot', 'custom', 'com_salad_bar'),
  prep: F('wall', 'prep_table', 'com_prep_table', { on: clutter('kitchen_prep') }),
  butcher_block: F('floor', 'prep_table', 'com_prep_table', { group: 'pair', on: clutter('kitchen_dishes'), per: 60, most: 3 }),
  screens: F('hang', 'wall_tv', 'home_tv_wall', { per: 50, most: 4 }),
  neon: F('hang', 'neon', 'com_neon_sign'),
  fireplace: F('wall', 'fireplace', 'sc_era1920_fireplace_oak home_fireplace'),

  shelves: F('run', 'wall_shelf', 'com_shelf_wall', { per: 8, most: 24 }),
  few_shelves: F('run', 'wall_shelf', 'com_shelf_wall', { per: 30, most: 6 }),
  aisles: F('floor', 'gondola', 'com_shelf_gondola_run com_shelf_gondola', { group: 'aisle', per: 16, most: 30 }),
  coolers: F('run', 'cooler', 'local_cooler_wall com_fridge_display', { per: 40, most: 8 }),
  chiller: F('run', 'cooler', 'local_open_cooler com_fridge_display', { per: 80, most: 4 }),
  chillers: F('run', 'cooler', 'local_open_cooler com_fridge_display', { per: 30, most: 6 }),
  produce: F('floor', 'display_table', 'com_produce_stand', { group: 'pair', per: 60, most: 6 }),
  market_stand: F('wall', 'display_table', 'prop_front_produce_stand com_produce_stand'),
  carts: F('wall', 'custom', 'com_shopping_cart', { most: 3 }),
  tea_bar: F('wall', 'custom', 'com_coffee_bar'),
  atm: F('wall', 'atm', 'com_atm'),

  racks: F('floor', 'clothes_rack', 'com_clothing_rack', { per: 12, most: 28 }),
  rack_walls: F('run', 'clothes_rack', 'com_clothing_rack', { per: 14, most: 16 }),
  few_racks: F('floor', 'clothes_rack', 'com_clothing_rack', { per: 40, most: 6 }),
  folded: F('floor', 'display_table', 'com_display_table', { per: 30, most: 8 }),
  mannequins: F('spot', 'custom', 'com_mannequin', { per: 50, most: 3 }),
  mirror: F('hang', 'mirror', 'home_wall_mirror', { per: 60, most: 3 }),
  boards: F('floor', 'table', 'com_table_communal', { on: 'veh_scooter_skateboard veh_scooter_longboard', per: 25, most: 4 }),
  scooters: F('wall', 'custom', 'veh_scooter_electric', { most: 2 }),

  bookcases: F('run', 'bookshelf', 'acad_bookshelf_office home_bookshelf', { per: 6, most: 30 }),
  few_books: F('run', 'bookshelf', 'home_bookshelf', { per: 40, most: 4 }),
  stacks: F('floor', 'stacks', 'acad_library_stacks', { group: 'aisle', per: 22, most: 14 }),
  book_table: F('floor', 'table', 'com_table_four_top', { on: clutter('study_book_stack living_coffee_table study_textbook'), per: 40, most: 5 }),
  book_cart: F('wall', 'custom', 'util_book_cart'),
  game_tables: F('floor', 'table', 'acad_table_group_study', { group: 'play', on: clutter('living_board_games'), per: 30, most: 8 }),
  toys: F('run', 'shelf', 'util_toy_shelf', { per: 25, most: 6 }),
  arcades: F('run', 'arcade', 'com_arcade_cabinet hd_var_com_arcade_cabinet_a hd_var_com_arcade_cabinet_b', { per: 30, most: 5 }),
  consoles: F('floor', 'tv', 'home_tv_on_stand', { group: 'gaming', per: 35, most: 4 }),
  mixer: F('floor', 'custom', 'util_mixing_console', { per: 60, most: 2 }),
  speakers: F('run', 'custom', 'util_speaker', { per: 40, most: 4 }),
  posters: F('hang', 'poster', 'home_poster_a home_poster_b', { per: 30, most: 5 }),

  few_cases: F('floor', 'display_case', 'acad_vitrine_museum', { per: 40, most: 4 }),
  consult: F('floor', 'table', 'com_table_bistro_round', { group: 'consult', per: 60, most: 3 }),

  living: F('floor', 'sofa', 'sc_era1920_chesterfield_sofa|home_sofa_leather hd_var_home_sofa_a home_sofa hd_var_home_sofa_b', { group: 'living', per: 30, most: 14 }),
  beds: F('floor', 'bed', 'sc_luxury_bed_platform|home_bed_queen hd_var_home_bed_queen_a sc_era1920_bed_full|home_bed_full', { group: 'bedroom', per: 70, most: 8 }),
  mattresses: F('floor', 'bed', 'sc_luxury_bed_platform|home_bed_queen hd_var_home_bed_queen_b home_bed_full', { group: 'bedroom', per: 20, most: 20 }),
  dining_sets: F('floor', 'table', 'home_dining_table_round sc_era1920_pedestal_table|home_dining_table_round', { group: 'dining', per: 70, most: 6 }),
  dressers: F('run', 'dresser', 'sc_era1920_chest_drawers|home_dresser hd_var_home_dresser_a sc_luxury_dresser_wide|home_dresser', { per: 25, most: 10 }),
  rocker: F('spot', 'custom', 'home_rocking_chair'),
  decor: F('floor', 'table', 'com_table_four_top', { on: `home_table_lamp ${clutter('office_plant living_coffee_table kitchen_dishes')}`, per: 25, most: 10 }),
  bust: F('spot', 'statue', 'util_statue', { per: 80, most: 2 }),
  door_racks: built('floor', 'door_rack', 35, 12), sashes: built('floor', 'sashes', 45, 9), lumber: built('floor', 'lumber', 80, 5), bricks: built('floor', 'bricks', 150, 3),
  columns: built('floor', 'column', 80, 5, 'cluster'), radiators: built('run', 'radiator', 60, 6), mantels: built('run', 'mantel', 70, 5),
  doors: F('run', 'custom', 'home_door', { per: 50, most: 8 }),
  tubs: F('floor', 'bathtub', 'home_bathtub_plain', { per: 120, most: 3 }),
  pews: F('floor', 'pew', 'com_pew', { per: 150, most: 2 }),
  urns: F('floor', 'plant', 'prop_planter_urn', { per: 150, most: 3 }),
  old_crates: F('floor', 'crates', 'prop_sl_crates', { per: 120, most: 3 }),
  tanks: built('run', 'tanks', 15, 12), tank_rows: built('floor', 'tanks', 40, 6, 'pair'),
  sacks: built('floor', 'sacks', 60, 5), lanterns: built('floor', 'lanterns', 35, 4), crystals: built('floor', 'crystals', 30, 5),
  deli: F('line', 'cooler', '^deli'), deli_rows: built('floor', 'deli', 40, 8, 'pair'),
  dispensers: built('run', 'dispensers', 20, 6),
  few_aisles: F('floor', 'gondola', 'com_shelf_gondola', { group: 'aisle', per: 110, most: 3 }),
  few_rugs: drawn('crafts', '5a3a26')('run', 'rugrack', 50, 2), rug_pile: drawn('crafts', '5a3a26')('floor', 'rugpile', 60, 2),
  rugs: F('floor', 'rug', 'home_rug hd_var_home_rug_a hd_var_home_rug_b', { group: 'rugs', per: 14, most: 18 }),
  samples: F('floor', 'cabinet', 'util_flat_file', { on: clutter('office_meeting'), per: 50, most: 4 }),
  drafting: F('wall', 'custom', 'util_drafting_table'),
  lamps: F('run', 'lamp', 'sc_era1920_floor_lamp_brass home_floor_lamp', { per: 40, most: 4 }),
  easels: F('floor', 'easel', 'util_easel', { per: 30, most: 6 }),
  crafts: F('floor', 'table', 'com_table_communal', { group: 'play', on: clutter('shop_folded_shirts'), per: 60, most: 3 }),

  flowers: F('floor', 'plant', 'prop_front_flower_stand', { per: 22, most: 8 }),
  flower_walls: F('run', 'plant', 'prop_front_flower_stand', { per: 25, most: 6 }),
  pots: F('floor', 'plant', 'prop_front_planter_round', { group: 'plants', per: 40, most: 6 }),
  grow: F('floor', 'custom', 'util_grow_bench', { per: 35, most: 8 }),
  greenery: F('run', 'plant', 'home_plant prop_front_planter sc_clutter_plant_floor|home_plant', { per: 12, most: 14 }),

  bikes: F('floor', 'custom', 'veh_bike_road veh_bike_mountain veh_bike_cruiser', { group: 'bikes', per: 22, most: 8 }),
  bike_stand: F('wall', 'custom', 'prop_bike_repair_station util_workbench'),
  fitness: F('floor', 'treadmill', 'com_treadmill hd_sport_elliptical com_exercise_bike', { per: 50, most: 6 }),
  weights: F('wall', 'weights', 'com_dumbbell_rack'),
  workbench: F('wall', 'workbench', 'util_workbench'),
  benches: F('run', 'workbench', 'util_workbench', { per: 60, most: 3 }),
  tools: F('run', 'cabinet', 'util_tool_cabinet', { per: 40, most: 4 }),
  pallets: F('floor', 'crates', 'util_pallet', { per: 80, most: 4 }),
  racking: F('run', 'rack', 'util_pallet_rack', { per: 150, most: 4 }),
  panels: F('hang', 'custom', 'util_electrical_panel', { per: 60, most: 3 }),
  appliances: F('run', 'washer', 'home_washer home_dryer home_washer_dryer_stack home_dishwasher', { per: 12, most: 14 }),
  printers: F('run', 'printer', 'acad_printer_mfp', { per: 40, most: 4 }),
  camera: F('spot', 'custom', 'util_camera'),
  medical: F('floor', 'cabinet', 'hd_clinic_cart', { per: 30, most: 6 }),
  exam: F('floor', 'exam_table', 'com_exam_table', { per: 60, most: 3 }),

  bread: F('run', 'shelf', '^bread', { per: 60, most: 3 }),
  waiter: F('wall', 'cabinet', '^waiter'),

  wine_walls: stock('liquor', '34363a').wall, wine_aisles: stock('liquor', '34363a', 0.8).aisle, wine_back: stock('liquor', '5a3c2a').cabBack,
  beer_cases: drawn('liquor', '34363a')('floor', 'cases', 120, 3), cellar: F('run', 'shelf', '^cubbies', { per: 30, most: 5 }),
  jar_walls: stock('bottles', 'b89a70').wall, jar_tables: stock('bottles', 'b89a70').table,
  remedy_walls: stock('remedies', 'e6e8ea').wall, remedy_aisles: stock('remedies', 'e6e8ea').aisle,
  deck_walls: drawn('cloth', '34363c')('run', 'decks', 14, 10), cloth_walls: stock('cloth', 'a87c50', 2.5).wall,
  hat_walls: stock('hats', '5a3c2a').wall, hat_tables: stock('hats', '5a3c2a').table,
  sleeve_walls: drawn('media', '7a5236')('run', 'sleeves', 12, 16), record_bins: drawn('media', '7a5236')('floor', 'crates', 16, 16),
  comic_walls: stock('media', '7a5236').wall, comic_aisles: stock('media', '7a5236', 1.4).aisle,
  guitar_walls: drawn('gear', '6a4a34')('run', 'guitars', 14, 14), amps: drawn('gear', '6a4a34')('floor', 'amps', 50, 4),
  keyboards: drawn('gear', '6a4a34')('floor', 'keys', 30, 6), drums: drawn('gear', '6a4a34')('floor', 'drums', 90, 2),
  gear_walls: stock('gear', '4a4e56', 2.5).wall,
  game_walls: stock('games', '8a6a4a').wall, game_aisles: stock('games', '8a6a4a', 1.5).aisle, card_cases: stock('cards', '8a6a4a', 2.5).glass,
  gadget_walls: stock('devices', 'dcc8a8').wall, gadget_cabs: stock('devices', 'dcc8a8', 3).cab, gadget_tables: stock('devices', 'dcc8a8').table,
  gadget_cases: stock('devices', 'dcc8a8', 2.5).glass, screen_walls: drawn('devices', '3a3e46')('run', 'screens', 60, 4),
  pawn_till: stock('devices', '3a3a3e').till, pawn_wing: stock('jewelry', '3a3a3e').wing, pawn_cabs: stock('devices', '3a3a3e', 2).cab,
  pawn_cases: stock('devices', '3a3a3e', 1.5).glass, pawn_guitars: drawn('gear', '5a5048')('run', 'guitars', 50, 3),
  jewel_till: stock('jewelry', '34363c').till, jewel_wing: stock('jewelry', '34363c').wing, jewel_back: stock('jewelry', '34363c').cabBack,
  jewel_cabs: stock('jewelry', '34363c', 1.3).cab, jewel_cases: stock('jewelry', '34363c').twin,
  coin_till: stock('coins', '34363c').till, coin_cabs: stock('coins', '34363c').cab, coin_cases: stock('coins', '34363c').glass,
  frame_walls: drawn('frames', 'e4e0d8')('run', 'framewall', 12, 12), frame_cases: stock('frames', 'e4e0d8', 1.5).glass,
  smoke_till: stock('pipes', '2a2830').till, smoke_wing: stock('pipes', '2a2830').wing, smoke_back: stock('pipes', '2a2830').cabBack,
  smoke_cabs: stock('pipes', '2a2830').cab, smoke_cases: stock('pipes', '2a2830', 1.3).glass, smoke_tables: stock('pipes', '2a2830', 2.5).table,
  cigar_till: stock('tobacco', '5a3c2a').till, cigar_walls: stock('tobacco', '5a3c2a').wall, cigar_cases: stock('tobacco', '5a3c2a', 1.3).glass,
  rug_racks: drawn('crafts', '5a3a26')('run', 'rugrack', 12, 16), rug_piles: drawn('crafts', '5a3a26')('floor', 'rugpile', 15, 18),
  drape_walls: drawn('cloth', '6a5040')('run', 'curtains', 12, 14), drape_bays: drawn('cloth', '6a5040')('floor', 'drapebay', 30, 8), cloth_tables: stock('cloth', '6a5040', 3).table,
  board_walls: drawn('crafts', '6a5a4a')('run', 'boards', 12, 18), sample_stands: drawn('crafts', '6a5a4a')('floor', 'samples', 24, 12),
  panes: drawn('crafts', '6a6e74')('floor', 'panes', 30, 8),
  yarn_walls: stock('yarn', 'a87c50').wall, yarn_tables: stock('yarn', 'a87c50').table, yarn_aisles: stock('yarn', 'a87c50', 4).aisle,
  beauty_walls: stock('beauty', 'f0e6ea').wall, beauty_aisles: stock('beauty', 'f0e6ea').aisle, beauty_cases: stock('beauty', 'f0e6ea', 3).glass,
  gift_walls: stock('crafts', 'a87c50', 1.2).wall, gift_tables: stock('crafts', 'a87c50').table, gift_aisles: stock('crafts', 'a87c50', 3).aisle, gift_cases: stock('crafts', 'a87c50', 4).glass,
  candle_walls: stock('candles', 'a87c50').wall, candle_tables: stock('candles', 'a87c50').table,
  paint_walls: stock('paint', 'd8d6d0').wall, paint_aisles: stock('paint', 'd8d6d0').aisle, paint_tables: stock('paint', 'd8d6d0', 4).table,
  chip_walls: drawn('paint', 'd8d6d0')('run', 'chips', 40, 6), chip_back: drawn('paint', 'd8d6d0')('back', 'chips'),
  vacuums: drawn('machines', '9a9ea4')('floor', 'vacuums', 30, 8), machine_walls: stock('machines', '9a9ea4', 1.5).wall, machine_tables: stock('machines', '9a9ea4', 2.5).table,
  plotters: drawn('cartons', '8a9098')('run', 'plotter', 40, 4),
  part_walls: stock('cartons', '70767e').wall, part_aisles: stock('cartons', '70767e').aisle, part_bins: drawn('cartons', '70767e')('run', 'bins', 40, 6),
  key_walls: drawn('cartons', '6a6e74')('run', 'keywall', 14, 8), key_cases: stock('cartons', '6a6e74', 2).glass,
  sconce_walls: drawn('cartons', '4a4640')('run', 'sconces', 10, 24), lamp_tables: drawn('cartons', '4a4640')('floor', 'lamps', 20, 18),

  quiet_bar: F('line', 'bar_counter', '^counter com_bar_counter'),
  tap_wall: F('back', 'custom', 'local_tap_wall com_back_bar'),
  kegs: F('wall', 'crates', '^kegs prop_sl_kegs'),
  barrels: F('run', 'crates', '^barrel', { per: 80, most: 4 }),
  jukebox: F('wall', 'arcade', '^jukebox'),
  dj: F('wall', 'custom', 'com_dj_booth', { group: 'dj' }),
  stage: F('wall', 'stage', 'util_stage_platform', { group: 'stage' }),
  pool: F('floor', 'pool_table', 'com_pool_table', { per: 160, most: 2 }),
  foosball: F('floor', 'custom', 'com_foosball', { per: 400, most: 1 }),
  darts: F('hang', 'custom', 'com_dartboard'),
  sideboard: F('wall', 'cabinet', 'sc_era1920_sideboard home_tv_stand', { on: `home_table_lamp ${clutter('bar_wine')}` }),
  piano: F('wall', 'piano', 'acad_piano_upright'),
  club_seats: F('floor', 'coffee_table', '^bistro', { group: 'snug', per: 60, most: 4 }),
  snug: F('floor', 'coffee_table', '^bistro', { group: 'snug', per: 200, most: 1 }),
  oak_case: F('wall', 'display_case', 'sc_era1920_trophy_case acad_trophy_case'),
  old_chairs: F('run', 'armchair', 'sc_era1920_morris_chair|home_armchair sc_era1960_accent_chair|hd_var_home_armchair_a', { per: 80, most: 4 }),
  old_desks: F('run', 'desk', 'sc_era1920_desk_oak|home_dresser', { per: 120, most: 2 }),

  stations: F('run', 'salon_chair', 'com_salon_chair', { group: 'station', per: 11, most: 16 }),
  wash: built('run', 'basin', 40, 4),
  dryers: built('run', 'dryer', 60, 3),
  manicures: built('floor', 'manicure', 11, 14, 'manicure'),
  polish: built('run', 'polish', 50, 3),
  spa_bays: built('floor', 'spa_bed', 45, 4, 'spa'),
  towels: built('wall', 'towels'),
  pedicures: F('run', 'armchair', 'home_armchair', { group: 'pedicure', per: 18, most: 8 }),
  treatments: built('run', 'spa_bed', 14, 10, 'spa'),
  ink_beds: F('floor', 'custom', 'com_massage_table', { group: 'treatment', per: 18, most: 8 }),
  products: stock('beauty', 'c8a074', 6).wall,
  waiting: F('wall', 'sofa', 'home_loveseat home_sofa'),
  lounge: F('floor', 'sofa', 'home_sofa acad_sofa_lounge', { group: 'lounge', per: 120, most: 2 }),
  leather: F('floor', 'sofa', 'sc_era1920_chesterfield_sofa home_sofa_leather', { group: 'lounge', per: 120, most: 2 }),
} satisfies Record<string, Fitting>;

export type Fit = keyof typeof FITTINGS;

export const BANS = {
  salad: /salad_bar|buffet/,
  canteen: /serving_line|serving_counter|tray_return|poke_counter|servery/,
  soda: /drink_dispenser|beverage_station/,
  vending: /vending/,
  coffee: /espresso|coffee_bar|coffee_maker|art_cafe_(latte|coffee_hills|caffe)/,
  pastry: /pastry|clutter_cafe_(latte|takeaway)/,
  condiments: /clutter_cafe_condiments/,
  alcohol: /back_bar|bar_counter|beer_taps|tap_wall|clutter_bar|sl_kegs/,
  beer: /beer_taps|tap_wall|bar_counter_long|clutter_bar_(pints|bottles)|sl_kegs|\^(kegs|barrel)|art_bar_hops/,
  games: /pool_table|arcade|\^jukebox|foosball|dartboard|ping_pong/,
  groceries: /shelf_gondola|shelf_wall|gondola|produce|shopping_cart|clutter_kitchen_pantry/,
  produce: /produce|clutter_kitchen_fruit/,
  cold: /cooler|fridge|freezer/,
  belt: /checkout_counter|self_checkout/,
  clothes: /clothing_rack|coat_rack|mannequin|com_display_table|folded_shirts/,
  home: /\bbed\b|home_bed|sc_\w+_bed|chest_drawers|nightstand|dresser|wardrobe|bathtub|shower|toilet/,
  office: /whiteboard|filing_cabinet|cubicle|desk_office|chair_task|printer_mfp/,
  storage: /storage_cabinet|storage_shelf|util_pallet|workbench|tool_cabinet/,
  kitchen: /\bstove\b|range_commercial|prep_table|kitchen_sink|back_counter/,
  food: /counter_service|menu_board|pastry|espresso|serving_line|salad_bar|art_cafe_(latte|coffee_hills|caffe)/,
  care: /salon_chair|massage_table|exam_table|hospital_bed/,
  styling: /salon_chair|mirror_restroom/,
  booths: /booth/,
  specialty: /froyo_wall|boba_counter|sushi_bar|hotpot_table|pizza_oven/,
  museum: /vitrine|trophy_case/,
  gym: /treadmill|exercise_bike|dumbbell|squat_rack|elliptical/,
} as const;
export type Ban = keyof typeof BANS;

export interface Seats {
  chairs: string; two: string; four?: string; booth?: string; long?: string;
  on?: string;
  meal?: Meal;
  per: number;
  busy: number;
}

export type Trade = 'food' | 'drink' | 'shop' | 'care';
export interface Row {
  type: string;
  trade: Trade;
  is: RegExp;
  need: Fit[];
  more?: Fit[];
  ban: Ban[];
  serve?: 'counter' | 'host';
  seats?: Seats;
  art?: string;
}

const TWO = 'com_table_two_top', ROUND = 'com_table_bistro_round', FOUR = 'com_table_four_top';
const seat = (chairs: string, two: string, on: string, more: Partial<Seats> = {}): Seats => ({ chairs, two, four: FOUR, on: on ? clutter(on) : undefined, per: 8, busy: 0.3, ...more });
const CAFE = seat('com_chair_bistro hd_var_com_chair_bistro_a hd_var_com_chair_bistro_b', `${ROUND} hd_var_com_table_bistro_round_a`, 'cafe_latte cafe_takeaway', { per: 9 });
const SWEET = seat('hd_var_com_chair_shell_a hd_var_com_chair_shell_b com_chair_shell', `${ROUND} hd_var_com_table_bistro_round_b`, '', { per: 10, four: undefined });
const QUICK = seat('com_chair_metal_cafe hd_var_com_chair_metal_cafe_a hd_var_com_chair_metal_cafe_b', `${TWO} hd_var_com_table_two_top_a`, 'cafe_condiments', { booth: 'com_booth_double hd_var_com_booth_double_b' });
const DINE = seat('com_chair_wood_slat com_chair_bistro hd_var_com_chair_bistro_a', `${TWO} hd_var_com_table_two_top_b`, '', { meal: 'plain', booth: 'com_booth_restaurant hd_var_com_booth_double_a' });
const EAST = seat('uiuc_intermezzo_chair com_chair_wood_slat', 'uiuc_intermezzo_table com_table_two_top', '', { meal: 'bowls', booth: 'com_booth_restaurant' });
const FINE = seat('sc_era1920_dining_chair_mission|com_chair_wood_slat', ROUND, '', { meal: 'fine', per: 9, four: 'sc_era1920_pedestal_table com_table_four_top', booth: 'hd_var_com_booth_double_a com_booth_restaurant' });
const PUB = seat('com_stool_bar', 'com_table_high hd_var_com_table_high_a hd_var_com_table_high_b', 'bar_pints bar_bottles', { per: 13, four: undefined, booth: 'com_booth_double hd_var_com_booth_double_b' });
const LOUNGE = seat('com_chair_bistro', ROUND, 'bar_wine', { per: 13, four: undefined });

const EAT: Ban[] = ['salad', 'vending', 'groceries', 'clothes', 'home', 'office', 'storage', 'care', 'museum', 'gym', 'belt'];
const SOFT: Ban[] = [...EAT, 'alcohol', 'games', 'canteen', 'soda', 'condiments'];
const TABLE: Ban[] = [...EAT, 'canteen', 'soda', 'coffee', 'pastry', 'games'];
const BAR: Ban[] = [...TABLE, 'condiments'];
const SELL: Ban[] = ['salad', 'canteen', 'soda', 'vending', 'food', 'coffee', 'pastry', 'condiments', 'alcohol', 'games', 'home', 'care', 'gym', 'specialty', 'booths', 'kitchen'];
const GOODS: Ban[] = [...SELL, 'groceries', 'cold', 'belt', 'office', 'storage'];
const CARE: Ban[] = [...GOODS, 'clothes', 'museum'];
const but = (l: Ban[], ...out: Ban[]) => l.filter((b) => !out.includes(b));

const food = (type: string, is: RegExp, serve: 'counter' | 'host', need: Fit[], more: Fit[], ban: Ban[], seats: Seats, art: string): Row => ({ type, trade: 'food', is, serve, need, more: serve === 'host' ? [...more, 'waiter'] : more, ban, seats, art });
const shop = (type: string, is: RegExp, need: Fit[], more: Fit[], ban: Ban[], art: string): Row => ({ type, trade: 'shop', is, need, more, ban, art });
const drink = (type: string, is: RegExp, need: Fit[], more: Fit[], ban: Ban[], seats: Seats, art: string): Row => ({ type, trade: 'drink', is, serve: 'counter', need, more, ban, seats, art });
const care = (type: string, is: RegExp, need: Fit[], more: Fit[], ban: Ban[], art: string): Row => ({ type, trade: 'care', is, need, more, ban, art });

const EAST_ART = 'academic_ink_mountains home_cranes', WARM_ART = 'home_cove cafe_citrus academic_ember_abstract', TABLE_ART = 'cafe_still_life bar_farm_sunset home_lake_dusk';

export const TABLE_OF_TRADES: Row[] = [
  food('frozen yogurt', /froyo|frozen yog|soft.?serve/, 'counter', ['froyo_wall', 'order', 'cups', 'menu'], ['freezer'], [...SOFT, 'coffee', 'pastry'], SWEET, 'cafe_berries home_blush_abstract cafe_tulips'),
  food('ice cream', /ice.?cream|gelat|custard|creamery|sorbet/, 'counter', ['dip_case', 'order', 'cups', 'menu'], ['freezer'], [...SOFT, 'coffee', 'pastry'], SWEET, 'cafe_berries home_blush_abstract'),
  food('bubble tea', /boba|bubble tea|milk tea|tea ?(house|shop|bar)|matcha bar/, 'counter', ['boba_counter', 'menu'], ['galley'], [...SOFT, 'coffee'], SWEET, 'home_cranes cafe_tulips academic_ink_mountains'),
  food('juice bar', /juice|smoothie|nutrition|acai/, 'counter', ['order', 'cups', 'fridge', 'menu'], ['market_stand'], [...but(SOFT, 'groceries'), 'coffee', 'pastry'], SWEET, 'cafe_citrus cafe_berries'),
  food('bakery', /baker|patiss|donut|doughnut|pastr|cupcake|bagel|cookie|cake shop|chocolat|crepe/, 'counter', ['pastry_row', 'order', 'menu'], ['espresso', 'galley', 'bread'], SOFT, { ...CAFE, on: clutter('cafe_pastry_board cafe_latte'), per: 9 }, 'cafe_latte cafe_sidewalk cafe_berries'),
  food('sweets', /candy|popcorn|confection|sweets|dessert/, 'counter', ['pastry_case', 'order', 'menu'], ['few_shelves'], but(SOFT, 'groceries'), { ...SWEET, per: 12 }, 'cafe_berries cafe_citrus'),
  food('book cafe', /book ?(store|shop).*caf|caf.*book/, 'counter', ['order', 'espresso', 'pastry_case', 'few_books'], ['lounge', 'menu'], SOFT, CAFE, 'cafe_latte cafe_sidewalk'),
  food('coffee shop', /coffee|espresso|roast|caffe/, 'counter', ['order', 'espresso', 'pastry_case', 'menu'], ['galley', 'coffee_bar', 'lounge'], SOFT, CAFE, 'cafe_latte cafe_coffee_hills cafe_caffe cafe_sidewalk'),

  food('hot pot', /hot ?pot|shabu|malatang|korean (bbq|barbecue)/, 'host', ['host'], [], [...TABLE, 'booths', 'condiments'], seat('com_chair_wood_slat', 'local_hotpot_table', '', { four: 'local_hotpot_table', per: 9 }), EAST_ART),
  food('sushi', /sushi|omakase|izakaya/, 'host', ['sushi_bar', 'galley'], ['host'], [...TABLE, 'condiments'], { ...EAST, meal: 'sushi', booth: undefined }, EAST_ART),
  food('salad and bowls', /salad|grain bowl|poke|poké|acai bowl|bowl/, 'counter', ['assembly_line', 'order', 'menu'], ['fridge', 'galley', 'kiosk'], [...but(EAT, 'salad'), 'alcohol', 'coffee', 'pastry', 'games'], { ...QUICK, chairs: 'com_chair_shell', on: undefined, meal: 'salad', booth: undefined }, 'cafe_citrus home_monstera'),
  food('buffet', /buffet|all.you.can.eat/, 'host', ['salad_bar', 'host'], [], but(TABLE, 'salad', 'canteen'), DINE, TABLE_ART),
  food('pizzeria', /pizz/, 'host', ['pizza_oven', 'host'], ['prep'], TABLE, { ...DINE, meal: undefined, on: clutter('dorm_pizza bar_wine') }, 'home_cove cafe_still_life'),
  food('deli', /\bdeli\b|delicatessen|sandwich|grinder|\bsubs?\b/, 'counter', ['hot_line', 'order', 'menu'], ['fridge', 'few_shelves', 'pastry_case'], [...but(EAT, 'groceries'), 'alcohol', 'games', 'coffee'], QUICK, 'cafe_citrus cafe_sidewalk'),
  food('diner', /\bdiner\b|breakfast|brunch|pancake/, 'host', ['host', 'order'], ['espresso', 'pastry_case'], [...but(TABLE, 'coffee', 'pastry'), 'alcohol'], { ...DINE, chairs: 'sc_era1960_dinette_chair|com_chair_wood_slat', four: 'sc_era1960_dinette_table com_table_four_top', booth: 'com_booth_double' }, 'cafe_sidewalk bar_farm_sunset'),
  food('steakhouse', /steak|chophouse|fine dining|french|upscale|supper club/, 'host', ['host', 'quiet_bar', 'back_bar'], ['sideboard', 'fireplace'], [...TABLE, 'condiments', 'beer'], FINE, 'bar_tall_ships cafe_still_life'),
  food('pub grub', /tavern|\bpub\b|gastropub|bar,? (and |& )?grill|sports bar/, 'host', ['bar', 'back_bar', 'host'], ['screens'], TABLE, { ...DINE, meal: undefined, on: clutter('bar_pints cafe_condiments') }, 'bar_hops bar_tall_ships bar_farm_sunset'),
  food('barbecue', /(?<!chinese |skewer |cantonese )\b(barbecue|bbq|bar-b-que|smokehouse)\b/, 'host', ['host'], [], TABLE, { ...DINE, long: 'sc_era1920_dining_table_long com_table_communal' }, 'bar_farm_sunset home_canyon'),
  food('east asian', /chinese|sichuan|szechuan|canton|dim sum|korean|japan|ramen|noodle|dumpling|wonton|wok|taiwan|asian/, 'host', ['host'], [], [...TABLE, 'condiments'], EAST, EAST_ART),
  food('southeast asian', /thai|vietnam|\bpho\b|\blao\b|filipino|indonesia|malay/, 'host', ['host'], [], [...TABLE, 'condiments'], { ...EAST, chairs: 'com_chair_bistro' }, 'home_monstera academic_ink_mountains'),
  food('south asian', /india|tandoor|curry|nepal|himalay|pakistan|bengal/, 'host', ['host'], [], [...TABLE, 'condiments'], { ...DINE, meal: 'curry' }, 'academic_ember_abstract home_bouquet'),
  food('latin', /mexic|taco|burrito|tex-mex|latin|peru|salvador|ecuador|cuba|brazil|argentin|caribb|colomb/, 'host', ['host'], [], TABLE, { ...DINE, meal: 'tacos' }, WARM_ART),
  food('mediterranean', /mediterr|middle east|greek|leban|turk|shawarma|falafel|kebab|halal|persian|morocc|afghan/, 'host', ['host'], [], [...TABLE, 'condiments'], { ...DINE, meal: 'mezze' }, 'home_cove cafe_citrus'),
  food('italian', /ital|trattoria|osteria|pasta/, 'host', ['host'], [], [...TABLE, 'condiments'], DINE, 'home_cove cafe_still_life'),
  food('african', /ethiop|africa|zambia|nigeria|ghana|somali/, 'host', ['host'], [], [...TABLE, 'condiments'], { ...DINE, meal: 'curry' }, 'academic_ember_abstract bar_farm_sunset'),
  food('burgers and chicken', /burger|fried chicken|chicken|wings|hot dog|fast food|fried/, 'counter', ['order', 'galley', 'menu'], ['range', 'drinks', 'kiosk'], [...EAT, 'coffee', 'pastry', 'alcohol', 'games'], QUICK, 'bar_night_street home_good_company'),

  drink('nightclub', /night ?club|dance club|\bvip\b|disco/, ['bar', 'back_bar', 'dj'], ['neon'], BAR, { ...PUB, per: 30, busy: 0.4, on: clutter('bar_wine'), booth: undefined }, 'bar_night_street'),
  drink('wine bar', /wine|enoteca/, ['quiet_bar', 'back_bar'], ['cellar', 'club_seats', 'sideboard'], [...BAR, 'beer'], { ...LOUNGE, long: 'sc_era1920_dining_table_long com_table_communal' }, 'home_cove cafe_still_life'),
  drink('cocktail bar', /cocktail|speakeasy|martini/, ['quiet_bar', 'back_bar'], ['club_seats', 'piano', 'jukebox'], [...BAR, 'beer'], { ...LOUNGE, booth: 'hd_var_com_booth_double_a' }, 'bar_jazz_stage bar_night_street'),
  drink('restaurant bar', /restaurant bar/, ['quiet_bar', 'back_bar'], ['snug'], [...BAR, 'beer'], { ...LOUNGE, booth: 'com_booth_restaurant' }, TABLE_ART),
  drink('taproom', /brew|tap ?room|craft beer|beer bar/, ['bar', 'tap_wall'], ['kegs', 'barrels'], BAR, { ...PUB, two: '^barrel_table', long: 'sc_era1920_dining_table_long com_table_communal', booth: undefined, per: 16 }, 'bar_hops bar_farm_sunset'),
  drink('sports bar', /sports/, ['bar', 'tap_wall', 'screens'], ['pool', 'darts'], but(BAR, 'games'), PUB, 'bar_hops'),
  drink('music bar', /music|jazz|concert/, ['bar', 'back_bar', 'stage'], ['neon'], BAR, { ...PUB, per: 16, booth: undefined }, 'bar_live_music bar_jazz_stage bar_psych_sun'),
  drink('gaming lounge', /gaming|arcade/, ['bar', 'back_bar', 'arcades'], ['pool', 'neon', 'screens'], but(BAR, 'games'), { ...PUB, per: 14, booth: undefined }, 'bar_night_street'),
  drink('tavern', /./, ['bar', 'back_bar'], ['pool', 'darts', 'neon', 'screens', 'jukebox', 'foosball'], but(BAR, 'games'), PUB, 'bar_hops bar_tall_ships bar_farm_sunset'),

  shop('butcher', /butcher|meat/, ['deli_rows', 'till', 'chillers'], ['deli', 'freezers', 'butcher_block', 'few_shelves', 'few_aisles', 'menu'], [...but(SELL, 'food'), 'produce', 'clothes', 'museum', 'belt'], ''),
  shop('liquor store', /liquor|spirits|bottle shop|wine shop|wine store/, ['wine_aisles', 'till', 'coolers'], ['wine_walls', 'wine_back', 'beer_cases'], [...but(SELL, 'alcohol'), 'produce', 'clothes', 'museum', 'office'], 'bar_hops'),
  shop('convenience store', /^(?!.*smoke).*(micro.?market|pantry|sundry|sundries|snack|convenience|corner store|minimart|mini.?mart|gas station|bodega)/, ['coolers', 'till', 'shelves'], ['aisles', 'coffee_bar', 'atm', 'freezer'], [...but(SELL, 'coffee', 'food'), 'clothes', 'museum', 'office', 'produce'], ''),
  shop('refillery', /refill|zero-waste|bulk food/, ['dispensers', 'till', 'jar_tables'], ['jar_walls'], [...GOODS, 'clothes', 'museum'], 'home_monstera'),
  shop('coffee and tea merchant', /roaster|tea and coffee|tea shop/, ['dispensers', 'till', 'jar_tables'], ['sacks', 'tea_bar', 'jar_walls'], [...but(GOODS, 'coffee'), 'clothes', 'museum'], 'cafe_coffee_hills'),
  shop('specialty food', /olive oil|spice|gourmet|cheese/, ['jar_walls', 'till', 'jar_tables'], ['tea_bar'], [...but(GOODS, 'groceries', 'coffee'), 'produce', 'clothes', 'museum'], 'cafe_still_life cafe_citrus'),
  shop('international grocery', /(asia|india|international|latin|mexic|africa|middle east|korean|chinese|ethnic|halal).*(grocer|market|food)/, ['aisles', 'checkout', 'produce', 'sacks'], ['chiller', 'shelves', 'freezers', 'coolers', 'carts'], [...SELL, 'clothes', 'museum', 'office'], ''),
  shop('grocery', /grocer|supermarket|market|foods?\b/, ['aisles', 'checkout', 'produce', 'chiller'], ['shelves', 'coolers', 'freezers', 'carts', 'self_checkout'], [...SELL, 'clothes', 'museum', 'office'], ''),
  shop('pharmacy', /pharmac|drug ?store|chemist/, ['remedy_aisles', 'till', 'remedy_walls'], ['fridge'], [...SELL, 'produce', 'clothes', 'museum', 'office'], ''),

  shop('skate shop', /skate/, ['deck_walls', 'till', 'boards'], ['rack_walls', 'folded', 'scooters', 'posters'], GOODS, 'bar_psych_sun bar_night_street'),
  shop('bike shop', /\bbike|bicycle|cycl/, ['bikes', 'till', 'bike_stand'], ['gear_walls', 'tools'], but(GOODS, 'storage'), 'home_canyon home_lake_dusk'),
  shop('fitness store', /fitness|sporting|exercise/, ['fitness', 'till'], ['weights', 'few_racks'], but(GOODS, 'gym'), 'home_canyon'),
  shop('thrift store', /thrift|second.?hand|resale/, ['racks', 'till', 'dressers'], ['few_books', 'living', 'folded', 'mirror'], [...but(GOODS, 'home'), 'museum'], 'home_bouquet bar_farm_sunset'),
  shop('hat shop', /\bhats?\b|hat shop|milliner/, ['hat_walls', 'till', 'hat_tables'], ['few_racks', 'cloth_walls', 'mirror'], [...GOODS, 'museum'], ''),
  shop('clothing store', /cloth|apparel|fashion|boutique|menswear|womenswear|uniform|shoe|sneaker|merch|t-shirt|vintage wear|bridal|tailor/, ['racks', 'till', 'folded', 'mannequins'], ['rack_walls', 'cloth_walls', 'mirror'], [...GOODS, 'museum'], 'home_blush_abstract bar_night_street'),
  shop('campus bookstore', /(university|campus|college) book/, ['stacks', 'checkout', 'bookcases'], ['few_racks', 'folded', 'mannequins', 'book_table'], [...but(GOODS, 'belt'), 'museum'], ''),
  shop('comic shop', /comic/, ['comic_walls', 'till', 'comic_aisles'], ['card_cases', 'toys', 'posters'], [...GOODS, 'clothes', 'museum'], ''),
  shop('bookstore', /book/, ['bookcases', 'till', 'book_table'], ['stacks', 'book_cart', 'lounge'], [...GOODS, 'clothes', 'museum'], 'cafe_sidewalk academic_colonnade'),
  shop('record store', /record|vinyl|\bcd\b/, ['record_bins', 'till', 'sleeve_walls'], ['speakers', 'posters'], GOODS, 'bar_live_music bar_psych_sun bar_jazz_stage'),
  shop('music store', /music|guitar|instrument|piano/, ['guitar_walls', 'till', 'keyboards'], ['amps', 'drums', 'piano', 'speakers', 'mixer'], [...GOODS, 'clothes', 'museum'], 'bar_jazz_stage bar_live_music'),
  shop('video game store', /video game|arcade/, ['arcades', 'till', 'consoles'], ['gadget_walls', 'gadget_cases', 'posters'], [...but(GOODS, 'games'), 'clothes'], 'academic_nebula bar_psych_sun'),
  shop('game store', /game|hobby|toy|trading card|collectible/, ['game_walls', 'till', 'game_tables'], ['game_aisles', 'card_cases', 'toys'], [...GOODS, 'clothes'], 'academic_nebula academic_star_chart'),
  shop('electronics store', /electronic|phone|computer|wireless|mobile/, ['gadget_tables', 'till', 'gadget_walls'], ['screen_walls', 'gadget_cabs', 'gadget_cases'], [...GOODS, 'clothes'], ''),
  shop('pawn shop', /pawn/, ['pawn_cases', 'pawn_till', 'pawn_cabs'], ['pawn_wing', 'screen_walls', 'pawn_guitars', 'amps', 'tools'], [...but(GOODS, 'storage'), 'clothes'], ''),
  shop('coin dealer', /\bcoins?\b|bullion|stamp/, ['coin_cases', 'coin_till', 'coin_cabs'], ['consult'], [...GOODS, 'clothes'], 'academic_colonnade'),
  shop('optician', /optic|eyewear|eyeglass/, ['frame_walls', 'till', 'frame_cases'], ['consult', 'mirror'], [...GOODS, 'clothes'], ''),
  shop('jeweler', /jewel|watch|gold|diamond/, ['jewel_cases', 'jewel_till', 'jewel_cabs'], ['jewel_wing', 'jewel_back', 'mirror'], [...GOODS, 'clothes'], 'home_blush_abstract academic_colonnade'),
  shop('tobacconist', /tobacconist|cigar|pipe shop/, ['cigar_walls', 'cigar_till', 'cigar_cases'], ['club_seats', 'sideboard'], [...GOODS, 'clothes'], 'bar_tall_ships'),
  shop('smoke shop', /smoke|vape|tobacc|cigar|dispensar|cannabis|head shop/, ['smoke_cabs', 'smoke_till', 'smoke_cases'], ['smoke_wing', 'smoke_back', 'smoke_tables', 'neon', 'leather'], [...but(GOODS, 'groceries'), 'produce', 'clothes'], 'bar_psych_sun bar_tiger'),
  shop('florist', /florist|flower/, ['flowers', 'till', 'flower_walls'], ['pots', 'greenery'], [...GOODS, 'clothes', 'museum'], 'home_bouquet cafe_tulips academic_coneflowers'),
  shop('plant shop', /plant|garden|nursery/, ['grow', 'till', 'greenery'], ['pots'], [...GOODS, 'clothes', 'museum'], 'home_monstera academic_coneflowers'),
  shop('mattress store', /mattress/, ['mattresses', 'till'], ['dressers', 'lamps'], [...but(GOODS, 'home'), 'clothes', 'museum'], 'home_lake_dusk'),
  shop('salvage', /salvage|reclaim|architectural (antique|artifact)/, ['door_racks', 'till', 'sashes', 'mantels'], ['doors', 'columns', 'lumber', 'radiators', 'tubs', 'bricks', 'pews', 'urns', 'old_crates', 'bust', 'workbench'], [...but(GOODS, 'home', 'storage'), 'clothes'], ''),
  shop('antique shop', /antique|vintage|consign/, ['living', 'till', 'dressers'], ['decor', 'few_books', 'rocker', 'old_chairs', 'old_desks', 'oak_case', 'bust', 'fireplace', 'lamps', 'mirror'], [...but(GOODS, 'home'), 'clothes'], 'bar_tall_ships cafe_still_life academic_river_valley'),
  shop('furniture store', /furni/, ['living', 'till', 'beds'], ['dining_sets', 'dressers', 'lamps'], [...but(GOODS, 'home'), 'clothes', 'museum'], 'home_lake_dusk home_monstera'),
  shop('rug store', /\brugs?\b|carpet/, ['rug_racks', 'till', 'rug_piles'], ['rugs', 'consult'], [...GOODS, 'clothes', 'museum'], 'home_cove'),
  shop('window treatments', /drape|curtain|blind|window treat/, ['drape_walls', 'till', 'drape_bays'], ['cloth_tables', 'lounge', 'consult', 'lamps'], [...GOODS, 'clothes', 'museum'], ''),
  shop('interiors showroom', /flooring|interior|tile|kitchen and bath/, ['board_walls', 'till', 'sample_stands'], ['rug_piles', 'lounge', 'consult'], [...GOODS, 'clothes', 'museum'], 'academic_colonnade'),
  shop('yarn and crafts', /yarn|knit|fabric|quilt|craft|(?<!vacuum and )sewing/, ['yarn_walls', 'till', 'yarn_tables'], ['yarn_aisles', 'crafts', 'lounge'], [...GOODS, 'museum'], 'home_bouquet academic_coneflowers'),
  shop('art supply', /art suppl|framing|gallery/, ['easels', 'till', 'samples'], ['drafting'], [...GOODS, 'clothes'], 'home_cove academic_ember_abstract home_cranes'),
  shop('metaphysical', /metaphys|occult|crystal|new age/, ['candle_walls', 'till', 'crystals'], ['candle_tables', 'few_books', 'bust', 'lamps'], [...GOODS, 'clothes'], 'academic_star_chart academic_nebula'),
  shop('beauty supply', /beauty|cosmetic|wig|perfume/, ['beauty_walls', 'till', 'beauty_aisles'], ['beauty_cases', 'mirror', 'mannequins'], [...but(GOODS, 'groceries'), 'produce'], 'home_blush_abstract'),
  shop('candle shop', /candle/, ['candle_walls', 'till', 'candle_tables'], ['gift_cases', 'lamps'], [...GOODS, 'clothes'], 'home_bouquet'),
  shop('bazaar', /baza+r|morocc|fair trade|world market/, ['lanterns', 'till', 'gift_walls'], ['gift_tables', 'few_rugs', 'rug_pile', 'gift_cases'], [...GOODS, 'clothes'], ''),
  shop('gift shop', /gift|glasswork|art glass|glass studio|pottery|housewares|novelty|souvenir|decor|handmade/, ['gift_walls', 'till', 'gift_tables'], ['gift_aisles', 'gift_cases', 'few_books', 'lamps'], [...GOODS, 'clothes'], 'home_bouquet home_monstera cafe_tulips'),
  shop('paint store', /paint/, ['paint_walls', 'till', 'chip_walls'], ['chip_back', 'paint_aisles', 'paint_tables'], [...but(GOODS, 'storage'), 'clothes', 'museum'], ''),
  shop('appliance store', /appliance|vacuum/, ['vacuums', 'till', 'machine_walls'], ['machine_tables', 'appliances', 'workbench'], [...but(GOODS, 'storage'), 'clothes', 'museum'], ''),
  shop('print shop', /print|copy|sign shop|engineer/, ['printers', 'till', 'plotters'], ['part_bins', 'part_aisles', 'drafting'], [...but(GOODS, 'office', 'storage'), 'clothes', 'museum'], 'academic_colonnade'),
  shop('photo studio', /photo|camera/, ['camera', 'till'], ['few_cases'], [...GOODS, 'clothes'], 'home_lake_dusk bar_night_street'),
  shop('lighting showroom', /lighting|chandelier/, ['sconce_walls', 'till', 'lamp_tables'], ['part_aisles', 'lamps', 'dining_sets'], [...GOODS, 'clothes', 'museum'], ''),
  shop('glazing showroom', /glazing|glass (shop|contractor|company)/, ['panes', 'till', 'board_walls'], ['sample_stands', 'consult'], [...GOODS, 'clothes', 'museum'], ''),
  shop('locksmith', /locksmith/, ['key_walls', 'till', 'key_cases'], ['part_walls', 'workbench'], [...but(GOODS, 'storage'), 'clothes', 'museum'], ''),
  shop('electrical supply', /electric/, ['part_walls', 'till', 'part_aisles'], ['panels', 'lamps', 'pallets'], [...but(GOODS, 'storage'), 'clothes', 'museum'], ''),
  shop('medical supply', /medical|surgical|mobility/, ['remedy_walls', 'till', 'remedy_aisles'], ['medical', 'exam'], [...but(GOODS, 'care'), 'clothes', 'museum', 'styling'], ''),
  shop('hardware and supply', /hardware|small engine|supply|supplies|lumber|plumb|auto parts|tool/, ['part_walls', 'till', 'part_aisles'], ['part_bins', 'benches', 'tools', 'pallets', 'racking'], [...but(GOODS, 'storage'), 'clothes', 'museum'], ''),
  shop('pet shop', /\bpets?\b|aquarium/, ['tanks', 'till', 'tank_rows'], ['aisles', 'shelves', 'sacks'], [...but(GOODS, 'groceries'), 'produce', 'clothes', 'museum'], 'home_lake_dusk'),

  care('nail salon', /nail|manicure|pedicure/, ['manicures', 'reception', 'pedicures'], ['waiting', 'polish'], [...CARE, 'styling'], 'home_blush_abstract home_bouquet'),
  care('tattoo studio', /tattoo|piercing/, ['ink_beds', 'reception'], ['waiting', 'neon'], [...CARE, 'styling'], 'bar_tiger bar_psych_sun home_cranes academic_ember_abstract'),
  care('spa', /\bspa\b|massage|aesthetic|wellness|tanning|lash|wax|skin/, ['treatments', 'reception'], ['waiting', 'lounge', 'towels', 'products', 'lamps'], [...CARE, 'styling'], 'home_monstera academic_ink_mountains home_lake_dusk'),
  care('salon and spa', /^(?!.*(nail|barber|tattoo|tanning))(?=.*(hair|salon))(?=.*(\bspa\b|massage|facial))/, ['stations', 'reception', 'spa_bays'], ['wash', 'waiting', 'towels', 'products', 'lamps'], [...GOODS, 'clothes', 'museum'], 'home_monstera home_lake_dusk home_bouquet'),
  care('barbershop', /barber/, ['stations', 'reception'], ['wash', 'waiting', 'products', 'screens'], CARE, 'bar_jazz_stage bar_tall_ships'),
  care('hair salon', /./, ['stations', 'reception'], ['wash', 'waiting', 'dryers', 'products', 'lamps'], CARE, 'home_blush_abstract home_monstera home_bouquet'),

  food('cafe', /./, 'counter', ['order', 'espresso', 'pastry_case', 'menu'], ['galley', 'fridge', 'lounge'], SOFT, CAFE, 'cafe_latte cafe_citrus cafe_sidewalk'),
  food('quick service', /./, 'counter', ['order', 'galley', 'menu'], ['drinks', 'kiosk'], [...EAT, 'coffee', 'pastry', 'alcohol', 'games'], QUICK, 'cafe_citrus home_good_company'),
  food('restaurant', /./, 'host', ['host'], [], TABLE, DINE, TABLE_ART),
  shop('general store', /./, ['shelves', 'till', 'aisles'], [], [...but(GOODS, 'groceries'), 'produce', 'clothes'], ''),
];

export const rowNamed = (type: string) => TABLE_OF_TRADES.find((r) => r.type === type)!;
const fallback = (r: Row) => r.is.source === '.';

export function tradeOf(category: string, sub: string, name: string, layout = ''): Row | null {
  const cat = category.toLowerCase(), s = sub.toLowerCase(), n = name.toLowerCase(), lay = layout.toLowerCase();
  if (/dining_hall|food_hall/.test(lay) && cat !== 'cafe' || /cafeteria|dining hall|food hall/.test(s)) return null;
  const trade: Trade | null = /^(restaurant|fast_food|cafe|dessert|campus_dining)$/.test(cat) ? 'food' : cat === 'bar' ? 'drink' : cat === 'salon' ? 'care'
    : /^(store|grocery|convenience|liquor|pharmacy)$/.test(cat) ? 'shop' : null;
  if (!trade) {
    if (cat !== 'service') return null;
    return TABLE_OF_TRADES.find((r) => r.trade === 'shop' && !fallback(r) && /clothing|hardware|locksmith|print|photo|bike|electronics|glazing/.test(r.type) && r.is.test(s)) ?? null;
  }
  const rows = TABLE_OF_TRADES.filter((r) => r.trade === trade && !fallback(r));
  const find = (text: string) => (text ? rows.find((r) => r.is.test(text)) : undefined);
  if (/adult/.test(s)) return null;
  if (/adult/.test(s)) return null;
  if (cat === 'liquor') return rowNamed('liquor store');
  if (cat === 'pharmacy') return rowNamed('pharmacy');
  if (cat === 'convenience') return /liquor/.test(s) ? rowNamed('liquor store') : rowNamed('convenience store');
  if (cat === 'grocery') return /butcher|meat/.test(s) ? rowNamed('butcher') : rowNamed('international grocery').is.test(s) ? rowNamed('international grocery') : rowNamed('grocery');
  if (trade === 'care') return rowNamed('salon and spa').is.test(`${s} ${n}`) ? rowNamed('salon and spa') : /hair|full-service salon/.test(s) && !/barber/.test(s) ? rowNamed('hair salon') : find(s) ?? (s ? undefined : find(n)) ?? rowNamed('hair salon');
  if (trade === 'drink') return find(s) ?? find(n) ?? rowNamed('tavern');
  if (trade !== 'food') return find(s) ?? find(n) ?? rowNamed('general store');

  const quick = cat === 'fast_food' || /counter_service|fast_casual|drive/.test(lay) || /take.?out|carry.?out|counter|canteen/.test(s);
  let row = /^(specialty )?coffee and (patiss|bake)/.test(s) ? rowNamed('coffee shop') : /\bdeli\b/.test(s) ? rowNamed('deli') : find(s) ?? (cat === 'cafe' || cat === 'dessert' || !s || /^(restaurant|american)$/.test(s) ? find(n) : undefined);
  if (row && (cat === 'cafe' || cat === 'campus_dining') && row.serve === 'host' && lay !== 'sit_down') row = undefined;
  if (!row) return rowNamed(cat === 'dessert' ? 'sweets' : cat === 'cafe' || cat === 'campus_dining' ? 'cafe' : quick ? 'quick service' : 'restaurant');
  return quick && row.serve === 'host' && !/hot pot|sushi|buffet|steak|pub|diner/.test(row.type) ? overCounter(row) : row;
}

const countered = new Map<Row, Row>();
function overCounter(row: Row): Row {
  let c = countered.get(row);
  if (!c) {
    const line: Fit = /latin|mediterranean|south asian/.test(row.type) ? 'assembly_line' : 'order';
    const need: Fit[] = [...row.need.filter((f) => f !== 'host' && f !== 'pizza_oven'), ...(line === 'order' ? [line] : [line, 'order' as Fit]), 'menu'];
    c = { ...row, type: `${row.type} counter`, serve: 'counter', need, more: ['galley', 'fridge'], ban: but(row.ban, 'canteen'), seats: { ...row.seats!, chairs: QUICK.chairs, booth: undefined, per: 8 } };
    countered.set(row, c);
  }
  return c;
}

const own = (f: Fit) => (FITTINGS[f] as Fitting).ids.split(/[ |]/);
export function forbidden(row: Row, text: string): boolean {
  if (!row.ban.some((b) => BANS[b].test(text))) return false;
  const id = /(?:furn|prop|veh)_[a-z0-9_]+/.exec(text)?.[0].replace(/^furn_/, '');
  return !id || ![...row.need, ...(row.more ?? [])].some((f) => own(f).includes(id) || ((FITTINGS[f] as Fitting).on ?? '').split(' ').includes(id));
}
