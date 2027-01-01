import type { Item } from '../furnish.ts';
import { rCenter, rd, rw } from '../geom.ts';
import type { RoomPurpose } from './sense-purpose.ts';
import type { Style } from './surfaces-sets.ts';
import { bit, dist, maybe, mv, type At, type Bit, type Dir, type Edge, type Room, type Spot } from './tpl-e-room.ts';

const tuck = (R: Room, w: number, bias = 0) => (e: Edge, t: number, p: At) => -R.edgewise(e, t, w) + R.far(p) * bias;
const centre = (R: Room) => { const [x, z] = rCenter(R.rects[0]); return { x, z }; };
const opp = (f: Dir) => ((f + 2) % 4) as Dir;
const along = (R: Room): Dir => (rw(R.rects[0]) >= rd(R.rects[0]) ? 1 : 0);
const facing = (R: Room) => (e: Edge, t: number, p: At) => Math.min(e.len, 10) * 0.5 + (e.o.f === opp(R.entry.f) ? 3 : e.o.f === R.entry.f ? -3 : 0) + R.far(p) * 0.3 - Math.abs(t - e.len / 2) * 0.3;

const OLD_ART = ['hd_art_academic_river_valley', 'hd_art_bar_tall_ships', 'hd_art_cafe_still_life', 'hd_art_bar_farm_sunset', 'hd_art_academic_colonnade'];
const CALM_ART = ['hd_art_home_cove', 'hd_art_home_lake_dusk', 'hd_art_academic_ink_mountains', 'hd_art_home_cranes', 'hd_art_academic_coneflowers', 'hd_art_home_monstera'];

function lounge(R: Room, sofa: string, arm: string, table: string, rug: string, score: (e: Edge, t: number, p: At) => number, art?: string): Spot | null {
  const S = R.m(sofa), T = R.m(table);
  if (!S || !T) return null;
  const off = S.d / 2 + 0.4 + T.d / 2;
  const g = R.seek(S, score, {
    d: off + S.d / 2 + T.d / 2, use: 0.5, top: 0.8, tries: 15,
    more: (p) => [bit(T, mv(p, off)), maybe(arm, mv(p, off + 0.1, S.w / 2 + 0.6, -1)), maybe('home_floor_lamp', mv(p, -0.15, -S.w / 2 - 0.3), { soft: true })],
  });
  if (!g) return null;
  R.lay(rug, mv(g.p, off));
  R.on(g.items[1], 'hd_clutter_living_coffee_table');
  if (art) R.hang(art, g.e, g.t, 1.2, 1.3);
  return g;
}

function desk(R: Room, id: string, chair: string, top: string, score: (e: Edge, t: number, p: At) => number) {
  const D = R.m(id);
  if (!D) return null;
  const g = R.seek(D, score, { tries: 15, more: (p) => [bit(chair, mv(p, D.d / 2 + 0.3, 0, 2), { soft: true })] });
  if (g) R.on(g.items[0], top, -0.1);
  return g;
}


