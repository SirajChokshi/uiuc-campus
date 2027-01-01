import { clamp } from '../geom.ts';
import { over } from './tpl-civic-care.ts';
import { curtain } from './tpl-civic-curtain.ts';
import { Group, row, solo, type Fit, type Piece, type Spot } from './tpl-civic-fit.ts';
import { art, bay, casework, chart, circle, counter, desk, feature, lounge, pair, plants, scatter, top, wallDesk, type Chart, type Dressing, type Job, type More, type Scheme } from './tpl-civic-templates.ts';

const ACCENT: Record<string, number> = { insure: 0x8e3b34, advise: 0x3e5c4c, loan: 0x3a5274, tax: 0x5a4a3c };

export function moreScheme(j: Job, type: More): Scheme {
  switch (type) {
    case 'rehab':
      return { look: { floor: j.sub === 'hall' ? 'maple_sport_floor' : 'rubber_floor', fc: j.sub === 'hall' ? undefined : 0x55585e, wall: 'painted_drywall', wc: 0xe6e4de, ceiling: j.sub === 'hall' ? 'exposed_structure' : 'acoustic_tile', cc: j.sub === 'hall' ? 0xd8d8d4 : undefined, trim: 0x4a5058, frame: 0x6a7078, lamp: j.sub === 'hall' ? 'linear' : 'troffer' },
        dado: { c: 0x56708e, h: 1.1, rail: 0xd8d4cc }, feature: { c: 0x4a6484, frame: 0xd8d4cc }, warm: 0.6, power: 1.2, sign: 0x3a506c };
    case 'agency': {
      const c = ACCENT[j.sub ?? ''] ?? ACCENT.advise;
      return { look: { floor: 'carpet', fc: 0x7a746c, wall: 'painted_drywall', wc: 0xe6e0d4, ceiling: 'acoustic_tile', trim: 0x5a4a3c, frame: 0x5a4a3c, lamp: 'recessed' },
        dado: { c: 0xcfc6b6, h: 0.95, rail: 0x8a6a4a, wood: true }, feature: { c, frame: 0xe8e2d6 }, warm: 0.75, power: 1.15, sign: c };
    }
    default: { const never: never = type; return never; }
  }
}

const mid = (p: Piece | null) => { const g = new Group().add(p, 0, 0); g.fore = 0; return g; };
const BARS: Piece = { id: 'parallel_bars', kind: 'parallel_bars', key: '', w: 0.8, h: 1, d: 3, y: 0, top: 1, seat: false, solid: true };

