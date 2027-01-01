
export const RICHER: Record<string, [string, string]> = {
  home_bed_full: ['hd_var_home_bed_full_a', 'hd_var_home_bed_full_b'],
  home_rug: ['hd_var_home_rug_b', 'hd_var_home_rug_a'],
  home_sofa: ['hd_var_home_sofa_b', 'hd_var_home_sofa_a'],
  home_armchair: ['hd_var_home_armchair_b', 'hd_var_home_armchair_a'],
  home_dining_chair: ['hd_var_home_dining_chair_a', 'hd_var_home_dining_chair_a'],
  home_desk_chair: ['hd_var_home_desk_chair_b', 'hd_var_home_desk_chair_a'],
  home_dresser: ['hd_var_home_dresser_b', 'hd_var_home_dresser_a'],
  home_kitchen_run: ['hd_var_home_kitchen_run_a', 'hd_var_home_kitchen_run_b'],
  acad_chair_conference: ['hd_var_acad_chair_conference_a', 'hd_var_acad_chair_conference_b'],
  home_dorm_bed: ['hd_var_home_dorm_bed_b', 'hd_var_home_dorm_bed_a'],
};

export const ART = {
  home: ['home_cove', 'home_lake_dusk', 'home_cranes', 'home_monstera', 'home_bouquet', 'home_blush_abstract', 'cafe_tulips', 'academic_coneflowers'],
  classic: ['academic_river_valley', 'cafe_still_life', 'bar_tall_ships', 'bar_farm_sunset', 'home_cove', 'academic_coneflowers'],
  work: ['academic_ink_mountains', 'home_lake_dusk', 'academic_coneflowers', 'academic_ember_abstract', 'home_cove', 'cafe_sidewalk', 'academic_river_valley', 'home_cranes'],
  calm: ['home_lake_dusk', 'academic_ink_mountains', 'academic_coneflowers', 'home_cranes', 'home_blush_abstract', 'home_cove'],
  study: ['academic_nebula', 'home_canyon', 'bar_night_street', 'academic_star_chart', 'home_good_company', 'bar_psych_sun'],
  food: ['cafe_still_life', 'cafe_tulips', 'cafe_sidewalk', 'cafe_citrus', 'cafe_berries', 'home_bouquet'],
  worship: ['academic_river_valley', 'academic_ink_mountains', 'academic_coneflowers', 'home_lake_dusk'],
};
export type Mood = keyof typeof ART;

export const THEMED: [RegExp, RegExp][] = [
  [/^cafe_(latte|caffe|coffee_hills)$/, /^(cafe|kitchen|counter)$/],
  [/^cafe_(berries|citrus)$/, /^(cafe|kitchen|counter|restaurant|dining|dining_room|shop)$/],
  [/^bar_(hops|live_music|jazz_stage)$/, /^(bar|restaurant|dining|music|game_room|gallery)$/],
  [/^bar_(tiger|psych_sun)$/, /^(bar|dorm|game_room|salon|studio|gallery|shop|fitness|music)$/],
  [/^academic_(lecture|colonnade)$/, /^(office|open_office|meeting|classroom|lecture|library|corridor|lobby|lab|computer_lab|gallery|hall|bank)$/],
];

export const LIVING = new Set(['bedroom', 'bathroom', 'apartment', 'dorm', 'living', 'dining_room']);
export const MEETING = new Set(['office', 'open_office', 'meeting', 'classroom', 'lecture', 'computer_lab', 'lab']);
export const SCIENCE = new Set(['lab', 'classroom', 'lecture', 'computer_lab', 'workshop']);
export const BACK = new Set(['storage', 'mechanical', 'workshop', 'kitchen_pro', 'garage']);
export const EATING = new Set(['cafe', 'restaurant', 'dining', 'bar']);

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const vivid = (c: number) => { const v = rgb(c); return Math.max(...v) - Math.min(...v) > 90; };
export function chairFor(style: string, c: number, cafe: boolean) {
  const [r, g, b] = rgb(c), light = (r + g + b) / 3;
  if (style === 'wood') return cafe && light > 110 ? 'hd_var_com_chair_bistro_a' : light < 90 ? 'com_chair_bistro' : 'com_chair_wood_slat';
  if (vivid(c) && r > b + 60 && g > b + 50 && r - g < 70) return 'hd_var_com_chair_metal_cafe_b';
  if (vivid(c) && r > g + 50) return 'com_chair_shell';
  if (b > r + 20) return 'hd_var_com_chair_shell_b';
  if (g > r + 15) return style === 'metal' ? 'com_chair_metal_cafe' : 'hd_var_com_chair_shell_a';
  if (style === 'pad') return light > 120 ? 'hd_var_com_chair_shell_b' : 'hd_var_acad_chair_library_b';
  return style === 'metal' ? 'hd_var_com_chair_metal_cafe_a' : 'hd_var_acad_chair_student_a';
}
export const BUILT: Record<string, { to: string; kind: string; row?: boolean; back?: boolean }> = {
  high: { to: 'com_table_high', kind: 'high_table' },
  long: { to: 'com_table_communal', kind: 'table' },
  lounge: { to: 'hd_var_acad_chair_lounge_b', kind: 'armchair' },
  sofa: { to: 'hd_var_acad_sofa_lounge_a', kind: 'sofa' },
  lowtable: { to: 'hd_var_home_coffee_table_b', kind: 'coffee_table' },
  soda: { to: 'com_drink_dispenser', kind: 'custom', back: true },
  kiosk: { to: 'com_kiosk_order', kind: 'custom' },
  pool: { to: 'com_pool_table', kind: 'pool_table' },
  dj: { to: 'com_dj_booth', kind: 'custom' },
};
export const WORKS: Record<string, { to: string; kind: string; row?: boolean; back?: boolean }> = {
  shelving: { to: 'util_storage_shelf', kind: 'shelf', row: true, back: true },
  archive: { to: 'util_storage_shelf', kind: 'shelf', row: true, back: true },
  load: { to: 'util_pallet', kind: 'crates' },
  bench: { to: 'util_workbench', kind: 'workbench', back: true },
  chest: { to: 'util_tool_cabinet', kind: 'custom', back: true },
};

export const SCREENS = ['hd_var_acad_monitor_keyboard_a', 'hd_var_acad_monitor_keyboard_b', 'acad_monitor_keyboard'];
