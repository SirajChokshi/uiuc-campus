import type { XZ } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { clamp } from '../geom.ts';
import type { Sign } from './tpl-civic-signs.ts';
import { curtain } from './tpl-civic-curtain.ts';
import { Group, row, solo, type Fit, type Mark, type Piece, type Spot, type Stock } from './tpl-civic-fit.ts';

export type Type = Front | Care | Civic | More;
export type More = 'rehab' | 'agency';
export type Civic = 'front' | 'boxes' | 'sorting' | 'chamber' | 'interview' | 'cells' | 'briefing' | 'bureau';
export type Front = 'bank' | 'exam' | 'waiting';
export type Care = 'ward' | 'nurses' | 'surgery' | 'imaging' | 'counsel' | 'vet' | 'support';
export type Style = 'medical' | 'dental' | 'kids' | 'therapy' | 'spa' | 'counsel' | 'eye' | 'office' | 'civic' | 'auto' | 'bank' | 'vet';
export type Chart = 'eye' | 'body' | 'teeth' | 'wash' | 'rates' | 'service' | 'notice' | 'pet' | 'vitals' | 'xray' | 'census' | 'care' | Sign;
export interface Job { type: Type; style: Style; desk: boolean; name?: string; many?: boolean;   single?: boolean; scan?: boolean; brand?: number;   sub?: string }

export interface Scheme {
  look: Look;
  dado?: { c: number; h: number; rail: number; wood?: boolean };
  crown?: number;
  feature?: { mat?: string; c: number; frame: number };
  warm: number; power: number;
  sign: number;
}
export interface Dressing { feature?: Mark; sign?: { m: Mark; text: string }; charts: { m: Mark; kind: Chart }[];   lamps?: XZ[] }

const WOOD = 0x8a6444, WALNUT = 0x5a3c28, WHITE = 0xf0ece4;

export function schemeOf(j: Job, seed: number): Scheme {
  const pick = <T>(l: T[]) => l[seed % l.length];
  if (j.type === 'bank') {
    const c = j.brand ?? 0x1f3a5a;
    return { look: { floor: 'marble', wall: 'painted_drywall', wc: 0xe8e0d0, ceiling: 'painted_plaster', cc: 0xf2eee6, trim: WALNUT, frame: WALNUT, wainscot: 0x7a5436, lamp: 'drum' },
      crown: 0xf2eee6, feature: { mat: 'wood_slat', c: 0xffffff, frame: WALNUT }, warm: 0.75, power: 1.15, sign: c };
  }
  if (j.type === 'exam' || j.type === 'counsel') {
    if (j.style === 'spa' || j.style === 'counsel') {
      const spa = j.style === 'spa';
      return { look: { floor: spa ? 'wood_plank' : 'luxury_vinyl_plank', wall: 'painted_drywall', wc: spa ? 0xcfc2ae : 0xd8d2c0, ceiling: 'painted_plaster', cc: 0xeee8de, trim: WHITE, frame: WHITE, lamp: 'recessed' },
        crown: WHITE, feature: spa ? { mat: 'wood_slat', c: 0xffffff, frame: WOOD } : { c: 0x7f9484, frame: WHITE }, warm: 0.95, power: spa ? 1.02 : 1.1, sign: 0x4a5a50 };
    }
    const [wall, dado] = j.style === 'kids' ? [0xf0e6d2, 0x7fb0c8] : j.style === 'dental' ? [0xe6ebe8, 0x5f9a9a] : j.style === 'therapy' ? [0xe4e2dc, 0x56708e]
      : pick([[0xe8e2d6, 0x7d9aa6], [0xe6e2d8, 0x8a9c86], [0xe9e1d4, 0xa48a72], [0xe2e4e2, 0x6f84a0]]);
    return { look: { floor: j.style === 'therapy' ? 'vinyl_plank_grey' : 'luxury_vinyl_plank', wall: 'painted_drywall', wc: wall, ceiling: 'acoustic_tile', trim: 0x6e645a, frame: 0x9a7a5a, lamp: 'troffer' },
      dado: { c: dado, h: 1.0, rail: 0xb08a60, wood: true }, feature: { c: dado, frame: WHITE }, warm: 0.55, power: 1.15, sign: dado };
  }
  switch (j.style) {
    case 'office': case 'bank':
      return { look: { floor: 'wood_plank', wall: 'painted_drywall', wc: pick([0xe4dccc, 0xdcdcd4, 0xe6ded2]), ceiling: 'painted_plaster', cc: 0xf2eee6, trim: WALNUT, frame: WALNUT, wainscot: 0x80603f, lamp: 'drum' },
        crown: 0xf2eee6, feature: { mat: 'wood_panel', c: 0xffffff, frame: WALNUT }, warm: 0.8, power: 1.12, sign: j.brand ?? 0x24364a };
    case 'civic':
      return { look: { floor: 'terrazzo', wall: 'painted_drywall', wc: 0xe2dccf, ceiling: 'acoustic_tile', trim: 0x5a4a3c, frame: 0x5a4a3c, wainscot: 0x8a6a4a, lamp: 'troffer' },
        feature: { c: 0x3e5470, frame: 0x8a6a4a }, warm: 0.6, power: 1.12, sign: 0x24364a };
    case 'auto':
      return { look: { floor: 'tile_large_light', wall: 'painted_drywall', wc: 0xdcdad4, ceiling: 'acoustic_tile', trim: 0x3a3c40, frame: 0x3a3c40, lamp: 'troffer' },
        dado: { c: 0x5c6066, h: 1.05, rail: pick([0xb8322a, 0xd8a020, 0x2a5aa0]) }, feature: { c: pick([0x8a3a34, 0x4a4e56, 0x34507a]), frame: 0x3a3c40 }, warm: 0.5, power: 1.15, sign: 0x2a2c30 };
    case 'spa': case 'counsel':
      return { look: { floor: 'wood_plank', wall: 'painted_drywall', wc: 0xdcd2c2, ceiling: 'painted_plaster', cc: 0xf0ebe2, trim: WHITE, frame: WHITE, lamp: 'recessed' },
        crown: WHITE, feature: { mat: 'wood_slat', c: 0xffffff, frame: WOOD }, warm: 0.95, power: 1.08, sign: 0x4a5a50 };
    default: {
      const c = j.style === 'vet' ? 0x6f9480 : j.style === 'kids' ? 0x5f9ec0 : j.style === 'dental' ? 0x4f8f90 : pick([0x5f8494, 0x6f8a6c, 0x8c6f58, 0x5a7090]);
      return { look: { floor: j.style === 'kids' ? 'vinyl_tile_tricolour' : 'luxury_vinyl_plank', wall: 'painted_drywall', wc: 0xeae4d8, ceiling: 'acoustic_tile', trim: 0x6e5a48, frame: 0x9a7a5a, lamp: 'recessed' },
        dado: { c: 0xcbbfae, h: 0.95, rail: 0xa07a54, wood: true }, feature: { c, frame: 0xa07a54 }, warm: 0.7, power: 1.12, sign: c };
    }
  }
}

