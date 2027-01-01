
import type { XZ } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import type { Item } from '../furnish.ts';
import { clamp, rCenter, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { eraOf } from './kits.ts';
import type { Floor } from './pass.ts';
import { PI, Q, Room, ahead, dist, scaled, type Dress, type Group, type Kit, type Lay, type Made, type Put, type Spec, type Where } from './tpl-d-kit.ts';

type Trade = 'studio' | 'classic' | 'agency' | 'campus' | 'research' | 'clinic' | 'media' | 'design'  | 'works' | 'safety' | 'sport';
type Pod = 'bench' | 'screened' | 'shared' | 'facing' | 'drafting';

interface Style {
  pod: Pod; desk: string; chair: string; screen: string;
  meet: string; guest: string; sofa: string; lounge: string; low: string; rug: string;
  board: string; tv: string; art: string[];
  bench?: boolean; notices?: boolean; bar?: boolean;
  early?: boolean;
  extras: Spec[];
  look: Look; feature: Look; mat: Look; warm: number;
}

const ART = (...l: string[]) => l.map((a) => (a.startsWith('hd_') ? a : `hd_art_${a}`));
const STYLES: Record<Trade, Style> = {
  studio: {
    pod: 'bench', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_a', screen: 'hd_var_acad_monitor_keyboard_a',
    meet: 'com_table_communal', guest: 'hd_var_com_chair_shell_a', sofa: 'hd_var_acad_sofa_lounge_b', lounge: 'hd_var_acad_chair_lounge_b', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    board: 'hd_var_acad_whiteboard_b', tv: 'hd_var_acad_wall_display_b', art: ART('academic_ember_abstract', 'academic_colonnade', 'home_blush_abstract', 'hd_hall_framed_print'),
    extras: [['com_foosball', 'custom']], bar: true,
    look: { floor: 'luxury_vinyl_plank', wall: 'wall_paint', wc: 0xe8e6e0, ceiling: 'painted_plaster', cc: 0xe6e4de, trim: 0x34363a, frame: 0x34363a, wainscot: 0, lamp: 'pendant' },
    feature: { wall: 'wood_slat' }, mat: { floor: 'carpet', fc: 0x5c6c78 }, warm: 0.6,
  },
  classic: {
    pod: 'facing', desk: 'hd_var_acad_desk_office_b', chair: 'hd_var_acad_chair_conference_a', screen: 'acad_monitor_keyboard',
    meet: 'hd_var_acad_table_group_study_a', guest: 'hd_var_acad_chair_library_b', sofa: 'hd_var_acad_sofa_lounge_a', lounge: 'hd_var_acad_chair_lounge_a', low: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    board: 'acad_whiteboard', tv: 'acad_wall_display', art: ART('academic_river_valley', 'bar_tall_ships', 'academic_ink_mountains', 'bar_farm_sunset'),
    extras: [['acad_bookshelf_office', 'bookshelf'], ['acad_bookshelf_office', 'bookshelf']],
    look: { floor: 'hardwood', wall: 'wall_paint', wc: 0xe2d8c4, ceiling: 'painted_plaster', cc: 0xeee8dc, trim: 0x5a3a22, frame: 0x5a3a22, wainscot: 0x6e4a2e, lamp: 'drum' },
    feature: { wall: 'wall_paint', wc: 0x5e7064 }, mat: { floor: 'carpet', fc: 0x6e4a44 }, warm: 0.8,
  },
  agency: {
    pod: 'screened', desk: 'acad_desk_office', chair: 'acad_chair_task', screen: 'hd_var_acad_monitor_keyboard_b',
    meet: 'acad_table_group_study', guest: 'hd_var_acad_chair_student_b', sofa: 'acad_sofa_lounge', lounge: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug',
    board: '', tv: 'acad_wall_display', art: ART('academic_coneflowers', 'home_lake_dusk', 'academic_colonnade', 'home_cove'),
    extras: [['acad_bookshelf_office', 'bookshelf']], bench: true, notices: true,
    look: { floor: 'carpet', fc: 0x8a847c, wall: 'wall_paint', wc: 0xe4e2da, ceiling: 'ceiling_tile', trim: 0x4a4c50, frame: 0x6a5a4a, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'wall_paint', wc: 0x6f8498 }, mat: { floor: 'luxury_vinyl_plank' }, warm: 0.55,
  },
  campus: {
    pod: 'screened', desk: 'acad_desk_office', chair: 'hd_var_acad_chair_task_b', screen: 'acad_monitor_keyboard',
    meet: 'hd_var_acad_table_group_study_b', guest: 'hd_var_acad_chair_library_a', sofa: 'hd_var_acad_sofa_lounge_b', lounge: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug',
    board: 'hd_var_acad_whiteboard_b', tv: 'hd_var_acad_wall_display_a', art: ART('academic_lecture', 'academic_coneflowers', 'academic_colonnade', 'academic_star_chart'),
    extras: [['acad_bookshelf_office', 'bookshelf']], notices: true,
    look: { floor: 'carpet', fc: 0x7c7a80, wall: 'wall_paint', wc: 0xe8e2d4, ceiling: 'ceiling_tile', trim: 0x5a4030, frame: 0x7a5a3c, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'wall_paint', wc: 0x56688a }, mat: { floor: 'luxury_vinyl_plank' }, warm: 0.65,
  },
  research: {
    pod: 'shared', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_a', screen: 'hd_var_acad_monitor_keyboard_b',
    meet: 'hd_var_acad_table_group_study_b', guest: 'hd_var_acad_chair_student_b', sofa: 'acad_sofa_lounge', lounge: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'hd_var_home_rug_a',
    board: 'hd_var_acad_whiteboard_a', tv: 'hd_var_acad_wall_display_a', art: ART('academic_nebula', 'academic_star_chart', 'academic_lecture', 'academic_colonnade'),
    extras: [['acad_server_rack', 'server_rack'], ['acad_bookshelf_office', 'bookshelf']], bar: true,
    look: { floor: 'polished_concrete', wall: 'wall_paint', wc: 0xe6e8e6, ceiling: 'ceiling_tile', trim: 0x3a3e44, frame: 0x3a3e44, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'wall_paint', wc: 0x4f7a80 }, mat: { floor: 'carpet', fc: 0x56606c }, warm: 0.5,
  },
  clinic: {
    pod: 'screened', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_b', screen: 'hd_var_acad_monitor_keyboard_a',
    meet: 'acad_table_group_study', guest: 'hd_var_com_chair_shell_b', sofa: 'hd_var_acad_sofa_lounge_b', lounge: 'hd_var_acad_chair_lounge_b', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    board: 'acad_whiteboard', tv: 'hd_var_acad_wall_display_b', art: ART('home_lake_dusk', 'home_cove', 'academic_coneflowers', 'home_bouquet'),
    extras: [['hd_clinic_cart', 'custom'], ['acad_sink_cabinet', 'sink']], bench: true, early: true,
    look: { floor: 'luxury_vinyl_plank', wall: 'wall_paint', wc: 0xe2e8e4, ceiling: 'ceiling_tile', trim: 0x6a7478, frame: 0x9a8064, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'wall_paint', wc: 0x7fa39c }, mat: { floor: 'carpet', fc: 0x6a7c84 }, warm: 0.55,
  },
  media: {
    pod: 'bench', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_a', screen: 'hd_var_acad_monitor_keyboard_b',
    meet: 'com_table_communal', guest: 'hd_var_com_chair_metal_cafe_b', sofa: 'hd_var_home_sofa_b', lounge: 'hd_var_acad_chair_lounge_b', low: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    board: '', tv: 'acad_wall_display', art: ART('bar_night_street', 'bar_jazz_stage', 'academic_ember_abstract', 'home_canyon'),
    extras: [['util_mixing_console', 'custom'], ['util_speaker', 'custom'], ['util_camera', 'custom']], bar: true, early: true,
    look: { floor: 'polished_concrete', wall: 'wall_paint', wc: 0xdedad2, ceiling: 'painted_plaster', cc: 0xc8c6c2, trim: 0x2c2c2e, frame: 0x2c2c2e, wainscot: 0, lamp: 'track' },
    feature: { wall: 'acoustic_panel' }, mat: { floor: 'carpet', fc: 0x7a4a40 }, warm: 0.65,
  },
  design: {
    pod: 'drafting', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_a', screen: 'hd_var_acad_monitor_keyboard_a',
    meet: 'com_table_communal', guest: 'hd_var_com_chair_shell_a', sofa: 'hd_var_acad_sofa_lounge_b', lounge: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'hd_var_home_rug_a',
    board: 'hd_var_acad_whiteboard_b', tv: 'hd_var_acad_wall_display_a', art: ART('academic_colonnade', 'academic_ember_abstract', 'academic_ink_mountains'),
    extras: [['util_flat_file', 'cabinet'], ['util_easel', 'easel'], ['util_easel', 'easel']], bar: true, early: true,
    look: { floor: 'wood_plank', wall: 'wall_paint', wc: 0xeeece6, ceiling: 'painted_plaster', cc: 0xe8e6e0, trim: 0x34363a, frame: 0x34363a, wainscot: 0, lamp: 'track' },
    feature: { wall: 'wood_slat' }, mat: { floor: 'carpet', fc: 0x8a8478 }, warm: 0.6,
  },
  works: {
    pod: 'screened', desk: 'acad_desk_office', chair: 'acad_chair_task', screen: 'hd_var_acad_monitor_keyboard_b',
    meet: 'acad_table_group_study', guest: 'hd_var_acad_chair_student_b', sofa: 'home_sofa_leather', lounge: 'acad_chair_lounge', low: 'home_coffee_table', rug: 'home_rug',
    board: '', tv: 'acad_wall_display', art: ART('academic_colonnade', 'bar_farm_sunset', 'home_canyon'),
    extras: [['util_workbench', 'workbench'], ['util_tool_cabinet', 'cabinet'], ['util_storage_shelf', 'shelf']], notices: true, early: true,
    look: { floor: 'sealed_concrete', wall: 'painted_block', wc: 0xdcd8cc, ceiling: 'ceiling_tile', trim: 0x3c3c3c, frame: 0x5a5e62, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'painted_block', wc: 0x8a7a64 }, mat: { floor: 'carpet', fc: 0x5a5c60 }, warm: 0.55,
  },
  safety: {
    pod: 'screened', desk: 'acad_desk_office', chair: 'acad_chair_task', screen: 'hd_var_acad_monitor_keyboard_b',
    meet: 'acad_table_conference', guest: 'hd_var_acad_chair_student_b', sofa: 'acad_sofa_lounge', lounge: 'acad_chair_lounge', low: 'acad_table_coffee', rug: 'home_rug',
    board: '', tv: 'hd_var_acad_wall_display_b', art: ART('academic_colonnade', 'bar_farm_sunset', 'home_lake_dusk'),
    extras: [['acad_lockers', 'lockers'], ['acad_storage_cabinet', 'cabinet'], ['acad_trophy_case', 'display_case']], bench: true, notices: true, early: true,
    look: { floor: 'vinyl_tile', wall: 'painted_block', wc: 0xdcdcd4, ceiling: 'ceiling_tile', trim: 0x2e3440, frame: 0x3a4250, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'painted_block', wc: 0x4a5a74 }, mat: { floor: 'carpet', fc: 0x4e5666 }, warm: 0.5,
  },
  sport: {
    pod: 'bench', desk: 'hd_var_acad_desk_office_a', chair: 'hd_var_acad_chair_task_a', screen: 'hd_var_acad_monitor_keyboard_a',
    meet: 'hd_var_acad_table_group_study_b', guest: 'hd_var_com_chair_shell_b', sofa: 'hd_var_acad_sofa_lounge_a', lounge: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'home_rug',
    board: '', tv: 'acad_wall_display', art: ART('home_canyon', 'academic_ember_abstract', 'home_lake_dusk'),
    extras: [['acad_trophy_case', 'display_case'], ['acad_lockers', 'lockers']], notices: true, early: true,
    look: { floor: 'carpet', fc: 0x4c5870, wall: 'wall_paint', wc: 0xe8e6e0, ceiling: 'ceiling_tile', trim: 0x1e2c48, frame: 0x1e2c48, wainscot: 0, lamp: 'troffer' },
    feature: { wall: 'wall_paint', wc: 0xc8602e }, mat: { floor: 'luxury_vinyl_plank' }, warm: 0.6,
  },
};

const textOf = (f: Floor, r: PRoom) => {
  const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  return { t, text: `${r.src.name ?? ''} ${r.src.use ?? ''} ${t?.name ?? ''} ${t?.category ?? ''} ${t?.subcategory ?? ''}`.toLowerCase() };
};

const NAMED: [RegExp, Trade][] = [
  [/newsroom|record label|broadcast|\bmedia\b|\bradio\b|publishing|archive press|journalism|wcia|daily illini/, 'media'],
  [/police|public safety|sheriff|fire (station|dep)/, 'safety'],
  [/architect|design (studio|agency|workspace)|art (&|and) design|sign shop|signarama|creative/, 'design'],
  [/contractor|plumb|heating|hvac|construction|physical plant|power plant|maintenance|supply company|auto (repair|body)|bike center/, 'works'],
  [/clinic|medical|health|dental|dentist|hospital|pediatric|veterinar/, 'clinic'],
  [/software|\btech\b|innovation|robotic|cowork|collaborat|engineer|analytic|digital|startup|\bit services|marketing/, 'studio'],
  [/financ|\bbank\b|credit union|invest|insur|legal|\blaw\b|attorney|account|wealth|venture capital|realty|real estate|brokerage|sales desks|auto park/, 'classic'],
  [/state agency|state regional|government|city (of|hall|building)|county|human resources|courthouse/, 'agency'],
];
const named = (t: string) => NAMED.find(([re]) => re.test(t.toLowerCase()))?.[1];

export function tradeOf(f: Floor, r: PRoom, v: number): Trade {
  const school = /^(academic|research|library|union|dorm)$/.test(f.use), campus = school || /^(worship|civic|apartments)$/.test(f.use);
  const lone = !campus && f.tenants?.length === 1 && f.tenants[0].category !== 'apartments' ? f.tenants[0] : undefined;
  const t = (r.src.tenant ? f.tenant(r.src.tenant) : undefined) ?? lone;
  const era = eraOf(f), host = (f.b.name ?? f.L.name ?? '').toLowerCase(), kind = String(f.L.kind || f.b.kind || '').toLowerCase();
  const words = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  if (/newsroom|broadcast/.test(words)) return 'media';
  if (t?.category && !(school && !/office|bank|health|service/.test(t.category))) {
    const own = named(`${t.category} ${t.subcategory ?? ''}`) ?? named(t.name ?? '');
    if (own) return own;
  }
  if (/design (studio|workspace)/.test(words)) return 'design';
  if (/athletic|football|basketball/.test(host) || f.use === 'gym' || f.use === 'arena' || f.use === 'stadium') return 'sport';
  if (f.use === 'medical') return 'clinic';
  if (f.use === 'industrial' || /workshop|warehouse|utility/.test(kind)) return 'works';
  if (f.use === 'arts' && !/music|perform/.test(host)) return named(host) === 'media' ? 'media' : 'design';
  if (!school) {
    const own = named(host) ?? named(words);
    if (own) return own;
    if (f.use === 'civic' || kind === 'civic') return 'agency';
    if (kind === 'bank') return 'classic';
  } else if (/police|public safety/.test(host)) return 'safety';
  else if (/state regional/.test(host)) return 'agency';
  else if (/architecture|art (&|and) design|center for design/.test(host)) return 'design';
  if (f.use === 'research') return 'research';
  if (era === 'classic' || f.use === 'worship') return f.use === 'academic' && v % 2 ? 'campus' : 'classic';
  if (school) return 'campus';
  if (era === 'modern') return 'studio';
  return (['studio', 'agency', 'campus'] as const)[v % 3];
}

const DESKTOPS = ['hd_clutter_office_paperwork', 'hd_clutter_office_meeting', 'hd_clutter_office_plant'];

function layPress(f: Floor, r: PRoom, K: Kit, kept: Item[]): Made | undefined {
  const desk = K.get(['hd_var_acad_desk_office_a', 'desk']), chair = K.get(['hd_var_acad_chair_task_a', 'office_chair']);
  if (!desk || !chair) return undefined;
  const M = new Room(f, r, K, 1, kept), screen = K.get(['hd_var_acad_monitor_keyboard_a', 'computer']), seats: Item[] = [];
  const glass = (p: XZ) => r.windows.reduce((m, w) => Math.min(m, dist(p, w.at)), 20);
  M.one(K.get(['util_mixing_console', 'custom']), { gap: 0.3, front: 0.8, score: glass });
  for (let i = 0; i < clamp(Math.floor(r.area / 9), 2, 10); i++) {
    const L = M.lay().back(desk).on(desk, 0, desk.d / 2, 0, screen, -0.1, 0.02).seat(desk, 0, desk.d / 2, 0, chair, 0, 0.25);
    const p = M.G.wall(L.done(), { gap: 0.1, front: 0.6, score: glass });
    if (!p) break;
    seats.push(...p.items.filter((q) => q.seat));
  }
  if (!seats.length) return undefined;
  M.one(K.get(['util_speaker', 'custom']), { gap: 0.2, front: 0.4 });
  M.one(K.get(['acad_filing_cabinet_lateral', 'cabinet']), { gap: 0.2, front: 0.6 });
  M.hangAny(K.get(['acad_wall_display', 'wall_tv']), 1.3, (q) => -glass(q), 0.8, 0.6);
  M.hangAny(scaled(K.get(['acad_bulletin_board', 'board']), 0.85), 1.1, () => 0, 0.8, 0.6);
  M.sit(seats, Math.min(4, Math.ceil(seats.length / 2)));
  return M.finish({ look: { ...STYLES.sport.look }, warm: 0.6, power: 1.12 });
}

export function layOffice(f: Floor, r: PRoom, K: Kit, v: number, kept: Item[]): Made | undefined {
  if (r.src.kind === 'press_box') return layPress(f, r, K, kept);
  const S = STYLES[tradeOf(f, r, v)];
  const look: Look = { ...S.look };
  if (r.h < 2.9 && (look.lamp === 'pendant' || look.lamp === 'track' || look.lamp === 'drum')) look.lamp = 'recessed';
  const d: Dress = { look, warm: S.warm, power: 1.12 };
  let best: { M: Room; n: number } | undefined;
  for (const tight of [r.area < 60 ? 1 : 0, 2]) {
    const M = new Room(f, r, K, tight, kept), n = attempt(M, S, v);
    if (n > (best?.n ?? 0)) best = { M, n };
    if (n >= Math.max(2, Math.min(6, r.area / 22))) break;
  }
  return best?.M.finish(d);
}

function attempt(M: Room, S: Style, v: number): number {
  const { K, r, G } = M, A = r.area;
  const desk = K.get([S.desk, 'desk'], ['acad_desk_office', 'desk']), chair = K.get([S.chair, 'office_chair'], ['acad_chair_task', 'office_chair']);
  const screen = K.get([S.screen, 'computer'], ['acad_monitor_keyboard', 'computer']);
  if (!desk || !chair) return 0;
  const guest = K.get([S.guest, 'chair'], ['acad_chair_student', 'chair']) ?? chair;
  const clutter = (id?: string) => K.get([id ?? M.pick(DESKTOPS), 'custom']);
  const art = (i: number, k = 1.15) => scaled(K.get([S.art[(v + i) % 3], 'art']), k);
  const plant = K.get(['home_plant', 'plant']);
  const c = rCenter(r.inner), b = r.inner, longX = rw(b) >= rd(b), L0 = Math.max(rw(b), rd(b)), S0 = Math.min(rw(b), rd(b));
  const axis: XZ = longX ? [1, 0] : [0, 1], sgn = (c[0] - M.door[0]) * axis[0] + (c[1] - M.door[1]) * axis[1] >= 0 ? 1 : -1;
  const end = (k: number): XZ => [c[0] + axis[0] * sgn * k * L0 / 2, c[1] + axis[1] * sgn * k * L0 / 2];
  const farEnd = end(0.7), nearEnd = end(-0.7);
  const { text } = textOf(M.f, r);

  const work: Item[] = [], meetSeats: Item[] = [];
  let places = 0;
  const took = (p: Put | null) => {
    for (const it of p?.items ?? []) { if (it.kind === 'desk') places++; if (it.kind === 'office_chair') work.push(it); }
    return p;
  };
  const station = (L: Lay, x: number, z: number, a: number) => {
    L.put(desk, x, z, a).on(desk, x, z, a, screen, -0.12, 0.02);
    if (M.R() < 0.6) L.on(desk, x, z, a, clutter(), 0.5, 0.02, (M.R() - 0.5) * 0.4);
    return L.seat(desk, x, z, a, chair, -0.1, 0.26, (M.R() - 0.5) * 0.35);
  };
  const single = () => station(M.lay(), 0, desk.d / 2, 0).done();
  const pair = () => { const L = M.lay(), o = desk.w / 2 + 0.02; station(L, -o, desk.d / 2, 0); station(L, o, desk.d / 2, 0); return L.done(); };
  const divider = scaled(K.get(['acad_cubicle_partition', 'custom']), 1, 0.7, 1);
  const pod = (cols: number): Group | null => {
    const L = M.lay();
    const spine = S.pod === 'screened' && divider ? 0.05 : 0.01;
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * (desk.w + 0.03);
      if (spine > 0.02) L.put(divider, x, 0, 0);
      station(L, x, spine + desk.d / 2, 0); station(L, x, -spine - desk.d / 2, PI);
    }
    return L.done();
  };
  const table = (t: Item | null, seat: Item, top: (L: Lay, t: Item) => void, ends = false): Group | null => {
    if (!t) return null;
    const L = M.lay().put(t);
    if (Math.abs(t.w - t.d) < 0.1) {
      const k = t.w / 2 + 0.25;
      L.put(seat, 0, k, PI).put(seat, 0, -k, 0);
      if (t.w > 0.9 || ends) L.put(seat, k, 0, -Q).put(seat, -k, 0, Q);
    } else {
      const n = Math.max(1, Math.round(t.w / 0.85));
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (t.w / n); L.seat(t, 0, 0, 0, seat, x, 0.25).seat(t, 0, 0, PI, seat, x, 0.25); }
      if (ends) L.put(seat, t.w / 2 + 0.3, 0, -Q).put(seat, -t.w / 2 - 0.3, 0, Q);
    }
    top(L, t);
    return L.done();
  };
  const mat = (p: Put | null, pad = 0.35) => {
    if (p) M.mats.push({ box: [p.box.x0 - pad, p.box.z0 - pad, p.box.x1 + pad, p.box.z1 + pad], look: S.mat });
    return p;
  };
  const roomy: Where = { gap: 1.0, wall: 0.8 };

  const front = r.src.kind === 'admin_suite' || /main office|reception|advis|customer|counsel|aid|intake|front|career|department/.test(text);
  let host: Item | undefined;
  const rec = K.get(['acad_reception_desk', 'reception']);
  if (rec && A > 90 && S0 > 6.5 && front) {
    const L = M.lay().put(rec, 0, 1.3).put(chair, 0.2, 1.3 - rec.d / 2 - 0.35, 0);
    const g = L.done();
    if (g) g.z0 = 0;
    const p = G.wall(g, { gap: 0.8, front: 1.4, score: (q, n) => Math.abs(dist(q, M.door) - 4) + 4 * (n[0] * M.into[0] + n[1] * M.into[1]) + (dist(q, M.door) > 7 ? 50 : 0) });
    if (p) { host = p.items[0]; M.sit([p.items[1]], 1); }
  }
  if (front && A > 40) {
    const wait = S.bench ? K.get(['com_waiting_chairs', 'bench']) : K.get([S.lounge, 'armchair']);
    const L = M.lay();
    if (wait && wait.w > 1.5) L.back(wait);
    else if (wait) { const side = K.get(['home_end_table_glass', 'custom']); L.back(wait, -0.8).back(wait, 0.8).back(side, 0); }
    const w = G.wall(L.done(), { gap: 0.3, front: 0.8, near: M.door });
    if (w) M.hangAny(art(0), 1.3, (q) => dist(q, w.p), 0.5);
  }

  let meet: Put | null = null;
  const big = A > 150 ? K.get(['acad_table_conference', 'conference_table']) : K.get([S.meet, 'table']);
  const small = K.get(['home_dining_table_round', 'table']);
  const papers = (L: Lay, t: Item) => { L.on(t, 0, 0, 0, clutter('hd_clutter_office_meeting'), -t.w * 0.2, 0.1); if (t.w > 1.5) L.on(t, 0, 0, PI, clutter('hd_clutter_study_laptop'), -t.w * 0.2, 0.15); };
  const meetAt = host || S0 < 6 || (v + r.i) % 2 ? farEnd : nearEnd;
  if (A > 45) {
    meet = G.floor(table(big, guest, papers, A > 150), { ...roomy, near: meetAt }) ?? G.floor(table(small, guest, papers), { gap: 0.8, wall: 0.6, near: meetAt });
    if (meet) { mat(meet); meetSeats.push(...meet.items.filter((i) => i.seat)); }
  }

  const sofa = K.get([S.sofa, 'sofa']), arm = K.get([S.lounge, 'armchair']), low = K.get([S.low, 'coffee_table']);
  let rest: Put | null = null;
  if (sofa && low && A > 55 && S0 > 4.5) {
    const L = M.lay().back(sofa), z = sofa.d + 0.4 + low.d / 2;
    L.put(low, 0, z).on(low, 0, z, 0, clutter('hd_clutter_living_coffee_table'));
    if (arm && A > 90) L.put(arm, sofa.w / 2 + 0.35, z + 0.2, -Q - 0.3);
    const at = meetAt === farEnd ? nearEnd : farEnd;
    rest = G.wall(L.done(), { gap: 0.6, front: 0.6, near: at });
    if (!rest) { const L2 = M.lay().back(sofa); L2.put(low, 0, z).on(low, 0, z, 0, clutter('hd_clutter_living_coffee_table')); rest = G.wall(L2.done(), { gap: 0.4, front: 0.5, near: at }); }
    if (rest) { const s = rest.items[0]; M.rug(K.get([S.rug, 'rug']), ahead(s, 1.1), s.yaw, 1.25); }
  }

  if (A > 220) {
    const mid = K.get([S.meet, 'table']);
    for (const k of A > 450 ? [-0.3, 0.35] : [0.1]) {
      const at: XZ = [end(k)[0] + axis[1] * S0 * 0.2 * (k > 0 ? 1 : -1), end(k)[1] + axis[0] * S0 * 0.2 * (k > 0 ? 1 : -1)];
      if (sofa && low) {
        const L = M.lay().put(low).on(low, 0, 0, 0, clutter('hd_clutter_living_coffee_table'));
        const o = low.d / 2 + 0.45 + sofa.d / 2;
        L.put(sofa, 0, -o, 0).put(sofa, 0, o, PI);
        const p = G.floor(L.done(), { gap: 1.4, wall: 1.5, near: at });
        if (p) { M.rug(K.get([S.rug, 'rug']), p.p, p.items[0].yaw, 1.5); continue; }
      }
      mat(G.floor(table(mid, guest, papers), { gap: 1.4, wall: 1.5, near: at }));
    }
  }

  let cafe: Item | undefined;
  if (A > 50) {
    const bar = S.bar ? K.get(['com_coffee_bar', 'custom']) : null;
    const run = K.get(['home_counter_run', 'kitchen_counter']);
    const L = M.lay();
    if (bar) L.back(bar);
    else if (run) L.back(run).on(run, 0, run.d / 2, 0, clutter('hd_clutter_cafe_counter_cups'), -0.45).on(run, 0, run.d / 2, 0, clutter('home_microwave'), 0.5, -0.05);
    cafe = G.wall(L.done(), { gap: 0.3, front: 1.0, far: M.door })?.items[0];
    if (!cafe && bar && run) cafe = G.wall(M.lay().back(run).on(run, 0, run.d / 2, 0, clutter('hd_clutter_cafe_counter_cups'), -0.3).done(), { gap: 0.3, front: 0.9, far: M.door })?.items[0];
    if (cafe && A > 130) {
      const hi = K.get(['hd_var_com_table_high_a', 'high_table']), stool = K.get(['hd_var_com_stool_bar_b', 'stool']);
      if (hi && stool) for (let i = 0; i < (A > 250 ? 2 : 1); i++) G.floor(table(hi, stool, (l, t) => l.on(t, 0, 0, 0, clutter('hd_clutter_cafe_takeaway'))), { gap: 0.9, wall: 0.9, near: ahead(cafe, 2.6) });
    }
  }

  const win0 = r.windows[0]?.at ?? farEnd;
  const extras = () => S.extras.forEach((e, i) => {
    if (A < 60 && i > 0) return;
    const it = K.get(e);
    if (!it) return;
    if (/easel/.test(e[0])) G.floor(M.lay().put(it, 0, 0, 0.5 * (i % 2 ? 1 : -1)).done(), { gap: 0.8, wall: 0.5, near: win0 });
    else if (/foosball|camera/.test(e[0])) { if (A > 110) G.floor(M.lay().put(it).done(), { gap: 1.2, wall: 1.0, near: cafe ? [cafe.x, cafe.z] : farEnd }); }
    else M.one(it, { gap: 0.25, front: 0.7, far: M.door });
  });
  if (S.early) extras();

  const want = clamp(Math.round(A / 11), 2, 36);
  const fill = () => places >= want;
  if (S.pod === 'shared') {
    const t = K.get([S.meet, 'table']);
    const team = () => table(t, chair, (L, q) => {
      for (const x of [-0.45, 0.45]) { L.on(q, 0, 0, 0, clutter('hd_clutter_study_laptop'), x, 0.25); L.on(q, 0, 0, PI, clutter('hd_clutter_dorm_headphones'), x, 0.25); }
    });
    const before = G.puts.length;
    G.rows([team(), team()], Math.max(1, Math.floor(want / 6)), () => false, { gap: 1.2, wall: 1.0 });
    if (G.puts.length === before) G.floor(team(), { gap: 0.9, wall: 0.7 });
    for (const p of G.puts.slice(before)) for (const it of p.items) if (it.kind === 'office_chair') { work.push(it); places++; }
  }
  const board0 = S.pod === 'drafting' ? K.get(['util_drafting_table', 'desk']) : null, perch = board0 && K.get(['acad_stool_lab', 'stool']);
  if (board0 && perch) {
    const two = () => {
      const L = M.lay();
      for (const x of [-0.75, 0.75]) L.put(board0, x, 0).seat(board0, x, 0, 0, perch, 0, 0.3);
      return L.done();
    };
    const before = G.puts.length;
    G.rows([two()], Math.max(1, Math.floor(want / 4)), () => false, { gap: 1.2, wall: 1.0 });
    if (G.puts.length === before) G.floor(two(), { gap: 1.0, wall: 0.8 });
    G.puts.slice(before).forEach(took);
  }
  if (S.pod === 'facing') {
    const one = () => { const L = station(M.lay(), 0, 0, 0); L.put(guest, 0.3, -desk.d / 2 - 0.35, 0); return L.done(); };
    G.rows([one(), one()], Math.ceil(want * 0.8), () => false, { gap: 1.0, wall: 0.8 });
    G.puts.forEach((p) => { if (p.items.some((i) => i.kind === 'desk')) took(p); });
    while (!fill() && took(G.floor(one(), { gap: 0.8, wall: 0.5 }))) {   }
  } else if (S0 > 4.2) {
    const cols = A > 220 ? 3 : 2, per = cols * 2;
    const before = G.puts.length;
    if (want - places >= per) G.rows([pod(cols), pod(cols), pod(cols)], Math.floor((want - places) / per), () => false, { gap: 1.3, wall: 1.0 });
    G.puts.slice(before).forEach(took);
    for (const k of cols > 2 ? [3, 2, 1] : [2, 1]) while (want - places >= k * 2 - (k === 1 ? 1 : 0) && took(G.floor(pod(k), { gap: 1.1, wall: 0.8 }))) {   }
  }
  const spread = (): XZ => end(((places * 0.618) % 1) * 1.8 - 0.9);
  while (!fill() && want - places >= 2 && took(G.wall(pair(), { gap: 0.6, front: 0.7, near: spread() }))) {   }
  while (!fill() && took(G.wall(single(), { gap: 0.4, front: 0.6, near: spread() }))) {   }
  if (!places) return 0;

  const printer = K.get(['acad_printer_mfp', 'printer']), file = K.get(['acad_filing_cabinet_lateral', 'cabinet']);
  if (printer) {
    const L = M.lay().back(printer, -0.6);
    if (file) L.back(file, 0.4).on(file, 0.4, file.d / 2, 0, clutter('hd_clutter_office_plant'));
    if (!G.wall(L.done(), { gap: 0.3, front: 0.8, far: M.door })) M.one(printer, { gap: 0.2, front: 0.7, far: M.door });
  }
  if (file && A > 100 && (S === STYLES.agency || S === STYLES.safety)) { const L = M.lay(); for (const x of [-0.93, 0, 0.93]) L.back(file, x); L.on(file, 0, file.d / 2, 0, clutter('hd_clutter_office_paperwork')); G.wall(L.done(), { gap: 0.3, front: 0.8 }); }
  if (!S.early) extras();
  const win = r.windows[Math.floor(r.windows.length / 2)]?.at ?? farEnd;
  for (let i = 0; i < clamp(Math.round(A / 60), 1, 4); i++) M.one(plant, { gap: 0.1, front: 0.2, near: [win, M.door, farEnd, nearEnd][i] });
  if (S0 < 4.5 && file) {
    const seat = K.get(['acad_bench_corridor', 'bench']);
    for (let i = 0; i < 3; i++) {
      const L = i % 2 ? M.lay().back(file).on(file, 0, file.d / 2, 0, clutter('hd_clutter_office_plant')) : M.lay().back(seat);
      if (!G.wall(L.done(), { gap: 1.2, front: 0.8, near: end(i * 0.8 - 0.8) })) break;
    }
  }
  if (A > 70) {
    const t = K.get(['hd_var_com_table_bistro_round_a', 'cafe_table']), most = clamp(Math.round(A / 60), 1, 6);
    for (let i = 0; i < most; i++) {
      const where: Where = { gap: 1.5, wall: 1.3, near: end(((i * 0.618 + 0.3) % 1) * 1.6 - 0.8) };
      const g = i % 2 ? pod(1) : table(t, guest, (l, q) => l.on(q, 0, 0, 0, clutter('hd_clutter_cafe_takeaway')));
      const p = G.floor(g, where);
      if (!p) break;
      if (i % 2) took(p);
    }
  }

  const board = S.board ? K.get([S.board, 'whiteboard']) : null, tv = K.get([S.tv, 'wall_tv']);
  const by = (p: XZ) => (q: XZ) => dist(p, q);
  const y = Math.max(1.05, Math.min(1.15, r.h - 2.2));
  const screenAt = meet ? M.hangAny(tv, y + 0.1, by(meet.p), 0.6, 0.8) : null;
  const anchor = (rest && M.accent(S.feature, rest.items[0], 5)) || M.accent(S.feature, undefined, 6);
  if (anchor && !rest && !screenAt) M.hangAny(tv, y + 0.1, by(M.middle(anchor)), 0.4, 0.6);
  M.hangAny(scaled(board, A > 80 ? 0.8 : 0.6, 0.9, 1), 1.0, by(work[0] ? [work[0].x, work[0].z] : c), 0.8, 0.6) ?? M.hangAny(scaled(board, 0.5, 0.85, 1), 1.0, by(c), 0.5, 0.4);
  if (A > 200) M.hangAny(scaled(board, 0.8, 0.9, 1), 1.0, (q) => -dist(q, meet?.p ?? c), 1.5, 0.6);
  if (rest) M.above(rest.items[0], art(1, 1.3), 1.25);
  if (cafe && cafe.h < 1.2) M.above(cafe, K.get(['hd_art_cafe_coffee_hills', 'art']), 1.5);
  if (S.notices) M.hangAny(scaled(K.get(['acad_bulletin_board', 'board']), 0.85), 1.1, by(M.door), 0.8, 0.6);
  const n = clamp(Math.round(A / 35), 2, 7);
  for (let i = 0; i < n; i++) M.hangAny(art(i + 2, 1.2), 1.2, (q) => -Math.min(dist(q, M.door), 10) * 0.2, 1.6, 0.5);
  if (r.h > 2.7) M.hangAny(K.get(['acad_wall_clock', 'clock']), 2.15, by(farEnd), 0.6);

  M.sit(work, clamp(Math.round(work.length / 3), 1, 8));
  if (meetSeats.length && M.R() < 0.6) M.sit(meetSeats, 2);
  return places;
}
