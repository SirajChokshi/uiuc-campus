import type { XZ } from '../../../core/data.ts';
import { itemRect, type Item } from '../furnish.ts';
import { clamp, inset, overlaps, rArea } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import { SHOWS } from './tpl-leisure-tpl-signs.ts';
import { atop, Frame, grid, ring, tableSet, type Dir, type Make, type Piece, type Room } from './tpl-leisure-tpl-kit.ts';

export const ART = {
  warm: ['academic_river_valley', 'home_lake_dusk', 'cafe_still_life', 'academic_coneflowers', 'bar_farm_sunset', 'home_bouquet'],
  fresh: ['home_cove', 'academic_ember_abstract', 'home_monstera', 'home_canyon', 'cafe_sidewalk', 'cafe_tulips'],
  calm: ['academic_ink_mountains', 'home_cranes', 'home_blush_abstract', 'home_monstera'],
  show: ['bar_jazz_stage', 'bar_live_music', 'bar_night_street', 'bar_psych_sun'],
  sport: ['academic_ember_abstract', 'home_canyon', 'bar_tiger', 'academic_nebula'],
  civic: ['academic_colonnade', 'academic_river_valley', 'academic_lecture', 'bar_tall_ships'],
};

export const chairOf = (R: Room, id = 'hd_venues_banquet_chair') => R.m(id, 'chair');
export const plant = (R: Room) => R.m('home_plant', 'plant');
export const speaker = (R: Room) => R.m('util_speaker');
export const lectern = (R: Room) => R.m('acad_lectern', 'lectern');

export function pictures(R: Room, set: string[], every = 4.5, most = 6, k = 1.25) {
  const start = Math.floor(R.R() * set.length);
  let n = 0;
  for (const s of [...R.sides].sort((a, b) => b.len - a.len)) for (const [a, b] of R.clear(s, 1.0, 2.3, 0.5)) {
    const m = Math.floor((b - a + 1) / every) || (b - a > 2.4 ? 1 : 0);
    for (let i = 0; i < m && n < most; i++) {
      const p = R.m(`hd_art_${set[(start + n) % set.length]}`, 'art', 'artwork'), h = p.h * k;
      if (R.hang(s, p, a + ((i + 0.5) * (b - a)) / m, Math.min(1.65, R.r.h - h / 2 - 0.9) - h / 2 + 0.1, { w: p.w * k, h })) n++;
    }
  }
}

export function hangNear(R: Room, p: Piece, goal: XZ, y = p.def.y ?? 1.2, o: { w?: number; h?: number; tint?: number } = {}, cover = false) {
  const spots: { s: Side; t: number; d: number }[] = [];
  const w = o.w ?? p.w, h = o.h ?? p.h;
  for (const s of R.sides) for (const [a, b] of R.clear(s, y - 0.1, y + h + 0.1, 0.3, cover)) for (let t = a + w / 2; t <= b - w / 2; t += 0.5) {
    const q = s.at(t);
    spots.push({ s, t, d: Math.hypot(q[0] - goal[0], q[1] - goal[1]) });
  }
  spots.sort((m, n) => m.d - n.d);
  for (const q of spots.slice(0, 60)) { const it = R.hang(q.s, p, q.t, y, o, false, cover); if (it) return it; }
  return null;
}

export const wall = (R: Room, p: Piece, goal?: XZ, front = 0.8, gap = 0.15) => (p.h < R.r.h - 0.1 ? R.against(p, goal, { front, gap, windows: p.h < 1.1 }) : null);

