import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { over, pod, stations } from './tpl-civic-care.ts';
import { Group, row, solo, type Fit, type Piece, type Spot, type Stock } from './tpl-civic-fit.ts';
import { art, chart, circle, counter, desk, feature, island, plants, scatter, top, wallDesk, type Chart, type Civic, type Dressing, type Job, type Scheme } from './tpl-civic-templates.ts';

const WALNUT = 0x5a3c28, NAVY = 0x2c3e5c, POSTAL = 0x33477a;

export function frontScheme(j: Job, type: Civic): Scheme {
  switch (type) {
    case 'front':
      if (j.sub === 'police') return { look: { floor: 'terrazzo', wall: 'painted_drywall', wc: 0xdcdcd6, ceiling: 'acoustic_tile', trim: 0x3a3e46, frame: 0x3a3e46, lamp: 'recessed' },
        dado: { c: 0x5a6a80, h: 1.05, rail: 0x2c3e5c }, feature: { c: NAVY, frame: 0xb89a50 }, warm: 0.55, power: 1.15, sign: NAVY };
      if (j.sub === 'fire') return { look: { floor: 'terrazzo', wall: 'painted_drywall', wc: 0xe6ded2, ceiling: 'painted_plaster', trim: 0x4a3a32, frame: 0x4a3a32, lamp: 'recessed' },
        dado: { c: 0x8a3a32, h: 1.05, rail: 0x3a302c }, feature: { c: 0x7a2e28, frame: 0xb89a50 }, warm: 0.7, power: 1.15, sign: 0x7a2e28 };
      if (j.sub === 'post') return postal();
      return { look: { floor: 'marble', wall: 'painted_drywall', wc: 0xe6dece, ceiling: 'painted_plaster', cc: 0xf2eee6, trim: WALNUT, frame: WALNUT, wainscot: 0x7a5436, lamp: 'drum' },
        crown: 0xf2eee6, feature: { mat: 'wood_panel', c: 0xffffff, frame: WALNUT }, warm: 0.75, power: 1.15, sign: 0x24364a };
    case 'boxes': return postal();
    case 'sorting':
      return { look: { floor: 'polished_concrete', fc: 0xa8a8a4, wall: 'painted_block', wc: 0xd8d8d2, ceiling: j.sub === 'hall' ? 'exposed_structure' : 'acoustic_tile', trim: 0x5a5e66, frame: 0x5a5e66, lamp: j.sub === 'hall' ? 'linear' : 'troffer' },
        dado: { c: 0x6a7690, h: 1.2, rail: 0xc8a030 }, warm: 0.5, power: 1.2, sign: POSTAL };
    case 'chamber':
      return { look: { floor: 'carpet', fc: j.sub === 'court' ? 0x6a4a44 : 0x4a5670, wall: 'painted_drywall', wc: 0xd8ccb4, ceiling: 'painted_plaster', cc: 0xf0ebe2, trim: WALNUT, frame: WALNUT, wainscot: 0x6e4a30, lamp: 'drum' },
        crown: 0xf0ebe2, feature: { mat: 'wood_panel', c: 0xffffff, frame: WALNUT }, warm: 0.85, power: 1.15, sign: 0x24364a };
    case 'interview':
      return { look: { floor: 'vinyl_tile', wall: 'painted_block', wc: 0xc4c6c2, ceiling: 'acoustic_tile', trim: 0x5a5e62, frame: 0x5a5e62, lamp: 'troffer' },
        dado: { c: 0x7c848c, h: 1.1, rail: 0x4a5058 }, warm: 0.45, power: 1.15, sign: NAVY };
    case 'cells':
      return { look: { floor: 'polished_concrete', fc: 0x9a9a96, wall: 'painted_block', wc: 0xc8c6bc, ceiling: 'painted_plaster', trim: 0x5a5e62, frame: 0x5a5e62, lamp: 'troffer' },
        dado: { c: 0x80868a, h: 1.3, rail: 0x4a5058 }, warm: 0.45, power: 1.15, sign: NAVY };
    case 'briefing': case 'bureau':
      return { look: { floor: 'carpet', fc: 0x5e6470, wall: 'painted_drywall', wc: 0xdcddd8, ceiling: 'acoustic_tile', trim: 0x3a3e46, frame: 0x3a3e46, lamp: 'troffer' },
        dado: { c: 0x8a94a2, h: 0.95, rail: NAVY }, feature: { c: NAVY, frame: 0xb89a50 }, warm: 0.55, power: 1.15, sign: NAVY };
    default: { const never: never = type; return never; }
  }
}
function postal(): Scheme {
  return { look: { floor: 'tile_large_light', wall: 'painted_drywall', wc: 0xe8e6e0, ceiling: 'acoustic_tile', trim: 0x3a4050, frame: 0x3a4050, lamp: 'troffer' },
    dado: { c: 0x8c96ac, h: 1.0, rail: 0xb03a3a }, feature: { c: POSTAL, frame: 0xb03a3a }, warm: 0.55, power: 1.18, sign: POSTAL };
}

