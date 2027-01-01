import { clamp } from '../geom.ts';
import { curtain } from './tpl-civic-curtain.ts';
import { Group, row, solo, type Fit, type Piece, type Spot, type Stock } from './tpl-civic-fit.ts';
import { art, bay, casework, chart, circle, feature, lounge, pair, plants, scatter, schemeOf, top, wallDesk, type Care, type Chart, type Dressing, type Job, type Scheme } from './tpl-civic-templates.ts';

export function careScheme(j: Job, seed: number): Scheme {
  const pick = <T>(l: T[]) => l[seed % l.length];
  switch (j.type) {
    case 'ward': {
      const c = j.sub === 'baby' ? 0xc9a9a0 : j.sub === 'calm' ? 0x9aa88e : pick([0x8fa3a8, 0xb3a48c, 0x98a58f]);
      return { look: { floor: 'luxury_vinyl_plank', wall: 'painted_drywall', wc: 0xebe5da, ceiling: 'acoustic_tile', trim: 0x6e645a, frame: 0x9a7a5a, lamp: 'recessed' },
        dado: { c: 0xd8cfc0, h: 0.95, rail: 0xb08a60, wood: true }, feature: { mat: 'wood_panel', c, frame: 0x8a6444 }, warm: 0.7, power: 1.1, sign: c };
    }
    case 'surgery':
      return { look: { floor: 'tile_large_light', fc: 0xa8b8b4, wall: 'painted_drywall', wc: 0xb8ccc8, ceiling: 'acoustic_tile', trim: 0x7a8488, frame: 0x9aa0a4, lamp: 'troffer' },
        dado: { c: 0x7f9e9a, h: 1.1, rail: 0xc0c6c8 }, warm: 0.35, power: 1.22, sign: 0x3f6f86 };
    case 'imaging':
      return { look: { floor: 'tile_large_light', wall: 'painted_drywall', wc: 0xd6dde2, ceiling: 'acoustic_tile', trim: 0x5a626a, frame: 0x6a7078, lamp: 'recessed' },
        dado: { c: 0x6c8296, h: 1.0, rail: 0xc8ccd0 }, feature: { c: 0x56708a, frame: 0xc8ccd0 }, warm: 0.45, power: 1.12, sign: 0x3f5670 };
    case 'vet': case 'support':
      if (j.sub === 'large') return { look: { floor: 'polished_concrete', fc: 0xa8a49c, wall: 'painted_block', wc: 0xd8d4c8, ceiling: 'painted_plaster', trim: 0x6a645c, frame: 0x6a645c, lamp: 'troffer' },
        dado: { c: 0x7a6a58, h: 1.2, rail: 0x5a5048 }, warm: 0.6, power: 1.15, sign: 0x4f7a64 };
      return { look: { floor: 'vinyl_tile', wall: 'painted_drywall', wc: 0xe6e6dc, ceiling: 'acoustic_tile', trim: 0x6a6a64, frame: 0x8a7a64, lamp: 'troffer' },
        dado: { c: j.type === 'vet' ? 0x7fa08c : 0x8a98a4, h: 1.1, rail: 0xd8d4cc }, feature: { c: 0x6f9480, frame: 0xf0ece4 }, warm: 0.5, power: 1.15, sign: 0x4f7a64 };
    case 'nurses':
      return { look: { floor: 'luxury_vinyl_plank', wall: 'painted_drywall', wc: 0xe6e2d8, ceiling: 'acoustic_tile', trim: 0x6e645a, frame: 0x9a7a5a, lamp: 'troffer' },
        dado: { c: 0x8fa3a8, h: 1.0, rail: 0xb08a60, wood: true }, feature: { mat: 'wood_panel', c: 0xffffff, frame: 0x8a6444 }, warm: 0.6, power: 1.15, sign: 0x4f6f80 };
    default: return schemeOf(j, seed);
  }
}

