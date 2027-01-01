import { MATERIAL_KEYS, type MaterialKey } from './api.ts';

const GROUPS: Record<MaterialKey, string> = {
  asphalt: 'tarmac bitumen pavement paved road blacktop chipseal track running_track tartan acrylic rubber_floor play_ground_safety_surface parking asphalt_concrete macadam',
  concrete: 'concrete_panel concrete_panels concrete_plates precast precast_concrete cement split_face_block cinder_block cmu concrete_block block breeze_block cast_in_place brutalist reinforced_concrete sealed_concrete polished_concrete painted_block exposed_structure',
  sidewalk: 'pavement_concrete curb kerb footway walkway concrete_slab slab path',
  pavers: 'paver paving paving_stones paving_stone brick_pavers brick_paver sett cobblestone cobble unhewn_cobblestone flagstone plaza herringbone stepping_stones',
  gravel: 'fine_gravel pebblestone pebble pebbles crushed_stone ballast compacted rock rocks',
  dirt: 'earth ground soil mud unpaved clay field construction',
  grass: 'lawn turf artificial_turf grass_paver park pitch meadow garden green green_roof',
  mulch: 'woodchips wood_chips bark_mulch planting bed forest_floor',
  sand: 'beach sandbox',
  water: 'pond lake river fountain pool stream',
  snow: 'ice',
  brick_red: 'brick flemish_brick bricks red_brick brickwork masonry clay_brick face_brick brick_orange orange_brick flemish_bond painted_brick exposed_brick',
  brick_brown: 'brick_grey brick_gray brick_charcoal charcoal_brick brown_brick brick_dark dark_brick brick_black brick_purple',
  brick_tan: 'tan_brick brick_buff buff_brick brick_beige beige_brick brick_yellow yellow_brick brick_cream cream_brick brick_white white_brick brick_light light_brick',
  limestone: 'stone masonry_stone cast_stone indiana_limestone ashlar marble travertine cut_stone stone_veneer precast_stone',
  sandstone: 'brownstone fieldstone rubble stone_rubble rough_stone',
  granite: 'polished_stone basalt',
  stucco: 'plaster eifs render cement_board',
  siding: 'wood_siding vinyl_siding vinyl clapboard lap_siding weatherboard timber_framing aluminum_siding aluminium_siding hardboard board_and_batten cladding fiber_cement fibre_cement half_timber',
  metal_panel: 'metal_panels metal_cladding acm composite_panel aluminum_panel aluminium_panel panel panels insulated_metal_panel louver louvers louvre',
  terracotta: 'terra_cotta glazed_brick ceramic_panel',
  glass: 'glazing curtain_wall glass_curtain_wall window windows mirror storefront skylight',
  glass_dark: 'dark_glass tinted_glass glass_tinted spandrel smoked_glass solar_panel photovoltaic',
  roof_slate: 'slate slate_roof roof_tiles roof_tile clay_tile concrete_tile',
  roof_shingle: 'shingle shingles asphalt_shingle asphalt_shingles roof_shingles composition_shingle wood_shingle',
  roof_membrane: 'membrane tar_paper tar built_up_roof epdm tpo roof roofing flat_roof roof_gravel bitumen_roof membrane_white membrane_dark built_up_gravel',
  roof_metal: 'metal_roof standing_seam tin corrugated_metal standing_seam_metal',
  roof_copper: 'copper copper_roof patina verdigris',
  wood: 'timber lumber planks plank plywood oak deck decking wood_panel wood_plank wood_paneling wood_slat wood_slats wainscot',
  bark: 'trunk tree_bark log',
  steel: 'metal metals iron aluminum aluminium chrome stainless stainless_steel brass bronze zinc wrought_iron cast_iron railing',
  paint: 'plastic painted painted_metal rubber enamel',
  fabric: 'cloth canvas awning textile upholstery leather curtain padded_wall fabric_panel',
  floor_wood: 'hardwood hardwood_floor wood_floor wooden_floor parquet laminate lvt lvp vinyl_plank luxury_vinyl_plank gym_floor maple_sport_floor sport_floor',
  floor_tile: 'tile tiles ceramic ceramic_tile porcelain vct vinyl_tile linoleum lino quarry_tile mosaic stone_floor marble_floor',
  floor_carpet: 'carpet carpeting carpet_tile rug',
  floor_terrazzo: 'terrazzo epoxy',
  wall_paint: 'drywall gypsum gypsum_board painted_wall painted_drywall interior_wall wall wallpaper painted_plaster coffered_plaster frp_panel plaster_ornate vaulted_plaster painted_concrete',
  ceiling_tile: 'ceiling acoustic_tile acoustic_ceiling drop_ceiling act suspended_ceiling acoustic_panel vinyl_ceiling_tile',
};