function rehab(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area;
  const bed = S.get('exam_table', 'com_massage_table'), bike = S.get('exercise_bike', 'com_exercise_bike'), mill = S.get('treadmill', 'com_treadmill');
  const cross = S.get('treadmill', 'hd_sport_elliptical', 'com_treadmill'), rower = S.get('exercise_bike', 'com_rowing_machine', 'com_exercise_bike');
  const mat = S.get('rug', 'com_yoga_mat'), rack = S.get('weights', 'com_dumbbell_rack'), flat = S.get('weight_bench', 'util_weight_bench');
  const press = S.get('weight_bench', 'hd_sport_leg_press'), pull = S.get('squat_rack', 'hd_sport_lat_pulldown'), cable = S.get('squat_rack', 'com_cable_machine');
  const stool = S.get('chair', 'hd_var_com_chair_shell_b', 'acad_chair_library'), cart = S.get('cabinet', 'hd_clinic_cart');
  if (!bed) return false;
  const big = A > 400, k = clamp(Math.round(A / 45), 1, 4);

  const want = clamp(Math.round(A / 28), 2, big ? 10 : 7);
  const open = bay(bed, null, null, stool), shut = bay(bed, cart, curtain(2.2));
  let n = 0;
  while (n < want && F.wall(n % 2 ? shut : open, { face: 1, at: 0, air: 0.5 })) n++;
  if (n < Math.min(want, 4)) { const free = bay(bed, null, null, stool); free.fore = 0; n += scatter(F, free, Math.min(want, 4) - n, 1.3); }
  if (!n) return false;

  const cardio = row([mill, cross, bike, bike].slice(0, Math.max(2, k)), 0.55, 1);
  const c = F.wall([cardio, row([mill, bike], 0.55, 0.9), row([bike, bike], 0.5, 0.8), solo(bike, 0.7)], { face: 0, near: F.pt(-0.5, 0.45), air: 0.4 })
    ?? F.floor([row([bike, bike], 0.5, 0.6), row([mill, bike], 0.5, 0.6)], F.pt(-0.25, 0.4), F.dir(1), { air: 0.9, reach: 4 });
  if (A > 140) F.wall([row([bike, bike, rower], 0.55, 0.8), row([bike, bike], 0.5, 0.7)], { near: c?.at, air: 0.4 });
  const w = F.wall([solo(rack, 1.2)], { face: 0, near: F.pt(0.5, 0.45), air: 0.4 }) ?? F.floor(mid(rack), F.pt(0.25, 0.45), F.dir(3), { air: 1, reach: 4 });
  if (w && !over(F, D, w, 'stretch', 0, 1.3, 1.5, 1.05)) chart(F, D, 'stretch', undefined, 1.4, 1);
  if (!w) chart(F, D, 'stretch', undefined, 1.4, 1);
  if (A > 90) {
    F.wall([solo(cable, 1.4), solo(pull, 1)], { near: w?.at, air: 0.5 }) ?? F.floor(mid(pull), F.pt(0.3, 0.3), F.dir(3), { air: 1, reach: 4 });
    F.wall([solo(press, 0.9)], { near: w?.at, air: 0.5 }) ?? F.floor(mid(press), F.pt(0.25, 0.6), F.dir(3), { air: 1, reach: 4 });
  }

  const bars = mid(BARS);
  for (let i = 0; i < (big ? 3 : A > 100 ? 2 : 1); i++) F.floor(bars, F.pt(i % 2 ? 0.12 : -0.1, 0.5 + (i >> 1) * 0.15), F.into, { air: 1.1, reach: 5 });
  const mats = new Group().add(flat, 0, 0).add(mat, -0.9, 0, 0, { opt: true }).add(mat, 0.9, 0, 0, { opt: true });
  mats.fore = 0;
  for (let i = 0; i < clamp(Math.round(A / 90), 1, 4); i++) F.floor(mats, F.pt(i % 2 ? -0.2 : 0.15, 0.3 + (i >> 1) * 0.3), F.dir(1), { air: 1.5, reach: 5 });
  if (big) {
    const cardioSet = row([mill, cross, mill, cross], 0.6, 0.8), bikeSet = row([bike, bike, rower, bike], 0.6, 0.8);
    const lift = row([press, pull, rack], 1, 1), tables = row([bed, bed, bed], 1.3, 0.8);
    [cardioSet, lift, tables, bikeSet, lift, cardioSet].forEach((g, i) => F.floor(g, F.pt((i % 3 - 1) * 0.28, i < 3 ? 0.3 : 0.7), i < 3 ? F.into : F.back, { air: 2, reach: 6 }));
  } else if (A > 150) F.floor(row([bike, bike], 0.5, 0.6), F.pt(-0.25, 0.25), F.back, { air: 1.3, reach: 4 });

  F.wall(wallDesk(S, S.get('desk', 'hd_var_acad_desk_office_a', 'acad_desk_office'), S.get('office_chair', 'hd_var_acad_chair_task_b', 'acad_chair_task'), 'hd_var_acad_monitor_keyboard_a', 'office_paperwork'), { near: F.entry });
  F.wall([casework(S, 1), casework(S, 0)], { away: F.entry });
  F.wall([solo(S.get('shelf', 'util_cubbies')), solo(S.get('cabinet', 'util_storage_cabinet'))], { at: 1 });
  F.wall(solo(S.get('bench', 'acad_bench_corridor'), 0.6), { near: F.entry });
  if (j.name && c) feature(F, D, c, 4.5, j.name);
  chart(F, D, 'body', undefined, 0.75, 1);
  if (A > 120) chart(F, D, 'stretch', F.pt(-0.5, 0.8), 1.4, 1);
  for (let i = 0; i < clamp(Math.round(A / 80), 1, 3); i++) F.hang(art(S, 'calm', i), { at: 0.2 + i * 0.3 }, 1.9, 1.3);
  F.hang(S.get('clock', 'acad_wall_clock'), {}, 2.5, 1.5);
  return true;
}

const MESS = ['office_paperwork', 'office_binders', 'office_meeting', 'office_plant'];
const POSTER: Record<string, Chart> = { insure: 'cover', advise: 'plan', loan: 'loans', tax: 'taxes' };

