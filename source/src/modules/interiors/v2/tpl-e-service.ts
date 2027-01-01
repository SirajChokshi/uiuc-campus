import type { Item } from '../furnish.ts';
import { rCenter } from '../geom.ts';
import type { RoomPurpose } from './sense-purpose.ts';
import type { Style } from './surfaces-sets.ts';
import { bit, dist, maybe, mv, type At, type Dir, type Edge, type Room } from './tpl-e-room.ts';

const tuck = (R: Room, w: number, bias = 0) => (e: Edge, t: number, p: At) => -R.edgewise(e, t, w) + R.far(p) * bias;
const centre = (R: Room) => { const [x, z] = rCenter(R.rects[0]); return { x, z }; };
const opp = (f: Dir) => ((f + 2) % 4) as Dir;


const FOLD = 'home_dorm_folding_counter', SHIRTS = 'hd_clutter_shop_folded_shirts', BASKET = 'home_laundry_basket';
const WASH_ART = ['hd_art_home_cove', 'hd_art_home_monstera', 'hd_art_home_lake_dusk', 'hd_art_cafe_tulips', 'hd_art_home_cranes'];

export function laundry(R: Room, p: RoomPurpose): boolean {
  const shop = p.id === 'laundromat', works = /hotel|veterinary|gym|shelter|clinic|hospital/.test(p.building);
  const home = !shop && !works && (p.building === 'house' || R.area < 11 || (!!R.r.src.unit && R.area < 16));
  const shared = !home && !shop && !works && (p.building === 'greek' || p.building === 'community' || (R.area < 16 && p.building !== 'dorm'));
  const W = home || shared ? 'home_washer' : p.building === 'dorm' ? 'home_dorm_washer' : 'local_laundromat_washer';
  const D = home || shared ? 'home_dryer' : p.building === 'dorm' ? 'home_dorm_dryer_stack' : 'local_laundromat_dryer';
  if (!R.has(W, D)) return false;
  if (shop && /garment|dry.?clean|pressing/i.test(R.r.src.name ?? '')) return cleaners(R);
  const mid = centre(R), low = home || shared;
  const facing = (e: Edge, t: number, q: At) => Math.min(e.len, 9) * 0.6 + (e.o.f === opp(R.entry.f) ? 4 : e.o.f === R.entry.f ? -5 : 0) + R.far(q) * 0.8 - R.edgewise(e, t, 1.5) * 0.2;

  const pairs = home ? 1 : Math.max(1, Math.min(shop ? 8 : 6, Math.round(R.area / (shop ? 14 : 9))));
  const bank = (k: number) => (low ? Array.from({ length: k }, () => [W, D]).flat() : [...Array<string>(k).fill(W), ...Array<string>(Math.max(1, Math.ceil(k * 0.75))).fill(D)]);
  let main: ReturnType<Room['row']> = null, k = pairs;
  for (; k >= 1 && !main; k--) main = R.row(bank(k), facing, { use: 1.0, space: 0.04 });
  if (!main) main = R.row(['home_washer_dryer_stack'], facing, { use: 0.8 });
  if (!main) return false;
  const B = main;
  R.accent = B.e.wall;
  R.patches.push({ e: B.e, t0: B.t0, t1: B.t1, y0: 0.1, y1: Math.min(2.2, R.r.h - 0.2), mat: 'wall_tile', c: 0xdfe6e4 });
  if (low) for (const it of B.items) if (R.of(it).h < 1.2) R.hang(home ? 'home_cabinet_wall' : 'util_wall_shelf', B.e, R.tOf(B.e, it), 1.45, home ? 0.9 : 0.75);
  if (!low) { const first = B.items[0]; if (R.of(first).h < 1.2 && B.items.length > 2) R.hang('home_dorm_board', B.e, R.tOf(B.e, B.items[1]), 1.4, 1.2); }

  const left = Math.max(pairs - (k + 1), !home && R.area > 18 ? Math.max(1, Math.round(pairs / 2)) : 0);
  for (let j = Math.min(left, 4); j >= 1; j--) if (R.row(bank(j), facing, { use: 0.9, space: 0.04, tries: 10, edges: R.edges.filter((e) => e !== B.e && e.o.f !== R.entry.f) })) break;

  const others = R.edges.filter((e) => e !== B.e);
  const fold = (it: Item | undefined) => { if (!it) return; R.on(it, SHIRTS, -0.4, 0); if (R.R() < 0.7) R.on(it, SHIRTS, 0.35, 0.05); };

  const across = (e: Edge, t: number) => (e.o.f === opp(B.e.o.f) ? 2 : 0) - R.edgewise(e, t, 1.8) * 0.5;
  if (home) {
    const s = R.seek('home_cabinet_base', (e, t) => (e === B.e ? 2 - Math.abs(t - B.t) : 0), { use: 0.7 });
    if (s) { R.on(s.items[0], SHIRTS); R.hang('home_cabinet_wall', s.e, s.t, 1.45); }
  } else {
    const s = R.seek(FOLD, across, { edges: others, use: 0.85 }) ?? R.seek(FOLD, across, { use: 0.8 });
    if (s) { fold(s.items[0]); R.hang('home_dorm_board', s.e, s.t, 1.35, 1.3); }
    else { const q = R.seek('home_cabinet_base', across, { use: 0.7 }); R.on(q?.items[0], SHIRTS); }
  }
  if (!home || R.area > 8) R.seek(low ? 'home_sink_kitchen' : 'acad_sink_cabinet', (e, t, q) => -dist(q, B.p) - R.edgewise(e, t, 0.8) * 0.5, { use: 0.6, tries: 10 });

  if (shop || R.area > 45) {
    for (let i = 0; i < (shop ? 6 : 1); i++) {
      const m = shop ? 5 : 3, w = m * 0.74, d = R.m(W)!.d;
      const got = R.float(w, d * 2 + 0.1, (q) => -dist(q, mid), (q) => Array.from({ length: m }, (_, j) => [bit(W, mv(q, d / 2 + 0.05, (j - (m - 1) / 2) * 0.74)), bit(W, mv(q, -d / 2 - 0.05, (j - (m - 1) / 2) * 0.74, 2))]).flat(), { dirs: [B.e.o.f], pad: 1.15, tries: 12 });
      if (!got) break;
    }
    for (let i = 0; i < (shop ? 4 : 1); i++) {
      const got = R.float(1.8, 1.5, (q) => -dist(q, mid) * 0.5, (q) => [bit(FOLD, mv(q, 0.38, 0)), bit(FOLD, mv(q, -0.38, 0, 2))], { dirs: [B.e.o.f], pad: 1.0, tries: 8 });
      if (!got) break;
      got.items.forEach(fold);
    }
    if (shop) for (let i = 0; i < 2; i++) R.row(bank(4), facing, { use: 1.1, space: 0.04, tries: 8 });
  }

  if (works || shop) R.seek('util_coat_rack', tuck(R, 1.4), { use: 0.6, tries: 8 });
  if (works) R.seek('gear_linen', tuck(R, 1.2), { use: 0.7, tries: 8 });
  if (home) R.seek('util_storage_cabinet', tuck(R, 0.9), { use: 0.6, tries: 8 });

  if (!home && !works && R.area > 14) {
    const seat = R.seek('com_bench_dining', (e, t, q) => -R.far(q) * 0.4 - R.edgewise(e, t, 1.8) * 0.5 + (R.glazed(e) ? 1 : 0), { use: 0.6, tries: 12 });
    if (seat) R.hang(R.pick(WASH_ART), seat.e, seat.t, 1.15, 1.2);
    if (R.area > 24 && p.building !== 'greek') R.seek('com_vending_machine', tuck(R, 1, -0.2), { use: 0.8, tries: 10 });
    if (R.area > 40) R.seek(FOLD, tuck(R, 1.8), { use: 0.8, tries: 8 })?.items.forEach(fold);
    if (R.area > 28) R.seek('gear_linen', tuck(R, 1.2), { use: 0.7, tries: 8 });
  }
  const b = R.corner(BASKET, B.p);
  if (!b) R.one(BASKET, mv(B.p, 0.8, (B.t1 - B.t0) / 2 - 0.4), { soft: true }, true);
  if (!home) R.corner('acad_trash_bin', R.entry);
  if (!R.items.some((i) => i.kind === 'board')) R.hangAny('home_dorm_board', 1.3, (e, t) => -R.far(R.at(e, t)), home ? 0.9 : 1.3);
  if (!home) R.pictures([R.pick(WASH_ART)], R.area > 25 ? 2 : 1);
  else R.pictures(WASH_ART, 1, 0.9);
    return true;
}