const mid = (p: Piece | null) => { const g = new Group().add(p, 0, 0); g.fore = 0; return g; };
const kit = (S: Stock) => ({
  rec: S.get('reception', 'acad_reception_desk'), teller: S.get('counter', 'com_teller_counter'),
  desk: S.get('desk', 'hd_var_acad_desk_office_a', 'acad_desk_office'), task: S.get('office_chair', 'acad_chair_task'),
  pc: S.get('computer', 'hd_var_acad_monitor_keyboard_b', 'acad_monitor_keyboard'), files: S.get('cabinet', 'acad_filing_cabinet_lateral'),
  steel: S.get('cabinet', 'util_storage_cabinet'), clock: S.get('clock', 'acad_wall_clock'), tv: S.get('wall_tv', 'acad_wall_display'),
  beam: S.get('bench', 'com_waiting_chairs'), bench: S.get('bench', 'acad_bench_corridor'), lectern: S.get('lectern', 'acad_lectern'),
  boxes: S.get('custom', 'hd_clutter_shop_stock_boxes'), table: S.get('table', 'util_folding_table'),
});

function served(p: Piece | null, n: number, gap = 1.1, back?: Piece | null, fore = 1.2) {
  const g = counter(p, n, gap, back, fore);
  g.staff = g.staff.slice(0, 1);
  return g;
}
function around(F: Fit, D: Dressing, kinds: Chart[], w: number, h: number, y = 1.2) {
  kinds.forEach((kind, i) => { const m = F.patch(w, y, y + h, { at: (0.25 + i * 0.37) % 1, face: i % 3 === 2 ? -1 : 0 }); if (m) D.charts.push({ m, kind }); });
}
function mailboxes(F: Fit, n: number) {
  const p = F.S.get('mailboxes', 'util_mailboxes');
  if (!p) return;
  const g = new Group().add(p, 0, p.d / 2);
  g.fore = 1;
  for (let i = 0; i < n; i++) {
    const s = F.wall(g, { away: F.entry, at: 0, air: 0.02 });
    if (!s) break;
    for (const it of s.items) it.y = p.y || 0.5;
    F.hold({ side: s.side!, t0: s.t - p.w / 2, t1: s.t + p.w / 2, y0: 0, y1: 2 });
  }
}
function forms(S: Stock) {
  const t = S.get('high_table', 'hd_var_com_table_high_a', 'com_table_high');
  return t ? mid(t).on(top(S, 'office_paperwork'), 0, 0, t.top) : mid(null);
}

