import type { Business } from '../../../core/data.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import type { RoomPurpose } from './sense-purpose.ts';
import { careOf, goodsOf, tradeOf, type Trade as Goods } from './sense-trades.ts';
import type { BuildingType } from './sense-type.ts';
import type { DRESS } from './tpl-c-data.ts';
import type { Chart } from './tpl-c-draw.ts';

export type Trade = 'shop' | 'campus' | 'lab' | 'business' | 'clinic' | 'homes' | 'dorm' | 'hotel' | 'faith' | 'sport' | 'works' | 'civic';

export type Line =
  | 'plain' | 'bank' | 'finance' | 'law' | 'realty' | 'tech' | 'design' | 'media' | 'print' | 'books' | 'admin'
  | 'letters' | 'maths' | 'sky' | 'science' | 'life' | 'crops' | 'earth' | 'engineering' | 'mind' | 'school' | 'kids' | 'community'
  | 'music' | 'stage' | 'art' | 'museum'
  | 'care' | 'dental' | 'eyes' | 'therapy' | 'vet' | 'counsel' | 'beauty'
  | 'sport' | 'faith' | 'civic' | 'police' | 'fire' | 'post'
  | 'auto' | 'cars' | 'works' | 'stock' | 'plant' | 'build' | 'farm'
  | 'retail' | 'grocery' | 'clothes' | 'jewels' | 'games' | 'flowers' | 'hardware' | 'furnish' | 'food' | 'coffee' | 'bar';

type Set = 'leather' | 'modern' | 'warm' | 'clinic' | 'plain';
type DressName = keyof typeof DRESS;

export interface Kit {
  set?: Set;
  top?: string;
  wall?: string[];
  mid?: string[];
  hall?: string[];
  isle?: string[];
  counter?: string;
  art?: string;
  charts?: Chart[];
  board?: string;
  ink?: number;
  office?: DressName;
  lobby?: DressName;
}

const BOOKS = 'acad_bookshelf_office*2', CART = 'util_book_cart', FILES = 'acad_filing_cabinet_lateral+~office_binders';
const SHELF = 'util_storage_shelf', BOXES = '~shop_stock_boxes', TOOLS = 'util_tool_cabinet', BENCH = 'util_workbench';
const VITRINE = 'acad_vitrine_museum', TROPHY = 'acad_trophy_case', DRAFT = 'util_drafting_table@', PLANS = 'util_flat_file+~office_paperwork';
const CHEM = 'hd_var_acad_whiteboard_a', SUMS = 'acad_whiteboard', TALK = 'hd_var_acad_whiteboard_b';

