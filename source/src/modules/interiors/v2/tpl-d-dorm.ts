import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Look } from '../character.ts';
import type { Item } from '../furnish.ts';
import { rCenter, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { PI, Q, Room, ahead, dist, scaled, type Dress, type Group, type Kit, type Lay, type Made, type Put, type Spec } from './tpl-d-kit.ts';
import { cutOf } from './windows-wall.ts';

const BEDS = ['home_dorm_bed', 'hd_var_home_dorm_bed_a', 'hd_var_home_dorm_bed_b'];
const LOFTS = ['home_dorm_bed_lofted', 'hd_var_home_dorm_bed_lofted_a', 'hd_var_home_dorm_bed_lofted_b'];
const DESKTOPS = ['hd_clutter_study_laptop', 'hd_clutter_dorm_headphones'];
const SHELF = ['hd_clutter_study_book_stack', 'hd_clutter_dorm_snacks', 'home_table_lamp'];
const POSTERS: Spec[] = [['home_poster_a', 'poster'], ['hd_art_home_canyon', 'art'], ['hd_art_academic_nebula', 'art'], ['home_poster_b', 'poster'], ['hd_art_home_lake_dusk', 'art'],
  ['hd_art_home_monstera', 'art'], ['hd_art_home_cove', 'art'], ['hd_art_home_cranes', 'art'], ['hd_art_home_blush_abstract', 'art'], ['hd_art_academic_ember_abstract', 'art']];
const RUGS = ['home_rug', 'hd_var_home_rug_a', 'hd_var_home_rug_b'];

interface Style { bed: (i: number) => Spec; desk: Spec; chair: Spec; dresser: Spec; wardrobe: Spec; shelf: Spec; fridge: Spec; hall: boolean }

const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|acacia|tau|pi)\b/i;
const homely = (f: Floor) => f.use === 'house' || /greek/.test(String(f.L.kind ?? '')) || (f.use === 'dorm' && GREEK.test(f.b.name ?? '')) || f.use === 'apartments';

function styleOf(f: Floor, r: PRoom, v: number): Style {
  const said = (re: RegExp, kind: string): Spec | undefined => {
    const a = r.src.space?.furniture?.find((p) => p.asset && re.test(p.asset))?.asset;
    return a ? [a.replace(/^furn_/, ''), kind] : undefined;
  };
  const two = (l: string[], i: number): Spec => [l[(v + (i % 2)) % l.length], 'twin_bed'];
  if (homely(f)) {
    const k = v % 2 ? 'a' : 'b';
    return { hall: false, bed: (i) => two(BEDS, i), desk: ['home_desk', 'desk'], chair: ['home_dining_chair', 'chair'], dresser: [`hd_var_home_dresser_${k}`, 'dresser'],
      wardrobe: ['hd_apt_wardrobe', 'wardrobe'], shelf: ['home_bookshelf', 'bookshelf'], fridge: ['home_mini_fridge', 'fridge'] };
  }
  const lofted = !!said(/lofted/, 'twin_bed');
  return {
    hall: true, bed: (i) => two(lofted ? LOFTS : BEDS, i), desk: said(/desk$/, 'desk') ?? ['home_dorm_desk', 'desk'], chair: said(/chair/, 'chair') ?? ['home_dorm_chair', 'chair'],
    dresser: said(/dresser/, 'dresser') ?? ['home_dorm_dresser', 'dresser'], wardrobe: said(/wardrobe/, 'wardrobe') ?? ['home_dorm_wardrobe', 'wardrobe'],
    shelf: said(/bookshelf/, 'bookshelf') ?? ['home_dorm_shelf', 'bookshelf'], fridge: said(/fridge/, 'fridge') ?? ['home_microfridge', 'fridge'],
  };
}

function residents(r: PRoom) {
  const t = `${r.src.use ?? ''} ${r.src.name ?? ''}`.toLowerCase(), most = r.area < 13 ? 1 : r.area < 24 ? 2 : r.area < 34 ? 3 : r.area < 50 ? 4 : 6;
  const kinds = t.match(/\b(single|double|triple|quad)s?\b/g) ?? [], mixed = /(single|double|triple)s?,? (or |and )?((smaller|west|east) )?(double|triple|quad)/.test(t) || /single, double/.test(t);
  const said = mixed || !kinds.length ? 0 : ['single', 'double', 'triple', 'quad'].indexOf((kinds[0] ?? '').replace(/s$/, '')) + 1;
  const n = said || r.src.capacity || (r.area < 13 ? 1 : r.area < 28 ? 2 : r.area < 50 ? 3 : 5);
  return Math.max(1, Math.min(n, most));
}