export function diningRoom(R: Room, p: RoomPurpose, style: Style): boolean {
  if (p.tenant || !/^(dining|dining_room|living)$/.test(R.r.kind) || (p.id === 'communal_dining' && !/^(greek|house|apartments|community|shelter)$/.test(p.building))) return false;
  const home = p.id === 'home_dining', mid = centre(R), dir = along(R);
  const chair = home || style === 'classic' || p.building === 'greek' ? 'hd_var_acad_chair_library_a' : 'home_dining_chair';
  const LONG = 'com_table_communal', T = R.m(LONG), C = R.m(chair);
  if (!T || !C) return false;
  const tops = ['hd_clutter_kitchen_fruit', 'hd_clutter_office_plant'];
  const seats: Item[] = [];
  let n = 0;
  const take = (items: Item[]) => {
    for (const it of items) if (it.seat) seats.push(it); else { R.on(it, tops[(R.seed + n++) % 2], it.w > 2 ? -0.5 : 0); if (it.w > 2) R.on(it, tops[(R.seed + n++) % 2], 0.55, 0.05); }
  };

  const side = R.seek('home_tv_stand', (e, t, q) => facing(R)(e, t, q) + (e.ext ? -2 : 0), { use: 0.8, tries: 12 });
  if (side) {
    R.accent = side.e.wall;
    R.on(side.items[0], home ? 'hd_clutter_office_plant' : 'hd_clutter_kitchen_dishes', -0.35);
    R.on(side.items[0], 'hd_clutter_kitchen_fruit', 0.35);
    R.hang((home ? CALM_ART : OLD_ART)[0], side.e, side.t, 1.15, 1.3);
  }
  if (!home && R.area > 60) R.seek('com_coffee_bar', tuck(R, 1.6), { use: 0.8, tries: 10 });
  if (home && R.area > 22 && R.seed % 2) R.seek('home_fireplace', facing(R), { use: 0.8, tries: 8 });

  const off = T.d / 2 + C.d / 2 - 0.08;
  const run = (k: number, q: At): Bit[] => Array.from({ length: k }, (_, i) => R.tableSet(T, C, mv(q, 0, (i - (k - 1) / 2) * T.w), 3)).flat();
  if (home) {
    const g = (R.long > 5.2 && R.float(T.w, T.d + 1, (q) => -dist(q, mid), (q) => R.tableSet(T, C, q, 3, true), { dirs: [dir], pad: 0.5, tries: 15 }))
      || R.float(1.1, 1.1, (q) => -dist(q, mid), (q) => R.tableSet('home_dining_table_round', C, q, 1, true), { pad: 0.6, tries: 15 });
    if (g) { take(g.items); R.lay(R.pick(['hd_var_home_rug_a', 'hd_var_home_rug_b']), g.p, g.items[0].w + 1.3, g.items[0].d + 1.5); }
    if (g && R.area > 36) { const h = R.float(1.1, 1.1, (q) => -dist(q, mid), (q) => R.tableSet('home_dining_table_round', C, q, 1, true), { pad: 0.9, tries: 8 }); if (h) take(h.items); }
  } else {
    const most = Math.min(10, Math.ceil(R.area / 14));
    for (let i = 0, made = 0; i < most; i++) {
      const score = (q: At) => -dist(q, mid) * 0.3;
      let got = null;
      for (let k = Math.min(made ? 2 : 3, Math.max(1, Math.floor((R.long - 3.5) / T.w))); k >= 1 && !got; k--) got = R.float(T.w * k, off * 2 + 0.4, score, (q) => run(k, q), { dirs: [dir], pad: 0.5, tries: 12 });
      if (!got) break;
      made++; take(got.items);
    }
    for (let i = 0; i < 5; i++) {
      const g = R.float(T.w, T.d + 0.9, (q) => -dist(q, mid) * 0.3, (q) => R.tableSet(T, C, q, 3), { pad: 0.4, tries: 8 });
      if (!g) break;
      take(g.items);
    }
  }
  if (!seats.length) {
    const g = R.seek('home_dining_table', facing(R), { w: 2.3, top: 0.8, use: 0.5, more: (q) => [1, -1].map((sg) => bit(C, mv(q, 0, sg * 0.82, -sg), { soft: true })) });
    if (!g) return false;
    take(g.items);
  }
  if (p.building === 'greek' && R.area > 70) R.seek('acad_trophy_case', tuck(R, 1.8), { use: 0.7, tries: 8 });
  if (home) R.seek('home_bookshelf', tuck(R, 0.8), { use: 0.5, tries: 8 });
  R.corner('home_plant');
  if (R.area > 30) R.corner('home_plant', R.entry);
  R.pictures((home ? CALM_ART : OLD_ART).slice(0, 2), home ? 2 : 4, 1.25);
  if (!home) for (let i = 0; i < Math.min(3, Math.floor(seats.length / 10)); i++) R.sit(seats[(R.seed + i * 7) % seats.length]);
  return true;
}