const mid = (p: Piece | null) => { const g = new Group().add(p, 0, 0); g.fore = 0; return g; };
const kit = (S: Stock) => ({
  cart: S.get('cabinet', 'hd_clinic_cart'), steel: S.get('cabinet', 'util_storage_cabinet', 'acad_storage_cabinet'), sink: S.get('sink', 'acad_sink_cabinet'),
  desk: S.get('desk', 'hd_var_acad_desk_office_a', 'acad_desk_office'), small: S.get('desk', 'hd_var_acad_desk_office_a', 'acad_desk_office'),
  task: S.get('office_chair', 'hd_var_acad_chair_task_b', 'acad_chair_task'),
  clock: S.get('clock', 'acad_wall_clock'), screen: curtain(2.3),
});

export function over(F: Fit, D: Dressing, s: Spot | null, kind: Chart, x: number, y: number, w: number, h: number) {
  const b = s && F.behind(s);
  if (!s || !b || y + h > F.r.h - 0.1) return false;
  const p = F.pos(s, x, 0), t = (p[0] - b.side.w.a[0]) * b.side.w.dx + (p[1] - b.side.w.a[1]) * b.side.w.dz;
  const m = { side: b.side, t0: t - w / 2, t1: t + w / 2, y0: y, y1: y + h };
  if (m.t0 < 0.2 || m.t1 > b.side.len - 0.2 || b.side.cuts.some((c) => c.t0 < m.t1 + 0.15 && c.t1 > m.t0 - 0.15)) return false;
  F.hold(m); D.charts.push({ m, kind });
  return true;
}

function ward(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const bed = S.get('hospital_bed', 'com_hospital_bed'), stand = S.get('nightstand', 'home_nightstand'), arm = S.get('armchair', 'hd_var_acad_chair_lounge_b', 'acad_chair_lounge');
  const crib = S.get('crib', 'home_crib');
  if (!bed) return false;
  if (j.sub === 'nicu') {
    const rock = S.get('chair', 'home_rocking_chair');
    const g = new Group().add(crib, 0, (crib?.d ?? 0.8) / 2 + 0.3).add(rock, 1.4, 0.8, 3, { opt: true }).add(K.cart, -1.4, 0.3, 0, { opt: true });
    g.fore = 0.8;
    const s = F.wall([g, solo(crib, 0.6)], { away: F.entry });
    over(F, D, s, 'vitals', 0, 1.5, 0.6, 0.45);
    if (!F.count('chair')) F.wall(solo(rock, 0.3), { near: s?.at });
    F.wall(casework(S, 1), { near: F.entry });
    F.wall(solo(S.get('sofa', 'hd_var_acad_sofa_lounge_b')), { face: 0 });
    F.hang(art(S, 'kids', F.r.i), {}, 1.7);
    return !!s;
  }
  const place = (full: boolean, screened = false, need = 0) => {
    const g = new Group().add(bed, 0, 0.12 + bed.d / 2);
    g.fore = 0.7;
    if (stand) g.add(stand, -(bed.w / 2 + 0.15 + stand.w / 2), stand.d / 2 + 0.05, 0, { opt: need < 1 }).on(top(S, 'office_plant'), -(bed.w / 2 + 0.15 + stand.w / 2), stand.d / 2 + 0.05, stand.h);
    if (full && arm) g.add(arm, bed.w / 2 + 0.45 + arm.w / 2, 0.9, 0, { opt: need < 2 });
    if (screened) g.add(K.screen, -(bed.w / 2 + 1.1), K.screen.w / 2 + 0.1, 1, { opt: true });
    return g;
  };
  const many = A > 75;
  if (many) {
    const want = clamp(Math.round(A / 28), 2, 14), g = place(true, true, 1);
    let n = 0;
    if (A > 150) {
      F.floor(pod(S, K.desk, K.task, 2), F.pt(0, 0.35), F.back, { air: 1.5, reach: 5 });
      const twin = new Group();
      twin.fore = 0;
      twin.add(K.screen, 0, 0, 0, { opt: true });
      for (const s of [-1, 1]) {
        const t = s > 0 ? 0 : 2;
        twin.add(bed, 0, s * (0.2 + bed.d / 2), t);
        if (stand) twin.add(stand, s * (bed.w / 2 + 0.4), s * 0.45, t, { opt: true });
        twin.add(arm, -s * (bed.w / 2 + 0.8), s * 1.1, t, { opt: true });
      }
      n = 2 * scatter(F, twin, Math.floor(want / 3), 2);
    }
    while (n < want) { const s = F.wall(g, { away: F.entry, air: A > 150 ? 1.8 : 0.8, at: 0 }); if (!s) break; over(F, D, s, 'vitals', 0.5, 1.45, 0.55, 0.4); n++; }
    if (n < want) scatter(F, place(true, true), want - n, 1.4);
    for (let i = 0; i < clamp(Math.round(A / 60), 1, 5); i++) F.hang(art(S, 'calm', i), { at: 0.2 + i * 0.15 }, 1.8, 1.3);
    if (!F.count('hospital_bed')) F.wall(place(false));
    F.wall(casework(S, 1));
    F.wall(wallDesk(S, K.desk, K.task), { near: F.entry });
  } else {
    const s = F.wall([place(true, false, 2), place(true, false, 1), place(true), place(false)], { face: 0, near: F.pt(0, 0.6), air: 0.2 }) ?? F.floor(place(false), F.mid, F.back, { air: 0.1, rim: 0.1 });
    if (!s) return false;
    feature(F, D, s, 3);
    if (j.sub !== 'calm') over(F, D, s, 'vitals', 0.75, 1.5, 0.6, 0.45);
    over(F, D, s, 'care', -0.8, 1.3, 0.55, 0.7);
    F.hang(S.get('wall_tv', 'home_tv_wall'), { near: F.pos(s, 0, 4.5) }, 1.8);
    if (j.sub === 'baby') F.wall(solo(crib, 0.5), { near: s.at, air: 0.4 });
    if (j.sub === 'icu') F.wall(solo(K.cart, 0.3), { near: s.at });
    const sofa = S.get('sofa', 'hd_var_acad_sofa_lounge_b');
    if (A > 38) F.wall([lounge(S, sofa, arm, 'hd_var_home_rug_a', 1), solo(sofa, 0.6), solo(arm)], { away: s.at, air: 0.4 });
    else if (A > 28) F.wall([solo(sofa, 0.6), solo(arm)], { away: s.at, air: 0.3 });
    F.wall(solo(K.sink), { near: F.entry });
    F.wall(solo(S.get('wardrobe', 'hd_apt_wardrobe')), { near: F.entry, at: 0 });
    F.hang(art(S, 'calm', F.r.i), {}, 1.7);
  }
  F.hang(K.clock, {}, 2.3);
  return F.count('hospital_bed') > 0;
}