function front(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area, sub = j.sub;
  const aim = { face: 1, near: F.pt(0, 1), air: 0.4 };
  let c: Spot | null;
  if (sub === 'post') {
    const p = S.get('counter', 'com_counter_retail'), n = A > 80 ? 3 : 2;
    const run = (k: number) => served(p, k, 1.2, null, 1.4), two = served(p, 2, 1.1, null, 1.1);
    c = F.wall(run(n), aim) ?? F.wall(two, { away: F.entry, air: 0.2 }) ?? F.floor(two, F.pt(0, 0.8), F.back, { air: 0.8, reach: 4 })
      ?? F.wall(run(1), { away: F.entry, air: 0.2 }) ?? F.floor(run(1), F.pt(0, 0.8), F.back, { air: 0.5 });
  } else if (sub === 'police') {
    const n = A > 70 ? 2 : 1;
    c = F.wall([served(K.teller, n, 1.2, null, 1.4), served(K.teller, 1, 1.1, null, 1.2)], aim) ?? F.wall([served(K.teller, 1, 1.0, null, 1)], { away: F.entry, air: 0.2, glass: true })
      ?? F.wall([served(K.rec, 1, 1.0, null, 0.9)], { away: F.entry });
  } else {
    const n = sub === 'service' && A > 60 ? 2 : 1;
    c = F.wall([served(K.rec, n, 1.2, null, 1.4), served(K.rec, 1, 1.1, null, 1.1)], aim) ?? F.wall(served(K.rec, 1, 1.0, null, 0.9), { away: F.entry })
      ?? F.floor(served(K.rec, 1), F.pt(0, 0.75), F.back, { air: 0.6, reach: 5 });
  }
  if (c) { const b = c.g.box; F.reserve(c, b.x0 - 0.5, 0, b.x1 + 0.5, b.z1 + 1.8); feature(F, D, c, b.x1 - b.x0 + 1.6, j.name); }

  if (sub === 'post') {
    F.wall(solo(S.get('lockers', 'util_parcel_pickup'), 0.9), { face: 0 });
    mailboxes(F, A > 80 ? 3 : 1);
    const rack = S.get('shelf', 'util_storage_shelf');
    F.wall([row([rack, rack], 0.02, 0.8), solo(rack, 0.8)], { face: 0, near: F.entry });
    if (A > 35) F.floor(forms(S), F.pt(-0.2, 0.4), F.back, { air: 1.2 });
    if (A > 80) F.floor(forms(S), F.pt(0.2, 0.4), F.back, { air: 1.2 });
    chart(F, D, 'postage', c?.at, 1.2, 0.9);
    around(F, D, ['stamps', 'stamps'], 0.7, 0.9);
  } else if (sub === 'service') {
    for (let i = 0; i < clamp(Math.round(A / 15), 1, 4); i++) if (!F.wall(wallDesk(S, K.desk, K.task), { near: c?.at })) break;
    F.wall(solo(K.files), { at: 1 });
    F.wall(solo(K.beam, 0.8), { near: F.entry });
    chart(F, D, 'serving', c?.at, 0.9, 0.65);
    chart(F, D, 'directory', undefined, 0.75, 1);
  } else {
    const police = sub === 'police', seat = police ? K.beam : K.bench;
    if (police && A > 50) F.floor(forms(S), F.pt(0.25, 0.4), F.back, { air: 1.2 });
    else if (A > 80) F.floor(mid(S.get('display_case', 'acad_vitrine_museum')), F.pt(0, 0.45), F.back, { air: 1.5 });
    const want = clamp(Math.round(A / (police ? 25 : 35)), 1, 4);
    for (let i = 0; i < want; i++) if (!F.wall(solo(seat, 0.8), { face: i % 2 ? -1 : 0, at: i % 2 ? 0.8 : 0.25, air: 0.6 })) break;
    if (!F.seats()) F.wall([solo(seat, 0.5), solo(S.get('armchair', 'hd_var_acad_chair_lounge_b'), 0.4)], { glass: true });
    if (!police) F.wall(solo(S.get('display_case', 'acad_trophy_case'), 0.9), { face: 0, away: c?.at });
    if (A > 90 && !police) {
      const arm = S.get('armchair', 'hd_var_acad_chair_lounge_a', 'acad_chair_lounge');
      F.floor([circle(S, S.get('sofa', 'hd_var_acad_sofa_lounge_a', 'acad_sofa_lounge'), arm, 'hd_var_home_rug_b'), island(seat)], F.pt(-0.25, 0.4), F.dir(1), { air: 1.2 });
    }
    if (police) { if (!D.sign || !over(F, D, c, 'seal', 0, D.sign.m.y1 + 0.15, 0.7, 0.7)) chart(F, D, 'seal', c?.at, 0.7, 0.7); chart(F, D, 'watch', undefined, 0.7, 0.9); chart(F, D, 'map', undefined, 1.3, 0.95); }
    else chart(F, D, sub === 'fire' ? 'smoke' : 'directory', undefined, 0.75, 1);
    F.hang(S.get('board', 'acad_bulletin_board'), { face: 0 }, 1.65);
    for (let i = 0; i < clamp(Math.round(A / 40), 1, 3); i++) F.hang(art(S, 'formal', i), { at: 0.3 + i * 0.2 }, 1.8, 1.2);
    plants(F, 2);
    F.sit(1, /bench/);
  }
  F.hang(K.clock, { face: 0 }, 2.4);
  return !!c || F.seats() > 0;
}