export const banquet = (R: Room, F: Frame, chair = chairOf(R)): Make => {
  const t = R.m('com_table_banquet', 'round_table', 'banquet_table');
  return (u, v) => ring(R, F.at(u, v), t, chair, R.full ? 10 : 8, R.full ? 1.25 : 1.2);
};
export function rounds(R: Room, F: Frame, most: number, o: { v0?: number; v1?: number; u0?: number; u1?: number } = {}, chair = chairOf(R)) {
  if (R.long) return tables(R, F, R.m('com_table_communal', 'table'), chair, most, o);
  const n = R.full ? Math.max(most, Math.min(36, Math.ceil(R.want / 10))) : most, least = 3.9;
  const step = Math.max(least, Math.sqrt(((o.u1 ?? F.W) - (o.u0 ?? 0)) * ((o.v1 ?? F.D) - (o.v0 ?? 0)) / n));
  if (!R.full) return grid(R, F, banquet(R, F, chair), step, step, n, 0.8, { ...o, stagger: F.W > 14 });
  const make = banquet(R, F, chair), u0 = o.u0 ?? 0, u1 = o.u1 ?? F.W, v0 = o.v0 ?? 0, v1 = o.v1 ?? F.D;
  let best: Item[][] = [];
  const mark = R.taken.length, had = R.items.length, core = (g: Item[]) => inset(itemRect(g[0]), -0.55);
  const even = Math.max(3.8, Math.sqrt(((u1 - u0) * (v1 - v0)) / n) * 0.9);
  for (const [su, sv, st] of [[even, even, 0.5], [3.7, 3.7, 0], [3.8, 3.3, 0.5], [3.6, 3.6, 0]]) { if (best.length >= n) break; for (const [a, b] of [[0, 0], [0.9, 0], [0, 0.9], [0.9, 0.9], [1.8, 0.5], [0.5, 1.8], [1.8, 1.8]]) {
    const got: Item[][] = [];
    for (let j = 0, v = v0 + 1.2 + b; v < v1 - 1; j++, v += sv) for (let u = u0 + 1.2 + a + (j % 2) * st * su; u < u1 - 1 && got.length < n; u += su) {
      const g = make(u, v, got.length), q = core(g);
      if (!R.free(q, 0.6) || !g.every((i) => R.holds(itemRect(i)) && !R.zones.some((z) => overlaps(z, itemRect(i))))) continue;
      R.items.push(...g); R.taken.push(q); got.push(g);
    }
    R.taken.length = mark; R.items.length = had;
    if (got.length > best.length) best = got;
    if (best.length >= n) break;
  } }
  for (const g of best) { R.items.push(...g); R.taken.push(core(g)); }
  return best;
}
export const fourTop = (R: Room, F: Frame, chair: Piece, round = false): Make => {
  const t = round ? R.m('home_dining_table_round', 'cafe_table') : R.m('com_table_four_top', 'cafe_table');
  return (u, v) => (round ? ring(R, F.at(u, v), t, chair, 4, 0.78) : tableSet(R, F, t, chair, u, v, 0, true));
};
export const longTable = (R: Room, F: Frame, table: Piece, chair: Piece, f: Dir = 0): Make => (u, v) => tableSet(R, F, table, chair, u, v, f);
export const classTable = (R: Room, F: Frame, table: Piece, chair: Piece): Make => (u, v) => {
  const n = Math.max(2, Math.floor(table.w / (R.full ? 0.6 : 0.8))), out = [R.put(F, table, u, v, 0)];
  for (let i = 0; i < n; i++) out.push(R.put(F, chair, u + ((i + 0.5) / n - 0.5) * table.w, v + table.d / 2 + 0.25, 2));
  return out;
};
export const highTop = (R: Room, F: Frame): Make => {
  const t = R.m('com_table_high', 'high_table'), s = R.m('com_stool_bar', 'stool');
  return (u, v) => ring(R, F.at(u, v), t, s, 3, 0.7);
};

export function lounge(R: Room, F: Frame, style: 'home' | 'club' | 'leather' = 'home'): Make {
  const sofa = R.m(style === 'home' ? 'hd_var_home_sofa_a' : style === 'club' ? 'hd_var_acad_sofa_lounge_a' : 'home_sofa_leather', 'sofa');
  const arm = R.m(style === 'home' ? 'hd_var_acad_chair_lounge_b' : style === 'leather' ? 'hd_var_home_armchair_b' : 'hd_var_acad_chair_lounge_a', 'armchair');
  const t = R.m(style === 'home' ? 'home_coffee_table' : 'acad_table_coffee', 'coffee_table'), rug = R.m(style === 'home' ? 'hd_var_home_rug_a' : 'hd_var_home_rug_b', 'rug');
  const couch = R.r.kind === 'lounge' || R.has.has('sofa');
  return (u, v) => [
    R.put(F, t, u, v, 0), R.put(F, rug, u, v, 0, { w: 3.4, d: 2.4 }),
    ...(couch ? [R.put(F, sofa, u, v - 1.25, 0)] : [R.put(F, arm, u - 0.65, v - 1.25, 0), R.put(F, arm, u + 0.65, v - 1.25, 0)]),
    R.put(F, arm, u - 0.65, v + 1.25, 2), R.put(F, arm, u + 0.65, v + 1.25, 2),
  ];
}