export function stations(S: Stock, d: Piece | null, ch: Piece | null, n: number) {
  const g = row(Array<Piece | null>(n).fill(d), 0.02, 0.3);
  if (d) for (const q of [...g.parts]) g.add(ch, q.x, d.d + 0.28, 2, { opt: true }).on(S.get('computer', 'hd_var_acad_monitor_keyboard_a', 'acad_monitor_keyboard'), q.x, d.d / 2, d.h).on(top(S, 'office_paperwork'), q.x + 0.52, d.d / 2, d.h);
  return g;
}
export function pod(S: Stock, d: Piece | null, ch: Piece | null, n: number) {
  const g = new Group(), pc = S.get('computer', 'hd_var_acad_monitor_keyboard_a', 'acad_monitor_keyboard');
  g.fore = 0;
  if (d) for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const x = (i - (n - 1) / 2) * (d.w + 0.02), t = s > 0 ? 0 : 2;
    g.add(d, x, (s * d.d) / 2, t).add(ch, x, s * (d.d + 0.3), t + 2, { opt: true }).on(pc, x, (s * d.d) / 2, d.h, t);
  }
  return g;
}

function nurses(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const want = clamp(Math.round(A / 12), 1, 12);
  if (j.sub !== 'team') {
    const rec = S.get('reception', 'acad_reception_desk');
    if (rec) {
      const g = new Group().add(rec, 0, 1.3 + rec.d / 2).add(K.task, 0, 0.9, 0, { opt: true });
      g.fore = 1;
      F.wall(g, { face: -1, near: F.entry, air: 0.3 });
    }
  }
  if (A > 100) scatter(F, pod(S, K.desk, K.task, 2), 2, 1.6);
  else if (A > 40) F.floor([pod(S, K.desk, K.task, 2), pod(S, K.desk, K.task, 1)], F.pt(0, 0.5), F.back, { air: 1.1, reach: 3 });
  for (let i = 0; i < 4 && F.count('desk') < want; i++) {
    const left = Math.min(3, want - F.count('desk'));
    const s = F.wall([3, 2, 1].filter((k) => k <= left).map((k) => stations(S, K.desk, K.task, k)), { face: 1, air: 0.3 });
    if (!s) break;
    if (!D.charts.length) over(F, D, s, 'census', 0, 1.4, Math.min(1.8, s.g.box.x1 - s.g.box.x0), 0.9);
  }
  if (!D.charts.length) chart(F, D, 'census', undefined, 1.4, 0.8);
  F.wall([row([K.steel, K.steel], 0.02), solo(K.steel)], { at: 1 });
  F.wall(solo(K.cart, 0.3));
  if (A > 20) F.wall(solo(S.get('printer', 'acad_printer_mfp')));
  if (A > 30) {
    chart(F, D, 'vitals', undefined, 1.2, 0.85);
    F.hang(art(S, 'calm', F.r.i), { at: 0.3 }, 1.75, 1.2);
    F.wall(casework(S, 2), { at: 0.7 });
  }
  F.hang(K.clock, {}, 2.3);
  F.sit(clamp(Math.round(A / 25), 1, 2), /office_chair/);
  return F.count('desk') + F.count('reception') > 0;
}