const ART: Record<string, string[]> = {
  calm: ['home_lake_dusk', 'academic_coneflowers', 'home_monstera', 'home_cove', 'academic_ink_mountains'],
  kids: ['home_bouquet', 'home_cove', 'home_canyon'],
  soft: ['home_blush_abstract', 'academic_ink_mountains', 'home_cranes', 'home_monstera'],
  formal: ['academic_river_valley', 'academic_colonnade', 'home_lake_dusk', 'academic_star_chart'],
  auto: ['home_canyon', 'academic_ember_abstract', 'academic_colonnade'],
};
export const art = (S: Stock, set: string, i: number) => { const l = ART[set]; return S.get('art', `hd_art_${l[(S.seed + i) % l.length]}`, 'home_wall_art'); };
export const top = (S: Stock, n: string) => S.get('custom', `hd_clutter_${n}`);

export function counter(p: Piece | null, n = 1, gap = 1.1, back?: Piece | null, fore = 1.2): Group {
  const g = new Group();
  if (!p) return g;
  const z0 = gap + (back ? back.d : 0);
  g.fore = fore;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * p.w;
    g.add(p, x, z0 + p.d / 2);
    if (back) g.add(back, x, back.d / 2, 0, { opt: true });
    if (i % 2 === 0) g.staff.push([x + (n > 1 || p.w > 2.3 ? 0.5 : 0), z0 - 0.45, 0]);
  }
  return g;
}

export function desk(S: Stock, d: Piece | null, ch: Piece | null, guest: Piece | null, guests = 2, pc = 'hd_var_acad_monitor_keyboard_a', mess = 'office_meeting'): Group {
  const g = new Group();
  if (!d) return g;
  const z = 1.0 + d.d / 2;
  g.fore = 0.3;
  g.add(d, 0, z, 2).add(ch, 0, z - d.d / 2 - 0.32, 0);
  g.on(S.get('computer', pc, 'acad_monitor_keyboard'), 0.3, z, d.h, 2).on(top(S, mess), -0.4, z + 0.05, d.h);
  if (guest) for (let i = 0; i < guests; i++) g.add(guest, (i - (guests - 1) / 2) * (guest.w + 0.2), z + d.d / 2 + guest.d / 2 + 0.12, 2, { opt: i > 0 });
  return g;
}