function dressOf(f: Floor, r: PRoom, v: number): Dress {
  const k = (v + r.i) % 4;
  if (homely(f)) {
    const wc = [0xe4d8c4, 0xcfd8c8, 0xd2d8e0, 0xe6d4c6][k];
    return { look: { floor: v % 2 ? 'wood_plank' : 'hardwood', wall: 'wall_paint', wc, ceiling: 'painted_plaster', cc: 0xf0ece4, trim: 0xf0ece2, frame: 0xf0ece2, wainscot: 0, lamp: r.h >= 2.9 ? 'drum' : undefined }, warm: 0.85, power: 1.1 };
  }
  const own: Look = { ...r.look };
  delete own.items;
  const base: Look = { floor: 'luxury_vinyl_plank', wall: 'painted_block', wc: [0xe6dfd0, 0xdfe2d8, 0xe8ddd0][v % 3], ceiling: 'painted_plaster', cc: 0xeeece6, wainscot: 0, trim: 0x5a4a3c, frame: 0x8a6a4a, lamp: 'strip' };
  return { look: { ...base, ...own }, warm: r.src.space?.light === 'neutral' ? 0.65 : 0.8, power: 1.1 };
}

export function layDorm(f: Floor, r: PRoom, K: Kit, v: number, kept: Item[]): Made | undefined {
  const S = styleOf(f, r, v);
  let best: { M: Room; score: number } | undefined;
  for (const [tight, order] of [[1, 'paired'], [1, 'beds'], [2, 'paired'], [2, 'beds'], [2, 'desk']] as const) {
    const M = new Room(f, r, K, tight, kept), score = attempt(M, S, v, order);
    if (score > (best?.score ?? 0)) best = { M, score };
    if (score >= 100) break;
  }
  return best?.M.finish(dressOf(f, r, v));
}