export function lockerRoom(R: Room, p: RoomPurpose): boolean {
  const LK = R.m('acad_lockers'), B = R.m('acad_bench_corridor');
  if (!LK || !B) return false;
  const gym = /gym|stadium|arena|dorm|community/.test(p.building), mid = centre(R);
  const most = Math.max(3, Math.min(18, Math.round(R.area / 6)));
  let n = 0, dir: Dir | undefined;
  const wallRow = (k: number) => {
    const w = k * LK.w;
    const g = R.seek(LK, (e, t, q) => (dir === undefined ? facing(R)(e, t, q) : -R.edgewise(e, t, w) + (e.o.f % 2 === dir % 2 ? 1 : 0)), {
      w, d: LK.d, use: 0.9, tries: 10, step: 0.4,
      more: (q) => [
        ...Array.from({ length: k }, (_, i) => (i - (k - 1) / 2) * LK.w).filter((s) => Math.abs(s) > 0.1).map((s) => bit(LK, mv(q, 0, s))),
        ...(R.short > 3 ? Array.from({ length: k }, (_, i) => maybe(B, mv(q, LK.d / 2 + 0.75, (i - (k - 1) / 2) * LK.w), { soft: true })) : []),
      ],
    });
    return g;
  };
  for (const k of [3, 1]) while (n + k <= most + (k > 1 ? 1 : 0)) { const g = wallRow(k); if (!g) break; dir ??= g.e.o.f; n += k; if (k === 1 && n > most * 0.7 && R.area > 80) break; }
  if (!n) return false;

  if (R.area > 30) {
    if (gym || R.area > 50) R.seek('hd_utility_vanity', tuck(R, 2.4, -0.2), { use: 0.9, tries: 10 }) ?? R.seek('acad_sink_restroom', tuck(R, 0.5), { use: 0.7 });
    else { const s = R.seek('acad_sink_restroom', tuck(R, 0.5), { use: 0.7 }); if (s) R.hang('acad_mirror_restroom', s.e, s.t, 1.1); }
    R.hangAny('acad_hand_dryer', 1.0);
  }
  if (gym && R.area > 45) for (let k = Math.min(4, Math.floor(R.area / 25)); k >= 1; k--) if (R.row(Array<string>(k).fill('home_shower'), tuck(R, k, 0.4), { use: 1, tries: 8 })) break;

  for (let i = 0; i < 4 && n < most && R.area > 80 && R.short > 7; i++) {
    const k = R.long > 9 ? 2 : 1;
    const g = R.float(k * LK.w, LK.d * 2 + 1.9, (q) => -dist(q, mid) * 0.3, (q) => Array.from({ length: k }, (_, j) => {
      const s = (j - (k - 1) / 2) * LK.w;
      return [bit(LK, mv(q, LK.d / 2, s)), bit(LK, mv(q, -LK.d / 2, s, 2)), maybe(B, mv(q, LK.d + 0.7, s), { soft: true }), maybe(B, mv(q, -LK.d - 0.7, s, 2), { soft: true })];
    }).flat(), { dirs: [dir!], pad: 0.6, tries: 8 });
    if (!g) break;
    n += k * 2;
  }
  if (R.area > 60 && gym) R.seek('home_dorm_folding_counter', tuck(R, 1.8), { use: 0.7, tries: 8 });
  R.corner('home_laundry_basket');
  R.corner('acad_trash_bin', R.entry);
  R.hangAny('home_dorm_board', 1.2, (e, t) => -R.far(R.at(e, t)), 1.4);
  R.hangAny('acad_wall_clock', 2.1);
  return true;
}


const GAME_ART = ['hd_art_bar_psych_sun', 'hd_art_bar_night_street', 'hd_art_bar_tiger', 'hd_art_bar_live_music', 'hd_art_academic_nebula'];