function boxes(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area;
  mailboxes(F, clamp(Math.round(A / 7), 2, 24));
  if (!F.count('mailboxes')) return false;
  const lock = S.get('lockers', 'util_parcel_pickup');
  for (let i = 0; i < (A > 80 ? 2 : 1); i++) F.wall(solo(lock, 0.9), { at: 1 });
  if (A > 30) scatter(F, forms(S), clamp(Math.round(A / 50), 1, 3), 1.6);
  const m = j.name ? F.patch(2.4, 2.0, 2.45, { face: 1 }) : null;
  if (m) D.sign = { m, text: j.name! };
  chart(F, D, 'postage', undefined, 1.1, 0.8);
  around(F, D, A > 80 ? ['stamps', 'stamps', 'postage'] : ['stamps'], 0.8, 1.0);
  F.wall(solo(S.get('trash', 'acad_trash_bin'), 0.2), { at: 0 });
  return true;
}

function sorting(F: Fit, _j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const shelf = S.get('shelf', 'util_storage_shelf'), pallet = S.get('crates', 'util_pallet'), prep = K.table, cubby = S.get('cabinet', 'util_cubbies');
  if (!shelf || !prep) return false;
  const station = new Group();
  station.fore = 0;
  for (const x of [-0.62, 0.62]) station.add(shelf, x, -1.3);
  station.add(prep, 0, 0.2).on(K.boxes, -0.35, 0.2, prep.top).on(top(S, 'office_paperwork'), 0.55, 0.2, prep.top);
  const carrier = new Group();
  carrier.fore = 0;
  if (cubby) {
    carrier.add(cubby, -0.62, -0.9).add(cubby, 0.62, -0.9).add(cubby, -1.45, -0.1, 1).add(cubby, 1.45, -0.1, 3);
    carrier.add(prep, 0, 0.3, 0, { opt: true }).on(top(S, 'office_paperwork'), 0, 0.3, prep.top);
  }
  const load = new Group().add(pallet, -0.7, 0).add(pallet, 0.7, 0);
  load.fore = 0;
  const big = A > 800;
  const run = row([shelf, shelf, shelf], 0.02, 1);
  for (let i = 0; i < (big ? 10 : 5); i++) if (!F.wall([run, solo(shelf, 0.9)], { at: 0, air: 0.3, away: F.entry })) break;
  if (big) {
    const cols = Math.floor(F.W / 6.5), lines = Math.floor(F.D / 6.5);
    let n = 0;
    for (let i = 0; i < cols * lines && n < 48; i++) {
      const c = i % cols, l = Math.floor(i / cols), g = l % 4 === 3 ? load : l % 2 ? carrier : station;
      if (F.put(g, F.pt((c + 0.5) / cols - 0.5, (l + 0.5) / lines), F.back, 1.5)) n++;
    }
  } else {
    const n = clamp(Math.round(A / 26), 2, 14);
    scatter(F, station, Math.ceil(n / 2), 1.5);
    scatter(F, carrier, Math.floor(n / 3), 1.4);
    scatter(F, load, Math.max(1, Math.floor(n / 4)), 1.4);
  }
  if (F.count('table') === 0) F.wall(solo(prep, 0.8).on(K.boxes, 0, prep.d / 2, prep.top));
  around(F, D, ['routes', 'postage', 'routes'], 1.5, 1.0, 1.3);
  F.hang(K.clock, {}, 2.5);
  return F.count('shelf') + F.count('table') > 1;
}