export const KITS: Record<Line, Kit> = {
  plain: {},
  bank: { set: 'leather', wall: [FILES, 'acad_filing_cabinet_lateral*2'], hall: ['com_atm', 'com_atm'], counter: 'com_teller_counter', art: 'bar_tall_ships academic_river_valley academic_colonnade', charts: ['rates', 'growth'], board: '', ink: 0x1f3a5a, office: 'formal', lobby: 'bank' },
  finance: { set: 'leather', wall: [FILES, BOOKS], hall: [BOOKS], art: 'bar_tall_ships home_lake_dusk academic_colonnade', charts: ['growth', 'rates'], ink: 0x24483c, office: 'formal' },
  law: { set: 'leather', top: '~study_book_stack', wall: ['acad_bookshelf_office*3', BOOKS, FILES], mid: ['uiuc_shebik_reading_table@'], hall: [BOOKS, 'util_statue'], art: 'academic_river_valley bar_tall_ships academic_colonnade', charts: ['diploma', 'justice'], board: '', ink: 0x5a2626, office: 'formal', lobby: 'formal' },
  realty: { set: 'modern', wall: ['home_tv_stand+home_table_lamp'], hall: ['home_tv_stand+home_table_lamp'], art: 'academic_colonnade home_cove home_blush_abstract', charts: ['listings', 'floorplan'], board: '', ink: 0x34506a, office: 'deanOffice' },
  tech: { set: 'modern', top: '~dorm_headphones', wall: ['acad_server_rack', 'acad_filing_cabinet_lateral+util_3d_printer'], mid: ['com_foosball', 'util_ping_pong_table'], hall: ['acad_server_rack*2', 'acad_computer_workstation@'], isle: ['com_foosball'], art: 'academic_nebula academic_ember_abstract print', charts: ['code', 'network'], board: SUMS, ink: 0x2a3f66, office: 'studio', lobby: 'studio' },
  design: { set: 'modern', top: 'util_3d_printer', wall: [DRAFT, PLANS, 'util_easel'], mid: [DRAFT], hall: [DRAFT, 'util_easel', PLANS], isle: [VITRINE], art: 'academic_colonnade academic_ember_abstract print', charts: ['floorplan', 'swatches'], ink: 0x3a3a3c, office: 'studio', lobby: 'studio' },
  media: { set: 'leather', top: '~dorm_headphones', wall: ['util_mixing_console@', 'util_speaker', 'util_microphone'], mid: ['util_camera'], hall: ['util_speaker', 'util_mixing_console@'], isle: ['util_camera'], art: 'bar_jazz_stage bar_live_music bar_psych_sun', charts: ['onair', 'playbill'], board: '', ink: 0x8a2a24, office: 'studio', lobby: 'studio' },
  print: { set: 'plain', wall: ['acad_printer_mfp*2', SHELF, BOXES], mid: ['util_folding_table+~office_paperwork'], hall: ['acad_printer_mfp*2', SHELF, 'util_parcel_pickup'], isle: ['acad_table_group_study+~study_book_stack', 'acad_printer_mfp*2'], counter: 'com_counter_retail', art: 'print academic_ember_abstract', charts: ['swatches', 'prints'], ink: 0x2c5a8a, office: 'studio', lobby: 'studio' },
  books: { set: 'warm', top: '~study_book_stack', wall: ['acad_bookshelf_office*3', CART], mid: ['uiuc_shebik_reading_table@'], hall: ['hd_var_acad_library_stacks_a', CART, BOOKS], isle: ['acad_table_group_study+~study_book_stack', CART], art: 'academic_lecture academic_river_valley home_cranes', charts: ['shelflist', 'playbill'], ink: 0x6a3a2a, office: 'formal' },
  admin: { wall: [FILES, 'acad_printer_mfp'], charts: ['calendar', 'directory'], ink: 0x13294b },

  letters: { set: 'warm', top: '~study_book_stack', wall: ['acad_bookshelf_office*3', CART], mid: ['uiuc_shebik_reading_table@'], hall: [VITRINE, BOOKS], isle: ['util_statue'], art: 'academic_lecture academic_river_valley academic_ink_mountains', charts: ['timeline', 'worldmap'], board: TALK, ink: 0x6a3a2a },
  maths: { top: '~study_textbook', wall: [BOOKS], art: 'academic_star_chart print academic_nebula', charts: ['sums', 'growth'], board: SUMS, ink: 0x2a3f66 },
  sky: { top: '~study_textbook', wall: [BOOKS, 'acad_filing_cabinet_lateral+acad_lab_oscilloscope'], hall: [VITRINE], isle: [VITRINE], art: 'academic_nebula academic_star_chart', charts: ['orbits', 'sums'], board: SUMS, ink: 0x1c2444 },
  science: { set: 'clinic', top: 'acad_lab_glassware', wall: ['acad_storage_cabinet', 'home_dining_table+acad_lab_centrifuge'], mid: ['com_prep_table+acad_lab_glassware'], hall: [VITRINE], isle: [VITRINE], art: 'academic_nebula academic_coneflowers', charts: ['periodic', 'molecule'], board: CHEM, ink: 0x2f5f6f },
  life: { set: 'clinic', top: 'acad_lab_microscope', wall: ['home_dining_table+acad_lab_centrifuge', 'acad_storage_cabinet'], mid: ['com_prep_table+acad_lab_glassware'], hall: [VITRINE], isle: [VITRINE], art: 'academic_coneflowers home_monstera', charts: ['helix', 'poster'], board: CHEM, ink: 0x2f6a50 },
  crops: { top: 'acad_lab_microscope', wall: ['acad_filing_cabinet_lateral+~office_plant', BOOKS], mid: ['util_grow_bench'], hall: ['util_grow_bench', VITRINE], isle: ['util_grow_bench'], art: 'bar_farm_sunset academic_coneflowers bar_hops', charts: ['fields', 'poster'], board: CHEM, ink: 0x4a6a2a },
  earth: { top: '~study_book_stack', wall: [PLANS, DRAFT], mid: [DRAFT], hall: [VITRINE], isle: [VITRINE], art: 'academic_river_valley home_canyon home_lake_dusk', charts: ['topo', 'strata'], ink: 0x5a4a32 },
  engineering: { top: 'acad_lab_oscilloscope', wall: ['acad_filing_cabinet_lateral+util_3d_printer', DRAFT, TOOLS], mid: ['com_prep_table+acad_lab_oscilloscope'], hall: [VITRINE, 'util_test_rig'], isle: [VITRINE], art: 'academic_colonnade academic_nebula academic_ember_abstract', charts: ['floorplan', 'circuit'], board: SUMS, ink: 0x8a3a1c },
  mind: { set: 'warm', top: '~study_textbook', wall: [BOOKS], art: 'home_cranes academic_ink_mountains home_lake_dusk', charts: ['poster', 'growth'], ink: 0x4a4a7a },
  school: { top: '~study_textbook', wall: [FILES, BOOKS], hall: [TROPHY, 'acad_lockers'], art: 'academic_lecture home_canyon', charts: ['calendar', 'worldmap'], ink: 0x1f4a7a },
  kids: { set: 'warm', wall: ['util_cubbies', 'util_toy_shelf'], hall: ['util_cubbies*2', 'util_toy_shelf', 'util_easel'], isle: ['home_dining_table+~living_board_games'], art: 'cafe_tulips home_bouquet cafe_berries', charts: ['abc', 'drawings'], board: '', ink: 0x2f7a8a, office: 'john', lobby: 'john' },
  community: { set: 'warm', wall: [BOOKS, 'util_cubbies'], mid: ['com_table_communal@'], hall: [BOOKS, 'com_coffee_bar'], isle: ['com_table_communal@'], art: 'home_good_company academic_ember_abstract home_cranes', charts: ['calendar', 'worldmap'], ink: 0x8a4a2a },

  music: { set: 'warm', top: '~study_book_stack', wall: ['acad_piano_upright', 'util_music_stand', 'util_speaker'], mid: ['util_music_stand'], hall: ['acad_piano_upright', 'util_music_stand'], isle: ['acad_grand_piano'], art: 'bar_jazz_stage bar_live_music academic_river_valley', charts: ['score', 'playbill'], board: '', ink: 0x6a2430, office: 'formal' },
  stage: { set: 'leather', wall: ['util_coat_rack', 'util_speaker'], mid: ['com_table_communal@'], hall: ['util_coat_rack', 'com_coffee_bar'], isle: ['hd_var_com_table_high_b'], counter: 'com_counter_retail', art: 'bar_jazz_stage bar_live_music academic_ember_abstract', charts: ['playbill', 'calendar'], board: '', ink: 0x7a1f2a, lobby: 'parlour' },
  art: { set: 'warm', wall: ['util_easel', PLANS, DRAFT], mid: ['util_easel', 'com_table_communal+~study_book_stack'], hall: ['util_easel', 'util_statue'], isle: ['util_statue', VITRINE], art: 'academic_ember_abstract home_blush_abstract bar_psych_sun home_cranes cafe_tulips', charts: ['swatches', 'playbill'], board: '', ink: 0x3a3a3c, office: 'gallery', lobby: 'gallery' },
  museum: { set: 'warm', wall: [PLANS, VITRINE], mid: [VITRINE], hall: [VITRINE, 'util_statue'], isle: [VITRINE, 'util_statue'], art: 'academic_river_valley academic_ink_mountains academic_star_chart', charts: ['timeline', 'playbill'], board: '', ink: 0x4a3a5a, lobby: 'gallery' },

  care: { set: 'clinic', wall: ['hd_clinic_cart', 'acad_sink_cabinet'], hall: ['hd_clinic_cart'], charts: ['body', 'health'], board: '', ink: 0x2f6f86 },
  dental: { set: 'clinic', wall: ['hd_clinic_cart', 'acad_sink_cabinet'], charts: ['teeth', 'diploma'], board: '', ink: 0x2f8a8a },
  eyes: { set: 'clinic', wall: [VITRINE, 'hd_clinic_cart'], hall: [VITRINE, 'com_counter_retail'], isle: [VITRINE], charts: ['eye', 'diploma'], board: '', ink: 0x34506a },
  therapy: { set: 'clinic', wall: ['com_massage_table', 'com_exercise_bike'], mid: ['com_massage_table'], hall: ['com_exercise_bike', 'com_dumbbell_rack'], charts: ['body', 'classes'], board: '', ink: 0x2a6a8a },
  vet: { set: 'clinic', top: 'acad_lab_microscope', wall: ['hd_clinic_cart', 'acad_sink_cabinet'], hall: ['com_shelf_wall*2'], art: 'home_cranes home_lake_dusk bar_farm_sunset', charts: ['paw', 'health'], board: '', ink: 0x4a6a3a },
  counsel: { set: 'warm', wall: ['home_bookshelf', 'home_tv_stand+home_table_lamp'], hall: ['home_bookshelf'], art: 'home_lake_dusk home_cranes academic_ink_mountains', charts: ['diploma'], board: '', ink: 0x5a6a5a, office: 'john', lobby: 'john' },
  beauty: { set: 'modern', wall: ['com_shelf_wall', 'com_salon_chair'], hall: ['com_shelf_wall*2', 'com_salon_chair'], art: 'home_blush_abstract home_monstera cafe_tulips', charts: ['salon', 'swatches'], board: '', ink: 0x8a4a6a, office: 'john', lobby: 'dean' },

  sport: { wall: [TROPHY, 'com_dumbbell_rack'], mid: ['com_massage_table'], hall: [TROPHY, 'com_exercise_bike*2', 'acad_lockers'], isle: ['com_dumbbell_rack'], art: 'home_canyon home_lake_dusk', charts: ['court', 'classes'], board: '', ink: 0x13294b },
  faith: { set: 'warm', top: '~study_book_stack', wall: [BOOKS], hall: ['acad_piano_upright'], art: 'academic_river_valley bar_farm_sunset home_cranes', charts: ['worship', 'calendar'], board: '', ink: 0x5a3a4a },
  civic: { set: 'leather', wall: [FILES, BOOKS], hall: [VITRINE, 'util_statue'], art: 'academic_colonnade academic_river_valley bar_farm_sunset', charts: ['seal', 'directory'], ink: 0x1f3a5a },
  police: { set: 'plain', wall: [FILES, 'util_storage_cabinet'], hall: [TROPHY], counter: 'com_teller_counter', art: 'academic_colonnade bar_farm_sunset', charts: ['badge', 'topo'], ink: 0x1a2a48, office: 'newmanOffice', lobby: 'terminal' },
  fire: { set: 'plain', top: '~office_binders', wall: ['util_coat_rack', TOOLS, FILES], hall: ['acad_lockers', 'util_coat_rack', TROPHY], isle: ['com_table_communal@'], art: 'bar_farm_sunset home_canyon', charts: ['fireroster', 'topo'], board: '', ink: 0x9a2a20, office: 'works', lobby: 'works' },
  post: { set: 'plain', wall: [SHELF, BOXES], mid: ['util_folding_table+~office_boxes'], hall: ['util_mailboxes', 'util_parcel_pickup'], isle: ['util_folding_table+~office_paperwork'], counter: 'com_counter_retail', charts: ['postage', 'directory'], ink: 0x2a3f7a, lobby: 'terminal' },

  auto: { set: 'plain', top: '~office_binders', wall: [TOOLS, SHELF], mid: [BENCH], hall: [TOOLS, SHELF, 'com_coffee_bar'], isle: ['com_table_four_top@'], counter: 'com_counter_retail', art: 'bar_night_street home_canyon', charts: ['service', 'calendar'], board: '', ink: 0xa8322a, office: 'works', lobby: 'works' },
  cars: { set: 'leather', wall: [FILES], hall: ['com_coffee_bar'], art: 'bar_night_street home_canyon', charts: ['growth', 'service'], ink: 0x2a3a5a },
  works: { set: 'plain', top: '~office_binders', wall: [TOOLS, BENCH, SHELF], mid: ['util_folding_table@'], hall: [BENCH, TOOLS, 'acad_lockers'], isle: ['util_folding_table@'], counter: 'com_counter_retail', art: 'bar_farm_sunset home_canyon', charts: ['safety', 'calendar'], ink: 0x8a5a10, office: 'works', lobby: 'works' },
  stock: { set: 'plain', top: '~office_binders', wall: [SHELF, BOXES], mid: ['util_pallet'], hall: [SHELF, 'util_parcel_pickup', BOXES], isle: ['util_pallet', 'com_table_communal+~office_paperwork'], counter: 'com_counter_retail', art: 'bar_farm_sunset home_canyon', charts: ['shipping', 'safety'], ink: 0x5a4a2a, office: 'works', lobby: 'works' },
  plant: { set: 'plain', top: '~office_binders', wall: [TOOLS, PLANS, 'util_storage_cabinet'], mid: ['util_folding_table@'], hall: ['util_storage_cabinet*2', 'acad_lockers'], isle: ['util_folding_table@'], art: 'academic_colonnade home_lake_dusk', charts: ['pipes', 'safety'], board: '', ink: 0x8a5a10, office: 'works', lobby: 'works' },
  build: { set: 'plain', wall: [PLANS, DRAFT, TOOLS], mid: ['com_table_communal+~office_paperwork'], hall: [PLANS, SHELF], isle: ['com_table_communal+~office_paperwork'], counter: 'com_counter_retail', art: 'academic_colonnade home_canyon', charts: ['floorplan', 'safety'], ink: 0x8a4a1a, office: 'studio', lobby: 'studio' },
  farm: { set: 'plain', top: '~office_binders', wall: ['util_coat_rack', TOOLS, 'util_storage_cabinet'], mid: ['util_folding_table@'], hall: ['util_hay_bale', 'util_coat_rack', SHELF], isle: ['util_folding_table@'], art: 'bar_farm_sunset bar_hops', charts: ['fields', 'calendar'], board: '', ink: 0x6a4a2a, office: 'barn', lobby: 'barn' },

  retail: { set: 'plain', top: '~shop_bags', wall: [SHELF, BOXES], mid: ['util_folding_table+~shop_bags'], hall: ['com_shelf_wall*2', 'com_atm'], isle: ['com_shelf_gondola*2', 'com_table_four_top+~shop_bags'], counter: 'com_counter_retail', art: 'print home_blush_abstract', charts: ['calendar', 'growth'], ink: 0x8a3a3a, lobby: 'terminal' },
  grocery: { set: 'plain', top: '~office_binders', wall: [SHELF, BOXES], mid: ['util_pallet'], hall: ['com_shopping_cart*3', 'com_fridge_display', 'com_shelf_wall*2', 'com_atm'], isle: ['com_produce_stand', 'com_shelf_gondola*2'], counter: 'com_counter_retail', art: 'cafe_citrus cafe_berries cafe_still_life', charts: ['specials', 'calendar'], ink: 0x3a6a2a, lobby: 'terminal' },
  clothes: { set: 'modern', top: '~shop_folded_shirts', wall: ['com_clothing_rack', 'com_mannequin'], mid: ['com_display_table'], hall: ['com_clothing_rack', 'com_mannequin'], isle: ['com_display_table', 'com_clothing_rack'], counter: 'com_counter_retail', art: 'home_blush_abstract print', charts: ['swatches', 'playbill'], board: '', ink: 0x3a3a3c, lobby: 'dean' },
  jewels: { set: 'leather', wall: [VITRINE, 'util_storage_cabinet'], mid: [VITRINE], hall: ['com_counter_retail'], isle: [VITRINE], counter: 'com_counter_retail', art: 'bar_tall_ships home_bouquet', charts: ['gems', 'diploma'], board: '', ink: 0x2a2a3a, office: 'formal', lobby: 'bank' },
  games: { set: 'modern', top: '~living_board_games', wall: ['com_arcade_cabinet', BOOKS], mid: ['com_table_four_top+~living_board_games'], hall: ['hd_var_com_arcade_cabinet_a', 'hd_var_com_arcade_cabinet_b', BOOKS], isle: ['com_foosball'], counter: 'com_counter_retail', art: 'bar_psych_sun bar_tiger academic_nebula', charts: ['playbill', 'calendar'], ink: 0x5a2a7a, office: 'studio', lobby: 'studio' },
  flowers: { set: 'warm', top: '~office_plant', wall: ['home_dining_table+~office_plant', 'util_storage_shelf'], mid: ['util_grow_bench'], hall: ['util_grow_bench'], isle: ['util_grow_bench'], counter: 'com_counter_retail', art: 'home_bouquet cafe_tulips home_monstera', charts: ['calendar'], board: '', ink: 0x4a6a3a, lobby: 'dean' },
  hardware: { set: 'plain', top: '~office_binders', wall: [SHELF, TOOLS], mid: [BENCH], hall: [SHELF, 'com_shelf_wall*2', TOOLS], isle: ['com_shelf_gondola*2', 'util_pallet'], counter: 'com_counter_retail', art: 'bar_farm_sunset print', charts: ['swatches', 'calendar'], ink: 0x9a4a1a, office: 'works', lobby: 'works' },
  furnish: { set: 'warm', wall: [PLANS, 'home_tv_stand+home_table_lamp'], hall: ['home_tv_stand+home_table_lamp', 'home_bookshelf'], isle: ['home_dining_table@'], art: 'home_blush_abstract home_monstera academic_colonnade', charts: ['swatches', 'floorplan'], board: '', ink: 0x6a4a3a, lobby: 'dean' },
  food: { set: 'plain', top: '~cafe_condiments', wall: [SHELF, 'com_prep_table+~kitchen_dishes'], mid: ['com_prep_table+~kitchen_prep'], hall: ['com_coffee_bar'], isle: ['com_table_four_top@'], counter: 'local_host_stand', art: 'cafe_still_life cafe_sidewalk cafe_citrus', charts: ['menu', 'calendar'], board: '', ink: 0x7a2a20, lobby: 'parlour' },
  coffee: { set: 'warm', top: '~cafe_latte', wall: [SHELF, 'com_coffee_bar'], hall: ['com_coffee_bar', 'com_pastry_case'], isle: ['hd_var_com_table_bistro_round_a@'], counter: 'com_counter_service', art: 'cafe_latte cafe_coffee_hills cafe_caffe', charts: ['coffee', 'calendar'], board: '', ink: 0x5a3a24, lobby: 'dean' },
  bar: { set: 'leather', top: '~bar_bottles', wall: [SHELF, BOXES], hall: ['com_coffee_bar'], isle: ['hd_var_com_table_high_a'], counter: 'local_host_stand', art: 'bar_hops bar_jazz_stage bar_night_street', charts: ['taps', 'playbill'], board: '', ink: 0x4a2a1a, lobby: 'parlour' },
};