function surgery(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area, vet = j.style === 'vet';
  const bed = vet ? S.get('exam_table', 'com_exam_table') : S.get('hospital_bed', 'com_hospital_bed');
  if (!bed) return false;
  const suite = (full: boolean) => {
    const g = new Group().add(bed, 0, 0), w = bed.w;
    g.fore = 0;
    g.add(K.cart, w / 2 + 0.9, -0.7, 3, { opt: true });
    if (full) g.add(K.cart, -(w / 2 + 0.9), 0.6, 1, { opt: true });
    return g;
  };
  D.lamps = [];
  const n = j.many ? clamp(Math.round(A / 45), 2, 6) : 1;
  for (let i = 0; i < n; i++) {
    const at = n === 1 ? F.mid : F.pt(F.W > F.D ? (i + 0.5) / n - 0.5 : 0, F.W > F.D ? 0.5 : (i + 0.5) / n);
    const s = F.floor([suite(true), suite(false)], at, F.back, { air: 1, reach: 3, rim: 0.6 }) ?? (i ? null : F.floor(suite(false), F.mid, F.back, { air: 0.2, rim: 0.2 }));
    if (s) D.lamps.push(s.at);
  }
  if (!D.lamps.length) return false;
  chart(F, D, 'vitals', undefined, 0.9, 0.65);
  chart(F, D, 'xray', undefined, 1.2, 0.8);
  chart(F, D, 'census', undefined, 1.3, 0.8);
  F.wall([row([K.steel, K.steel], 0.02), solo(K.steel)], { face: 1 });
  F.wall([solo(S.get('sink', 'com_kitchen_sink')), solo(K.sink)], { near: F.entry });
  if (A > 45) { F.wall(solo(K.cart, 0.3), { at: 0 }); chart(F, D, 'vitals', undefined, 1.2, 0.85); }
  F.wall(wallDesk(S, K.small, K.task), { at: 0 });
  F.hang(K.clock, { face: 1 }, 2.35);
  return true;
}