function rows(F: Fit, s: Spot, g: Group, w: number, from: number, pitch: number, most: number, aisle = 1.3) {
  const back: XZ = [-s.n[0], -s.n[1]];
  let n = 0, empty = 0;
  for (let r = 0; r < 14 && n < most && empty < 4; r++) {
    let got = 0;
    for (const c of [0, -1, 1, -2, 2]) {
      if (n < most && F.put(g, F.pos(s, c * (w + aisle), from + r * pitch), back, 0.1)) { got++; n++; }
    }
    empty = got ? 0 : empty + 1;
  }
  return n;
}


function chamber(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), court = j.sub === 'court';
  const ch = S.get('office_chair', 'hd_var_acad_chair_conference_a', 'acad_chair_conference');
  const seat = S.get('seat_row', court ? 'hd_var_acad_lecture_seats_row_b' : 'com_auditorium_seats', 'com_auditorium_seats');
  if (!K.rec || !seat) return false;
  const dais = (n: number, need = false) => {
    const g = new Group();
    g.fore = 1.5;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * K.rec!.w;
      g.add(K.rec, x, 1.1 + K.rec!.d / 2);
      if (court) g.add(ch, x + 0.3, 0.6, 0, { opt: !need });
      else for (const d of [-0.55, 0.55]) g.add(ch, x + d, 0.6, 0, { opt: !need });
    }
    return g;
  };
  const sizes = (court ? [2, 1] : [4, 3, 2, 1]).map((k) => dais(k));
  const wide = sizes.slice(0, court ? 1 : 2);
  const faces = ([[F.pt(0, 1), F.back, F.D], [F.pt(0.5, 0.5), F.dir(3), F.W], [F.pt(-0.5, 0.5), F.dir(1), F.W]] as [XZ, XZ, number][])
    .map(([end, n, d]) => ({ end, n, cost: F.r.doors.filter((o) => Math.hypot(o.at[0] - end[0], o.at[1] - end[1]) < 7).length * 10 - d }))
    .sort((p, q) => p.cost - q.cost);
  let s: Spot | null = null;
  for (const { end, n } of faces) {
    const sides = F.sides.filter((q) => q.n[0] * n[0] + q.n[1] * n[1] > 0.9 && q.len > 5);
    s = sides.length ? F.wall(court ? [dais(2, true), dais(1, true)] : wide, { sides, near: end, air: 0.6 }) : null;
    for (const g of (court ? [2] : [4, 3]).map((k) => dais(k, true))) {
      for (let k = -2; !s && k < 2.5; k += 0.25) s = F.put(g, [end[0] + n[0] * k, end[1] + n[1] * k], n, 0.2);
    }
    if (s) break;
  }
  s ??= F.wall(sizes, { away: F.entry, air: 0.3, glass: true })
    ?? F.floor(sizes.slice(-2), F.pt(0, 0.9), F.back, { air: 0.4, reach: 4, rim: 0.2 });
  if (!s) return false;
  const b = s.g.box;
  feature(F, D, s, Math.max(5, b.x1 - b.x0 + 2));
  const y = Math.min(F.r.h - 1.3, 1.9);
  if (!over(F, D, s, 'seal', 0, y, 1.1, 1.1)) chart(F, D, 'seal', F.pos(s, 0, -2), 1.1, 1.1);
  over(F, D, s, 'flag', -1.6, y - 0.3, 0.7, 1.4);
  over(F, D, s, 'flag2', 1.6, y - 0.3, 0.7, 1.4);
  const z = b.z1;
  const back: XZ = [-s.n[0], -s.n[1]];
  F.put(mid(K.lectern), F.pos(s, 0, z + 2.2), back);
  const wood = S.get('desk', 'hd_var_acad_desk_office_b', 'acad_desk_office');
  let from = z + 3.8;
  if (court && wood) {
    const t = new Group().add(wood, 0, 0, 2).add(ch, -0.4, -0.75, 0).add(ch, 0.4, -0.75, 0).on(top(S, 'office_meeting'), 0, 0, wood.h);
    t.fore = 0;
    for (const x of [-2.2, 2.2]) F.put(t, F.pos(s, x, z + 3.2), back) ?? F.floor(t, F.pos(s, x, z + 3.2), back, { air: 0.2, reach: 1.6, turn: false, rim: 0.2 });
    const jury = mid(seat);
    F.put(jury, F.pos(s, b.x1 + 2.2, z + 1.2), [-s.n[1], s.n[0]]) ?? F.put(jury, F.pos(s, b.x0 - 2.2, z + 1.2), [s.n[1], -s.n[0]]);
    from = z + 5;
  } else if (wood) {
    F.put(desk(S, wood, K.task, null, 0), F.pos(s, b.x1 + 1.6, 0.1), s.n);
  }
  const g = mid(seat);
  if (rows(F, s, g, seat.w, from, court ? 1.25 : 1.15, 18) < 3) scatter(F, g, 4, 0.5, back);
  if (!court) for (const x of [-1, 1]) F.hang(K.tv, { near: F.pos(s, x * (b.x1 + 3), 0) }, 2.1, 1.2);
  for (let i = 0; i < 3; i++) F.hang(S.get('art', 'home_portrait'), { at: 0.25 + i * 0.25, face: 0 }, 1.9, 1.3);
  F.hang(K.clock, { face: -1 }, 2.5);
  plants(F, 2);
  return F.count('seat_row') > 0;
}

