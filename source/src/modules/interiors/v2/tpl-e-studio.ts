import type { Item } from '../furnish.ts';
import { rArea, rCenter } from '../geom.ts';
import type { Spec } from './tpl-e-kit.ts';
import { bit, dist, maybe, mv, rectAt, type At, type Edge, type Room, type Spot } from './tpl-e-room.ts';

interface Home { v: 'a' | 'b'; sofa: string; coffee: string; rug: string; table: string; art: string[]; tile: number }
const HOMES: Home[] = [
  { v: 'a', sofa: 'hd_var_home_sofa_a', coffee: 'hd_var_home_coffee_table_a', rug: 'hd_var_home_rug_a', table: 'home_dining_table_round', art: ['hd_art_home_bouquet', 'hd_art_home_canyon', 'hd_art_home_cranes'], tile: 0xd8cfc0 },
  { v: 'b', sofa: 'hd_var_home_sofa_b', coffee: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_b', table: 'home_dining_table', art: ['hd_art_home_cove', 'hd_art_home_cranes', 'hd_art_home_lake_dusk'], tile: 0xc8d4d2 },
  { v: 'a', sofa: 'home_sofa_leather', coffee: 'hd_var_home_coffee_table_b', rug: 'home_rug', table: 'home_dining_table', art: ['hd_art_home_canyon', 'hd_art_home_lake_dusk', 'hd_art_home_monstera'], tile: 0xc4ccb8 },
  { v: 'a', sofa: 'home_futon', coffee: 'hd_var_home_coffee_table_a', rug: 'hd_var_home_rug_b', table: 'home_dining_table', art: ['hd_art_bar_jazz_stage', 'hd_art_academic_nebula', 'hd_art_bar_psych_sun'], tile: 0xc8c8d4 },
  { v: 'b', sofa: 'home_sofa', coffee: 'hd_var_home_coffee_table_a', rug: 'hd_var_home_rug_a', table: 'home_dining_table_round', art: ['hd_art_home_blush_abstract', 'hd_art_home_monstera', 'hd_art_home_bouquet'], tile: 0xdcd0cc },
];

const turnOf = (R: Room) => R.bseed + R.f.plan.rooms.slice(0, R.r.i).filter((q) => q.kind === R.r.kind).length;
const homeOf = (R: Room) => HOMES[(R.bseed + (turnOf(R) % 2) * 2) % HOMES.length];
const TOPS = ['hd_clutter_living_coffee_table', 'hd_clutter_living_board_games', 'hd_clutter_dorm_snacks'];
const FRUIT = 'hd_clutter_kitchen_fruit', NOOK = 'home_table_lamp', DESK = 'hd_clutter_study_textbook';
const COMPACT = ['home_mini_fridge', 'home_sink_kitchen', 'home_cabinet_base'];

function lived(R: Room, near: { x: number; z: number }) {
  if (R.bseed % 2) R.corner('hd_clutter_dorm_shoes', R.entry); else R.corner('home_laundry_basket', near);
}

export function studio(R: Room): boolean {
  const H = homeOf(R), way = turnOf(R) % 3, V = (n: string) => `hd_var_home_${n}_${H.v}`;
  const RUN = 'home_kitchen_run', CHAIR = V('dining_chair'), ARM = V('armchair'), DRESSER = V('dresser'), SEAT = R.area > 42 ? V('desk_chair') : CHAIR;
  if (!R.has(V('bed_full'), RUN, H.sofa, H.coffee, CHAIR, 'home_fridge', 'home_stove')) return false;
  const small = R.area < 24, roomy = R.area > 42;
  const tuck = (w: number) => (e: Edge, t: number) => -R.edgewise(e, t, w);
  const near = (q: { x: number; z: number }, w: number) => (e: Edge, t: number, p: At) => -dist(p, q) - R.edgewise(e, t, w) * 0.4;
  const nook = R.rects.slice(1).filter((q) => rArea(q) > 8).map((q) => { const [x, z] = rCenter(q); return { x, z }; }).sort((a, b) => R.far(b) - R.far(a))[0];
  const [cx, cz] = rCenter(R.rects[0]), mid = { x: cx, z: cz };

  const kitScore = (e: Edge, t: number, p: At) => -R.far(p) * 0.6 + (nook ? Math.min(dist(p, nook), 5) * 0.6 : 0) - R.edgewise(e, t, 3.5) * 0.8 + (e.ext ? -2 : 0) + (e.depth > 3 ? 1 : 0);
  const flip = R.seed % 2 === 1;
  let kit: ReturnType<Room['row']> = null;
  const runs = [...(small ? [] : [['home_fridge', RUN, 'home_stove'], ['home_fridge', RUN], [RUN, 'home_stove'], ['home_fridge', 'home_sink_kitchen', 'home_stove'], [RUN]]), COMPACT, ['util_kitchenette']];
  const narrow = R.short < 3 && R.rects.length === 1;
  const score = narrow ? (e: Edge, t: number, p: At) => (R.far(p) < R.long * 0.62 ? kitScore(e, t, p) : -Infinity) : kitScore;
  for (const ids of narrow ? [COMPACT, ['home_mini_fridge', 'home_sink_kitchen'], ['util_kitchenette']] : runs) if ((kit = R.row(ids, score, { use: small ? 0.7 : 0.85, flip, tries: 20 }))) break;
  if (!kit) return false;
  const K = kit, has = (id: string) => K.items.some((i) => R.of(i).id === id);
  for (const id of ['home_fridge', 'home_stove']) if (!has(id) && !has('util_kitchenette') && !has('home_mini_fridge')) {
    const g = R.seek(id, (e, t, p) => (dist(p, K.p) < 3.2 ? near(K.p, 0.8)(e, t, p) : -Infinity), { use: 0.6, tries: 12 });
    if (g && id === 'home_stove') R.hang('home_range_hood', g.e, g.t, 1.6);
  }
  for (const it of K.items) {
    const id = R.of(it).id, t = R.tOf(K.e, it);
    if (id === 'home_fridge' || id === 'util_kitchenette') continue;
    if (id === 'home_mini_fridge') { R.on(it, 'home_microwave'); continue; }
    R.patches.push({ e: K.e, t0: t - it.w / 2, t1: t + it.w / 2, y0: 0.9, y1: 1.45, mat: 'wall_tile', c: H.tile });
    if (id === 'home_stove') R.hang('home_range_hood', K.e, t, 1.6);
    else {
      const n = Math.max(1, Math.round(it.w / 0.76)), k = Math.min(1.05, it.w / n / 0.76);
      for (let i = 0; i < n; i++) R.hang('home_cabinet_wall', K.e, t + ((i + 0.5) / n - 0.5) * it.w, 1.45, k);
    }
    if (id === RUN) R.on(it, FRUIT, -0.7, -0.03);
    if (id === 'home_cabinet_base') R.on(it, FRUIT, 0, 0);
  }
  const floor = rectAt(R.at(K.e, K.t, 0.85), K.t1 - K.t0, 1.7);
  if (R.inside(floor)) R.patches.push({ r: floor, mat: 'ceramic_tile', c: 0xb4aa9c });

  const bedScore = (B: Spec) => (e: Edge, t: number, p: At) => Math.min(dist(p, K.p), 8) + R.far(p) * 0.3 + (e === K.e ? -1.5 : 0) + (nook ? -dist(p, nook) * 0.8 : 0) + (R.glazed(e) ? -0.8 : 0) + (R.doored(e) ? -0.6 : 0)
    + (small ? -R.edgewise(e, t, B.w) : -Math.abs(R.edgewise(e, t, B.w) - 0.7) * 0.6);
  let bed: Spot | null = null;
  for (const id of R.area < 50 ? [V('bed_full')] : [V('bed_queen'), V('bed_full')]) {
    const B = R.m(id);
    if (!B) continue;
    const side = (p: At, sg: number) => maybe('home_nightstand', mv(p, -B.d / 2 + 0.22, sg * (B.w / 2 + 0.28)));
    bed = R.seek(B, bedScore(B), { use: 0.5, more: (p) => (small ? [side(p, R.seed % 2 ? 1 : -1)] : [side(p, 1), side(p, -1)]) });
    if (bed) break;
  }
  if (!bed) {
    const B = R.any(V('bed_full'))!;
    const C = R.m('home_dorm_bed');
    bed = R.seek(B, bedScore(B), { step: 0.15 }) ?? (C && R.seek(C, bedScore(C), { step: 0.15 }));
    for (const S of [B, C]) for (const e of R.edges) for (const sg of [1, -1]) {
      if (bed || !S || e.len < S.d + 0.2) continue;
      for (let t = S.d / 2 + 0.1; t <= e.len - S.d / 2 - 0.1 && !bed; t += 0.2) {
        const p = mv(R.at(e, t, S.w / 2 + 0.05), 0, 0, sg), items = R.bare(e, t - S.d / 2, t + S.d / 2, 0, 0.7) && R.put([bit(S, p)]);
        if (items) bed = { e, t, p, items };
      }
    }
    if (!bed) return false;
  }
  const bedAt = bed.p;
  R.accent = bed.e.wall;
  R.hang(H.art[0], bed.e, bed.t, Math.max(1.15, bed.items[0].h + 0.2), 1.2);
  bed.items.slice(1).forEach((it) => R.on(it, 'home_table_lamp'));
  if (!small) R.lay(H.rug, mv(bedAt, 0.55), Math.min(2.6, bed.items[0].w + 0.9), 1.6);

  let living: { p: At; seat: Item } | null = null;
  const T = R.m(H.coffee)!, TV = R.m('home_tv_on_stand');
  const livScore = (e: Edge, t: number, p: At) => Math.min(dist(p, bedAt), 5) * 0.5 + Math.min(dist(p, K.p), 4.5) * 0.4 - dist(p, mid) * 0.5 - Math.abs(t - e.len / 2) * 0.15;
  if (R.area > 16) for (const id of small ? ['home_loveseat'] : [H.sofa, 'home_loveseat']) {
    const S = R.m(id);
    if (!S || living) continue;
    const off = S.d / 2 + 0.36 + T.d / 2;
    const dress = (seat: Item, table: Item | undefined, p: At, back: number) => {
      living = { p, seat };
      R.on(table, TOPS[R.bseed % TOPS.length]);
      R.lay(H.rug, mv(p, Math.min(off + 0.1, back / 2)), Math.max(2.0, S.w + 0.2), Math.max(1.3, Math.min(1.9, back - 0.9)));
      R.one('home_floor_lamp', mv(p, -0.15, S.w / 2 + 0.28), { soft: true }, true) ?? R.one('home_floor_lamp', mv(p, -0.15, -S.w / 2 - 0.28), { soft: true }, true);
    };
    const sg = turnOf(R) % 2 ? 1 : -1;
    const facingTv = () => { if (TV && R.area > 20) for (const back of [2.9, 2.5, 2.2]) {
      const h = R.seek(TV, livScore, {
        w: Math.max(S.w, TV.w), d: back + S.d / 2 + TV.d / 2, tries: 15, step: 0.35,
        more: (p) => [bit(S, mv(p, back, 0, 2)), bit(T, mv(p, back - off, 0, 2)), maybe(way === 2 && back > 2.4 ? 'home_loveseat' : ARM, mv(p, back / 2, sg * (S.w / 2 + 0.5), -sg))],
      });
      if (h) { dress(h.items[1], h.items[2], mv(h.p, back, 0, 2), back); break; }
    } };
    if (way !== 1) facingTv();
    if (living) continue;
    const q = R.seek(S, livScore, { top: 0.8, tries: 15, more: (p) => [bit(T, mv(p, off)), maybe(way === 1 && roomy ? 'home_loveseat' : ARM, mv(p, off + 0.1, sg * (S.w / 2 + 0.5), -sg))] });
    if (!q && way === 1) facingTv();
    if (q) {
      dress(q.items[0], q.items[1], q.p, 2.6);
      R.hang(H.art[1], q.e, q.t, 1.2, 1.2);
      if (TV) R.seek(TV, (_e, _t, o) => { const a = R.aOf(q.e, o), x = Math.abs(R.tOf(q.e, o) - q.t); return a > 2.4 && a < 5.5 && x < 1.5 ? -x : -Infinity; }, { edges: R.edges.filter((e) => e.o.f === ((q.e.o.f + 2) % 4)), tries: 8 });
    }
  }
  const L = living as { p: At; seat: Item } | null;

  let ate = false;
  const isl = R.m('home_kitchen_peninsula');
  if (isl && roomy && R.reach(K.e, K.t) > 4.6) {
    const p = R.at(K.e, K.t, 0.7 + 1.05 + isl.d / 2), q = mv(p, 0, 0, 2);
    const got = R.put([bit(isl, q), ...[-0.65, 0, 0.65].map((s) => maybe('home_bar_stool', mv(q, -0.75, s), { soft: true }))], rectAt(mv(p, 1.15), isl.w, 0.4));
    if (got) { ate = true; R.on(got[0], FRUIT, -0.5, -0.3); }
  }
  const D = R.m(H.table);
  if (!ate && D && R.area > 16) {
    const round = D.id.includes('round'), per = round ? 1 : 2;
    const g = R.float(D.w, D.d, (p) => -Math.abs(dist(p, K.p) - 2.8) + Math.min(dist(p, bedAt), 4) * 0.4 + Math.min(R.fromDoor(p), 3.2), (p) => R.tableSet(D, CHAIR, p, per, round && roomy), { pad: 0.5, tries: 20 });
    if (g && g.items.length > 1) { ate = true; R.on(g.items[0], FRUIT); }
    else if (!g && R.area > 20) {
      const w = R.seek(D, near(K.p, D.w), { w: D.w + 1, top: 0.8, use: 0.4, tries: 10, more: (p) => [1, -1].map((sg) => bit(CHAIR, mv(p, 0, sg * (D.w / 2 + 0.2), -sg), { soft: true })) });
      if (w) R.on(w.items[0], FRUIT);
    }
  }

  const dr = R.seek(DRESSER, near(bedAt, 0.8), { use: 0.55, tries: 12 });
  if (dr) R.on(dr.items[0], NOOK);
  if (R.area > 20) {
    const desk = R.seek('home_desk', (e, t, p) => (R.glazed(e) ? 2 : 0) + Math.min(dist(p, K.p), 5) * 0.3 - R.edgewise(e, t, 1.2) * 0.4, {
      tries: 15, more: (p) => [bit(SEAT, mv(p, 0.6, 0, 2), { soft: true })],
    });
    if (desk) { R.on(desk.items[0], DESK, -0.1); R.hang(H.art[1], desk.e, desk.t, 1.2, 0.9); }
  }
  if (R.area > 50) R.seek('hd_apt_wardrobe', near(bedAt, 1.0), { use: 0.6, tries: 10 });
    const hub = L?.p ?? mid;
  if (!L) R.seek(ARM, near(bedAt, 0.9), { use: 0.3, top: 0.8, tries: 10 });
  if (!small) R.seek('home_bookshelf', near(hub, 0.8), { use: 0.5, tries: 10 });
  if (R.area > 55) {
    R.seek('home_bookshelf', tuck(0.8), { use: 0.5, tries: 8 });
    const a = R.seek(ARM, (e, t) => (R.glazed(e) ? 2 : 0) - R.edgewise(e, t, 0.9), { use: 0.4, top: 0.8, tries: 8, more: (p) => [maybe('home_nightstand', mv(p, -0.15, 0.75))] });
    if (a?.items[1]) R.on(a.items[1], 'home_table_lamp');
    R.seek(DRESSER, near(bedAt, 0.8), { use: 0.5, tries: 8 });
  }
  if (R.area > 75) for (const q of R.rects.slice(1)) {
    const [x, z] = rCenter(q), c = { x, z };
    R.seek(ARM, near(c, 0.9), { use: 0.4, top: 0.8, tries: 8 });
    R.seek('home_bookshelf', near(c, 0.8), { use: 0.5, tries: 8 });
    R.corner('home_plant', c);
  }

    const win = R.r.windows[0];
  R.corner('home_plant', win ? { x: win.at[0], z: win.at[1] } : hub);
  if (roomy) R.corner('home_plant', bedAt);
  if (!R.items.some((i) => i.kind === 'lamp')) R.corner('home_floor_lamp', hub);
  lived(R, bedAt);
  R.pictures([H.art[2], H.art[0]], R.area > 50 ? 3 : small ? 1 : 2, 1.1);
  if (L && R.seed % 4 === 0) R.sit(L.seat);
  return true;
}

export function fullness(items: Item[]) {
  const n = (re: RegExp) => (items.some((i) => re.test(i.model ?? i.kind)) ? 1 : 0);
  const run = items.find((i) => /kitchen_run|sink_kitchen|kitchenette/.test(i.model ?? '')), by = (re: RegExp) => (run && items.some((i) => re.test(i.model ?? '') && dist(i, run) < 2.6) ? 1 : 0);
  return 3 * n(/bed_/) + 2 * n(/kitchen_run|mini_fridge/) + by(/fridge/) + by(/stove|microwave/) + 2 * n(/sofa|loveseat/) + 1.5 * n(/tv_on|tv_wall/) + 1.5 * n(/dining_table|peninsula/) + n(/home_desk$|home_desk\|/) + n(/dresser/) + 0.5 * n(/armchair/);
}

export function refit(R: Room, items: Item[]): boolean {
  const H = homeOf(R), V = (n: string) => `hd_var_home_${n}_${H.v}`;
  const swap: [RegExp, string][] = [[/bed_full/, V('bed_full')], [/bed_queen/, V('bed_queen')], [/dresser/, V('dresser')], [/dining_chair/, V('dining_chair')], [/desk_chair/, V('dining_chair')], [/armchair/, V('armchair')], [/coffee_table/, H.coffee], [/rug/, H.rug], [/home_sofa/, H.sofa]];
  if (items.some((i) => !i.model)) return false;
  const named = new Set((R.r.src.space?.furniture ?? []).map((q) => q.asset));
  for (const it of items) {
    if (/art|poster|toaster|laptop|desk_lamp/.test(`${it.kind} ${it.model}`)) continue;
    const to = named.has(it.model!.split('|')[0]) ? null : R.m(swap.find(([re]) => re.test(it.model!))?.[1]);
    if (to && Math.abs(to.w - it.w) < 0.15 && Math.abs(to.d - it.d) < 0.15) Object.assign(it, { model: to.key, src: `furn_${to.id}`, h: to.h });
    R.adopt(it);
  }
  const find = (re: RegExp) => R.items.filter((i) => re.test(R.of(i).id));
  const bed = find(/bed_/)[0], sofa = find(/sofa|loveseat/)[0];
  if (!bed) return false;
  const over = (it: Item | undefined, art: string, y: number) => { const b = it && R.behind(it); if (b) R.hang(art, b.e, b.t, y, 1.2); return b; };
  R.accent = over(bed, H.art[0], Math.max(1.15, bed.h + 0.2))?.e.wall;
  over(sofa, H.art[1], 1.2);
  for (const it of find(/kitchen_run|counter_run|home_stove/)) {
    const b = R.behind(it);
    if (!b) continue;
    R.patches.push({ e: b.e, t0: b.t - it.w / 2, t1: b.t + it.w / 2, y0: 0.9, y1: 1.45, mat: 'wall_tile', c: H.tile });
    if (/stove/.test(R.of(it).id)) continue;
    const n = Math.max(1, Math.round(it.w / 0.76));
    for (let i = 0; i < n; i++) R.hang('home_cabinet_wall', b.e, b.t + ((i + 0.5) / n - 0.5) * it.w, 1.45, Math.min(1.05, it.w / n / 0.76));
    R.on(it, FRUIT, -0.7, -0.03);
  }
  find(/nightstand/).forEach((it) => R.on(it, 'home_table_lamp'));
  R.on(find(/coffee_table/)[0], TOPS[R.bseed % TOPS.length]);
  lived(R, bed);
  R.on(find(/dining_table/)[0], FRUIT);
  R.on(find(/dresser/)[0], NOOK);
  const d = find(/home_desk$/)[0];
  if (d) R.on(d, DESK, -0.1);
  if (!find(/rug/).length && sofa) R.lay(H.rug, mv({ x: sofa.x, z: sofa.z, f: R.dir(sofa) }, 1.1));
  if (!find(/home_plant/).length) R.corner('home_plant');
  R.pictures([H.art[2], H.art[0]], R.area > 50 ? 3 : 2, 1.1);
  return true;
}