function cleaners(R: Room): boolean {
  const RAIL = R.any('com_clothing_rack', 'util_coat_rack'), mid = centre(R);
  if (!RAIL) return false;
  const wall = (e: Edge, t: number, q: At) => Math.min(e.len, 10) + R.far(q) * 0.3 - R.edgewise(e, t, 3) * 0.2;
  R.row(['local_laundromat_washer', 'local_laundromat_washer', 'local_laundromat_washer', 'local_laundromat_dryer', 'local_laundromat_dryer'], wall, { use: 1.1, space: 0.04 });
  for (let i = 0; i < 3; i++) {
    const g = R.row([FOLD, FOLD], tuck(R, 3.6), { use: 1, tries: 8 });
    if (!g) break;
    g.items.forEach((it) => R.on(it, SHIRTS));
  }
  let n = 0;
  for (let i = 0; i < Math.min(8, Math.floor(R.area / 22)); i++) {
    const k = 3;
    const g = R.float(k * (RAIL.w + 0.1), RAIL.d, (q) => -dist(q, mid) * 0.3, (q) => Array.from({ length: k }, (_, j) => bit(RAIL, mv(q, 0, (j - 1) * (RAIL.w + 0.1)))), { dirs: [0], pad: 1.1, tries: 10 });
    if (!g) break;
    n++;
  }
  R.row(['gear_linen', 'gear_linen'], tuck(R, 2.5), { use: 0.9, tries: 8 });
  R.corner('home_laundry_basket');
  R.hangAny('acad_wall_clock', 2.1);
  return n > 0;
}