function imaging(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const sc = j.scan && F.r.h > 2.7 ? S.get('machine', 'com_imaging_scanner') : null;
  let main: Spot | null = null;
  if (sc) {
    main = F.floor(mid(sc), F.pt(0, 0.6), F.back, { air: 0.8, reach: 4, rim: 0.6 });
    if (main && A > 180) F.floor(mid(sc), F.pt(0.3, 0.5), F.back, { air: 2, reach: 8, rim: 0.8 });
  }
  const bed = S.get('exam_table', 'com_massage_table');
  if (!main && bed) {
    const g = mid(bed).add(K.cart, bed.w / 2 + 0.8, -0.4, 3, { opt: true });
    main = F.floor(g, F.pt(0, 0.6), F.back, { air: 0.7, reach: 2.5, rim: 0.6 }) ?? F.wall(solo(bed), { away: F.entry });
    if (main) { if (!main.side) D.lamps = [main.at]; feature(F, D, main, 3); }
  }
  if (!main) return false;
  if (A > 70) {
    const want = clamp(Math.round((A - 40) / 35), 1, 6), g = bay(bed, K.cart, K.screen);
    let n = 0;
    while (n < want && F.wall(g, { away: main.at, air: 0.8, at: 0 })) n++;
  }
  const ctl = wallDesk(S, K.desk, K.task, 'hd_var_acad_monitor_keyboard_b');
  F.wall([ctl, wallDesk(S, K.small, K.task)], { near: F.entry });
  chart(F, D, 'xray', undefined, 1.3, 0.85);
  if (A > 40) chart(F, D, 'xray', undefined, 1.3, 0.85);
  F.wall(solo(K.steel), { at: 1 });
  F.wall(solo(K.sink), { near: F.entry });
  F.hang(K.clock, {}, 2.3);
  return true;
}

function vet(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const cage = S.get('cabinet', 'util_animal_cage'), pen = S.get('cabinet', 'util_animal_pen'), table = S.get('exam_table', 'com_exam_table');
  const guest = S.get('chair', 'hd_var_com_chair_shell_b', 'acad_chair_library');
  if (j.sub === 'large') {
    const want = clamp(Math.round(A / 30), 1, 8);
    let n = 0;
    while (n < want && F.wall(solo(pen, 1), { away: F.entry, air: 0.3, at: 0 })) n++;
    if (n < want) scatter(F, mid(pen), want - n, 1.8);
    F.wall(solo(S.get('cabinet', 'util_hay_bale')), { at: 1 });
  } else if (j.sub === 'kennel') {
    const want = clamp(Math.round(A / 12), 1, 10);
    let n = 0;
    while (n < want && F.wall(solo(cage, 0.9), { away: F.entry, air: 0.1, at: 0 })) n++;
    if (A > 30) F.floor(mid(table), F.mid, F.back, { air: 1 });
  } else {
    const g = mid(table);
    if (table) g.add(K.cart, table.w / 2 + 0.7, 0, 3, { opt: true });
    const want = A > 70 ? clamp(Math.round(A / 30), 2, 6) : 1;
    const s = F.floor(g, F.pt(0, 0.55), F.back, { air: 0.8, reach: 2.5, rim: 0.6 }) ?? F.wall(solo(table), { away: F.entry });
    if (want > 1) scatter(F, g, want - 1, 1.6);
    if (A > 40) for (let i = 0; i < clamp(Math.round(A / 40), 1, 4); i++) F.wall(solo(cage, 0.8), { away: F.entry, at: 0 });
    if (s && want === 1) F.wall([row([guest, guest], 0.15, 0.45), solo(guest, 0.4)], { near: F.entry });
  }
  F.wall([casework(S, 2), casework(S, 1), casework(S, 0)], { face: 1 });
  if (A > 14) F.wall(wallDesk(S, K.small, K.task), { face: 0 });
  if (A > 20) F.wall(solo(K.steel), { at: 1 });
  if (A > 100) F.floor(mid(S.get('lab_bench', 'acad_lab_bench')), F.pt(0, 0.3), F.back, { air: 1.4, reach: 5 });
  chart(F, D, 'pet');
  if (A > 40) chart(F, D, 'census', undefined, 1.4, 0.8);
  else F.hang(art(S, 'calm', F.r.i), {}, 1.7, 0.9);
  F.hang(K.clock, {}, 2.3);
  return F.items.some((i) => i.model === table?.key || i.model === cage?.key || i.model === pen?.key);
}