function agency(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area;
  const rec = S.get('reception', 'acad_reception_desk'), d = S.get('desk', 'hd_var_acad_desk_office_b', 'acad_desk_office');
  const ch = S.get('office_chair', 'hd_var_acad_chair_conference_b', 'acad_chair_task'), guest = S.get('chair', 'hd_var_com_chair_shell_b', 'acad_chair_library');
  const arm = S.get('armchair', 'hd_var_acad_chair_lounge_b', 'acad_chair_lounge'), sofa = S.get('sofa', 'hd_var_acad_sofa_lounge_b', 'acad_sofa_lounge');
  const files = S.get('cabinet', 'acad_filing_cabinet_lateral'), books = S.get('bookshelf', 'acad_bookshelf_office');

  let c: Spot | null = null;
  if (A > 40) {
    c = F.wall(counter(rec, 1, 1.05, null, 1.1), { near: F.pt(0.25, 0.4), air: 0.3 }) ?? F.wall(counter(rec, 1, 1, null, 0.9), { near: F.entry, glass: true });
    if (c) { const b = c.g.box; F.reserve(c, b.x0 - 0.3, 0, b.x1 + 0.3, b.z1 + 1.2); feature(F, D, c, b.x1 - b.x0 + 1.2, j.name); }
  }
  const rest = F.wall([...(A > 70 ? [lounge(S, sofa, arm, 'hd_var_home_rug_a', 1)] : []), pair(S, arm), row([guest, guest], 0.15, 0.5)], { near: F.pt(-0.5, 0.2), air: 0.4 })
    ?? F.floor(circle(S, arm, arm, 'hd_var_home_rug_a'), F.pt(-0.25, 0.25), F.back, { air: 0.8, reach: 4 });
  if (rest) F.hang(art(S, 'calm', 0), { near: rest.at }, 1.75, 1.2);

  const t = S.get('table', 'hd_var_acad_table_group_study_a', 'acad_table_group_study');
  if (t && A > 120) {
    const g = mid(t).on(top(S, 'study_laptop'), -0.4, 0.2, t.h).on(top(S, 'office_meeting'), 0.4, -0.15, t.h, 2);
    for (const s of [-1, 1]) for (const x of [-0.45, 0.45]) g.add(ch, x, s * (t.d / 2 + 0.3), s > 0 ? 2 : 0);
    const m = F.floor(g, F.pt(0.25, 0.75), F.back, { air: 1.3, reach: 5 });
    if (m) F.hang(S.get('wall_tv', 'hd_var_acad_wall_display_b', 'acad_wall_display'), { near: m.at }, 1.8);
  }

  const want = clamp(Math.round(A / 22), 2, 8);
  const at = (i: number, guests = 2) => desk(S, d, ch, guest, guests, i % 2 ? 'hd_var_acad_monitor_keyboard_b' : 'hd_var_acad_monitor_keyboard_a', MESS[i % MESS.length]);
  let n = 0;
  for (let i = 0; i < want; i++) {
    const aim = F.pt(i % 2 ? 0.5 : -0.5, 0.95 - (i >> 1) * 0.15);
    const g = at(i);
    g.fore = 0;
    if (A > 70 && i % 2 === 0 && F.floor(g, F.pt(((i >> 1) % 2 ? 0.15 : -0.15), 0.6 + (i >> 2) * 0.15), F.back, { air: 1.3, reach: 3 })) { n++; continue; }
    if (i < 5 && F.wall(at(i), { near: aim, air: 1, gap: 0.3 })) { n++; continue; }
    if (F.floor(g, F.pt(((i % 3) - 1) * 0.28, 0.8 - Math.floor(i / 3) * 0.18), F.back, { air: 1.1, reach: 4 })) n++;
  }
  if (!n) F.wall([at(0, 1), wallDesk(S, d, ch)], { away: F.entry });
  if (!F.count('desk')) return false;

  F.wall([row([files, files, S.get('printer', 'acad_printer_mfp')], 0.05, 0.7), row([files, files], 0.02, 0.6), solo(files)], { away: F.entry });
  F.wall([row([books, books], 0.02), solo(books)], { at: 0.8 });
  if (A > 150) { F.wall(row([files, files, files], 0.02, 0.7), { at: 0.2 }); F.wall(solo(S.get('cabinet', 'com_coffee_bar'), 0.8), { near: rest?.at }); }
  if (!D.feature && c === null) feature(F, D, rest, 3.5, j.name);
  const poster = POSTER[j.sub ?? ''] ?? 'plan';
  chart(F, D, poster, rest?.at ?? F.entry, 0.8, 1.05);
  if (A > 80) chart(F, D, poster, F.pt(0, 1), 0.8, 1.05);
  for (let i = 1; i <= clamp(Math.round(A / 50), 1, 4); i++) F.hang(art(S, 'calm', i), { at: 0.15 + i * 0.2 }, 1.75, 1.2);
  F.hang(S.get('clock', 'acad_wall_clock'), {}, 2.4, 1.3);
  plants(F, clamp(Math.round(A / 50), 1, 4));
  F.sit(clamp(Math.round(A / 60), 1, 3), /chair/);
  return true;
}

export function layMore(F: Fit, j: Job, type: More): Dressing | null {
  const D: Dressing = { charts: [] };
  const make: Record<More, (F: Fit, j: Job, D: Dressing) => boolean> = { rehab, agency };
  return make[type](F, j, D) ? D : null;
}