const KEYWORDS: [RegExp, MaterialKey][] = [
  [/roof.*(tile|slate)|slate/, 'roof_slate'], [/shingle/, 'roof_shingle'], [/copper|patina/, 'roof_copper'],
  [/(roof.*metal|metal.*roof|standing_seam)/, 'roof_metal'], [/membrane|epdm|tpo|roof/, 'roof_membrane'],
  [/pressed_tin|tin_ceiling|tin_tile/, 'paint'], [/glazed_(block|cmu|masonry)/, 'floor_tile'],
  [/ceiling|acoustic/, 'ceiling_tile'], [/tatami|cork/, 'floor_carpet'], [/terrazzo/, 'floor_terrazzo'], [/carpet/, 'floor_carpet'],
  [/(wood|oak|maple|parquet|laminate|plank).*floor|floor.*(wood|oak|plank)|hardwood|parquet/, 'floor_wood'],
  [/tile|linoleum|vct|ceramic|porcelain/, 'floor_tile'],
  [/(dark|tint|smoke|black|bronze|spandrel).*glass|glass.*(dark|tint|smoke|black|bronze)|spandrel/, 'glass_dark'],
  [/glass|glaz|curtain_?wall|window/, 'glass'],
  [/(brown|dark|chocolate|maroon).*brick|brick.*(brown|dark|chocolate)/, 'brick_brown'],
  [/(tan|buff|beige|yellow|cream|white|blond|light).*brick|brick.*(tan|buff|beige|yellow|cream|white|light)/, 'brick_tan'],
  [/paver|paving|cobble|flagstone/, 'pavers'], [/brick|masonry/, 'brick_red'],
  [/terra_?cotta/, 'terracotta'], [/sandstone|brownstone/, 'sandstone'], [/granite/, 'granite'], [/limestone|stone|marble|travertine/, 'limestone'],
  [/stucco|eifs|plaster/, 'stucco'], [/siding|clapboard|cladding/, 'siding'],
  [/(metal|alum|steel|composite).*panel|panel.*(metal|alum)/, 'metal_panel'],
  [/sidewalk|curb/, 'sidewalk'], [/concrete|cement|precast|cinder/, 'concrete'], [/asphalt|tarmac/, 'asphalt'],
  [/gravel|pebble/, 'gravel'], [/grass|lawn|turf/, 'grass'], [/mulch/, 'mulch'], [/dirt|soil|earth/, 'dirt'], [/sand/, 'sand'],
  [/water/, 'water'], [/snow/, 'snow'], [/bark/, 'bark'], [/wood|timber/, 'wood'],
  [/drywall|gypsum/, 'wall_paint'], [/paint|plastic/, 'paint'], [/metal|steel|iron|alum|chrome|bronze|brass/, 'steel'],
  [/fabric|cloth|canvas/, 'fabric'],
];

const TABLE = new Map<string, MaterialKey>();
for (const k of MATERIAL_KEYS) { TABLE.set(k, k); for (const a of GROUPS[k].split(' ')) TABLE.set(a, k); }

export const normalizeKey = (k: string) => k.trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export const isCore = (k: string): k is MaterialKey => (MATERIAL_KEYS as readonly string[]).includes(k);

export const exactKey = (k: string) => TABLE.get(normalizeKey(k));

const TINTS: Record<string, number> = {
  membrane_white: 0xc8c8c4, membrane_dark: 0x4a4a4a, clay_tile: 0x9a5238, roof_tiles: 0x9a5238, bronze: 0x8a6a48, brass: 0xc0a060,
  brick_white: 0xd8d4cc, white_brick: 0xd8d4cc, quarry_tile: 0x8a4a38, black_metal: 0x2a2a2a,
};
export const aliasTint = (k: string): number | undefined => (typeof k === 'string' ? TINTS[normalizeKey(k)] : undefined);

export function resolveKey(k: string): MaterialKey | undefined {
  if (typeof k !== 'string') return undefined;
  const n = normalizeKey(k);
  return TABLE.get(n) ?? TABLE.get(n.replace(/s$/, '')) ?? KEYWORDS.find(([re]) => re.test(n))?.[1];
}