function attempt(M: Room, S: Style, v: number, order: 'paired' | 'beds' | 'desk'): number {
  const { K, r, G } = M, n = residents(r);
  const desk = K.get(G.tight > 1 && order !== 'paired' ? ['home_dorm_desk', 'desk'] : S.desk, ['home_dorm_desk', 'desk']), chair = K.get(S.chair, ['home_dorm_chair', 'chair']);
  const dresser = K.get(S.dresser, ['home_dorm_dresser', 'dresser']), wardrobe = K.get(S.wardrobe, ['home_dorm_wardrobe', 'wardrobe']);
  const shelf = K.get(S.shelf), fridge = K.get(S.fridge), bed0 = K.get(S.bed(0), ['home_dorm_bed', 'twin_bed']);
  if (!desk || !chair || !bed0) return 0;
  const clutter = (l: string[]) => K.get([M.pick(l), 'custom']);
  const c = rCenter(r.inner), win = r.windows[0]?.at;
  const far: XZ = win ?? [c[0] + M.into[0] * 3, c[1] + M.into[1] * 3];
  const poster = (i: number, k = 0.8) => { const s = POSTERS[(v + ((r.i + i) % 4) * 3) % POSTERS.length]; return scaled(K.get(s), s[1] === 'art' ? k * 0.85 : k); };
  const board = scaled(K.get(['home_dorm_board', 'board']), 0.8);
  const deskTop = (L: Lay, x: number, z: number) => {
    const hutch = desk.h > 1;
    L.on(desk, x, z, 0, clutter(DESKTOPS), hutch ? 0 : -0.15, hutch ? 0.08 : 0.04);
    if (!hutch) L.on(desk, x, z, 0, K.get(['home_table_lamp', 'custom']), 0.4, -0.12);
    L.seat(desk, x, z, 0, chair, 0, 0.2, (M.R() - 0.5) * 0.3);
  };
  const bedGroup = (bed: Item, withDesk: boolean, flip: boolean): Group | null => {
    const L = M.lay(), s = flip ? -1 : 1, bx = withDesk ? (-s * (desk.w + 0.1)) / 2 : 0;
    L.put(bed, bx, bed.w / 2, Q);
    if (withDesk) { const dx = bx + s * (bed.d / 2 + 0.1 + desk.w / 2); L.back(desk, dx); deskTop(L, dx, desk.d / 2); }
    return L.done();
  };
  const deskGroup = () => { const L = M.lay().back(desk); deskTop(L, 0, desk.d / 2); return L.done(); };
  const snug = { gap: 0.06, front: 0.4 };
  const across = (d: XZ) => Math.abs(d[0] * M.into[0] + d[1] * M.into[1]);

  const beds: Item[] = [], desks: Item[] = [], chairs: Item[] = [];
  const take = (put: Put | null) => {
    for (const it of put?.items ?? []) { if (it.kind === 'twin_bed') beds.push(it); else if (it.kind === 'desk') desks.push(it); else if (it.kind === 'chair') chairs.push(it); }
    return !!put;
  };
  const near = (i: number) => ({
    ...snug,
    score: (p: XZ, d: XZ) => dist(p, far) * 0.6 + across(d) * 1.5 - (i && beds[0] ? Math.min(dist(p, [beds[0].x, beds[0].z]), 3.5) * 0.8 : 0),
  });
  if (order === 'desk') take(G.wall(deskGroup(), { gap: 0.06, front: 0.2, near: far }));
  for (let i = 0; i < n; i++) {
    const bed = K.get(S.bed(i)) ?? bed0, flip = (i + v) % 2 === 1;
    if (order === 'paired' && (take(G.wall(bedGroup(bed, true, flip), near(i))) || take(G.wall(bedGroup(bed, true, !flip), near(i))))) continue;
    if (!take(G.wall(bedGroup(bed, false, flip), near(i))) && !take(G.wall(bedGroup(bed, false, flip), { gap: 0.02, front: 0.15, near: far })) && !take(G.wall(M.lay().back(bed).done(), near(i)))) break;
  }
  if (!beds.length) return 0;
  let sleeps = beds.length;
  if (sleeps < n) {
    const bunk = K.get([S.hall ? 'home_dorm_bunk' : 'home_bunk_bed', 'twin_bed'], ['home_dorm_bunk', 'twin_bed']);
    for (const b of beds) if (bunk && sleeps < n && r.h > 2.4) { Object.assign(b, { model: bunk.model, src: bunk.src, w: bunk.w, h: bunk.h, d: bunk.d }); sleeps++; }
  }
  for (let i = desks.length; i < n; i++) {
    const b = beds[i % beds.length];
    if (!take(G.wall(deskGroup(), { gap: 0.06, front: 0.25, near: i < beds.length ? [b.x, b.z] : far }))) break;
  }
  if (!desks.length && G.tight < 2) return 0;

  const store = (it: Item | null, top = true) => {
    if (!it) return null;
    const L = M.lay().back(it);
    if (top && it.h < 1.3) L.on(it, 0, it.d / 2, 0, it.h > 1 ? K.get(['hd_clutter_study_book_stack', 'custom']) : clutter(SHELF));
    const g = L.done();
    if (!g) return null;
    const was = g.top;
    g.top = 1.3;
    const put = G.wall(g, { ...snug, near: M.door });
    if (put || it.h > 1) return put;
    g.top = was;
    return G.wall(g, { ...snug, near: M.door });
  };
  const byDoor = { ...snug, score: (p: XZ) => Math.abs(dist(p, M.door) - 2.2) };
  if (!S.hall || r.area >= 14 || r.src.space?.furniture?.some((q) => q.kind === 'wardrobe')) M.one(wardrobe, byDoor);
  const fr = store(fridge);
  for (let i = 0; i < n; i++) if (!store(dresser)) break;
  if (n > 1 && r.area >= 22) M.one(wardrobe, byDoor);

  let sofa: Item | undefined, hub: XZ | undefined;
  if (r.area > 36) {
    const t = K.get(['home_dining_table', 'table']), seat = K.get(['home_dining_chair', 'chair']);
    if (t && seat) {
      const L = M.lay().put(t).on(t, 0, 0, 0, K.get(['hd_clutter_living_board_games', 'custom']));
      L.seat(t, 0, 0, 0, seat, -0.3).seat(t, 0, 0, 0, seat, 0.3).seat(t, 0, 0, PI, seat, -0.3).seat(t, 0, 0, PI, seat, 0.3);
      hub = G.floor(L.done(), { gap: 0.9, wall: 1.2, near: c })?.p;
    }
  }
  if (r.area > 20) {
    sofa = M.one(K.get(S.hall ? ['home_futon', 'sofa'] : ['home_loveseat', 'sofa']), { gap: 0.2, front: 0.8, near: c })?.items[0];
    if (sofa && r.area > 24) M.one(K.get(['home_tv_on_stand', 'tv']), { gap: 0.15, front: 0.6, near: ahead(sofa, 3) });
  }
  if (!sofa && r.area > 15 && M.R() < 0.6) M.one(scaled(K.get(['home_bean_bag', 'armchair']), 0.85), { gap: 0.1, front: 0.3, near: far });
  store(shelf);
  if (r.area > 16) M.one(K.get(['home_floor_lamp', 'lamp']), { gap: 0.05, front: 0.2, near: far });

  const long = rw(r.inner) > rd(r.inner), short = Math.min(rw(r.inner), rd(r.inner));
  M.rug(K.get([RUGS[(v + (r.i % 2)) % 3], 'rug']), hub ?? (sofa ? ahead(sofa, 1.2) : c), long ? 0 : Q, hub ? 1.3 : Math.max(0.7, Math.min(1, (short - 1.4) / 1.57)));
  if (S.hall) for (const w of r.windows.slice(0, 2)) {
    const cut = cutOf(w), heat = K.get(['home_dorm_heater', 'custom']), s = M.sides.find((q) => q.w === w.wall);
    if (!heat || !cut || !s || cut.y0 < 0.75 || w.w < 1) continue;
    M.loose(scaled(heat, Math.min(1.2, (w.w * 0.9) / heat.w), 1, 1), s.at((cut.t0 + cut.t1) / 2, 0.09), yawFromDir(s.n[0], s.n[1]));
  }
  const b = beds[0];
  if (!r.src.space?.accents?.length) {
    const look = dressOf(M.f, r, v).look, wall = /block/.test(look.wall ?? '') ? 'painted_block' : 'wall_paint';
    const wc = (S.hall ? [0x9aa894, 0x93a3b4, 0xc4a48c, 0xb8ab90] : [0x8c9c88, 0x8496a8, 0xb48c78, 0xa89a80])[(v + r.i) % 4];
    M.accent({ wall, wc }, sofa, 8);
  }
  beds.forEach((bed, i) => {
    if (bed.h > 1.5) return;
    const y = Math.min(1.5, r.h - 0.95);
    const k = i % 2 ? -1 : 1;
    M.above(bed, poster(i), y, -0.45 * k);
    if (i === 0) M.above(bed, board, y + 0.08, 0.5 * k);
    else if (!S.hall) M.above(bed, poster(i + 2, 0.7), y + 0.05, 0.5 * k);
    else M.above(bed, K.get(['home_dorm_wall_bookcase', 'bookshelf']), y - 0.05, 0.55 * k);
  });
  if (desks[0] && desks[0].h < 1) M.above(desks[0], board, 1.3);
  if (sofa) M.above(sofa, poster(4, 1.1), 1.3);
  if (r.h >= 2.6 && M.R() < 0.6) M.above(b, scaled(K.get(['home_string_lights', 'custom']), 0.85, 0.7, 1), r.h - 0.3);
  const shelfUp = K.get(['home_dorm_wall_bookcase', 'bookshelf']);
  if (S.hall) (fr && M.above(fr.items[0], shelfUp, 1.45)) || M.hangAny(shelfUp, 1.4, (p) => dist(p, M.door), 0.3, 0.4);
  for (let i = 0; i < (r.area > 18 ? 3 : 2); i++) M.hangAny(poster(i + 2), Math.min(S.hall ? 1.4 : 1.5, r.h - 1.0), (p) => -Math.min(dist(p, M.door), 5) * 0.3, 0.5, 0.4);
  if (M.R() < 0.25) M.sit(chairs, 1);
  return sleeps >= n && desks.length >= n ? 100 : 5 + (35 * sleeps + 50 * desks.length) / n + (desks.length ? 5 : 0);
}