export function wallDesk(S: Stock, d: Piece | null, ch: Piece | null, pc = 'hd_var_acad_monitor_keyboard_a', mess = 'office_meeting'): Group {
  const g = solo(d, 0.2);
  if (!d) return g;
  g.add(ch, -0.1, d.d + 0.25, 2, { opt: true });
  return g.on(S.get('computer', pc, 'acad_monitor_keyboard'), -0.12, d.d / 2, d.h).on(top(S, mess), d.w / 2 - 0.25, d.d / 2, d.h);
}

export function lounge(S: Stock, sofa: Piece | null, arm: Piece | null, rug: string, arms = 2): Group {
  const g = new Group(), t = S.get('coffee_table', 'acad_table_coffee');
  if (!sofa || !t) return g;
  const z = sofa.d + 0.4 + t.d / 2;
  g.fore = 0.4;
  g.add(sofa, 0, sofa.d / 2).add(t, 0, z).on(top(S, 'living_coffee_table'), 0, z, t.h);
  if (arm) for (let i = 0; i < arms; i++) { const s = i ? -1 : 1; g.add(arm, s * (t.w / 2 + 0.35 + arm.d / 2), z + 0.25, s > 0 ? 3 : 1, { opt: true }); }
  return g.add(S.get('rug', rug, 'home_rug'), 0, z, 0, { opt: true, k: 1.25 });
}

export function circle(S: Stock, a: Piece | null, b: Piece | null, rug?: string, side?: Piece | null): Group {
  const g = new Group(), t = S.get('coffee_table', 'acad_table_coffee');
  if (!a || !b || !t) return g;
  g.fore = 0;
  g.add(t, 0, 0).on(top(S, 'living_coffee_table'), 0, 0, t.h).add(a, 0, -(t.d / 2 + 0.4 + a.d / 2), 0).add(b, 0, t.d / 2 + 0.4 + b.d / 2, 2);
  if (side) for (const s of [-1, 1]) g.add(side, s * (t.w / 2 + 0.4 + side.d / 2), 0, s > 0 ? 3 : 1, { opt: true });
  if (rug) g.add(S.get('rug', rug, 'home_rug'), 0, 0, 1, { opt: true, k: 1.3 });
  return g;
}

export function pair(S: Stock, ch: Piece | null, lamp = false): Group {
  const t = S.get('coffee_table', 'home_end_table_glass'), g = row([ch, t, ch], 0.12, 0.6);
  if (t && ch) g.on(lamp ? S.get('custom', 'home_table_lamp') : top(S, 'office_plant'), 0, t.d / 2, t.h);
  return g;
}

export function island(p: Piece | null, n = 1): Group {
  const g = new Group();
  if (!p) return g;
  g.fore = 0;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) g.add(p, (i - (n - 1) / 2) * (p.w + 0.1), s * (p.d / 2 + 0.04), s > 0 ? 0 : 2);
  return g;
}

export function chart(F: Fit, D: Dressing, kind: Chart, near?: XZ, w = 0.6, h = 0.8) {
  const m = F.patch(w, 1.2, 1.2 + h, near ? { near } : {}) ?? (near ? F.patch(w, 1.2, 1.2 + h) : null);
  if (m) D.charts.push({ m, kind });
}

export function feature(F: Fit, D: Dressing, s: Spot | null, width: number, name?: string) {
  const b = s && F.behind(s);
  if (!b) return;
  const { side, t } = b;
  let t0 = Math.max(side.off + 0.05, t - width / 2), t1 = Math.min(side.len - side.off - 0.05, t + width / 2);
  for (const c of side.cuts) {
    if (c.t1 < t) t0 = Math.max(t0, c.t1 + 0.2); else if (c.t0 > t) t1 = Math.min(t1, c.t0 - 0.2); else return;
  }
  if (t1 - t0 < 1.6) return;
  D.feature = { side, t0, t1, y0: 0, y1: F.r.h };
  F.hold(D.feature);
  if (!name) return;
  const low = Math.max(1.6, ...s!.items.filter((i) => i.y === 0).map((i) => i.h + 0.25)), h = clamp((F.r.h - low) * 0.5, 0.35, 0.6);
  if (low + h > F.r.h - 0.15) return;
  const w = Math.min(t1 - t0 - 0.4, h * clamp(name.length * 0.55, 3, 8)), c = (t0 + t1) / 2, y = low + Math.min(0.3, (F.r.h - low - h) / 3);
  D.sign = { m: { side, t0: c - w / 2, t1: c + w / 2, y0: y, y1: y + h }, text: name };
}