interface Cafe { table: string; small: string; chair: string; sofa: string; arm: string; low: string; rug: string; art: string[] }
const CAFES: Record<Style, Cafe> = {
  classic: { table: 'com_table_communal', small: 'hd_var_com_table_bistro_round_a', chair: 'com_chair_wood_slat', sofa: 'hd_var_acad_sofa_lounge_a', arm: 'hd_var_home_armchair_b', low: 'home_coffee_table', rug: 'hd_var_home_rug_b', art: ['hd_art_cafe_still_life', 'hd_art_bar_farm_sunset', 'hd_art_academic_river_valley', 'hd_art_cafe_coffee_hills'] },
  modern: { table: 'home_dining_table', small: 'hd_var_com_table_two_top_a', chair: 'hd_var_com_chair_shell_a', sofa: 'hd_var_acad_sofa_lounge_b', arm: 'hd_var_acad_chair_lounge_b', low: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a', art: ['hd_art_cafe_latte', 'hd_art_academic_ember_abstract', 'hd_art_cafe_citrus', 'hd_art_cafe_sidewalk'] },
  warm: { table: 'home_dining_table', small: 'hd_var_com_table_bistro_round_a', chair: 'hd_var_com_chair_bistro_a', sofa: 'hd_var_home_sofa_a', arm: 'hd_var_home_armchair_a', low: 'hd_var_home_coffee_table_a', rug: 'hd_var_home_rug_a', art: ['hd_art_cafe_caffe', 'hd_art_cafe_berries', 'hd_art_cafe_tulips', 'hd_art_cafe_coffee_hills'] },
  institutional: { table: 'home_dining_table', small: 'hd_var_com_table_two_top_b', chair: 'hd_var_com_chair_metal_cafe_b', sofa: 'hd_var_acad_sofa_lounge_b', arm: 'hd_var_acad_chair_lounge_b', low: 'acad_table_coffee', rug: 'home_rug', art: ['hd_art_cafe_citrus', 'hd_art_academic_coneflowers', 'hd_art_cafe_latte', 'hd_art_cafe_berries'] },
};

export function breakRoom(R: Room, p: RoomPurpose, style: Style): boolean {
  const K = { ...CAFES[style], run: 'home_kitchen_run' }, mid = centre(R);
  const plain = /workshop|warehouse|auto|utility/.test(p.building);
  const chair = plain ? 'hd_var_com_chair_metal_cafe_a' : K.chair;
  if (!R.has(K.run, chair, K.table, 'home_fridge')) return false;
  const wall = (e: Edge, t: number, q: At) => -R.edgewise(e, t, 3) * 0.7 + (R.glazed(e) ? -1.5 : 0) + (e.o.f === R.entry.f ? -3 : e.o.f === opp(R.entry.f) ? 1.5 : 0) + Math.min(e.len, 6) * 0.3 + R.far(q) * 0.1;

  const runs = [['home_fridge', K.run, 'home_counter_run'], ['home_fridge', K.run], ['home_fridge', 'home_sink_kitchen', 'home_cabinet_base'], ['util_kitchenette']];
  let kit: ReturnType<Room['row']> = null;
  const flip = R.seed % 2 === 0;
  R.view = 2;
  for (const ids of runs.slice(R.area < 20 ? 1 : 0)) if ((kit = R.row(ids, wall, { use: 0.95, flip }) ?? (R.r.windows.length ? R.row(ids, wall, { use: 0.95, flip: !flip }) : null))) break;
  if (!kit) return false;
  R.accent = R.edges.find((e) => e !== kit!.e && !R.glazed(e) && !R.doored(e))?.wall;
  for (const it of kit.items) {
    const id = R.of(it).id, t = R.tOf(kit.e, it);
    if (id === 'home_fridge' || id === 'util_kitchenette') continue;
    R.patches.push({ e: kit.e, t0: t - it.w / 2, t1: t + it.w / 2, y0: 0.9, y1: 1.45, mat: 'wall_tile', c: 0xe4e0d6 });
    const n = Math.max(1, Math.round(it.w / 0.76));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n - 0.5) * it.w, q = mv({ x: it.x, z: it.z, f: kit.e.o.f }, 0, s);
      R.hang('home_cabinet_wall', kit.e, R.tOf(kit.e, q), 1.45, Math.min(1.05, it.w / n / 0.77));
    }
    if (id === K.run) R.on(it, kit.items.length > 2 ? 'hd_clutter_kitchen_dishes' : 'home_microwave', -0.65, -0.05);
    if (id === 'home_counter_run') { R.on(it, 'home_microwave', -0.5, -0.05); R.on(it, 'home_coffee_maker', 0.15, -0.1); R.on(it, 'hd_clutter_cafe_counter_cups', 0.6, 0); }
    if (id === 'home_cabinet_base') R.on(it, 'home_microwave', 0, -0.05);
  }
  R.corner('home_trash_can', kit.p);

  if (R.area > 38 && !plain) {
    const S = R.m(K.sofa), T = R.m(K.low), A = R.m(K.arm);
    if (S && T && A) {
      const off = S.d / 2 + 0.4 + T.d / 2;
      const g = R.seek(S, (e, t, q) => dist(q, kit!.p) * 0.6 - R.edgewise(e, t, 3.4) * 0.4, {
        w: S.w + 0.6, d: off + T.d / 2 + 0.3, use: 0.6, edges: R.edges.filter((e) => e !== kit!.e),
        more: (q) => [bit(T, mv(q, off)), maybe(A, mv(q, off + 0.1, S.w / 2 + 0.55, -1)), maybe('home_floor_lamp', mv(q, -0.15, -S.w / 2 - 0.3), { soft: true })],
      });
      if (g) { R.accent = g.e.wall; R.lay(K.rug, mv(g.p, off)); R.on(g.items[1], 'hd_clutter_living_coffee_table'); R.hang(R.pick(K.art), g.e, g.t, 1.2, 1.35); }
    }
  }

  if (R.area > 22) R.seek('com_coffee_bar', (e, t, q) => -dist(q, kit!.p) - R.edgewise(e, t, 1.6) * 0.5, { use: 0.9, tries: 12 });
  if (R.area > 26 && (plain || style === 'institutional' || p.building === 'hospital')) R.seek('com_vending_machine', tuck(R, 1), { use: 0.9, tries: 10 });
  if (plain || (R.area > 40 && /clinic|hospital|school|veterinary/.test(p.building))) R.seek('acad_lockers', tuck(R, 2.4), { use: 0.9, tries: 8 });

  const T = R.m(R.area > 45 && !plain ? 'com_table_communal' : K.table === 'com_table_communal' && R.area < 30 ? 'home_dining_table' : K.table) ?? R.m(K.table)!, S = R.m(K.small) ?? T;
  const tops = ['hd_clutter_cafe_latte', 'hd_clutter_kitchen_fruit', 'hd_clutter_cafe_takeaway', 'hd_clutter_cafe_condiments'];
  const want = Math.max(1, Math.min(5, Math.round(R.area / (T.w < 1.3 ? 14 : 22))));
  let seats: Item[] = [], made = 0;
  for (let i = 0; i < want; i++) {
    const score = (q: At) => -dist(q, mid) * 0.5 + Math.min(dist(q, kit!.p), 3.2) * 0.6 + Math.min(R.fromDoor(q), 3) * 0.5;
    const mid4 = T.w < 1.3;
    const big = (i === 0 || mid4) && R.area > 16 ? R.float(T.w, T.d + 0.95, score, (q) => R.tableSet(T, chair, q, mid4 ? 2 : 0), { pad: mid4 ? 0.45 : 0.6, tries: 15 }) : null;
    const g = big ?? R.float(S.w, S.d + 0.95, score, (q) => R.tableSet(S, chair, q, 1), { pad: 0.5, tries: 12 });
    if (!g) break;
    made++;
    R.on(g.items[0], tops[(R.seed + i) % tops.length], big ? 0.25 : 0);
    if (big) R.on(g.items[0], tops[(R.seed + 1) % tops.length], -0.3, 0.1);
    seats = seats.concat(g.items.slice(1));
  }
  if (!made || R.area > 50) for (let i = 0; i < (made ? 2 : 1); i++) {
    const g = R.seek(S, (e, t, q) => (R.glazed(e) ? 1.5 : 0) + Math.min(dist(q, kit!.p), 4) - Math.abs(t - e.len / 2) * 0.2, {
      w: S.w + 1.0, d: S.d, use: 0.5, top: 0.8, tries: 12, more: (q) => [1, -1].map((sg) => bit(chair, mv(q, 0, sg * (S.w / 2 + 0.2), -sg), { soft: true })),
    });
    if (!g) break;
    R.on(g.items[0], tops[(R.seed + i + 2) % tops.length]);
    seats = seats.concat(g.items.slice(1));
  }
  if (!seats.length) {
    const g = R.seek('com_bench_dining', tuck(R, 1.8), { use: 0.5 });
    if (g) seats.push(g.items[0]);
  }

  if (R.area > 30) R.seek('acad_recycling_station', tuck(R, 1.4, -0.3), { use: 0.7, tries: 8 });
  R.hangAny('acad_bulletin_board', 1.05, (e, t) => -R.far(R.at(e, t)) * 0.5 - Math.abs(t - e.len / 2) * 0.3, 0.8) ?? R.hangAny('home_dorm_board', 1.3, undefined, 1.3);
  if (R.area > 30) R.hangAny('home_tv_wall', 1.25);
  R.hangAny('acad_wall_clock', 2.1);
  R.pictures(K.art, R.area > 30 ? 3 : R.area > 18 ? 2 : 1, R.area > 18 ? 1.15 : 0.9);
  R.corner('home_plant');
  if (R.area > 35) R.corner('home_plant');
  if (seats.length >= 4) R.sit(seats[R.seed % seats.length]);
  return true;
}