function support(F: Fit, _j: Job, D: Dressing) {
  const S = F.S, K = kit(S);
  F.wall([casework(S, 2), casework(S, 1), casework(S, 0)], { face: 1 });
  F.wall(wallDesk(S, K.small, K.task), { face: 0 });
  F.wall([row([K.steel, K.steel], 0.02), solo(K.steel)], { face: 0 });
  F.wall(solo(K.cart, 0.3));
  chart(F, D, 'wash', undefined, 0.45, 0.6);
  return F.count('desk') + F.count('sink') > 0;
}

function counsel(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area;
  const sofa = S.get('sofa', S.seed % 2 ? 'hd_var_acad_sofa_lounge_b' : 'hd_var_home_sofa_b', 'acad_sofa_lounge'), arm = S.get('armchair', 'hd_var_home_armchair_a', 'acad_chair_lounge');
  const ch = S.get('chair', 'hd_var_home_desk_chair_b', 'acad_chair_library'), rug = 'hd_var_home_rug_a';
  const work = wallDesk(S, S.get('desk', 'home_desk', 'acad_desk_office'), S.get('office_chair', 'hd_var_home_desk_chair_a', 'acad_chair_task'));
  if (j.sub === 'group' && ch) {
    const ring = (k: number) => {
      const g = new Group(), t = S.get('coffee_table', 'acad_table_coffee');
      g.fore = 0;
      g.add(t, 0, 0);
      for (const x of [-0.45, 0.45]) g.add(ch, x, -k, 0).add(ch, x, k, 2).add(ch, -k - 0.3, x, 1).add(ch, k + 0.3, x, 3);
      return g.add(S.get('rug', rug), 0, 0, 0, { opt: true, k: 1.4 });
    };
    if (!F.floor([ring(1.5), ring(1.2), circle(S, sofa, arm, rug)], F.mid, F.back, { air: 0.5, reach: 2.5, rim: 0.4 })) {
      F.wall([lounge(S, sofa, arm, rug), pair(S, arm, true)]);
      for (let i = 0; i < 3; i++) F.wall([row([ch, ch, ch], 0.2, 0.5), row([ch, ch], 0.2, 0.5)], { air: 0.4, at: i * 0.5 });
    }
  } else if (A > 55) {
    const want = clamp(Math.round(A / 30), 2, 5);
    let n = 0;
    while (n < want && F.wall(lounge(S, sofa, arm, rug), { away: F.entry, air: 1.5 })) n++;
    if (n < want) scatter(F, circle(S, sofa, arm, rug, arm), want - n, 1.6);
    F.wall(work, { near: F.entry });
  } else {
    const s = F.wall([lounge(S, sofa, arm, rug), lounge(S, sofa, arm, rug, 1), pair(S, arm, true), solo(arm), pair(S, ch)], { face: 0, away: F.entry });
    feature(F, D, s, 3.4);
    if (A > 36) F.floor(circle(S, arm, arm, rug), F.pt(0, 0.4));
    F.wall(work, { near: F.entry });
    if (A > 18 && F.seats() < 4) F.wall([pair(S, ch), solo(arm)], { away: s?.at });
    F.wall(solo(S.get('lamp', 'home_floor_lamp'), 0.1), { near: s?.at });
  }
  F.wall(solo(S.get('bookshelf', j.sub === 'speech' ? 'util_toy_shelf' : 'acad_bookshelf_office')), { at: 0 });
  for (let i = 0; i < clamp(Math.round(A / 18), 1, 4); i++) F.hang(art(S, 'soft', F.r.i + i), { at: 0.2 + i * 0.2 }, 1.65, 1.15);
  plants(F, A > 30 ? 2 : 1);
  return F.seats() > 0;
}

export function layCare(F: Fit, j: Job, type: Care): Dressing | null {
  const D: Dressing = { charts: [] };
  const make: Record<Care, (F: Fit, j: Job, D: Dressing) => boolean> = { ward, nurses, surgery, imaging, vet, support, counsel };
  return make[type](F, j, D) ? D : null;
}