export function plants(F: Fit, n: number) {
  const p = solo(F.S.get('plant', 'home_plant'), 0.1);
  for (let i = 0; i < n; i++) if (!F.wall(p, { at: i % 2 ? 1 : 0, face: i % 2 ? 0 : 1 })) break;
}

function bank(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area;
  const teller = S.get('counter', 'com_teller_counter'), rec = S.get('reception', 'acad_reception_desk');
  const files = S.get('cabinet', 'acad_filing_cabinet_lateral');
  const n = clamp(Math.round(A / 60), 1, 4);
  const runs = (least: number, back?: Piece | null, fore = 1.6) => [4, 3, 2, 1].filter((k) => k <= n && k >= least).map((k) => counter(teller, k, 1.2, back, fore));
  const least = Math.min(n, 2), aim = { face: 1, near: F.pt(0, 1), air: 0.5 };
  const c = F.wall(runs(least, files), aim) ?? F.wall(runs(least, null, 1.2), { away: F.entry, air: 0.3 })
    ?? (least > 1 ? F.floor(runs(least, files), F.pt(0, 0.85), F.back, { air: 0.6, reach: 6, rim: 0.3 }) : null)
    ?? F.wall(runs(least, null, 1.2), { away: F.entry, air: 0.3, glass: true })
    ?? F.wall([counter(teller, 1, 1, null, 1), counter(rec, 1, 1, null, 0.8)], { away: F.entry, glass: true });
  if (c) {
    const b = c.g.box;
    F.reserve(c, b.x0 - 0.3, b.z1, b.x1 + 0.3, b.z1 + (A > 100 ? 3.2 : 2));
    F.reserve(c, b.x0 - 1, 0, b.x1 + 1, b.z1);
    feature(F, D, c, b.x1 - b.x0 + 1.6, j.name);
  }
  const atm = S.get('atm', 'com_atm');
  F.wall([row(A > 120 ? [atm, atm] : [atm], 0.5, 1), solo(atm, 0.8)], { near: F.entry, air: 0.3 });

  const sofa = S.get('sofa', 'hd_var_acad_sofa_lounge_a'), arm = S.get('armchair', 'hd_var_acad_chair_lounge_b', 'acad_chair_lounge');
  const d = S.get('desk', 'hd_var_acad_desk_office_b', 'acad_desk_office'), ch = S.get('office_chair', 'hd_var_acad_chair_conference_a', 'acad_chair_task');
  const guest = S.get('chair', 'hd_var_home_desk_chair_b', 'hd_var_acad_chair_library_b');
  const two = desk(S, d, ch, guest, 2), one = desk(S, d, ch, guest, 1);
  const rest = F.wall([lounge(S, sofa, arm, 'hd_var_home_rug_b'), lounge(S, sofa, arm, 'hd_var_home_rug_b', 1), pair(S, arm)], { near: F.pt(-0.5, 0.2), face: 0, air: 0.5 })
    ?? F.floor([circle(S, sofa, arm, 'hd_var_home_rug_b'), circle(S, arm, arm)], F.pt(-0.25, 0.25));
  const want = clamp(Math.round(A / 40), 1, 8);
  const spots: XZ[] = [F.pt(0.5, 0.3), F.pt(0.5, 0.65), F.pt(-0.5, 0.65), F.pt(0.5, 0.48), F.pt(-0.5, 0.45), F.pt(0, 0.5), F.pt(0.2, 0.5), F.pt(-0.2, 0.5)];
  let got = 0;
  for (let i = 0; i < want; i++) {
    const s = F.wall([two], { near: spots[i], air: 1.2, gap: 0.5 }) ?? F.floor([two, one], spots[i], F.dir(i % 3 === 2 ? 1 : 3), { air: 1.2, reach: 5 });
    if (s) got++;
  }
  if (!got) F.wall([one], { air: 0.3 });
  if (c && A > 90) {
    const t = S.get('high_table', 'hd_var_com_table_high_b'), g = new Group();
    g.fore = 0;
    if (t) F.floor(g.add(t, 0, 0).on(top(S, 'office_meeting'), 0, 0, t.top), F.pos(c, 0, c.g.box.z1 + 4.2), F.back, { air: 1.2, reach: 2 });
  }
  if (A > 200) F.floor(circle(S, sofa, sofa, 'hd_var_home_rug_b', arm), F.pt(0, 0.4), F.back, { air: 1.5, reach: 6 });
  if (rest) F.hang(art(S, 'formal', 0), { near: rest.at }, 1.75, 1.3);
  chart(F, D, 'rates', F.pt(0.5, 0.1), 1.1, 0.8);
  for (let i = 1; i < clamp(Math.round(A / 60), 2, 4); i++) F.hang(art(S, 'formal', i), { at: 0.3 + i * 0.15 }, 1.75, 1.3);
  F.hang(S.get('clock', 'acad_wall_clock'), { face: 0 }, 2.3, 1.6);
  plants(F, clamp(Math.round(A / 50), 2, 4));
  F.sit(clamp(Math.round(A / 100), 1, 2), /chair/);
}