export const SETS: Record<Set, Record<'desk' | 'office_chair' | 'chair' | 'computer' | 'sofa' | 'armchair' | 'coffee_table' | 'rug', string>> = {
  leather: { desk: 'hd_var_acad_desk_office_b', office_chair: 'hd_var_acad_chair_conference_a', chair: 'hd_var_acad_chair_library_b', computer: 'acad_monitor_keyboard', sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'hd_var_home_armchair_b', coffee_table: 'home_coffee_table', rug: 'hd_var_home_rug_b' },
  modern: { desk: 'hd_var_acad_desk_office_a', office_chair: 'hd_var_acad_chair_task_a', chair: 'hd_var_com_chair_shell_a', computer: 'hd_var_acad_monitor_keyboard_a', sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'acad_chair_lounge', coffee_table: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a' },
  warm: { desk: 'acad_desk_office', office_chair: 'hd_var_home_desk_chair_b', chair: 'hd_var_acad_chair_library_a', computer: 'hd_var_acad_monitor_keyboard_a', sofa: 'hd_var_home_sofa_b', armchair: 'hd_var_acad_chair_lounge_a', coffee_table: 'home_coffee_table', rug: 'hd_var_home_rug_b' },
  clinic: { desk: 'hd_var_acad_desk_office_a', office_chair: 'acad_chair_task', chair: 'hd_var_com_chair_shell_b', computer: 'acad_monitor_keyboard', sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'acad_table_coffee', rug: 'home_rug' },
  plain: { desk: 'acad_desk_office', office_chair: 'hd_var_acad_chair_task_b', chair: 'hd_var_acad_chair_student_a', computer: 'hd_var_acad_monitor_keyboard_b', sofa: 'home_sofa_leather', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'acad_table_coffee', rug: 'home_rug' },
};

const GOODS: Partial<Record<Goods, Line>> = {
  bank: 'bank', finance: 'finance', law: 'law', real_estate: 'realty', tech: 'tech', coworking: 'tech', design: 'design', media: 'media', photo_studio: 'media',
  biotech: 'life', engineering: 'engineering', printing: 'print', books: 'books', tutoring: 'school', childcare: 'kids',
  instruments: 'music', music_school: 'music', records: 'media', music_venue: 'media', theater: 'stage', event_venue: 'stage', tickets: 'stage',
  art: 'art', pottery: 'art', craft: 'works', museum: 'museum',
  medical: 'care', urgent_care: 'care', donation: 'care', pediatrics: 'care', pharmacy: 'care', dental: 'dental', optometry: 'eyes', eyewear: 'eyes',
  physical_therapy: 'therapy', chiropractic: 'therapy', massage: 'therapy', veterinary: 'vet', pets: 'vet', counseling: 'counsel', psychic: 'counsel', funeral: 'counsel',
  tattoo: 'art', nails: 'beauty', tanning: 'beauty', barber: 'beauty', hair: 'beauty', spa: 'beauty', beauty: 'beauty',
  yoga: 'sport', climbing: 'sport', martial_arts: 'sport', group_fitness: 'sport', gym: 'sport', post_office: 'post', transit: 'civic',
  auto_repair: 'auto', car_wash: 'auto', car_dealer: 'cars', contractor: 'build', self_storage: 'stock',
  retail: 'retail', gifts: 'retail', discount: 'retail', smoke: 'retail', laundry: 'clothes', clothing: 'clothes', tailoring: 'clothes', jewelry: 'jewels', pawn: 'jewels',
  hobby: 'games', gaming_lounge: 'games', bowling: 'games', escape_room: 'games', flowers: 'flowers',
  hardware: 'hardware', bikes: 'works', skate: 'clothes', repair: 'works', electronics: 'tech', furniture: 'furnish', showroom: 'furnish',
  grocery: 'grocery', international_grocery: 'grocery', convenience: 'grocery', liquor: 'grocery', butcher: 'grocery', specialty_food: 'grocery',
  coffee: 'coffee', cafe: 'coffee', bakery: 'coffee', sweets: 'coffee', ice_cream: 'coffee', bubble_tea: 'coffee', smoothie: 'coffee',
  bar: 'bar', nightclub: 'bar', cocktail_bar: 'bar', wine_bar: 'bar', taproom: 'bar', sports_bar: 'bar', pub: 'bar',
}

const ofGoods = (g: Goods | undefined): Line | undefined => (!g || g === 'office' || g === 'lodging' ? undefined : GOODS[g] ?? 'food');

const NAMED: [RegExp, Line][] = [
  [/fire (station|dep|service|training)|fireman|\bi?fsi\b/, 'fire'], [/police|sheriff|public safety|detective/, 'police'], [/post office|postal/, 'post'],
  [/public defender|attorney|\blaw\b|legal|lawyer/, 'law'], [/insur|account|financ|invest|wealth|edward jones|\btax\b|mortgage/, 'finance'],
  [/bank|credit union|teller|lending/, 'bank'], [/realty|real estate|leasing|property manag/, 'realty'],
  [/astronom|observator|planetar/, 'sky'], [/mathemat|statistic/, 'maths'],
  [/comput|software|info(rmation)? tech|supercomput|ncsa|wolfram|yahoo|cyber|data (scien|cent)|enterpriseworks|incubator/, 'tech'],
  [/radio|\d fm\b|television|broadcast|journalis|record label|polyvinyl|photograph|news/, 'media'],
  [/music|orchestra|choir/, 'music'], [/\bdance|theat|opera|performing arts/, 'stage'],
  [/architect|landscape arch|urban plan|design/, 'design'], [/ceramic|sculpture|potter|fine (and|&) applied|\barts?\b|gallery/, 'art'], [/museum/, 'museum'],
  [/\bpress\b(?! box)|publish|librar|archive|book/, 'books'], [/print|graphics|signarama/, 'print'],
  [/child ?(care|development)|preschool|nursery|daycare|day care|early learning/, 'kids'],
  [/boys (&|and) girls|youth|community cent|cultural|casa cultural|ymca|japan house|native american house|senior/, 'community'],
  [/elementary|middle school|high school|special education|principal/, 'school'],
  [/psycholog|social work|counsel|children's research|speech|behavio|casework/, 'mind'],
  [/english|literat|linguist|(?<!natural )history|philosoph|studies|humanit|anthropolog|sociolog|government and public|labor &|politic|classic/, 'letters'],
  [/geolog|isgs|water survey|geograph|natural resource|natural history|atmospheric|climate|survey research/, 'earth'],
  [/agronom|agricult|horticult|soybean|crop|plant (science|biolog)|greenhouse|growth chamber|forest|pest|arboretum|garden/, 'crops'],
  [/dairy|milking|farm|horse|equine|cattle|swine|poultry|livestock|stock pavilion/, 'farm'],
  [/biolog|genom|\bigb\b|carl r. woese|genetic|life science|entomolog|physiolog|vivarium|animal science|medical science|neuroscien|biotech|pollinat|meat science|burrill|morrill/, 'life'],
  [/chemi|roger adams/, 'science'], [/physics|superconduct|nuclear/, 'sky'],
  [/engineer|aerodynam|mechanic|fabricat|materials|robot|sustainable tech|advanced tech|building research|wind tunnel|hydrogen/, 'engineering'],
  [/athlet|football|basketball|softball|baseball|coach(es|'s)? office|kinesiolog|louise freer/, 'sport'],
  [/health and safety/, 'plant'],
  [/admissions|registrar|records|student services|financial aid|advising|administration|foundation|philanthrop|human resources|personnel|protection of research/, 'admin'],
  [/chiller|power plant|substation|electrical|boiler|ameren|abbott (power|blower|clarif|crush|reverse|thaw)|osmosis|blower|clarifier|facilities|physical plant/, 'plant'],
  [/shipping|receiving|warehouse|distribution|storage|\bstores\b/, 'stock'], [/construction|estimating|contractor|otto baum|plumb|heating|home comfort/, 'build'],
  [/maintenance|machine|woodwork|sheet metal|grounds|turf/, 'works'],
];

const BROAD: Partial<Record<BuildingType, [Trade, Line]>> = {
  government: ['civic', 'civic'], police: ['civic', 'police'], fire_station: ['civic', 'fire'], post_office: ['civic', 'post'], transit: ['civic', 'civic'], community: ['civic', 'community'], funeral: ['business', 'counsel'],
  house: ['homes', 'plain'], apartments: ['homes', 'plain'], mixed_use: ['homes', 'plain'], dorm: ['dorm', 'plain'], greek: ['dorm', 'plain'], hotel: ['hotel', 'plain'], shelter: ['dorm', 'community'],
  academic: ['campus', 'plain'], school: ['campus', 'school'], research: ['lab', 'plain'], library: ['campus', 'books'], arts: ['campus', 'art'], union: ['campus', 'plain'], dining_hall: ['campus', 'food'],
  shop: ['shop', 'retail'], grocery: ['shop', 'grocery'], pharmacy: ['shop', 'care'], restaurant: ['shop', 'food'], cafe: ['shop', 'coffee'], bar: ['shop', 'bar'], salon: ['shop', 'beauty'], laundry: ['shop', 'clothes'], strip: ['shop', 'retail'],
  worship: ['faith', 'faith'], museum: ['campus', 'museum'], theater: ['campus', 'stage'], event: ['business', 'stage'], gym: ['sport', 'sport'], arena: ['sport', 'sport'], stadium: ['sport', 'sport'],
  office: ['business', 'plain'], bank: ['business', 'bank'], clinic: ['clinic', 'care'], hospital: ['clinic', 'care'], veterinary: ['clinic', 'vet'],
  auto: ['works', 'auto'], workshop: ['works', 'works'], warehouse: ['works', 'stock'], utility: ['works', 'plant'], barn: ['works', 'farm'], greenhouse: ['lab', 'crops'], drill: ['works', 'fire'], parking: ['works', 'works'],
};

const FAMILY: Partial<Record<Line, Trade>> = {
  care: 'clinic', dental: 'clinic', eyes: 'clinic', therapy: 'clinic', vet: 'clinic', counsel: 'clinic', sport: 'sport', civic: 'civic', police: 'civic', fire: 'civic', post: 'civic',
  auto: 'works', works: 'works', stock: 'works', plant: 'works', build: 'works', farm: 'works', life: 'lab', science: 'lab', engineering: 'lab',
  retail: 'shop', grocery: 'shop', clothes: 'shop', jewels: 'shop', games: 'shop', flowers: 'shop', hardware: 'shop', furnish: 'shop', food: 'shop', coffee: 'shop', bar: 'shop', beauty: 'shop', print: 'shop',
};

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'");
const named = (t: string, only?: (l: Line) => boolean) => NAMED.find(([re, l]) => re.test(t) && (!only || only(l)))?.[1];
const SCHOLARLY = new Set<Line>(['letters', 'maths', 'sky', 'science', 'life', 'crops', 'earth', 'engineering', 'mind', 'tech', 'design', 'media', 'music', 'stage', 'art', 'museum', 'books', 'law', 'finance', 'kids', 'community', 'school', 'sport', 'fire', 'police']);
const scholarly = (l: Line) => SCHOLARLY.has(l);

const subjects = new WeakMap<object, Line | null>();
function subjectOf(f: Floor): Line | undefined {
  let got = subjects.get(f.L);
  if (got === undefined) {
    const n = new Map<Line, number>();
    let all = 0;
    for (const fl of f.L.floors) for (const r of fl.rooms) {
      const t = low(`${r.name ?? ''} ${r.use ?? ''}`).trim();
      if (!t) continue;
      all++;
      const l = named(t, scholarly);
      if (l) n.set(l, (n.get(l) ?? 0) + 1);
    }
    const best = [...n].sort((a, b) => b[1] - a[1])[0];
    subjects.set(f.L, (got = best && best[1] >= Math.max(2, all * 0.15) ? best[0] : null));
  }
  return got ?? undefined;
}

export interface Who { trade: Trade; line: Line; kit: Kit;   name: string }

const tidy = (s: string) => {
  const t = s.replace(/\s*\(.*?\)/g, '').replace(/,?\s+(inc|llc|pc|p\.c)\.?$/i, '').trim();
  return /^\d/.test(t) && !/^\d+(st|nd|rd|th)\b/.test(t) ? '' : t.length > 34 ? t.slice(0, 34).replace(/[\s,&-]+\S*$/, '') : t;
};

export function whoIs(f: Floor, r: PRoom, p: RoomPurpose): Who {
  const s = r.src, place = f.b.name || f.L.name || '', host = low(place), said = low(`${s.name ?? ''} ${s.use ?? ''} ${s.kind ?? ''}`).replace(/_/g, ' ');
  let [trade, line] = BROAD[p.building] ?? ['business', 'plain'];
  const lead = f.tenants.find((t) => host && low(t.name) === host);
  let biz: Business | undefined = p.tenant ?? (s.tenant ? f.tenant(s.tenant) : undefined) ?? (trade === 'shop' || trade === 'works' || trade === 'business' || trade === 'clinic' ? (f.tenants.length === 1 ? f.tenants[0] : lead) : undefined);
  if (biz && /apart/.test(biz.category ?? '')) biz = undefined;
  const out = (t: Trade, l: Line): Who => ({ trade: t, line: l, kit: KITS[l], name: tidy(biz?.name ?? place) });

  if (r.kind === 'lobby' && /residential|apartment|upper floors/.test(said)) { biz = undefined; return out(f.use === 'dorm' ? 'dorm' : 'homes', 'plain'); }
  if (trade === 'homes' && (s.unit || (f.use === 'house' && !biz))) return out('homes', 'plain');
  if (p.id === 'leasing_office') return out(trade === 'homes' ? 'homes' : trade, 'realty');

  const goods = p.trade && p.from !== 'guess' ? p.trade : biz ? tradeOf(biz) : undefined;
  const sold = ofGoods(goods);
  if (sold) {
    if (trade === 'clinic' && sold !== 'counsel' && FAMILY[sold] !== 'clinic' && !s.tenant) return out(trade, line);
    return out(FAMILY[sold] ?? (trade === 'campus' || trade === 'lab' || trade === 'dorm' ? trade : 'business'), sold);
  }
  if (/clinic|carle|health/.test(host) && line === 'plain' && trade === 'business') return out('clinic', 'care');
  if (trade === 'homes') {
    if (/rectory|parsonage/.test(host)) return out('faith', 'faith');
    if (/school of|department|college/.test(said)) return out('campus', named(said, scholarly) ?? 'plain');
    if (/office lobby/.test(said)) return out('business', 'plain');
    return out('homes', r.kind === 'office' ? 'realty' : 'plain');
  }
  if (trade === 'dorm' || trade === 'hotel' || trade === 'faith') return out(trade, line);
  if (trade === 'clinic') return out(trade, line === 'vet' ? line : ofGoods(careOf(`${said} ${host}`)) ?? line);

  const words = `${low(biz?.subcategory)} ${low(biz?.name)}`;
  if (trade === 'shop') return out(trade, ofGoods(goodsOf(host)) ?? (/market|grocer|mart\b|foods?\b/.test(host) ? 'grocery' : named(host, (l) => FAMILY[l] === 'works' || l === 'print') ?? line));
  if (trade === 'campus' || trade === 'lab') {
    const l = named(said, scholarly) ?? named(host, scholarly) ?? subjectOf(f) ?? (named(host) === 'admin' || named(said) === 'admin' ? 'admin' : line);
    return out(trade, l);
  }
  if (line === 'plain') {
    const l = named(words) ?? named(said) ?? named(host);
    if (l) { line = l; if (FAMILY[l] === 'works' && !biz && f.use !== 'office') trade = 'works'; }
    return out(trade, line);
  }
  if (trade === 'works') {
    const l = named(`${said} ${host}`, (q) => q === 'farm' || q === 'tech' || q === 'print' || q === 'crops' || q === 'fire' || q === 'build');
    if (l && line !== 'auto') return out(l === 'tech' ? 'business' : trade, l);
  }
  if (trade === 'sport' && /stock pavilion|livestock/.test(host)) return out(trade, 'farm');
  if (trade === 'sport' && /high school|english|classroom/.test(said) && /high|english|math/.test(said)) return out('campus', named(said, scholarly) ?? 'school');
  if (line === 'community') return out(trade, named(host, (l) => l === 'art' || l === 'kids' || l === 'realty') ?? line);
  return out(trade, line);
}