export function tables(R: Room, F: Frame, table: Piece, chair: Piece, most: number, o: { u0?: number; u1?: number; v0?: number; v1?: number } = {}) {
  const a = table.w + (R.full ? 0.9 : 1.1), b = table.d + (R.full ? 1.75 : 2.0), gap = R.full ? 0.6 : 0.7, mark = R.taken.length, had = R.items.length;
  if (R.full) most = Math.max(most, Math.min(40, Math.ceil(R.want / (2 * Math.floor((table.w + 0.1) / 0.62)))));
  const A = grid(R, F, longTable(R, F, table, chair, 0), a, b, most, gap, o);
  R.taken.length = mark; R.items.length = had;
  const B = grid(R, F, longTable(R, F, table, chair, 1), b, a, most, gap, o);
  if (B.length > A.length) return B;
  R.taken.length = mark; R.items.length = had;
  for (const g of A) R.try(g, gap);
  return A;
}

export function wings(R: Room, F: Frame, make: (G: Frame) => Make, step: number, most = 8) {
  if (rArea(R.r.inner) > R.r.area * 0.85) return [];
  const G = new Frame(R.r.box, F.n);
  return grid(R, G, make(G), step, step, most, 0.9);
}

export function infill(R: Room, F: Frame, make: (G: Frame) => Make, most = 6, gap = 0.9) {
  const G = new Frame(R.r.box, F.n), m = make(G), out: Item[][] = [], s = 0.8;
  for (let v = 1.2; v < G.D - 1 && out.length < most; v += s) for (let u = 1.2; u < G.W - 1 && out.length < most; u += s) {
    const g = m(u, v, out.length);
    if (R.try(g, gap)) out.push(g);
  }
  return out;
}

export function dress(R: Room, sets: Item[][], ids: string[], y?: number) {
  const start = Math.floor(R.R() * ids.length), one = (k: number) => R.m(`hd_clutter_${ids[(start + k) % ids.length]}`);
  sets.forEach((g, i) => {
    const t = g[0], at = y ?? t.h, o = (R.R() - 0.5) * 0.2;
    if (t.w > 1.6) {
      if (i % 7 !== 6) atop(R, t, one(i), at, t.w * (i % 2 ? 0.25 : -0.22) + o);
      if (i % 2 === 1) atop(R, t, one(i + 2), at, -t.w * (i % 2 ? 0.2 : -0.25));
    } else if (i % 3 !== 2) atop(R, t, one(i), at);
  });
}

export function buffet(R: Room, goal: XZ, n = 1) {
  if (R.full) n = 1;
  const t = R.m('com_table_communal', 'table');
  for (let i = 0; i < n; i++) {
    const it = wall(R, t, goal, 1.0, 0.05);
    if (!it) break;
    ['cafe_pastry_board', 'kitchen_fruit', 'cafe_counter_cups'].forEach((id, k) => atop(R, it, R.m(`hd_clutter_${id}`), t.h, (k - 1) * 0.7));
  }
}

export function screen(R: Room, F: Frame, most = 1.2, y = 1.0, cover = false, wide = 1) {
  const lib = R.m('acad_projection_screen', 'screen', 'projection_screen'), sc = R.shows === undefined ? lib : R.own('screen', 3.2, 1.8, 0.06);
  for (let k = Math.min(most, (R.r.h - y - 0.25) / sc.h, (F.W * 0.7) / (sc.w * wide)); k >= 0.55; k -= 0.15) {
    const it = R.mount(F, sc, F.W / 2, y, { w: sc.w * k * wide, h: sc.h * k, tint: R.shows }, cover);
    if (it) return it;
  }
  return null;
}
export function projector(R: Room, F: Frame, at: Item | null) {
  if (!at || R.r.h > 6) return;
  const [u] = F.of([at.x, at.z]);
  R.add(R.put(F, R.m('acad_projector_ceiling', 'projector'), u, Math.min(F.D - 1, Math.max(4.5, at.w * 1.5)), 2));
}
export function tv(R: Room, F: Frame, u = F.W / 2, y = 1.15, k = 1.2) {
  const p = R.shows === undefined ? R.m('acad_wall_display', 'wall_tv', 'display_screen') : R.own('tv', 1.6, 0.9, 0.06), o = { w: p.w * k, h: p.h * k, tint: R.shows };
  return R.mount(F, p, u, y, o) ?? hangNear(R, p, F.at(u, 0), y, o);
}