export function gameRoom(R: Room, p: RoomPurpose): boolean {
  if (/axe|bowl|escape/i.test(R.r.src.name ?? '')) return false;
  const mid = centre(R), dir = along(R), pub = /bar|pub/.test(p.trade ?? '') || p.building === 'bar';
  if (!R.has('com_pool_table', 'com_foosball')) return false;
  let games = 0;
  const game = (id: string, pad: number) => {
    const s = R.m(id);
    if (!s) return false;
    const g = R.float(s.w, s.d, (q) => -dist(q, mid) * 0.4, (q) => [bit(s, q)], { dirs: [dir], pad, tries: 12 });
    if (g) games++;
    return !!g;
  };
  const TV = R.m('home_tv_on_stand'), S = R.m(pub ? 'home_sofa_leather' : R.pick(['hd_var_acad_sofa_lounge_a', 'hd_var_home_sofa_b']));
  let seat: Item | undefined;
  if (TV && S && R.area > 40 && !pub) for (const back of [3.0, 2.6]) {
    const g = R.seek(TV, tuck(R, 2.2, 0.3), { w: S.w, d: back + 0.8, tries: 12, more: (q) => [bit(S, mv(q, back, 0, 2)), bit('hd_var_home_coffee_table_a', mv(q, back - 1.15, 0, 2)), maybe('home_bean_bag', mv(q, back / 2, 1.7, -1), { soft: true })] });
    if (g) { seat = g.items[1]; R.accent = g.e.wall; R.lay('hd_var_home_rug_b', mv(g.p, back / 2 + 0.3), 2.2, 1.8); R.on(g.items[2], 'hd_clutter_dorm_snacks'); break; }
  }
  if (pub) { const b = R.seek('com_back_bar', facing(R), { d: 2.6, tries: 10, more: (q) => [bit('com_bar_counter', mv(q, 1.8)), ...[-0.5, 0.5].map((s) => maybe('home_bar_stool', mv(q, 2.6, s, 2), { soft: true }))] }); if (b) R.accent = b.e.wall; }

  if (R.area > 35) game('com_pool_table', 1.3) || game('com_pool_table', 1.0);
  if (R.area > 70 || !games) game('util_ping_pong_table', 1.1);
  if (R.area > 45 || !games) game('com_foosball', 0.9);
  if (R.area > 150) { game('com_pool_table', 1.3); game('util_ping_pong_table', 1.1); game('com_foosball', 1.0); }
  if (R.area > 200) { game('com_pool_table', 1.3); lounge(R, 'hd_var_acad_sofa_lounge_b', 'hd_var_acad_chair_lounge_b', 'hd_var_home_coffee_table_a', 'home_rug', tuck(R, 2.5, 0.2), GAME_ART[0]); }

  const arc = ['com_arcade_cabinet', 'hd_var_com_arcade_cabinet_a', 'com_arcade_cabinet', 'hd_var_com_arcade_cabinet_a'];
  for (let k = R.area > 90 ? 4 : R.area > 50 ? 3 : 2; k >= 1; k--) if (R.row(arc.slice(0, k), tuck(R, k * 0.75), { use: 0.9, space: 0.08, tries: 10 })) { games++; break; }
  if (!games) return false;
  if (!seat && !pub) seat = lounge(R, 'home_loveseat', 'hd_var_home_armchair_a', 'hd_var_home_coffee_table_a', 'home_rug', tuck(R, 2.5, 0.2), R.pick(GAME_ART))?.items[0];

  const T = R.m(pub ? 'hd_var_com_table_high_a' : 'home_dining_table_round'), C = pub ? 'home_bar_stool' : 'com_chair_bistro';
  for (let i = 0; T && i < Math.min(6, Math.floor(R.area / 45)); i++) {
    const g = R.float(T.w + 1, T.d + 1, (q) => -dist(q, mid) * 0.2, (q) => R.tableSet(T, C, q, 1, !pub), { pad: 0.5, tries: 8 });
    if (!g) break;
    R.on(g.items[0], pub ? 'hd_clutter_bar_bottles' : 'hd_clutter_living_board_games');
  }
  if (!pub) R.seek('util_cubbies', tuck(R, 1.2), { use: 0.6, tries: 8 });
  if (R.area > 60 && !pub && p.building !== 'greek') R.seek('com_vending_machine', tuck(R, 1), { use: 0.8, tries: 8 });
  R.hangAny('com_dartboard', 1.5);
  R.pictures(GAME_ART.slice(0, 2), R.area > 80 ? 4 : 2, 1.3);
  R.corner('home_plant');
  if (seat && R.seed % 2) R.sit(seat);
  return true;
}