function interview(F: Fit, _j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const t = S.get('cafe_table', 'com_table_four_top'), ch = S.get('chair', 'hd_var_com_chair_metal_cafe_a', 'com_chair_metal_cafe');
  if (!t) return false;
  const g = mid(t).add(ch, 0, -0.8, 0).add(ch, -0.3, 0.8, 2).add(ch, 0.3, 0.8, 2, { opt: true }).on(top(S, 'office_meeting'), 0, 0, t.top);
  const s = F.floor(g, F.mid, F.back, { air: 0.6, reach: 2.5, rim: 0.5 }) ?? F.floor(g, F.mid, F.back, { air: 0.1, rim: 0.1 });
  if (!s) return false;
  if (A > 40) scatter(F, g, clamp(Math.floor(A / 22) - 1, 1, 3), 1.8);
  chart(F, D, 'mirror', undefined, 1.8, 1.0);
  if (A > 40) chart(F, D, 'mirror', undefined, 1.8, 1.0);
  F.hang(K.clock, {}, 2.4);
  return true;
}

function cells(F: Fit, _j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area;
  const bench = K.bench, wc = S.get('toilet', 'acad_toilet_commercial'), sink = S.get('sink', 'acad_sink_restroom');
  if (!bench) return false;
  const g = new Group().add(bench, -0.4, bench.d / 2 + 0.05);
  g.fore = 1.2;
  if (wc) g.add(wc, 1.0, wc.d / 2 + 0.05);
  if (sink) g.add(sink, 1.7, sink.d / 2, 0, { opt: true });
  const want = clamp(Math.round(A / 16), 1, 5);
  let n = 0;
  while (n < want) { const s = F.wall(g, { away: F.entry, at: 0, air: 1.2 }); if (!s) break; over(F, D, s, 'cell', -0.4, 1.7, 0.6, 0.4); n++; }
  if (!n) F.wall(solo(bench));
  F.wall(wallDesk(S, K.desk, K.task), { near: F.entry });
  F.hang(K.clock, { face: -1 }, 2.4);
  return F.count('bench') > 0;
}