export const notice = (R: Room, goal: XZ, what: number = SHOWS.notices, w = 2.2) => hangNear(R, R.own(what === SHOWS.crayons ? 'crayons' : 'whiteboard', w, w * 0.56, 0.05), goal, 1.0, { tint: what });

export const focal = (i: Item) => /^(lectern|screen|whiteboard|wall_tv)$/.test(i.kind) || /^leisure-tpl:(tv|screen|whiteboard)$/.test(i.src ?? '');

export function scatter(R: Room, F: Frame, most: number, chair = chairOf(R)) {
  const G = new Frame(R.r.box, F.n), make = banquet(R, G, chair), out: Item[][] = [];
  for (let v = 1.6; v < G.D - 1.4 && out.length < most; v += 0.5) for (let u = 1.6; u < G.W - 1.4 && out.length < most; u += 0.5) {
    const g = make(u, v, out.length), q = inset(itemRect(g[0]), -0.55);
    if (!R.free(q, 0.7) || !g.every((i) => R.holds(itemRect(i)) && !R.zones.some((z) => overlaps(z, itemRect(i))))) continue;
    R.items.push(...g); R.taken.push(q); out.push(g);
  }
  return out;
}

export interface Deck { c: number; w: number; v0: number; v1: number; h: number; on: (p: Piece, du: number, dv: number, f?: Dir) => Item }
export function stage(R: Room, F: Frame, k = 1): Deck | null {
  if (R.r.h < 3.0) return null;
  const p = R.m('util_stage_platform', 'stage', 'stage_platform'), w = p.w * k, d = p.d * k;
  if (w > F.W - 0.6 || F.D < d + 5) return null;
  const back = R.wallAt(F, F.W / 2), v0 = (back && back.off < 1.5 ? Math.max(0, back.v) : 0) + 0.25;
  for (const s of [0, 0.8, -0.8, 1.6, -1.6, 2.5, -2.5, 3.5, -3.5]) {
    const c = F.W / 2 + s, it = R.put(F, p, c, v0 + d / 2, 0, { w, d });
    if (!R.one(it)) continue;
    const mid = c - 0.31 * k;
    return { c: mid, w: 4.88 * k, v0, v1: v0 + d, h: 0.6, on: (q, du, dv, f = 0) => R.add(R.put(F, q, mid + du * Math.min(1, k), v0 + dv * k, f, { y: 0.6, solid: false })) };
  }
  return null;
}

export function curtain(R: Room, F: Frame, c: number, want: number, tint = 0, top = 5) {
  const w0 = R.wallAt(F, c);
  if (!w0 || w0.off > 3) return null;
  const h = Math.min(R.r.h - 0.15, top);
  for (const [a, b] of R.clear(w0.s, 0, 2.4, 0.2, true)) {
    if (w0.t < a - 1 || w0.t > b + 1) continue;
    const w = Math.min(want, b - a);
    if (w < 2.5) return null;
    const t = clamp(w0.t, a + w / 2, b - w / 2);
    return R.hang(w0.s, R.own('curtain', w, h, 0.2), t, 0, { tint }, true, true);
  }
  return null;
}

export function picture(w: number, h: number) {
  const side = clamp(w * 0.07, 0.4, 1.4), low = clamp(h * 0.12, 0.35, 1.1), tall = Math.min(h - low - clamp(h * 0.07, 0.22, 0.7), 7);
  const pw = Math.min(w - side * 2 - 0.3, tall * 3.4, 16), ph = Math.min(tall, pw / 1.85);
  return { w: pw, h: ph, y: low + (tall - ph) / 2 };
}

