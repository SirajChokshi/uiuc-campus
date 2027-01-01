import type { Look } from '../character.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { hash } from './tpl-b-room.ts';
import type { Type } from './tpl-b-switch.ts';
import { workOf, type Line, type Work } from './tpl-b-trade.ts';

export type { Type };
export type Trade = 'campus' | 'science' | 'school' | 'nursery' | 'business' | 'bank' | 'post' | 'civic' | 'police' | 'clinic' | 'church' | 'hotel' | 'flats' | 'dorm' | 'greek' | 'home' | 'works' | 'culture' | 'shop';

export interface Style {
  trade: Trade;
  line: Line;
  work: Work;
  kit: Record<string, string>;
  art: string[];
  look: Look;
  folk: number;
}

const OLD = { sofa: 'hd_var_acad_sofa_lounge_a', arm: 'hd_var_home_armchair_b', low: 'home_coffee_table', rug: 'hd_var_home_rug_b', desk: 'hd_var_acad_desk_office_b', task: 'hd_var_acad_chair_conference_a', pc: 'hd_var_acad_monitor_keyboard_b', chair: 'uiuc_shebik_chair', pupil: 'hd_var_acad_chair_student_a', sdesk: 'acad_desk_student', table: 'hd_var_acad_table_group_study_a', small: 'home_dining_table_round', shelf: 'acad_bookshelf_office', side: 'home_nightstand' };
const NEW = { ...OLD, task: 'hd_var_acad_chair_task_a', sofa: 'hd_var_acad_sofa_lounge_b', arm: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'hd_var_home_rug_a', desk: 'hd_var_acad_desk_office_a', pc: 'hd_var_acad_monitor_keyboard_a', chair: 'uiuc_intermezzo_chair', pupil: 'hd_var_acad_chair_student_b', sdesk: 'hd_var_acad_desk_student_b', table: 'hd_var_acad_table_group_study_b', small: 'uiuc_intermezzo_table', side: 'home_end_table_glass' };
const MID = { ...OLD, task: 'hd_var_acad_chair_task_b', sofa: 'acad_sofa_lounge', arm: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug', desk: 'acad_desk_office', pc: 'acad_monitor_keyboard', chair: 'hd_var_acad_chair_library_a', sdesk: 'hd_var_acad_desk_student_a', table: 'acad_table_group_study', small: 'uiuc_intermezzo_table' };
const HOMES = [
  { ...MID, run: 'hd_var_home_kitchen_run_a', sofa: 'hd_var_home_sofa_a', arm: 'hd_var_home_armchair_a', low: 'home_coffee_table', rug: 'hd_var_home_rug_a', chair: 'hd_var_home_dining_chair_a', table: 'home_dining_table', small: 'home_dining_table_round', shelf: 'home_bookshelf', desk: 'home_desk' },
  { ...OLD, run: 'home_kitchen_run', sofa: 'hd_var_home_sofa_b', arm: 'hd_var_home_armchair_b', chair: 'home_dining_chair', table: 'home_dining_table', small: 'home_dining_table_round', shelf: 'home_bookshelf', desk: 'home_desk' },
  { ...NEW, run: 'hd_var_home_kitchen_run_b', sofa: 'home_sofa', arm: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_b', rug: 'home_rug', chair: 'hd_var_home_dining_chair_b', table: 'home_dining_table', small: 'home_dining_table_round', shelf: 'home_bookshelf', desk: 'home_desk', side: 'home_nightstand' },
];
const FOLK: { kit: Record<string, string>; art: string[] }[] = [
  { kit: { top: 'living_coffee_table', meal: 'kitchen_fruit' }, art: ['home_lake_dusk', 'home_bouquet', 'home_cranes', 'home_cove'] },
  { kit: { sofa: 'home_futon', low: 'hd_var_home_coffee_table_a', top: 'dorm_headphones', meal: 'dorm_pizza' }, art: ['home_canyon', 'bar_live_music', 'cafe_berries', 'bar_psych_sun'] },
  { kit: { sofa: 'home_sofa_leather', arm: 'home_armchair', low: 'home_coffee_table_glass', top: 'living_board_games', meal: 'dorm_snacks' }, art: ['academic_nebula', 'bar_night_street', 'academic_ember_abstract', 'home_canyon'] },
  { kit: { arm: 'hd_var_acad_chair_lounge_a', low: 'hd_var_home_coffee_table_a', top: 'study_book_stack', meal: 'cafe_latte' }, art: ['cafe_still_life', 'academic_river_valley', 'home_monstera', 'cafe_tulips'] },
];
const ART: Record<string, string[]> = {
  campus: ['academic_river_valley', 'academic_colonnade', 'academic_lecture', 'academic_ink_mountains'],
  science: ['academic_coneflowers', 'academic_lecture', 'academic_ink_mountains', 'home_monstera'],
  calm: ['home_lake_dusk', 'academic_ink_mountains', 'academic_coneflowers', 'home_cove'],
  home: ['home_lake_dusk', 'home_bouquet', 'home_cranes', 'home_cove', 'home_monstera', 'cafe_still_life'],
  grand: ['academic_river_valley', 'bar_tall_ships', 'cafe_still_life', 'bar_farm_sunset'],
  space: ['academic_nebula', 'academic_star_chart', 'academic_ink_mountains'],
  nature: ['academic_coneflowers', 'cafe_coffee_hills', 'home_monstera', 'bar_farm_sunset'],
  farm: ['bar_farm_sunset', 'bar_hops', 'academic_coneflowers', 'cafe_coffee_hills'],
  city: ['bar_night_street', 'academic_colonnade', 'academic_ember_abstract', 'home_lake_dusk'],
  studio: ['academic_ember_abstract', 'cafe_tulips', 'home_canyon', 'academic_colonnade'],
  stage: ['bar_jazz_stage', 'bar_live_music', 'bar_psych_sun', 'bar_night_street'],
  food: ['cafe_citrus', 'cafe_sidewalk', 'cafe_berries', 'cafe_still_life'],
  soft: ['home_blush_abstract', 'cafe_tulips', 'home_monstera', 'home_cranes'],
  east: ['academic_ink_mountains', 'home_cranes', 'cafe_tulips'],
  fresh: ['home_canyon', 'academic_ember_abstract', 'home_blush_abstract', 'home_lake_dusk'],
};

const LINES: Partial<Record<Line, { kit?: Record<string, string>; art?: string }>> = {
  law: { kit: { ...OLD, arm: 'hd_var_acad_chair_lounge_a', task: 'hd_var_acad_chair_conference_a' }, art: 'grand' },
  finance: { kit: { ...OLD, arm: 'hd_var_acad_chair_lounge_a', rug: 'home_rug' }, art: 'city' },
  faith: { kit: OLD, art: 'grand' },
  tech: { kit: NEW, art: 'city' },
  design: { kit: { ...NEW, chair: 'hd_var_com_chair_metal_cafe_b' }, art: 'studio' },
  media: { kit: NEW, art: 'stage' },
  music: { art: 'stage' },
  counsel: { kit: { ...MID, arm: 'hd_var_home_armchair_a', sofa: 'hd_var_home_sofa_a', rug: 'hd_var_home_rug_a' }, art: 'calm' },
  realty: { kit: { ...NEW, chair: 'hd_var_acad_chair_library_b', sofa: 'hd_var_home_sofa_b', arm: 'hd_var_home_armchair_a' }, art: 'fresh' },
  beauty: { kit: { ...NEW, arm: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_b' }, art: 'soft' },
  food: { art: 'food' }, retail: { art: 'fresh' }, grocery: { art: 'food' },
  farm: { kit: { ...MID, sofa: 'home_sofa_leather' }, art: 'farm' },
  shopfloor: { kit: { ...MID, chair: 'hd_var_acad_chair_student_b' }, art: 'farm' },
  auto: { kit: { ...NEW, arm: 'hd_var_acad_chair_lounge_b' }, art: 'city' },
  sport: { kit: { ...NEW, chair: 'hd_var_acad_chair_student_b' }, art: 'studio' },
  admin: { art: 'campus' },
  safety: { kit: { ...MID, chair: 'hd_var_acad_chair_student_a' } },
};

const OAK = 0x6e4a2e, WALNUT = 0x4e3424, WHITE = 0xeeeae2;

const OF_BUILDING: Record<string, Trade> = {
  government: 'civic', transit: 'civic', police: 'police', fire_station: 'works', post_office: 'post', funeral: 'church', community: 'campus',
  apartments: 'flats', mixed_use: 'flats', dorm: 'dorm', shelter: 'dorm', greek: 'greek', hotel: 'hotel',
  academic: 'campus', library: 'campus', union: 'campus', dining_hall: 'campus', research: 'science', arts: 'culture',
  worship: 'church', museum: 'culture', theater: 'culture', bank: 'bank', clinic: 'clinic', hospital: 'clinic', veterinary: 'clinic', pharmacy: 'clinic',
  auto: 'works', workshop: 'works', warehouse: 'works', utility: 'works', barn: 'works', greenhouse: 'works', drill: 'works', parking: 'works',
  shop: 'shop', grocery: 'shop', restaurant: 'shop', cafe: 'shop', bar: 'shop', salon: 'shop', laundry: 'shop', strip: 'shop',
};

export function tradeOf(f: Floor, r: PRoom, w: Work = workOf(f, r)): Trade {
  if (r.kind === 'living' || r.kind === 'apartment') return 'home';
  const s = r.src, own = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase(), house = `${f.b.name ?? ''}`.toLowerCase(), { id, building } = w.purpose;
  if (id === 'preschool' || id === 'nursery' || /infant|toddler|nursery|pre-?school|pre-?k\b|kindergarten|day ?care|child ?care|head start|montessori/.test(`${own} ${house}`)) return 'nursery';
  if (id === 'church_classroom' || (w.line === 'faith' && !w.tenant)) return 'church';
  if (/elementary|primary school|middle school|junior high|boys (&|and) girls|children'?s ministry|lab school|grade school|kidstime|kids' /.test(`${own} ${house}`) && !/teach|methods/.test(own)) return 'school';
  if (building === 'office' && f.b.kind === 'academic' && w.line === 'faculty') return 'campus';
  if (building === 'school' || (r.kind === 'classroom' && (/teaching space used by/.test(own) || (building === 'office' && f.b.kind === 'academic')))) return 'campus';
  if (building === 'house') return r.kind === 'office' ? 'business' : 'greek';
  if (w.tenant) {
    if (w.line === 'medical' || w.line === 'vet' || w.line === 'therapy') return 'clinic';
    if (w.purpose.trade === 'bank') return 'bank';
    if (w.line === 'auto' || w.line === 'shopfloor') return 'works';
    if (w.line === 'retail' || w.line === 'food' || w.line === 'grocery' || w.line === 'beauty') return r.kind === 'office' ? 'business' : 'shop';
  }
  const t = building === 'community' && f.b.kind !== 'academic' ? 'business' : OF_BUILDING[building] ?? 'business';
  if (t === 'campus' && (w.line === 'lab' || w.line === 'tech')) return 'science';
  if (t === 'shop' && r.kind === 'office') return 'business';
  if (t === 'greek' && r.kind === 'office') return 'business';
  return t;
}

export function styleOf(f: Floor, r: PRoom, type: Type): Style {
  const work = workOf(f, r), trade = tradeOf(f, r, work), line: Line = trade === 'home' ? 'plain' : work.line, h = hash(f.b.id), u = hash(`${f.b.id}/${r.src.unit ?? r.src.id}`), pick = hash(`folk/${f.b.id}/${r.src.unit ?? r.src.id}`) % 4;
  const one = <V>(l: V[], k = h) => l[k % l.length];
  const settled = /senior|retire|assisted|family|graduate/.test(`${f.b.name ?? ''} ${f.tenants?.map((t) => t.subcategory).join(' ') ?? ''}`.toLowerCase());
  const folk = settled ? (pick % 2) * 3 : pick;
  const old = /campus|church|greek|civic|culture/.test(trade) || (trade === 'science' && h % 3 === 0);
  let kit: Record<string, string> = old ? OLD : trade === 'business' || trade === 'works' || trade === 'post' ? one([MID, NEW]) : NEW;
  let art = ART.calm;
  const walls = one([0xe6dcc8, 0xd9dccf, 0xe8dfd0, 0xd6d9d8, 0xe4d6c2]);
  let look: Look = { floor: 'carpet', fc: one([0x7a7068, 0x6c7078, 0x857868, 0x6e7468]), wall: 'painted_drywall', wc: walls, ceiling: 'acoustic_tile', trim: 0x5c5048, wainscot: 0 };
  switch (trade) {
    case 'campus': case 'science': art = ART[trade]; break;
    case 'school': case 'nursery': kit = { ...MID, chair: 'hd_var_acad_chair_student_a' }; art = ['academic_coneflowers', 'home_good_company', 'cafe_citrus', 'home_bouquet']; break;
    case 'church': art = ART.grand; kit = { ...OLD, chair: 'hd_venues_banquet_chair', pupil: 'hd_var_acad_chair_library_a' }; break;
    case 'greek': art = ART.grand; break;
    case 'civic': case 'culture': art = ART.grand; break;
    case 'police': kit = { ...MID, chair: 'hd_var_acad_chair_student_a' }; break;
    case 'hotel': kit = { ...NEW, sofa: 'hd_var_home_sofa_b', arm: 'hd_var_home_armchair_a', rug: 'hd_var_home_rug_b' }; art = ART.fresh; break;
    case 'flats': case 'dorm': art = ART.fresh; if (trade === 'dorm') kit = { ...NEW, table: 'uiuc_ike_dining_table' }; break;
    case 'home': {
      kit = { ...one(HOMES), chair: one(HOMES, h + folk).chair, rug: one(HOMES, h + folk * 2).rug, ...FOLK[folk].kit };
      art = FOLK[folk].art; break;
    }
    case 'bank': kit = { ...OLD, sofa: 'hd_var_acad_sofa_lounge_a', arm: 'hd_var_acad_chair_lounge_a' }; art = ART.campus; break;
    case 'works': kit = { ...MID, sofa: 'home_sofa_leather', chair: 'hd_var_acad_chair_student_a' }; art = ['bar_farm_sunset', 'home_canyon', 'home_lake_dusk']; break;
    case 'business': case 'post': case 'clinic': case 'shop': break;
    default: { const never: never = trade; return never; }
  }
  if (trade !== 'school' && trade !== 'nursery' && trade !== 'home') {
    const house = `${f.b.name ?? ''} ${r.src.use ?? ''}`.toLowerCase(), by = LINES[line];
    if (by) {
      if (by.kit) kit = { ...by.kit, pupil: kit.pupil, sdesk: kit.sdesk };
      if (by.art) art = ART[by.art];
    }
    if (line === 'lab' && /astronom|observator|physic/.test(house)) art = ART.space;
    else if (line === 'lab' && /natural|plant|crop|soy|animal|entomolog|horticult|water|agri/.test(house)) art = ART.nature;
    if (/asian|japan|chinese/.test(`${house} ${work.tenant?.subcategory ?? ''}`.toLowerCase())) art = ART.east;
  }
  if (old) look = { ...look, floor: 'hardwood', fc: undefined, wc: one([0xe8dcc4, 0xdcd6c0, 0xe2d2b8]), trim: OAK, rail: OAK };
  if (type === 'office') {
    if (old) look = { ...look, ceiling: 'painted_plaster', wainscot: 0x7a5636, rail: undefined };
    if (line === 'law' || line === 'faith') look = { ...look, floor: 'hardwood', fc: undefined, trim: OAK, rail: undefined, wainscot: 0x6a4630 };
    else if (line === 'shopfloor' || line === 'auto' || line === 'farm' || line === 'grocery' || line === 'food') look = { ...look, floor: 'vinyl_tile', fc: undefined, wall: line === 'food' || line === 'grocery' ? 'painted_drywall' : 'painted_block', rail: undefined, wainscot: 0 };
    else if (line === 'design' || line === 'media') look = { ...look, floor: 'polished_concrete', fc: undefined, rail: undefined, wainscot: 0 };
    if (trade === 'works' && line === 'plain') look = { ...look, floor: 'vinyl_tile', fc: undefined, wall: 'painted_block' };
    if (trade === 'clinic') look = { ...look, floor: 'luxury_vinyl_plank', fc: undefined };
  } else if (type === 'classroom') {
    look = { ...look, ceiling: 'acoustic_tile', rail: undefined, wc: one([0xe8e0cc, 0xdfe2d4, 0xe6dccc]) };
    if (trade === 'school' || trade === 'nursery') look = { ...look, floor: 'vinyl_tile', fc: undefined, wc: one([0xe9dcc0, 0xd8e0d0, 0xe6d6c4, 0xd9dde2], hash(r.src.id)), rail: one([0x8a9c88, 0x8c9aa8, 0xb09a78]) };
    else if (trade === 'science' || trade === 'works') look = { ...look, floor: 'vinyl_tile', fc: undefined };
  } else if (type === 'living') {
    look = trade === 'home'
      ? { floor: one(['hardwood', 'wood_plank', 'luxury_vinyl_plank']), wall: 'painted_drywall', wc: one([0xe6dccb, 0xc9d6c8, 0xe8ddd0, 0xcdd5de, 0xe3cbb4, 0xdccfc0, 0xd9c9c6], u >>> 3), ceiling: 'painted_plaster', trim: WHITE, wainscot: 0 }
      : { floor: 'hardwood', wall: 'painted_plaster', wc: one([0xd8c4a0, 0xc8c8b0, 0xdcc8b0]), ceiling: 'painted_plaster', trim: WALNUT, wainscot: 0x6a4630, lamp: r.h > 3 ? 'drum' : undefined };
  } else {
    const hard = { ...look, fc: undefined, ceiling: 'painted_plaster', lamp: 'drum' as const };
    if (old) look = { ...hard, floor: trade === 'greek' || trade === 'church' ? 'hardwood' : 'terrazzo', trim: WALNUT, rail: undefined, wainscot: 0x6a4630, lamp: r.h > 3.6 && r.area > 60 ? 'chandelier' : 'drum' };
    else if (trade === 'clinic') look = { ...look, floor: 'luxury_vinyl_plank', fc: undefined, wc: 0xe2ddd0, rail: 0x9a8468 };
    else if (trade === 'hotel' || trade === 'flats' || trade === 'dorm') look = { ...hard, floor: 'wood_plank', wc: 0xe4d8c4, trim: WALNUT, lamp: r.h > 3.2 ? 'pendant' : 'drum' };
    else if (trade === 'bank') look = { ...hard, floor: 'marble', wc: 0xe6dccb, trim: WALNUT, wainscot: 0x5e4030 };
    else look = { ...hard, floor: one(['tile_large_light', 'terrazzo', 'wood_plank']), lamp: r.area > 30 ? 'drum' : undefined };
    if (r.h < 2.9) look.lamp = undefined;
  }
  return { trade, line, work, kit, folk, art: art.map((a) => `hd_art_${a}`), look };
}