function briefing(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area, ops = j.sub === 'ops';
  const head = new Group().add(K.lectern, 0, 1.2);
  head.fore = 1.2;
  if (K.desk) head.add(K.desk, 1.6, 1.2, 2, { opt: true }).on(K.pc, 1.6, 1.2, K.desk.h, 2);
  const s = F.wall(head, { face: 1, air: 0.5 }) ?? F.wall(head, { away: F.entry, glass: true }) ?? F.floor(head, F.pt(0, 0.9), F.back, { air: 0.3, rim: 0.1 });
  if (!s) return false;
  feature(F, D, s, ops ? 7 : 5);
  if (ops) for (const [x, k] of [[-2.1, 'cams'], [0, 'map'], [2.1, 'cams']] as [number, Chart][]) over(F, D, s, k, x, 1.4, 1.9, 1.2);
  else { over(F, D, s, 'map', -0.6, 1.3, 1.8, 1.15); over(F, D, s, 'roster', 1.3, 1.3, 1.5, 1.1); }
  if (!D.charts.length) chart(F, D, 'map', undefined, 1.5, 1.0);
  const t = ops ? K.desk : K.table, ch = ops ? K.task : S.get('chair', 'hd_var_acad_chair_student_b', 'acad_chair_student');
  if (!t) return false;
  const g = new Group().add(t, 0, 0, 2);
  g.fore = 0;
  for (const x of [-0.45, 0.45]) g.add(ch, x, -(t.d / 2 + 0.3), 0);
  if (ops) g.on(K.pc, 0, 0, t.h); else g.on(top(S, 'office_paperwork'), 0.4, 0, t.h);
  const most = clamp(Math.round(A / 9), 2, 14), got = rows(F, s, g, t.w, 3.6, ops ? 2.2 : 1.8, most, 1.0);
  if (got < most) scatter(F, g, most - got, 0.7, [-s.n[0], -s.n[1]]);
  chart(F, D, 'roster', undefined, 1.35, 1.0);
  if (!ops) chart(F, D, 'watch', undefined, 0.75, 1.0);
  if (A > 60 && !ops) F.wall(solo(S.get('lockers', 'acad_lockers'), 0.8), { face: -1 });
  F.hang(K.clock, {}, 2.4);
  F.sit(clamp(Math.round(A / 40), 1, 3), /chair/);
  return F.seats() > 0;
}

function bureau(F: Fit, j: Job, D: Dressing) {
  const S = F.S, K = kit(S), A = F.r.area, cams = j.sub === 'cams';
  const want = clamp(Math.round(A / 12), 1, 20);
  if (cams) {
    const s = F.wall([3, 2, 1].map((k) => stations(S, K.desk, K.task, k)), { face: 1, air: 0.4 }) ?? F.wall(stations(S, K.desk, K.task, 1));
    if (!s) return false;
    const y = Math.min(1.35, F.r.h - 1.05);
    for (const x of [-1.6, 0, 1.6]) over(F, D, s, x ? 'cams' : 'map', x, y, 1.5, 0.9);
    F.floor(stations(S, K.desk, K.task, 2), F.pos(s, 0, 3.2), s.n, { air: 0.8, reach: 2 });
  } else {
    if (A > 50) scatter(F, pod(S, K.desk, K.task, 2), Math.floor(want / 4), 1.4);
    for (let i = 0; i < 5 && F.count('desk') < want; i++) if (!F.wall([stations(S, K.desk, K.task, 2), stations(S, K.desk, K.task, 1)], { at: 0.2, air: 0.3 })) break;
  }
  around(F, D, cams ? ['cams', 'roster'] : ['cases', 'map', 'roster'], 1.5, 1.0);
  F.wall([row([K.files, K.files, K.files], 0.02), solo(K.files)], { at: 1 });
  F.wall(solo(K.steel), { at: 0 });
  F.wall(solo(S.get('printer', 'acad_printer_mfp')));
  F.hang(K.clock, {}, 2.3);
  F.sit(clamp(Math.round(A / 50), 1, 2), /office_chair/);
  return F.count('desk') > 0;
}

export function layFront(F: Fit, j: Job, type: Civic): Dressing | null {
  const D: Dressing = { charts: [] };
  const make: Record<Civic, (F: Fit, j: Job, D: Dressing) => boolean> = { front, boxes, sorting, chamber, interview, cells, briefing, bureau };
  return make[type](F, j, D) ? D : null;
}