export function study(R: Room): boolean {
  const mid = centre(R), T = R.m('hd_var_acad_table_group_study_a'), C = 'hd_var_acad_chair_library_a', SHELF = 'acad_bookshelf_office';
  if (!T || !R.has(C, SHELF)) return false;
  const tops = ['hd_clutter_study_laptop', 'hd_clutter_study_textbook', 'hd_clutter_study_book_stack'];
  let shelves: ReturnType<Room['row']> = null;
  for (let k = R.area > 16 ? 4 : 2; k >= 1 && !shelves; k--) shelves = R.row(Array<string>(k).fill(SHELF), facing(R), { use: 0.9, tries: 12 });
  if (shelves) R.accent = shelves.e.wall;
  for (let i = 0; i < Math.floor(R.area / 14); i++) if (!R.row([SHELF, SHELF], tuck(R, 1.8), { use: 0.8, tries: 8 })) break;
  const seats: Item[] = [];
  for (let i = 0; i < (R.area > 40 ? 2 : 1); i++) {
    const g = R.float(T.w, T.d + 0.9, (q) => -dist(q, mid), (q) => R.tableSet(T, C, q, 2, R.area > 25), { pad: 0.55, tries: 15 });
    if (!g) break;
    R.on(g.items[0], tops[R.seed % 3], -0.45, 0.2); R.on(g.items[0], tops[(R.seed + 1) % 3], 0.45, -0.2, 2);
    R.lay('hd_var_home_rug_b', g.p, 2.8, 2.1);
    seats.push(...g.items.slice(1));
  }
  const desks = seats.length ? (R.area > 24 ? 2 : 1) : 3;
  for (let i = 0; i < desks; i++) {
    const d = desk(R, 'home_desk', 'hd_var_home_desk_chair_a', tops[(i + 1) % 3], (e, t, q) => (R.glazed(e) ? 2 : 0) + tuck(R, 1.2, 0.2)(e, t, q));
    if (!d) break;
    R.on(d.items[0], 'home_desk_lamp', 0.45, -0.1);
    seats.push(d.items[1]);
  }
  if (!seats.length) return false;
  if (R.area > 26) lounge(R, 'home_sofa_leather', 'hd_var_home_armchair_b', 'hd_var_home_coffee_table_a', 'home_rug', tuck(R, 2.5, 0.1), R.pick(OLD_ART));
  else R.seek('hd_var_home_armchair_a', tuck(R, 0.9), { use: 0.4, top: 0.8, tries: 8, more: (q) => [maybe('home_floor_lamp', mv(q, -0.1, 0.7), { soft: true })] });
  R.hangAny('acad_wall_clock', 2.1);
  R.pictures(OLD_ART.slice(0, 2), 2);
  R.corner('home_plant');
  if (R.seed % 2) R.sit(seats[0]);
  return true;
}


export function practice(R: Room): boolean {
  if (R.r.kind !== 'music') return false;
  const P = R.m('acad_piano_upright'), C = R.m('hd_var_acad_chair_library_a'), ST = R.m('acad_music_stand');
  if (!P || !C || !ST) return false;
  const mid = centre(R);
  const g = R.seek(P, (e, t, q) => facing(R)(e, t, q) + R.far(q), { use: 0.6, tries: 20 });
  if (!g) return false;
  R.accent = g.e.wall;
  const player = (q: At): Bit[] => [bit(C, q, { soft: true }), bit(ST, mv(q, 0.75, 0, 2), { soft: true })];
  let first: Item | undefined;
  const toward = opp(g.e.o.f);
  for (let i = 0; i < Math.max(1, Math.min(4, Math.round(R.area / 11))); i++) {
    const f = R.float(0.6, 1.3, (q) => -Math.abs(dist(q, g.p) - 3) - dist(q, mid) * 0.3 + Math.min(R.fromDoor(q), 2.5), (q) => player(mv(q, -0.35)), { dirs: [toward], pad: 0.5, tries: 10 })
      ?? (i ? null : R.float(0.6, 1.3, (q) => -dist(q, mid), (q) => player(mv(q, -0.35)), { dirs: [0, 1, 2, 3], pad: 0.3, tries: 10 }));
    if (!f) break;
    first ??= f.items[0];
  }
  if (R.area > 22) R.seek('acad_bookshelf_office', tuck(R, 0.9), { use: 0.6, tries: 8 });
  if (R.area > 26) R.seek('hd_var_com_bench_dining_a', tuck(R, 1.8), { use: 0.5, tries: 8 });
  R.hangAny('acad_wall_clock', 2.1);
  R.pictures(['hd_art_bar_jazz_stage', 'hd_art_academic_colonnade', 'hd_art_home_cranes'], R.area > 18 ? 2 : 1);
  if (first && R.seed % 3 === 0) R.sit(first);
  return true;
}
