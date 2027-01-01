import type { XZ } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { itemRect, type Item } from '../furnish.ts';
import { clamp, overlaps, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { ART, banquet, buffet, chairOf, cinemaFront, classTable, curtain, dress, focal, fourTop, guests, hangNear, highTop, infill, lectern, lounge, notice, picture, pictures, plant, projector, rounds, rows, scatter, screen, seatsIn, speaker, stage, tables, tv, wall, wings, type Deck } from './tpl-leisure-groups.ts';
import { atop, backing, Frame, grid, near, ring, Room, type Piece } from './tpl-leisure-tpl-kit.ts';
import { gymnastics } from './tpl-leisure-tpl-gymnastics.ts';
import { SHOWS } from './tpl-leisure-tpl-signs.ts';
import { adapted, dance, frontRun } from './tpl-leisure-tpl-studio.ts';
import type { Floor } from './pass.ts';

export type Template = 'ballroom' | 'fellowship' | 'community' | 'conference' | 'clubhouse' | 'parlor' | 'party' | 'show' | 'kids'
  | 'gym' | 'weights' | 'cardio' | 'cycle' | 'yoga' | 'therapy' | 'dojo' | 'gymnastics' | 'dance' | 'adapted'
  | 'cinema' | 'playhouse' | 'auditorium' | 'boards' | 'chancel';

const OAK = 0x6a4428, DARK = 0x4a3020, CREAM = 0xeee6d4;
const ACCENTS = [0x2c4a6e, 0x8a3a2a, 0x2e5a4a, 0x5a3a5e, 0xa8642a];
const pick = <T>(l: T[], n: number) => l[n % l.length];

export const homely = (r: PRoom) => r.area < 220 && (r.src.furnishings?.some?.((q) => q?.item === 'fireplace') || /\b(house|cottage|lodge|cabin)\b/i.test(String(r.src.name ?? '')));

export function lookFor(t: Template, r: PRoom, n: number): Look {
  const tall = r.h > 4.2;
  switch (t) {
    case 'ballroom': if (homely(r)) return { floor: 'wood_plank', wall: 'painted_plaster', wc: 0xe6dcc8, ceiling: 'beam', cc: 0xeee6d8, trim: OAK, frame: OAK, wainscot: 0x8a6444, rail: OAK, sconce: true, drape: 0x8a7448, lamp: 'drum' };
      return { weave: pick(['diamond', 'damask', 'medallion'] as const, n), fc: pick([0x5a3a34, 0x34404e, 0x4a4438], n), fc2: pick([0x7a5c48, 0x56606a, 0x6a604c], n), wall: 'wallpaper', wc: pick([0xd8c8ac, 0xcfc8b8, 0xc8b8a0], n), ceiling: tall ? 'deep_coffer' : 'painted_plaster', cc: 0xece4d4, trim: CREAM, frame: CREAM, wainscot: 0xd8ccb4, classic: r.h > 3.2, sconce: true, drape: pick([0x7a3a34, 0x4a5a6a, 0x8a7448], n), lamp: r.h > 3.4 ? 'chandelier' : 'drum' };
    case 'fellowship': return { floor: pick(['wood_plank', 'luxury_vinyl_plank'], n), wall: 'painted_plaster', wc: pick([0xe6d8bc, 0xdcd6c4, 0xd6d8c8], n), ceiling: r.h > 4.5 ? 'beam' : 'painted_plaster', cc: 0xeee8dc, trim: OAK, frame: OAK, wainscot: 0x8a6444, rail: OAK, lamp: 'drum' };
    case 'community': return { floor: pick(['luxury_vinyl_plank', 'wood_plank'], n), wall: 'painted_drywall', wc: pick([0xe8dcc4, 0xd8e0d4, 0xe4d6c8], n), ceiling: r.h > 4.5 ? 'beam' : 'painted_drywall', cc: 0xf0ece4, trim: 0x7a5a40, frame: 0x7a5a40, wainscot: pick([0x6a8478, 0x6a7a90, 0xa08060], n), rail: 0x7a5a40, lamp: 'drum' };
    case 'conference': return { floor: 'carpet', fc: pick([0x5c6470, 0x6a625a], n), wall: 'painted_drywall', wc: 0xe2ddd2, ceiling: 'painted_drywall', cc: 0xeeeae2, trim: 0x5a4a3c, frame: 0x5a4a3c, rail: 0x6a5440, wainscot: 0x6a5440, lamp: 'recessed' };
    case 'clubhouse': return { floor: 'wood_plank', wall: 'painted_drywall', wc: pick([0xd8d0c0, 0xc8d0c8, 0xd6c8b8], n), ceiling: 'painted_drywall', cc: 0xf0ece4, trim: DARK, frame: 0x2e2c2a, wainscot: 0, lamp: 'pendant' };
    case 'parlor': return { weave: 'damask', fc: 0x5a2e2c, fc2: 0x74503e, wall: 'wallpaper', wc: 0xc8b898, ceiling: 'painted_plaster', cc: 0xece4d4, trim: DARK, frame: DARK, wainscot: 0x6e4628, classic: r.h > 3.2, sconce: true, drape: 0x6a2a2c, lamp: r.h > 3.4 ? 'chandelier' : 'drum' };
    case 'party': return { floor: 'hardwood', wall: 'wallpaper', wc: pick([0xb89a78, 0x8a9a88, 0xa88878], n), ceiling: 'painted_plaster', cc: 0xd8ccb8, trim: DARK, frame: DARK, wainscot: 0x5a3a26, rail: DARK, sconce: true, lamp: 'pendant' };
    case 'show': return { floor: 'hardwood', wall: 'exposed_brick', ceiling: 'painted_plaster', cc: 0x5a5450, trim: 0x2a2420, frame: 0x2a2420, wainscot: 0, sconce: true, lamp: 'track' };
    case 'kids': return { floor: 'luxury_vinyl_plank', wall: 'painted_drywall', wc: 0xf0e2c0, ceiling: 'acoustic_tile', trim: 0x4a7a9a, frame: 0xe8e4dc, wainscot: 0x7aa0b8, rail: 0xe8e4dc, lamp: 'recessed' };
    case 'gym': case 'cardio': return { floor: 'rubber_floor', wall: 'painted_drywall', wc: 0xe4e2dc, ceiling: r.h > 4.5 ? 'exposed_structure' : 'painted_drywall', cc: r.h > 4.5 ? 0x6a6a6c : 0xe8e6e2, trim: 0x2e3034, frame: 0x2e3034, accent: pick(ACCENTS, n), wainscot: 0, lamp: 'linear' };
    case 'weights': return { floor: 'rubber_floor', wall: 'painted_block', wc: 0xd8d4cc, ceiling: r.h > 4.5 ? 'exposed_structure' : 'painted_drywall', cc: r.h > 4.5 ? 0x5a5a5c : 0xdcdad6, trim: 0x2e3034, frame: 0x2e3034, accent: pick(ACCENTS, n), wainscot: 0, lamp: 'strip' };
    case 'cycle': return { floor: 'rubber_floor', wall: 'painted_drywall', wc: 0x8a8490, ceiling: 'painted_drywall', cc: 0x5a5860, trim: 0x2e3034, frame: 0x2e3034, accent: pick(ACCENTS, n), wainscot: 0, lamp: 'linear' };
    case 'yoga': return { floor: 'wood_plank', wall: 'painted_plaster', wc: pick([0xdcd4c4, 0xc8d0c0, 0xd8ccc4], n), ceiling: 'painted_plaster', cc: 0xf0ece4, trim: 0x9a7a58, frame: 0x9a7a58, wainscot: 0xa88a68, lamp: 'drum' };
    case 'therapy': return { floor: 'luxury_vinyl_plank', wall: 'painted_drywall', wc: 0xdce4e4, ceiling: 'acoustic_tile', trim: 0x6a7a80, frame: 0x8a7a68, rail: 0x6a8a9a, wainscot: 0, lamp: 'troffer' };
    case 'gymnastics': return { floor: 'rubber_floor', fc: 0x2f4a8a, wall: 'painted_plaster', wc: 0xece8e0, ceiling: 'exposed_structure', cc: 0xd8d8d4, trim: 0x24407a, frame: 0x24407a, wainscot: 0, banner: true, lamp: 'pendant' };
    case 'dance': return { floor: 'maple_sport_floor', wall: 'painted_plaster', wc: pick([0xeae4d8, 0xe2e4e0, 0xe8dcd4], n), ceiling: r.h > 4.2 ? 'beam' : 'painted_drywall', cc: 0xf0ece4, trim: 0x8a6a4a, frame: 0x8a6a4a, accent: pick([0x6a5a78, 0x4a6a78, 0x8a5a50], n), wainscot: 0, lamp: 'linear' };
    case 'adapted': return { floor: 'maple_sport_floor', wall: 'painted_block', wc: 0xe8e4dc, ceiling: 'painted_drywall', cc: 0xd8d8d4, trim: 0x13294b, frame: 0x13294b, accent: 0x13294b, wainscot: 0x13294b, lamp: 'linear' };
    case 'dojo': return { floor: 'maple_sport_floor', wall: 'padded_wall', wc: pick([0x3a4a6a, 0x6a3a3a], n), ceiling: 'painted_drywall', cc: 0xe8e6e2, trim: 0x2e3034, frame: 0x2e3034, wainscot: 0, lamp: 'linear' };
    case 'cinema': return { floor: 'carpet', fc: 0x4a3a40, wall: 'acoustic_panel', wc: pick([0x7a6a68, 0x5e6070], n), ceiling: 'painted_plaster', cc: 0x6a6460, trim: 0x2e2826, frame: 0x2e2826, wainscot: 0, sconce: true, drape: 0x6a1e26, lamp: 'recessed' };
    case 'playhouse': return { floor: 'carpet', fc: 0x6a2e30, wall: 'painted_plaster', wc: 0xa88a70, ceiling: 'painted_plaster', cc: 0xc8b8a0, trim: 0xb89a68, frame: OAK, wainscot: 0x5a3a26, classic: r.h > 3.6, sconce: true, drape: 0x7a1a22, lamp: 'drum' };
    case 'auditorium': return { floor: 'carpet', fc: pick([0x4e5664, 0x5e5650], n), wall: 'wood_panel', ceiling: 'painted_plaster', cc: 0xe4e0d8, trim: DARK, frame: DARK, wainscot: 0, lamp: 'recessed' };
    case 'boards': return { floor: 'hardwood', wall: 'painted_plaster', wc: 0x5a5450, ceiling: 'painted_plaster', cc: 0x4a4644, trim: 0x2a2828, frame: 0x2a2828, wainscot: 0, lamp: 'track' };
    case 'chancel': return { floor: 'carpet', fc: 0x6a2e30, wall: 'painted_plaster', wc: 0xe0d4bc, trim: OAK, frame: OAK, wainscot: 0x6e4628, classic: true, lamp: 'drum' };
    default: { const never: never = t; return never; }
  }
}

export function lightFor(t: Template, r?: PRoom): [number, number] {
  if (t === 'cinema' || t === 'show') return [0.9, 1.1];
  if (t === 'playhouse' || t === 'boards') return [0.9, r?.src.space?.light === 'dim' ? 1.6 : 1.2];
  if (t === 'gym' || t === 'weights' || t === 'cardio' || t === 'cycle' || t === 'dojo' || t === 'gymnastics' || t === 'therapy' || t === 'adapted') return [0.35, 1.2];
  if (t === 'dance') return [0.6, 1.2];
  if (t === 'conference' || t === 'auditorium') return [0.6, 1.15];
  return [0.85, 1.15];
}

const cap = (R: Room, n: number) => Math.max(1, Math.round(R.low ? n * 0.6 : n));
const corners = (R: Room, F: Frame, n = 2) => { for (const [u, v] of [[0.5, 0.5], [F.W - 0.5, 0.5], [0.5, F.D - 0.5], [F.W - 0.5, F.D - 0.5]].slice(0, n)) wall(R, plant(R), F.at(u, v), 0.3); };
const door = (R: Room, F: Frame): XZ => R.door?.at ?? F.at(F.W / 2, F.D);
const bin = (R: Room, F: Frame) => wall(R, R.m('acad_trash_bin', 'trash'), door(R, F), 0.4);
const upright = (R: Room) => R.m('acad_piano_upright', 'piano');
function leftBy(R: Room, sets: Item[][]) {
  if (R.low) return;
  sets.forEach(([t], i) => {
    if (i % 5 !== 1 || i > 12) return;
    const e = t.w / 2 + 0.3, at: XZ = [t.x + Math.cos(t.yaw) * e, t.z - Math.sin(t.yaw) * e], it = R.make(R.m('home_backpack'), at, [-Math.sin(t.yaw), -Math.cos(t.yaw)], { y: 0, solid: false });
    if (R.holds(itemRect(it)) && !R.items.some((o) => o !== t && o.y < 0.5 && o.h > 0.2 && overlaps(itemRect(o), itemRect(it)))) R.add(it);
  });
}

function podium(R: Room, F: Frame, o: { stage?: boolean; screen?: boolean; curtain?: boolean } = {}): { from: number; c: number } {
  const D = o.stage && F.D > 11 && (!o.screen || R.r.h > 3.8) ? stage(R, F, F.W > 16 ? 1.3 : 1) : null;
  let c = D?.c ?? F.W / 2, from = D ? D.v1 + 1.4 : 2.6;
  let sc: Item | null = null;
  if (o.screen) {
    sc = screen(R, F, clamp(F.W / 8, 0.9, 1.8), D ? 1.3 : 1.0) ?? screen(R, F, 1.2, D ? 1.3 : 1.0, true);
    if (sc && !D) c = F.of([sc.x, sc.z])[0];
    if (!sc) sc = tv(R, F, c, 1.2, 1.4);
    else projector(R, F, sc);
  } else if (o.curtain) curtain(R, F, c, (D?.w ?? 5) + 2, 2);
  const side = Math.min(2.2, F.W / 2 - 1);
  if (D) D.on(lectern(R), D.w * 0.25, 1.7);
  else if (!near(R, (u, v) => [R.put(F, lectern(R), u, v, 0)], c + side, 1.4, 0.2, 1.5)) from = 2.0;
  for (const s of [-1, 1]) R.one(R.put(F, speaker(R), c + s * ((D ? D.w / 2 + 1.1 : Math.min(F.W / 2 - 0.8, 3.2))), D ? D.v1 - 0.6 : 0.6, 0), 0.1);
  return { from, c };
}

function bar(R: Room, goal: XZ) {
  const back = R.m('com_back_bar', 'back_bar'), front = R.m('com_bar_counter', 'bar_counter'), stool = R.m('com_stool_bar', 'stool');
  if (back.h > R.r.h - 0.1 || Math.min(rw(R.r.inner), rd(R.r.inner)) < 6) return wall(R, front, goal, 0.8);
  const b = R.against(back, goal, { front: 2.8, gap: 0.2 });
  if (!b) return wall(R, front, goal, 1.0);
  const n: XZ = [-Math.sin(b.yaw), -Math.cos(b.yaw)], t: XZ = [n[1], -n[0]], at = (e: number, s = 0): XZ => [b.x + n[0] * e + t[0] * s, b.z + n[1] * e + t[1] * s];
  R.try([R.make(front, at(1.7), n), ...[-0.6, 0.6].map((s) => R.make(stool, at(2.55, s), [-n[0], -n[1]]))]);
  return b;
}

function ballroom(R: Room, F: Frame) {
  const { r } = R, big = r.area > 220, home = homely(r), dance = big && !R.has.has('lectern') && (R.has.has('dj_booth') || /wedding|gala|reception|ballroom/.test(R.text));
  const chair = chairOf(R, home ? 'home_dining_chair' : undefined);
  let from = 1.0;
  if (R.has.has('fireplace')) wall(R, R.m('home_fireplace', 'fireplace'), F.at(home ? F.W / 2 : F.W, home ? 0 : F.D / 2));
  if (r.faces) from = 2.5;
  else if (home) from = 1.2;
  else if (dance) {
    const D = F.D > 14 ? stage(R, F, 1.2) : null, c = D?.c ?? F.W / 2;
    curtain(R, F, c, 9, 2, 4.5);
    const dj = R.m('com_dj_booth');
    if (D) { D.on(dj, 0, 1.3); for (const s of [-1, 1]) D.on(speaker(R), s * 2.3, 1.2); } else near(R, (u, v) => [R.put(F, dj, u, v, 0)], c, 1.4, 0.2, 2);
    const mid = F.D > 22 && F.W > 13, w = clamp(F.W * 0.4, 5, 9), d = clamp(F.D * 0.22, 4, 7), v0 = mid ? F.D * 0.45 - d / 2 : (D?.v1 ?? 2.2) + 0.3;
    const fl = R.add(R.put(F, R.own('floor', w, 0.01, d), c, v0 + d / 2, 0));
    R.taken.push(itemRect(fl));
    from = mid ? (D?.v1 ?? 2.2) + 0.8 : v0 + d + 0.3;
  } else if (/gallery/.test(R.text)) {
    for (const s of [-1, 1]) near(R, (u, v) => [R.put(F, R.m('acad_vitrine_museum', 'display_case'), u, v, 0)], F.W / 2 + s * 3, 1.6, 0.5, 2);
    from = 2.6;
  } else from = podium(R, F, { stage: big || R.has.has('stage_platform'), screen: R.asks(/screen|lectern/) || !big, curtain: true }).from;
  R.walks(1.1, R.taken.slice());
  const host = String(R.f.L.kind);
  if (R.has.has('bar_counter') || (big && /hotel|event_venue|stadium/.test(host) && !/church|fellowship|ghtc/i.test(`${R.f.b.name} ${R.text}`))) bar(R, F.at(0, F.D * 0.7));
  else {
    for (let i = 0; i < (big ? 2 : 1); i++) {
      const it = wall(R, R.m('home_counter_run', 'counter', 'coffee_bar'), F.at(0, F.D * 0.6), 1.0, 0.05);
      if (it) { atop(R, it, R.m('hd_clutter_cafe_pastry_board'), it.h, -0.4); atop(R, it, R.m('hd_clutter_cafe_counter_cups'), it.h, 0.4); }
    }
  }
  if (big && !dance) near(R, (u, v) => [R.put(F, R.m('acad_grand_piano', 'piano', 'grand_piano'), u, v, 1)], 2.4, 1.6, 0.4, 2);
  if (R.has.has('mixing_console')) wall(R, R.m('util_mixing_console'), F.at(F.W / 2, F.D));
  if (R.has.has('ping_pong_table')) near(R, (u, v) => [R.put(F, R.m('util_ping_pong_table', 'ping_pong', 'ping_pong_table'), u, v, 0)], F.W / 2, F.D - 3, 1.2, 3);
  const v0 = R.full && !dance ? Math.min(from, 2.2) : from;
  const most = cap(R, r.area > 800 ? 34 : 24), mark = R.taken.length, had = R.items.length;
  let sets = R.long ? [] : rounds(R, F, most, { v0 }, chair);
  if (!R.long && (sets.length < 3 || (!big && R.full && seatsIn(R) < R.want * 0.8))) sets = sets.concat(scatter(R, F, big ? Math.max(0, Math.ceil((R.want - seatsIn(R)) / 8)) : Math.max(4, Math.ceil((R.want - seatsIn(R)) / 8)), chair));
  if (!R.long && !big) sets = sets.concat(wings(R, F, (G) => banquet(R, G, chair), 4.2, 6));
  if (R.long || sets.length < (R.has.has('banquet_table') ? 1 : 2)) {
    R.taken.length = mark; R.items.length = had;
    const t = R.m('com_table_communal', 'table');
    sets = tables(R, F, t, chair, 12, { v0: dance ? v0 : from * 0.6 });
    sets = sets.concat(wings(R, F, (G) => fourTop(R, G, chair, true), 3.2), infill(R, F, (G) => fourTop(R, G, chair, true), 3, 1.1));
    dress(R, sets, ['cafe_latte', 'cafe_pastry_board', 'office_plant', 'kitchen_fruit', 'cafe_condiments']);
  } else if (big) {
    wings(R, F, (G) => banquet(R, G, chair), 4.2, 6);
    grid(R, F, highTop(R, F), 2.6, 2.6, 4, 0.8, { v0: F.D * 0.6 });
  } else {
    const t = R.m('com_table_banquet', 'round_table', 'banquet_table');
    infill(R, F, (G) => (u, v) => ring(R, G.at(u, v), { ...t, w: t.w * 0.7, d: t.d * 0.7 }, chair, 5, 0.95), 3, 0.7);
  }
  corners(R, F, 4);
  wall(R, R.m('util_coat_rack'), door(R, F), 0.6);
  if (/gallery/.test(R.text)) pictures(R, ART.fresh, 3, 12, 1.6); else pictures(R, ART.warm, 5, 8, 1.4);
  guests(R, big ? 6 : 4);
}

function fellowship(R: Room, F: Frame) {
  const { r } = R, chair = chairOf(R, 'home_dining_chair');
  R.walks(1.0);
  if (!/mosque|islamic/i.test(String(R.f.b.name))) wall(R, upright(R), F.at(F.W * 0.25, 0), 0.9);
  if (R.asks(/screen/)) projector(R, F, screen(R, F, 1.1, 1.0));
  if (R.has.has('speaker')) for (const s of [1, F.W - 1]) wall(R, speaker(R), F.at(s, 0), 0.4);
  for (let i = 0; i < (r.area > 150 || R.has.has('serving_counter') ? 2 : 1); i++) {
    const it = wall(R, R.m('home_counter_run', 'counter', 'coffee_bar'), F.at(F.W, F.D * 0.45), 1.1, 0.02);
    if (it) { atop(R, it, R.m(i ? 'hd_clutter_kitchen_dishes' : 'home_coffee_maker'), it.h, -0.45); atop(R, it, R.m(i ? 'hd_clutter_kitchen_fruit' : 'hd_clutter_cafe_counter_cups'), it.h, 0.4); }
  }
  buffet(R, F.at(F.W, F.D * 0.6));
  if (R.has.has('kitchenette')) wall(R, R.m('util_kitchenette', 'kitchen_counter', 'kitchenette'), F.at(F.W, F.D * 0.8));
  if (r.area > 140 && !R.full) near(R, (u, v) => lounge(R, F)(u, v, 0), 2.6, F.D - 2.8, 0.6, 3);
  if (R.has.has('ping_pong_table')) near(R, (u, v) => [R.put(F, R.m('util_ping_pong_table', 'ping_pong', 'ping_pong_table'), u, v, 0)], F.W * 0.7, F.D - 3, 1.2, 3);
  const sets = tables(R, F, R.m('com_table_communal', 'table'), chair, cap(R, 14), { v0: R.full ? 0.3 : 1 });
  dress(R, sets, ['cafe_latte', 'cafe_pastry_board', 'kitchen_fruit', 'study_book_stack', 'cafe_condiments', 'office_plant', 'living_board_games']);
  if (sets.length < 2) tables(R, F, R.m('home_dining_table', 'table'), chair, 6);
  wings(R, F, (G) => fourTop(R, G, chair, true), 3.2);
  infill(R, F, (G) => fourTop(R, G, chair, true), 4, 1.0);
  wall(R, R.m('home_bookshelf', 'bookshelf'), F.at(0, F.D * 0.4));
  wall(R, R.m('util_coat_rack'), door(R, F), 0.6);
  corners(R, F);
  bin(R, F);
  hangNear(R, R.m('acad_bulletin_board', 'board', 'bulletin_board'), door(R, F), 1.1, { w: 1.5, h: 1.0 });
  notice(R, F.at(0, F.D * 0.65), SHOWS.crayons, 2.0);
  if (r.area > 100) hangNear(R, R.m('acad_bulletin_board', 'board', 'bulletin_board'), F.at(F.W * 0.7, 0), 1.1, { w: 1.5, h: 1.0 });
  pictures(R, ART.warm, 6, 3);
  guests(R, 5);
}

function community(R: Room, F: Frame) {
  const { r } = R, chair = chairOf(R, pick(['hd_var_acad_chair_library_a', 'home_dining_chair', 'hd_venues_banquet_chair'], r.i));
  R.walks(1.0);
  let v0 = 1.6;
  if (R.has.has('stage_platform')) v0 = podium(R, F, { stage: true, screen: true }).from;
  else { const sc = r.area > 60 ? screen(R, F, 1.1, 1.0) : null; if (sc) projector(R, F, sc); else tv(R, F); }
  if (R.has.has('whiteboard') || r.area > 150) notice(R, F.at(F.W * 0.85, 0));
  wall(R, R.m('com_coffee_bar', 'counter', 'coffee_bar'), F.at(0, F.D * 0.5), 1.0);
  if (r.area > 120) buffet(R, F.at(0, F.D * 0.7));
  let end = F.D;
  if (r.area > 150 && F.D > 12 && !R.full) {
    end = F.D * 0.68;
    near(R, (u, v) => lounge(R, F, 'club')(u, v, 0), F.W * 0.25, F.D - 2.8, 0.6, 3);
    if (r.kind === 'lounge' || R.has.has('ping_pong_table')) near(R, (u, v) => [R.put(F, R.m('util_ping_pong_table', 'ping_pong', 'ping_pong_table'), u, v, 0)], F.W * 0.72, F.D - 3, 1.1, 3);
    else near(R, (u, v) => lounge(R, F, 'club')(u, v, 0), F.W * 0.72, F.D - 2.8, 0.6, 3);
  }
  const sets = tables(R, F, R.m(R.full ? 'com_table_communal' : 'hd_var_acad_table_group_study_a', 'table'), chair, cap(R, 16), { v0, v1: end });
  if (sets.length < 2) sets.push(...tables(R, F, R.m('util_folding_table', 'table', 'folding_table'), chair, 6));
  if (end < F.D) sets.push(...grid(R, F, fourTop(R, F, chair), 3.2, 3.2, 3, 1.0, { v0: end }));
  dress(R, sets, /after.?school|club|part/.test(R.text) ? ['living_board_games', 'dorm_snacks', 'study_book_stack', 'cafe_latte', 'study_textbook', 'office_plant'] : ['living_board_games', 'office_meeting', 'study_book_stack', 'cafe_latte', 'office_paperwork', 'cafe_takeaway']);
  leftBy(R, sets);
  wings(R, F, (G) => fourTop(R, G, chair), 3.0);
  infill(R, F, (G) => fourTop(R, G, chair), 3, 1.1);
  for (let i = 0; i < (r.area > 120 ? 2 : 1); i++) wall(R, R.m('acad_storage_cabinet', 'cabinet', 'storage_cabinet'), F.at(F.W, F.D * 0.4), 0.8, 0.02);
  wall(R, R.m('acad_bookshelf_office', 'bookshelf'), F.at(F.W, F.D * 0.6));
  corners(R, F);
  bin(R, F);
  hangNear(R, R.m('acad_bulletin_board', 'board', 'bulletin_board'), door(R, F), 1.1);
  hangNear(R, R.m('acad_wall_clock', 'clock'), F.at(0, F.D * 0.3), 2.1);
  pictures(R, ART.fresh, 5, 5);
  guests(R, 5);
}

function conference(R: Room, F: Frame) {
  const { r } = R, chair = chairOf(R);
  const { from } = podium(R, F, { stage: r.area > 250, screen: true });
  R.walks(1.0, R.taken.slice());
  wall(R, R.m('com_coffee_bar', 'counter', 'coffee_bar'), F.at(F.W * 0.3, F.D), 1.0);
  buffet(R, F.at(F.W * 0.6, F.D));
  const t = R.m('com_table_communal', 'table'), o = { v0: from, v1: F.D - 1.4, u0: 0.4, u1: F.W - 0.4 };
  let sets = R.has.has('banquet_table') ? rounds(R, F, cap(R, 14), o) : [];
  const seated = !sets.length && ((/presentation|lecture|visitor/.test(R.text) && !R.has.has('folding_table')) || (R.full && (R.long || /auditorium|lecture/.test(R.text)))) && rows(R, F, chair, { from, to: F.D - 1.4, budget: Math.max(cap(R, 90), Math.min(160, R.want)), edge: 0.8, centre: F.W > 8 }).length >= 12;
  if (!sets.length && !seated) sets = grid(R, F, classTable(R, F, t, chair), R.full ? 3.2 : 3.4, R.full ? 2.1 : 2.2, R.full ? Math.min(40, Math.ceil(R.want / 4)) : cap(R, 24), R.full ? 0.4 : 0.5, o);
  if (sets.length < 2 && !seated) sets = tables(R, F, t, chair, 8);
  dress(R, sets.filter((g, i) => g[0].kind === 'table' && i % 2 === 0), ['office_meeting', 'study_laptop', 'cafe_latte', 'office_paperwork', 'study_textbook']);
  wings(R, F, (G) => classTable(R, G, t, chair), 3.4);
  if (R.has.has('piano')) wall(R, upright(R), F.at(0, 1.5));
  corners(R, F);
  bin(R, F);
  pictures(R, ART.civic, 6, 4);
  guests(R, 6);
}

function clubhouse(R: Room, F: Frame) {
  const { r } = R, chair = chairOf(R, 'hd_var_home_dining_chair_a'), team = /team/.test(R.text);
  R.walks(1.0);
  const screenAt = tv(R, F, F.W / 2, 1.1, team ? 1.8 : 1.4), c = screenAt ? F.of([screenAt.x, screenAt.z])[0] : F.W / 2;
  const L = lounge(R, F, team ? 'leather' : 'club');
  near(R, (u, v) => L(u, v, 0), c, 3.0, 0.5, 2.5);
  if (F.W > 12) near(R, (u, v) => L(u, v, 0), c + (c > F.W / 2 ? -5 : 5), 3.0, 0.6, 2);
  if (team) wall(R, R.m('acad_trophy_case', 'display_case'), F.at(0, F.D * 0.5));
  else wall(R, R.m('home_kitchen_run', 'kitchen_counter', 'kitchenette'), F.at(F.W, F.D * 0.6), 1.0) ?? wall(R, R.m('util_kitchenette', 'kitchen_counter', 'kitchenette'), F.at(F.W, F.D * 0.6), 1.0);
  if (r.area > 110 && r.kind === 'lounge') near(R, (u, v) => [R.put(F, R.m('com_pool_table', 'pool_table'), u, v, 0)], F.W * 0.3, F.D * 0.75, 1.3, 4);
  const sets = tables(R, F, R.m('com_table_communal', 'table'), chair, cap(R, clamp(Math.round(r.area / 35), 1, 8)), { v0: 4 });
  dress(R, sets, team ? ['cafe_condiments', 'kitchen_fruit'] : ['living_board_games', 'study_laptop', 'cafe_latte', 'dorm_snacks']);
  if (!team) grid(R, F, highTop(R, F), 2.8, 2.8, cap(R, 4), 0.9, { v0: 4 });
  wings(R, F, (G) => fourTop(R, G, chair, true), 3.2);
  wall(R, R.m('home_bookshelf', 'bookshelf'), F.at(0, F.D * 0.7));
  corners(R, F, 3);
  pictures(R, ART.fresh, 5, 5, 1.35);
  guests(R, 4);
}

function parlor(R: Room, F: Frame) {
  R.walks(1.0);
  const fire = wall(R, R.m('home_fireplace', 'fireplace'), F.at(F.W / 2, 0), 1.0);
  const L = lounge(R, F, 'leather');
  grid(R, F, L, 4.6, 5.0, cap(R, 3), 1.0, { v0: fire ? 1 : 0 });
  const sets = grid(R, F, fourTop(R, F, chairOf(R, 'home_dining_chair'), true), 3.2, 3.2, cap(R, 5), 0.9);
  dress(R, sets, ['cafe_latte', 'cafe_pastry_board']);
  wall(R, upright(R), F.at(0, F.D * 0.3));
  for (let i = 0; i < 2; i++) wall(R, R.m('home_bookshelf', 'bookshelf'), F.at(F.W, F.D * 0.5), 0.8, 0.02);
  wall(R, R.m('home_floor_lamp', 'lamp'), F.at(0.4, F.D - 0.4), 0.3);
  corners(R, F);
  pictures(R, ART.warm, 4, 6);
  guests(R, 3);
}

function party(R: Room, F: Frame) {
  const chair = chairOf(R, 'com_chair_wood_slat'), narrow = Math.min(F.W, F.D) < 5;
  if (!narrow) R.walks(0.9);
  if (R.has.has('bar_counter')) bar(R, F.at(0, F.D * 0.5));
  else if (!narrow) buffet(R, F.at(F.W / 2, 0));
  let sets = R.has.has('banquet_table') && !narrow ? rounds(R, F, cap(R, 12), {}, chair) : [];
  if (!sets.length) {
    sets = tables(R, F, R.m(narrow ? 'home_dining_table' : 'com_table_communal', 'table'), chair, cap(R, 10));
    if (!sets.length) sets = grid(R, F, (u, v) => [R.put(F, R.m('com_table_two_top', 'cafe_table'), u, v, 1), R.put(F, chair, u, v - 0.6, 0), R.put(F, chair, u, v + 0.6, 2)], 2, 2.4, 6, 0.3);
    dress(R, sets, /pizza/i.test(`${R.f.b.name} ${R.r.src.tenant ?? ''}`) ? ['dorm_pizza', 'cafe_condiments'] : ['bar_wine', 'cafe_latte']);
  }
  wings(R, F, (G) => fourTop(R, G, chair, true), 3.0);
  infill(R, F, (G) => fourTop(R, G, chair, true), 5, 0.8);
  if (R.asks(/tv|screen/)) tv(R, F);
  corners(R, F, narrow ? 1 : 2);
  pictures(R, ART.warm, 4, 5);
  guests(R, 4);
}

function kids(R: Room, F: Frame) {
  R.walks(1.0);
  const rug = R.m('hd_var_home_rug_a', 'rug'), bag = R.m('home_bean_bag', 'armchair');
  near(R, (u, v) => [R.put(F, rug, u, v, 0, { w: 3.6, d: 2.6 }), R.put(F, bag, u - 1, v, 1), R.put(F, bag, u + 1, v + 0.3, 3)], F.W * 0.3, 2.6, 0.5, 3);
  for (let i = 0; i < 3; i++) wall(R, R.m('util_toy_shelf', 'bookshelf', 'toy_shelf'), F.at(0, F.D * 0.5), 0.8, 0.05);
  wall(R, R.m('util_cubbies', 'cabinet', 'cubbies'), door(R, F));
  const sets = tables(R, F, R.m('home_dining_table', 'table'), chairOf(R, 'acad_chair_student'), 6);
  dress(R, sets, ['living_board_games', 'study_book_stack']);
  notice(R, F.at(F.W, F.D / 2), SHOWS.crayons);
  pictures(R, ART.fresh, 4, 3);
}

function gig(R: Room, F: Frame, D: Deck | null) {
  const mic = R.m('util_microphone'), stand = R.m('acad_music_stand');
  if (D) { D.on(mic, 0, 1.7, 2); D.on(mic, -1.5, 1.5, 2); D.on(stand, 1.4, 1.5, 2); D.on(speaker(R), -D.w / 2 + 0.5, 0.6); D.on(speaker(R), D.w / 2 - 0.5, 0.6); return D.v1; }
  curtain(R, F, F.W / 2, 5, 1);
  for (const [p, du] of [[mic, 0], [stand, 1.2], [speaker(R), -2], [speaker(R), 2.2]] as [Piece, number][]) R.one(R.put(F, p, F.W / 2 + du, 1.0, p === mic || p === stand ? 2 : 0));
  return 1.6;
}

function show(R: Room, F: Frame) {
  const { r } = R;
  const D = r.faces ? null : stage(R, F, F.W < 8 ? 0.8 : 1);
  if (D) curtain(R, F, D.c, D.w + 1.5, 1);
  const from = (r.faces ? 1.5 : gig(R, F, D)) + 1.3;
  R.walks(1.0, R.taken.slice());
  if (R.has.has('mixing_console')) wall(R, R.m('util_mixing_console'), F.at(F.W / 2, F.D));
  rows(R, F, chairOf(R), { c: r.faces ? F.of(r.faces.door.at)[0] : D?.c, from, budget: Math.max(cap(R, 80), Math.min(r.faces ? 200 : 140, R.want)), edge: 0.7, centre: F.W > 8 });
  pictures(R, ART.show, 4, 4);
  guests(R, 4);
}


function mirrors(R: Room, goal: XZ, most = 8, y = 0.4) {
  const h = Math.min(2.0, R.r.h - y - 0.4);
  let best: { s: Room['sides'][number]; a: number; b: number; score: number } | null = null;
  for (const s of R.sides) for (const [a, b] of R.clear(s, y, y + h, 0.4)) {
    const q = s.at((a + b) / 2), score = Math.min(most, b - a) - Math.hypot(q[0] - goal[0], q[1] - goal[1]) * 0.5;
    if (b - a > 2 && (!best || score > best.score)) best = { s, a, b, score };
  }
  if (!best) return;
  const w = Math.min(most, best.b - best.a);
  return R.hang(best.s, R.own('mirror', w, h, 0.04), (best.a + best.b) / 2, y, {}, true);
}

const kit = (R: Room) => ({
  tread: R.m('com_treadmill', 'treadmill'), ell: R.m('hd_sport_elliptical', 'treadmill', 'elliptical'), bike: R.m('com_exercise_bike', 'exercise_bike'),
  row: R.m('com_rowing_machine', 'exercise_bike', 'rowing_machine'), rack: R.m('com_squat_rack', 'squat_rack'), bells: R.m('com_dumbbell_rack', 'weights', 'dumbbell_rack'),
  press: R.m('com_weight_bench', 'weight_bench'), flat: R.m('util_weight_bench', 'weight_bench'), cable: R.m('com_cable_machine', 'squat_rack', 'weight_machine'),
  lat: R.m('hd_sport_lat_pulldown', 'squat_rack', 'weight_machine'), chest: R.m('hd_sport_chest_press', 'squat_rack', 'weight_machine'), leg: R.m('hd_sport_leg_press', 'squat_rack', 'weight_machine'),
  mat: R.m('com_yoga_mat', 'yoga_mat'),
});
type Kit = ReturnType<typeof kit>;
const fits = (R: Room, p: Piece) => p.h < R.r.h - 0.08;

function line(R: Room, F: Frame, kinds: Piece[], v: number, most: number, pitch = 1.5, u0 = 0.8, u1 = F.W - 0.8) {
  const n = Math.min(most, Math.floor((u1 - u0) / pitch)), per = Math.ceil(n / kinds.length);
  let got = 0;
  for (let i = 0; i < n; i++) {
    const p = kinds[Math.min(kinds.length - 1, Math.floor(i / per))];
    const u = (u0 + u1) / 2 + (i - (n - 1) / 2) * pitch;
    if ([0, 1.0].some((o) => R.one(R.put(F, p, u, v + o + p.d / 2, 2), 0.2))) got++;
  }
  return got;
}

function freeWeights(R: Room, K: Kit, at: XZ, n: number) {
  const m = mirrors(R, at, Math.min(10, n * 3 + 1)), goal: XZ = m ? [m.x, m.z] : at;
  for (let i = 0; i < n; i++) {
    const it = wall(R, K.bells, goal, 1.0, 0.3);
    if (!it) break;
    const f: XZ = [-Math.sin(it.yaw), -Math.cos(it.yaw)];
    R.one(R.make(K.flat, [it.x + f[0] * 2.0, it.z + f[1] * 2.0], f), 0.3);
  }
}

function amenities(R: Room, F: Frame) {
  if (/^(recreation|academic|school|community|dorm|stadium)$/.test(String(R.f.L.kind))) hangNear(R, R.m('acad_water_fountain', 'fountain'), door(R, F), 0.52);
  if (R.r.area > 60) wall(R, R.m('acad_bench_corridor', 'bench'), door(R, F), 0.6);
  bin(R, F);
  hangNear(R, R.m('acad_wall_clock', 'clock'), F.at(F.W, F.D / 2), Math.min(2.2, R.r.h - 0.5));
}

function circuit(R: Room, F: Frame, kinds: Piece[], most: number, v0: number, v1 = F.D - 1) {
  const ok = kinds.filter((p) => fits(R, p));
  if (!ok.length) return;
  const grow = Math.max(1, Math.sqrt(((F.W - 1.2) * Math.max(1, v1 - v0)) / (2.8 * 3.0) / most)), sv = 3.0 * grow;
  const got = grid(R, F, (u, v) => [R.put(F, ok[Math.abs(Math.round((v - v0) / sv)) % ok.length], u, v, 0)], 2.8 * grow, sv, most, 0.7, { v0, v1, u0: 0.6, u1: F.W - 0.6 });
  const slim = [...ok].sort((a, b) => a.w * a.d - b.w * b.d).slice(0, 2);
  if (got.length < most * 0.7) grid(R, F, (u, v, i) => [R.put(F, slim[i % slim.length], u, v, 1)], 2.2, 2.4, Math.ceil(most * 0.7) - got.length, 0.8, { v0, v1, u0: 0.6, u1: F.W - 0.6 });
}

function gym(R: Room, F: Frame) {
  const { r } = R, K = kit(R), small = r.area < 70, big = r.area > 250;
  R.walks(1.1);
  if (r.area > 500 || R.has.has('reception_desk')) wall(R, R.m('acad_reception_desk', 'reception'), door(R, F), 1.2);
  for (const s of small ? [0] : [-1, 1]) tv(R, F, F.W / 2 + s * F.W * 0.22, Math.min(1.7, r.h - 1.1), 1);
  const cardio = [K.tread, K.ell, K.bike];
  let v = 0.5;
  const lines = small ? 1 : clamp(Math.round(F.D / 9), 1, 3), share = F.W > F.D * 1.8 ? F.W * 0.55 : F.W - 0.8;
  for (let i = 0; i < lines; i++) { line(R, F, i === 2 ? [K.row, K.bike] : i ? [K.bike, K.ell] : cardio, v, cap(R, small ? 4 : 10), 1.5, 0.8, share); v += 3.3; }
  freeWeights(R, K, F.at(0, F.D * 0.7), small ? 1 : big ? 3 : 2);
  if (!small) wall(R, K.cable, F.at(F.W, F.D * 0.65), 1.2);
  if (big || R.has.has('squat_rack')) for (let i = 0; i < (big ? 3 : 1); i++) wall(R, K.rack, F.at(F.W / 2, F.D), 1.0, 0.6);
  amenities(R, F);
  if (small) {
    for (const p of [fits(R, K.chest) ? K.chest : K.press, K.ell, K.bike]) near(R, (u, w) => [R.put(F, p, u, w, 2)], F.W * 0.6, F.D - 2, 0.5, 4);
    grid(R, F, (u, w) => [R.put(F, K.mat, u, w, 0)], 1.4, 2.4, 2, 0.3);
  } else {
    const end = F.D - (big ? 4 : 1);
    if (r.area > 120) grid(R, F, (u, w) => [R.put(F, K.mat, u, w, 0)], 1.5, 2.5, big ? 6 : 3, 0.3, { u0: F.W * 0.6, u1: F.W - 1, v0: end - 5, v1: end });
    circuit(R, F, [K.chest, K.lat, K.leg, K.press], cap(R, clamp(Math.round(r.area / 20), 2, 24)), v, end);
  }
  pictures(R, ART.sport, 6, big ? 4 : 2, 1.4);
  wings(R, F, (G) => (u, w, i) => [R.put(G, [K.tread, K.leg, K.bike][i % 3], u, w, 2)], 2.8, 6);
  if (!big) infill(R, F, (G) => (u, w, i) => [R.put(G, [K.bike, K.flat, K.tread][i % 3], u, w, 2)], 3, 1.0);
}

function weights(R: Room, F: Frame) {
  const { r } = R, K = kit(R), big = r.area > 150;
  R.walks(1.0);
  freeWeights(R, K, F.at(F.W / 2, 0), clamp(Math.floor(F.W / 4), 1, 4));
  for (let i = 0; i < clamp(Math.round(r.area / 60), 1, 6); i++) if (!wall(R, K.rack, F.at(i % 2 ? F.W : 0, F.D * 0.6), 0.9, 0.5)) break;
  if (r.area > 60) wall(R, K.cable, F.at(F.W / 2, F.D), 1.1);
  if (R.asks(/treadmill|bike/)) for (let i = 0; i < (big ? 4 : 1); i++) R.one(R.put(F, i % 2 ? K.bike : K.tread, 1.2 + i * 1.5, F.D - 1.5, 0), 0.2);
  if (r.area < 60) for (const p of [K.press, K.flat, K.chest]) near(R, (u, v) => [R.put(F, p, u, v, 0)], F.W / 2, F.D * 0.65, 0.5, 3);
  amenities(R, F);
  if (r.area >= 60) circuit(R, F, r.area > 500 ? [K.rack, K.press, K.rack, K.leg, K.chest] : [K.press, K.chest, K.leg, K.lat], cap(R, clamp(Math.round(r.area / 22), 1, 32)), 3.2);
  wings(R, F, (G) => (u, w, i) => [R.put(G, [K.press, K.leg][i % 2], u, w, 0)], 3.2, 8);
  infill(R, F, (G) => (u, w, i) => [R.put(G, [K.flat, K.press][i % 2], u, w, 0)], 3, 1.0);
  pictures(R, ART.sport, 6, big ? 5 : 2, 1.4);
}

function cardio(R: Room, F: Frame) {
  const K = kit(R);
  R.walks(1.1);
  for (const s of [-1, 1]) tv(R, F, F.W / 2 + s * F.W * 0.22, Math.min(1.7, R.r.h - 1.1), 1);
  amenities(R, F);
  const kinds = [[K.tread], [K.ell], [K.bike], [K.row]];
  for (let v = 0.6, i = 0; v < F.D - 3 && i < 6; v += 3.4, i++) line(R, F, kinds[i % 4], v, cap(R, 12));
  pictures(R, ART.sport, 6, 4, 1.4);
}

function cycle(R: Room, F: Frame) {
  const K = kit(R);
  mirrors(R, F.at(F.W / 2, 0), 8);
  R.walks(1.0);
  near(R, (u, v) => [R.put(F, K.bike, u, v, 0)], F.W / 2, 1.4, 0.2, 2);
  for (const s of [-1, 1]) wall(R, speaker(R), F.at(F.W / 2 + s * 3, 0), 0.4);
  amenities(R, F);
  grid(R, F, (u, v) => [R.put(F, K.bike, u, v, 2)], 1.3, 2.1, cap(R, 30), 0.4, { v0: 3, v1: F.D - 1, u0: 0.8, u1: F.W - 0.8, stagger: true });
}

function yoga(R: Room, F: Frame) {
  const { r } = R, mat = R.m('com_yoga_mat', 'yoga_mat'), group = /group|multi.?purpose|fitness/.test(String(r.src.name ?? '').toLowerCase());
  mirrors(R, F.at(F.W / 2, 0), group ? 10 : 6);
  R.walks(0.9);
  near(R, (u, v) => [R.put(F, mat, u, v, 1)], F.W / 2, 1.3, 0.2, 2);
  for (let i = 0; i < (r.area > 150 ? 3 : 2); i++) {
    const it = wall(R, R.m('home_tv_stand', 'cabinet', 'cubbies'), F.at(0, F.D * 0.5), 0.7, 0.02);
    if (it) atop(R, it, i % 2 ? R.m('home_table_lamp', 'lamp') : R.m('hd_clutter_office_plant'), it.h);
  }
  if (group) for (const s of [-1, 1]) { wall(R, speaker(R), F.at(F.W / 2 + s * 4, 0), 0.4); wall(R, R.m('com_dumbbell_rack', 'weights', 'dumbbell_rack'), F.at(F.W / 2 + s * 3, F.D), 0.8); }
  else corners(R, F, 4);
  if (R.has.has('lockers')) wall(R, R.m('acad_lockers', 'lockers'), F.at(F.W, F.D));
  for (let i = 0; i < clamp(Math.round(r.area / 80), 1, 4); i++) wall(R, R.m('com_bench_dining', 'bench'), F.at(F.W, F.D * (0.3 + i * 0.15)), 0.6);
  if (r.area > 300) near(R, (u, v) => [R.put(F, R.m('acad_reception_desk', 'reception'), u, v, 2)], F.W / 2, F.D - 2, 0.8, 4);
  const most = cap(R, 40), grow = clamp(Math.sqrt((F.W * F.D) / 4.2 / most), 1, 1.3);
  grid(R, F, (u, v) => [R.put(F, mat, u, v, 2)], 1.5 * grow, 2.6 * grow, most, 0.3, { v0: 2.4, v1: F.D - 0.8, u0: 1, u1: F.W - 1, stagger: true });
  wings(R, F, (G) => (u, v) => [R.put(G, mat, u, v, 2)], 2.6, 8);
  pictures(R, ART.calm, 5, 4);
}

function therapy(R: Room, F: Frame) {
  const { r } = R, K = kit(R), bed = R.m('com_massage_table', 'exam_table', 'massage_table'), stool = R.m('acad_stool_lab', 'stool');
  R.walks(1.1);
  const bay = (G: Frame) => (u: number, v: number) => [R.put(G, bed, u, v, 1), R.put(G, stool, u, v + 0.85, 2)];
  const split = F.W > 8 ? Math.max(3.6, F.W * 0.38) : F.W;
  grid(R, F, bay(F), 3.3, 2.5, cap(R, clamp(Math.round(r.area / 25), 2, 10)), 0.5, { u1: split, v0: 0.5, v1: split < F.W ? F.D : F.D * 0.55 });
  const u0 = split < F.W ? split + 0.5 : 0.6;
  line(R, F, [K.bike, K.tread, K.ell], split < F.W ? 0.5 : F.D * 0.55, clamp(Math.round(r.area / 25), 2, 8), 1.5, u0);
  wall(R, K.bells, F.at(F.W, F.D * 0.6), 0.9);
  wall(R, R.m('hd_clinic_cart'), F.at(0, F.D), 0.6);
  wall(R, R.m('acad_storage_cabinet', 'cabinet'), F.at(F.W, F.D));
  if (R.has.has('squat_rack')) wall(R, K.rack, F.at(F.W, F.D * 0.4), 0.9);
  if (r.area > 100) wall(R, K.cable, F.at(F.W * 0.7, F.D), 1.0);
  grid(R, F, (u, v) => [R.put(F, K.mat, u, v, 0)], 1.4, 2.4, r.area > 100 ? 4 : 2, 0.3, { u0, v0: F.D * 0.6 });
  circuit(R, F, [K.leg, K.flat, K.chest, K.lat, K.row], cap(R, clamp(Math.round(r.area / 22), 1, 10)), split < F.W ? 3.4 : F.D * 0.7, F.D - 0.6);
  wings(R, F, bay, 3, 4);
  if (R.has.has('whiteboard')) notice(R, F.at(F.W, F.D * 0.4), SHOWS.agenda);
  pictures(R, ART.calm, 5, 5);
}

function dojo(R: Room, F: Frame) {
  const K = kit(R), w = Math.max(3, F.W - 4), d = Math.max(3, F.D - 4);
  R.add(R.put(F, R.own('mats', w, 0.04, d), F.W / 2, F.D / 2, 0));
  R.taken.push(F.box((F.W - w) / 2, (F.D - d) / 2, (F.W + w) / 2, (F.D + d) / 2));
  for (let i = 0; i < 3; i++) wall(R, R.m('com_bench_dining', 'bench'), F.at(0, F.D * (0.25 + i * 0.25)), 0.5);
  wall(R, R.m('acad_lockers', 'lockers'), door(R, F), 0.6);
  wall(R, K.bells, F.at(F.W, F.D / 2), 0.6);
  wings(R, F, (G) => (u, v, i) => [R.put(G, [K.row, K.press, K.bike][i % 3], u, v, 0)], 3, 8);
}


function cinema(R: Room, F: Frame) {
  const back = cinemaFront(R, F);
  let [c, v0] = back ? F.of([back.x, back.z]) : [F.W / 2, 0], w = back ? picture(back.w, back.h).w : 4;
  if (back) {
    const gap = (back.w - w) / 2;
    if (gap > 1.6) for (const s of [-1, 1]) R.one(R.put(F, speaker(R), c + s * (w / 2 + 0.9), Math.max(0, v0) + 0.9, 0));
  } else {
    const sc = screen(R, F, 2.4, 0.6, true, 1.4);
    if (sc) { [c, v0] = F.of([sc.x, sc.z]); w = sc.w; }
  }
  R.walks(1.0);
  projector(R, F, back);
  const from = Math.max(0, v0) + clamp(w * 0.55, 2.3, 5), budget = cap(R, R.r.area > 200 ? 76 : 30);
  if (R.has.has('lounge_chair') && !R.has.has('theater_seat')) rows(R, F, R.m('hd_var_acad_chair_lounge_a', 'armchair', 'lounge_chair'), { c, from, pitch: 1.6, most: 5, budget: 24 });
  else if (rows(R, F, R.m('com_theater_seats', 'seat_row', 'theater_seat'), { c, from, pitch: 1.25, budget, edge: 0.8, most: F.W > 13 ? 5 : 3 }).length < 2) rows(R, F, R.m('hd_var_acad_chair_lounge_a', 'armchair'), { c, from, pitch: 1.7, most: 5, budget: 20 });
  pictures(R, ART.show, 4, 4);
  guests(R, R.r.area > 200 ? 6 : 3);
}

function parlourSet(on: (p: Piece, du: number, dv: number, f?: 0 | 1 | 2 | 3) => unknown, R: Room) {
  const ch = chairOf(R, 'com_chair_wood_slat');
  on(R.m('com_table_four_top', 'cafe_table'), 0.6, 1.3); on(ch, -0.2, 1.3, 1); on(ch, 1.4, 1.3, 3);
  on(R.m('hd_var_home_armchair_a', 'armchair'), -1.6, 0.9); on(R.m('home_floor_lamp', 'lamp'), -2.2, 0.4);
  on(R.m('home_bookshelf', 'bookshelf'), -0.6, 0.35); on(R.m('home_plant', 'plant'), 2.1, 0.5);
}

function house(R: Room, F: Frame, t: 'playhouse' | 'auditorium') {
  const { r } = R, show = t === 'playhouse';
  let from = 2.5, c = F.W / 2;
  if (r.faces) { c = F.of(r.faces.door.at)[0]; openFront(R); from = 2.2; }
  else if (show) {
    const D = stage(R, F, F.W > 14 ? 1.3 : F.W < 8 ? 0.8 : 1);
    curtain(R, F, D?.c ?? c, (D?.w ?? 5) + 2, 0, 6);
    if (D) { parlourSet(D.on, R); from = D.v1 + 1.2; c = D.c; }
    else { parlourSet((p, du, dv, f = 0) => R.one(R.put(F, p, c + du, dv + 0.3, f)), R); from = 3.6; }
  } else {
    const D = F.D > 12 && F.W > 10 && r.h > 4 ? stage(R, F, 1.3) : null;
    c = D?.c ?? c;
    const sc = screen(R, F, clamp(F.W / 6, 1, 2.4), D ? 1.2 : 0.9, true, 1.25), half = (sc?.w ?? 3) / 2;
    if (sc && !D) c = F.of([sc.x, sc.z])[0];
    projector(R, F, sc);
    const pod = lectern(R), desk = R.m('com_table_communal', 'table'), ch = chairOf(R);
    if (D) {
      D.on(pod, D.w * 0.3, 1.6); from = D.v1 + 1.6;
      if (!R.has.has('piano')) { D.on(desk, -D.w * 0.18, 1.5); for (const o of [-0.7, 0, 0.7]) D.on(ch, -D.w * 0.18 + o, 0.75); }
    } else {
      near(R, (u, v) => [R.put(F, pod, u, v, 0)], c + half + 0.8, 1.5, 0.2, 2); from = 3.4;
      if (F.W > 9) near(R, (u, v) => [R.put(F, desk, u, v, 0), ...[-0.7, 0, 0.7].map((o) => R.put(F, ch, u + o, v - desk.d / 2 - 0.3, 0))], c - half - 0.6, 1.6, 0.2, 1.5);
      const side = R.m('acad_wall_display', 'wall_tv', 'display_screen');
      for (const s of [-1, 1]) if (F.W > 12) R.mount(F, side, c + s * (half + 2.4), 1.3, { w: side.w * 1.3, h: side.h * 1.3 });
    }
    if (R.has.has('piano')) { if (D) D.on(upright(R), -D.w * 0.28, 0.8); else wall(R, upright(R), F.at(1, 0)); }
  }
  R.walks(1.1, R.taken.slice());
  if (show || R.has.has('mixing_console')) for (const o of [0, -3, 3, -5, 5]) if (near(R, (u, v) => [R.put(F, R.m('util_mixing_console'), u, v, 2)], c + o, F.D - 0.9, 0.3, 1)) break;
  const seat = show ? R.m('com_theater_seats', 'seat_row', 'theater_seat') : R.has.has('fixed_lecture_seat') ? R.m('acad_lecture_seats_row', 'seat_row', 'fixed_lecture_seat') : R.m('com_auditorium_seats', 'seat_row', 'theater_seat');
  const got = rows(R, F, seat, { c, from, centre: F.W > 9, budget: cap(R, 64), edge: 1.0, to: F.D - 1.2, pitch: seat.d + 0.42 });
  if (got.length < 3) rows(R, F, chairOf(R), { c, from, budget: 60, edge: 0.8 });
  pictures(R, show ? ART.show : ART.civic, 5, 6, 1.4);
  guests(R, 6);
}

function openFront(R: Room) {
  const at = R.r.faces!.door.at, by = (x: number, z: number) => Math.hypot(x - at[0], z - at[1]) < 1.6;
  R.zones = R.zones.filter((q) => !by((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2));
  R.ways = R.ways.filter((p) => !by(p[0], p[1]));
}

function boards(R: Room, F: Frame) {
  const gap = R.r.faces!.door, c = F.of(gap.at)[0], other = R.f.plan.rooms[R.r.faces!.room];
  openFront(R);
  R.walks(1.2);
  curtain(R, F, c, Math.max(F.W, gap.w), other.kind === 'bar' ? 1 : 0, 7);
  const v = clamp(F.D * 0.5, 0.8, 4);
  if (other.kind === 'bar' || R.asks(/drum|microphone/)) {
    R.one(R.put(F, R.m('util_microphone'), c, v, 2)); R.one(R.put(F, R.m('acad_music_stand'), c + 1.3, v, 2));
    for (const s of [-1, 1]) R.one(R.put(F, speaker(R), c + s * Math.min(3, F.W / 2 - 0.6), v, 0));
    return;
  }
  if (other.kind === 'ballroom') {
    const half = Math.min(F.W, gap.w) / 2, ch = chairOf(R, 'hd_var_acad_chair_student_a'), stand = R.m('util_music_stand');
    near(R, (u, w) => [R.put(F, R.m('acad_grand_piano', 'piano', 'grand_piano'), u, w, 1)], c - Math.min(5, half * 0.55), v, 0.3, 2);
    for (const o of [-0.8, 0.8]) R.one(R.put(F, R.m('util_microphone'), c + o, Math.min(F.D - 1.2, v + 1.2), 2));
    for (let i = 0; i < (half > 6 ? 8 : 4); i++) {
      const n = half > 6 ? 8 : 4, a = (i / (n - 1) - 0.5) * 1.6, rad = Math.min(3.2, F.D * 0.6), u = c + Math.min(4, half * 0.4) + Math.sin(a) * rad * 0.8, w = Math.max(0.8, v + 0.6 - Math.cos(a) * rad * 0.5);
      R.try([R.put(F, ch, u, w, 0), R.put(F, stand, u, w + 0.65, 2)], 0.02);
    }
    if (half > 7) near(R, (u, w) => [R.put(F, lectern(R), u, w, 0)], c + half - 2.5, Math.min(F.D - 1.5, v + 1), 0.2, 1.5);
    for (const s of [-1, 1]) R.one(R.put(F, speaker(R), c + s * (half - 1), Math.max(0.6, F.D - 1), 0));
    return;
  }
  for (const o of [-2.6, -1.2]) near(R, (u, w) => [R.put(F, R.m('hd_var_home_armchair_a', 'armchair'), u, w, 0)], c + o, Math.max(1, v - 1), 0.1, 1);
  near(R, (u, w) => fourTop(R, F, chairOf(R, 'com_chair_wood_slat'), true)(u, w, 0), c + 1.6, v + 0.5, 0.3, 2);
  near(R, (u, w) => [R.put(F, R.m('home_bookshelf', 'bookshelf'), u, w, 0)], c + 3.6, Math.max(0.8, v - 1.6), 0.2, 2);
  near(R, (u, w) => [R.put(F, R.m('home_floor_lamp', 'lamp'), u, w, 0)], c - 3.4, Math.max(0.8, v - 1.2), 0.1, 1.5);
  near(R, (u, w) => [R.put(F, upright(R), u, w, 1)], c - 4.5, v + 0.8, 0.2, 1.5);
}

function chancel(R: Room, F: Frame) {
  const c = F.of(R.r.faces!.door.at)[0];
  R.zones = [];
  R.one(R.put(F, R.m('com_altar', 'altar'), c, 2.0, 0));
  R.one(R.put(F, lectern(R), c + 3, F.D - 1.6, 0));
  R.one(R.put(F, R.m('acad_grand_piano', 'piano', 'grand_piano'), c - 4.5, F.D - 2.2, 1));
  const pew = R.m('com_pew', 'pew');
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) R.one(R.put(F, pew, c + s * (5.2 + i * 1.2), 2.6, s > 0 ? 3 : 1));
}

const LAY: Record<Template, (R: Room, F: Frame) => void> = {
  ballroom, fellowship, community, conference, clubhouse, parlor, party, show, kids, gym, weights, cardio, cycle, yoga, therapy, dojo, gymnastics, dance, adapted, cinema,
  playhouse: (R, F) => house(R, F, 'playhouse'), auditorium: (R, F) => house(R, F, 'auditorium'), boards, chancel,
};

const SHOWING: Partial<Record<Template, number>> = { gym: SHOWS.game, cardio: SHOWS.workout, weights: SHOWS.workout, clubhouse: SHOWS.game, party: SHOWS.film, community: SHOWS.welcome, ballroom: SHOWS.welcome, fellowship: SHOWS.hymns, dance: SHOWS.workout, cinema: SHOWS.film };

function lay(t: Template, R: Room, F: Frame) {
  R.shows = SHOWING[t];
  LAY[t](R, F);
  if (R.r.area < 40 || R.npcs.some((n) => n.role === 'staff')) return;
  if (/community|conference/.test(t)) {
    const at = R.items.find(focal);
    if (at) R.lead([at.x - Math.sin(at.yaw) * 1.3 + Math.cos(at.yaw) * 1.1, at.z - Math.cos(at.yaw) * 1.3 - Math.sin(at.yaw) * 1.1], [-Math.sin(at.yaw), -Math.cos(at.yaw)]);
    else R.lead(F.at(F.W / 2 + 1, 1.4), F.dir(0));
  } else if (/yoga|cycle/.test(t)) R.lead(F.at(F.W / 2, 1.3), F.dir(0));
}

const count = (R: Room) => R.items.reduce((n, i) => n + (i.y < 0.1 && (i.solid || i.seat || i.kind === 'yoga_mat') ? i.w * i.d : 0), 0);

const facing = /cinema|playhouse|auditorium|show|conference|ballroom|cycle|yoga|dance|adapted/;

export function furnish(f: Floor, r: PRoom, t: Template): Room {
  const clear = r.area < 60 ? 1.0 : 1.3, R = new Room(f, r, clear);
  let frames: Frame[];
  if (r.faces) {
    const d = r.faces.door, n: XZ = d.a === r.i ? d.n : [-d.n[0], -d.n[1]], s = r.src.kind === 'stage' ? -1 : 1;
    frames = [new Frame(r.inner, [Math.round(n[0] * s) || 0, Math.round(n[1] * s) || 0])];
  } else {
    const ahead = facing.test(t);
    frames = R.ranked((G) => {
      let s = backing(R, G, Math.min(6, G.W * 0.6), t === 'cinema') * (ahead ? 6 : 2);
      if (ahead && G.D < 6) s -= 5;
      if (t === 'gym' || t === 'cardio') s += r.windows.filter((w) => G.of(w.at)[1] < 1).length * 1.5 + (G.W > G.D ? 2 : 0) + (G.W > G.D * 1.8 && G.D > 5.5 ? 6 : 0);
      if (t === 'dance') { const m = frontRun(R, G, 0.25, Math.min(2.6, r.h - 0.3)); s += m ? Math.min(16, m.b - m.a) * 1.5 : -10; }
      if (t === 'adapted') s += G.D > G.W ? 20 : 0;
      return s;
    }).slice(0, t === 'dance' || t === 'adapted' ? 1 : ahead ? 3 : 2);
  }
  let best = R, top = -1, front = frames[0];
  frames.forEach((F, i) => {
    const Q = i ? new Room(f, r, clear) : R;
    lay(t, Q, F);
    const score = count(Q) * (i ? 0.8 : 1);
    if (score > top) { top = score; best = Q; front = F; }
  });
  if (t !== 'gymnastics' && (!facing.test(t) || /ballroom|playhouse|auditorium/.test(t)) && R.ways.length > 1) {
    const Q = new Room(f, r, clear);
    Q.open = true;
    LAY[t](Q, front);
    if (count(Q) > count(best) * 1.2 && Q.joined()) best = Q;
  }
  const want = Math.min(360, Math.ceil(Math.min((r.src.capacity ?? 0) * 0.65, r.area / 2.2)));
  if (want && !R.low && /ballroom|fellowship|community|conference|party|show/.test(t) && seatsIn(best) < want * 0.95) {
    for (const [F, long] of [[front, false], ...frames.filter((G) => G !== front).slice(0, 1).map((G) => [G, false] as const), ...(t === 'ballroom' && r.area > 220 ? [] : [[front, true]])] as [Frame, boolean][]) {
      const Q = new Room(f, r, 1.1);
      Q.open = true; Q.full = true; Q.want = want; Q.long = long;
      lay(t, Q, F);
      if (seatsIn(Q) > seatsIn(best) * 1.1 && Q.joined()) best = Q;
      if (seatsIn(best) >= want) break;
    }
  }
  return best;
}