export function scatter(F: Fit, g: Group, n: number, air = 1.3, dir: XZ = F.back) {
  let got = 0;
  const cols = clamp(Math.round(Math.sqrt((n * F.W) / F.D)), 1, 6), rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) if (F.floor(g, F.pt(((i % cols) + 0.5) / cols - 0.5, (Math.floor(i / cols) + 0.5) / rows), dir, { air, reach: 2.4 })) got++;
  const c2 = clamp(Math.round(F.W / 4), 1, 6), r2 = clamp(Math.round(F.D / 4), 1, 10);
  for (let i = 0; i < c2 * r2 && got < n; i++) if (F.floor(g, F.pt(((i % c2) + 0.5) / c2 - 0.5, (Math.floor(i / c2) + 0.5) / r2), dir, { air, reach: 1.6 })) got++;
  return got;
}

export function casework(S: Stock, n: number): Group {
  const sink = S.get('sink', 'acad_sink_cabinet'), cart = n > 0 ? S.get('cabinet', 'hd_clinic_cart') : null;
  return row(n > 1 ? [sink, cart, S.get('cabinet', 'util_storage_cabinet')] : [sink, cart], 0.15, 0.6);
}

function exam(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area, st = j.style;
  const stool = st === 'spa' ? null : S.get('chair', 'hd_var_acad_chair_library_b', 'acad_chair_library');
  const cart = S.get('cabinet', 'hd_clinic_cart');
  const guest = S.get('chair', st === 'spa' ? 'hd_var_acad_chair_library_a' : S.seed % 2 ? 'hd_var_com_chair_shell_b' : 'hd_var_acad_chair_library_b', 'acad_chair_library');
  const small = S.get('desk', 'hd_var_acad_desk_office_a', 'acad_desk_office'), task = S.get('office_chair', 'hd_var_acad_chair_task_b', 'acad_chair_task');
  const clock = S.get('clock', 'acad_wall_clock');

  const soft = st === 'spa', bed = st === 'dental' ? S.get('exam_table', 'com_dental_chair') : soft || st === 'therapy' ? S.get('exam_table', 'com_massage_table') : S.get('exam_table', 'com_exam_table');
  if (!bed) return;
  if (st === 'dental' && !j.many && A > 26 && !j.single) {
    const two = (gap: number, divided: boolean) => {
      const g = new Group(), x = bed.w / 2 + gap, z = 0.5 + bed.d / 2;
      g.fore = 0.5;
      g.add(bed, -x, z).add(bed, x, z);
      if (divided) g.add(curtain(2), 0, 1.1, 1, { opt: true });
      return g;
    };
    const set = [two(0.7, true), two(0.45, false)];
    if (F.wall(set, { away: F.entry, air: 0.1 }) ?? F.floor(set, F.mid, F.back, { air: 0.2, reach: 2.4, rim: 0.3 })) {
      F.wall([casework(S, 2), casework(S, 1), casework(S, 0)], { near: F.entry });
      F.wall(wallDesk(S, small, task), { near: F.entry });
      F.wall(solo(cart, 0.3));
      chart(F, D, 'teeth');
      F.hang(art(S, 'calm', F.r.i), {}, 1.65, 0.9);
      F.hang(clock, {}, 2.3);
      return;
    }
  }
  if (j.many) {
    const screen = st === 'therapy' ? null : curtain(2.1, soft ? 0xd8cbb4 : undefined);
    const side = S.get('nightstand', 'home_nightstand');
    const place = () => {
      const g = bay(bed, soft ? null : cart, screen, stool);
      if (soft && side) g.add(side, bed.w / 2 + 0.45, 0.5, 0, { opt: true }).on(S.get('custom', 'home_table_lamp'), bed.w / 2 + 0.45, 0.5, side.h);
      return g;
    };
    const g = place(), want = clamp(Math.round(A / 20), 2, 12);
    const free = place();
    free.fore = 0;
    let n = A > 60 ? scatter(F, free, Math.ceil(want / 2), 1.3) : 0;
    if (!soft && A > 50) F.floor(desk(S, small, task, guest, 2), F.pt(0, 0.3), F.back, { air: 1.1, reach: 3 });
    while (n < want && F.wall(g, { away: F.entry, air: 0.6, at: 0 })) n++;
    if (n < want) n += scatter(F, free, want - n, 1.0);
    const plain = bay(bed, soft ? null : cart, null, stool);
    while (n < Math.min(want, 3) && (F.wall(plain, { air: 0.5 }) ?? F.floor(plain, F.mid, F.back, { air: 0.6, reach: 4 }))) n++;
    if (n) {
      if (soft) {
        F.wall(solo(S.get('sink', 'home_vanity', 'acad_sink_cabinet')), { near: F.entry });
        F.wall(pair(S, S.get('armchair', 'hd_var_home_armchair_a', 'acad_chair_lounge'), true), { near: F.entry });
        F.wall(solo(S.get('lamp', 'home_floor_lamp'), 0.1), { at: 0 });
        plants(F, 2);
      } else {
        F.wall([casework(S, 1), casework(S, 0)], { near: F.entry });
        if (!F.count('desk')) F.wall(wallDesk(S, small, task), { near: F.entry });
        chart(F, D, st === 'dental' ? 'teeth' : st === 'eye' ? 'eye' : 'body', undefined, 0.75, 1);
        if (st !== 'therapy') chart(F, D, 'vitals', undefined, 1.0, 0.75);
      }
      if (st === 'therapy') { F.wall(row([S.get('exercise_bike', 'com_exercise_bike'), S.get('exercise_bike', 'com_exercise_bike')], 0.5, 0.6)); F.wall(solo(S.get('weights', 'com_dumbbell_rack'), 1)); }
      for (let i = 0; i < 3; i++) F.hang(art(S, soft ? 'soft' : 'calm', i), { at: 0.25 * (i + 1) }, 1.8, 1.15);
      F.hang(clock, {}, 2.3);
      return;
    }
  }

  const main = (side: number, extra: boolean) => {
    const g = new Group(), z = (st === 'dental' ? 0.6 : soft ? 0.5 : 0.12) + bed.d / 2;
    g.fore = 0.5;
    g.add(bed, 0, z);
    g.add(stool, side * (bed.w / 2 + 0.5), z + (st === 'dental' ? -0.5 : 0.2), side > 0 ? 3 : 1, { opt: true });
    if (extra && !soft) g.add(cart, -side * (bed.w / 2 + 0.35 + (cart?.w ?? 0) / 2), (cart?.d ?? 0) / 2 + 0.05, 0, { opt: true });
    if (extra && soft) { const t = S.get('nightstand', 'home_nightstand'); if (t) g.add(t, -side * (bed.w / 2 + 0.6), t.d / 2, 0, { opt: true }).on(S.get('custom', 'home_table_lamp'), -side * (bed.w / 2 + 0.6), t.d / 2, t.h); }
    return g;
  };
  const lying = new Group().add(bed, 0, bed.w / 2 + 0.08, 1);
  const s = (soft || st === 'dental' ? F.floor(main(1, false), F.pt(0, 0.55), F.back, { air: 0.7, reach: 1.6, rim: 0.8 }) : null)
    ?? F.wall([main(F.R() < 0.5 ? 1 : -1, true)], { face: 1, away: F.entry, air: 0.1 }) ?? F.wall([main(1, false), lying], { away: F.entry })
    ?? F.floor(main(1, false), F.mid, F.back, { air: 0.2, rim: 0.1 });
  if (s && A > 14) feature(F, D, s, 2.6);

  if (soft) {
    F.wall(solo(S.get('sink', 'home_vanity', 'acad_sink_cabinet')), { near: F.entry });
    F.wall(solo(S.get('armchair', 'hd_var_home_armchair_a', 'acad_chair_lounge')), { face: 0 });
    F.wall(solo(S.get('lamp', 'home_floor_lamp'), 0.1), { at: 0 });
    plants(F, 1);
    F.hang(art(S, 'soft', F.r.i), {}, 1.6);
    return;
  }
  const work = F.wall([casework(S, A > 22 ? 2 : 1), casework(S, 1), casework(S, 0)], { near: F.pt(0.5, 0.35), face: 0 }) ?? F.wall(casework(S, 0));
  if (A > 26) F.wall([desk(S, S.get('desk', 'hd_var_acad_desk_office_a'), task, guest, 2), wallDesk(S, small, task)], { near: F.pt(-0.5, 0.4), air: 0.3 }) ?? F.wall(wallDesk(S, small, task));
  else if (A > 10) F.wall(wallDesk(S, small, task), { near: F.pt(-0.5, 0.4) });
  F.wall([row([guest, guest], 0.15, 0.45), solo(guest, 0.4)], { near: F.entry });
  if (!F.items.some((i) => i.model === cart?.key)) F.wall(solo(cart, 0.3), { near: s?.at });
  F.wall(solo(S.get('trash', 'acad_trash_bin'), 0), { near: work?.at });
  chart(F, D, st === 'eye' ? 'eye' : st === 'dental' ? 'teeth' : 'body', s?.at);
  if (A > 14) chart(F, D, 'wash', work?.at, 0.45, 0.6);
  F.hang(art(S, st === 'kids' ? 'kids' : 'calm', F.r.i), {}, 1.65, 0.9);
  F.hang(clock, { face: -1 }, 2.25);
}