export function cinemaFront(R: Room, F: Frame) {
  const w0 = R.wallAt(F, F.W / 2);
  if (!w0 || w0.off > 3) return null;
  const h = Math.min(R.r.h - 0.12, 9);
  const runs = R.clear(w0.s, 0, 2.4, 0.2, true).filter(([a, b]) => b - a > 2.5).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]) - (Math.abs((q[0] + q[1]) / 2 - w0.t) - Math.abs((p[0] + p[1]) / 2 - w0.t)) * 0.5);
  if (!runs.length) return null;
  const [a, b] = runs[0], w = Math.min(b - a, Math.max(F.W, 6), 20), t = clamp(w0.t, a + w / 2, b - w / 2);
  return R.hang(w0.s, R.own('cinema', w, h, 0.8), t, 0, { tint: Math.floor(R.R() * 3) }, true, true);
}

export function rows(R: Room, F: Frame, seat: Piece, o: { c?: number; from: number; to?: number; pitch?: number; aisle?: number; edge?: number; most?: number; budget: number; centre?: boolean }): Item[] {
  const one = seat.w < 1, step = seat.w + (one ? 0.1 : 0.02), aisle = o.aisle ?? 1.2, edge = o.edge ?? 0.9, pitch = o.pitch ?? (one ? 1.0 : seat.d + 0.5);
  const span = F.W - edge * 2, to = o.to ?? F.D - 1.2, most = o.most ?? (one ? 8 : 3);
  let best: Item[] = [], top = -1;
  for (const c of [...new Set([o.c ?? F.W / 2, F.W / 2])]) for (const blocks of [1, 2, 3, 4]) for (const less of [0, 1]) {
    const per = Math.min(most, Math.floor((span - (blocks - 1) * aisle) / blocks / step)) - less;
    if (per < (one ? 2 : 1)) continue;
    const bw = per * step, seats: Item[] = [];
    for (let v = o.from + seat.d / 2, n = 0; v + seat.d / 2 <= to && seats.length < o.budget; v += pitch, n++) {
      if (n && n % 12 === 0) v += 1.3;
      for (let b = 0; b < blocks; b++) for (let i = 0; i < per; i++) {
        const u = c + (b - (blocks - 1) / 2) * (bw + aisle) + (i - (per - 1) / 2) * step;
        if (u - seat.w / 2 < edge - 0.3 || u + seat.w / 2 > F.W - edge + 0.3) continue;
        const it = R.put(F, seat, u, v, 2);
        if (R.free(itemRect(it))) seats.push(it);
      }
    }
    const score = seats.length * ((blocks % 2 === 0) === !!o.centre ? 1.15 : 1) * (1 - Math.min(0.15, Math.abs(c - (o.c ?? F.W / 2)) * 0.05));
    if (score > top) { top = score; best = seats; }
  }
  for (const s of best) R.one(s);
  if (best.length && rArea(R.r.inner) < R.r.area * 0.9) {
    const G = new Frame(R.r.box, F.n), lines = new Map<number, number[]>();
    for (const s of best) { const [u, v] = F.of([s.x, s.z]), k = Math.round(v * 10) / 10; lines.set(k, [...(lines.get(k) ?? []), u]); }
    for (const [v, us] of lines) for (const [u0, dir] of [[Math.min(...us), -1], [Math.max(...us), 1]]) for (let i = 1; i <= 4 && best.length < o.budget; i++) {
      const it = R.put(F, seat, u0 + dir * i * step, v, 2), q = itemRect(it), [gu] = G.of([it.x, it.z]);
      if (gu < edge + seat.w / 2 || gu > G.W - edge - seat.w / 2 || !R.holds(inset(q, -0.5)) || R.zones.some((z) => overlaps(z, inset(q, -0.3)))) break;
      if (!R.one(it)) break;
      best.push(it);
    }
  }
  return best;
}

export const seatsIn = (R: Room) => R.items.reduce((n, i) => n + (i.y > 0.1 ? 0 : i.kind === 'seat_row' || i.kind === 'pew' ? 4 : i.seat ? 1 : 0), 0);

export function guests(R: Room, n: number) {
  const seats = R.items.filter((i) => (i.seat || i.kind === 'seat_row') && i.y < 0.1 && i.kind !== 'bench');
  const used = new Set<Item>();
  for (let i = 0; i < Math.min(n, seats.length); i++) {
    const s = seats[Math.floor(((i + R.R()) / n) * seats.length)];
    if (!s || used.has(s)) continue;
    used.add(s);
    R.sit(s, s.kind === 'seat_row' ? 0.29 : 0);
  }
}