export function bay(bed: Piece | null, cart: Piece | null, screen: Piece | null, stool?: Piece | null): Group {
  const g = new Group();
  if (!bed) return g;
  const z = 0.15 + bed.d / 2;
  g.fore = 0.8;
  g.add(bed, 0, z);
  if (cart) g.add(cart, -(bed.w / 2 + 0.3 + cart.d / 2), 0.6, 1, { opt: true });
  if (stool) g.add(stool, bed.w / 2 + 0.45, z + 0.3, 3, { opt: true });
  if (screen) g.add(screen, -(bed.w / 2 + 1.05), screen.w / 2 + 0.1, 1);
  return g;
}

function waiting(F: Fit, j: Job, D: Dressing) {
  const S = F.S, A = F.r.area, st = j.style;
  const formal = st === 'office' || st === 'bank', soft = st === 'spa' || st === 'counsel', hard = !formal && !soft;
  const beam = S.get('bench', 'com_waiting_chairs');
  const arm = S.get('armchair', formal ? 'hd_var_acad_chair_lounge_b' : soft ? 'hd_var_home_armchair_a' : 'hd_var_acad_chair_lounge_b', 'acad_chair_lounge');
  const sofa = S.get('sofa', formal ? 'hd_var_acad_sofa_lounge_a' : 'hd_var_acad_sofa_lounge_b', 'acad_sofa_lounge');
  const ch = S.get('chair', formal ? 'hd_var_home_desk_chair_b' : st === 'auto' ? 'hd_var_acad_chair_library_b' : 'hd_var_com_chair_shell_b', 'acad_chair_library');
  const rug = formal ? 'hd_var_home_rug_b' : 'hd_var_home_rug_a';
  const set = formal ? 'formal' : soft ? 'soft' : st === 'auto' ? 'auto' : st === 'kids' ? 'kids' : 'calm';

  let c: Spot | null = null;
  if (j.desk) {
    const rec = S.get('reception', 'acad_reception_desk');
    const big = A > 90 ? [counter(rec, 2, 1.1)] : [];
    c = F.wall([...big, counter(rec, 1, 1.1)], { face: 1, near: F.pt(F.W > 7 ? 0.2 : 0, 1), air: 0.4 })
      ?? F.wall([counter(rec, 1, 1.0, null, 0.9)], { away: F.entry, air: 0.2 })
      ?? F.wall(desk(S, S.get('desk', 'hd_var_acad_desk_office_a'), S.get('office_chair', 'acad_chair_task'), null, 0), { away: F.entry });
    if (c) { const b = c.g.box; F.reserve(c, b.x0 - 0.6, 0, b.x1 + 0.6, b.z1 + 1.4); feature(F, D, c, b.x1 - b.x0 + 1.4, j.name); }
  }

  if (st === 'kids' && A > 25) {
    F.wall(solo(S.get('bookshelf', 'util_toy_shelf')), { away: c?.at ?? F.entry });
  }

  const want = clamp(Math.round(A / (hard ? 4.5 : 7)), 3, hard ? 36 : 16);
  const side = S.get('coffee_table', 'home_end_table_glass');
  const long = hard ? row([beam, side, beam], 0.15, 0.8) : lounge(S, sofa, arm, rug);
  if (hard && side && beam) long.on(top(S, 'office_plant'), 0, side.d / 2, side.h);
  const mid = hard ? solo(beam, 0.8) : pair(S, arm, soft);
  const short = row([ch, ch], 0.2, 0.5);
  const first = F.wall([long, mid], { face: 0, away: c?.at, air: 0.3 }) ?? F.wall([mid, short]);
  if (first && !c && !hard) feature(F, D, first, 4);
  if (first && !D.feature) F.hang(art(S, set, 0), { near: first.at }, 1.75, 1.2);

  if (st === 'auto' || (formal && A > 30) || (A > 80 && hard && st !== 'vet')) F.wall(solo(S.get('cabinet', 'com_coffee_bar'), 0.8), { face: 0, at: 0.8 });
  if (st === 'civic') F.hang(S.get('board', 'acad_bulletin_board'), { face: 0 }, 1.6);

  if (A > 45) {
    const g = hard ? island(beam, A > 120 ? 2 : 1) : circle(S, sofa, arm, rug, arm), alt = hard ? island(beam) : circle(S, arm, arm, rug);
    const most = clamp(Math.floor(A / 35), 1, 5);
    for (let i = 0; i < most && F.seats() < want; i++) if (!F.floor([g, alt], F.pt(i % 2 ? 0.2 : -0.2, 0.35 + (i >> 1) * 0.2), F.dir(F.W > F.D ? 0 : 1), { air: 1.3, reach: 4 })) break;
  }
  for (let i = 0; i < 8 && F.seats() < want; i++) if (!F.wall([long, mid], { face: i % 2 ? -1 : 0, at: i % 2 ? 0.8 : 0.2, air: 0.4 })) break;
  if (F.seats() < 2) F.wall([short, solo(ch, 0.4)]);
  for (let i = 0; i < 4 && F.seats() < Math.min(want, 6); i++) if (!F.wall([row([ch, ch, ch], 0.12, 0.4), short, solo(ch, 0.35)], { air: 0.1 })) break;
  if (F.seats() < 2) spareSeats(F, 3);

  if (A > 18) F.hang(S.get('wall_tv', 'home_tv_wall'), first ? { near: F.pos(first, 0, Math.min(F.W, F.D)) } : {}, 1.9, 1.1) ?? F.hang(S.get('wall_tv', 'home_tv_wall'), {}, 1.9);
  if (st === 'auto') chart(F, D, 'service', c?.at, 1.1, 0.8);
  else if (formal) { if (st === 'bank') chart(F, D, 'rates', undefined, 0.9, 0.7); F.wall(solo(S.get('bookshelf', 'acad_bookshelf_office')), { at: 1 }); }
  else if (hard && st !== 'civic') chart(F, D, st === 'eye' ? 'eye' : st === 'vet' ? 'pet' : 'notice', undefined, 0.7, 0.9);
  for (let i = 1; i <= clamp(Math.round(A / 30), 1, 4); i++) F.hang(art(S, set, i), { at: 0.2 + 0.2 * i }, 1.7, 1.15);
  F.hang(S.get('clock', 'acad_wall_clock'), { face: 1 }, 2.35);
  plants(F, A > 30 ? 2 : 1);
  if (A > 25) F.wall(solo(S.get('trash', 'acad_trash_bin'), 0.2), { at: 0 });
  F.sit(clamp(Math.round(A / 30), 1, 3), /bench|armchair|chair/);
}

export function spareSeats(F: Fit, want: number) {
  const S = F.S, ch = S.get('chair', 'hd_var_com_chair_shell_b', 'acad_chair_library'), beam = S.get('bench', 'com_waiting_chairs');
  const set = [solo(beam, 0.4), row([ch, ch], 0.1, 0.3), solo(ch, 0.25)];
  for (let i = 0; i < 4 && F.seats() < want; i++) {
    if (!(F.wall(set, { air: 0.05, glass: true }) ?? F.floor(set, F.r.spot, F.back, { air: 0.5, reach: 4, rim: 0.15 }))) break;
  }
}

export const isFront = (t: Type): t is Front => t === 'bank' || t === 'exam' || t === 'waiting';

export function lay(F: Fit, j: Job, type: Front): Dressing | null {
  const D: Dressing = { charts: [] };
  switch (type) {
    case 'bank': bank(F, j, D); return F.count('counter') + F.count('reception') ? D : null;
    case 'exam': exam(F, j, D); return F.count('exam_table') ? D : null;
    case 'waiting': waiting(F, j, D); return F.seats() ? D : null;
    default: { const never: never = type; return never; }
  }
}
